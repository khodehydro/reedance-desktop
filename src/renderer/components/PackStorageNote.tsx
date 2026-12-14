import React from "react";
import { MEDIA_GROUP_LABELS, type PackStorage } from "@shared/packMedia";
import { formatBytes } from "../format";
import { useLang } from "../i18n";

/**
 * 1.0.60: how much of the installed pack stays on the phone and how much the
 * user can free (src/shared/packMedia.ts, docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md).
 */
export function PackStorageNote({ storage }: { storage: PackStorage }): React.ReactElement {
  const { t, lang } = useLang();
  const groups = storage.groups.map((item) => `${MEDIA_GROUP_LABELS[item.group][lang === "fa" ? "fa" : "en"]} ${formatBytes(item.bytes)}`).join(t("، ", ", "));
  return (
    <span className="tiny">
      {t(
        `محتوای آموزشی ${formatBytes(storage.keptBytes)} همیشه در گوشی می‌ماند. کاربر می‌تواند ${formatBytes(storage.removableBytes)} (${groups}) را پاک کند و با دانلود دوبارهٔ همین بسته برگرداند؛ واژه‌ها، نشان‌ها و پیشرفتش دست نمی‌خورد.`,
        `The learning content (${formatBytes(storage.keptBytes)}) always stays on the phone. The user can delete ${formatBytes(storage.removableBytes)} (${groups}) and get it back by downloading the same pack again; words, marks and progress are untouched.`,
      )}
    </span>
  );
}
