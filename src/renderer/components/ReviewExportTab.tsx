import React, { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import { isReeTalkContent, type DraftContent, type ExportOutcome, type ExportSummary, type ProjectDetail } from "@shared/types";
import type { ClassState } from "@shared/classStore";
import type { VoicesState } from "@shared/voicesStore";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes, formatDate, shortHash } from "../format";
import { normalizeHostFileName } from "@shared/packNames";
import { Badge, Button, Callout, CopyButton, Field, Modal, Mono, Section, TextInput, useToast } from "./ui";
import { ACCESS_LABELS, type ContentAccessTier } from "@shared/access";
import { AccessTierPicker } from "./AccessTierPicker";
import { PackStorageNote } from "./PackStorageNote";
import { practiceSummary } from "@shared/practice";
import type { PracticeSummary } from "@shared/types";

/**
 * Export is one button.
 *
 * Keys and the version are resolved by the main process (both kinds are pack-only), so
 * there is no key picker, no approval ceremony and no gate checklist here. The
 * only things that stop an export are the ones that would make the package
 * wrong: missing audio, unmeasured duration, untimed or out-of-order lines, or
 * invalid lesson content — and those are reported as a short sentence.
 */
export function ReviewExportTab({
  detail,
  onChanged,
  onOpenTimeline,
  onOpenClass,
  onOpenVoices,
  onOpenQuiz,
}: {
  detail: ProjectDetail;
  onChanged: () => Promise<void>;
  onOpenTimeline: () => void;
  onOpenStats?: () => void;
  onOpenClass?: () => void;
  onOpenVoices?: () => void;
  onOpenQuiz?: () => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExportOutcome | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [displayVersion, setDisplayVersion] = useState("1.0.0");
  const [filling, setFilling] = useState(false);

  const isTalk = isReeTalkContent(detail.content);
  // Access tier (1.0.59): chosen per content id before the export button unlocks.
  const [accessSaving, setAccessSaving] = useState(false);
  const accessTier = detail.accessTier;
  const chooseAccess = async (tier: ContentAccessTier): Promise<void> => {
    if (tier === accessTier) return;
    setAccessSaving(true);
    try {
      await api.projects.setAccess(detail.summary.projectId, tier);
      await onChanged();
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setAccessSaving(false);
    }
  };
  // Song class: shown before the export, so a pack never leaves without the class unnoticed.
  const hasClass = !isTalk && !!(detail.content as DraftContent).class;
  const [classState, setClassState] = useState<ClassState | null>(null);
  const [classAsk, setClassAsk] = useState(false);
  const projectId = detail.summary.projectId;
  useEffect(() => {
    if (!hasClass) {
      setClassState(null);
      return undefined;
    }
    let active = true;
    void api.songClass
      .state(projectId)
      .then((value) => active && setClassState(value))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hasClass, projectId, detail]);
  const classComplete = !!classState?.readiness.complete;
  const classGoesIn = hasClass && classComplete;
  const classBlockers = classState ? (lang === "fa" ? classState.readiness.blockersFa : classState.readiness.blockersEn) : [];
  // Teacher voices (1.0.48): the same visibility as the class.
  const hasVoices = !isTalk && !!(detail.content as DraftContent).voices;
  const [voicesState, setVoicesState] = useState<VoicesState | null>(null);
  useEffect(() => {
    if (!hasVoices) {
      setVoicesState(null);
      return undefined;
    }
    let active = true;
    void api.voices
      .state(projectId)
      .then((value) => active && setVoicesState(value))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hasVoices, projectId, detail]);
  const voicesComplete = !!voicesState?.readiness.complete;
  const voicesGoIn = hasVoices && voicesComplete;
  const voicesBlockers = voicesState ? (lang === "fa" ? voicesState.readiness.blockersFa : voicesState.readiness.blockersEn) : [];
  const classMissing = hasClass && !!classState && !classGoesIn;
  const voicesMissing = hasVoices && !!voicesState && !voicesGoIn;
  const lineCount = isReeTalkContent(detail.content) ? detail.content.turns.length : detail.content.lyrics.length;
  const timedCount = detail.marks.filter((mark) => mark.startMs !== null).length;
  const audioReady = !!detail.media && detail.media.durationMs > 0;
  const ready = audioReady && timedCount === lineCount && lineCount > 0;
  // 1.0.40: imported (lyrics[].sync) timings nobody has listened to yet. A reminder, never a gate.
  const importedPending = detail.marks.filter((mark) => mark.source === "imported" && mark.startMs !== null && !mark.reviewed).length;

  const askExport = (): void => {
    if (!accessTier) {
      toast.push(t("اول نوع دسترسی بسته را انتخاب کنید: رایگان یا پریمیوم.", "Choose the pack access first: free or premium."), "bad");
      return;
    }
    if (classMissing || voicesMissing) setClassAsk(true);
    else void runExport();
  };

  const runExport = async (): Promise<void> => {
    setClassAsk(false);
    setBusy(true);
    try {
      const outcome = await api.exports.quick(detail.summary.projectId, {
        displayVersion: advanced ? displayVersion.trim() || undefined : undefined,
        ...(accessTier ? { access: accessTier } : {}),
      });
      setResult(outcome);
      await onChanged();
      toast.push(
        t(`فایل خروجی ساخته شد: ${outcome.packPath.split(/[\\/]/).pop() ?? ""}`, `Export written: ${outcome.packPath.split(/[\\/]/).pop() ?? ""}`),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(false);
    }
  };

  const fillTimings = async (): Promise<void> => {
    setFilling(true);
    try {
      await api.marks.distribute(detail.summary.projectId);
      await onChanged();
      toast.push(
        t(
          "زمان‌ها یکنواخت توزیع شد. اگر جایی دقیق نیست، در تایم‌لاین اصلاح کنید.",
          "Times were spread evenly. Adjust anything that feels off in the timeline.",
        ),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setFilling(false);
    }
  };

  const openFolder = async (target: string): Promise<void> => {
    try {
      await api.app.showItemInFolder(target);
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  };

  const exports: ExportSummary[] = detail.exports;

  return (
    <div className="tab-body" data-native-undo="">
      <Section
        title={t("ساخت فایل خروجی", "Build the output file")}
        description={
          isTalk
            ? t(
                "یک کلیک: فقط بستهٔ .rdpack (و اگر کاور دارد، cover کنار آن) در پوشهٔ آرشیو ساخته می‌شود؛ latest.json و manifests دیگر لازم نیست. شمارهٔ نسخه داخل dialogue.json است و پنل آن را از خود فایل می‌خواند. کلیدها و نسخه را خود برنامه مدیریت می‌کند.",
                "One click: only the .rdpack (plus the cover next to it, if any) is written to the archive folder; no latest.json or manifests/ any more. The version is inside dialogue.json and the panel reads it from the file. The app manages the keys and the version.",
              )
            : t(
                "یک کلیک: فقط بستهٔ .rdpack (و یک cover برای لینک تصویر در پنل، کنار آن) در پوشهٔ آرشیو ساخته می‌شود؛ latest.json و manifests دیگر ساخته نمی‌شوند. شمارهٔ نسخه داخل lesson.json (release) است و پنل آن را از خود فایل می‌خواند. کلیدها و نسخه را خود برنامه مدیریت می‌کند.",
                "One click: only the .rdpack (plus a cover next to it for the panel's image link) is written to the archive folder; no latest.json or manifests/ any more. The version is inside lesson.json (release) and the panel reads it from the file. The app manages the keys and the version.",
              )
        }
      >
        <div className="export-hero">
          <div className="export-hero-text">
            <div className="export-checks">
              <Badge tone={audioReady ? "ok" : "warn"}>{audioReady ? t("صوت آماده", "audio ready") : t("صوت انتخاب نشده", "no audio yet")}</Badge>
              <Badge tone={timedCount === lineCount ? "ok" : "warn"}>
                {t(`${timedCount}/${lineCount} سطر زمان‌دار`, `${timedCount}/${lineCount} lines timed`)}
              </Badge>
              <Badge tone="info">{t(`نسخهٔ بعدی: ${detail.preflight.nextVersionCode}`, `next version: ${detail.preflight.nextVersionCode}`)}</Badge>
              <Badge tone={accessTier ? (accessTier === "premium" ? "warn" : "ok") : "bad"}>
                {accessTier ? t(ACCESS_LABELS[accessTier].fa, ACCESS_LABELS[accessTier].en) : t("دسترسی انتخاب نشده", "access not chosen")}
              </Badge>
            </div>
            <p className="muted tiny">
              {ready
                ? t("همه‌چیز آماده است؛ دکمه را بزنید.", "Everything needed is in place — press the button.")
                : audioReady
                  ? t("برای خروجی، همهٔ سطرها باید زمان شروع داشته باشند.", "Every lyric line needs a start time before exporting.")
                  : t("اول فایل صوتی را از سیستم انتخاب کنید.", "Select the audio file from your system first.")}
            </p>
          </div>
          <div className="export-hero-actions">
            {!audioReady ? (
              <Button variant="ghost" onClick={onOpenTimeline}>
                {t("رفتن به صوت و تایم‌لاین", "Go to audio & timeline")}
              </Button>
            ) : timedCount !== lineCount ? (
              <>
                <Button variant="ghost" onClick={onOpenTimeline}>
                  {t("رفتن به تایم‌لاین", "Go to the timeline")}
                </Button>
                <Button onClick={() => void fillTimings()} disabled={filling}>
                  {filling ? t("در حال پرکردن…", "Filling…") : t(`پرکردن خودکار ${lineCount - timedCount} سطر`, `Auto-fill ${lineCount - timedCount} lines`)}
                </Button>
              </>
            ) : null}
            <Button variant="primary" onClick={askExport} disabled={busy || !accessTier} title={accessTier ? undefined : t("اول رایگان یا پریمیوم را انتخاب کنید", "Choose free or premium first")}>
              {busy ? t("در حال ساخت…", "Building…") : t("دریافت فایل خروجی", "Get the output file")}
            </Button>
          </div>
        </div>

        <AccessTierPicker
          tier={accessTier}
          onChange={(tier) => void chooseAccess(tier)}
          contentFile={isTalk ? "dialogue.json" : "lesson.json"}
          disabled={busy || accessSaving}
        />

        {hasClass && classState ? (
          <Callout tone={classGoesIn ? "ok" : "warn"} title={t("کلاس آموزش در این بسته", "Song class in this pack")}>
            <div className="stack">
              <span>
                {classGoesIn
                  ? t(
                      "کلاس کامل است و همراه دو فایل صدایش (معلم و گوینده) داخل بسته می‌رود.",
                      "The class is complete and goes into the pack with both recordings.",
                    )
                  : t("کلاس هنوز کامل نیست، پس بسته بدون کلاس ساخته می‌شود:", "The class is not complete yet, so the pack is built without it:")}
              </span>
              {!classComplete ? (
                <ul className="tiny">
                  {classBlockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {!classComplete && onOpenClass ? (
                <div className="row gap-sm wrap">
                  <Button size="sm" variant="ghost" onClick={onOpenClass}>
                    {t("رفتن به زبانهٔ کلاس", "Go to the Class tab")}
                  </Button>
                </div>
              ) : null}
            </div>
          </Callout>
        ) : null}

        {hasVoices && voicesState ? (
          <Callout tone={voicesGoIn ? "ok" : "warn"} title={t("ویس‌ها در این بسته", "Teacher voices in this pack")}>
            <div className="stack">
              <span>
                {voicesGoIn
                  ? t(
                      `ویس‌ها کامل‌اند و با ${voicesState.readiness.boxes.length} فایل صدا (یکی برای هر باکس) داخل بسته می‌روند.`,
                      `The voices are complete and go into the pack with ${voicesState.readiness.boxes.length} audio file(s), one per box.`,
                    )
                  : t("ویس‌ها هنوز کامل نیستند، پس بسته بدون ویس ساخته می‌شود:", "The voices are not complete yet, so the pack is built without them:")}
              </span>
              {!voicesComplete ? (
                <ul className="tiny">
                  {voicesBlockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {!voicesComplete && onOpenVoices ? (
                <div className="row gap-sm wrap">
                  <Button size="sm" variant="ghost" onClick={onOpenVoices}>
                    {t("رفتن به زبانهٔ ویس‌ها", "Go to the Voices tab")}
                  </Button>
                </div>
              ) : null}
            </div>
          </Callout>
        ) : null}

        {!isTalk ? <PracticeBeforeExport content={detail.content as DraftContent} onOpenQuiz={onOpenQuiz} /> : null}

        <Modal
          open={classAsk}
          title={
            classMissing && voicesMissing
              ? t("کلاس و ویس‌ها داخل این بسته نمی‌روند", "The class and the voices will not be in this pack")
              : voicesMissing
                ? t("ویس‌ها داخل این بسته نمی‌روند", "The voices will not be in this pack")
                : t("کلاس داخل این بسته نمی‌رود", "The class will not be in this pack")
          }
          onClose={() => setClassAsk(false)}
          footer={
            <>
              <Button onClick={() => setClassAsk(false)}>{t("انصراف", "Cancel")}</Button>
              {classMissing && !classComplete && onOpenClass ? (
                <Button
                  onClick={() => {
                    setClassAsk(false);
                    onOpenClass();
                  }}
                >
                  {t("رفتن به زبانهٔ کلاس", "Go to the Class tab")}
                </Button>
              ) : null}
              {voicesMissing && !voicesComplete && onOpenVoices ? (
                <Button
                  onClick={() => {
                    setClassAsk(false);
                    onOpenVoices();
                  }}
                >
                  {t("رفتن به زبانهٔ ویس‌ها", "Go to the Voices tab")}
                </Button>
              ) : null}
              <Button variant="primary" onClick={() => void runExport()}>
                {classMissing && voicesMissing
                  ? t("خروجی بدون آن‌ها", "Export without them")
                  : voicesMissing
                    ? t("خروجی بدون ویس‌ها", "Export without the voices")
                    : t("خروجی بدون کلاس", "Export without the class")}
              </Button>
            </>
          }
        >
          <div className="stack">
            {classMissing && !classComplete ? (
              <>
                <p>{t("کلاس هنوز کامل نیست:", "The class is not complete yet:")}</p>
                <ul>
                  {classBlockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {voicesMissing && !voicesComplete ? (
              <>
                <p>{t("ویس‌ها هنوز کامل نیستند:", "The voices are not complete yet:")}</p>
                <ul>
                  {voicesBlockers.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </Modal>

        {result ? (
          <div className="export-result">
            <div className="row between wrap gap">
              <h3 className="row gap-sm">
                <CircleCheck size={18} aria-hidden="true" />
                {t("آماده است", "Done")}
              </h3>
              <Badge tone={result.usedTestKeys ? "warn" : "ok"}>{result.usedTestKeys ? "test keys" : "studio keys"}</Badge>
            </div>
            <div className="kv">
              <div>
                <dt>file</dt>
                <dd>
                  <Mono>{result.packPath.split(/[\\/]/).pop()}</Mono>
                </dd>
              </div>
              <div>
                <dt>{t("حجم", "size")}</dt>
                <dd>{formatBytes(result.packSize)}</dd>
              </div>
              <div>
                <dt>sha256</dt>
                <dd>
                  <Mono>{shortHash(result.packSha256, 20)}</Mono>
                  <CopyButton value={result.packSha256} label={t("کپی", "copy")} />
                </dd>
              </div>
              {result.manifestSha256 ? (
                <div>
                  <dt>latest.json</dt>
                  <dd>
                    <Mono>{shortHash(result.manifestSha256, 16)}</Mono>
                  </dd>
                </div>
              ) : null}
              {result.coverPath ? (
                <div>
                  <dt>cover</dt>
                  <dd className="path-cell">
                    <Mono>{result.coverPath.split(/[\\/]/).pop()}</Mono>
                    <CopyButton value={result.coverPath} label={t("کپی مسیر", "Copy path")} />
                  </dd>
                </div>
              ) : null}
              {!isTalk ? (
                <div>
                  <dt>{t("نسخه در lesson.json", "version in lesson.json")}</dt>
                  <dd>
                    {result.releaseEmbedded
                      ? t(`بله (release، نسخهٔ ${result.versionCode})`, `yes (release, v${result.versionCode})`)
                      : t("خیر (بستهٔ قدیمی؛ فقط در نام فایل)", "no (older pack; file name only)")}
                  </dd>
                </div>
              ) : (
                <div>
                  <dt>{t("نسخه در dialogue.json", "version in dialogue.json")}</dt>
                  <dd>{t(`بله (contentVersionCode، نسخهٔ ${result.versionCode})`, `yes (contentVersionCode, v${result.versionCode})`)}</dd>
                </div>
              )}
              {result.access ? (
                <div>
                  <dt>{t("نوع دسترسی", "access")}</dt>
                  <dd>
                    <Badge tone={result.access.tier === "premium" ? "warn" : "ok"}>{t(ACCESS_LABELS[result.access.tier].fa, ACCESS_LABELS[result.access.tier].en)}</Badge>
                    <span className="tiny muted"> {t(`داخل ${isTalk ? "dialogue.json" : "lesson.json"} (access)`, `inside ${isTalk ? "dialogue.json" : "lesson.json"} (access)`)}</span>
                  </dd>
                </div>
              ) : null}
              {result.practice ? (
                <div>
                  <dt>{t("تمرین‌ها", "practice")}</dt>
                  <dd>
                    <PracticeSummaryNote summary={result.practice} />
                  </dd>
                </div>
              ) : null}
              {result.storage ? (
                <div>
                  <dt>{t("حجم در گوشی", "size on the phone")}</dt>
                  <dd>
                    <PackStorageNote storage={result.storage} />
                  </dd>
                </div>
              ) : null}
              {result.classPublished !== undefined ? (
                <div>
                  <dt>{t("کلاس آهنگ", "song class")}</dt>
                  <dd>
                    {result.classPublished ? (
                      <Badge tone="ok">{t("داخل بسته (با دو فایل صدا)", "in the pack (with both recordings)")}</Badge>
                    ) : (
                      <Badge tone="muted">{t("داخل بسته نیست", "not in the pack")}</Badge>
                    )}
                    {result.classSkippedReason ? (
                      <span className="tiny muted">
                        {" "}
                        {lang === "fa" ? (result.classSkippedReasonFa ?? result.classSkippedReason) : result.classSkippedReason}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ) : null}
              {result.voicesPublished !== undefined ? (
                <div>
                  <dt>{t("ویس‌ها", "teacher voices")}</dt>
                  <dd>
                    {result.voicesPublished ? (
                      <Badge tone="ok">{t("داخل بسته (یک فایل صدا برای هر باکس)", "in the pack (one audio file per box)")}</Badge>
                    ) : (
                      <Badge tone="muted">{t("داخل بسته نیست", "not in the pack")}</Badge>
                    )}
                    {result.voicesSkippedReason ? (
                      <span className="tiny muted">
                        {" "}
                        {lang === "fa" ? (result.voicesSkippedReasonFa ?? result.voicesSkippedReason) : result.voicesSkippedReason}
                      </span>
                    ) : null}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>{t("مسیر", "path")}</dt>
                <dd className="path-cell">
                  <Mono>{result.packPath}</Mono>
                </dd>
              </div>
              {result.hostCopy ? (
                <div>
                  <dt>{t("برای آپلود روی هاست", "for the download host")}</dt>
                  <dd className="path-cell">
                    <Mono>{result.hostCopy.fileName}</Mono>
                    <span className="tiny muted">{t(`(همان بسته، نسخهٔ ${result.hostCopy.versionCode})`, `(same pack, v${result.hostCopy.versionCode})`)}</span>
                    <CopyButton value={result.hostCopy.path} label={t("کپی مسیر", "Copy path")} />
                  </dd>
                </div>
              ) : null}
            </div>
            {result.hostCopyError ? (
              <Callout tone="warn" title={t("فایل با نام ساده ساخته نشد", "The simple-name copy was not written")}>
                {result.hostCopyError}
              </Callout>
            ) : null}
            <div className="row gap-sm wrap">
              <Button onClick={() => void openFolder(result.packPath)}>{t("نمایش در پوشه", "Show in folder")}</Button>
              <CopyButton value={result.packPath} label={t("کپی مسیر", "Copy path")} />
              {result.manifestUrlHint ? <CopyButton value={result.manifestUrlHint} label={t("کپی نشانی انتشار", "Copy publish URL")} /> : null}
            </div>
            <div className="key-row">
              <span className="tiny muted">{t("رمز: ندارد — اندروید خودش باز می‌کند", "password: none — Android opens it itself")}</span>
              <Mono>enc-main</Mono>
            </div>
            {result.manifestUrlHint ? (
              <p className="tiny">
                {t("نشانی انتشار:", "publish URL:")} <Mono>{result.manifestUrlHint}</Mono>
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="advanced-toggle">
          <button className="link" onClick={() => setAdvanced((value) => !value)}>
            {advanced ? t("بستن تنظیمات پیشرفته", "Hide advanced options") : t("تنظیمات پیشرفته (اختیاری)", "Advanced options (optional)")}
          </button>
        </div>
        {advanced ? (
          <div className="form-grid">
            <Field label="displayVersion" hint={t("پیش‌فرض 1.0.0", "defaults to 1.0.0")}>
              <TextInput value={displayVersion} onChange={setDisplayVersion} mono />
            </Field>
          </div>
        ) : null}

        {!ready ? (
          <Callout tone="warn" title={t("هنوز آماده نیست", "Not ready yet")}>
            {audioReady
              ? t(`${lineCount - timedCount} سطر بدون زمان شروع مانده است.`, `${lineCount - timedCount} line(s) still have no start time.`)
              : t("هیچ فایل صوتی برای این پروژه کپی نشده است.", "No audio has been copied for this project yet.")}
          </Callout>
        ) : null}

        {importedPending > 0 ? (
          <Callout tone="warn" title={t(`${importedPending} سطر با زمان وارداتیِ تأییدنشده`, `${importedPending} line(s) with an unconfirmed imported timing`)}>
            {t(
              "این زمان‌ها از جیسون سینک‌شده (lyrics[].sync) آمده‌اند و هنوز کسی آن‌ها را با فایل صوتی شما گوش نداده است. خروجی ساخته می‌شود، ولی بهتر است اول در تایم‌لاین «درست است» یا «تأیید همه» را بزنید.",
              'These timings came from a synced JSON (lyrics[].sync) and nobody has listened to them against your audio yet. The export still works, but confirm them on the timeline first ("OK" or "Confirm all").',
            )}
          </Callout>
        ) : null}
      </Section>

      <HostFileNameSection detail={detail} onChanged={onChanged} onOpenFolder={openFolder} />

      <Section
        title={t("نسخه‌های این آهنگ", "Versions of this song")}
        description={t(
          "فایل‌های قبلی پاک نمی‌شوند؛ هر بار یک نسخهٔ تازه با شمارهٔ بعدی ساخته می‌شود.",
          "Older files are kept; every export creates the next version code.",
        )}
      >
        {exports.length === 0 ? (
          <p className="muted tiny">{t("هنوز خروجی‌ای ساخته نشده است.", "No export has been built yet.")}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("نسخه", "version")}</th>
                  <th>{t("تاریخ", "date")}</th>
                  <th>{t("حجم", "size")}</th>
                  <th>sha256</th>
                  <th>{t("دسترسی", "access")}</th>
                  <th>{t("وضعیت", "state")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {exports.map((item) => (
                  <tr key={item.exportId}>
                    <td>
                      <Mono>v{item.versionCode}</Mono> <span className="tiny">{item.displayVersion}</span>
                    </td>
                    <td className="tiny">{formatDate(item.exportedAt)}</td>
                    <td>{formatBytes(item.packSize)}</td>
                    <td className="tiny">
                      <Mono>{shortHash(item.packSha256, 14)}</Mono>
                    </td>
                    <td>
                      {item.accessTier ? (
                        <Badge tone={item.accessTier === "premium" ? "warn" : "ok"}>{t(ACCESS_LABELS[item.accessTier].fa, ACCESS_LABELS[item.accessTier].en)}</Badge>
                      ) : (
                        <span className="tiny muted">—</span>
                      )}
                    </td>
                    <td>
                      <Badge tone={item.publication ? "ok" : "muted"}>{item.publication ? t("منتشرشده", "published") : t("فقط ساخته‌شده", "built")}</Badge>
                    </td>
                    <td>
                      <Button size="sm" variant="ghost" onClick={() => void openFolder(item.packPath)}>
                        {t("پوشه", "folder")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

/**
 * Simple file name for the download host (1.0.35). The archive keeps the
 * versioned files; with a name set, every export also writes the newest pack
 * as e.g. `01.rdpack` next to them, to upload over the previous file. The
 * version is inside the pack, so the panel and Android do not need the name.
 */
function HostFileNameSection({
  detail,
  onChanged,
  onOpenFolder,
}: {
  detail: ProjectDetail;
  onChanged: () => Promise<void>;
  onOpenFolder: (target: string) => Promise<void>;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const stored = detail.hostFileName ?? "";
  const [value, setValue] = useState(stored.replace(/\.rdpack$/, ""));
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(stored.replace(/\.rdpack$/, "")), [stored]);

  const isTalk = isReeTalkContent(detail.content);
  const contentId = detail.summary.songId;
  let preview = "";
  let problem = "";
  if (value.trim()) {
    try {
      preview = normalizeHostFileName(value);
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
  }
  const unchanged = (preview || "") === stored;

  const save = async (next: string | null): Promise<void> => {
    setSaving(true);
    try {
      await api.projects.setHostFileName(detail.summary.projectId, next);
      await onChanged();
      toast.push(
        next
          ? t("نام فایل هاست ذخیره شد.", "Host file name saved.")
          : t("نام ساده خاموش شد؛ فقط نام نسخه‌دار ساخته می‌شود.", "Simple name turned off; only versioned names are written."),
        "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setSaving(false);
    }
  };

  const copy = detail.hostCopy;
  return (
    <Section
      title={t("نام فایل روی هاست دانلود (اختیاری)", "File name on the download host (optional)")}
      description={t(
        "اگر می‌خواهید روی هاست همیشه یک نام ساده داشته باشید (مثل 01.rdpack)، اینجا بنویسید. آرشیو همچنان نسخه‌ها را با نام نسخه‌دار نگه می‌دارد و هر خروجی، تازه‌ترین بسته را با همین نام ساده هم کنارشان می‌گذارد؛ همان را روی فایل قبلی هاست آپلود کنید و در پنل هم همان فایل را انتخاب کنید. شمارهٔ نسخه داخل بسته است، پس پنل و اندروید به نام فایل نیازی ندارند.",
        "Want one simple name on the host (e.g. 01.rdpack)? Set it here. The archive still keeps every version under its versioned name; each export also writes the newest pack under this simple name next to them. Upload it over the previous file on the host and select the same file in the panel. The version is inside the pack, so the panel and Android do not need the name.",
      )}
    >
      <div className="form-grid">
        <Field
          label={t("نام فایل", "file name")}
          hint={
            problem
              ? problem
              : preview
                ? t(`فایل: ${preview}`, `file: ${preview}`)
                : t("خالی = فقط نام نسخه‌دار (v000001-….rdpack)", "empty = versioned name only (v000001-….rdpack)")
          }
          wide
        >
          <div className="row gap-sm">
            <TextInput value={value} onChange={setValue} mono dir="ltr" />
            <span className="tiny muted">.rdpack</span>
          </div>
        </Field>
      </div>
      <div className="row gap-sm wrap">
        <Button variant="primary" size="sm" disabled={saving || !!problem || unchanged || !value.trim()} onClick={() => void save(value)}>
          {t("ذخیره", "Save")}
        </Button>
        {!stored && !value.trim() ? (
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => setValue(contentId)}>
            {t(`پیشنهاد: ${contentId}`, `suggest: ${contentId}`)}
          </Button>
        ) : null}
        {stored ? (
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => void save(null)}>
            {t("خاموش کردن نام ساده", "Turn the simple name off")}
          </Button>
        ) : null}
      </div>
      {copy ? (
        <div className="kv">
          <div>
            <dt>{t("فایل آماده برای آپلود", "ready to upload")}</dt>
            <dd className="path-cell">
              <Mono>{copy.fileName}</Mono>
              <span className="tiny muted">
                {copy.present
                  ? t(`نسخهٔ ${copy.versionCode} · ${shortHash(copy.sha256, 12)}`, `v${copy.versionCode} · ${shortHash(copy.sha256, 12)}`)
                  : t("فایل پیدا نشد؛ دوباره ذخیره کنید یا خروجی بگیرید", "file not found; save again or export")}
              </span>
              {copy.present ? (
                <Button size="sm" variant="ghost" onClick={() => void onOpenFolder(copy.path)}>
                  {t("نمایش در پوشه", "Show in folder")}
                </Button>
              ) : null}
              <CopyButton value={copy.sha256} label={t("کپی sha256", "copy sha256")} />
            </dd>
          </div>
        </div>
      ) : stored ? (
        <p className="tiny muted">{t("با اولین خروجی ساخته می‌شود.", "Written with the first export.")}</p>
      ) : null}
      <p className="tiny muted">
        {isTalk
          ? t(
              "قاعدهٔ نام: فقط a تا z، عدد، - و _ (حداکثر ۶۴ حرف)؛ نباید با v و عدد شروع شود. اندروید ری‌تاک را با شناسه، نسخه و SHA-256 کاتالوگ نصب می‌کند.",
              "Name rule: a–z, 0–9, - and _ only (max 64), never v + digit at the start. Android installs ReeTalk by the catalog id, version and SHA-256.",
            )
          : t(
              "قاعدهٔ نام: فقط a تا z، عدد، - و _ (حداکثر ۶۴ حرف)؛ نباید با v و عدد شروع شود. برای آهنگ با نام ساده، اندروید باید نسخه‌ای باشد که نام ساده را می‌پذیرد (پرامپت اندروید 1.0.35).",
              "Name rule: a–z, 0–9, - and _ only (max 64), never v + digit at the start. Songs under a simple name need an Android build that accepts simple names (Android prompt 1.0.35).",
            )}
      </p>
    </Section>
  );
}

/** What a song carries of practice v2: listening, speaking, «گوش بده و کامل کن» per level, «گوش بده و بخون». */
function PracticeSummaryNote({ summary }: { summary: PracticeSummary }): React.ReactElement {
  const { t } = useLang();
  const gap = summary.gapFill;
  const item = (ok: boolean, fa: string, en: string): React.ReactElement => (
    <Badge tone={ok ? "ok" : "warn"}>{t(fa, en)}</Badge>
  );
  return (
    <span className="row gap-sm wrap">
      {item(summary.listening > 0, `${summary.listening} سؤال شنیداری`, `${summary.listening} listening`)}
      {item(summary.speaking > 0, `${summary.speaking} سؤال گفتاری`, `${summary.speaking} speaking`)}
      {item(
        !!gap && gap.easy > 0 && gap.medium > 0 && gap.hard > 0,
        gap ? `گوش بده و کامل کن: آسون ${gap.easy}، متوسط ${gap.medium}، سخت ${gap.hard} خط` : "گوش بده و کامل کن: ندارد",
        gap ? `fill-in: easy ${gap.easy}, medium ${gap.medium}, hard ${gap.hard} lines` : "fill-in: none",
      )}
      {item(summary.echo > 0, summary.echo ? `گوش بده و بخون: ${summary.echo} خط` : "گوش بده و بخون: ندارد", summary.echo ? `echo: ${summary.echo} lines` : "echo: none")}
    </span>
  );
}

/**
 * Practice v2 before the export (1.0.62): the app makes no question or game of its
 * own, so whatever is missing here is missing for the learner. Never a gate.
 */
function PracticeBeforeExport({ content, onOpenQuiz }: { content: DraftContent; onOpenQuiz?: () => void }): React.ReactElement {
  const { t } = useLang();
  const summary = practiceSummary(content);
  const gap = summary.gapFill;
  const full = summary.listening > 0 && !!gap && gap.easy > 0 && gap.medium > 0 && gap.hard > 0 && summary.echo > 0;
  return (
    <Callout tone={full ? "ok" : "warn"} title={t("تمرین‌ها در این بسته", "Practice in this pack")}>
      <div className="stack">
        <PracticeSummaryNote summary={summary} />
        {!full ? (
          <span className="tiny">
            {t(
              "اپ هیچ سؤال یا بازی‌ای خودش نمی‌سازد؛ هر چه این‌جا «ندارد» یا ۰ است، در اپ برای این آهنگ نیست. در زبانهٔ «آزمون» دکمه‌های پیشنهاد را بزنید و بازبینی کنید.",
              "The app makes no question or game of its own: whatever is none or 0 here is missing in the app for this song. Use the suggest buttons in the Quiz tab and review.",
            )}
          </span>
        ) : null}
        {!full && onOpenQuiz ? (
          <div className="row gap-sm wrap">
            <Button size="sm" variant="ghost" onClick={onOpenQuiz}>
              {t("رفتن به زبانهٔ آزمون", "Go to the Quiz tab")}
            </Button>
          </div>
        ) : null}
      </div>
    </Callout>
  );
}
