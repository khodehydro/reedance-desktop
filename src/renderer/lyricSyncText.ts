import { skipReasonLabel, type LyricSyncSkipReason } from "@shared/lyricsync";
import type { LyricSyncReport } from "@shared/types";

/**
 * What to tell the operator about a `.lyricsync.json` that lay next to an
 * imported / replacing draft (1.0.40). Shared by the import toast and the
 * "JSON replaced" dialog.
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
      title: t(`فایل سینک «${report.fileName}» استفاده نشد`, `Sync file "${report.fileName}" not used`),
      body: t(
        `دلیل: ${report.rejected}. پیش‌نویس بدون سینک وارد شد؛ از تایم‌لاین (دستی یا سینک خودکار) استفاده کنید.`,
        `Reason: ${report.rejected}. The draft was imported without it; time the lines on the timeline (by hand or automatic sync).`,
      ),
    };
  }
  if (report.applied === 0) {
    return {
      tone: "warn",
      title: t(`فایل سینک «${report.fileName}» زمانی اضافه نکرد`, `Sync file "${report.fileName}" added no timing`),
      body: reasons || t("سطرها قبلاً زمان داشتند یا فایل خالی بود.", "The lines already had timings or the file was empty."),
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
        `زمان‌ها از «${report.fileName}» با برچسب «وارداتی» روی تایم‌لاین نشستند و هنوز تأیید نشده‌اند. بعد از انتخاب صوت، یک بار گوش کنید.`,
        `Timings from "${report.fileName}" are on the timeline, labelled "imported" and not confirmed yet. After choosing the audio, listen once.`,
      ) + (extra.length ? ` ${extra.join(" · ")}.` : ""),
  };
}
