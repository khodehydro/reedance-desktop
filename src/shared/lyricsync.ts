/**
 * Synced lyric timings that arrive next to a draft (1.0.40).
 *
 * A content-only draft may never carry timings (`findForbiddenKeys` refuses
 * `startMs`/`endMs` anywhere in it: Windows owns timing). The content agent
 * can still *suggest* line timings in a separate file next to the draft:
 *
 *     <stem>.rddraft.json      content (unchanged rules)
 *     <stem>.lyricsync.json    optional timing suggestions for its lines
 *
 * The studio reads the sidecar, checks every line against the project's own
 * lyrics and puts the timings on the timeline labelled "imported" — never as
 * reviewed, never over a timing the operator made, and never into the pack
 * beyond the usual `startMs`/`endMs`.
 *
 * Pure functions only (no Node, no DOM): shared by the main process (import,
 * replace JSON) and the timeline (import button, Whisper for the rest).
 */
import { syncTextKey } from "./syncCarry";

export const LYRIC_SYNC_SUFFIX = ".lyricsync.json";
export const LYRIC_SYNC_MAX_BYTES = 1024 * 1024;
export const LYRIC_SYNC_SCHEMA_VERSION = 1;
/** Imported lines under this confidence are flagged yellow on the timeline. */
export const LOW_SYNC_CONFIDENCE = 0.6;
export const DEFAULT_SYNC_CONFIDENCE = 0.5;
const MAX_LINES = 4000;
const MAX_MS = 6 * 60 * 60 * 1000;

export interface LyricSyncLine {
  lineId: string;
  startMs: number;
  endMs: number | null;
  /** 0..1 (default 0.5). */
  confidence: number;
  /** Short neutral provider label (`provider-a`); never a brand name in the product. */
  source: string;
  /** The draft line text the timing was made for (optional, recommended): lets the studio check each line on its own. */
  text?: string;
}

export interface LyricSyncFile {
  syncSchemaVersion: 1;
  songId: string;
  targetLanguage: string;
  /** sha256 of the `.rddraft.json` bytes the sync was made for. */
  draftSha256: string | null;
  generatedAt: string | null;
  generator: string | null;
  lines: LyricSyncLine[];
  unmatched: { lineId: string; reason: string }[];
}

/** Why a timing of the sync file was not put on the timeline. */
export type LyricSyncSkipReason =
  | "unknown-line"
  | "duplicate"
  | "text-changed"
  | "unverified"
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
  /** Lines the file itself lists as not found in its sources. */
  unmatched: number;
  /** Lyric lines of the project. */
  lineCount: number;
  /** Timings that followed their text to another line id. */
  relocated: number;
  /** Ends removed because they ran into the next line or past the audio. */
  endsTrimmed: number;
  /** null = usable; otherwise why the whole file was refused. */
  rejected: string | null;
  warnings: string[];
}

/** `Rare.rddraft.json` → `Rare`, `rare.json` → `rare`. */
export function lyricSyncStem(fileName: string): string {
  return fileName.replace(/\.rddraft\.json$/i, "").replace(/\.lyricsync\.json$/i, "").replace(/\.json$/i, "");
}

/** The sidecar name for a draft file name. */
export function lyricSyncNameFor(draftFileName: string): string {
  return `${lyricSyncStem(draftFileName)}${LYRIC_SYNC_SUFFIX}`;
}

export function isLyricSyncFileName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(LYRIC_SYNC_SUFFIX);
}

function fail(message: string): never {
  throw new Error(`lyric sync file: ${message}`);
}

function wholeMs(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_MS) fail(`${where} must be a whole number of milliseconds ≥ 0`);
  return value;
}

/** Strict parse; throws a readable error for anything structurally wrong. Unknown keys are ignored (forward compatible). */
export function parseLyricSync(text: string): LyricSyncFile {
  if (text.charCodeAt(0) === 0xfeff) fail("starts with a UTF-8 BOM; save it as UTF-8 without BOM");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    fail(`not valid JSON (${error instanceof Error ? error.message : String(error)})`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("must be a JSON object");
  const value = raw as Record<string, unknown>;
  if (value.syncSchemaVersion !== LYRIC_SYNC_SCHEMA_VERSION) fail(`syncSchemaVersion must be ${LYRIC_SYNC_SCHEMA_VERSION}`);
  if (typeof value.songId !== "string" || !value.songId.trim()) fail("songId is missing");
  if (typeof value.targetLanguage !== "string" || !/^[a-z]{2}$/.test(value.targetLanguage)) fail("targetLanguage must be a two-letter code");
  let draftSha256: string | null = null;
  if (value.draftSha256 !== undefined && value.draftSha256 !== null) {
    if (typeof value.draftSha256 !== "string" || !/^[0-9a-f]{64}$/i.test(value.draftSha256)) fail("draftSha256 must be 64 hex characters");
    draftSha256 = value.draftSha256.toLowerCase();
  }
  if (!Array.isArray(value.lines)) fail("lines must be an array");
  if (value.lines.length > MAX_LINES) fail(`more than ${MAX_LINES} lines`);
  const lines = value.lines.map((entry, index): LyricSyncLine => {
    const where = `lines[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail(`${where} must be an object`);
    const line = entry as Record<string, unknown>;
    if (typeof line.lineId !== "string" || !line.lineId || line.lineId.length > 80) fail(`${where}.lineId is missing`);
    const startMs = wholeMs(line.startMs, `${where}.startMs`);
    const endMs = line.endMs === undefined || line.endMs === null ? null : wholeMs(line.endMs, `${where}.endMs`);
    let confidence = DEFAULT_SYNC_CONFIDENCE;
    if (line.confidence !== undefined && line.confidence !== null) {
      if (typeof line.confidence !== "number" || !Number.isFinite(line.confidence) || line.confidence < 0 || line.confidence > 1) fail(`${where}.confidence must be between 0 and 1`);
      confidence = line.confidence;
    }
    let source = "provider";
    if (line.source !== undefined && line.source !== null) {
      if (typeof line.source !== "string" || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(line.source)) fail(`${where}.source must be a short label like provider-a`);
      source = line.source;
    }
    let lineText: string | undefined;
    if (line.text !== undefined && line.text !== null) {
      if (typeof line.text !== "string" || line.text.length > 1000) fail(`${where}.text must be the line text`);
      lineText = line.text;
    }
    return { lineId: line.lineId, startMs, endMs, confidence, source, ...(lineText !== undefined ? { text: lineText } : {}) };
  });
  const unmatched: { lineId: string; reason: string }[] = [];
  if (Array.isArray(value.unmatched)) {
    for (const entry of value.unmatched) {
      if (entry && typeof entry === "object" && typeof (entry as { lineId?: unknown }).lineId === "string") {
        const reason = (entry as { reason?: unknown }).reason;
        unmatched.push({ lineId: (entry as { lineId: string }).lineId, reason: typeof reason === "string" ? reason : "" });
      }
    }
  }
  return {
    syncSchemaVersion: 1,
    songId: value.songId,
    targetLanguage: value.targetLanguage,
    draftSha256,
    generatedAt: typeof value.generatedAt === "string" ? value.generatedAt : null,
    generator: typeof value.generator === "string" ? value.generator : null,
    lines,
    unmatched,
  };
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
 * Check a sync file against the project's lyric lines and turn it into
 * timeline candidates. Nothing here throws: a stale or foreign file comes
 * back `rejected`, single bad lines come back in `skipped`.
 *
 * - `hashMatches`: the file's `draftSha256` is the draft the project was made
 *   from. Then a line id is enough. Otherwise only lines that carry their
 *   `text` are used, each checked (and if needed re-attached) by that text.
 * - Timings come out in line order, strictly increasing; a line that breaks
 *   the order is skipped (the fewest possible), never re-ordered.
 */
export function planLyricSync(
  sync: LyricSyncFile,
  target: { songId: string; targetLanguage: string; lines: readonly { id: string; text: string }[] },
  options: { hashMatches: boolean; durationMs?: number },
): LyricSyncPlan {
  const lineCount = target.lines.length;
  const unmatched = sync.unmatched.length;
  if (sync.songId !== target.songId) {
    return rejectedPlan(lineCount, unmatched, `the sync file is for "${sync.songId}", this song is "${target.songId}"`);
  }
  if (sync.targetLanguage !== target.targetLanguage) {
    return rejectedPlan(lineCount, unmatched, `the sync file is for language "${sync.targetLanguage}", this song is "${target.targetLanguage}"`);
  }
  const withText = sync.lines.filter((line) => line.text !== undefined).length;
  if (!options.hashMatches && withText === 0 && sync.lines.length > 0) {
    return rejectedPlan(
      lineCount,
      unmatched,
      "the JSON changed after the sync file was made (draftSha256 does not match) and its lines carry no text to check them by",
    );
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
    if (line.text !== undefined) {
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
    } else if (!options.hashMatches) {
      skipped.push({ lineId: line.lineId, reason: "unverified" });
      continue;
    } else if (position === undefined) {
      skipped.push({ lineId: line.lineId, reason: "unknown-line" });
      continue;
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
  if (!options.hashMatches && sync.draftSha256) warnings.push("the JSON changed after the sync file was made; each line was checked by its text");
  if (!options.hashMatches && withText < sync.lines.length) warnings.push(`${sync.lines.length - withText} timing(s) without line text could not be checked and were left out`);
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
      return { fa: "سطر در JSON نیست", en: "line not in the JSON" };
    case "duplicate":
      return { fa: "تکراری", en: "duplicate" };
    case "text-changed":
      return { fa: "متن سطر عوض شده", en: "line text changed" };
    case "unverified":
      return { fa: "بدون متن، قابل بررسی نبود", en: "no text to check" };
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
