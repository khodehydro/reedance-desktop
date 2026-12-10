/**
 * Synced lyric timings inside the song draft (1.0.41).
 *
 * The content agent may put a suggested timing on every lyric line of the
 * `.rddraft.json` it delivers — in one file, next to the text it belongs to:
 *
 *     { "id": "line-1", "text": "…", "translationFa": "…", "translationEn": "…", "tokens": [ … ],
 *       "sync": { "startMs": 1480, "endMs": 2960, "confidence": 0.98, "source": "provider-a" } }
 *
 * `lyrics[].sync` is the only place a draft may carry `startMs`/`endMs`
 * (`findForbiddenKeys` still refuses them anywhere else; the published lesson
 * line shape stays Windows-only). The studio takes the timings out of the
 * draft on import / "Replace JSON" / the timeline button, checks every line
 * and puts them on the timeline labelled "imported" — never as reviewed,
 * never over a timing the operator made. The stored project content never
 * keeps `sync`, and lesson.json / the pack carry only the usual
 * `startMs`/`endMs`.
 *
 * Pure functions only (no Node, no DOM): shared by the main process and the
 * timeline (import button, Whisper for the rest).
 */
import { syncTextKey } from "./syncCarry";

/** Imported lines under this confidence are flagged yellow on the timeline. */
export const LOW_SYNC_CONFIDENCE = 0.6;
export const DEFAULT_SYNC_CONFIDENCE = 0.5;
export const DEFAULT_SYNC_SOURCE = "provider";

/** `lyrics[].sync` of a song draft (validated by contracts/draft-lyric-sync.fragment.json). */
export interface DraftLineSync {
  startMs: number;
  /** Absent = the line lasts until the next line starts. */
  endMs?: number;
  /** 0..1 (default 0.5). */
  confidence?: number;
  /** Short neutral provider label (`provider-a`); never a brand name in the product. */
  source?: string;
}

export interface LyricSyncLine {
  lineId: string;
  /** The line text the timing belongs to (lets a timing follow its words to another id). */
  text: string;
  startMs: number;
  endMs: number | null;
  confidence: number;
  source: string;
}

/** The timings found in one draft. */
export interface LyricSyncSet {
  songId: string;
  targetLanguage: string;
  lines: LyricSyncLine[];
  /** Lyric lines of that draft without a `sync`. */
  untimed: number;
}

/** Why a timing of the draft was not put on the timeline. */
export type LyricSyncSkipReason =
  | "unknown-line"
  | "duplicate"
  | "text-changed"
  | "end-before-start"
  | "after-audio-end"
  | "out-of-order"
  | "kept-existing"
  | "conflicts-existing";

export interface LyricSyncCandidate {
  lineId: string;
  startMs: number;
  endMs: number | null;
  confidence: number;
  source: string;
}

export interface LyricSyncSkip {
  lineId: string;
  reason: LyricSyncSkipReason;
}

export interface LyricSyncPlan {
  candidates: LyricSyncCandidate[];
  skipped: LyricSyncSkip[];
  /** Lyric lines the draft delivered without a timing. */
  unmatched: number;
  /** Lyric lines of the project. */
  lineCount: number;
  /** Timings that followed their text to another line id. */
  relocated: number;
  /** Ends removed because they ran into the next line or past the audio. */
  endsTrimmed: number;
  /** null = usable; otherwise why the draft's timings were refused as a whole. */
  rejected: string | null;
  warnings: string[];
}

type SyncedLine = { id: string; text: string; sync?: unknown };

/**
 * Split a (schema-valid) song draft into its content without any `sync` and
 * the timings it carried. `sync` is null when no line had one, so a draft
 * without timings behaves exactly as before. Only the `lyrics` array and the
 * lines that had a `sync` are copied.
 */
export function splitDraftSync<T extends { songId: string; targetLanguage: string; lyrics: SyncedLine[] }>(
  draft: T,
): { draft: T; sync: LyricSyncSet | null } {
  if (!draft.lyrics.some((line) => line.sync !== undefined)) return { draft, sync: null };
  const lines: LyricSyncLine[] = [];
  const lyrics = draft.lyrics.map((line) => {
    if (line.sync === undefined) return line;
    const { sync, ...rest } = line;
    const timing = sync as DraftLineSync | null;
    if (timing && typeof timing === "object" && typeof timing.startMs === "number") {
      lines.push({
        lineId: line.id,
        text: line.text,
        startMs: timing.startMs,
        endMs: typeof timing.endMs === "number" ? timing.endMs : null,
        confidence: typeof timing.confidence === "number" ? timing.confidence : DEFAULT_SYNC_CONFIDENCE,
        source: typeof timing.source === "string" && timing.source ? timing.source : DEFAULT_SYNC_SOURCE,
      });
    }
    return rest;
  });
  return {
    draft: { ...draft, lyrics } as T,
    sync: { songId: draft.songId, targetLanguage: draft.targetLanguage, lines, untimed: draft.lyrics.length - lines.length },
  };
}

/**
 * Checks for the content agent's validator (scripts/validate-draft.ts) on
 * the timings of a schema-valid draft. The studio itself is lenient (it
 * leaves such lines out and reports them); the validator makes the agent
 * fix them before committing.
 * - error: an end at or before its start; a start not after the previous
 *   timed line's start (the pack needs strictly increasing starts).
 * - warning: an end that runs into the next timed line; low confidence.
 */
export function draftSyncIssues(lyrics: readonly SyncedLine[]): { path: string; message: string; severity: "error" | "warning" }[] {
  const issues: { path: string; message: string; severity: "error" | "warning" }[] = [];
  let previous: { index: number; startMs: number; endMs: number | null } | null = null;
  lyrics.forEach((line, index) => {
    const sync = line.sync as DraftLineSync | undefined;
    if (!sync || typeof sync.startMs !== "number") return;
    const at = `lyrics[${index}].sync`;
    if (typeof sync.endMs === "number" && sync.endMs <= sync.startMs) {
      issues.push({ path: `${at}.endMs`, message: `endMs ${sync.endMs} is not after startMs ${sync.startMs}`, severity: "error" });
    }
    if (previous && sync.startMs <= previous.startMs) {
      issues.push({
        path: `${at}.startMs`,
        message: `startMs ${sync.startMs} is not after lyrics[${previous.index}].sync.startMs ${previous.startMs} — timings must follow the line order (leave sync out on a line you are not sure about)`,
        severity: "error",
      });
    } else if (previous && previous.endMs !== null && previous.endMs > sync.startMs) {
      issues.push({ path: `lyrics[${previous.index}].sync.endMs`, message: `endMs ${previous.endMs} runs into the next timed line (starts ${sync.startMs}); the studio will drop this end`, severity: "warning" });
    }
    if (typeof sync.confidence === "number" && sync.confidence < LOW_SYNC_CONFIDENCE) {
      issues.push({ path: `${at}.confidence`, message: `confidence ${sync.confidence} is under ${LOW_SYNC_CONFIDENCE}: the operator will be asked to check this line`, severity: "warning" });
    }
    if (!previous || sync.startMs > previous.startMs) previous = { index, startMs: sync.startMs, endMs: typeof sync.endMs === "number" ? sync.endMs : null };
  });
  return issues;
}

function rejectedPlan(lineCount: number, unmatched: number, reason: string): LyricSyncPlan {
  return { candidates: [], skipped: [], unmatched, lineCount, relocated: 0, endsTrimmed: 0, rejected: reason, warnings: [] };
}

/** Indexes of a longest strictly increasing subsequence of `values`. */
function longestIncreasing(values: readonly number[]): Set<number> {
  const tails: number[] = [];
  const previous: number[] = new Array(values.length).fill(-1);
  for (let index = 0; index < values.length; index += 1) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (values[tails[mid]] < values[index]) low = mid + 1;
      else high = mid;
    }
    if (low > 0) previous[index] = tails[low - 1];
    tails[low] = index;
  }
  const keep = new Set<number>();
  let cursor = tails.length ? tails[tails.length - 1] : -1;
  while (cursor >= 0) {
    keep.add(cursor);
    cursor = previous[cursor];
  }
  return keep;
}

/**
 * Check a draft's timings against the project's lyric lines and turn them
 * into timeline candidates. Nothing here throws: a foreign draft comes back
 * `rejected`, single bad lines come back in `skipped`.
 *
 * - Every timing travels with its line text. Same id + same text = used;
 *   otherwise the timing follows its words to the nearest unused line with
 *   the same text (a newer JSON with inserted or renumbered lines), or is
 *   skipped when the text no longer exists.
 * - Timings come out in line order, strictly increasing; a line that breaks
 *   the order is skipped (the fewest possible), never re-ordered.
 */
export function planLyricSync(
  sync: LyricSyncSet,
  target: { songId: string; targetLanguage: string; lines: readonly { id: string; text: string }[] },
  options: { durationMs?: number } = {},
): LyricSyncPlan {
  const lineCount = target.lines.length;
  const unmatched = sync.untimed;
  if (sync.songId !== target.songId) {
    return rejectedPlan(lineCount, unmatched, `the timings are for "${sync.songId}", this song is "${target.songId}"`);
  }
  if (sync.targetLanguage !== target.targetLanguage) {
    return rejectedPlan(lineCount, unmatched, `the timings are for language "${sync.targetLanguage}", this song is "${target.targetLanguage}"`);
  }

  const index = new Map(target.lines.map((line, position) => [line.id, position]));
  const keys = target.lines.map((line) => syncTextKey(line.text));
  const used = new Set<number>();
  const skipped: LyricSyncSkip[] = [];
  const placed: { position: number; candidate: LyricSyncCandidate }[] = [];
  let relocated = 0;
  let endsTrimmed = 0;

  for (const line of sync.lines) {
    let position = index.get(line.lineId);
    const key = syncTextKey(line.text);
    if (position === undefined || keys[position] !== key || used.has(position)) {
      // Follow the text: the nearest unused line with the same words.
      const anchor = position ?? placed[placed.length - 1]?.position ?? 0;
      let best: number | undefined;
      keys.forEach((candidateKey, candidatePosition) => {
        if (candidateKey !== key || used.has(candidatePosition) || !key) return;
        if (best === undefined || Math.abs(candidatePosition - anchor) < Math.abs(best - anchor)) best = candidatePosition;
      });
      if (best === undefined) {
        skipped.push({ lineId: line.lineId, reason: position === undefined ? "unknown-line" : "text-changed" });
        continue;
      }
      if (best !== position) relocated += 1;
      position = best;
    }
    const lineId = target.lines[position].id;
    if (used.has(position)) {
      skipped.push({ lineId, reason: "duplicate" });
      continue;
    }
    if (line.endMs !== null && line.endMs <= line.startMs) {
      skipped.push({ lineId, reason: "end-before-start" });
      continue;
    }
    const durationMs = options.durationMs ?? 0;
    if (durationMs > 0 && line.startMs >= durationMs) {
      skipped.push({ lineId, reason: "after-audio-end" });
      continue;
    }
    let endMs = line.endMs;
    if (durationMs > 0 && endMs !== null && endMs > durationMs) {
      endMs = null;
      endsTrimmed += 1;
    }
    used.add(position);
    placed.push({ position, candidate: { lineId, startMs: line.startMs, endMs, confidence: line.confidence, source: line.source } });
  }

  placed.sort((a, b) => a.position - b.position);
  const keep = longestIncreasing(placed.map((entry) => entry.candidate.startMs));
  const ordered: LyricSyncCandidate[] = [];
  placed.forEach((entry, position) => {
    if (keep.has(position)) ordered.push(entry.candidate);
    else skipped.push({ lineId: entry.candidate.lineId, reason: "out-of-order" });
  });
  for (let position = 0; position < ordered.length - 1; position += 1) {
    const current = ordered[position];
    if (current.endMs !== null && current.endMs > ordered[position + 1].startMs) {
      ordered[position] = { ...current, endMs: null };
      endsTrimmed += 1;
    }
  }

  const warnings: string[] = [];
  if (lineCount > 0 && ordered.length / lineCount < 0.5) warnings.push(`only ${ordered.length} of ${lineCount} lines got a timing`);
  return { candidates: ordered, skipped, unmatched, lineCount, relocated, endsTrimmed, rejected: null, warnings };
}

export interface TimelineSlot {
  startMs: number | null;
  endMs: number | null;
  /** A timing the operator made or confirmed: never replaced by a merge. */
  locked: boolean;
}

export interface MergeResult {
  applied: { lineId: string; startMs: number; endMs: number | null }[];
  skipped: LyricSyncSkip[];
  /**
   * Unlocked timed lines whose new candidate did not fit: their old timing
   * would sit between new neighbours in an unknown order, so it is cleared.
   */
  cleared: string[];
}

/**
 * Put candidate timings between the timings that stay (Whisper "only the
 * untimed lines", imported sync in "fill" mode). Locked timings and timed
 * lines without a candidate stay where they are; a candidate is used only if
 * it fits strictly between its staying neighbours, so the line order the pack
 * needs is never broken. An end that would run into the next line is dropped
 * (the line then lasts until the next one starts).
 */
export function mergeTimings(
  order: readonly string[],
  existing: Readonly<Record<string, TimelineSlot | undefined>>,
  candidates: readonly { lineId: string; startMs: number; endMs: number | null }[],
): MergeResult {
  const byId = new Map(candidates.map((candidate) => [candidate.lineId, candidate]));
  const skipped: LyricSyncSkip[] = [];
  const staying = order.map((id) => {
    const slot = existing[id];
    if (!slot || slot.startMs === null) return null;
    if (slot.locked || !byId.has(id)) return slot.startMs;
    return null;
  });
  // Smallest staying start at or after each position (staying timings may themselves be out of order).
  const nextStay: number[] = new Array(order.length + 1).fill(Number.POSITIVE_INFINITY);
  for (let position = order.length - 1; position >= 0; position -= 1) {
    nextStay[position] = Math.min(nextStay[position + 1], staying[position] ?? Number.POSITIVE_INFINITY);
  }
  const starts: (number | null)[] = order.map((id) => existing[id]?.startMs ?? null);
  const accepted: { position: number; lineId: string; startMs: number; endMs: number | null }[] = [];
  const cleared: string[] = [];
  let previous = Number.NEGATIVE_INFINITY;
  order.forEach((id, position) => {
    const stay = staying[position];
    const candidate = byId.get(id);
    if (stay !== null) {
      if (candidate) skipped.push({ lineId: id, reason: "kept-existing" });
      previous = Math.max(previous, stay);
      return;
    }
    if (!candidate) return;
    if (candidate.startMs > previous && candidate.startMs < nextStay[position + 1]) {
      accepted.push({ position, lineId: id, startMs: candidate.startMs, endMs: candidate.endMs });
      starts[position] = candidate.startMs;
      previous = candidate.startMs;
    } else {
      skipped.push({ lineId: id, reason: "conflicts-existing" });
      if (starts[position] !== null) {
        cleared.push(id);
        starts[position] = null;
      }
    }
  });
  const applied = accepted.map((entry) => {
    let nextStart = Number.POSITIVE_INFINITY;
    for (let position = entry.position + 1; position < order.length; position += 1) {
      const start = starts[position];
      if (start !== null) {
        nextStart = start;
        break;
      }
    }
    return { lineId: entry.lineId, startMs: entry.startMs, endMs: entry.endMs !== null && entry.endMs > nextStart ? null : entry.endMs };
  });
  return { applied, skipped, cleared };
}

/** Reason counts for messages. */
export function countReasons(skipped: readonly LyricSyncSkip[]): Partial<Record<LyricSyncSkipReason, number>> {
  const counts: Partial<Record<LyricSyncSkipReason, number>> = {};
  for (const entry of skipped) counts[entry.reason] = (counts[entry.reason] ?? 0) + 1;
  return counts;
}

/** Persian / English label of a skip reason. */
export function skipReasonLabel(reason: LyricSyncSkipReason): { fa: string; en: string } {
  switch (reason) {
    case "unknown-line":
      return { fa: "سطر در JSON پروژه نیست", en: "line not in the project JSON" };
    case "duplicate":
      return { fa: "تکراری", en: "duplicate" };
    case "text-changed":
      return { fa: "متن سطر عوض شده", en: "line text changed" };
    case "end-before-start":
      return { fa: "پایان قبل از شروع", en: "end before start" };
    case "after-audio-end":
      return { fa: "بعد از پایان صوت", en: "after the audio ends" };
    case "out-of-order":
      return { fa: "خارج از ترتیب", en: "out of order" };
    case "kept-existing":
      return { fa: "زمان قبلی حفظ شد", en: "existing timing kept" };
    case "conflicts-existing":
      return { fa: "با زمان‌های موجود جور نبود", en: "did not fit the existing timings" };
  }
}
