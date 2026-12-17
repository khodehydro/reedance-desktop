import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clapperboard,
  Eye,
  EyeOff,
  FileJson,
  Film,
  FileText,
  ListChecks,
  Package,
  Redo2,
  Scissors,
  SlidersHorizontal,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import { cardsNeedingFix, clipStatus, pickAudioTrack, reeviewReadiness, REEVIEW_TRACK_LANGUAGES, ruleCode, type ReeviewCard } from "@shared/reeview";
import { isCensored } from "@shared/reeviewCensor";
import type { PackVersionInfo, ReeviewExportResult, ReeviewFfProgress } from "@shared/types";
import { api } from "../api";
import { useLang } from "../i18n";
import { DropZone } from "../components/DropZone";
import { AccessTierPicker } from "../components/AccessTierPicker";
import { PackStorageNote } from "../components/PackStorageNote";
import { isVersionTaken, PackVersionField, parsePackVersion, placementMessage, VersionTakenModal } from "../components/PackVersionField";
import { ACCESS_LABELS, type ContentAccessTier } from "@shared/access";
import { Badge, Button, Callout, Progress, Select, Spinner, Tabs, useToast } from "../components/ui";
import { CLIP_SIZES, CutCancelled, cutClips, estimateClipBytes, probeFilm, type ClipSize, type CutJob, type CutProgress } from "./media";
import { ReeviewCensor } from "./ReeviewCensor";
import { ReeviewEditor } from "./ReeviewEditor";
import { ReeviewReels } from "./ReeviewReels";
import { ReeviewSimulator } from "./ReeviewSimulator";
import { ReeviewTimeline } from "./ReeviewTimeline";
import { formatBytes, useReeview } from "./useReeview";

type Tab = "sync" | "content" | "censor" | "preview" | "reels" | "cut" | "issues";

const SIZE_KEY = "reedance.reeview.clipSize";

export function ReeviewProject({ projectId, onBack }: { projectId: string; onBack: () => void }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const rv = useReeview(projectId);
  const { state, draft } = rv;
  const [tab, setTab] = useState<Tab>("sync");
  const [selected, setSelected] = useState("c-1");
  const [probing, setProbing] = useState(false);
  const [probeProblems, setProbeProblems] = useState<string[]>([]);
  const [size, setSize] = useState<ClipSize>(() => (window.localStorage.getItem(SIZE_KEY) === "540" ? "540" : "720"));
  const [recutAll, setRecutAll] = useState(false);
  const [cut, setCut] = useState<CutProgress | null>(null);
  const [cutErrors, setCutErrors] = useState<string[]>([]);
  const job = useRef<CutJob | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ReeviewExportResult | null>(null);
  // 1.0.72: the owner's pack version (deterministic packs: same cards + same version = same file).
  const [versionInfo, setVersionInfo] = useState<PackVersionInfo | null>(null);
  const [versionText, setVersionText] = useState("");
  const [takenVersion, setTakenVersion] = useState<number | null>(null);
  const exportedVersion = exported?.versionCode ?? 0;
  useEffect(() => {
    let live = true;
    api.reeview
      .packVersion(projectId)
      .then((info) => {
        if (!live) return;
        setVersionInfo(info);
        setVersionText(String(info.suggested));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [projectId, exportedVersion]);
  /** ffmpeg work in the main process (preview or cut), 1.0.52. */
  const [ff, setFf] = useState<ReeviewFfProgress | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [converting, setConverting] = useState(false);

  const doc = state?.doc;
  const video = doc?.video;
  const media = state?.media;
  const viaFfmpeg = video?.engine === "ffmpeg";

  useEffect(
    () =>
      api.reeview.onProgress((progress) => {
        // The automatic sync (1.0.58) shows its own progress on the timeline.
        if (progress.projectId !== projectId || progress.phase === "sync") return;
        setFf(progress);
        if (progress.phase === "cut" && progress.cardId !== undefined)
          setCut({ cardId: progress.cardId, index: progress.index ?? 0, total: progress.total ?? 1, fraction: progress.fraction });
        if (progress.stored) void rv.reload();
      }),
    [projectId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // A film only ffmpeg reads gets a light preview MP4 for the timeline (studio cache, never packed).
  const previewKey = media?.previewNeeded && !media.previewReady ? `${video?.key}:${video?.audioTrackId ?? ""}` : null;
  useEffect(() => {
    if (!previewKey || ff || previewError) return;
    setFf({ projectId, phase: "preview", fraction: 0 });
    void (async () => {
      try {
        rv.accept(await api.reeview.buildPreview(projectId));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setPreviewError(/cancelled/i.test(message) ? t("ساخت پیش‌نمایش متوقف شد.", "The preview was stopped.") : message);
      } finally {
        setFf(null);
      }
    })();
  }, [previewKey, previewError]); // eslint-disable-line react-hooks/exhaustive-deps

  const readWithFfmpeg = async (): Promise<void> => {
    setConverting(true);
    try {
      const next = await api.reeview.useFfmpeg(projectId);
      setProbeProblems([]);
      setPreviewError(null);
      rv.accept(next);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setConverting(false);
    }
  };

  // Probe the film once after linking (duration, codecs, audio tracks); ffmpeg already did it for its films.
  useEffect(() => {
    const url = state?.urls.video;
    if (!url || !video || viaFfmpeg || (video.durationMs && video.audioTracks)) return;
    let live = true;
    setProbing(true);
    probeFilm(url)
      .then(async (probe) => {
        if (!live) return;
        setProbeProblems(probe.problems);
        const { problems: _problems, ...rest } = probe;
        void _problems;
        rv.accept(await api.reeview.videoProbe(projectId, rest));
      })
      .catch((error) => live && setProbeProblems([error instanceof Error ? error.message : String(error)]))
      .finally(() => live && setProbing(false));
    return () => {
      live = false;
    };
  }, [state?.urls.video, video?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const linkVideo = useCallback(
    async (file?: File) => {
      try {
        const next = await api.reeview.linkVideo(projectId, file);
        if (!next) return;
        setProbeProblems([]);
        setPreviewError(null);
        rv.accept(next);
        toast.push(
          t(
            "فیلم وصل شد. فایل کپی نمی‌شود و داخل بسته نمی‌رود؛ فقط کلیپ کارت‌ها بریده و بسته‌بندی می‌شوند. تا پایان برش جابه‌جایش نکنید.",
            "Film linked. It is not copied and never goes into the pack; only the card clips are cut and packed. Keep it in place until the cut is done.",
          ),
          "ok",
        );
      } catch (error) {
        toast.push(error instanceof Error ? error.message : String(error), "bad");
      }
    },
    [projectId, rv, t, toast],
  );

  const issues = rv.issues;
  const errors = issues.filter((item) => item.severity === "error");
  const readiness = doc ? reeviewReadiness({ ...doc, ...rv.timing, draft: draft ?? doc.draft }, issues, state?.videoMissing ?? false) : null;
  // 1.0.53: every card is confirmed unless marked «نیاز به اصلاح» or its times break a rule.
  const needFix = draft ? cardsNeedingFix(draft, rv.timing.needsFix, issues) : [];
  const censoredCards = draft ? draft.cards.filter((card) => isCensored(card)).length : 0;
  const clipsOk = draft && doc ? draft.cards.filter((card) => clipStatus(card, doc.clips[card.id], video?.key) === "ok").length : 0;
  const track = video?.audioTracks && draft ? pickAudioTrack(video.audioTracks, draft.targetLanguage, video.audioTrackId) : null;

  /** Cards that can be cut now: valid range inside the film. */
  const cuttable = useMemo((): ReeviewCard[] => {
    if (!draft || !doc) return [];
    return draft.cards.filter((card) => {
      if (!recutAll && clipStatus(card, doc.clips[card.id], video?.key) === "ok") return false;
      const length = card.endMs - card.startMs;
      return length >= 1000 && length <= 120_000 && (!video?.durationMs || card.endMs <= video.durationMs + 500);
    });
  }, [draft, doc, video?.key, video?.durationMs, recutAll]);

  const blockedCut = viaFfmpeg ? !video || !!state?.videoMissing || !!ff : !state?.urls.video || !video?.canDecodeVideo || !video?.canDecodeAudio || probing;

  const runFfmpegCut = async (): Promise<void> => {
    if (!video || !draft) return;
    await rv.flush();
    setCutErrors([]);
    window.localStorage.setItem(SIZE_KEY, size);
    const started = performance.now();
    setCut({ cardId: cuttable[0]?.id ?? "", index: 0, total: cuttable.length, fraction: 0 });
    try {
      const outcome = await api.reeview.cutWithFfmpeg(
        projectId,
        cuttable.map((card) => card.id),
        size,
      );
      rv.accept(outcome.state);
      setCutErrors(outcome.errors);
      const seconds = Math.round((performance.now() - started) / 1000);
      if (outcome.cancelled)
        toast.push(t(`برش متوقف شد؛ ${outcome.made} کلیپ ساخته‌شده نگه داشته شد.`, `Cut stopped; the ${outcome.made} clips made are kept.`), "warn");
      else
        toast.push(
          t(`${outcome.made} کلیپ در ${seconds} ثانیه بریده شد.`, `${outcome.made} clips cut in ${seconds} s.`),
          outcome.errors.length ? "warn" : "ok",
        );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setCutErrors((list) => [...list, message]);
      toast.push(message, "bad");
    } finally {
      setCut(null);
      setFf(null);
    }
  };

  const runCut = async (): Promise<void> => {
    if (viaFfmpeg) return runFfmpegCut();
    if (!state?.urls.video || !video || !draft) return;
    await rv.flush();
    setCutErrors([]);
    window.localStorage.setItem(SIZE_KEY, size);
    const started = performance.now();
    let made = 0;
    const current = cutClips({
      url: state.urls.video,
      cards: cuttable.map((card) => ({ id: card.id, startMs: card.startMs, endMs: card.endMs, ...(card.censor ? { censor: card.censor } : {}) })),
      sourceWidth: video.width ?? 1920,
      sourceHeight: video.height ?? 1080,
      audioTracks: video.audioTracks ?? [],
      audioTrackId: video.audioTrackId,
      language: draft.targetLanguage,
      size,
      onProgress: setCut,
      onClip: async (clip) => {
        try {
          const next = await api.reeview.storeClip(projectId, clip.cardId, clip.bytes, {
            startMs: clip.startMs,
            endMs: clip.endMs,
            videoKey: video.key,
            durationMs: clip.durationMs,
            width: clip.width,
            height: clip.height,
            videoCodec: clip.videoCodec,
            audioCodec: clip.audioCodec,
            censorKey: clip.censorKey,
          });
          rv.accept(next);
          made += 1;
        } catch (error) {
          setCutErrors((list) => [...list, `${clip.cardId}: ${error instanceof Error ? error.message : String(error)}`]);
        }
      },
    });
    job.current = current;
    try {
      await current.done;
      const seconds = Math.round((performance.now() - started) / 1000);
      toast.push(t(`${made} کلیپ در ${seconds} ثانیه بریده شد.`, `${made} clips cut in ${seconds} s.`), "ok");
    } catch (error) {
      if (error instanceof CutCancelled)
        toast.push(t(`برش متوقف شد؛ ${made} کلیپ ساخته‌شده نگه داشته شد.`, `Cut stopped; the ${made} clips made are kept.`), "warn");
      else {
        const message = error instanceof Error ? error.message : String(error);
        setCutErrors((list) => [...list, message]);
        toast.push(message, "bad");
      }
    } finally {
      job.current = null;
      setCut(null);
    }
  };

  useEffect(
    () => () => {
      job.current?.cancel();
    },
    [],
  );

  const stopCut = (): void => {
    if (viaFfmpeg) void api.reeview.cancelFfmpeg();
    else job.current?.cancel();
  };

  // Access tier (1.0.59): free / premium, stored in the project and sent with the export.
  const [accessSaving, setAccessSaving] = useState(false);
  const chooseAccess = async (tier: ContentAccessTier): Promise<void> => {
    setAccessSaving(true);
    try {
      await rv.flush();
      await api.reeview.setAccess(projectId, tier);
      await rv.reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setAccessSaving(false);
    }
  };

  const runExport = async (choice: { versionCode?: number; replace?: boolean } = {}): Promise<void> => {
    setTakenVersion(null);
    const versionCode = choice.versionCode ?? parsePackVersion(versionText) ?? undefined;
    if (versionCode === undefined) {
      toast.push(t("شمارهٔ نسخهٔ بسته معتبر نیست.", "The pack version is not valid."), "bad");
      return;
    }
    setExporting(true);
    try {
      await rv.flush();
      const outcome = await api.reeview.exportPack(projectId, state?.doc.access, { versionCode, ...(choice.replace ? { replaceVersion: true } : {}) });
      setExported(outcome);
      setVersionText(String(outcome.versionCode));
      await rv.reload();
      toast.push(
        outcome.placement === "same"
          ? placementMessage("same", outcome.fileName, t)
          : t(
              `بستهٔ نسخهٔ ${outcome.versionCode} ساخته شد (${formatBytes(outcome.bytes)}).`,
              `Pack v${outcome.versionCode} written (${formatBytes(outcome.bytes)}).`,
            ),
        outcome.placement === "same" ? "info" : "ok",
      );
    } catch (error) {
      if (isVersionTaken(error)) setTakenVersion(versionCode);
      else toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setExporting(false);
    }
  };

  if (rv.error && !state) {
    return (
      <Callout tone="bad" title={t("پروژه باز نشد", "The project could not be opened")}>
        {rv.error}
      </Callout>
    );
  }
  if (!state || !draft || !doc) return <Spinner label={t("در حال باز کردن…", "Opening…")} />;

  const step = (done: boolean, warn: boolean, label: string, detail: string, icon: React.ReactNode): React.ReactElement => (
    <div className={`rv-step${done ? " is-done" : warn ? " is-warn" : ""}`}>
      <span className="rv-step-icon">{done ? <CheckCircle2 size={16} /> : icon}</span>
      <span>
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
    </div>
  );

  return (
    <div className="rv-project">
      <header className="rv-head">
        <button className="crumb-back rv-back" onClick={onBack}>
          <ArrowRight size={15} /> {t("همهٔ فیلم‌ها", "All films")}
        </button>
        <div className="rv-head-title">
          <h2>{draft.title.fa}</h2>
          <span className="muted" dir="ltr">
            {draft.work.originalTitle}
            {draft.work.year ? ` (${draft.work.year})` : ""} · {draft.targetLanguage.toUpperCase()} · {draft.level} ·{" "}
            <span className="mono">{draft.movieId}</span>
          </span>
        </div>
        <span className="rv-head-tools">
          <span className="history-group">
            <button type="button" className="rv-icon" onClick={rv.undo} disabled={!rv.canUndo} title={t("واگرد (Ctrl+Z)", "Undo (Ctrl+Z)")}>
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="rv-icon"
              onClick={rv.redo}
              disabled={!rv.canRedo}
              title={t("ازنو (Ctrl+Shift+Z یا Ctrl+Y)", "Redo (Ctrl+Shift+Z or Ctrl+Y)")}
            >
              <Redo2 size={15} aria-hidden="true" />
            </button>
          </span>
          <span className="tiny muted">
            {rv.saving === "pending" || rv.saving === "saving"
              ? t("در حال ذخیره…", "saving…")
              : rv.saving === "error"
                ? t("ذخیره نشد", "not saved")
                : t("ذخیره شد", "saved")}
          </span>
        </span>
      </header>

      <div className="rv-steps">
        {step(
          errors.length === 0,
          errors.length > 0,
          t("۱. جیسون", "1. JSON"),
          errors.length ? t(`${errors.length} خطا`, `${errors.length} errors`) : t(`${draft.cards.length} کارت`, `${draft.cards.length} cards`),
          <FileJson size={16} />,
        )}
        {step(
          !!video && !state.videoMissing && video.canDecodeVideo !== false && video.canDecodeAudio !== false,
          !!video && (state.videoMissing || video.canDecodeAudio === false || video.canDecodeVideo === false),
          t("۲. فیلم", "2. Film"),
          video ? video.fileName : t("انتخاب نشده", "not linked"),
          <Film size={16} />,
        )}
        {step(
          needFix.length === 0,
          needFix.length > 0,
          t("۳. همگام‌سازی", "3. Sync"),
          needFix.length
            ? t(`${needFix.length} کارت نیاز به اصلاح`, `${needFix.length} need a fix`)
            : t(`همهٔ ${draft.cards.length} کارت تأییدشده`, `all ${draft.cards.length} confirmed`),
          <SlidersHorizontal size={16} />,
        )}
        {step(
          clipsOk === draft.cards.length,
          clipsOk > 0 && clipsOk < draft.cards.length,
          t("۴. برش", "4. Cut"),
          `${clipsOk}/${draft.cards.length}`,
          <Scissors size={16} />,
        )}
        {step(
          doc.exports.length > 0 && !!readiness?.ready,
          false,
          t("۵. بسته", "5. Pack"),
          doc.exports.length ? t(`آخرین: نسخهٔ ${doc.contentVersionCode}`, `last: v${doc.contentVersionCode}`) : t("هنوز نه", "not yet"),
          <Package size={16} />,
        )}
      </div>

      <DropZone kind="video" onFile={(file) => void linkVideo(file)} label={t("رها کنید تا فیلم وصل شود", "Drop to link the film")} className="rv-video-zone">
        <div className="rv-video-bar">
          <Film size={18} aria-hidden="true" />
          {video ? (
            <span className="rv-video-info">
              <strong dir="ltr">{video.fileName}</strong>
              <small dir="ltr">
                {formatBytes(video.bytes)}
                {video.width ? ` · ${video.width}×${video.height}` : ""}
                {video.videoCodec ? ` · ${video.videoCodec}` : ""}
                {video.durationMs ? ` · ${Math.floor(video.durationMs / 60000)} min` : ""}
              </small>
            </span>
          ) : (
            <span className="rv-video-info">
              <strong>{t("فیلم را اینجا رها کنید یا انتخاب کنید", "Drop the film here or choose it")}</strong>
              <small>
                {t(
                  "هر فرمتی: MP4، MKV، AVI، MOV، WMV، WebM، TS/M2TS، MPG/VOB، FLV، 3GP، OGV و… فایل کپی نمی‌شود و داخل بسته نمی‌رود.",
                  "Any format: MP4, MKV, AVI, MOV, WMV, WebM, TS/M2TS, MPG/VOB, FLV, 3GP, OGV… The file is not copied and never goes into the pack.",
                )}
              </small>
            </span>
          )}
          {probing ? <Badge tone="info">{t("در حال بررسی فایل…", "checking the file…")}</Badge> : null}
          {viaFfmpeg ? (
            <Badge tone="info">
              <span title={video?.engineReasons?.join(", ")}>{t("خوانده با ffmpeg", "read by ffmpeg")}</span>
            </Badge>
          ) : null}
          {video?.audioTracks && video.audioTracks.length > 1 ? (
            <label className="rv-inline">
              <span className="tiny">{t("صدای زبان اصلی", "Original audio")}</span>
              <Select
                value={String(track?.id ?? "")}
                onChange={async (value) => rv.accept(await api.reeview.videoProbe(projectId, { audioTrackId: Number(value) }))}
                options={video.audioTracks.map((item) => ({
                  value: String(item.id),
                  label: `${item.language}${item.name ? ` · ${item.name}` : ""}${item.codec ? ` · ${item.codec}` : ""}${item.decodable ? "" : ` (${t("باز نمی‌شود", "no decoder")})`}`,
                }))}
              />
            </label>
          ) : null}
          <Button size="sm" onClick={() => void linkVideo()}>
            {video ? t("فیلم دیگر", "Other film") : t("انتخاب فیلم", "Choose film")}
          </Button>
        </div>
      </DropZone>
      {state.videoMissing ? (
        <Callout tone="warn" title={t("فایل فیلم پیدا نشد", "The film file was not found")}>
          {t(
            "فایل جابه‌جا یا پاک شده. همان فایل را دوباره انتخاب کنید؛ کلیپ‌های بریده‌شده سالم می‌مانند.",
            "It was moved or deleted. Choose the same file again; the clips already cut stay valid.",
          )}
        </Callout>
      ) : null}
      {probeProblems.length && !viaFfmpeg ? (
        <Callout tone="bad" title={t("برنامه خودش این فیلم را نمی‌خواند", "The studio cannot read this film by itself")}>
          <ul className="rv-plain">
            {probeProblems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          {media?.ffmpeg ? (
            <Button size="sm" variant="primary" disabled={converting} onClick={() => void readWithFfmpeg()}>
              {converting ? t("در حال بررسی…", "Checking…") : t("خواندن با ffmpeg (هر فرمتی)", "Read it with ffmpeg (any format)")}
            </Button>
          ) : (
            <p className="tiny">
              {t("ffmpeg در این نصب نیست؛ نصب‌کنندهٔ تازهٔ استودیو را نصب کنید.", "ffmpeg is missing from this installation; install the latest studio.")}
            </p>
          )}
        </Callout>
      ) : null}
      {viaFfmpeg && ff?.phase === "preview" ? (
        <Callout tone="info" title={t("ساخت پیش‌نمایش تایم‌لاین", "Building the timeline preview")}>
          <p className="small">
            {t(
              "این فرمت را ffmpeg می‌خواند. یک نسخهٔ سبک برای دیدن و شنیدن در تایم‌لاین ساخته می‌شود (فقط داخل استودیو، نه در بسته). برش از خود فایل اصلی انجام می‌شود.",
              "ffmpeg reads this format. A light copy is made to watch and hear in the timeline (studio only, never packed). Clips are cut from the original file.",
            )}
          </p>
          <Progress value={Math.round(ff.fraction * 100)} max={100} />
          <Button size="sm" variant="danger" onClick={() => void api.reeview.cancelFfmpeg()}>
            {t("توقف", "Stop")}
          </Button>
        </Callout>
      ) : null}
      {viaFfmpeg && previewError ? (
        <Callout tone="bad" title={t("پیش‌نمایش ساخته نشد", "The preview was not built")}>
          <p className="small mono" dir="ltr">
            {previewError}
          </p>
          <p className="small">{t("برش کارت‌ها همچنان کار می‌کند؛ فقط تایم‌لاین بدون تصویر است.", "Cutting still works; only the timeline has no picture.")}</p>
          <Button size="sm" onClick={() => setPreviewError(null)}>
            {t("دوباره", "Retry")}
          </Button>
        </Callout>
      ) : null}
      {track &&
      video?.audioTracks &&
      video.audioTracks.length > 1 &&
      !["und", ""].includes(track.language) &&
      !REEVIEW_TRACK_LANGUAGES[draft.targetLanguage].includes(track.language.toLowerCase()) ? (
        <Callout tone="warn" title={t("زبان صدای انتخابی با زبان فیلم نمی‌خواند", "The chosen audio is not in the film's language")}>
          {t(
            `صدای ${track.language} انتخاب شده ولی زبان این ReeView «${draft.targetLanguage}» است. صدای زبان اصلی را انتخاب کنید.`,
            `Audio ${track.language} is chosen but this ReeView is ${draft.targetLanguage}. Choose the original-language track.`,
          )}
        </Callout>
      ) : null}

      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "sync", label: t("همگام‌سازی و تایم‌لاین", "Sync & timeline"), icon: SlidersHorizontal },
          { id: "content", label: t("محتوا", "Content"), icon: FileText },
          { id: "censor", label: t("سانسور", "Censorship"), icon: EyeOff, badge: censoredCards || undefined },
          { id: "preview", label: t("پیش‌نمایش", "Preview"), icon: Eye },
          { id: "reels", label: t("ریلز و شبکه‌های اجتماعی", "Reels & social"), icon: Clapperboard },
          { id: "cut", label: t("برش و بسته", "Cut & pack"), icon: Scissors, badge: `${clipsOk}/${draft.cards.length}` },
          { id: "issues", label: t("بررسی", "Checks"), icon: ListChecks, badge: issues.length || undefined },
        ]}
      />

      {tab === "sync" ? (
        <ReeviewTimeline rv={rv} selected={selected} onSelect={setSelected} />
      ) : tab === "content" ? (
        <ReeviewEditor rv={rv} selected={selected} onSelect={setSelected} />
      ) : tab === "censor" ? (
        <ReeviewCensor rv={rv} selected={selected} onSelect={setSelected} />
      ) : tab === "preview" ? (
        <ReeviewSimulator rv={rv} selected={selected} onSelect={setSelected} />
      ) : tab === "reels" ? (
        <ReeviewReels rv={rv} projectId={projectId} selected={selected} onSelect={setSelected} />
      ) : tab === "cut" ? (
        <div className="rv-cut">
          <section className="panel rv-cut-panel">
            <h3>{t("برش همهٔ کارت‌ها با یک کلیک", "Cut every card in one click")}</h3>
            <p className="small muted">
              {t(
                "هر کارت یک فایل MP4 جدا می‌شود (H.264 + AAC، فقط صدای زبان اصلی). برش دقیق روی فریم شروع کارت است. کلیپ‌هایی که آماده‌اند دوباره بریده نمی‌شوند مگر زمان کارت عوض شده باشد. فقط همین کلیپ‌ها داخل بسته می‌روند، نه کل فیلم.",
                "Each card becomes its own MP4 (H.264 + AAC, original audio only), cut frame-exact at the card start. Ready clips are skipped unless the card time changed. Only these clips go into the pack, never the whole film.",
              )}
            </p>
            <div className="rv-sync-row">
              <label className="rv-inline">
                <span>{t("کیفیت", "Quality")}</span>
                <Select
                  value={size}
                  onChange={setSize}
                  options={(Object.keys(CLIP_SIZES) as ClipSize[]).map((key) => ({ value: key, label: t(CLIP_SIZES[key].fa, CLIP_SIZES[key].en) }))}
                  disabled={!!cut}
                />
              </label>
              <label className="rv-inline">
                <input type="checkbox" checked={recutAll} onChange={(event) => setRecutAll(event.target.checked)} disabled={!!cut} />
                <span>{t("همه را از نو ببُر", "Recut all")}</span>
              </label>
              <span className="small muted">
                {t(
                  `${cuttable.length} کارت · حدود ${formatBytes(estimateClipBytes(cuttable, size))}`,
                  `${cuttable.length} cards · about ${formatBytes(estimateClipBytes(cuttable, size))}`,
                )}
              </span>
              {cut ? (
                <Button variant="danger" onClick={stopCut}>
                  {t("توقف", "Stop")}
                </Button>
              ) : (
                <Button variant="primary" icon={Scissors} disabled={blockedCut || cuttable.length === 0} onClick={() => void runCut()}>
                  {cuttable.length ? t(`برش ${cuttable.length} کارت`, `Cut ${cuttable.length} cards`) : t("همه آماده‌اند", "All ready")}
                </Button>
              )}
            </div>
            {blockedCut && !probing ? (
              <p className="tiny warn-text">
                {viaFfmpeg && ff?.phase === "preview"
                  ? t("صبر کنید تا پیش‌نمایش ساخته شود (یا آن را متوقف کنید).", "Wait for the preview to finish (or stop it).")
                  : t("اول یک فیلم قابل‌خواندن وصل کنید.", "Link a readable film first.")}
              </p>
            ) : null}
            {needFix.length > 0 && !cut ? (
              <p className="tiny warn-text">
                {t(
                  `پیشنهاد: قبل از برش، ${needFix.length} کارت «نیاز به اصلاح» (${needFix.join("، ")}) را در تب همگام‌سازی جا بیندازید.`,
                  `Tip: before cutting, fix the ${needFix.length} card(s) marked «needs a fix» (${needFix.join(", ")}) in the sync tab.`,
                )}
              </p>
            ) : null}
            {cut ? (
              <div className="rv-cut-progress">
                <span className="small">
                  {t(`کارت ${cut.index + 1} از ${cut.total} (${cut.cardId})`, `Card ${cut.index + 1} of ${cut.total} (${cut.cardId})`)}
                </span>
                <Progress value={Math.round((cut.index + cut.fraction) * 100)} max={cut.total * 100} />
              </div>
            ) : null}
            {cutErrors.length ? (
              <Callout tone="bad" title={t("بعضی کلیپ‌ها ساخته نشدند", "Some clips failed")}>
                <ul className="rv-plain">
                  {cutErrors.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </Callout>
            ) : null}
            <table className="rv-clip-table">
              <thead>
                <tr>
                  <th>{t("کارت", "Card")}</th>
                  <th>{t("طول", "Length")}</th>
                  <th>{t("کلیپ", "Clip")}</th>
                  <th>{t("حجم", "Size")}</th>
                </tr>
              </thead>
              <tbody>
                {draft.cards.map((card) => {
                  const clip = doc.clips[card.id];
                  const status = clipStatus(card, clip, video?.key);
                  return (
                    <tr key={card.id}>
                      <td>
                        <span className="mono">{card.id}</span> {card.titleFa}
                      </td>
                      <td className="mono" dir="ltr">
                        {((card.endMs - card.startMs) / 1000).toFixed(1)} s
                      </td>
                      <td>
                        <Badge tone={status === "ok" ? "ok" : status === "stale" ? "warn" : "muted"}>
                          {status === "ok" ? t("آماده", "ready") : status === "stale" ? t("قدیمی", "out of date") : t("ندارد", "none")}
                        </Badge>
                        {cut?.cardId === card.id ? <Badge tone="info">{Math.round(cut.fraction * 100)}%</Badge> : null}
                      </td>
                      <td className="mono" dir="ltr">
                        {clip ? `${formatBytes(clip.bytes)} · ${clip.width}×${clip.height}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="panel rv-cut-panel">
            <h3>{t("ساخت بسته", "Build the pack")}</h3>
            <p className="small muted">
              {t(
                "reeview.json و کلیپ‌ها در یک فایل ‎.rdpack‎ رمزشده (همان قالب آهنگ‌ها) در پوشهٔ آرشیو، کنار بقیهٔ بسته‌های همین زبان. خود فیلم هرگز داخل بسته نمی‌رود. همین کارت‌ها و کلیپ‌ها با همین نسخه همیشه دقیقاً همان فایل را می‌سازند.",
                "reeview.json and the clips sealed in one encrypted .rdpack (same container as songs) in the archive folder. The film itself never ships. The same cards and clips with the same version always give exactly the same file.",
              )}
            </p>
            {readiness && !readiness.ready ? (
              <Callout tone="warn" title={t("هنوز آماده نیست", "Not ready yet")}>
                <ul className="rv-plain">
                  {readiness.blockersFa.map((item, index) => (
                    <li key={index}>{t(item, readiness.blockersEn[index])}</li>
                  ))}
                </ul>
              </Callout>
            ) : null}
            <AccessTierPicker
              tier={doc.access ?? null}
              onChange={(tier) => void chooseAccess(tier)}
              contentFile="reeview.json"
              disabled={exporting || accessSaving}
            />
            <PackVersionField info={versionInfo} value={versionText} onChange={setVersionText} disabled={exporting} />
            <VersionTakenModal
              version={takenVersion}
              highest={versionInfo?.highest ?? 0}
              onClose={() => setTakenVersion(null)}
              onRaise={(next) => {
                setVersionText(String(next));
                void runExport({ versionCode: next });
              }}
              onReplace={() => void runExport({ versionCode: takenVersion ?? undefined, replace: true })}
            />
            <Button variant="primary" icon={Package} disabled={!readiness?.ready || exporting || !!cut || !doc.access} onClick={() => void runExport()}>
              {exporting ? t("در حال ساخت…", "Building…") : t("ساخت بسته", "Build pack")}
            </Button>
            {exported ? (
              <Callout tone="ok" title={t(`نسخهٔ ${exported.versionCode} ساخته و دوباره بررسی شد`, `v${exported.versionCode} written and re-checked`)}>
                <div className="mono tiny" dir="ltr">
                  {exported.packPath}
                  <br />
                  {formatBytes(exported.bytes)} · {exported.clips} clips · sha256 {exported.sha256.slice(0, 16)}…
                  <br />
                  {exported.catalogPath}
                </div>
                <div className="tiny muted">{t("catalog.json کنار بسته: مشخصات کامل فیلم برای پنل مدیریت محتوا.", "catalog.json next to the pack: the full film record for the content panel.")}</div>
                <div className="tiny">
                  {t(ACCESS_LABELS[exported.access.tier].fa, ACCESS_LABELS[exported.access.tier].en)}
                  {" · "}
                  {t("داخل reeview.json", "inside reeview.json")}
                </div>
                {exported.storage ? (
                  <div>
                    <PackStorageNote storage={exported.storage} />
                  </div>
                ) : null}
              </Callout>
            ) : null}
            {doc.exports.length ? (
              <ul className="rv-plain tiny muted" dir="ltr">
                {doc.exports
                  .slice()
                  .reverse()
                  .slice(0, 5)
                  .map((record) => (
                    <li key={record.fileName}>
                      v{record.contentVersionCode} · {formatBytes(record.bytes)} · {record.at.slice(0, 16).replace("T", " ")}
                      {record.access ? ` · ${record.access}` : ""}
                    </li>
                  ))}
              </ul>
            ) : null}
            <Button
              size="sm"
              icon={FileJson}
              onClick={async () => {
                const saved = await api.reeview.saveJson(projectId);
                if (saved) toast.push(t("جیسون با زمان‌های اصلاح‌شده ذخیره شد.", "JSON with the corrected times saved."), "ok");
              }}
            >
              {t("ذخیرهٔ جیسون با زمان‌های اصلاح‌شده", "Save JSON with corrected times")}
            </Button>
          </section>
        </div>
      ) : (
        <div className="rv-checks panel">
          {issues.length === 0 ? (
            <Callout tone="ok" title={t("مشکلی پیدا نشد", "No problems found")} />
          ) : (
            <ul className="rv-issues">
              {issues.map((item, index) => {
                const cardId = /^cards\.(c-\d+)/.exec(item.path)?.[1];
                return (
                  <li key={index} className={`is-${item.severity}`}>
                    {item.severity === "error" ? <TriangleAlert size={13} /> : null}
                    <span className="mono tiny">{item.path}</span> {item.message}
                    {cardId ? (
                      <button
                        className="rv-link"
                        onClick={() => {
                          setSelected(cardId);
                          setTab(["R4", "R5", "R8", "R9", "R10", "R16", "W2", "W6", "W7", "W10"].includes(ruleCode(item)) ? "sync" : "content");
                        }}
                      >
                        {t("باز کردن", "Open")}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
