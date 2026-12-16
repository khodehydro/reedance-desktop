import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  alternateLineLanguage,
  isReeTalkContent,
  type DraftContent,
  type MediaSlot,
  type ProjectContent,
  type ProjectDetail,
  type ReplaceDraftOutcome,
} from "@shared/types";
import {
  ArrowLeft,
  AudioWaveform,
  BookOpen,
  Clapperboard,
  FileAudio,
  FileText,
  GraduationCap,
  ListChecks,
  MessagesSquare,
  PackageCheck,
  Send,
  Mic,
  Presentation,
  Redo2,
  RefreshCcw,
  Smartphone,
  Undo2,
} from "lucide-react";
import { api } from "../api";
import { useLang } from "../i18n";
import { OverviewTab } from "./OverviewTab";
import { ReeTalkOverviewTab } from "./ReeTalkOverviewTab";
import { ReeTalkDialogueTab, ReeTalkLearningTab, type UpdateReeTalk } from "./ReeTalkEditors";
import { SegmentAudioProvider, type SegmentUnit } from "./SegmentAudio";
import { languageName } from "../lineLanguage";
import { LyricsTab } from "./LyricsTab";
import { StoryTab } from "./StoryTab";
import { TimelineTab, type TimelineLine } from "./TimelineTab";
import { LearningTab } from "./LearningTab";
import { QuizTab } from "./QuizTab";
import { ReviewExportTab } from "./ReviewExportTab";
import { PreviewTab } from "./PreviewTab";
import { ReelsTab } from "./ReelsTab";
import { ClassTab } from "./class/ClassTab";
import { VoicesTab } from "./voices/VoicesTab";
import { WorkExportModal } from "./WorkPackage";
import { IS_OPERATOR } from "@shared/edition";
import type { WorkOrigin } from "@shared/work";
import { formatDate } from "../format";
import { Badge, Button, Callout, Modal, Spinner, Tabs, useToast } from "./ui";
import { lyricSyncMessage } from "../lyricSyncText";
import { changedMediaSlots, contentHistoryTakes, mediaFilesOf, restorableMediaStep, undoKeyOf, UndoHistory, type MediaFiles } from "../undoHistory";

export type UpdateContent = (mutator: (draft: DraftContent) => void) => void;

const STATE_LABEL: Record<string, { fa: string; en: string; tone: "muted" | "info" | "warn" | "ok" }> = {
  "raw-imported": { fa: "پیش‌نویس وارد‌شده", en: "raw imported", tone: "muted" },
  "audio-selected": { fa: "صوت انتخاب‌شده", en: "audio selected", tone: "info" },
  "sync-incomplete": { fa: "سینک ناتمام", en: "sync incomplete", tone: "warn" },
  "review-ready": { fa: "آمادهٔ خروجی", en: "ready to export", tone: "info" },
  approved: { fa: "آمادهٔ خروجی", en: "ready to export", tone: "ok" },
};

type TabId =
  "overview" | "timeline" | "lyrics" | "story" | "learning" | "quiz" | "class" | "voices" | "dialogue" | "talk-learning" | "preview" | "reels" | "review";

const TAB_NAME: Record<TabId, { fa: string; en: string }> = {
  overview: { fa: "نمای کلی", en: "Overview" },
  timeline: { fa: "تایم‌لاین", en: "Timeline" },
  lyrics: { fa: "متن و واژه", en: "Lyrics" },
  story: { fa: "داستان", en: "Story" },
  learning: { fa: "آموزش", en: "Learning" },
  quiz: { fa: "آزمون", en: "Quiz" },
  class: { fa: "کلاس", en: "Class" },
  voices: { fa: "ویس‌ها", en: "Voices" },
  dialogue: { fa: "گفت‌وگو و نوبت‌ها", en: "Dialogue & turns" },
  "talk-learning": { fa: "آموزش و سؤال", en: "Learning & questions" },
  preview: { fa: "شبیه‌ساز", en: "Simulator" },
  reels: { fa: "ریلز و محتوا", en: "Reels & social" },
  review: { fa: "خروجی", en: "Export" },
};

/** Song tabs that are not in Reedance Operator (1.0.55). */
const OPERATOR_HIDDEN_TABS: ReadonlySet<TabId> = new Set<TabId>(["class", "reels", "review"]);

function operatorTab(id: string): boolean {
  return !IS_OPERATOR || !OPERATOR_HIDDEN_TABS.has(id as TabId);
}

/** One undo step: the content before an edit, or the media files before a file change (1.0.39). */
type HistoryStep = { kind: "content"; content: ProjectContent } | { kind: "media"; files: MediaFiles };

const SLOT_NAME: Record<MediaSlot, { fa: string; en: string }> = {
  audio: { fa: "فایل صوت", en: "audio file" },
  cover: { fa: "کاور", en: "cover" },
  story: { fa: "صوت داستان", en: "story audio" },
};

export function ProjectPage({
  projectId,
  onBack,
  onRefreshLibrary,
  onOpenStats,
  onOpenSettings,
}: {
  projectId: string;
  onBack: () => void;
  onRefreshLibrary: () => Promise<void>;
  onOpenStats: () => void;
  onOpenSettings?: () => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [replaced, setReplaced] = useState<ReplaceDraftOutcome | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [content, setContent] = useState<ProjectContent | null>(null);
  const [tab, setTab] = useState<TabId>("overview");
  /** «خروجی بستهٔ کار» (1.0.55) and the package this project last came from. */
  const [workOpen, setWorkOpen] = useState(false);
  const [origin, setOrigin] = useState<WorkOrigin | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const pendingRef = useRef<ProjectContent | null>(null);
  // Undo / redo of every content edit (1.0.38); the timeline keeps its own for timings.
  const contentRef = useRef<ProjectContent | null>(null);
  const historyRef = useRef(new UndoHistory<HistoryStep, TabId>());
  // Media files as last seen from the server: a change between two loads is an undo step.
  const detailRef = useRef<ProjectDetail | null>(null);
  const filesRef = useRef<MediaFiles | null>(null);
  const restoringRef = useRef(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const tabRef = useRef<TabId>(tab);
  tabRef.current = tab;
  const [, setHistoryTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void api.work
      .origin(projectId)
      .then((value) => {
        if (alive) setOrigin(value);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [projectId, detail?.summary.updatedAt]);

  const showContent = useCallback((next: ProjectContent) => {
    contentRef.current = next;
    setContent(next);
  }, []);

  /**
   * Every project detail from the server passes here. A replaced, removed or
   * added cover / audio / story audio — from the picker, drag and drop, TTS,
   * WAV conversion or a generated cover — becomes one undo step.
   */
  const acceptDetail = useCallback((next: ProjectDetail) => {
    detailRef.current = next;
    setDetail(next);
    const files = mediaFilesOf(next.media);
    const before = filesRef.current;
    filesRef.current = files;
    if (!before || restoringRef.current || !restorableMediaStep(before, files)) return;
    const slots = changedMediaSlots(before, files);
    historyRef.current.record({ kind: "media", files: before }, slots.length === 1 && slots[0] === "story" ? "story" : "overview", Date.now(), false);
    setHistoryTick((value) => value + 1);
  }, []);

  const load = useCallback(async () => {
    try {
      const next = await api.projects.get(projectId);
      acceptDetail(next);
      if (!dirtyRef.current) showContent(next.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [acceptDetail, projectId, showContent]);

  useEffect(() => {
    void load();
  }, [load]);

  const flush = useCallback(async (): Promise<ProjectDetail | null> => {
    const payload = pendingRef.current;
    if (!payload) return null;
    pendingRef.current = null;
    setSaveState("saving");
    try {
      const next = await api.projects.saveContent(projectId, payload);
      dirtyRef.current = false;
      acceptDetail(next);
      setSaveState("saved");
      void onRefreshLibrary();
      return next;
    } catch (err) {
      setSaveState("error");
      toast.push(err instanceof Error ? err.message : String(err), "bad");
      return null;
    }
  }, [acceptDetail, onRefreshLibrary, projectId, toast]);

  useEffect(() => {
    if (!content || !dirtyRef.current) return undefined;
    pendingRef.current = content;
    setSaveState("dirty");
    const timer = setTimeout(() => {
      void flush();
    }, 800);
    return () => clearTimeout(timer);
  }, [content, flush]);

  /** A new content state from an edit or from undo/redo: shown at once, saved by the debounce above. */
  const commit = useCallback(
    (next: ProjectContent) => {
      dirtyRef.current = true;
      pendingRef.current = next;
      showContent(next);
    },
    [showContent],
  );

  /** Every content edit: one undo step per action (typing is grouped until a pause or a focus change). */
  const edit = useCallback(
    (reetalkEdit: boolean, mutator: (draft: never) => void) => {
      const current = contentRef.current;
      if (!current || isReeTalkContent(current) !== reetalkEdit) return;
      const next = structuredClone(current);
      (mutator as (draft: ProjectContent) => void)(next);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      historyRef.current.record({ kind: "content", content: current }, tabRef.current);
      setHistoryTick((value) => value + 1);
      commit(next);
    },
    [commit],
  );

  const update: UpdateContent = useCallback((mutator) => edit(false, mutator as (draft: never) => void), [edit]);

  // ReeTalk content is edited the same way (identity fields stay fixed on the server).
  const updateTalk: UpdateReeTalk = useCallback((mutator) => edit(true, mutator as (draft: never) => void), [edit]);

  const stepHistory = useCallback(
    async (direction: "undo" | "redo") => {
      if (restoringRef.current) return;
      const history = historyRef.current;
      const entry = direction === "undo" ? history.peekUndo() : history.peekRedo();
      if (!entry) return;
      const step = entry.state;
      if (step.kind === "content") {
        const current = contentRef.current;
        if (!current) return;
        if (direction === "undo") history.undo({ kind: "content", content: current });
        else history.redo({ kind: "content", content: current });
        commit(step.content);
      } else {
        // Media: put the earlier files back (kept by the main process), then reload.
        const currentFiles = filesRef.current ?? mediaFilesOf(detailRef.current?.media);
        restoringRef.current = true;
        setHistoryBusy(true);
        try {
          for (const slot of changedMediaSlots(currentFiles, step.files)) {
            await api.media.restore(projectId, slot, step.files[slot]);
          }
          if (direction === "undo") history.undo({ kind: "media", files: currentFiles });
          else history.redo({ kind: "media", files: currentFiles });
        } catch (err) {
          if (direction === "undo") history.discardUndo();
          else history.discardRedo();
          const message = err instanceof Error ? err.message : String(err);
          toast.push(
            `${t("برگشت فایل انجام نشد", "Could not restore the file")}: ${message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")}`,
            "bad",
          );
        } finally {
          await flush();
          await load();
          restoringRef.current = false;
          setHistoryBusy(false);
          void onRefreshLibrary();
        }
      }
      setHistoryTick((value) => value + 1);
      // Show where the change happens (the timeline tab has no content edits, stay there).
      if (entry.meta !== tabRef.current && entry.meta !== "timeline") setTab(entry.meta);
    },
    [commit, flush, load, onRefreshLibrary, projectId, t, toast],
  );

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y anywhere on the project page, also inside content text fields.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const kind = undoKeyOf(event);
      if (!kind || !contentHistoryTakes(event.target as HTMLElement | null)) return;
      event.preventDefault();
      void stepHistory(kind);
    };
    // Moving to another field or button starts a new undo step.
    const onFocus = (): void => historyRef.current.breakMerge();
    window.addEventListener("keydown", onKey);
    window.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focusin", onFocus);
    };
  }, [stepHistory]);

  /** Replace the JSON (like replacing the audio): same song/dialogue, new content, next export = new version. */
  const replaceJson = useCallback(async () => {
    setReplacing(true);
    try {
      await flush();
      const outcome = await api.projects.replaceDraft(projectId);
      if (!outcome) return;
      dirtyRef.current = false;
      pendingRef.current = null;
      // The server rebuilt the content and moved timings: earlier steps no longer apply.
      historyRef.current.clear();
      acceptDetail(outcome.detail);
      showContent(outcome.detail.content);
      setHistoryTick((value) => value + 1);
      setSaveState("idle");
      setReplaced(outcome);
      void onRefreshLibrary();
    } catch (err) {
      toast.push(err instanceof Error ? err.message : String(err), "bad");
    } finally {
      setReplacing(false);
    }
  }, [acceptDetail, flush, onRefreshLibrary, projectId, showContent, toast]);

  // Lines / turns the "play this part" buttons can reach.
  const segmentUnits: SegmentUnit[] = useMemo(() => {
    if (!content) return [];
    if (isReeTalkContent(content)) {
      const speakerName = new Map(content.speakers.map((speaker) => [speaker.id, speaker.name]));
      return content.turns.map((turn, index) => ({
        id: turn.id,
        number: index + 1,
        text: turn.text,
        badge: speakerName.get(turn.speakerId) ?? turn.speakerId,
      }));
    }
    return content.lyrics.map((line, index) => {
      const foreign = alternateLineLanguage(content.targetLanguage, line);
      return { id: line.id, number: index + 1, text: line.text, badge: foreign ? languageName(foreign, lang) : undefined, locked: !!foreign };
    });
  }, [content, lang]);

  const reload = useCallback(async () => {
    await flush();
    await load();
  }, [flush, load]);

  // Stable timeline rows for ReeTalk projects (new identity only when the
  // content or marks actually change — TimelineTab resyncs on identity).
  const turnLines: TimelineLine[] = useMemo(() => {
    if (!content || !isReeTalkContent(content)) return [];
    const speakerIndex = new Map(content.speakers.map((speaker, index) => [speaker.id, index]));
    const speakerName = new Map(content.speakers.map((speaker) => [speaker.id, speaker.name]));
    return content.turns.map((turn) => ({
      id: turn.id,
      text: turn.text,
      translationEn: turn.translation.en,
      translationFa: turn.translation.fa,
      badge: speakerName.get(turn.speakerId) ?? turn.speakerId,
      tone: (speakerIndex.get(turn.speakerId) === 1 ? 1 : 0) as 0 | 1,
    }));
  }, [content]);

  if (error) {
    return (
      <div className="page">
        <Callout tone="bad" title={t("بارگذاری پروژه ناموفق بود", "Could not load the project")}>
          {error}
        </Callout>
        <Button onClick={onBack}>{t("بازگشت", "Back")}</Button>
      </div>
    );
  }

  if (!detail || !content) {
    return (
      <div className="page">
        <Spinner label={t("بارگذاری پروژه…", "Loading project…")} />
      </div>
    );
  }

  const reetalk = isReeTalkContent(content);
  const summary = detail.summary;
  /** "change in «Lyrics»" or "the cover" / "the audio file" for the history tooltips. */
  const stepLabel = (entry: { state: HistoryStep; meta: TabId }): string => {
    if (entry.state.kind === "content") return t(`تغییر در «${TAB_NAME[entry.meta].fa}»`, `change in "${TAB_NAME[entry.meta].en}"`);
    const slots = changedMediaSlots(entry.state.files, filesRef.current ?? mediaFilesOf(detail.media));
    const names = slots.map((slot) => t(SLOT_NAME[slot].fa, SLOT_NAME[slot].en)).join(t(" و ", " and "));
    return t(`تعویض ${names || "فایل"}`, `${names || "file"} change`);
  };
  const state = STATE_LABEL[summary.state] ?? STATE_LABEL["raw-imported"];
  const pageTitle = reetalk ? content.title.fa : content.title || summary.songId;
  const pageLevel = content.level || "—";

  return (
    <div className="page project-page">
      <div className="page-head project-head">
        <div className="project-head-main">
          <button className="crumb-back" onClick={onBack}>
            <ArrowLeft size={14} className="flip-rtl" aria-hidden="true" />
            {t("بازگشت به فهرست", "Back to the list")}
          </button>
          <h1>{pageTitle}</h1>
          <div className="project-sub">
            <span className="mono">{summary.songId}</span>
            <span>·</span>
            <span>{summary.targetLanguage.toUpperCase()}</span>
            <span>·</span>
            <span>{summary.locale}</span>
            <span>·</span>
            <span>{pageLevel}</span>
            {reetalk ? (
              <>
                <span>·</span>
                <span>{t("ری‌تاک", "ReeTalk")}</span>
              </>
            ) : null}
            {detail.media ? (
              <>
                <span>·</span>
                <span>{detail.media.audioFileName}</span>
              </>
            ) : null}
          </div>
        </div>
        <div className="project-head-actions">
          {origin ? (
            <Badge
              tone="info"
              title={`${t("از بستهٔ کار", "From the work package of")} ${origin.operator} · ${t("ساخت", "made")} ${formatDate(origin.createdAt)} · ${t("ورود", "imported")} ${formatDate(origin.importedAt)}${origin.note ? ` · ${origin.note}` : ""}`}
            >
              {t("اپراتور", "operator")}: {origin.operator} · {formatDate(origin.createdAt)}
            </Badge>
          ) : null}
          {IS_OPERATOR ? null : <Badge tone={state.tone}>{t(state.fa, state.en)}</Badge>}
          <Badge tone={summary.reviewedCount === summary.lineCount ? "ok" : "muted"}>
            {reetalk
              ? t(`زمان‌گذاری ${summary.timedCount}/${summary.lineCount}`, `timed ${summary.timedCount}/${summary.lineCount}`)
              : t(`بازبینی ${summary.reviewedCount}/${summary.lineCount}`, `reviewed ${summary.reviewedCount}/${summary.lineCount}`)}
          </Badge>
          <span className={`save-pill save-${saveState}`}>
            {saveState === "saving"
              ? t("ذخیره…", "saving…")
              : saveState === "saved"
                ? t("ذخیره شد", "saved")
                : saveState === "dirty"
                  ? t("تغییر ذخیره‌نشده", "unsaved")
                  : saveState === "error"
                    ? t("خطای ذخیره", "save error")
                    : ""}
          </span>
          {tab !== "timeline" ? (
            <span className="history-buttons" role="group" aria-label={t("برگشت و جلو", "Undo and redo")}>
              <Button
                variant="ghost"
                size="sm"
                icon={Undo2}
                disabled={historyBusy || historyRef.current.undoCount === 0}
                onClick={() => void stepHistory("undo")}
                title={
                  historyRef.current.undoCount === 0
                    ? t("تغییری برای برگشت نیست (Ctrl+Z)", "Nothing to undo (Ctrl+Z)")
                    : `${t("برگشت", "Undo")}: ${stepLabel(historyRef.current.peekUndo()!)} — Ctrl+Z (${historyRef.current.undoCount} ${t("قدم", "step(s)")})`
                }
              >
                {t("برگشت", "Undo")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={Redo2}
                disabled={historyBusy || historyRef.current.redoCount === 0}
                onClick={() => void stepHistory("redo")}
                title={
                  historyRef.current.redoCount === 0
                    ? t("چیزی برای جلو رفتن نیست (Ctrl+Y)", "Nothing to redo (Ctrl+Y)")
                    : `${t("جلو", "Redo")}: ${stepLabel(historyRef.current.peekRedo()!)} — Ctrl+Y / Ctrl+Shift+Z (${historyRef.current.redoCount} ${t("قدم", "step(s)")})`
                }
              >
                {t("جلو", "Redo")}
              </Button>
            </span>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCcw}
            onClick={() => void replaceJson()}
            disabled={replacing}
            title={t(
              "یک JSON تازه برای همین آهنگ/مکالمه انتخاب کنید؛ صوت، کاور و زمان سطرهای بدون تغییر حفظ می‌شود و خروجی بعدی نسخهٔ جدید می‌گیرد.",
              "Pick an updated JSON for the same song/dialogue; audio, cover and the timing of unchanged lines are kept and the next export gets a new version.",
            )}
          >
            {t("جایگزینی JSON", "Replace JSON")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={Smartphone}
            onClick={() => setTab("preview")}
            title={t("پیش‌نمایش شبیه صفحهٔ اندروید، قبل از خروجی", "Android-style preview before exporting")}
          >
            {t("شبیه‌ساز", "Simulator")}
          </Button>
          {!reetalk ? (
            <Button
              variant={IS_OPERATOR ? "primary" : "ghost"}
              size="sm"
              icon={Send}
              onClick={() => setWorkOpen(true)}
              title={
                IS_OPERATOR
                  ? t("همهٔ کار این آهنگ در یک فایل رمزگذاری‌شده برای استودیو", "All the work on this song in one encrypted file for the studio")
                  : t("فرستادن این آهنگ به اپراتور در یک بستهٔ کار", "Send this song to an operator as a work package")
              }
            >
              {t("خروجی بستهٔ کار", "Export work package")}
            </Button>
          ) : null}
          {IS_OPERATOR ? null : (
            <Button variant="primary" size="sm" icon={PackageCheck} onClick={() => setTab("review")}>
              {t("بازبینی و خروجی", "Review & export")}
            </Button>
          )}
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        tabs={
          reetalk
            ? [
                { id: "overview", label: t("نمای کلی و صوت", "Overview & audio"), icon: FileAudio },
                { id: "timeline", label: t("تایم‌لاین", "Timeline"), badge: `${summary.timedCount}/${summary.lineCount}`, icon: AudioWaveform },
                { id: "dialogue", label: t("گفت‌وگو و نوبت‌ها", "Dialogue & turns"), badge: content.turns.length, icon: MessagesSquare },
                {
                  id: "talk-learning",
                  icon: GraduationCap,
                  label: t("آموزش و سؤال", "Learning & questions"),
                  badge: content.learning.words.length + content.learning.grammar.length + content.learning.phrases.length + content.learning.questions.length,
                },
                { id: "preview", label: t("شبیه‌ساز اندروید", "Android simulator"), icon: Smartphone },
                { id: "reels", label: t("ریلز و محتوا", "Reels & social"), icon: Clapperboard },
                { id: "review", label: t("خروجی", "Export"), icon: PackageCheck },
              ]
            : [
                { id: "overview", label: t("نمای کلی و صوت", "Overview & audio"), icon: FileAudio },
                { id: "timeline", label: t("تایم‌لاین", "Timeline"), badge: `${summary.timedCount}/${summary.lineCount}`, icon: AudioWaveform },
                { id: "lyrics", label: t("متن و واژه", "Lyrics"), icon: FileText },
                {
                  id: "story",
                  icon: BookOpen,
                  label: t("داستان", "Story"),
                  badge: isReeTalkContent(content) ? 0 : (content.story?.pages.reduce((sum, page) => sum + page.lines.length, 0) ?? 0),
                },
                { id: "learning", label: t("آموزش", "Learning"), icon: GraduationCap },
                { id: "quiz", label: t("آزمون", "Quiz"), badge: isReeTalkContent(content) ? 0 : content.questions.length, icon: ListChecks },
                {
                  id: "class",
                  label: t("کلاس", "Class"),
                  icon: Presentation,
                  badge: isReeTalkContent(content) || !content.class ? undefined : content.class.chapters.length,
                },
                {
                  id: "voices",
                  label: t("ویس‌ها", "Voices"),
                  icon: Mic,
                  badge: isReeTalkContent(content) || !content.voices ? undefined : content.voices.boxes.length,
                },
                { id: "preview", label: t("شبیه‌ساز اندروید", "Android simulator"), icon: Smartphone },
                { id: "reels", label: t("ریلز و محتوا", "Reels & social"), icon: Clapperboard },
                { id: "review", label: t("خروجی", "Export"), icon: PackageCheck },
              ].filter((item) => operatorTab(item.id))
        }
      />

      <SegmentAudioProvider
        projectId={projectId}
        units={segmentUnits}
        marks={detail.marks}
        durationMs={detail.media?.durationMs ?? 0}
        hasAudio={!!detail.media}
        audioSha={detail.media?.audioSha256 ?? null}
      >
        {tab === "dialogue" && reetalk ? (
          <ReeTalkDialogueTab content={content} update={updateTalk} issues={[...detail.issues, ...detail.warnings]} />
        ) : tab === "talk-learning" && reetalk ? (
          <ReeTalkLearningTab content={content} update={updateTalk} issues={[...detail.issues, ...detail.warnings]} />
        ) : tab === "overview" && reetalk ? (
          <ReeTalkOverviewTab detail={detail} content={content} reload={reload} onOpenTimeline={() => setTab("timeline")} />
        ) : tab === "overview" ? (
          <OverviewTab detail={detail} content={content as DraftContent} update={update} reload={reload} onOpenTimeline={() => setTab("timeline")} />
        ) : tab === "timeline" ? (
          <TimelineTab detail={detail} content={reetalk ? null : (content as DraftContent)} lines={reetalk ? turnLines : undefined} onChanged={reload} />
        ) : tab === "lyrics" ? (
          <LyricsTab content={content as DraftContent} update={update} />
        ) : tab === "story" ? (
          <StoryTab projectId={projectId} content={content as DraftContent} update={update} media={detail.media} detail={detail} onChanged={reload} />
        ) : tab === "learning" ? (
          <LearningTab content={content as DraftContent} update={update} />
        ) : tab === "quiz" ? (
          <QuizTab content={content as DraftContent} update={update} />
        ) : tab === "class" && !reetalk ? (
          <ClassTab projectId={projectId} detail={detail} content={content as DraftContent} update={update} flush={flush} />
        ) : tab === "voices" && !reetalk ? (
          <VoicesTab projectId={projectId} content={content as DraftContent} update={update} flush={flush} />
        ) : tab === "reels" ? (
          <ReelsTab detail={detail} content={content} onOpenTimeline={() => setTab("timeline")} />
        ) : tab === "preview" ? (
          <PreviewTab detail={detail} content={content} onOpenTimeline={() => setTab("timeline")} onOpenExport={() => (IS_OPERATOR ? setWorkOpen(true) : setTab("review"))} onChanged={reload} />
        ) : (
          <ReviewExportTab
            detail={detail}
            onChanged={reload}
            onOpenTimeline={() => setTab("timeline")}
            onOpenStats={onOpenStats}
            onOpenClass={() => setTab("class")}
            onOpenVoices={() => setTab("voices")}
            onOpenQuiz={() => setTab("quiz")}
          />
        )}
      </SegmentAudioProvider>

      {!reetalk ? (
        <WorkExportModal
          open={workOpen}
          projectId={projectId}
          title={(content as DraftContent).title || (content as DraftContent).songId}
          onClose={() => setWorkOpen(false)}
          onOpenSettings={
            onOpenSettings
              ? () => {
                  setWorkOpen(false);
                  onOpenSettings();
                }
              : undefined
          }
        />
      ) : null}

      <Modal
        open={!!replaced}
        title={t("JSON جایگزین شد", "JSON replaced")}
        onClose={() => setReplaced(null)}
        footer={
          <>
            <Button onClick={() => setReplaced(null)}>{t("بستن", "Close")}</Button>
            <Button
              variant="primary"
              onClick={() => {
                setReplaced(null);
                setTab("timeline");
              }}
            >
              {t("رفتن به تایم‌لاین", "Open the timeline")}
            </Button>
          </>
        }
      >
        {replaced ? (
          <div className="stack">
            <div className="replace-stats">
              <div>
                <b>{replaced.total}</b>
                <span>{reetalk ? t("نوبت", "turns") : t("سطر", "lines")}</span>
              </div>
              <div className="is-ok">
                <b>{replaced.timingsKept}</b>
                <span>{t("زمان حفظ شد", "timings kept")}</span>
              </div>
              {replaced.timingsMoved ? (
                <div className="is-ok">
                  <b>{replaced.timingsMoved}</b>
                  <span>{t("با متن به شناسهٔ تازه رفت", "followed their text to a new id")}</span>
                </div>
              ) : null}
              {replaced.timingsRestored ? (
                <div className="is-ok">
                  <b>{replaced.timingsRestored}</b>
                  <span>{t("از قبل برگشت", "restored from earlier")}</span>
                </div>
              ) : null}
              <div className={replaced.added ? "is-warn" : ""}>
                <b>{replaced.added}</b>
                <span>{t("جدید (نیاز به زمان)", "new (need timing)")}</span>
              </div>
              <div className={replaced.changed ? "is-warn" : ""}>
                <b>{replaced.changed}</b>
                <span>{t("متن عوض شد (نیاز به بازبینی)", "text changed (need review)")}</span>
              </div>
              <div>
                <b>{replaced.timingsParked}</b>
                <span>{t("زمان کنار گذاشته شد", "timings parked")}</span>
              </div>
            </div>
            {replaced.story.total > 0 || replaced.story.parked > 0 ? (
              <div className="replace-stats">
                <div>
                  <b>{replaced.story.total}</b>
                  <span>{t("سطر داستان", "story lines")}</span>
                </div>
                <div className="is-ok">
                  <b>{replaced.story.kept + replaced.story.moved + replaced.story.restored}</b>
                  <span>{t("زمان داستان حفظ شد", "story timings kept")}</span>
                </div>
                <div className={replaced.story.needTiming ? "is-warn" : ""}>
                  <b>{replaced.story.needTiming}</b>
                  <span>{t("نیاز به زمان", "need timing")}</span>
                </div>
                <div>
                  <b>{replaced.story.parked}</b>
                  <span>{t("کنار گذاشته شد", "parked")}</span>
                </div>
              </div>
            ) : null}
            {replaced.classSync ? (
              <div className="replace-stats">
                <div>
                  <b>{replaced.classSync.segments}</b>
                  <span>{t("تکهٔ صدای کلاس", "class segments")}</span>
                </div>
                <div className="is-ok">
                  <b>{replaced.classSync.kept}</b>
                  <span>{t("زمان کلاس حفظ شد", "class timings kept")}</span>
                </div>
                <div className={replaced.classSync.needTiming ? "is-warn" : ""}>
                  <b>{replaced.classSync.needTiming}</b>
                  <span>{t("نیاز به زمان (کلاس)", "need timing (class)")}</span>
                </div>
              </div>
            ) : null}
            <Callout tone="ok" title={t("سینک‌ها به متن وصل‌اند", "Timings follow the text")}>
              {t(
                "تغییر ترجمه، توکن‌ها، لغات، گرامر و بقیهٔ بخش آموزشی هیچ اثری روی سینک ندارد. اگر شناسهٔ سطرها عوض شده یا سطری اضافه شده باشد، زمان هر سطر با متن خودش جابه‌جا می‌شود. زمان سطرهایی که در فایل تازه نیستند پاک نمی‌شود؛ کنار گذاشته می‌شود و اگر همان سطر دوباره بیاید، خودکار برمی‌گردد.",
                "Translations, tokens, vocabulary, grammar and the rest of the learning layer never touch the sync. Renumbered or inserted lines keep each timing on its own text. Timings of lines missing from the new file are not deleted: they are parked and return automatically when the same line comes back.",
              )}
            </Callout>
            <Callout tone="info" title={t(`خروجی بعدی: نسخهٔ ${replaced.nextVersionCode}`, `Next export: version ${replaced.nextVersionCode}`)}>
              {t(
                "صوت و کاور دست‌نخورده ماندند. تأیید قبلی باطل شد؛ بعد از بررسی تایم‌لاین دوباره خروجی بگیرید تا نسخهٔ جدید ساخته شود.",
                "Audio and cover are untouched. The previous approval was cleared; check the timeline and export again to build the new version.",
              )}
            </Callout>
            {replaced.lyricSync
              ? (() => {
                  const message = lyricSyncMessage(replaced.lyricSync, t);
                  return (
                    <Callout tone={message.tone} title={message.title}>
                      {message.body}
                    </Callout>
                  );
                })()
              : null}
            {replaced.warnings > 0 ? (
              <Callout tone="warn" title={t(`${replaced.warnings} هشدار`, `${replaced.warnings} warning(s)`)}>
                {t("جزئیات در بخش نمای کلی / خروجی آمده است.", "See the overview / export tab for details.")}
              </Callout>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
