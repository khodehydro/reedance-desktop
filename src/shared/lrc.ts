/**
 * Synced lyrics in LRC format (LRCLIB `syncedLyrics`, 1.0.42) → timeline
 * candidates for the project's own lyric lines.
 *
 * Only the *times* are taken. The text of an LRC file never enters the
 * project: every LRC line is paired with one of our lines by its words, in
 * order (a monotonic alignment that tolerates punctuation/case/accents,
 * extra or missing lines, repeats, and a long line the content agent split
 * in two — or two short lines we joined). Lines without a convincing partner
 * stay untimed; estimated starts get a low confidence so they are reviewed.
 *
 * Pure functions only (no Node, no DOM).
 */
import { LOW_SYNC_CONFIDENCE, type LyricSyncCandidate, type LyricSyncPlan, type LyricSyncSkip } from "./lyricsync";

export interface LrcEntry {
  startMs: number;
  /** Text without timestamps / word tags; "" = an instrumental gap marker. */
  text: string;
}

const MAX_ENTRIES = 5000;

/** Parse LRC: several stamps per line, `[offset:±ms]`, metadata tags and `<mm:ss.xx>` word tags. Sorted by time. */
export function parseLrc(text: string): LrcEntry[] {
  let offset = 0;
  const entries: LrcEntry[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const offsetTag = /^\[offset:\s*([+-]?\d+)\s*\]$/i.exec(line);
    if (offsetTag) {
      offset = Number(offsetTag[1]);
      continue;
    }
    const stamps: number[] = [];
    let rest = line;
    for (;;) {
      const match = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest);
      if (!match) break;
      const fraction = match[3] ?? "";
      const ms = fraction.length === 0 ? 0 : fraction.length === 1 ? Number(fraction) * 100 : fraction.length === 2 ? Number(fraction) * 10 : Number(fraction);
      stamps.push(Number(match[1]) * 60_000 + Number(match[2]) * 1000 + ms);
      rest = rest.slice(match[0].length);
    }
    if (!stamps.length) continue; // [ar:..], [ti:..], credits without time
    const lyric = rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "").replace(/\s+/g, " ").trim();
    for (const stamp of stamps) entries.push({ startMs: Math.max(0, stamp - offset), text: lyric });
    if (entries.length > MAX_ENTRIES) break;
  }
  return entries.sort((a, b) => a.startMs - b.startMs);
}

/** Comparable form of a line: no accents, case, punctuation or apostrophes. */
export function lrcKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function bigrams(key: string): Map<string, number> {
  const compact = key.replace(/ /g, "");
  const out = new Map<string, number>();
  if (compact.length === 1) out.set(compact, 1);
  for (let index = 0; index < compact.length - 1; index += 1) {
    const gram = compact.slice(index, index + 2);
    out.set(gram, (out.get(gram) ?? 0) + 1);
  }
  return out;
}

/** Dice similarity of two keys over character bigrams (0..1); works without spaces (ko). */
export function lineSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const left = bigrams(a);
  const right = bigrams(b);
  let total = 0;
  let shared = 0;
  for (const count of left.values()) total += count;
  for (const [gram, count] of right) {
    total += count;
    shared += Math.min(count, left.get(gram) ?? 0);
  }
  return total ? (2 * shared) / total : 0;
}

/** A pairing below this is no pairing. */
export const MIN_LINE_SIMILARITY = 0.55;
/** A split/joined pairing must be this convincing (and beat each half on its own). */
const MIN_JOIN_SIMILARITY = 0.75;

type Step =
  | { kind: "11"; p: number; l: number; sim: number }
  | { kind: "12"; p: number; l: number; sim: number }
  | { kind: "21"; p: number; l: number; sim: number };

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Pair LRC entries with the project's lyric lines and turn them into
 * timeline candidates. `source` is stored on each candidate (e.g. "lrclib").
 */
export function planLrcSync(
  lrc: readonly LrcEntry[],
  target: { lines: readonly { id: string; text: string }[] },
  options: { durationMs?: number; source?: string } = {},
): LyricSyncPlan {
  const lineCount = target.lines.length;
  const source = options.source ?? "lrc";
  const sung = lrc.map((entry, index) => ({ ...entry, index, key: lrcKey(entry.text) })).filter((entry) => entry.key);
  if (!sung.length) {
    return { candidates: [], skipped: [], unmatched: lineCount, lineCount, relocated: 0, endsTrimmed: 0, rejected: "these synced lyrics have no timed lines", warnings: [] };
  }
  const keys = target.lines.map((line) => lrcKey(line.text));
  const n = keys.length;
  const m = sung.length;
  const width = m + 1;
  const score = new Float64Array((n + 1) * width);
  const back = new Uint8Array((n + 1) * width); // 0 none, 1 skip P, 2 skip L, 3 = 1:1, 4 = 1:2, 5 = 2:1
  const simAt = new Float64Array((n + 1) * width);
  const gain = (sim: number, lines: number): number => (sim >= MIN_LINE_SIMILARITY ? sim * lines : Number.NEGATIVE_INFINITY);
  const joinGain = (sim: number, lines: number, halves: readonly number[]): number =>
    sim >= MIN_JOIN_SIMILARITY && sim > Math.max(...halves) + 0.03 ? sim * lines : Number.NEGATIVE_INFINITY;

  for (let i = 0; i <= n; i += 1) {
    for (let j = 0; j <= m; j += 1) {
      const at = i * width + j;
      if (i === 0 && j === 0) continue;
      let best = Number.NEGATIVE_INFINITY;
      let move = 0;
      let bestSim = 0;
      const consider = (value: number, step: number, sim: number): void => {
        if (value > best + 1e-9) {
          best = value;
          move = step;
          bestSim = sim;
        }
      };
      if (i >= 1 && j >= 1 && keys[i - 1]) {
        const sim = lineSimilarity(keys[i - 1], sung[j - 1].key);
        consider(score[(i - 1) * width + j - 1] + gain(sim, 1), 3, sim);
      }
      if (i >= 1 && j >= 2 && keys[i - 1]) {
        // One of our lines = two source lines (the source split it).
        const sim = lineSimilarity(keys[i - 1], `${sung[j - 2].key} ${sung[j - 1].key}`);
        const halves = [lineSimilarity(keys[i - 1], sung[j - 2].key), lineSimilarity(keys[i - 1], sung[j - 1].key)];
        consider(score[(i - 1) * width + j - 2] + joinGain(sim, 1, halves), 4, sim);
      }
      if (i >= 2 && j >= 1 && keys[i - 2] && keys[i - 1]) {
        // Two of our lines in one source line (a long line split by the content agent).
        const sim = lineSimilarity(`${keys[i - 2]} ${keys[i - 1]}`, sung[j - 1].key);
        const halves = [lineSimilarity(keys[i - 2], sung[j - 1].key), lineSimilarity(keys[i - 1], sung[j - 1].key)];
        consider(score[(i - 2) * width + j - 1] + joinGain(sim, 2, halves) * 0.95, 5, sim);
      }
      if (i >= 1) consider(score[(i - 1) * width + j], 1, 0);
      if (j >= 1) consider(score[i * width + j - 1], 2, 0);
      score[at] = best;
      back[at] = move;
      simAt[at] = bestSim;
    }
  }

  const steps: Step[] = [];
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const at = i * width + j;
    const move = back[at];
    if (move === 3) steps.push({ kind: "11", p: i - 1, l: j - 1, sim: simAt[at] });
    if (move === 4) steps.push({ kind: "12", p: i - 1, l: j - 2, sim: simAt[at] });
    if (move === 5) steps.push({ kind: "21", p: i - 2, l: j - 1, sim: simAt[at] });
    if (move === 1 || move === 3 || move === 4) i -= 1;
    if (move === 5) i -= 2;
    if (move === 2 || move === 3 || move === 5) j -= 1;
    if (move === 4) j -= 2;
    if (move === 0) break;
  }
  steps.reverse();

  /** The stamp after LRC entry `index` (any entry, gap markers too) and whether it is a gap marker. */
  const after = (index: number): { startMs: number; gap: boolean } | null => {
    const next = lrc[index + 1];
    return next ? { startMs: next.startMs, gap: !lrcKey(next.text) } : null;
  };
  const endAfter = (index: number): number | null => {
    const next = after(index);
    return next && next.gap ? next.startMs : null;
  };

  const raw: LyricSyncCandidate[] = [];
  for (const step of steps) {
    if (step.kind === "11") {
      const entry = sung[step.l];
      raw.push({ lineId: target.lines[step.p].id, startMs: entry.startMs, endMs: endAfter(entry.index), confidence: round2(0.95 * step.sim), source });
    } else if (step.kind === "12") {
      const first = sung[step.l];
      const second = sung[step.l + 1];
      raw.push({ lineId: target.lines[step.p].id, startMs: first.startMs, endMs: endAfter(second.index), confidence: round2(0.9 * step.sim), source });
    } else {
      const entry = sung[step.l];
      const next = after(entry.index);
      const lenA = keys[step.p].length;
      const lenB = keys[step.p + 1].length;
      const chunkEnd = next ? next.startMs : entry.startMs + 250 * (lenA + lenB) / 4;
      const split = Math.round(entry.startMs + ((chunkEnd - entry.startMs) * lenA) / Math.max(1, lenA + lenB));
      raw.push({ lineId: target.lines[step.p].id, startMs: entry.startMs, endMs: null, confidence: round2(0.85 * step.sim), source });
      // The second half's start is an estimate from the text length: always reviewed.
      raw.push({ lineId: target.lines[step.p + 1].id, startMs: split, endMs: next && next.gap ? next.startMs : null, confidence: round2(Math.min(LOW_SYNC_CONFIDENCE - 0.05, 0.55 * step.sim)), source });
    }
  }

  const skipped: LyricSyncSkip[] = [];
  const durationMs = options.durationMs ?? 0;
  let endsTrimmed = 0;
  const candidates: LyricSyncCandidate[] = [];
  for (const candidate of raw) {
    if (durationMs > 0 && candidate.startMs >= durationMs) {
      skipped.push({ lineId: candidate.lineId, reason: "after-audio-end" });
      continue;
    }
    const previous = candidates[candidates.length - 1];
    if (previous && candidate.startMs <= previous.startMs) {
      skipped.push({ lineId: candidate.lineId, reason: "out-of-order" });
      continue;
    }
    let endMs = candidate.endMs;
    if (endMs !== null && (endMs <= candidate.startMs || (durationMs > 0 && endMs > durationMs))) {
      endMs = null;
      endsTrimmed += 1;
    }
    candidates.push({ ...candidate, endMs });
  }
  for (let index = 0; index < candidates.length - 1; index += 1) {
    const current = candidates[index];
    if (current.endMs !== null && current.endMs > candidates[index + 1].startMs) {
      candidates[index] = { ...current, endMs: null };
      endsTrimmed += 1;
    }
  }
  const warnings: string[] = [];
  if (lineCount > 0 && candidates.length / lineCount < 0.5) warnings.push(`only ${candidates.length} of ${lineCount} lines found a partner in these synced lyrics`);
  return { candidates, skipped, unmatched: lineCount - candidates.length - skipped.length, lineCount, relocated: 0, endsTrimmed, rejected: null, warnings };
}
