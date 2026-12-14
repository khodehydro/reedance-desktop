/**
 * ReeView automatic sync (Studio 1.0.58).
 *
 * A subtitle found online often fits the film at the start and then slips a
 * little more after every scene (another frame rate, another release, a few
 * cut seconds): after half an hour it can be minutes off, and every card made
 * from it is off too. Here the film's own audio puts it right:
 *
 *   1. ffmpeg reads the original audio track (the centre channel of a 5.1
 *      mix, where the dialogue lives) as loudness per 10 ms frame;
 *   2. `speechActivity` turns loudness into "someone is probably talking"
 *      (0..1) against the local noise floor, so music and loud scenes do not
 *      swamp quiet dialogue;
 *   3. `alignSubtitles` slides the subtitle cues over that activity: two
 *      minutes of cues at a time over a wide window, then a robust straight
 *      line through the chunk offsets (speed + offset), then a fine search
 *      around the line, then each card on its own. A drift that is not one
 *      straight line (a cut, a different edit) becomes a piecewise map.
 *
 * Everything here is pure and synchronous (tests run it on synthetic audio);
 * the main process only decodes the audio and caches the loudness.
 */
import { applyTimeMap, cleanTimeMap, KNOWN_RATES, TIME_MAP_MAX_POINTS, TIME_MAP_MIN_GAP_MS, TIME_MAP_SLOPE, type TimeMap } from "./reeview";

/** Loudness / activity frame length. */
export const SPEECH_FRAME_MS = 10;
/** Quantised loudness: byte = round(−dB × 2), 0 = full scale, 255 = −127.5 dB and below. */
export const SPEECH_DB_STEP = 0.5;

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

/** Most cues one subtitle file may give (a three-hour film has about 2,500). */
export const SUBTITLE_MAX_CUES = 20_000;
/** A subtitle file larger than this is not a subtitle. */
export const SUBTITLE_MAX_BYTES = 8 * 1024 * 1024;
export { SUBTITLE_EXTENSIONS } from "./reeviewMedia";

/* ------------------------------------------------------------------------ */
/* Subtitle files                                                            */
/* ------------------------------------------------------------------------ */

/** "01:02:03,456" / "1:02:03.45" / "02:03.456" → ms; null when it is not a time. */
export function parseCueTime(value: string): number | null {
  const match = /^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?\s*$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) return null;
  const fraction = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction;
}

function cleanCueText(text: string): string {
  return text
    .replace(/\{[^}]*\}/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\\[Nn]/g, " ")
    .replace(/\\h/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseAss(lines: string[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let inEvents = false;
  let fields = ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
  for (const raw of lines) {
    const line = raw.trim();
    if (/^\[.*\]$/.test(line)) {
      inEvents = /^\[events\]$/i.test(line);
      continue;
    }
    if (!inEvents) continue;
    const format = /^format\s*:(.*)$/i.exec(line);
    if (format) {
      fields = format[1].split(",").map((item) => item.trim().toLowerCase());
      continue;
    }
    const dialogue = /^dialogue\s*:(.*)$/i.exec(line);
    if (!dialogue) continue;
    const parts = dialogue[1].split(",");
    if (parts.length < fields.length) continue;
    const textIndex = fields.indexOf("text");
    const head = parts.slice(0, fields.length - 1);
    const text = parts.slice(fields.length - 1).join(",");
    const value = (name: string): string => (name === "text" ? text : (head[fields.indexOf(name)] ?? ""));
    if (textIndex < 0) continue;
    // Signs and karaoke effects are not speech.
    if (/^(sign|signs|song|karaoke|op|ed)/i.test(value("style").trim()) || value("effect").trim()) continue;
    const startMs = parseCueTime(value("start"));
    const endMs = parseCueTime(value("end"));
    if (startMs === null || endMs === null) continue;
    cues.push({ startMs, endMs, text: cleanCueText(value("text")) });
  }
  return cues;
}

function parseSrtLike(lines: string[]): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const arrow = /^\s*((?:\d{1,3}:)?\d{1,2}:\d{1,2}(?:[,.]\d{1,3})?)\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{1,2}(?:[,.]\d{1,3})?)/;
  for (let index = 0; index < lines.length; index += 1) {
    const match = arrow.exec(lines[index]);
    if (!match) continue;
    const startMs = parseCueTime(match[1]);
    const endMs = parseCueTime(match[2]);
    const text: string[] = [];
    while (index + 1 < lines.length && lines[index + 1].trim() !== "" && !arrow.test(lines[index + 1])) {
      index += 1;
      text.push(lines[index]);
    }
    if (startMs === null || endMs === null) continue;
    cues.push({ startMs, endMs, text: cleanCueText(text.join(" ")) });
  }
  return cues;
}

/**
 * Reads an SRT, WebVTT or ASS/SSA subtitle into cues sorted by time. Empty,
 * reversed and implausibly long (> 30 s) cues and exact duplicates are left
 * out; ASS signs / karaoke lines too (they are not speech).
 */
export function parseSubtitleText(text: string): SubtitleCue[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const isAss = lines.some((line) => /^\s*\[(script info|events|v4\+? styles)\]\s*$/i.test(line)) || lines.some((line) => /^dialogue\s*:/i.test(line.trim()));
  const parsed = isAss ? parseAss(lines) : parseSrtLike(lines);
  const seen = new Set<string>();
  const cues = parsed
    .filter((cue) => cue.endMs > cue.startMs && cue.endMs - cue.startMs <= 30_000 && cue.text !== "")
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)
    .filter((cue) => {
      const key = `${cue.startMs}:${cue.endMs}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return cues.slice(0, SUBTITLE_MAX_CUES);
}

/* ------------------------------------------------------------------------ */
/* Speech activity                                                           */
/* ------------------------------------------------------------------------ */

/** Loudness in dB (≤ 0) of one frame of 16-bit samples. */
export function frameDb(sumOfSquares: number, count: number): number {
  if (count <= 0 || sumOfSquares <= 0) return -127.5;
  const rms = Math.sqrt(sumOfSquares / count) / 32768;
  return Math.max(-127.5, Math.min(0, 20 * Math.log10(rms)));
}

export function quantizeDb(db: number): number {
  return Math.max(0, Math.min(255, Math.round(-db / SPEECH_DB_STEP)));
}

export function dequantizeDb(byte: number): number {
  return -byte * SPEECH_DB_STEP;
}

/**
 * Loudness bytes (`quantizeDb`) → speech likelihood 0..1 per frame. Each
 * second is judged against the 30 s around it: below the local 20th
 * percentile is the room, above a third of the way to the 95th it starts to
 * count, two thirds of the way it is surely somebody (or something) loud.
 * Then ±75 ms of hold joins the syllables of one sentence.
 */
export function speechActivity(loudness: Uint8Array, frameMs = SPEECH_FRAME_MS): Float32Array {
  const frames = loudness.length;
  const out = new Float32Array(frames);
  if (frames === 0) return out;
  const block = Math.max(1, Math.round(1000 / frameMs));
  const blocks = Math.ceil(frames / block);
  const histograms: Uint16Array[] = [];
  for (let b = 0; b < blocks; b += 1) {
    const histogram = new Uint16Array(256);
    const end = Math.min(frames, (b + 1) * block);
    for (let index = b * block; index < end; index += 1) histogram[loudness[index]] += 1;
    histograms.push(histogram);
  }
  const radius = 15;
  const window = new Float64Array(256);
  let windowCount = 0;
  const add = (b: number, sign: number): void => {
    const histogram = histograms[b];
    for (let bin = 0; bin < 256; bin += 1) window[bin] += sign * histogram[bin];
    windowCount += sign * Math.min(block, frames - b * block);
  };
  for (let b = 0; b <= Math.min(blocks - 1, radius); b += 1) add(b, 1);
  // A byte is −dB×2: loud = small byte. "Percentile p of loudness" = the byte where (1 − p) of the frames are quieter.
  const byteAt = (fraction: number): number => {
    const target = windowCount * fraction;
    let seen = 0;
    for (let bin = 0; bin < 256; bin += 1) {
      seen += window[bin];
      if (seen >= target) return bin;
    }
    return 255;
  };
  for (let b = 0; b < blocks; b += 1) {
    if (b > 0) {
      if (b + radius < blocks) add(b + radius, 1);
      if (b - radius - 1 >= 0) add(b - radius - 1, -1);
    }
    const floorDb = dequantizeDb(byteAt(0.8));
    const topDb = dequantizeDb(byteAt(0.05));
    const range = Math.max(12, topDb - floorDb);
    const low = floorDb + range / 3;
    const high = floorDb + (2 * range) / 3;
    const end = Math.min(frames, (b + 1) * block);
    for (let index = b * block; index < end; index += 1) {
      const db = dequantizeDb(loudness[index]);
      out[index] = db <= low ? 0 : db >= high ? 1 : (db - low) / (high - low);
    }
  }
  // Hangover: a frame takes the highest activity within 75 ms on either side (joins syllables, no bias in time).
  const half = Math.max(1, Math.round(75 / frameMs));
  const held = new Float32Array(frames);
  const queue: number[] = [];
  let next = 0;
  for (let index = 0; index < frames; index += 1) {
    const reach = Math.min(frames - 1, index + half);
    for (; next <= reach; next += 1) {
      while (queue.length && out[queue[queue.length - 1]] <= out[next]) queue.pop();
      queue.push(next);
    }
    while (queue[0] < index - half) queue.shift();
    held[index] = out[queue[0]];
  }
  return held;
}

/* ------------------------------------------------------------------------ */
/* Alignment                                                                 */
/* ------------------------------------------------------------------------ */

export interface SyncCardInput {
  id: string;
  /** The card's sentences on the subtitle clock. */
  lines: [number, number][];
}

export interface SyncInput {
  /** `speechActivity` of the film (0..1 per frame). */
  activity: Float32Array;
  frameMs?: number;
  /** Subtitle cues (subtitle clock): the whole subtitle file, or the card sentences. */
  cues: readonly { startMs: number; endMs: number }[];
  /** Cards to place one by one after the film-wide map (subtitle clock). */
  cards?: readonly SyncCardInput[];
  /** Hand-placed anchors (subtitle → video): the map goes through them. */
  fixed?: readonly { sourceMs: number; targetMs: number }[];
  /** Widest offset searched (default: 10 % of the film + 1 min, 2–20 min). */
  maxShiftMs?: number;
}

export interface SyncChunk {
  /** Centre of the chunk on the subtitle clock. */
  sourceMs: number;
  /** Where that centre is in the film. */
  targetMs: number;
  cues: number;
  /** 0..1: how clearly this chunk's position stood out. */
  confidence: number;
  /** Part of the map (an outlier or a weak chunk is not). */
  used: boolean;
}

export interface SyncCardFit {
  id: string;
  /** Fine correction of this card on top of the film-wide map. */
  deltaMs: number;
  confidence: number;
  /** The card's own position was clear and taken into the map. */
  placed: boolean;
  /** The card sits where the audio did not decide (no good chunk near, or by a cut): check it by hand. */
  check: boolean;
}

export type SyncQuality = "high" | "medium" | "low";

export interface SyncResult {
  map: TimeMap;
  model: "linear" | "piecewise";
  /** Straight-line part: video = rate × subtitle + offset. */
  rate: number;
  offsetMs: number;
  chunks: SyncChunk[];
  cards: SyncCardFit[];
  /** Median distance of the used chunks from the map. */
  residualMs: number;
  quality: SyncQuality;
  /** Stretches that follow their own offset (a cut or another edit). */
  segments: number;
}

const CHUNK_SPAN_MS = 120_000;
const CHUNK_MIN_CUES = 5;
const CHUNK_MIN_SPEECH_MS = 12_000;
const COARSE_STEP_MS = 200;
const FINE_STEP_MS = 20;
const COARSE_RATES = [0.92, 0.96, 1, 1.04, 1.08];

interface Cue {
  startMs: number;
  endMs: number;
}

/** Prefix sums of the centred activity, so a cue's score costs two lookups. */
export class Track {
  readonly prefix: Float64Array;
  readonly frames: number;
  constructor(
    activity: Float32Array,
    readonly frameMs: number,
  ) {
    this.frames = activity.length;
    let mean = 0;
    for (let index = 0; index < activity.length; index += 1) mean += activity[index];
    mean = activity.length ? mean / activity.length : 0;
    this.prefix = new Float64Array(activity.length + 1);
    for (let index = 0; index < activity.length; index += 1) this.prefix[index + 1] = this.prefix[index] + activity[index] - mean;
  }
  /** Sum of the centred activity between two film times (outside the film counts as average). */
  range(fromMs: number, toMs: number): number {
    const a = Math.min(this.frames, Math.max(0, Math.round(fromMs / this.frameMs)));
    const b = Math.min(this.frames, Math.max(0, Math.round(toMs / this.frameMs)));
    return b > a ? this.prefix[b] - this.prefix[a] : 0;
  }
}

/**
 * How well the cues fit the film when the subtitle point `pivot` sits at film
 * time `target` and the rest scales by `rate`: mean activity inside the cues
 * minus mean activity in the pauses between them. Loud music or a noisy scene
 * raises both and scores nothing; only speech that starts and stops with the
 * cues scores high.
 */
function scoreAt(track: Track, cues: readonly Cue[], pivot: number, target: number, rate: number, inMs: number, spanMs: number): number {
  let inside = 0;
  for (const cue of cues) inside += track.range(target + (cue.startMs - pivot) * rate, target + (cue.endMs - pivot) * rate);
  const span = track.range(target + (cues[0].startMs - pivot) * rate, target + (cues[cues.length - 1].endMs - pivot) * rate);
  const inFrames = (inMs * rate) / track.frameMs;
  const gapFrames = ((spanMs - inMs) * rate) / track.frameMs;
  if (inFrames <= 0) return 0;
  return gapFrames >= 1 ? inside / inFrames - (span - inside) / gapFrames : inside / inFrames;
}

interface Peak {
  targetMs: number;
  rate: number;
  score: number;
  confidence: number;
  /** Typical score of the searched window (a wrong place). */
  median: number;
  /** The next best places (at least 3 s from the best and from each other). */
  others: { targetMs: number; score: number }[];
}

/**
 * Best film position of a group of cues within `[from, to]`: the score
 * profile over every step, the best peak, and how far it stands out from the
 * best other place at least 2 s away (relative to the typical score).
 */
export function searchPeak(
  track: Track,
  cues: readonly Cue[],
  pivot: number,
  rates: readonly number[],
  from: number,
  to: number,
  step: number,
  alternatives = 0,
): Peak | null {
  const inMs = cues.reduce((sum, cue) => sum + (cue.endMs - cue.startMs), 0);
  const spanMs = Math.max(inMs, cues[cues.length - 1].endMs - cues[0].startMs);
  if (inMs <= 0 || to < from) return null;
  let best: Peak | null = null;
  let bestProfile: Float64Array | null = null;
  const count = Math.floor((to - from) / step) + 1;
  for (const rate of rates) {
    const profile = new Float64Array(count);
    let top = -Infinity;
    let topAt = 0;
    for (let index = 0; index < count; index += 1) {
      const value = scoreAt(track, cues, pivot, from + index * step, rate, inMs, spanMs);
      profile[index] = value;
      if (value > top) {
        top = value;
        topAt = index;
      }
    }
    if (!best || top > best.score) {
      best = { targetMs: from + topAt * step, rate, score: top, confidence: 0, median: 0, others: [] };
      bestProfile = profile;
    }
  }
  if (!best || !bestProfile) return null;
  const guard = Math.max(1, Math.round(2000 / step));
  const bestIndex = Math.round((best.targetMs - from) / step);
  let second = -Infinity;
  const sorted = Array.from(bestProfile).sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1] ?? 0;
  for (let index = 0; index < bestProfile.length; index += 1)
    if (Math.abs(index - bestIndex) > guard && bestProfile[index] > second) second = bestProfile[index];
  if (!Number.isFinite(second)) second = median;
  best.median = median;
  const lift = best.score - median;
  best.confidence = lift > 0.02 ? Math.max(0, Math.min(1, (best.score - second) / lift)) : 0;
  if (alternatives > 0) {
    const profile = bestProfile;
    const apart = Math.max(1, Math.round(3000 / step));
    const maxima: number[] = [];
    for (let index = 0; index < profile.length; index += 1) {
      if ((index > 0 && profile[index - 1] > profile[index]) || (index + 1 < profile.length && profile[index + 1] >= profile[index])) continue;
      maxima.push(index);
    }
    maxima.sort((a, b) => profile[b] - profile[a]);
    const taken = [bestIndex];
    for (const index of maxima) {
      if (best.others.length >= alternatives) break;
      if (profile[index] <= median || taken.some((other) => Math.abs(other - index) < apart)) continue;
      taken.push(index);
      best.others.push({ targetMs: from + index * step, score: profile[index] });
    }
  }
  return best;
}

export function groupChunks(cues: readonly Cue[]): Cue[][] {
  const chunks: Cue[][] = [];
  let current: Cue[] = [];
  let speech = 0;
  for (const cue of cues) {
    if (current.length && cue.startMs - current[0].startMs > CHUNK_SPAN_MS && current.length >= CHUNK_MIN_CUES && speech >= CHUNK_MIN_SPEECH_MS) {
      chunks.push(current);
      current = [];
      speech = 0;
    }
    current.push(cue);
    speech += cue.endMs - cue.startMs;
  }
  if (current.length) {
    if (chunks.length && (current.length < CHUNK_MIN_CUES || speech < CHUNK_MIN_SPEECH_MS)) chunks[chunks.length - 1].push(...current);
    else chunks.push(current);
  }
  return chunks;
}

function middleOf(cues: readonly Cue[]): number {
  return (cues[0].startMs + cues[cues.length - 1].endMs) / 2;
}

interface Line {
  rate: number;
  offsetMs: number;
}

function leastSquares(points: readonly { x: number; y: number; w: number }[]): Line | null {
  const weight = points.reduce((sum, point) => sum + point.w, 0);
  if (weight <= 0) return null;
  const mx = points.reduce((sum, point) => sum + point.w * point.x, 0) / weight;
  const my = points.reduce((sum, point) => sum + point.w * point.y, 0) / weight;
  const spread = points.reduce((sum, point) => sum + point.w * (point.x - mx) ** 2, 0);
  const span = Math.max(...points.map((point) => point.x)) - Math.min(...points.map((point) => point.x));
  let rate = 1;
  if (points.length >= 2 && spread > 0 && span >= 60_000) rate = points.reduce((sum, point) => sum + point.w * (point.x - mx) * (point.y - my), 0) / spread;
  if (!Number.isFinite(rate) || rate < 0.9 || rate > 1.1) rate = 1;
  return { rate, offsetMs: my - rate * mx };
}

/**
 * The straight line most units agree with: every pair of candidate places
 * from different units is tried; a unit counts once (its best candidate near
 * the line) within `tolerance`. Refined by least squares on those.
 */
function robustLine(points: readonly { x: number; y: number; w: number; unit: number }[], tolerance: number): { line: Line } | null {
  if (points.length === 0) return null;
  const chosen = (line: Line): { total: number; picked: { x: number; y: number; w: number }[] } => {
    const best = new Map<number, { x: number; y: number; w: number }>();
    for (const point of points) {
      if (Math.abs(point.y - (line.rate * point.x + line.offsetMs)) > tolerance) continue;
      const current = best.get(point.unit);
      if (!current || point.w > current.w) best.set(point.unit, point);
    }
    const picked = [...best.values()];
    return { total: picked.reduce((sum, point) => sum + point.w, 0), picked };
  };
  let best: { line: Line; total: number; picked: { x: number; y: number; w: number }[] } | null = null;
  const consider = (line: Line): void => {
    if (!Number.isFinite(line.rate) || line.rate < 0.9 || line.rate > 1.1) return;
    const result = chosen(line);
    if (!best || result.total > best.total + 1e-9) best = { line, ...result };
  };
  for (const point of points) consider({ rate: 1, offsetMs: point.y - point.x });
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (points[i].unit === points[j].unit) continue;
      const dx = points[j].x - points[i].x;
      if (Math.abs(dx) < 120_000) continue;
      const rate = (points[j].y - points[i].y) / dx;
      consider({ rate, offsetMs: points[i].y - rate * points[i].x });
    }
  }
  if (!best) return null;
  const found = best as { line: Line; total: number; picked: { x: number; y: number; w: number }[] };
  const refined = leastSquares(found.picked);
  if (!refined) return { line: found.line };
  return chosen(refined).total + 1e-9 >= found.total ? { line: refined } : { line: found.line };
}

/** Snaps the rate to a known frame-rate conversion when that keeps the same fit. */
function snapLine(line: Line, points: readonly { x: number; y: number }[], tolerance: number): Line {
  const known = KNOWN_RATES.find((candidate) => Math.abs(candidate.rate - line.rate) / candidate.rate < 0.001);
  if (!known || known.rate === line.rate || points.length === 0) return line;
  const offsetMs = points.reduce((sum, point) => sum + (point.y - known.rate * point.x), 0) / points.length;
  const worst = Math.max(...points.map((point) => Math.abs(point.y - (known.rate * point.x + offsetMs))));
  return worst <= tolerance ? { rate: known.rate, offsetMs } : line;
}

interface Anchor {
  source: number;
  target: number;
  weight: number;
}

/** Sorted, spaced, never-backwards points; a lower-weight point that breaks the order goes first. */
function monotonicPoints(anchors: Anchor[]): [number, number][] {
  const list = [...anchors].sort((a, b) => a.source - b.source);
  let changed = true;
  while (changed && list.length > 1) {
    changed = false;
    for (let index = 1; index < list.length; index += 1) {
      const a = list[index - 1];
      const b = list[index];
      const gap = b.source - a.source;
      const slope = gap > 0 ? (b.target - a.target) / gap : NaN;
      if (gap < TIME_MAP_MIN_GAP_MS || !(slope >= TIME_MAP_SLOPE[0] && slope <= TIME_MAP_SLOPE[1])) {
        list.splice(a.weight < b.weight ? index - 1 : index, 1);
        changed = true;
        break;
      }
    }
  }
  if (list.length > TIME_MAP_MAX_POINTS) {
    // Keep the heaviest points (cards and anchors), then the order.
    const keep = new Set([...list].sort((a, b) => b.weight - a.weight).slice(0, TIME_MAP_MAX_POINTS));
    return list.filter((item) => keep.has(item)).map((item) => [Math.round(item.source), Math.round(item.target)]);
  }
  return list.map((item) => [Math.round(item.source), Math.round(item.target)]);
}

/** Straight trend of residuals over film time (slope limited to ±2 %, so two close units cannot fling it). */
function residualTrend(points: readonly [number, number][]): ((x: number) => number) | null {
  if (points.length < 2) return null;
  const mx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const my = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const spread = points.reduce((sum, [x]) => sum + (x - mx) ** 2, 0);
  if (spread <= 0) return () => my;
  const slope = Math.max(-0.02, Math.min(0.02, points.reduce((sum, [x, y]) => sum + (x - mx) * (y - my), 0) / spread));
  return (x) => my + slope * (x - mx);
}

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Finds where the subtitle really is in the film. Returns the map (straight
 * when the whole film follows one speed and offset, piecewise otherwise), what
 * each chunk and card said, and how sure the result is.
 */
/** A unit on one side of a cut: its cues and where it sits in the film. */
interface CutSide {
  fromMs: number;
  toMs: number;
  pivot: number;
  target: number;
}

/**
 * The cut between two units whose offsets differ: the cues between them go
 * to the left unit's offset, the right unit's offset or (a scene the film
 * does not have) into the step itself. Picks the split where the cues land on
 * the most speech, among those wide enough for a map that never runs
 * backwards (a 25 s cut needs about 26 s of subtitle to step over).
 */
export function findCut(track: Track, cues: readonly Cue[], left: CutSide, right: CutSide, rate: number): { before: Anchor; after: Anchor } | null {
  const fa = (source: number): number => left.target + (source - left.pivot) * rate;
  const fb = (source: number): number => right.target + (source - right.pivot) * rate;
  const inside = cues.filter((cue) => cue.startMs >= left.toMs && cue.endMs <= right.fromMs);
  if (inside.length > 600) return null;
  const n = inside.length;
  const prefixA = new Float64Array(n + 1);
  const suffixB = new Float64Array(n + 1);
  for (let index = 0; index < n; index += 1) prefixA[index + 1] = prefixA[index] + track.range(fa(inside[index].startMs), fa(inside[index].endMs));
  for (let index = n - 1; index >= 0; index -= 1) suffixB[index] = suffixB[index + 1] + track.range(fb(inside[index].startMs), fb(inside[index].endMs));
  let best: { score: number; before: number; after: number } | null = null;
  for (let i = 0; i <= n; i += 1) {
    const before = i > 0 ? inside[i - 1].endMs : left.toMs;
    for (let j = i; j <= n; j += 1) {
      const after = j < n ? inside[j].startMs : right.fromMs;
      const span = after - before;
      const step = fb(after) - fa(before);
      if (span < TIME_MAP_MIN_GAP_MS || step < TIME_MAP_SLOPE[0] * span || step > TIME_MAP_SLOPE[1] * span) continue;
      // Fewer dropped cues win a tie: the step is kept as narrow as the film allows.
      const score = prefixA[i] + suffixB[j] - (j - i) * 1e-6;
      if (!best || score > best.score) best = { score, before, after };
    }
  }
  if (!best) return null;
  return { before: { source: best.before, target: fa(best.before), weight: 2 }, after: { source: best.after, target: fb(best.after), weight: 2 } };
}

export function alignSubtitles(input: SyncInput): SyncResult {
  const frameMs = input.frameMs ?? SPEECH_FRAME_MS;
  const track = new Track(input.activity, frameMs);
  const filmMs = input.activity.length * frameMs;
  const cues = [...input.cues].filter((cue) => cue.endMs > cue.startMs).sort((a, b) => a.startMs - b.startMs);
  const maxShift = input.maxShiftMs ?? Math.min(20 * 60_000, Math.max(2 * 60_000, filmMs * 0.1 + 60_000));
  const fixed = [...(input.fixed ?? [])].sort((a, b) => a.sourceMs - b.sourceMs);

  // 1. Units: two minutes of cues at a time from a whole subtitle; each card on its own when only the
  //    card sentences are known (too sparse for minutes-long chunks). Every unit over the whole window.
  const filmMinutes = Math.max(1, (cues.length ? cues[cues.length - 1].endMs : filmMs) / 60_000);
  const cardUnits = (input.cards ?? [])
    .map((card) =>
      card.lines
        .filter(([start, end]) => end > start)
        .map(([startMs, endMs]) => ({ startMs, endMs }))
        .sort((x, y) => x.startMs - y.startMs),
    )
    .filter((lines) => lines.length > 0);
  const sparse = cues.length < filmMinutes * 4 && cardUnits.length >= 2;
  const groups = sparse ? cardUnits : groupChunks(cues);
  const coarse = groups.map((group) => {
    const pivot = middleOf(group);
    const peak = searchPeak(track, group, pivot, COARSE_RATES, pivot - maxShift, pivot + maxShift, COARSE_STEP_MS, 3);
    return { group, pivot, peak };
  });

  // 2. The line most units agree with (each unit offers its best three places); hand-placed anchors weigh most.
  const candidates: { x: number; y: number; w: number; unit: number }[] = [];
  coarse.forEach((item, unit) => {
    const peak = item.peak;
    if (!peak || peak.score <= 0) return;
    const lift = peak.score - peak.median;
    if (lift <= 0.02) return;
    candidates.push({ x: item.pivot, y: peak.targetMs, w: 0.5 + peak.confidence, unit });
    for (const other of peak.others) candidates.push({ x: item.pivot, y: other.targetMs, w: Math.max(0.05, (0.5 * (other.score - peak.median)) / lift), unit });
  });
  const anchorPoints = fixed.map((pair, index) => ({ x: pair.sourceMs, y: pair.targetMs, w: 3, unit: -1 - index }));
  const robust = robustLine([...candidates, ...anchorPoints], 2_500);
  let line: Line = robust?.line ?? { rate: 1, offsetMs: 0 };

  // 3. Each unit again at the line's speed: over the whole window (where is it really?) and finely near the line.
  const fine = coarse.map((item) => {
    const around = line.rate * item.pivot + line.offsetMs;
    const wide = searchPeak(track, item.group, item.pivot, [line.rate], item.pivot - maxShift, item.pivot + maxShift, COARSE_STEP_MS);
    const near = searchPeak(track, item.group, item.pivot, [line.rate], around - 6_000, around + 6_000, FINE_STEP_MS);
    if (!wide || !near) return { ...item, fine: null, own: false };
    const lift = wide.score - wide.median;
    const relative = lift > 0 ? (near.score - wide.median) / lift : 0;
    // Near the line and about as good as anywhere in the film (or clearly the best place near the line): on the line.
    if (relative >= 0.85 || (relative >= 0.5 && near.confidence >= 0.4)) {
      return { ...item, fine: { ...near, confidence: relative >= 0.85 ? Math.max(near.confidence, wide.confidence) : near.confidence }, own: false };
    }
    // Clearly somewhere else: that place, if it is clear (a cut or another edit when its neighbours agree).
    if (wide.confidence >= 0.3 && !sparse) {
      const there = searchPeak(track, item.group, item.pivot, [line.rate], wide.targetMs - 1_000, wide.targetMs + 1_000, FINE_STEP_MS);
      if (there) return { ...item, fine: { ...there, confidence: wide.confidence }, own: true };
    }
    return { ...item, fine: null, own: false };
  });

  // Chunks that left the line must agree with a neighbour to count (one stray chunk is noise; a run is a cut).
  const residualOf = (index: number): number => {
    const item = fine[index];
    return item.fine ? item.fine.targetMs - (line.rate * item.pivot + line.offsetMs) : NaN;
  };
  const accepted = fine.map((item, index) => {
    if (!item.fine || item.fine.confidence < 0.15 || item.fine.score <= 0) return false;
    if (!item.own) return true;
    const mine = residualOf(index);
    return [index - 1, index + 1].some((other) => other >= 0 && other < fine.length && fine[other].own && Math.abs(residualOf(other) - mine) <= 2_000);
  });

  // A unit far from its neighbours (more than a second off the local trend, and not part of a run) is a wrong match.
  const residualAll = fine.map((_, index) => residualOf(index));
  const usedIndexes = fine.map((_, index) => index).filter((index) => accepted[index]);
  for (const index of usedIndexes) {
    const position = usedIndexes.indexOf(index);
    // The four nearest used units (two on each side; at the edges, the next four on the one side).
    const start = Math.max(0, Math.min(position - 2, usedIndexes.length - 5));
    const around = usedIndexes.slice(start, start + 5).filter((other) => other !== index);
    if (around.length < 2) continue;
    // The local trend (a line through the neighbours), so a slowly wandering offset or a unit at the edge is not cut off.
    // At an edge the two nearest units carry the trend on (the farther ones may already bend the other way).
    const edge = position === 0 || position === usedIndexes.length - 1;
    // They must agree with each other first; two disagreeing neighbours say nothing about a trend.
    const nearest2 = [...around].sort((x, y) => Math.abs(x - index) - Math.abs(y - index)).slice(0, 2);
    const edgeTrend = edge && nearest2.length === 2 && Math.abs(residualAll[nearest2[0]] - residualAll[nearest2[1]]) <= 1_000;
    const basis = edgeTrend ? nearest2 : around;
    const trend = edgeTrend || (!edge && around.length >= 3) ? residualTrend(basis.map((other) => [fine[other].pivot, residualAll[other]])) : null;
    const local = trend ? trend(fine[index].pivot) : median(around.map((other) => residualAll[other]));
    const run = [index - 1, index + 1].some((other) => accepted[other] && Math.abs(residualAll[other] - residualAll[index]) <= 1_000);
    if (Math.abs(residualAll[index] - local) > 1_000 && !run) accepted[index] = false;
  }

  const usedPoints = fine
    .map((item, index) => (accepted[index] ? { x: item.pivot, y: item.fine!.targetMs } : null))
    .filter((p): p is { x: number; y: number } => !!p);
  const inlierPoints = usedPoints.filter((point) => Math.abs(point.y - (line.rate * point.x + line.offsetMs)) <= 1_500);
  if (inlierPoints.length >= 2) {
    const refit = leastSquares([...inlierPoints.map((point) => ({ ...point, w: 1 })), ...anchorPoints]);
    if (refit) line = refit;
  } else if (inlierPoints.length === 1 && !fixed.length) line = { rate: 1, offsetMs: inlierPoints[0].y - inlierPoints[0].x };
  line = snapLine(line, [...inlierPoints, ...anchorPoints], 400);
  const lineMap: TimeMap = { rate: line.rate, offsetMs: Math.round(line.offsetMs) };
  const offLine = (source: number, target: number): number => target - (line.rate * source + line.offsetMs);

  // 4. The piecewise map through the units (and anchors), used for the cards.
  // Each used unit keeps one offset over its own cues (first, middle and last point), so a change happens between units.
  const chunkAnchors: Anchor[] = [];
  const chunkCentres: Anchor[] = [];
  const chunkSpans: CutSide[] = [];
  fine.forEach((item, index) => {
    if (!accepted[index] || !item.fine) return;
    const weight = 1 + item.fine.confidence;
    const at = (source: number): Anchor => ({ source, target: item.fine!.targetMs + (source - item.pivot) * line.rate, weight });
    chunkCentres.push(at(item.pivot));
    chunkSpans.push({ fromMs: item.group[0].startMs, toMs: item.group[item.group.length - 1].endMs, pivot: item.pivot, target: item.fine.targetMs });
    chunkAnchors.push(at(item.group[0].startMs), at(item.pivot), at(item.group[item.group.length - 1].endMs));
  });
  const fixedAnchors: Anchor[] = fixed.map((pair) => ({ source: pair.sourceMs, target: pair.targetMs, weight: 10 }));

  // Where the offset jumps between two neighbouring units (a cut). Between two units the cut itself is
  // looked for: each side keeps its own offset up to the place where the cues fit best, and the cues of a
  // scene the film lost are squeezed into the step (a map never runs backwards).
  const jumps: [number, number][] = [];
  const known = [...chunkCentres.map((anchor, index) => ({ ...anchor, unit: index })), ...fixedAnchors.map((anchor) => ({ ...anchor, unit: -1 }))].sort(
    (x, y) => x.source - y.source,
  );
  for (let index = 1; index < known.length; index += 1) {
    const a = known[index - 1];
    const b = known[index];
    if (Math.abs(offLine(b.source, b.target) - offLine(a.source, a.target)) <= 2_000) continue;
    const cut = a.unit >= 0 && b.unit >= 0 ? findCut(track, cues, chunkSpans[a.unit], chunkSpans[b.unit], line.rate) : null;
    if (cut) {
      chunkAnchors.push(cut.before, cut.after);
      jumps.push([cut.before.source, cut.after.source]);
    } else jumps.push([a.source, b.source]);
  }
  const roughPoints = monotonicPoints([...chunkAnchors, ...fixedAnchors]);
  const rough = roughPoints.length >= 2 ? (cleanTimeMap({ ...lineMap, points: roughPoints }) ?? lineMap) : lineMap;
  // Units the audio rejected: a card inside one is checked by hand.
  const rejected = fine
    .filter((_, index) => !accepted[index])
    .map((item) => [item.group[0].startMs, item.group[item.group.length - 1].endMs] as [number, number]);

  // 5. Every card on its own, a few seconds around where the map puts it.
  const usedSources = chunkCentres.map((anchor) => anchor.source);
  const cards: SyncCardFit[] = [];
  const cardAnchors: Anchor[] = [];
  const cardRanges: [number, number][] = [];
  for (const card of input.cards ?? []) {
    const lines = card.lines
      .filter(([start, end]) => end > start)
      .map(([startMs, endMs]) => ({ startMs, endMs }))
      .sort((x, y) => x.startMs - y.startMs);
    if (!lines.length) continue;
    const first = lines[0].startMs;
    const last = lines[lines.length - 1].endMs;
    const pivot = (first + last) / 2;
    const at = applyTimeMap(pivot, rough);
    const peak = searchPeak(track, lines, pivot, [line.rate], at - 2_500, at + 2_500, FINE_STEP_MS / 2);
    const nearest = usedSources.length ? Math.min(...usedSources.map((source) => Math.abs(source - pivot))) : Infinity;
    const byJump = jumps.some(([from, to]) => pivot > from - 30_000 && pivot < to + 30_000);
    const inRejected = rejected.some(([from, to]) => pivot >= from && pivot <= to);
    // Taken only when the card's own place is clearly better than where the map already puts it.
    const here = searchPeak(track, lines, pivot, [line.rate], at, at, 1);
    const better = !!peak && (!here || peak.score - here.score >= 0.08 || Math.abs(peak.targetMs - at) <= 150);
    // A card is a fine correction (≤ 0.6 s) of a map that is already right; in sparse mode the cards were the units already.
    const placed = !sparse && !byJump && !!peak && better && peak.confidence >= 0.5 && peak.score > 0.1 && Math.abs(peak.targetMs - at) <= 600;
    const deltaMs = placed ? Math.round(peak!.targetMs - at) : 0;
    const disagrees = !!peak && better && peak.confidence >= 0.5 && peak.score > 0.1 && Math.abs(peak.targetMs - at) > 600;
    const agrees = !!peak && peak.score > 0.05 && peak.confidence >= 0.3 && Math.abs(peak.targetMs - at) <= 300;
    const fixedNear = fixed.some((pair) => pair.sourceMs >= first - 1_000 && pair.sourceMs <= last + 1_000);
    cards.push({
      id: card.id,
      deltaMs,
      confidence: peak ? Math.round(peak.confidence * 100) / 100 : 0,
      placed: placed && !fixedNear,
      // Far from every unit or inside a rejected one, but its own speech is right where the map puts it: fine.
      // A card whose own speech is clearly somewhere else nearby (beyond a fine correction) too.
      check: !fixedNear && !placed && (byJump || disagrees || ((nearest > 4 * 60_000 || inRejected) && !agrees)),
    });
    if (placed && !fixedNear) {
      // One offset over the whole card: its sentences keep their spacing (the speed is the film's).
      const found = peak!.targetMs;
      cardAnchors.push({ source: first, target: found + (first - pivot) * line.rate, weight: 5 });
      cardAnchors.push({ source: last, target: found + (last - pivot) * line.rate, weight: 5 });
      cardRanges.push([first - 15_000, last + 15_000]);
    }
  }

  // 6. Straight when the film follows one line (a stray unit or card does not bend it); piecewise otherwise.
  const residuals = usedPoints.map((point) => offLine(point.x, point.y));
  const cardOff = cardAnchors.map((anchor) => anchor.target - applyTimeMap(anchor.source, lineMap));
  const all = [...residuals, ...cardOff];
  const onLine = all.filter((value) => Math.abs(value) <= 400).length;
  const straight =
    jumps.length === 0 &&
    (all.length === 0 || onLine / all.length >= 0.85) &&
    all.every((value) => Math.abs(value) <= 1_500) &&
    fixed.every((pair) => Math.abs(applyTimeMap(pair.sourceMs, lineMap) - pair.targetMs) <= 400);
  let map: TimeMap = lineMap;
  if (!straight) {
    const outside = (source: number): boolean => !cardRanges.some(([from, to]) => source >= from && source <= to);
    const points = monotonicPoints([...chunkAnchors.filter((anchor) => outside(anchor.source)), ...cardAnchors, ...fixedAnchors]);
    map = points.length >= 2 ? (cleanTimeMap({ ...lineMap, points }) ?? rough) : rough;
  } else {
    // On a straight map a card that disagrees with the line by more than 0.4 s is worth a look.
    for (const fit of cards) if (fit.placed && Math.abs(fit.deltaMs) > 400) fit.check = true;
    for (const fit of cards) fit.placed = false;
    for (const fit of cards) fit.deltaMs = 0;
  }

  const chunks: SyncChunk[] = fine.map((item, index) => ({
    sourceMs: Math.round(item.pivot),
    targetMs: Math.round(item.fine?.targetMs ?? item.peak?.targetMs ?? item.pivot),
    cues: item.group.length,
    confidence: Math.round((item.fine?.confidence ?? 0) * 100) / 100,
    used: accepted[index],
  }));
  const usedResiduals = chunks.filter((chunk) => chunk.used).map((chunk) => Math.abs(chunk.targetMs - applyTimeMap(chunk.sourceMs, map)));
  const residualMs = Math.round(median(usedResiduals));
  // Sure when most units agree with the map and they cover the film (a few short cards failing is normal).
  const agreeing = chunks.filter((chunk) => chunk.used && Math.abs(chunk.targetMs - applyTimeMap(chunk.sourceMs, map)) <= 400);
  const span = chunks.length > 1 ? chunks[chunks.length - 1].sourceMs - chunks[0].sourceMs : 0;
  const coverage = span > 0 && agreeing.length > 1 ? (agreeing[agreeing.length - 1].sourceMs - agreeing[0].sourceMs) / span : 0;
  const share = chunks.length ? agreeing.length / chunks.length : 0;
  const quality: SyncQuality =
    agreeing.length >= 3 && share >= 0.7 && residualMs <= 250 && coverage >= 0.6
      ? "high"
      : agreeing.length >= 2 && (share >= 0.45 || (agreeing.length >= 6 && coverage >= 0.5))
        ? "medium"
        : "low";
  return {
    map,
    model: map.points ? "piecewise" : "linear",
    rate: line.rate,
    offsetMs: Math.round(line.offsetMs),
    chunks,
    cards,
    residualMs,
    quality,
    segments: map.points ? 1 + jumps.length : 1,
  };
}

/** Subtitle cues of a draft when no subtitle file is given: every sentence (subtitle clock). */
export function draftCues(lines: Readonly<Record<string, [number, number]>>): { startMs: number; endMs: number }[] {
  return Object.values(lines)
    .filter((pair) => Array.isArray(pair) && pair[1] > pair[0])
    .map(([startMs, endMs]) => ({ startMs, endMs }))
    .sort((a, b) => a.startMs - b.startMs);
}

/** What the studio proposes after listening to the film (nothing is changed until the operator applies it). */
export interface ReeviewSyncSuggestion extends SyncResult {
  /** The cues came from the whole subtitle file or only from the card sentences. */
  source: "subtitle" | "draft";
  subtitleName: string | null;
  /** Share of the JSON's sentences found in that subtitle (below 0.5: probably another subtitle). */
  subtitleMatch: number | null;
  cueCount: number;
  /** Length of the audio read. */
  filmMs: number;
  /** The audio stream listened to (ffmpeg index) and its language. */
  audioTrack: { id: number; language: string; channels: number | null };
  /** The loudness came from the cache (a second run is instant). */
  cached: boolean;
  /** Hand-placed cards the map goes through. */
  anchors: number;
  at: string;
}

/** Share of the sentences whose start is within 60 ms of a cue start (is this the subtitle the JSON came from?). */
export function subtitleMatch(cues: readonly (readonly [number, number])[], lines: Readonly<Record<string, [number, number]>>): number {
  const starts = cues.map((cue) => cue[0]).sort((a, b) => a - b);
  const wanted = Object.values(lines).map((pair) => pair[0]);
  if (!wanted.length || !starts.length) return 0;
  let found = 0;
  for (const start of wanted) {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (starts[middle] < start) low = middle + 1;
      else high = middle;
    }
    const near = [starts[low], starts[low - 1]].filter((value) => value !== undefined);
    if (near.some((value) => Math.abs(value - start) <= 60)) found += 1;
  }
  return Math.round((found / wanted.length) * 100) / 100;
}

/** Text of a subtitle file in UTF-8, UTF-16 (with BOM) or, failing UTF-8, Windows-1252 / Latin-1. */
export function decodeSubtitleBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("latin1").decode(bytes);
  }
}
