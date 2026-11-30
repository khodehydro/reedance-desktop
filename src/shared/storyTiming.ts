/**
 * Story narration sync (Studio 1.0.15).
 *
 * A song's story can ship its own narration audio (`media.storyAudio`). Once
 * that audio is present every published story line carries `startMs`/`endMs`
 * into the narration, so Android can highlight the line being read, turn the
 * page by itself and seek when a line is tapped.
 *
 * Only lines with non-blank text are published (the exporter drops empty
 * ones), so only those are timed. Their order is page order, then line order
 * — exactly the order of `story.pages[].lines[]` in lesson.json. Timing uses
 * the same rule as the song (`resolveTimings`): a missing end becomes the next
 * line's start, the last line ends at the narration's duration.
 */
import type { DraftContent, StoryMark } from "./types";
import { resolveTimings, type ResolvedTiming } from "./timing";

export interface StoryTimingLine {
  id: string;
  text: string;
  translationFa: string;
  translationEn: string;
  /** 0-based index of the draft page the line sits on. */
  pageIndex: number;
  /** 0-based index of the line inside its page. */
  lineIndex: number;
}

/** Published (non-blank) story lines in reading order. */
export function storyTimingLines(content: Pick<DraftContent, "story"> | null | undefined): StoryTimingLine[] {
  const pages = content?.story?.pages ?? [];
  const out: StoryTimingLine[] = [];
  pages.forEach((page, pageIndex) => {
    (page.lines ?? []).forEach((line, lineIndex) => {
      if (!line || typeof line.text !== "string" || line.text.trim().length === 0) return;
      out.push({
        id: line.id,
        text: line.text,
        translationFa: line.translationFa ?? "",
        translationEn: line.translationEn ?? "",
        pageIndex,
        lineIndex,
      });
    });
  });
  return out;
}

/** Ids that appear on more than one story line (they cannot be timed apart). */
export function duplicateStoryLineIds(lines: readonly StoryTimingLine[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const line of lines) {
    if (seen.has(line.id)) duplicates.add(line.id);
    seen.add(line.id);
  }
  return [...duplicates];
}

export function storyMarksRecord(marks: readonly StoryMark[]): Record<string, { startMs: number | null; endMs: number | null }> {
  const record: Record<string, { startMs: number | null; endMs: number | null }> = {};
  for (const mark of marks) record[mark.lineId] = { startMs: mark.startMs, endMs: mark.endMs };
  return record;
}

export function resolveStoryTimings(
  content: Pick<DraftContent, "story"> | null | undefined,
  marks: readonly StoryMark[],
  durationMs: number,
): ResolvedTiming[] {
  const lines = storyTimingLines(content);
  return resolveTimings(
    lines.map((line) => line.id),
    storyMarksRecord(marks),
    durationMs,
  );
}

export interface StorySyncCheck {
  total: number;
  timed: number;
  ascending: boolean;
  withinAudio: boolean;
  endsSane: boolean;
  duplicates: string[];
  ok: boolean;
}

/**
 * The export gate: every published line timed, starts strictly increasing,
 * every start inside the narration, recorded ends after their start, never
 * past the next line's start and never past the end of the narration.
 */
export function checkStorySync(
  content: Pick<DraftContent, "story"> | null | undefined,
  marks: readonly StoryMark[],
  durationMs: number,
): StorySyncCheck {
  const lines = storyTimingLines(content);
  const duplicates = duplicateStoryLineIds(lines);
  const byId = new Map(marks.map((mark) => [mark.lineId, mark]));
  let timed = 0;
  let ascending = true;
  let withinAudio = true;
  let endsSane = true;
  let previousStart: number | null = null;
  lines.forEach((line, index) => {
    const mark = byId.get(line.id);
    const start = mark?.startMs ?? null;
    if (start === null) return;
    timed += 1;
    if (previousStart !== null && start <= previousStart) ascending = false;
    previousStart = start;
    if (durationMs > 0 && start >= durationMs) withinAudio = false;
    const end = mark?.endMs ?? null;
    if (end !== null) {
      if (end <= start) endsSane = false;
      if (durationMs > 0 && end > durationMs) endsSane = false;
      const next = lines[index + 1];
      const nextStart = next ? byId.get(next.id)?.startMs ?? null : null;
      if (nextStart !== null && end > nextStart) endsSane = false;
    }
  });
  const total = lines.length;
  return {
    total,
    timed,
    ascending,
    withinAudio,
    endsSane,
    duplicates,
    ok: total > 0 && timed === total && ascending && withinAudio && endsSane && duplicates.length === 0 && durationMs > 0,
  };
}
