import { ENVELOPE_HOP_MS, silenceThreshold } from "./autoSync";

/**
 * First timing of a TTS class chunk (1.0.46), before Whisper: the chunk holds
 * `weights.length` segments read one after another with a ~0.7 s pause
 * between them, so the boundaries are the longest pauses near the positions
 * the text lengths predict. Times are relative to the chunk start.
 *
 * Confidence: 0.75 when exactly the expected number of clear (≥ 450 ms)
 * pauses was found, otherwise 0.4 (shown yellow; run Whisper or listen).
 */
export interface SplitPiece {
  startMs: number;
  endMs: number;
  confidence: number;
}

const CLEAR_PAUSE_MS = 450;
const MIN_PAUSE_MS = 120;
const LEAD_MS = 60;
const TAIL_MS = 120;

interface Run {
  from: number;
  to: number;
}

function runsOf(envelope: Float32Array, threshold: number, hopMs: number): Run[] {
  const runs: Run[] = [];
  let start = -1;
  for (let frame = 0; frame <= envelope.length; frame += 1) {
    const silent = frame < envelope.length && envelope[frame] < threshold;
    if (silent && start < 0) start = frame;
    if (!silent && start >= 0) {
      if ((frame - start) * hopMs >= MIN_PAUSE_MS) runs.push({ from: start * hopMs, to: frame * hopMs });
      start = -1;
    }
  }
  return runs;
}

export interface SplitOptions {
  /**
   * What counts as a sure boundary: 450 ms between class segments, about
   * 1.2 s between the boxes of a voices recording (read with a two-second
   * pause; sentence pauses inside a box are shorter).
   */
  clearPauseMs?: number;
  /**
   * Fallback pick: score = pause length − distance from the expected place ×
   * this. 0.35 for short class segments; far lower for minutes-long voice
   * boxes, whose expected places are only rough.
   */
  distanceWeight?: number;
}

export function splitBySilence(envelope: Float32Array, weights: readonly number[], hopMs = ENVELOPE_HOP_MS, options: SplitOptions = {}): SplitPiece[] {
  const clearPauseMs = options.clearPauseMs ?? CLEAR_PAUSE_MS;
  const distanceWeight = options.distanceWeight ?? 0.35;
  const count = weights.length;
  const totalMs = envelope.length * hopMs;
  if (count === 0) return [];
  const threshold = silenceThreshold(envelope);
  const runs = runsOf(envelope, threshold, hopMs);
  // Speech span: from the end of a leading silence to the start of a trailing one.
  let lead = runs.length && runs[0].from === 0 ? runs[0].to : 0;
  let trail = runs.length && runs[runs.length - 1].to >= totalMs - hopMs ? runs[runs.length - 1].from : totalMs;
  // No speech found at all (one silent run): split the whole clip by the text lengths.
  if (trail <= lead) {
    lead = 0;
    trail = totalMs;
  }
  const inner = runs.filter((run) => run.from > lead && run.to < trail);
  if (count === 1) return [{ startMs: Math.max(0, lead - LEAD_MS), endMs: Math.min(totalMs, trail + TAIL_MS), confidence: 0.9 }];

  const sum = weights.reduce((a, b) => a + Math.max(1, b), 0);
  const span = Math.max(1, trail - lead);
  const expected: number[] = [];
  let acc = 0;
  for (let index = 0; index < count - 1; index += 1) {
    acc += Math.max(1, weights[index]);
    expected.push(lead + (span * acc) / sum);
  }
  const clear = inner.filter((run) => run.to - run.from >= clearPauseMs);
  let chosen: Run[];
  if (clear.length === count - 1) {
    chosen = clear;
  } else {
    // Ordered pick: boundary k takes the best pause after boundary k−1, scored by length and distance from its expected place.
    chosen = [];
    let after = lead;
    for (let k = 0; k < count - 1; k += 1) {
      const remaining = count - 2 - k;
      const candidates = inner.filter((run) => run.from > after);
      // Leave enough pauses for the remaining boundaries.
      const usable = candidates.slice(0, Math.max(0, candidates.length - remaining));
      let best: Run | null = null;
      let bestScore = -Infinity;
      for (const run of usable) {
        const center = (run.from + run.to) / 2;
        const score = run.to - run.from - Math.abs(center - expected[k]) * distanceWeight;
        if (score > bestScore) {
          bestScore = score;
          best = run;
        }
      }
      if (!best) {
        const at = Math.max(after + 1, Math.round(expected[k]));
        best = { from: at, to: at };
      }
      chosen.push(best);
      after = best.to;
    }
  }
  const confidence = clear.length === count - 1 ? 0.75 : 0.4;
  const pieces: SplitPiece[] = [];
  for (let index = 0; index < count; index += 1) {
    const start = index === 0 ? lead : chosen[index - 1].to;
    const end = index === count - 1 ? trail : chosen[index].from;
    const startMs = Math.max(0, Math.round(start - LEAD_MS));
    const limit = index === count - 1 ? totalMs : (chosen[index].from + chosen[index].to) / 2;
    const endMs = Math.max(startMs + 1, Math.round(Math.min(limit, end + TAIL_MS)));
    pieces.push({ startMs, endMs, confidence });
  }
  // Keep the pieces ordered and non-overlapping.
  for (let index = 1; index < pieces.length; index += 1) {
    if (pieces[index].startMs < pieces[index - 1].endMs) pieces[index].startMs = pieces[index - 1].endMs;
    if (pieces[index].endMs <= pieces[index].startMs) pieces[index].endMs = pieces[index].startMs + 1;
  }
  return pieces;
}
