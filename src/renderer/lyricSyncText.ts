import { skipReasonLabel, type LyricSyncSkipReason } from "@shared/lyricsync";
import type { LyricSyncReport } from "@shared/types";

/**
 * What to tell the operator about the timings an imported / replacing draft
 * carried on its lines (`lyrics[].sync`, 1.0.41). Shared by the import toast
 * and the "JSON replaced" dialog.
 */
export function lyricSyncMessage(report: LyricSyncReport, t: (fa: string, en: string) => string): { tone: "ok" | "warn" | "bad"; title: string; body: string } {
  const reasons = Object.entries(report.skippedReasons)
    .map(([reason, count]) => {
      const label = skipReasonLabel(reason as LyricSyncSkipReason);
      return `${t(label.fa, label.en)}: ${count}`;
    })
    .join(t("، ", ", "));
  if (report.rejected) {
    return {
      tone: "bad",
      title: t(`زمان‌های داخل «${report.fileName}» استفاده نشد`, `The timings in "${report.fileName}" were not used`),
      body: t(
        `دلیل: ${report.rejected}. محتوا وارد شد؛ سطرها را در تایم‌لاین (دستی یا سینک خودکار) زمان‌گذاری کنید.`,
        `Reason: ${report.rejected}. The content was imported; time the lines on the timeline (by hand or automatic sync).`,
      ),
    };
  }
  if (report.applied === 0) {
    return {
      tone: "warn",
      title: t(`زمان‌های داخل «${report.fileName}» چیزی اضافه نکرد`, `The timings in "${report.fileName}" added nothing`),
      body: reasons || t("سطرها قبلاً زمان داشتند.", "The lines already had timings."),
    };
  }
  const extra = [
    report.lowConfidence ? t(`${report.lowConfidence} سطر کم‌اطمینان (زرد)`, `${report.lowConfidence} low-confidence (yellow)`) : "",
    report.lineCount - report.applied > 0 ? t(`${report.lineCount - report.applied} سطر بدون زمان`, `${report.lineCount - report.applied} without a timing`) : "",
    reasons ? t(`بیرون ماند: ${reasons}`, `left out: ${reasons}`) : "",
    ...report.warnings,
  ].filter(Boolean);
  return {
    tone: report.lowConfidence || report.skipped ? "warn" : "ok",
    title: t(`سینک لیریک: ${report.applied} از ${report.lineCount} سطر`, `Lyric sync: ${report.applied} of ${report.lineCount} lines`),
    body:
      t(
        `زمان‌های سطرها از خود «${report.fileName}» با برچسب «وارداتی» روی تایم‌لاین نشستند و هنوز تأیید نشده‌اند. بعد از انتخاب صوت، یک بار گوش کنید.`,
        `Timings from "${report.fileName}" are on the timeline, labelled "imported" and not confirmed yet. After choosing the audio, listen once.`,
      ) + (extra.length ? ` ${extra.join(" · ")}.` : ""),
  };
}
