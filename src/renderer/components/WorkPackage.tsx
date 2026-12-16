import React, { useEffect, useState } from "react";
import { PackageOpen, Send, UserRound } from "lucide-react";
import { WORK_SECTION_INFO, type WorkExportOutcome, type WorkImportConfirm, type WorkImportOutcome, type WorkManifest, type WorkPreview, type WorkSummary } from "@shared/work";
import { IS_OPERATOR } from "@shared/edition";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes, formatDate } from "../format";
import { Badge, Button, Callout, Field, KeyValue, Modal, TextArea, TextInput, useToast } from "./ui";
import { FingerprintText, RecipientPicker, WorkSecurityPanel, securityReady } from "./WorkSecurity";

/**
 * Work package UI (1.0.55): «خروجی بستهٔ کار» from a song project, and the
 * preview + import of a package someone sent. Both apps have both: the
 * operator hands a song to the studio, the studio can hand one back.
 * 1.0.57: sealed to its readers and signed (see WorkSecurity.tsx).
 */

function cleanError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function SummaryList({ summary, manifest }: { summary: WorkSummary; manifest?: WorkManifest }): React.ReactElement {
  const { t } = useLang();
  const media = manifest?.media;
  const yes = t("دارد", "yes");
  const no = t("ندارد", "no");
  return (
    <KeyValue
      items={[
        { label: t("خطوط تایم‌شده", "Timed lines"), value: `${summary.timed} / ${summary.lines}` },
        { label: t("خطوط بازبینی‌شده", "Reviewed lines"), value: `${summary.reviewed} / ${summary.lines}` },
        { label: t("داستان تایم‌شده", "Story timed"), value: summary.storyLines ? `${summary.storyTimed} / ${summary.storyLines}` : "—" },
        { label: t("ویس‌های معلم", "Teacher voices"), value: summary.voiceBoxes ? `${summary.voiceFiles} / ${summary.voiceBoxes}` : "—" },
        ...(media
          ? [
              { label: t("صوت آهنگ", "Song audio"), value: media.audio ? media.audio.fileName : no },
              { label: t("کاور", "Cover"), value: media.cover ? yes : no },
              { label: t("صوت داستان", "Story audio"), value: media.story ? media.story.fileName : no },
            ]
          : []),
        { label: t("خطا / هشدار", "Errors / warnings"), value: `${summary.errors} / ${summary.warnings}` },
      ]}
    />
  );
}

/** «خروجی بستهٔ کار»: the save dialog is the main process's; this asks for the note first. */
export function WorkExportModal({
  open,
  projectId,
  title,
  onClose,
  onOpenSettings,
}: {
  open: boolean;
  projectId: string;
  title: string;
  onClose: () => void;
  onOpenSettings?: () => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [operator, setOperator] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<WorkExportOutcome | null>(null);
  const [recipients, setRecipients] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setDone(null);
    setRecipients([]);
    void api.settings.get().then((settings) => {
      setOperator(settings.operatorName);
      setNameDraft(settings.operatorName);
    });
  }, [open]);

  const saveName = async (): Promise<void> => {
    const saved = await api.settings.set({ operatorName: nameDraft });
    setOperator(saved.operatorName);
  };

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      if (!operator && nameDraft.trim()) await saveName();
      const outcome = await api.work.export(projectId, note, IS_OPERATOR ? undefined : recipients);
      if (!outcome) return;
      setDone(outcome);
      toast.push(t(`بستهٔ کار «${title}» ذخیره شد.`, `Work package for "${title}" saved.`), "ok");
    } catch (error) {
      toast.push(cleanError(error), "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={t("خروجی بستهٔ کار (.rdwork)", "Export work package (.rdwork)")}
      onClose={onClose}
      footer={
        done ? (
          <div className="row gap">
            <Button icon={PackageOpen} onClick={() => void api.app.showItemInFolder(done.path)}>
              {t("نمایش در پوشه", "Show in folder")}
            </Button>
            <Button variant="primary" onClick={onClose}>
              {t("بستن", "Close")}
            </Button>
          </div>
        ) : (
          <div className="row gap">
            <Button variant="ghost" onClick={onClose}>
              {t("انصراف", "Cancel")}
            </Button>
            <Button variant="primary" icon={Send} onClick={() => void run()} disabled={busy || (!operator && !nameDraft.trim()) || (!IS_OPERATOR && recipients.length === 0)}>
              {busy ? t("در حال ساخت…", "Building…") : t("ذخیرهٔ بستهٔ کار…", "Save work package…")}
            </Button>
          </div>
        )
      }
    >
      {done ? (
        <div className="stack gap">
          <Callout tone="ok" title={t("بستهٔ کار آماده است", "The work package is ready")}>
            {IS_OPERATOR
              ? t(
                  "همین یک فایل را برای مدیر بفرستید. با رمز پساکوانتومی فقط برای Reedance Studio (و خود شما) قفل و با کلید شما امضا شده است؛ اپراتور دیگری بازش نمی‌کند و هر تغییری در فایل باعث رد شدنش می‌شود.",
                  "Send this one file to the owner. It is sealed with post-quantum encryption for Reedance Studio (and you) only and signed with your key; no other operator can open it, and any change to the file makes it fail.",
                )
              : t(
                  "این فایل را به اپراتور گیرنده بدهید. فقط او (و همین استودیو) می‌تواند در Reedance Operator بازش کند و امضای استودیو را می‌بیند.",
                  "Give this file to the chosen operator. Only they (and this studio) can open it in Reedance Operator, and they see the studio's signature.",
                )}
          </Callout>
          <KeyValue
            items={[
              { label: t("فایل", "File"), value: done.path, mono: true },
              { label: t("حجم", "Size"), value: formatBytes(done.bytes) },
              ...(done.coverPath ? [{ label: t("کاور (کنار فایل)", "Cover (beside the file)"), value: done.coverPath, mono: true }] : []),
              { label: t("اپراتور", "Operator"), value: done.manifest.operator.name },
              ...(done.manifest.operator.fingerprint ? [{ label: t("امضا با کلید", "Signed with key"), value: <FingerprintText value={done.manifest.operator.fingerprint} /> }] : []),
              ...(done.manifest.packageId ? [{ label: t("شناسهٔ بسته", "Package id"), value: done.manifest.packageId, mono: true }] : []),
            ]}
          />
          <SummaryList summary={done.manifest.summary} manifest={done.manifest} />
        </div>
      ) : (
        <div className="stack gap">
          <p className="muted">
            {t(
              "محتوای آهنگ، صوت، کاور، صوت داستان، همهٔ زمان‌بندی‌ها و بازبینی‌ها و ویس‌های معلم در یک فایل رمزگذاری‌شده ذخیره می‌شوند، با نام شما و تاریخ امروز، و با کلید خصوصی این برنامه امضا می‌شوند.",
              "The song content, audio, cover, story audio, every timing and review and the teacher voices are saved in one encrypted file, with your name and today's date, signed with this app's private key.",
            )}
          </p>
          {IS_OPERATOR ? null : <RecipientPicker selected={recipients} onChange={setRecipients} />}
          {operator ? (
            <div className="row gap">
              <UserRound size={15} aria-hidden="true" />
              <span>
                {t("نام اپراتور", "Operator")}: <strong>{operator}</strong>
              </span>
              {onOpenSettings ? (
                <Button variant="ghost" size="sm" onClick={onOpenSettings}>
                  {t("تغییر در تنظیمات", "Change in Settings")}
                </Button>
              ) : null}
            </div>
          ) : operator === "" ? (
            <Field label={t("نام شما (یک بار؛ در تنظیمات می‌ماند)", "Your name (once; kept in Settings)")}>
              <TextInput value={nameDraft} onChange={setNameDraft} dir="auto" placeholder={t("مثلاً سارا احمدی", "e.g. Sara Ahmadi")} />
            </Field>
          ) : null}
          <Field label={t("یادداشت برای بازبین (اختیاری)", "Note for the reviewer (optional)")}>
            <TextArea
              value={note}
              onChange={setNote}
              rows={3}
              dir="auto"
              placeholder={t("مثلاً: کورس دوم را دو بار چک کردم؛ کاور موقت است.", "e.g. Checked the second chorus twice; the cover is temporary.")}
            />
          </Field>
        </div>
      )}
    </Modal>
  );
}

/** The package someone sent: who made it, when, what is inside, and what it will change. */
export function WorkImportModal({
  preview,
  onClose,
  onImported,
}: {
  preview: WorkPreview | null;
  onClose: () => void;
  onImported: (outcome: WorkImportOutcome) => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<WorkImportConfirm>({});
  const ticket = preview?.ticket;
  useEffect(() => setConfirm({}), [ticket]);
  if (!preview) return null;
  const { manifest, existing, security } = preview;
  const ready = securityReady(security, confirm);

  const run = async (): Promise<void> => {
    setBusy(true);
    try {
      const outcome = await api.work.import(preview.ticket, confirm);
      onImported(outcome);
    } catch (error) {
      toast.push(cleanError(error), "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      title={t("بستهٔ کار", "Work package")}
      onClose={onClose}
      footer={
        <div className="row gap">
          <Button variant="ghost" onClick={onClose}>
            {t("انصراف", "Cancel")}
          </Button>
          <Button variant="primary" icon={PackageOpen} onClick={() => void run()} disabled={busy || !ready}>
            {busy ? "…" : existing ? t("به‌روزرسانی پروژه", "Update the project") : t("ساخت پروژه", "Create the project")}
          </Button>
        </div>
      }
    >
      <div className="stack gap">
        <div className="row gap wrap">
          <Badge tone="info">
            <UserRound size={12} aria-hidden="true" /> {manifest.operator.name}
          </Badge>
          <Badge tone="muted">{formatDate(manifest.createdAt)}</Badge>
          <Badge tone="muted">
            {manifest.app.edition === "operator" ? "Reedance Operator" : "Reedance Studio"} {manifest.app.version}
          </Badge>
          <Badge tone="muted">{formatBytes(preview.bytes)}</Badge>
        </div>
        <WorkSecurityPanel security={security} operatorName={manifest.operator.name} confirm={confirm} onConfirm={setConfirm} />
        <KeyValue
          items={[
            {
              label: t("نوع بسته", "Package type"),
              value: `${t(WORK_SECTION_INFO[manifest.content.section].fa, WORK_SECTION_INFO[manifest.content.section].en)} · ${manifest.content.type}`,
            },
            { label: t("آهنگ", "Song"), value: `${manifest.project.title}${manifest.project.artist ? ` · ${manifest.project.artist}` : ""}` },
            { label: t("شناسه و زبان", "Id and language"), value: `${manifest.project.songId} · ${manifest.project.targetLanguage.toUpperCase()}`, mono: true },
            { label: t("فایل", "File"), value: preview.fileName, mono: true },
          ]}
        />
        {manifest.note ? (
          <Callout tone="info" title={t("یادداشت اپراتور", "Operator's note")}>
            <span dir="auto">{manifest.note}</span>
          </Callout>
        ) : null}
        <SummaryList summary={manifest.summary} manifest={manifest} />
        {existing ? (
          <Callout tone="warn" title={t("پروژهٔ همین آهنگ وجود دارد", "A project for this song exists")}>
            {t(
              `«${existing.title}» (آخرین ویرایش ${formatDate(existing.updatedAt)}) با محتوای این بسته به‌روز می‌شود: متن، صوت‌ها و کاور اگر فرق کنند عوض می‌شوند، زمان‌بندی‌ها و بازبینی‌ها و ویس‌ها همان‌هایی می‌شوند که در بسته است. نسخهٔ قبلی صوت و کاور در تاریخچه می‌ماند.`,
              `"${existing.title}" (last edited ${formatDate(existing.updatedAt)}) is updated from this package: content, audio and cover are replaced when they differ; timings, reviews and voices become those of the package. The previous audio and cover stay in the media history.`,
            )}
          </Callout>
        ) : (
          <p className="muted">{t("پروژهٔ تازه‌ای با همهٔ محتوای این بسته ساخته می‌شود.", "A new project is created with everything in this package.")}</p>
        )}
        {manifest.summary.errors > 0 ? (
          <Callout tone="bad" title={t("بسته خطای محتوایی دارد", "The package has content errors")}>
            {t(`${manifest.summary.errors} خطا موقع ساخت بسته ثبت شده بود؛ بعد از ورود در پروژه ببینید.`, `${manifest.summary.errors} errors were recorded when the package was made; see them in the project after importing.`)}
          </Callout>
        ) : null}
      </div>
    </Modal>
  );
}

/** The toast text after an import. */
export function workImportedMessage(outcome: WorkImportOutcome, t: (fa: string, en: string) => string): string {
  const what = outcome.created ? t("ساخته شد", "created") : t("به‌روز شد", "updated");
  return t(
    `«${outcome.title}» از بستهٔ کار ${outcome.operator} ${what}: ${outcome.applied.lyricTimings} زمان خط، ${outcome.applied.storyTimings} زمان داستان، ${outcome.applied.voices} ویس.`,
    `"${outcome.title}" ${what} from ${outcome.operator}'s work package: ${outcome.applied.lyricTimings} line timings, ${outcome.applied.storyTimings} story timings, ${outcome.applied.voices} voices.`,
  );
}
