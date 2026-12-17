import React, { useEffect, useState } from "react";
import { Check, Circle } from "lucide-react";
import type { MediaInfo, ProjectDetail, ReetalkDraft } from "@shared/types";
import { api } from "../api";
import { useLang } from "../i18n";
import { CoverBox } from "./CoverBox";
import { DropZone } from "./DropZone";
import { formatBytes, formatDate, formatSeconds, shortHash } from "../format";
import { Button, Callout, KeyValue, Mono, Section, useToast } from "./ui";
import { ConvertWavButton, TtsGenerateButton, TtsGenerateDialog } from "./Tts";
import { CoverGenerateButton, CoverGenerateDialog } from "./CoverImage";

/**
 * Read-only overview for a ReeTalk dialogue project: the content arrives
 * validated from the content agent and is never edited here — only the
 * recorded audio and the optional cover (1.0.24) are managed from this tab.
 */
export function ReeTalkOverviewTab({
  detail,
  content,
  reload,
  onOpenTimeline,
}: {
  detail: ProjectDetail;
  content: ReetalkDraft;
  reload: () => Promise<void>;
  onOpenTimeline: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [ttsOpen, setTtsOpen] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setCoverUrl(null);
    if (!detail.media?.coverPath) return undefined;
    void api.media.playUrl(detail.summary.projectId, "cover").then((url) => {
      if (active) setCoverUrl(url);
    });
    return () => {
      active = false;
    };
  }, [detail.media?.coverPath, detail.summary.projectId]);

  const selectAudio = async (file?: File): Promise<void> => {
    setBusy("audio");
    try {
      const outcome = await api.media.selectAudio(detail.summary.projectId, file);
      if (outcome) {
        toast.push(
          t(
            `صوت «${outcome.media.audioFileName}» کپی و ثبت شد. زمان‌های قبلی نیازمند بازبینی‌اند.`,
            `Audio "${outcome.media.audioFileName}" copied and recorded. Previous timings now need review.`,
          ),
          outcome.warnings.length ? "warn" : "ok",
        );
        for (const warning of outcome.warnings) toast.push(warning.message, "warn");
      }
      await reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const selectCover = async (file?: File): Promise<void> => {
    setBusy("cover");
    try {
      const outcome = await api.media.selectCover(detail.summary.projectId, file);
      await reload();
      if (outcome) toast.push(t("کاور ثبت شد.", "Cover recorded."), "ok");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const removeCover = async (): Promise<void> => {
    setBusy("cover");
    try {
      await api.media.removeCover(detail.summary.projectId);
      await reload();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const media: MediaInfo | null = detail.media;
  const gates = detail.preflight.gates.filter((gate) => ["audio", "duration", "timed", "timing", "cover", "content"].includes(gate.key));
  const questionsByStage = {
    gist: content.learning.questions.filter((question) => question.stage === "gist").length,
    detail: content.learning.questions.filter((question) => question.stage === "detail").length,
    review: content.learning.questions.filter((question) => question.stage === "review").length,
  };
  const grammarTables = content.learning.grammar.reduce((total, card) => total + card.tables.length, 0);

  return (
    <div className="tab-body">
      <Section
        title={t("شناسنامهٔ مکالمه", "Dialogue identity")}
        description={t(
          "این مقادیر داخل dialogue.json بستهٔ نهایی می‌روند. متن‌ها را در زبانه‌های «گفت‌وگو» و «آموزش» ویرایش کنید یا با «جایگزینی JSON» نسخهٔ تازه را بارگذاری کنید؛ شناسه و زبان ثابت می‌مانند.",
          "These values ship inside dialogue.json. Edit texts in the Dialogue and Learning tabs, or load an updated file with Replace JSON; the id and language stay fixed.",
        )}
      >
        <KeyValue
          items={[
            { label: t("عنوان", "title"), value: `${content.title.fa} — ${content.title.en}` },
            { label: "dialogueId", value: <Mono>{content.dialogueId}</Mono> },
            { label: "categoryId", value: <Mono>{content.categoryId}</Mono> },
            { label: t("زبان مقصد", "target"), value: <Mono>{content.targetLanguage} · {content.locale}</Mono> },
            { label: t("سطح", "level"), value: content.level },
            {
              label: t("گویندگان", "speakers"),
              value: content.speakers.map((speaker) => `${speaker.name} (${speaker.id}, ${speaker.gender})`).join(" · "),
            },
            { label: t("تعداد نوبت", "turns"), value: `${content.turns.length}` },
            { label: t("هدف آموزشی", "objective"), value: `${content.objective.fa} — ${content.objective.en}` },
          ]}
        />
        <p className="tiny">
          {t("شناسهٔ خام:", "Raw snapshot:")} <Mono title={detail.rawJsonPath}>{shortHash(detail.rawSha256)}</Mono> ·{" "}
          {t("دسته‌های ثبت‌شده:", "recorded revision snapshots:")} {detail.revisionCount} ·{" "}
          {t("نسخهٔ محتوا:", "content version:")} v{String(detail.preflight.nextVersionCode).padStart(6, "0")}
        </p>
      </Section>

      <DropZone
        kind="audio"
        disabled={busy !== null}
        onFile={(file) => void selectAudio(file)}
        label={media ? t("رها کنید تا صوت جایگزین شود", "Drop to replace the audio") : t("رها کنید تا صوت اضافه شود", "Drop to add the audio")}
      >
        <Section
          title={t("صوت ضبط‌شده و کاور", "Recorded audio and cover")}
          description={t(
            "بستهٔ ری‌تاک شامل dialogue.json و صوت گویندگان است. کاور اختیاری است: اگر انتخاب شود داخل بسته هم می‌رود و همیشه یک نسخه‌اش (cover.jpg) کنار بسته در پوشهٔ پکیج قرار می‌گیرد.",
            "A ReeTalk pack holds dialogue.json and the recorded dialogue audio. The cover is optional: when selected it ships inside the pack too, and a copy (cover.jpg) always sits next to the pack in the package folder.",
          )}
          actions={
            <span className="row gap-sm">
              <span className="drop-hint tiny">{t("یا فایل را اینجا بکشید و رها کنید", "or drag & drop the file here")}</span>
              <Button variant="primary" size="sm" onClick={() => void selectAudio()} disabled={busy !== null}>
                {media ? t("تعویض صوت", "Replace audio") : t("انتخاب صوت ضبط‌شده", "Select recorded audio")}
              </Button>
            </span>
          }
        >
          {media ? (
            <div className="media-grid">
              <KeyValue
                items={[
                  { label: t("نام فایل", "file"), value: <Mono>{media.audioFileName}</Mono> },
                  { label: t("منبع اصلی", "source"), value: media.sourceName },
                  { label: t("نوع", "mime"), value: media.mimeType },
                  { label: t("حجم", "size"), value: formatBytes(media.bytes) },
                  { label: t("مدت", "duration"), value: `${formatSeconds(media.durationMs)} (${media.durationMs} ms)` },
                  { label: t("هش SHA-256", "sha256"), value: <Mono title={media.audioSha256}>{shortHash(media.audioSha256)}</Mono> },
                  { label: t("وارد‌شده در", "imported"), value: formatDate(media.importedAt) },
                ]}
              />
              <CoverBox
                coverUrl={coverUrl}
                media={detail.media}
                busy={busy !== null}
                onSelect={() => void selectCover()}
                onDropFile={(file) => void selectCover(file)}
                onRemove={() => void removeCover()}
              />
            </div>
          ) : (
            <Callout tone="warn" title={t("صوت هنوز انتخاب نشده است", "No audio selected yet")}>
              {t(
                "تا انتخاب صوت گویندگان، تایم‌لاین و خروجی قفل‌اند. فایل خام ایجنت هرگز صوت ندارد؛ صوت را خودت ضبط و انتخاب می‌کنی.",
                "Timeline and export stay locked until the recorded dialogue audio is selected. The agent draft never ships audio; you record and select it here.",
              )}
            </Callout>
          )}
          <div className="tts-actions">
            <TtsGenerateButton onClick={() => setTtsOpen(true)} disabled={busy !== null} />
            {media?.extension === "wav" ? <ConvertWavButton projectId={detail.summary.projectId} kind="audio" onDone={reload} /> : null}
            <span className="tiny muted">
              {t(
                "بدون ضبط: Gemini دو گوینده را با دو صدای جدا (بر اساس جنسیت) می‌خواند و MP3 ۱۲۸ کیلوبیت مستقیم اینجا قرار می‌گیرد.",
                "No recording needed: Gemini reads both speakers with two distinct voices (by gender) and a 128 kbps MP3 lands here directly.",
              )}
            </span>
          </div>
          <div className="tts-actions cover-gen-actions">
            <CoverGenerateButton onClick={() => setCoverOpen(true)} disabled={busy !== null} />
            <span className="tiny muted">
              {t(
                "کاور ۵:۳ به سبک ثابت استودیو: دو گوینده، بدون هیچ متن. Gemini صحنه را از روی گفت‌وگو می‌نویسد و قبل از ثبت، تصویر را می‌بینید.",
                "A 5:3 cover in the studio's fixed style: the two speakers, no text. Gemini writes the scene from the dialogue and you see the image before it is attached.",
              )}
            </span>
          </div>
          {!media?.coverPath ? (
            <Callout tone="info" title={t("بدون کاور", "No cover")}>
              {t(
                "خروجی بدون کاور هم ساخته می‌شود (فقط dialogue.json و صوت). اپ اندروید از نسخهٔ 0.1.5 این بسته را نصب می‌کند و تصویر را از لینک کاتالوگ (coverUrl) نشان می‌دهد؛ نسخهٔ 0.1.4 و قبل‌تر بستهٔ بدون کاور را نصب نمی‌کنند.",
                "The pack is built without a cover too (dialogue.json + audio only). The Android app installs it from 0.1.5 on and shows the catalog image link (coverUrl); 0.1.4 and older refuse a cover-less pack.",
              )}
            </Callout>
          ) : null}
        </Section>
      </DropZone>
      <TtsGenerateDialog
        open={ttsOpen}
        onClose={() => setTtsOpen(false)}
        projectId={detail.summary.projectId}
        target="dialogue"
        onDone={reload}
        onSyncNow={onOpenTimeline}
      />
      <CoverGenerateDialog open={coverOpen} onClose={() => setCoverOpen(false)} projectId={detail.summary.projectId} onApplied={reload} />

      <Section
        title={t("بلوک‌های یادگیری", "Learning blocks")}
        description={t(
          "خلاصهٔ محتوای آموزشی مکالمه؛ برای ویرایش به زبانهٔ «آموزش و سؤال» بروید.",
          "Summary of the dialogue's learning content; edit it in the Learning & questions tab.",
        )}
      >
        <div className="stat-grid">
          <div className="stat-tile">
            <span className="stat-value">{content.learning.words.length}</span>
            <span className="stat-label">{t("واژه", "words")}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-value">{content.learning.grammar.length}</span>
            <span className="stat-label">{t("دستور زبان (+ جدول)", "grammar (+tables)")}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-value">{content.learning.sentences.length}</span>
            <span className="stat-label">{t("جمله/اصطلاح", "sentences & expressions")}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-value">{content.learning.notes.length}</span>
            <span className="stat-label">{t("نکته", "notes")}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-value">{content.turns.length}</span>
            <span className="stat-label">{t("نوبت گفت‌وگو", "dialogue turns")}</span>
          </div>
        </div>
        <p className="tiny">
          {t("جدول‌های دستور زبان:", "grammar tables:")} {grammarTables} · {t("سؤال‌ها:", "questions:")}{" "}
          {t(`درک کلی ${questionsByStage.gist} · جزئی ${questionsByStage.detail} · مرور ${questionsByStage.review}`, `gist ${questionsByStage.gist} · detail ${questionsByStage.detail} · review ${questionsByStage.review}`)}
        </p>
      </Section>

      <Section
        title={t("آمادگی خروجی", "Export readiness")}
        actions={
          <Button size="sm" variant="ghost" onClick={onOpenTimeline}>
            {t("رفتن به تایم‌لاین", "Open timeline")}
          </Button>
        }
      >
        <ul className="gate-list">
          {gates.map((gate) => (
            <li key={gate.key} className={gate.ok ? "gate-ok" : "gate-blocked"}>
              <span className="gate-dot">{gate.ok ? <Check size={13} strokeWidth={2.6} aria-hidden="true" /> : <Circle size={7} fill="currentColor" aria-hidden="true" />}</span>
              <span className="gate-label">{t(gate.labelFa, gate.labelEn)}</span>
              <span className="gate-detail">{gate.detail}</span>
            </li>
          ))}
        </ul>
        {detail.issues.length ? (
          <Callout tone="bad" title={t(`${detail.issues.length} خطای محتوایی`, `${detail.issues.length} content errors`)}>
            <ul className="issue-list">
              {detail.issues.slice(0, 12).map((issue, index) => (
                <li key={`${issue.path}-${index}`}>
                  <Mono>{issue.path}</Mono> {issue.message}
                </li>
              ))}
            </ul>
          </Callout>
        ) : null}
        {detail.warnings.length ? (
          <Callout tone="warn" title={t("هشدارها", "Warnings")}>
            <ul className="issue-list">
              {detail.warnings.slice(0, 8).map((issue, index) => (
                <li key={`${issue.path}-${index}`}>
                  <Mono>{issue.path}</Mono> {issue.message}
                </li>
              ))}
            </ul>
          </Callout>
        ) : null}
      </Section>
    </div>
  );
}
