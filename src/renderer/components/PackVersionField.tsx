import React from "react";
import type { PackPlacementKind, PackVersionInfo } from "@shared/types";
import { MAX_CONTENT_VERSION, VERSION_TAKEN } from "@shared/packNames";
import { useLang } from "../i18n";
import { Button, Modal } from "./ui";

/**
 * The pack version (1.0.72). Packs are deterministic: the same content and the
 * same version always give the same .rdpack, on any computer. So the version is
 * the owner's choice, never a counter — rebuilding is harmless (the same file),
 * and phones update only when the version is raised here and in the panel.
 */
export function PackVersionField({
  info,
  value,
  onChange,
  disabled,
}: {
  info: PackVersionInfo | null;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const parsed = parsePackVersion(value);
  const highest = info?.highest ?? 0;
  const lower = parsed !== null && parsed < highest;
  const raised = parsed !== null && parsed > highest && highest > 0;
  const bump = (): void => onChange(String(Math.max(highest, parsed ?? 0) + 1));
  return (
    <div className="pack-version">
      <label className="pack-version-label" htmlFor="pack-version-input">
        {t("نسخهٔ بسته", "Pack version")}
      </label>
      <div className="row gap-sm">
        <span className="mono muted">v</span>
        <input
          id="pack-version-input"
          className="input mono pack-version-input"
          inputMode="numeric"
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.replace(/[^0-9۰-۹]/g, ""))}
          spellCheck={false}
          dir="ltr"
        />
        <Button size="sm" onClick={bump} disabled={disabled} title={t("یک نسخه بالاتر", "One version up")}>
          {t("+۱ نسخهٔ تازه", "+1 new version")}
        </Button>
      </div>
      <p className={`tiny ${lower || parsed === null ? "text-bad" : "muted"}`}>
        {parsed === null
          ? t(`عدد صحیح ۱ تا ${MAX_CONTENT_VERSION}`, `A whole number 1…${MAX_CONTENT_VERSION}`)
          : lower
            ? t(`از نسخهٔ ${highest} (آخرین نسخهٔ ساخته‌شده) پایین‌تر است؛ گوشی‌ها هرگز به نسخهٔ پایین‌تر برنمی‌گردند.`, `Lower than v${highest}, the newest built version; phones never go back.`)
            : highest === 0
              ? t("اولین خروجی این محتوا.", "The first export of this content.")
              : raised
                ? t(
                    `نسخهٔ تازه: بعد از انتشار و ثبت همین عدد در پنل، گوشی‌هایی که نسخهٔ ${highest} دارند دکمهٔ به‌روزرسانی می‌بینند.`,
                    `A new version: once published and entered in the panel, phones with v${highest} show the update button.`,
                  )
                : t(
                    `بازسازی نسخهٔ ${parsed}: اگر محتوا عوض نشده باشد، دقیقاً همان فایل قبلی ساخته می‌شود (بایت‌به‌بایت). برای فرستادن تغییرات به گوشی‌ها، نسخه را بالا ببرید.`,
                    `Rebuild v${parsed}: unchanged content gives exactly the same file (byte for byte). Raise the version to send changes to phones.`,
                  )}
      </p>
    </div>
  );
}

/** The typed version, Persian digits accepted; null when it is not a valid version. */
export function parsePackVersion(value: string): number | null {
  const latin = value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).trim();
  if (!/^[0-9]{1,10}$/.test(latin)) return null;
  const number = Number(latin);
  return number >= 1 && number <= MAX_CONTENT_VERSION ? number : null;
}

/** True when the export failed because this version was already built with other content. */
export function isVersionTaken(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes(VERSION_TAKEN) && !/published|منتشر شده/.test(message);
}

/** The toast after an export: "same" says plainly that nothing changed. */
export function placementMessage(placement: PackPlacementKind, fileName: string, t: (fa: string, en: string) => string): string {
  if (placement === "same") {
    return t(
      `${fileName}: همان فایل قبلی است (محتوا و نسخه عوض نشده‌اند، پس بسته بایت‌به‌بایت یکسان است).`,
      `${fileName}: the same file as before (content and version unchanged, so the pack is byte for byte identical).`,
    );
  }
  if (placement === "replaced") return t(`${fileName} با محتوای تازه جایگزین شد.`, `${fileName} was replaced with the new content.`);
  return t(`فایل خروجی ساخته شد: ${fileName}`, `Export written: ${fileName}`);
}

/**
 * The version was built before with other content: raise it (phones update) or,
 * only if that version was never published, replace its file.
 */
export function VersionTakenModal({
  version,
  highest,
  onRaise,
  onReplace,
  onClose,
}: {
  version: number | null;
  highest: number;
  onRaise: (next: number) => void;
  onReplace: () => void;
  onClose: () => void;
}): React.ReactElement | null {
  const { t } = useLang();
  if (version === null) return null;
  const next = Math.max(highest, version) + 1;
  return (
    <Modal
      open
      title={t(`نسخهٔ ${version} قبلاً با محتوای دیگری ساخته شده`, `v${version} was already built with other content`)}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{t("انصراف", "Cancel")}</Button>
          <Button variant="danger" onClick={onReplace}>
            {t(`جایگزینی نسخهٔ ${version}`, `Replace v${version}`)}
          </Button>
          <Button variant="primary" onClick={() => onRaise(next)}>
            {t(`ساخت نسخهٔ ${next}`, `Build v${next}`)}
          </Button>
        </>
      }
    >
      <div className="stack">
        <p>
          {t(
            "محتوا از آخرین ساخت این نسخه تغییر کرده است. هر نسخه فقط یک فایل دارد، پس یکی را انتخاب کنید:",
            "The content changed since this version was built. Each version has exactly one file, so choose:",
          )}
        </p>
        <ul>
          <li>
            {t(
              `ساخت نسخهٔ ${next} (پیشنهادی): فایل تازه کنار قبلی؛ بعد از انتشار، عدد ${next} را در پنل ثبت کنید تا گوشی‌ها دکمهٔ به‌روزرسانی ببینند.`,
              `Build v${next} (recommended): a new file next to the old one; after publishing, enter ${next} in the panel so phones show the update button.`,
            )}
          </li>
          <li>
            {t(
              `جایگزینی نسخهٔ ${version}: فقط اگر این نسخه هنوز منتشر نشده. گوشی‌ای که نسخهٔ ${version} را دارد هرگز آن را دوباره دانلود نمی‌کند.`,
              `Replace v${version}: only if this version was never published. A phone that has v${version} never downloads it again.`,
            )}
          </li>
        </ul>
      </div>
    </Modal>
  );
}
