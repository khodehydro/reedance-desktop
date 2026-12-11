/**
 * Automatic story sync (Studio 1.0.16).
 *
 * The narration text is already known — the story lines of the draft — so the
 * job is forced alignment, not transcription: find where each known line is
 * spoken. The pipeline:
 *
 *   1. whisper.cpp (large-v3, DTW token timestamps) transcribes the narration
 *      into words with times (`whisperWords`).
 *   2. The recognised words are aligned to the reference words of the story
 *      with a global alignment (Needleman–Wunsch) on language-aware normalised
 *      text, tolerant to misheard words, split/merged words (1↔2), skipped or
 *      hallucinated words (`alignTokens`). Korean (and other scripts written
 *      without reliable word spacing) is aligned per syllable/character.
 *   3. Each line takes the times of its matched words; unmatched edges are
 *      extrapolated from the speaking rate, lines without any match are
 *      interpolated between their neighbours (`lineEstimates`).
 *   4. Every boundary is snapped to the real pause in the waveform (energy
 *      envelope of the 16 kHz PCM) — the narrator stops between lines, so the
 *      silence gives millisecond-accurate cuts (`refineWithEnvelope`).
 *   5. The result is made valid for the `story-timed` gate (strictly rising
 *      starts, end > start, end ≤ next start, inside the audio) and every line
 *      gets a confidence; doubtful lines are flagged for review by ear.
 *
 * Pure functions only: no Node, no DOM. Unit tested in tests/auto-sync.test.ts.
 */

export type AutoSyncModelId = "large-v3" | "large-v3-turbo";

export interface WhisperWord {
  /** Raw text as recognised (leading space removed). */
  text: string;
  startMs: number;
  endMs: number;
  /** Mean token probability, 0..1. */
  p: number;
}

export interface AutoSyncInputLine {
  id: string;
  text: string;
}

export type AutoSyncReason = "unmatched" | "low-match" | "edge-guessed" | "no-pause" | "odd-duration" | "off-voice" | "low-probability";

export interface AutoSyncLine {
  lineId: string;
  startMs: number;
  endMs: number;
  /** 0..1: share of the line's text matched in the recognition, weighted by the boundaries. */
  confidence: number;
  flagged: boolean;
  reasons: AutoSyncReason[];
}

export interface AutoSyncProposal {
  lines: AutoSyncLine[];
  /** Recognised words. */
  words: number;
  /** Share of reference tokens matched (exact or fuzzy). */
  matchedRatio: number;
  flaggedCount: number;
}

/* ------------------------------------------------------------------------ */
/* whisper.cpp JSON (-ojf)                                                   */
/* ------------------------------------------------------------------------ */

interface JsonToken {
  text?: unknown;
  offsets?: { from?: unknown; to?: unknown };
  p?: unknown;
  t_dtw?: unknown;
  t_dtw_start?: unknown;
}

interface JsonSegment {
  offsets?: { from?: unknown; to?: unknown };
  text?: unknown;
  tokens?: unknown;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** whisper.cpp special tokens: [_BEG_], [_TT_123], [_SOT_], <|endoftext|> … */
export function isSpecialToken(text: string): boolean {
  const trimmed = text.trim();
  return /^\[_[^\]]*\]$/.test(trimmed) || /^<\|[^|]*\|>$/.test(trimmed);
}

/**
 * Words with times from whisper.cpp `-ojf` output. A token starting with a
 * space opens a new word (BPE convention); punctuation-only tokens join the
 * text but never stretch the timing. DTW times (`t_dtw_start`/`t_dtw`, in
 * 10 ms units) are preferred; otherwise the token offsets (ms) are used.
 */
export function whisperWords(json: unknown): WhisperWord[] {
  const segments = (json as { transcription?: unknown })?.transcription;
  if (!Array.isArray(segments)) return [];
  const words: WhisperWord[] = [];
  type Building = { text: string; start: number | null; end: number | null; pSum: number; pCount: number };
  let current: Building | null = null;
  const flush = (): void => {
    if (!current) return;
    const text = current.text.trim();
    if (text && current.start !== null && current.end !== null) {
      words.push({
        text,
        startMs: Math.max(0, Math.round(current.start)),
        endMs: Math.max(Math.round(current.start) + 1, Math.round(current.end)),
        p: current.pCount ? current.pSum / current.pCount : 0,
      });
    }
    current = null;
  };
  for (const rawSegment of segments as JsonSegment[]) {
    const tokens = Array.isArray(rawSegment?.tokens) ? (rawSegment.tokens as JsonToken[]) : [];
    const segFrom = finiteNumber(rawSegment?.offsets?.from);
    const segTo = finiteNumber(rawSegment?.offsets?.to);
    flush();
    let previousDtwEnd: number | null = null;
    if (tokens.length === 0) {
      // Plain JSON (no tokens): one pseudo-word per segment word, spread evenly.
      const text = typeof rawSegment?.text === "string" ? rawSegment.text : "";
      const parts = text.split(/\s+/).filter(Boolean);
      if (parts.length && segFrom !== null && segTo !== null && segTo > segFrom) {
        const step = (segTo - segFrom) / parts.length;
        parts.forEach((part, index) =>
          words.push({ text: part, startMs: Math.round(segFrom + step * index), endMs: Math.round(segFrom + step * (index + 1)), p: 0.5 }),
        );
      }
      continue;
    }
    for (const token of tokens) {
      const text = typeof token?.text === "string" ? token.text : "";
      if (!text || isSpecialToken(text)) continue;
      const dtwEndRaw = finiteNumber(token.t_dtw);
      const dtwStartRaw = finiteNumber(token.t_dtw_start);
      const dtwEnd = dtwEndRaw !== null && dtwEndRaw >= 0 ? dtwEndRaw * 10 : null;
      const dtwStart = dtwStartRaw !== null && dtwStartRaw >= 0 ? dtwStartRaw * 10 : previousDtwEnd;
      const offFrom = finiteNumber(token.offsets?.from);
      const offTo = finiteNumber(token.offsets?.to);
      let start: number | null;
      let end: number | null;
      if (dtwEnd !== null) {
        start = dtwStart !== null ? Math.min(dtwStart, dtwEnd) : dtwEnd;
        end = dtwEnd;
        previousDtwEnd = dtwEnd;
      } else {
        start = offFrom;
        end = offTo;
      }
      const opensWord = /^\s/.test(text) || current === null;
      if (opensWord) {
        flush();
        current = { text: "", start: null, end: null, pSum: 0, pCount: 0 };
      }
      const building = current as Building | null;
      if (!building) continue;
      building.text += text;
      const timed = /[\p{L}\p{N}]/u.test(text);
      if (timed && start !== null && end !== null) {
        if (building.start === null || start < building.start) building.start = start;
        if (building.end === null || end > building.end) building.end = end;
      }
      const p = finiteNumber(token.p);
      if (timed && p !== null) {
        building.pSum += Math.max(0, Math.min(1, p));
        building.pCount += 1;
      }
    }
    flush();
  }
  // Times must not run backwards (DTW can jitter by a frame across tokens).
  for (let index = 1; index < words.length; index += 1) {
    const previous = words[index - 1];
    const word = words[index];
    if (word.startMs < previous.startMs) word.startMs = previous.startMs;
    if (word.endMs <= word.startMs) word.endMs = word.startMs + 1;
  }
  return words;
}

/* ------------------------------------------------------------------------ */
/* Normalisation                                                            */
/* ------------------------------------------------------------------------ */

/** Scripts aligned per character instead of per word. */
export function alignsByCharacter(language: string): boolean {
  return ["ko", "ja", "zh", "th", "yue"].includes(language.toLowerCase());
}

function lowerFor(text: string, language: string): string {
  const tag = language === "tr" || language === "az" ? language : language || "en";
  try {
    return text.toLocaleLowerCase(tag);
  } catch {
    return text.toLowerCase();
  }
}

/**
 * Comparable form of one word: NFKC, language-aware lower case (Turkish
 * İ/I → i/ı), German ß → ss, Russian ё → е, diacritics removed (except for
 * character-aligned scripts), then only letters and digits.
 */
export function normalizeWord(text: string, language: string): string {
  let value = text.normalize("NFKC");
  value = lowerFor(value, language);
  value = value.replace(/ß/g, "ss").replace(/ё/g, "е");
  // Persian (class teacher track, 1.0.46): Arabic yeh/kaf and heh variants are the same letter.
  value = value.replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/ة/g, "ه").replace(/[أإآ]/g, "ا");
  if (!alignsByCharacter(language)) {
    value = value
      .normalize("NFD")
      .replace(/\p{M}+/gu, "")
      .normalize("NFC");
  }
  return value.replace(/[^\p{L}\p{N}]+/gu, "");
}

export interface RefToken {
  norm: string;
  line: number;
}

export interface HypToken {
  norm: string;
  startMs: number;
  endMs: number;
  p: number;
}

export function referenceTokens(lines: readonly AutoSyncInputLine[], language: string): RefToken[] {
  const byChar = alignsByCharacter(language);
  const out: RefToken[] = [];
  lines.forEach((line, lineIndex) => {
    for (const piece of line.text.split(/\s+/)) {
      const norm = normalizeWord(piece, language);
      if (!norm) continue;
      if (byChar) for (const char of Array.from(norm)) out.push({ norm: char, line: lineIndex });
      else out.push({ norm, line: lineIndex });
    }
  });
  return out;
}

export function hypothesisTokens(words: readonly WhisperWord[], language: string): HypToken[] {
  const byChar = alignsByCharacter(language);
  const out: HypToken[] = [];
  for (const word of words) {
    // A recognised "word" can still contain spaces/hyphens inside: split by
    // the same rule as the reference and share its time by length.
    const pieces = word.text
      .split(/\s+/)
      .map((piece) => normalizeWord(piece, language))
      .filter(Boolean);
    const units = byChar ? pieces.flatMap((piece) => Array.from(piece)) : pieces;
    if (units.length === 0) continue;
    const totalLength = units.reduce((sum, unit) => sum + Array.from(unit).length, 0);
    const span = Math.max(1, word.endMs - word.startMs);
    let consumed = 0;
    for (const unit of units) {
      const length = Array.from(unit).length;
      const startMs = word.startMs + (span * consumed) / totalLength;
      consumed += length;
      const endMs = word.startMs + (span * consumed) / totalLength;
      out.push({ norm: unit, startMs: Math.round(startMs), endMs: Math.max(Math.round(startMs) + 1, Math.round(endMs)), p: word.p });
    }
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Alignment                                                                */
/* ------------------------------------------------------------------------ */

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const left = Array.from(a);
  const right = Array.from(b);
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;
  let previous = new Array<number>(right.length + 1);
  let current = new Array<number>(right.length + 1);
  for (let j = 0; j <= right.length; j += 1) previous[j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[right.length];
}

/** 0..1 string similarity (1 = identical). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const la = Array.from(a).length;
  const lb = Array.from(b).length;
  const longest = Math.max(la, lb);
  if (longest === 0) return 1;
  if (Math.min(la, lb) / longest < 0.4) return 0;
  return 1 - levenshtein(a, b) / longest;
}

const MATCH_THRESHOLD = 0.6;
const GAP = -0.6;

function pairScore(sim: number): number {
  return sim >= MATCH_THRESHOLD ? 2 * sim - 0.2 : -1;
}

export type MatchKind = "exact" | "fuzzy" | "weak";

export interface TokenMatch {
  startMs: number;
  endMs: number;
  kind: MatchKind;
  p: number;
  /** Edges of the whole recognised word when one word was split over two reference tokens. */
  wordStartMs?: number;
  wordEndMs?: number;
}

/**
 * Global alignment of reference tokens to recognised tokens. Returns one
 * entry per reference token: its time when it was matched (exact / fuzzy) or
 * paired with a dissimilar recognised token in the same slot (weak — used for
 * timing, not for confidence), `null` when whisper skipped it.
 */
export function alignTokens(ref: readonly RefToken[], hyp: readonly HypToken[], byChar = false): (TokenMatch | null)[] {
  const n = ref.length;
  const m = hyp.length;
  const result: (TokenMatch | null)[] = new Array(n).fill(null);
  if (n === 0 || m === 0) return result;
  const width = m + 1;
  const score = new Float64Array((n + 1) * width);
  // 0 diag, 1 skip ref, 2 skip hyp, 3 one ref ↔ two hyp, 4 two ref ↔ one hyp
  const back = new Uint8Array((n + 1) * width);
  for (let i = 1; i <= n; i += 1) {
    score[i * width] = i * GAP;
    back[i * width] = 1;
  }
  for (let j = 1; j <= m; j += 1) {
    score[j] = j * GAP;
    back[j] = 2;
  }
  const simCache = new Map<string, number>();
  const sim = (a: string, b: string): number => {
    if (byChar) return a === b ? 1 : 0;
    const key = `${a}\u0000${b}`;
    let value = simCache.get(key);
    if (value === undefined) {
      value = similarity(a, b);
      simCache.set(key, value);
    }
    return value;
  };
  for (let i = 1; i <= n; i += 1) {
    const r = ref[i - 1].norm;
    for (let j = 1; j <= m; j += 1) {
      const h = hyp[j - 1].norm;
      let best = score[(i - 1) * width + (j - 1)] + pairScore(sim(r, h));
      let op = 0;
      const up = score[(i - 1) * width + j] + GAP;
      if (up > best) {
        best = up;
        op = 1;
      }
      const left = score[i * width + (j - 1)] + GAP;
      if (left > best) {
        best = left;
        op = 2;
      }
      if (!byChar && j >= 2) {
        const joined = hyp[j - 2].norm + h;
        const s = sim(r, joined);
        if (s >= 0.8) {
          const value = score[(i - 1) * width + (j - 2)] + pairScore(s) + 0.1;
          if (value > best) {
            best = value;
            op = 3;
          }
        }
      }
      if (!byChar && i >= 2) {
        const joined = ref[i - 2].norm + r;
        const s = sim(joined, h);
        if (s >= 0.8) {
          const value = score[(i - 2) * width + (j - 1)] + pairScore(s) + 0.1;
          if (value > best) {
            best = value;
            op = 4;
          }
        }
      }
      score[i * width + j] = best;
      back[i * width + j] = op;
    }
  }
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const op = i === 0 ? 2 : j === 0 ? 1 : back[i * width + j];
    if (op === 0) {
      const r = ref[i - 1];
      const h = hyp[j - 1];
      const s = sim(r.norm, h.norm);
      result[i - 1] = { startMs: h.startMs, endMs: h.endMs, kind: s === 1 ? "exact" : s >= MATCH_THRESHOLD ? "fuzzy" : "weak", p: h.p };
      i -= 1;
      j -= 1;
    } else if (op === 1) {
      i -= 1;
    } else if (op === 2) {
      j -= 1;
    } else if (op === 3) {
      const a = hyp[j - 2];
      const b = hyp[j - 1];
      result[i - 1] = { startMs: a.startMs, endMs: b.endMs, kind: "fuzzy", p: (a.p + b.p) / 2 };
      i -= 1;
      j -= 2;
    } else {
      const h = hyp[j - 1];
      const first = ref[i - 2];
      const second = ref[i - 1];
      const la = Array.from(first.norm).length;
      const lb = Array.from(second.norm).length;
      const cut = Math.round(h.startMs + ((h.endMs - h.startMs) * la) / Math.max(1, la + lb));
      result[i - 2] = { startMs: h.startMs, endMs: Math.max(h.startMs + 1, cut), kind: "fuzzy", p: h.p, wordStartMs: h.startMs, wordEndMs: h.endMs };
      result[i - 1] = { startMs: cut, endMs: Math.max(cut + 1, h.endMs), kind: "fuzzy", p: h.p, wordStartMs: h.startMs, wordEndMs: h.endMs };
      i -= 2;
      j -= 1;
    }
  }
  return result;
}

/* ------------------------------------------------------------------------ */
/* Line estimates                                                           */
/* ------------------------------------------------------------------------ */

export interface LineEstimate {
  startMs: number | null;
  endMs: number | null;
  /** Matched share of the line's characters (exact/fuzzy count 1, weak 0.4). */
  coverage: number;
  firstMatched: boolean;
  lastMatched: boolean;
  meanP: number;
  chars: number;
  /** When the first recognised word of the line ended / the last one started (sanity bounds for the cut). */
  firstWordEndMs: number | null;
  lastWordStartMs: number | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Sanity bounds of a line from its recognised (non-weak) words: when the
 * first word ended and the last one started. Split words use the whole
 * recognised word, and a degenerate (near zero-length) whisper word defers to
 * its neighbour, so the bounds are never earlier/later than what was heard.
 */
function wordBounds(lineMatches: readonly (TokenMatch | null)[]): { firstWordEndMs: number | null; lastWordStartMs: number | null } {
  const heard = lineMatches.filter((match): match is TokenMatch => !!match && match.kind !== "weak");
  if (heard.length === 0) return { firstWordEndMs: null, lastWordStartMs: null };
  const end = (match: TokenMatch) => match.wordEndMs ?? match.endMs;
  const start = (match: TokenMatch) => match.wordStartMs ?? match.startMs;
  const degenerate = (match: TokenMatch) => end(match) - start(match) < 60;
  const first = degenerate(heard[0]) && heard.length > 1 ? heard[1] : heard[0];
  const last = degenerate(heard[heard.length - 1]) && heard.length > 1 ? heard[heard.length - 2] : heard[heard.length - 1];
  return { firstWordEndMs: Math.round(end(first)), lastWordStartMs: Math.round(start(last)) };
}

export function lineEstimates(lineCount: number, ref: readonly RefToken[], matches: readonly (TokenMatch | null)[]): LineEstimate[] {
  const perChar: number[] = [];
  ref.forEach((token, index) => {
    const match = matches[index];
    if (match && match.kind === "exact") {
      const length = Array.from(token.norm).length;
      if (length > 0) perChar.push((match.endMs - match.startMs) / length);
    }
  });
  const msPerChar = Math.min(200, Math.max(35, median(perChar) ?? 70));
  const estimates: LineEstimate[] = [];
  for (let line = 0; line < lineCount; line += 1) {
    const indices: number[] = [];
    ref.forEach((token, index) => {
      if (token.line === line) indices.push(index);
    });
    const chars = indices.reduce((sum, index) => sum + Array.from(ref[index].norm).length, 0);
    let matchedChars = 0;
    let pSum = 0;
    let pCount = 0;
    let firstTimed = -1;
    let lastTimed = -1;
    indices.forEach((index, position) => {
      const match = matches[index];
      if (!match) return;
      const length = Array.from(ref[index].norm).length;
      matchedChars += match.kind === "weak" ? length * 0.4 : length;
      if (match.kind !== "weak") {
        pSum += match.p;
        pCount += 1;
      }
      if (firstTimed < 0) firstTimed = position;
      lastTimed = position;
    });
    if (firstTimed < 0) {
      estimates.push({
        startMs: null,
        endMs: null,
        coverage: 0,
        firstMatched: false,
        lastMatched: false,
        meanP: 0,
        chars,
        firstWordEndMs: null,
        lastWordStartMs: null,
      });
      continue;
    }
    const leadChars = indices.slice(0, firstTimed).reduce((sum, index) => sum + Array.from(ref[index].norm).length, 0);
    const trailChars = indices.slice(lastTimed + 1).reduce((sum, index) => sum + Array.from(ref[index].norm).length, 0);
    const first = matches[indices[firstTimed]] as TokenMatch;
    const last = matches[indices[lastTimed]] as TokenMatch;
    const firstKind = matches[indices[0]]?.kind;
    const lastKind = matches[indices[indices.length - 1]]?.kind;
    estimates.push({
      startMs: Math.max(0, Math.round(first.startMs - leadChars * msPerChar)),
      endMs: Math.round(last.endMs + trailChars * msPerChar),
      coverage: chars > 0 ? Math.min(1, matchedChars / chars) : 0,
      firstMatched: firstKind === "exact" || firstKind === "fuzzy",
      lastMatched: lastKind === "exact" || lastKind === "fuzzy",
      meanP: pCount ? pSum / pCount : 0,
      chars,
      ...wordBounds(indices.map((index) => matches[index])),
    });
  }
  return estimates;
}

/* ------------------------------------------------------------------------ */
/* Waveform                                                                 */
/* ------------------------------------------------------------------------ */

export const ENVELOPE_HOP_MS = 10;

/** RMS level per 10 ms frame (25 ms window), in dBFS (floor −100). */
export function energyEnvelope(pcm: Int16Array | Float32Array, sampleRate: number, hopMs = ENVELOPE_HOP_MS): Float32Array {
  const hop = Math.max(1, Math.round((sampleRate * hopMs) / 1000));
  const window = Math.max(hop, Math.round(sampleRate * 0.025));
  const frames = Math.max(0, Math.ceil(pcm.length / hop));
  const scale = pcm instanceof Int16Array ? 1 / 32768 : 1;
  const out = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    const center = frame * hop + Math.floor(hop / 2);
    const from = Math.max(0, center - Math.floor(window / 2));
    const to = Math.min(pcm.length, from + window);
    let sum = 0;
    for (let index = from; index < to; index += 1) {
      const sample = pcm[index] * scale;
      sum += sample * sample;
    }
    const rms = to > from ? Math.sqrt(sum / (to - from)) : 0;
    out[frame] = Math.max(-100, 20 * Math.log10(rms + 1e-10));
  }
  return out;
}

function percentile(values: Float32Array, q: number): number {
  if (values.length === 0) return -100;
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];
}

/** Level under which a frame counts as a pause. */
export function silenceThreshold(envelope: Float32Array): number {
  const floor = percentile(envelope, 0.1);
  const peak = percentile(envelope, 0.95);
  return Math.max(floor + 10, peak - 35);
}

interface Run {
  from: number; // ms, inclusive
  to: number; // ms, exclusive
}

function silentRuns(envelope: Float32Array, threshold: number, fromMs: number, toMs: number, minMs: number, hopMs: number): Run[] {
  const runs: Run[] = [];
  const first = Math.max(0, Math.floor(fromMs / hopMs));
  const last = Math.min(envelope.length, Math.ceil(toMs / hopMs));
  let start = -1;
  for (let frame = first; frame <= last; frame += 1) {
    const silent = frame < last && envelope[frame] < threshold;
    if (silent && start < 0) start = frame;
    if (!silent && start >= 0) {
      if ((frame - start) * hopMs >= minMs) runs.push({ from: start * hopMs, to: frame * hopMs });
      start = -1;
    }
  }
  return runs;
}

/** Level a frame needs to count as speech (breaths and room noise stay under it). */
export function speechThreshold(envelope: Float32Array): number {
  const peak = percentile(envelope, 0.95);
  return Math.max(silenceThreshold(envelope) + 6, peak - 25);
}

/**
 * Voice onset in [fromMs, toMs): the first frame of 3 consecutive frames at
 * speech level (so a breath in the pause is skipped), walked back at most
 * 120 ms while the level stays over the pause threshold (soft first
 * consonants such as s, f, h).
 */
function onsetIn(envelope: Float32Array, threshold: number, fromMs: number, toMs: number, hopMs: number, speech = threshold): number | null {
  const first = Math.max(0, Math.floor(fromMs / hopMs));
  const last = Math.min(envelope.length - 2, Math.ceil(toMs / hopMs));
  for (let frame = first; frame < last; frame += 1) {
    if (envelope[frame] >= speech && envelope[frame + 1] >= speech && envelope[frame + 2] >= speech) {
      let onset = frame;
      const limit = Math.max(first, frame - Math.round(120 / hopMs));
      while (onset - 1 >= limit && envelope[onset - 1] >= threshold) onset -= 1;
      return onset * hopMs;
    }
  }
  return null;
}

/**
 * Onset of the line's speech. Like `onsetIn`, but a short voiced blip that is
 * well before whisper's guess and followed by silence again (a breath, a lip
 * smack, a page noise) is skipped in favour of the next onset.
 */
function speechOnset(envelope: Float32Array, threshold: number, speech: number, fromMs: number, toMs: number, guessMs: number, hopMs: number): number | null {
  let searchFrom = fromMs;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const onset = onsetIn(envelope, threshold, searchFrom, toMs, hopMs, speech);
    if (onset === null) return null;
    if (guessMs - onset <= 250) return onset;
    const runs = silentRuns(envelope, threshold, onset, Math.min(toMs, onset + 600), 150, hopMs);
    const blipEnd = runs.length ? runs[0].from : null;
    if (blipEnd === null || blipEnd - onset > 450) return onset;
    // Whisper heard the line's first word inside this voiced stretch: it is the
    // line itself (a one-word turn such as "Okay."), not a breath before it.
    if (guessMs < blipEnd) return onset;
    const next = onsetIn(envelope, threshold, blipEnd, toMs, hopMs, speech);
    if (next === null) return onset;
    searchFrom = blipEnd;
  }
  return onsetIn(envelope, threshold, searchFrom, toMs, hopMs, speech);
}

/** Last voiced frame in [fromMs, toMs). */
function offsetIn(envelope: Float32Array, threshold: number, fromMs: number, toMs: number, hopMs: number): number | null {
  const first = Math.max(2, Math.floor(fromMs / hopMs));
  const last = Math.min(envelope.length - 1, Math.ceil(toMs / hopMs));
  for (let frame = last; frame >= first; frame -= 1) {
    if (envelope[frame] >= threshold && envelope[frame - 1] >= threshold && envelope[frame - 2] >= threshold) return (frame + 1) * hopMs;
  }
  return null;
}

/** Start a little before the voice onset so the first consonant is not clipped. */
export const PRE_ROLL_MS = 80;
/** Pauses up to this long keep the previous line highlighted until the next one starts (story mode). */
export const HOLD_GAP_MS = 1500;
/** Kept after the last voiced frame so the decay of the final syllable is not cut. */
export const TAIL_MS = 220;

/** Sung lines: breaths between lines are bridged, an instrumental break is not (1.0.36). */
export const LYRICS_HOLD_GAP_MS = 2500;

/**
 * `story`: narration read by one voice; short pauses are bridged so the
 * reader's highlight does not flicker between sentences.
 * `dialogue`: ReeTalk turns; every turn ends where its speaker stops (plus
 * the tail), so "play this turn" never runs into the other speaker's reply.
 * `lyrics`: the sung lyric lines of a song (1.0.36), recognised on the
 * isolated vocal; singers often go from line to line without a real pause,
 * so a missing pause is not a reason to review the line.
 */
export type AutoSyncMode = "story" | "dialogue" | "lyrics";

export function holdGapFor(mode: AutoSyncMode): number {
  if (mode === "dialogue") return 0;
  return mode === "lyrics" ? LYRICS_HOLD_GAP_MS : HOLD_GAP_MS;
}

export interface RefinedBoundary {
  startMs: number;
  endMs: number;
  pauseFound: boolean;
}

/**
 * Snap line boundaries to the pauses in the narration. `estimates` must be
 * complete (no nulls) and in reading order.
 */
export function refineWithEnvelope(
  estimates: readonly { startMs: number; endMs: number }[],
  envelope: Float32Array,
  durationMs: number,
  hopMs = ENVELOPE_HOP_MS,
  holdGapMs = HOLD_GAP_MS,
): RefinedBoundary[] {
  const count = estimates.length;
  const out: RefinedBoundary[] = estimates.map((estimate) => ({ startMs: estimate.startMs, endMs: estimate.endMs, pauseFound: false }));
  if (count === 0 || envelope.length === 0) return out;
  const threshold = silenceThreshold(envelope);
  const speech = speechThreshold(envelope);

  // First line: voice onset near the estimate.
  {
    const guess = estimates[0].startMs;
    const onset = speechOnset(envelope, threshold, speech, Math.max(0, guess - 1200), Math.min(durationMs, guess + 700), guess, hopMs);
    if (onset !== null) {
      out[0].startMs = Math.max(0, onset - PRE_ROLL_MS);
      out[0].pauseFound = true;
    }
  }

  // Inner boundaries: the pause between line k and k+1.
  for (let k = 0; k < count - 1; k += 1) {
    const endGuess = estimates[k].endMs;
    const startGuess = estimates[k + 1].startMs;
    const center = (endGuess + startGuess) / 2;
    const lowerBound = out[k].startMs + 150;
    const upperBound = Math.min(durationMs, Math.max(estimates[k + 1].endMs, startGuess + 300) - 150);
    const from = Math.max(lowerBound, Math.min(endGuess, startGuess) - 700);
    const to = Math.min(upperBound, Math.max(endGuess, startGuess) + 700);
    let chosen: Run | null = null;
    if (to > from) {
      for (const minMs of [150, 80]) {
        let bestScore = -Infinity;
        for (const run of silentRuns(envelope, threshold, from, to, minMs, hopMs)) {
          const distance = center < run.from ? run.from - center : center > run.to ? center - run.to : 0;
          const value = Math.min(run.to - run.from, 600) - 2 * distance;
          if (value > bestScore) {
            bestScore = value;
            chosen = run;
          }
        }
        if (chosen) break;
      }
    }
    if (chosen) {
      // The run may end at the window edge while the pause goes on: extend it to the real onset.
      const onset = speechOnset(envelope, threshold, speech, chosen.from, Math.min(durationMs, chosen.from + 4000), startGuess, hopMs) ?? chosen.to;
      const pauseStart = chosen.from;
      const pauseEnd = Math.max(chosen.to, onset);
      out[k + 1].startMs = Math.max(pauseStart + 1, pauseEnd - PRE_ROLL_MS);
      out[k].endMs = Math.min(out[k + 1].startMs, pauseStart + TAIL_MS);
      out[k + 1].pauseFound = true;
    } else if (endGuess > startGuess) {
      // No pause: cut at the quietest frame between the two guesses.
      const first = Math.max(0, Math.floor((startGuess - 150) / hopMs));
      const last = Math.min(envelope.length - 1, Math.ceil((endGuess + 150) / hopMs));
      let quietest = Math.round(startGuess / hopMs);
      for (let frame = first; frame <= last; frame += 1) if (envelope[frame] < envelope[quietest]) quietest = frame;
      out[k + 1].startMs = quietest * hopMs;
      out[k].endMs = quietest * hopMs;
    }
  }

  // Last line: voice offset after the estimate.
  {
    const lastIndex = count - 1;
    const offset = offsetIn(envelope, threshold, out[lastIndex].startMs + 100, Math.min(durationMs, estimates[lastIndex].endMs + 1500), hopMs);
    if (offset !== null) out[lastIndex].endMs = Math.min(durationMs, offset + TAIL_MS);
  }

  // Keep the highlight through short pauses (no flicker between sentences).
  for (let k = 0; k < count - 1; k += 1) {
    if (holdGapMs > 0 && out[k + 1].startMs - out[k].endMs <= holdGapMs) out[k].endMs = out[k + 1].startMs;
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Gate-safe ordering                                                       */
/* ------------------------------------------------------------------------ */

const MIN_LINE_MS = 200;
/** Tolerance of the "cut contains the recognised words" check (whisper word edges wobble). */
const OFF_VOICE_SLACK_MS = 350;

/**
 * Make the times valid for the `story-timed` gate: integer ms, starts strictly
 * rising (≥ MIN_LINE_MS apart when the audio allows), start < duration,
 * end > start, end ≤ next start, end ≤ duration.
 */
export function enforceOrder(times: readonly { startMs: number; endMs: number }[], durationMs: number): { startMs: number; endMs: number }[] {
  const count = times.length;
  if (count === 0) return [];
  const duration = Math.max(count * 2, Math.round(durationMs));
  const gap = Math.max(1, Math.min(MIN_LINE_MS, Math.floor(duration / (count + 1))));
  const starts = times.map((time) => Math.round(time.startMs));
  // Forward: rising starts. Backward: leave room for the following lines.
  for (let index = 0; index < count; index += 1) {
    const lower = index === 0 ? 0 : starts[index - 1] + gap;
    starts[index] = Math.max(lower, starts[index]);
  }
  for (let index = count - 1; index >= 0; index -= 1) {
    const upper = index === count - 1 ? duration - gap : starts[index + 1] - gap;
    starts[index] = Math.min(upper, starts[index]);
  }
  for (let index = 0; index < count; index += 1) {
    const lower = index === 0 ? 0 : starts[index - 1] + 1;
    starts[index] = Math.max(lower, starts[index], 0);
  }
  return times.map((time, index) => {
    const startMs = starts[index];
    const limit = index === count - 1 ? duration : starts[index + 1];
    let endMs = Math.round(time.endMs);
    if (!(endMs > startMs)) endMs = limit;
    endMs = Math.min(limit, endMs);
    if (endMs <= startMs) endMs = Math.min(duration, startMs + 1);
    return { startMs, endMs };
  });
}

/* ------------------------------------------------------------------------ */
/* Whole pipeline                                                           */
/* ------------------------------------------------------------------------ */

function fillUnresolved(estimates: LineEstimate[], durationMs: number): { startMs: number; endMs: number; guessed: boolean }[] {
  const out = estimates.map((estimate) => ({
    startMs: estimate.startMs ?? -1,
    endMs: estimate.endMs ?? -1,
    guessed: estimate.startMs === null,
  }));
  let index = 0;
  while (index < out.length) {
    if (!out[index].guessed) {
      index += 1;
      continue;
    }
    let stop = index;
    while (stop < out.length && out[stop].guessed) stop += 1;
    const from = index === 0 ? 0 : out[index - 1].endMs;
    const to = stop >= out.length ? durationMs : out[stop].startMs;
    const chars = estimates.slice(index, stop).map((estimate) => Math.max(1, estimate.chars));
    const total = chars.reduce((sum, value) => sum + value, 0);
    const span = Math.max(0, to - from);
    let cursor = from;
    for (let k = index; k < stop; k += 1) {
      const length = (span * chars[k - index]) / total;
      out[k].startMs = Math.round(cursor);
      cursor += length;
      out[k].endMs = Math.round(cursor);
    }
    index = stop;
  }
  return out;
}

export interface ProposeTimingsInput {
  lines: readonly AutoSyncInputLine[];
  words: readonly WhisperWord[];
  language: string;
  durationMs: number;
  envelope?: Float32Array | null;
  hopMs?: number;
  /** Default `story`. */
  mode?: AutoSyncMode;
}

/** Story narration (one voice): short pauses are held by the previous line. */
export function proposeStoryTimings(input: Omit<ProposeTimingsInput, "mode">): AutoSyncProposal {
  return proposeTimings({ ...input, mode: "story" });
}

/** Song lyrics (sung, ideally on the isolated vocal). */
export function proposeLyricsTimings(input: Omit<ProposeTimingsInput, "mode">): AutoSyncProposal {
  return proposeTimings({ ...input, mode: "lyrics" });
}

/** ReeTalk turns: each turn ends with its speaker's voice. */
export function proposeDialogueTimings(input: Omit<ProposeTimingsInput, "mode">): AutoSyncProposal {
  return proposeTimings({ ...input, mode: "dialogue" });
}

export function proposeTimings(input: ProposeTimingsInput): AutoSyncProposal {
  const { lines, words, language, durationMs } = input;
  const mode = input.mode ?? "story";
  const byChar = alignsByCharacter(language);
  const ref = referenceTokens(lines, language);
  const hyp = hypothesisTokens(words, language);
  const matches = alignTokens(ref, hyp, byChar);
  const matchedTokens = matches.filter((match) => match && match.kind !== "weak").length;
  const estimates = lineEstimates(lines.length, ref, matches);
  const filled = fillUnresolved(estimates, durationMs);
  const refined =
    input.envelope && input.envelope.length
      ? refineWithEnvelope(filled, input.envelope, durationMs, input.hopMs ?? ENVELOPE_HOP_MS, holdGapFor(mode))
      : filled.map((value) => ({ startMs: value.startMs, endMs: value.endMs, pauseFound: false }));
  const ordered = enforceOrder(refined, durationMs);
  const hasEnvelope = !!(input.envelope && input.envelope.length);

  const result: AutoSyncLine[] = lines.map((line, index) => {
    const estimate = estimates[index];
    const reasons: AutoSyncReason[] = [];
    if (filled[index].guessed) reasons.push("unmatched");
    else {
      if (estimate.coverage < 0.6) reasons.push("low-match");
      if (!estimate.firstMatched || !estimate.lastMatched) reasons.push("edge-guessed");
      if (estimate.meanP > 0 && estimate.meanP < 0.45) reasons.push("low-probability");
    }
    if (hasEnvelope && index > 0 && !refined[index].pauseFound && mode !== "lyrics") reasons.push("no-pause");
    const { startMs, endMs } = ordered[index];
    const spoken = (index < lines.length - 1 ? Math.min(endMs, ordered[index + 1].startMs) : endMs) - startMs;
    const perChar = estimate.chars > 0 ? spoken / estimate.chars : 0;
    // Only "too short" is suspicious: a long pause after the line is normal.
    if (estimate.chars > 0 && perChar < 25) reasons.push("odd-duration");
    // The cut must contain the words Whisper heard: a voice onset after the
    // first word had already ended (or, for a turn, an end before its last
    // word began) means the waveform snapped to the wrong pause.
    if (hasEnvelope && !filled[index].guessed) {
      const lateStart = estimate.firstWordEndMs !== null && startMs + PRE_ROLL_MS > estimate.firstWordEndMs + OFF_VOICE_SLACK_MS;
      const earlyEnd = mode === "dialogue" && estimate.lastWordStartMs !== null && endMs - TAIL_MS < estimate.lastWordStartMs - OFF_VOICE_SLACK_MS;
      if (lateStart || earlyEnd) reasons.push("off-voice");
    }
    let confidence = filled[index].guessed ? 0 : estimate.coverage;
    if (reasons.includes("edge-guessed")) confidence *= 0.8;
    if (reasons.includes("no-pause")) confidence *= 0.85;
    if (reasons.includes("odd-duration")) confidence *= 0.6;
    if (reasons.includes("low-probability")) confidence *= 0.85;
    if (reasons.includes("off-voice")) confidence *= 0.5;
    confidence = Math.round(Math.max(0, Math.min(1, confidence)) * 100) / 100;
    const flagged =
      reasons.includes("unmatched") || reasons.includes("low-match") || reasons.includes("odd-duration") || reasons.includes("off-voice") || confidence < 0.7;
    return { lineId: line.id, startMs, endMs, confidence, flagged, reasons };
  });

  return {
    lines: result,
    words: words.length,
    matchedRatio: ref.length ? Math.round((matchedTokens / ref.length) * 1000) / 1000 : 0,
    flaggedCount: result.filter((line) => line.flagged).length,
  };
}

/* ------------------------------------------------------------------------ */
/* Models and languages                                                     */
/* ------------------------------------------------------------------------ */

export interface AutoSyncModelSpec {
  id: AutoSyncModelId;
  fileName: string;
  url: string;
  sha256: string;
  bytes: number;
  /** whisper.cpp `-dtw` alignment-head preset. */
  dtw: string;
  labelFa: string;
  labelEn: string;
  recommended: boolean;
}

export const AUTO_SYNC_MODELS: readonly AutoSyncModelSpec[] = [
  {
    id: "large-v3",
    fileName: "ggml-large-v3.bin",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin",
    sha256: "64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2",
    bytes: 3095033483,
    dtw: "large.v3",
    labelFa: "Whisper large-v3 — بهترین کیفیت",
    labelEn: "Whisper large-v3 — best quality",
    recommended: true,
  },
  {
    id: "large-v3-turbo",
    fileName: "ggml-large-v3-turbo.bin",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin",
    sha256: "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69",
    bytes: 1624555275,
    dtw: "large.v3.turbo",
    labelFa: "Whisper large-v3-turbo — حدود ۴ برابر سریع‌تر",
    labelEn: "Whisper large-v3-turbo — about 4× faster",
    recommended: false,
  },
];

export function autoSyncModel(id: string): AutoSyncModelSpec | undefined {
  return AUTO_SYNC_MODELS.find((model) => model.id === id);
}

/** whisper language codes for the lesson languages (en, tr, es, de, ru, fr, ko, …). */
export function whisperLanguage(language: string): string {
  const code = language.toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2,3}$/.test(code) ? code : "auto";
}
