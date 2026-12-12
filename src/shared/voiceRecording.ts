import { VOICE_TARGET } from "./songVoices";

/**
 * Recording a teacher voice inside the Studio (1.0.49, voices guide §8.2).
 *
 * The renderer records the microphone, decodes the take to mono 16-bit PCM at
 * the Studio's speech rate and the main process encodes it to the same MP3 as
 * Gemini and the cuts (mono 24 kHz 64 kbps). Everything here is pure so the
 * trim and the warnings are tested without a microphone.
 */

/** The Studio's speech MP3s are mono 24 kHz. */
export const RECORD_SAMPLE_RATE = 24000;

/** Longest take: a box may be 15 min in the contract; one recording of every box up to 40 min. */
export const RECORD_MAX_MS = { box: 15 * 60_000, source: 40 * 60_000 } as const;

/** A take shorter than this is not saved (an accidental click). */
export const RECORD_MIN_MS = 1000;

export type RecordTarget = { kind: "box"; boxId: string } | { kind: "source" };

const FRAME_MS = 20;
const INT16_FULL = 32768;

function db(value: number): number {
  return value > 0 ? 20 * Math.log10(value) : -120;
}

/** RMS level of each 20 ms frame in dBFS (−120 for digital silence). */
export function frameLevelsDb(pcm: Int16Array, sampleRate: number, frameMs = FRAME_MS): Float32Array {
  const size = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const frames = Math.ceil(pcm.length / size);
  const out = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame += 1) {
    const from = frame * size;
    const to = Math.min(pcm.length, from + size);
    let sum = 0;
    for (let index = from; index < to; index += 1) {
      const sample = pcm[index] / INT16_FULL;
      sum += sample * sample;
    }
    out[frame] = db(Math.sqrt(sum / Math.max(1, to - from)));
  }
  return out;
}

/**
 * Where the speech starts and ends: the first and last frame louder than
 * (loudest frame − `rangeDb`) and `floorDb`, with `padMs` of room kept on each
 * side so no breath or first consonant is clipped. A take with no speech is
 * kept whole. Returns sample indices [start, end).
 */
export function silenceTrim(
  pcm: Int16Array,
  sampleRate: number,
  options: { padMs?: number; floorDb?: number; rangeDb?: number } = {},
): { start: number; end: number } {
  const padMs = options.padMs ?? 300;
  const floorDb = options.floorDb ?? -50;
  const rangeDb = options.rangeDb ?? 40;
  const levels = frameLevelsDb(pcm, sampleRate);
  if (levels.length === 0) return { start: 0, end: pcm.length };
  let loudest = -120;
  for (const level of levels) loudest = Math.max(loudest, level);
  const threshold = Math.max(floorDb, loudest - rangeDb);
  let first = -1;
  let last = -1;
  for (let frame = 0; frame < levels.length; frame += 1) {
    if (levels[frame] < threshold) continue;
    if (first < 0) first = frame;
    last = frame;
  }
  if (first < 0) return { start: 0, end: pcm.length };
  const size = Math.max(1, Math.round((sampleRate * FRAME_MS) / 1000));
  const pad = Math.round((sampleRate * padMs) / 1000);
  return { start: Math.max(0, first * size - pad), end: Math.min(pcm.length, (last + 1) * size + pad) };
}

export interface RecordingStats {
  durationMs: number;
  /** Loudest sample, dBFS. */
  peakDb: number;
  /** Typical speech level: the 90th percentile of the frame levels, dBFS. */
  speechDb: number;
  /** Share of samples at or above 99 % of full scale. */
  clipRatio: number;
}

export function recordingStats(pcm: Int16Array, sampleRate: number): RecordingStats {
  let peak = 0;
  let clipped = 0;
  for (let index = 0; index < pcm.length; index += 1) {
    const value = Math.abs(pcm[index]) / INT16_FULL;
    if (value > peak) peak = value;
    if (value >= 0.99) clipped += 1;
  }
  const levels = Array.from(frameLevelsDb(pcm, sampleRate)).sort((a, b) => a - b);
  const speechDb = levels.length ? levels[Math.min(levels.length - 1, Math.floor(levels.length * 0.9))] : -120;
  return {
    durationMs: Math.round((pcm.length * 1000) / sampleRate),
    peakDb: Math.round(db(peak) * 10) / 10,
    speechDb: Math.round(speechDb * 10) / 10,
    clipRatio: pcm.length ? clipped / pcm.length : 0,
  };
}

export interface RecordingWarning {
  tone: "bad" | "warn";
  fa: string;
  en: string;
}

/** What to tell the teacher about a take before it is saved. A "bad" one blocks saving. */
export function recordingWarnings(stats: RecordingStats, target: RecordTarget, boxCount = 1): RecordingWarning[] {
  const out: RecordingWarning[] = [];
  if (stats.durationMs < RECORD_MIN_MS) {
    out.push({ tone: "bad", fa: "ضبط کوتاه‌تر از یک ثانیه است.", en: "The take is shorter than one second." });
    return out;
  }
  if (stats.peakDb < -35) {
    out.push({
      tone: "bad",
      fa: "صدایی ضبط نشد یا خیلی ضعیف است. میکروفون درست انتخاب شده؟ بی‌صدا نیست؟",
      en: "Nothing or almost nothing was recorded. Is the right microphone selected and not muted?",
    });
    return out;
  }
  if (stats.speechDb < -32)
    out.push({
      tone: "warn",
      fa: "صدا ضعیف است: به میکروفون نزدیک‌تر شوید یا بلندی میکروفون را در ویندوز بالا ببرید.",
      en: "The voice is quiet: move closer or raise the microphone level in Windows.",
    });
  if (stats.clipRatio > 0.001)
    out.push({
      tone: "warn",
      fa: "صدا جاهایی دیستورت (بیش از حد بلند) شده: کمی دورتر شوید یا بلندی میکروفون را کم کنید.",
      en: "The voice clips in places: move back a little or lower the microphone level.",
    });
  if (target.kind === "box") {
    if (stats.durationMs < VOICE_TARGET.boxWarnLowMs || stats.durationMs > VOICE_TARGET.boxWarnHighMs)
      out.push({
        tone: "warn",
        fa: "طول باکس بیرون از ۱ تا ۴ دقیقه است (هدف ۱٫۵ تا ۳ دقیقه).",
        en: "The box is outside 1–4 minutes (target 1.5–3).",
      });
  } else if (stats.durationMs < boxCount * VOICE_TARGET.boxWarnLowMs) {
    out.push({
      tone: "warn",
      fa: `برای ${boxCount} باکس کوتاه است (کمتر از یک دقیقه برای هر باکس).`,
      en: `Short for ${boxCount} boxes (under a minute per box).`,
    });
  }
  return out;
}

/** Float samples (−1…1) → 16-bit PCM. */
export function floatToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    out[index] = value < 0 ? Math.round(value * 32768) : Math.round(value * 32767);
  }
  return out;
}

/** A mono 16-bit WAV of `pcm` (the review player before saving). */
export function int16Wav(pcm: Int16Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string): void => {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let index = 0; index < pcm.length; index += 1) view.setInt16(44 + index * 2, pcm[index], true);
  return bytes;
}

/** A level in dBFS as 0…1 for a meter (−60 dB → 0, 0 dB → 1). */
export function meterFraction(levelDb: number): number {
  return Math.max(0, Math.min(1, (levelDb + 60) / 60));
}

/** The text shown while recording: one box's script, or every box in order with the pause cue. */
export function teleprompterText(boxes: readonly { id: string; titleFa: string; scriptFa?: string }[], target: RecordTarget): string {
  if (target.kind === "box") return (boxes.find((box) => box.id === target.boxId)?.scriptFa ?? "").trim();
  return boxes.map((box, index) => `${index + 1}. ${box.titleFa}\n\n${(box.scriptFa ?? "").trim() || "(متن ندارد)"}`).join("\n\n— مکث دو ثانیه —\n\n");
}
