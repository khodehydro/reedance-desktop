/**
 * Gemini speech generation (Studio 1.0.20) — main process only.
 *
 * - Talks to the Gemini REST API (`generateContent`) with the operator's own
 *   Google AI Studio key; the key is passed in by the caller and never logged.
 * - Turns the returned PCM/WAV into a 128 kbps MP3 (pure JS LAME encoder, no
 *   external tools) and imports it as the dialogue audio or the story audio.
 * - "per-line" mode writes exact timings for every turn/line at the same time.
 * - Every generated clip is cached on disk by a hash of (model, voice, style,
 *   text): re-running after a rate limit or a crash never spends quota twice.
 *
 * The electron-specific key storage lives in `apiKeys.ts`, so this module runs
 * under plain Node in the tests.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_TTS_MODEL,
  MP3_ENCODER_DELAY,
  TTS_MP3_KBPS,
  TTS_SAMPLE_RATE,
  autoVoices,
  chunkLines,
  estimateSeconds,
  ttsRequestCount,
  isTtsModel,
  isTtsVoice,
  layoutClips,
  narratorVoice,
  paceStyle,
  ttsText,
  CLASS_CHUNK_GAP_MS,
  CLASS_MP3_KBPS,
  TTS_GAPS,
  type ClassTtsInput,
  type ClassTtsPlan,
  type ClassTtsResult,
  type ClassVoiceSlot,
  type VoicesTtsInput,
  type VoicesTtsPlan,
  type VoicesTtsResult,
  type TtsGender,
  type Mp3ConvertResult,
  type TtsGenerateInput,
  type TtsGenerateResult,
  type TtsLine,
  type TtsModelId,
  type TtsPlan,
  type ApiKeyKind,
  type KeyListStatus,
  type TtsKeySlot,
  type TtsStatus,
  type TtsProgressEvent,
  type TtsTestResult,
  type TtsVoiceName,
} from "../shared/tts";
import { storyTimingLines } from "../shared/storyTiming";
import { isReeTalkContent, type DraftContent, type MediaInfo, type ProjectContent, type ReetalkDraft } from "../shared/types";
import { audit, flushNow, getSetting, setSetting } from "./db";
import { importAudio, importStoryAudio } from "./media";
import { studioRoot, writeFileAtomic } from "./paths";
import { loadProject, readMarks, readMedia, readProjectContent, readStoryMarks, saveMarks, saveMedia, saveStoryMarks } from "./projects";
import { keyFingerprint } from "./keyList";
import { sha256Hex } from "./util";
import { readClassStore, setClassTrack, setClassVoices, storeClassAudio } from "./classStore";
import { CLASS_LOW_CONFIDENCE, CLASS_TRACK_FILE, type StoredClassTiming } from "../shared/classStore";
import { classChunks, classSegmentKeys, type ClassChunk, type ClassSegment, type ClassTrack, type SongClass } from "../shared/songClass";
import { splitBySilence } from "../shared/classSplit";
import { energyEnvelope } from "../shared/autoSync";
import { scriptKey, voiceScriptBoxes } from "../shared/songVoices";
import { VOICE_LOW_CONFIDENCE, voiceBoundsFromEnvelope, type VoiceBound } from "../shared/voicesStore";
import { readVoicesStore, saveVoiceBounds, setVoiceBoxFile, setVoiceSource, setVoicesVoice, storeVoiceAsset } from "./voicesStore";

export { keyFingerprint };

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

const MODEL_SETTING = "tts.model";

export function ttsModel(): TtsModelId {
  const stored = getSetting(MODEL_SETTING);
  return isTtsModel(stored) ? stored : DEFAULT_TTS_MODEL;
}

export function setTtsModel(model: TtsModelId): void {
  if (!isTtsModel(model)) throw new Error(`unknown TTS model ${String(model)}`);
  setSetting(MODEL_SETTING, model);
  flushNow();
}

/* ------------------------------------------------------------------ */
/* Audio: WAV / L16 parsing                                             */
/* ------------------------------------------------------------------ */

export interface PcmAudio {
  /** Interleaved 16-bit samples. */
  samples: Int16Array;
  sampleRate: number;
  channels: 1 | 2;
}

function rateFromMime(mimeType: string | undefined): number | null {
  const match = /rate=(\d+)/i.exec(mimeType ?? "");
  return match ? Number(match[1]) : null;
}

/**
 * Parse a RIFF/WAVE file: PCM 16/24/32-bit, IEEE float 32-bit, and
 * WAVE_FORMAT_EXTENSIBLE. More than two channels are mixed down to mono.
 */
export function parseWav(buffer: Buffer): PcmAudio {
  if (buffer.length < 12 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("not a WAV file");
  }
  let offset = 12;
  let format: { tag: number; channels: number; rate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    let size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    // Streaming writers leave 0 / 0xFFFFFFFF in the data size: read to the end.
    if (id === "data" && (size === 0 || size === 0xffffffff || start + size > buffer.length)) size = buffer.length - start;
    if (id === "fmt ") {
      let tag = buffer.readUInt16LE(start);
      const channels = buffer.readUInt16LE(start + 2);
      const rate = buffer.readUInt32LE(start + 4);
      const bits = buffer.readUInt16LE(start + 14);
      if (tag === 0xfffe && size >= 26) tag = buffer.readUInt16LE(start + 24);
      format = { tag, channels, rate, bits };
    } else if (id === "data") {
      data = buffer.subarray(start, start + size);
      break;
    }
    offset = start + size + (size % 2);
  }
  if (!format || !data) throw new Error("the WAV file has no fmt/data chunk");
  const { tag, channels, rate, bits } = format;
  if (channels < 1) throw new Error("the WAV file has no channels");
  const bytes = bits / 8;
  if (!((tag === 1 && (bits === 16 || bits === 24 || bits === 32)) || (tag === 3 && bits === 32))) {
    throw new Error(`unsupported WAV encoding (format ${tag}, ${bits}-bit); use 16-bit PCM`);
  }
  const frames = Math.floor(data.length / (bytes * channels));
  const read = (index: number): number => {
    const at = index * bytes;
    if (tag === 3) return Math.max(-1, Math.min(1, data!.readFloatLE(at))) * 32767;
    if (bits === 16) return data!.readInt16LE(at);
    if (bits === 24) return data!.readIntLE(at, 3) / 256;
    return data!.readInt32LE(at) / 65536;
  };
  const outChannels: 1 | 2 = channels === 2 ? 2 : 1;
  const samples = new Int16Array(frames * outChannels);
  for (let frame = 0; frame < frames; frame += 1) {
    if (channels <= 2) {
      for (let channel = 0; channel < channels; channel += 1) {
        samples[frame * outChannels + channel] = Math.round(read(frame * channels + channel));
      }
    } else {
      let sum = 0;
      for (let channel = 0; channel < channels; channel += 1) sum += read(frame * channels + channel);
      samples[frame] = Math.round(sum / channels);
    }
  }
  return { samples, sampleRate: rate, channels: outChannels };
}

/** Audio returned by Gemini: a WAV file (default) or raw little-endian L16 PCM. */
export function parseGeminiAudio(buffer: Buffer, mimeType?: string): PcmAudio {
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF") return parseWav(buffer);
  const even = buffer.length - (buffer.length % 2);
  const samples = new Int16Array(even / 2);
  for (let index = 0; index < samples.length; index += 1) samples[index] = buffer.readInt16LE(index * 2);
  return { samples, sampleRate: rateFromMime(mimeType) ?? TTS_SAMPLE_RATE, channels: 1 };
}

/**
 * Remove leading/trailing silence of a mono clip, keeping a short natural
 * margin, so per-line timings start where the voice starts.
 */
export function trimSilence(samples: Int16Array, sampleRate: number, threshold = 500, marginMs = 40): Int16Array {
  const window = Math.max(1, Math.round(sampleRate / 100));
  const loud = (from: number): boolean => {
    let peak = 0;
    for (let index = from; index < Math.min(samples.length, from + window); index += 1) {
      const value = Math.abs(samples[index]);
      if (value > peak) peak = value;
    }
    return peak >= threshold;
  };
  let start = 0;
  while (start < samples.length && !loud(start)) start += window;
  if (start >= samples.length) return samples;
  let end = samples.length;
  while (end > start && !loud(Math.max(start, end - window))) end -= window;
  const margin = Math.round((sampleRate * marginMs) / 1000);
  return samples.subarray(Math.max(0, start - margin), Math.min(samples.length, end + margin));
}

/* ------------------------------------------------------------------ */
/* MP3 encoding                                                         */
/* ------------------------------------------------------------------ */

interface LameEncoder {
  encodeBuffer(left: Int16Array, right?: Int16Array): Int8Array | Uint8Array;
  flush(): Int8Array | Uint8Array;
}
interface LameModule {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder;
}

let lame: LameModule | null = null;

/**
 * @breezystack/lamejs ships its CommonJS entry as a browser IIFE that only
 * declares a global `lamejs`, so `require()` yields `{}` — evaluate the file
 * and return that binding instead (local file from node_modules, no network).
 */
function lameModule(): LameModule {
  if (lame) return lame;
  const file = require.resolve("@breezystack/lamejs");
  const source = fs.readFileSync(file, "utf8");
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const loaded = new Function(`${source}\nreturn typeof lamejs !== "undefined" ? lamejs : undefined;`)() as LameModule | undefined;
  if (!loaded?.Mp3Encoder) throw new Error("the MP3 encoder could not be loaded");
  lame = loaded;
  return lame;
}

export const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000] as const;

/** Encode 16-bit PCM to a CBR MP3 (default 128 kbps). */
export function encodeMp3(audio: PcmAudio, kbps = TTS_MP3_KBPS): Buffer {
  if (!(MP3_SAMPLE_RATES as readonly number[]).includes(audio.sampleRate)) {
    throw new Error(`MP3 does not support ${audio.sampleRate} Hz audio`);
  }
  const { Mp3Encoder } = lameModule();
  const encoder = new Mp3Encoder(audio.channels, audio.sampleRate, kbps);
  const chunks: Buffer[] = [];
  const push = (part: Int8Array | Uint8Array): void => {
    if (part.length > 0) chunks.push(Buffer.from(part.buffer, part.byteOffset, part.length));
  };
  const block = 1152;
  const frames = audio.samples.length / audio.channels;
  if (audio.channels === 1) {
    for (let index = 0; index < frames; index += block) push(encoder.encodeBuffer(audio.samples.subarray(index, index + block)));
  } else {
    const left = new Int16Array(block);
    const right = new Int16Array(block);
    for (let index = 0; index < frames; index += block) {
      const count = Math.min(block, frames - index);
      for (let frame = 0; frame < count; frame += 1) {
        left[frame] = audio.samples[(index + frame) * 2];
        right[frame] = audio.samples[(index + frame) * 2 + 1];
      }
      push(encoder.encodeBuffer(left.subarray(0, count), right.subarray(0, count)));
    }
  }
  push(encoder.flush());
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

/** Join mono clips with silence. */
export function joinClips(parts: { offset: number; samples: Int16Array }[], totalSamples: number): Int16Array {
  const out = new Int16Array(totalSamples);
  for (const part of parts) out.set(part.samples.subarray(0, Math.max(0, totalSamples - part.offset)), part.offset);
  return out;
}

/* ------------------------------------------------------------------ */
/* Requests                                                             */
/* ------------------------------------------------------------------ */

export interface SpeakerVoice {
  /** Label sent to the model (letters/digits only). */
  speaker: string;
  voice: TtsVoiceName;
}

export type JsonObject = Record<string, unknown>;

/** The request flavours, so a 400 about an unknown field can fall back once. */
export interface RequestOptions {
  /** Ask for raw PCM instead of WAV (REST-only `responseFormat`). */
  rawPcm: boolean;
  /** Single voice spelled `{voice}` (3.8 form) or `{prebuiltVoiceConfig}` (classic form). */
  singleVoiceForm: "voice" | "prebuilt";
  /** Turns as structured parts (3.8) or "Name: text" lines (classic multi-speaker). */
  turnForm: "parts" | "transcript";
}

export const DEFAULT_REQUEST_OPTIONS: RequestOptions = { rawPcm: true, singleVoiceForm: "voice", turnForm: "parts" };

function generationConfig(speechConfig: JsonObject, options: RequestOptions): JsonObject {
  return {
    responseModalities: ["AUDIO"],
    speechConfig,
    ...(options.rawPcm ? { responseFormat: { audio: { mimeType: "AUDIO_L16", sampleRate: TTS_SAMPLE_RATE } } } : {}),
  };
}

function metadata(style: string, speaker?: string): JsonObject | undefined {
  const value: JsonObject = {};
  if (speaker) value.speaker = speaker;
  if (style) value.style = style;
  return Object.keys(value).length > 0 ? value : undefined;
}

/** One voice reading `text` (a story chunk, one line, or one turn). */
export function singleSpeakerRequest(text: string, voice: TtsVoiceName, style: string, options = DEFAULT_REQUEST_OPTIONS): JsonObject {
  const part: JsonObject = { text };
  const meta = metadata(style);
  if (meta) part.speech_metadata = meta;
  const voiceConfig = options.singleVoiceForm === "voice" ? { voice } : { prebuiltVoiceConfig: { voiceName: voice } };
  return {
    contents: [{ role: "user", parts: [part] }],
    generationConfig: generationConfig({ voiceConfig }, options),
  };
}

/** Both speakers in one request: one part per turn. */
export function multiSpeakerRequest(
  turns: { speaker: string; text: string }[],
  voices: SpeakerVoice[],
  style: string,
  options = DEFAULT_REQUEST_OPTIONS,
): JsonObject {
  const parts: JsonObject[] =
    options.turnForm === "parts"
      ? turns.map((turn) => {
          const part: JsonObject = { text: turn.text };
          part.speech_metadata = metadata(style, turn.speaker);
          return part;
        })
      : [
          {
            text: (style ? `Read this conversation ${style}:\n` : "") + turns.map((turn) => `${turn.speaker}: ${turn.text}`).join("\n"),
          },
        ];
  return {
    contents: [{ role: "user", parts }],
    generationConfig: generationConfig(
      {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: voices.map((entry) => ({
            speaker: entry.speaker,
            voiceConfig: { prebuiltVoiceConfig: { voiceName: entry.voice } },
          })),
        },
      },
      options,
    ),
  };
}

/** The audio bytes of a generateContent response (all inline audio parts, in order). */
export function audioFromResponse(json: unknown): PcmAudio {
  const response = json as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  if (response.promptFeedback?.blockReason) {
    throw new TtsError(`Gemini refused the text (${response.promptFeedback.blockReason}) / جمینی متن را رد کرد`, 400);
  }
  const candidate = response.candidates?.[0];
  const parts = (candidate?.content?.parts ?? []).filter((part) => typeof part.inlineData?.data === "string");
  if (parts.length === 0) {
    throw new TtsError(`Gemini returned no audio${candidate?.finishReason ? ` (${candidate.finishReason})` : ""} / جمینی صدایی برنگرداند`, 502, true);
  }
  const pieces = parts.map((part) => parseGeminiAudio(Buffer.from(part.inlineData!.data!, "base64"), part.inlineData!.mimeType));
  const sampleRate = pieces[0].sampleRate;
  const mono = pieces.map((piece) => (piece.channels === 1 ? piece.samples : toMono(piece.samples)));
  const total = mono.reduce((sum, piece) => sum + piece.length, 0);
  const samples = new Int16Array(total);
  let offset = 0;
  for (const piece of mono) {
    samples.set(piece, offset);
    offset += piece.length;
  }
  return { samples, sampleRate, channels: 1 };
}

function toMono(interleaved: Int16Array): Int16Array {
  const out = new Int16Array(interleaved.length / 2);
  for (let index = 0; index < out.length; index += 1) out[index] = Math.round((interleaved[index * 2] + interleaved[index * 2 + 1]) / 2);
  return out;
}

export class TtsError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable = false,
    readonly retryAfterSeconds?: number,
    readonly daily = false,
  ) {
    super(message);
  }
}

function retryDelaySeconds(body: JsonObject | null): number | undefined {
  const details = ((body?.error as JsonObject | undefined)?.details as JsonObject[] | undefined) ?? [];
  for (const detail of details) {
    const delay = detail.retryDelay;
    if (typeof delay === "string") {
      const seconds = Number.parseFloat(delay);
      if (Number.isFinite(seconds)) return Math.ceil(seconds);
    }
  }
  return undefined;
}

function isDailyQuota(body: JsonObject | null): boolean {
  const details = ((body?.error as JsonObject | undefined)?.details as JsonObject[] | undefined) ?? [];
  return details.some((detail) => ((detail.violations as JsonObject[] | undefined) ?? []).some((violation) => /PerDay/i.test(String(violation.quotaId ?? ""))));
}

/** Map an HTTP error from the Gemini API to a clear bilingual message. */
export function errorFromResponse(status: number, body: JsonObject | null): TtsError {
  const error = (body?.error as JsonObject | undefined) ?? {};
  const raw = String(error.message ?? "").slice(0, 400);
  const reason = JSON.stringify(error.details ?? "");
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(`${raw} ${reason}`)) {
    return new TtsError("The API key is not valid / کلید API معتبر نیست — کلید را از aistudio.google.com/api-keys دوباره کپی کنید.", 401);
  }
  if (status === 401 || status === 403) {
    return new TtsError(`The key has no access to this model (${status}) / این کلید به این مدل دسترسی ندارد — ${raw}`, status);
  }
  if (status === 404) return new TtsError(`Model not found for this key / این مدل برای این کلید پیدا نشد — ${raw}`, 404);
  if (status === 429 && /limit:\s*0\b/i.test(`${raw} ${reason}`)) {
    return new TtsError(
      "This key's Google project has no quota for this model (free-tier limit 0) — image models need billing enabled / پروژهٔ گوگلِ این کلید برای این مدل سهمیه ندارد (سطح رایگان: صفر)؛ برای مدل‌های تصویر باید پرداخت (billing) را در AI Studio فعال کنید.",
      403,
    );
  }
  if (status === 429) {
    const daily = isDailyQuota(body);
    return new TtsError(
      daily
        ? "The daily free quota of this key is used up / سهمیه روزانه این کلید تمام شده — بقیه فردا (بعد از نیمه‌شب آمریکا/ساعت ۹ صبح ایران) یا با فعال کردن پرداخت در AI Studio. بخش‌های ساخته‌شده ذخیره شده‌اند و دوباره هزینه ندارند."
        : `Rate limit reached / محدودیت تعداد درخواست — ${raw}`,
      429,
      !daily,
      retryDelaySeconds(body),
      daily,
    );
  }
  if (status === 400 && /location is not supported|FAILED_PRECONDITION/i.test(raw)) {
    return new TtsError(
      `The free tier is not available in this region for this request / ${raw} — در AI Studio پرداخت (billing) را فعال کنید یا از منطقه دیگری استفاده کنید.`,
      400,
    );
  }
  if (status >= 500) return new TtsError(`Gemini server error ${status} / خطای سرور جمینی — ${raw}`, status, true);
  return new TtsError(`Gemini error ${status}: ${raw}`, status);
}

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  status: number;
  ok: boolean;
  text(): Promise<string>;
}>;

export interface TtsTransport {
  fetch: FetchLike;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const nodeTransport: TtsTransport = {
  fetch: (url, init) => fetch(url, init),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new Error("cancelled / لغو شد"));
      });
    }),
};

function parseJson(text: string): JsonObject | null {
  try {
    return JSON.parse(text) as JsonObject;
  } catch {
    return null;
  }
}

/** POST `generateContent` and return the parsed JSON (errors mapped to TtsError). */
export async function postJson(
  transport: TtsTransport,
  key: string,
  model: string,
  body: JsonObject,
  signal?: AbortSignal,
  timeoutMs = 240_000,
): Promise<JsonObject> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await transport.fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw new Error("cancelled / لغو شد");
    throw new TtsError(`No connection to Gemini / اتصال به جمینی برقرار نشد — ${(error as Error).message}`, 0, true);
  }
  const text = await response.text();
  const json = parseJson(text);
  if (!response.ok) throw errorFromResponse(response.status, json);
  if (!json) throw new TtsError("Gemini returned an unreadable response / پاسخ جمینی قابل خواندن نبود", 502, true);
  return json;
}

async function postGenerate(
  transport: TtsTransport,
  key: string,
  model: TtsModelId,
  body: JsonObject,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<PcmAudio> {
  return audioFromResponse(await postJson(transport, key, model, body, signal, timeoutMs));
}

/** A 400 caused by one of the newer request fields — retried once with the older form. */
function unknownField(error: unknown): string | null {
  if (!(error instanceof TtsError) || error.status !== 400) return null;
  const match = /(response_?format|speech_?metadata|voice_?config|"voice"|voice\b)/i.exec(error.message);
  return /unknown name|invalid json payload|cannot find field|unknown field/i.test(error.message) && match ? match[1] : null;
}

/* ------------------------------------------------------------------ */
/* Key ring: any number of keys, switching when one runs out (1.0.21+)  */
/* ------------------------------------------------------------------ */

export interface RingKey {
  slot: number;
  key: string;
  /** Short hash of the key: its state survives a reorder, a new key starts clean. */
  fp: string;
}

/** Persistent per-key state, by fingerprint. */
export interface KeyStateEntry {
  /** Epoch ms until which the daily quota is used up. */
  exhaustedUntil?: number;
  /** Google rejected the key. */
  invalid?: string;
  lastOkAt?: number;
}

export interface KeyStateStore {
  load(): { keys: Record<string, KeyStateEntry>; activeSlot: number | null };
  save(state: { keys: Record<string, KeyStateEntry>; activeSlot: number | null }): void;
}

const KEY_STATE_SETTINGS: Record<ApiKeyKind, string> = { tts: "tts.keyState", image: "image.keyState" };

/** Persistent key state of one list (speech and image keys are tracked separately). */
export function dbKeyStateStoreFor(kind: ApiKeyKind): KeyStateStore {
  const name = KEY_STATE_SETTINGS[kind];
  return {
    load() {
      try {
        const parsed = JSON.parse(getSetting(name) ?? "") as { keys?: Record<string, KeyStateEntry>; activeSlot?: number | null };
        return { keys: parsed.keys ?? {}, activeSlot: Number.isInteger(parsed.activeSlot) ? (parsed.activeSlot as number) : null };
      } catch {
        return { keys: {}, activeSlot: null };
      }
    },
    save(state) {
      setSetting(name, JSON.stringify(state));
      flushNow();
    },
  };
}

export const dbKeyStateStore: KeyStateStore = dbKeyStateStoreFor("tts");

export function memoryKeyStateStore(): KeyStateStore {
  let state: { keys: Record<string, KeyStateEntry>; activeSlot: number | null } = { keys: {}, activeSlot: null };
  return {
    load: () => structuredClone(state),
    save: (next) => {
      state = structuredClone(next);
    },
  };
}

/**
 * Free-tier daily quotas reset at midnight Pacific time. Returns that moment
 * (epoch ms) after `now`.
 */
export function nextPacificMidnight(now = Date.now()): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(new Date(now))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  ) as { hour: number; minute: number; second: number };
  const elapsed = ((parts.hour % 24) * 3600 + parts.minute * 60 + parts.second) * 1000 + (now % 1000);
  return now - elapsed + 86_400_000;
}

export type SwitchReason = "daily" | "rate" | "invalid" | "denied";

/**
 * Picks the key for each request. Sticky: the key that worked last keeps
 * being used; when it runs out (daily quota, repeated rate limits, rejected)
 * the next filled slot takes over, wrapping around. Daily exhaustion and
 * rejection are remembered across runs; short rate-limit cooldowns are not.
 */
export class KeyRing {
  readonly keys: RingKey[];
  private readonly store: KeyStateStore;
  private readonly now: () => number;
  private state: { keys: Record<string, KeyStateEntry>; activeSlot: number | null };
  private readonly cooldown = new Map<string, number>();
  private readonly skipped = new Map<string, SwitchReason>();
  private readonly strikes = new Map<string, number>();
  private current: number;
  readonly used = new Set<number>();
  switches = 0;

  constructor(keys: RingKey[], store: KeyStateStore = memoryKeyStateStore(), now: () => number = Date.now) {
    if (keys.length === 0) throw new Error("add your Google AI Studio API key in Settings first / اول کلید API را در تنظیمات وارد کنید");
    this.keys = [...keys].sort((a, b) => a.slot - b.slot);
    this.store = store;
    this.now = now;
    this.state = store.load();
    const active = this.keys.findIndex((key) => key.slot === this.state.activeSlot);
    this.current = active >= 0 ? active : 0;
  }

  static single(key: string): KeyRing {
    return new KeyRing([{ slot: 0, key, fp: keyFingerprint(key) }]);
  }

  private entry(key: RingKey): KeyStateEntry {
    return (this.state.keys[key.fp] ??= {});
  }

  private persist(): void {
    this.store.save(this.state);
  }

  /** Why a key cannot be used right now (null = usable). */
  blocked(key: RingKey): { reason: SwitchReason; until?: number } | null {
    const entry = this.state.keys[key.fp];
    const now = this.now();
    if (entry?.invalid) return { reason: "invalid" };
    if (entry?.exhaustedUntil && entry.exhaustedUntil > now) return { reason: "daily", until: entry.exhaustedUntil };
    const skipped = this.skipped.get(key.fp);
    if (skipped) return { reason: skipped };
    const cool = this.cooldown.get(key.fp);
    if (cool && cool > now) return { reason: "rate", until: cool };
    return null;
  }

  /** The key to use, a wait (every usable key is cooling down), or a final error. */
  pick(): { key: RingKey } | { waitMs: number } | { error: Error } {
    for (let step = 0; step < this.keys.length; step += 1) {
      const index = (this.current + step) % this.keys.length;
      const key = this.keys[index];
      if (!this.blocked(key)) {
        if (index !== this.current) this.current = index;
        return { key };
      }
    }
    const waits = this.keys
      .map((key) => this.blocked(key))
      .filter((block): block is { reason: SwitchReason; until: number } => block?.reason === "rate" && typeof block.until === "number")
      .map((block) => block.until - this.now());
    if (waits.length > 0) return { waitMs: Math.max(0, Math.min(...waits)) };
    return { error: this.exhaustedError() };
  }

  private exhaustedError(): TtsError {
    const daily = this.keys.filter((key) => this.blocked(key)?.reason === "daily");
    const reset = nextPacificMidnight(this.now());
    const minutes = Math.max(1, Math.round((reset - this.now()) / 60_000));
    const hours = Math.floor(minutes / 60);
    const wait = hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
    if (daily.length === this.keys.length) {
      return new TtsError(
        `The daily quota of all ${this.keys.length} key(s) is used up; it resets in about ${wait} / سهمیهٔ روزانهٔ همهٔ ${this.keys.length} کلید تمام شده — حدود ${wait} دیگر (نیمه‌شب آمریکا) دوباره پر می‌شود. ` +
          "بخش‌های ساخته‌شده ذخیره شده‌اند و دوباره هزینه ندارند. می‌توانید کلید دیگری (از پروژهٔ گوگل دیگری) اضافه کنید.",
        429,
        false,
        undefined,
        true,
      );
    }
    return new TtsError(
      `No usable API key left (used up: ${daily.length}, rejected or without access: ${this.keys.length - daily.length}) / هیچ کلید قابل‌استفاده‌ای نمانده — در تنظیمات «تست همه» را بزنید.`,
      403,
    );
  }

  /** After sleeping `waitMs`: every cooldown that ended by then is over. */
  waited(startedAt: number, waitMs: number): void {
    for (const [fp, until] of this.cooldown) if (until <= startedAt + waitMs + 50) this.cooldown.delete(fp);
  }

  /** Current time of the ring's clock. */
  time(): number {
    return this.now();
  }

  /** A request with `key` worked. */
  succeeded(key: RingKey): void {
    this.used.add(key.slot);
    this.strikes.delete(key.fp);
    const entry = this.entry(key);
    entry.lastOkAt = this.now();
    delete entry.exhaustedUntil;
    this.state.activeSlot = key.slot;
    this.persist();
  }

  /**
   * Record a failure of `key`. Returns the reason when the key is taken out
   * (the caller then reports a switch), or null when the same key will retry.
   */
  failed(key: RingKey, error: TtsError): SwitchReason | null {
    const now = this.now();
    if (error.status === 429) {
      const strikes = (this.strikes.get(key.fp) ?? 0) + 1;
      this.strikes.set(key.fp, strikes);
      if (error.daily) {
        this.entry(key).exhaustedUntil = nextPacificMidnight(now);
        this.persist();
        return this.moveOn("daily");
      }
      // Three rate limits in a row on one key during a run: treat its quota as gone for this run.
      if (strikes >= 3 && this.keys.length > 1) {
        this.skipped.set(key.fp, "daily");
        return this.moveOn("daily");
      }
      this.cooldown.set(key.fp, now + Math.min(90, error.retryAfterSeconds ?? 20 * strikes) * 1000);
      return this.keys.length > 1 ? this.moveOn("rate") : null;
    }
    if (error.status === 401) {
      this.entry(key).invalid = error.message.slice(0, 200);
      this.persist();
      return this.moveOn("invalid");
    }
    if (error.status === 403 || error.status === 404) {
      this.skipped.set(key.fp, "denied");
      return this.moveOn("denied");
    }
    return null;
  }

  private moveOn(reason: SwitchReason): SwitchReason {
    this.current = (this.current + 1) % this.keys.length;
    return reason;
  }

  /** Mark a slot clean again (settings button / new key). */
  static reset(store: KeyStateStore, fp: string): void {
    const state = store.load();
    delete state.keys[fp];
    store.save(state);
  }

  static clearInvalid(store: KeyStateStore, fp: string): void {
    const state = store.load();
    if (state.keys[fp]?.invalid) {
      delete state.keys[fp].invalid;
      store.save(state);
    }
  }
}

/** Renderer-facing status of one key list (no key material). */
export function keyListStatus(
  kind: ApiKeyKind,
  stored: { slot: number; last4: string; encrypted: boolean; fp: string }[],
  store: KeyStateStore = dbKeyStateStoreFor(kind),
  now = Date.now(),
): KeyListStatus {
  const state = store.load();
  const keys: TtsKeySlot[] = stored.map((entry) => {
    const info = state.keys[entry.fp];
    return {
      slot: entry.slot,
      configured: true,
      last4: entry.last4,
      encrypted: entry.encrypted,
      exhaustedUntil: info?.exhaustedUntil && info.exhaustedUntil > now ? new Date(info.exhaustedUntil).toISOString() : null,
      invalid: info?.invalid ?? null,
      lastOkAt: info?.lastOkAt ? new Date(info.lastOkAt).toISOString() : null,
    };
  });
  const activeSlot = stored.some((key) => key.slot === state.activeSlot) ? state.activeSlot : (stored[0]?.slot ?? null);
  return { kind, configured: stored.length > 0, keys, activeSlot };
}

export function keyStatus(
  stored: { slot: number; last4: string; encrypted: boolean; fp: string }[],
  model: TtsModelId,
  store: KeyStateStore = dbKeyStateStore,
  now = Date.now(),
): TtsStatus {
  return { ...keyListStatus("tts", stored, store, now), model };
}

export interface RetryEvents {
  onWait?: (seconds: number, slot: number) => void;
  onSwitch?: (fromSlot: number, toSlot: number | null, reason: SwitchReason) => void;
  onKey?: (slot: number) => void;
}

/**
 * Run `run(key)` with retries and key switching: a rate limit moves to the
 * next key (or waits when there is only one / all are cooling down), a used-up
 * daily quota or a rejected key moves on for good, server errors back off on
 * the same key. Shared by speech, cover images and scene writing.
 */
export async function withKeyRing<T>(
  transport: TtsTransport,
  ring: KeyRing,
  run: (key: RingKey) => Promise<T>,
  on: RetryEvents = {},
  signal?: AbortSignal,
): Promise<T> {
  let serverErrors = 0;
  let waits = 0;
  for (let guard = 0; guard < 200; guard += 1) {
    if (signal?.aborted) throw new Error("cancelled / لغو شد");
    const pick = ring.pick();
    if ("error" in pick) throw pick.error;
    if ("waitMs" in pick) {
      if (waits >= 12) throw new TtsError("Rate limit did not clear / محدودیت تعداد درخواست برطرف نشد — کمی بعد دوباره امتحان کنید", 429);
      waits += 1;
      const seconds = Math.max(1, Math.ceil(pick.waitMs / 1000));
      const startedAt = ring.time();
      on.onWait?.(seconds, -1);
      await transport.sleep(seconds * 1000, signal);
      ring.waited(startedAt, seconds * 1000);
      continue;
    }
    const key = pick.key;
    on.onKey?.(key.slot);
    try {
      const result = await run(key);
      ring.succeeded(key);
      return result;
    } catch (error) {
      if (!(error instanceof TtsError)) throw error;
      const reason = ring.failed(key, error);
      if (reason) {
        ring.switches += 1;
        const after = ring.pick();
        on.onSwitch?.(key.slot, "key" in after ? after.key.slot : null, reason);
        continue;
      }
      if (error.status === 429) continue; // single key: pick() returns the cooldown wait
      if (!error.retryable || serverErrors >= 6) throw error;
      serverErrors += 1;
      const seconds = Math.min(90, 4 * 2 ** (serverErrors - 1));
      on.onWait?.(seconds, key.slot);
      await transport.sleep(seconds * 1000, signal);
    }
  }
  throw new TtsError("too many retries / تلاش‌های زیادی ناموفق بود", 500);
}

/**
 * Speech request through the key ring; an unknown-field 400 switches the
 * request to the older field form and retries on the same key.
 */
export async function generateWithRetry(
  transport: TtsTransport,
  keys: KeyRing | string,
  model: TtsModelId,
  build: (options: RequestOptions) => JsonObject,
  state: { options: RequestOptions },
  events: RetryEvents | ((seconds: number) => void) = {},
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<PcmAudio> {
  const ring = typeof keys === "string" ? KeyRing.single(keys) : keys;
  const on: RetryEvents = typeof events === "function" ? { onWait: (seconds) => events(seconds) } : events;
  return withKeyRing(
    transport,
    ring,
    async (key) => {
      for (let fallback = 0; ; fallback += 1) {
        try {
          return await postGenerate(transport, key.key, model, build(state.options), signal, timeoutMs);
        } catch (error) {
          const field = fallback < 3 ? unknownField(error) : null;
          if (!field) throw error;
          const next = { ...state.options };
          if (/response/i.test(field) && next.rawPcm) next.rawPcm = false;
          else if (/metadata/i.test(field) && next.turnForm === "parts") next.turnForm = "transcript";
          else if (/voice/i.test(field) && next.singleVoiceForm === "voice") next.singleVoiceForm = "prebuilt";
          else throw error;
          state.options = next;
        }
      }
    },
    on,
    signal,
  );
}

/* ------------------------------------------------------------------ */
/* Connection test                                                      */
/* ------------------------------------------------------------------ */

/**
 * Check the key without spending speech quota: list the models the key can
 * use (models.list is free) and confirm the selected TTS model is among them.
 */
export async function testConnection(transport: TtsTransport, key: string, model: string, family: RegExp = /tts/i): Promise<TtsTestResult> {
  const started = Date.now();
  const names: string[] = [];
  let pageToken = "";
  try {
    for (let page = 0; page < 10; page += 1) {
      const response = await transport.fetch(`${GEMINI_BASE}/models?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`, {
        method: "GET",
        headers: { "x-goog-api-key": key },
        signal: AbortSignal.timeout(20_000),
      });
      const json = parseJson(await response.text());
      if (!response.ok) {
        const error = errorFromResponse(response.status, json);
        return { ok: false, status: error.status, model, modelAvailable: false, models: [], latencyMs: Date.now() - started, message: error.message };
      }
      for (const entry of (json?.models as JsonObject[] | undefined) ?? []) {
        names.push(String(entry.name ?? "").replace(/^models\//, ""));
      }
      pageToken = String(json?.nextPageToken ?? "");
      if (!pageToken) break;
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      model,
      modelAvailable: false,
      models: [],
      latencyMs: Date.now() - started,
      message: `No connection to Google / اتصال به گوگل برقرار نشد — ${(error as Error).message}`,
    };
  }
  const models = names.filter((name) => family.test(name)).sort();
  const modelAvailable = names.includes(model);
  return {
    ok: modelAvailable,
    status: 200,
    model,
    modelAvailable,
    models,
    latencyMs: Date.now() - started,
    message: modelAvailable
      ? `Connected — ${model} is available / اتصال برقرار است و مدل در دسترس است`
      : `The key works, but ${model} is not listed for it / کلید درست است ولی این مدل برایش فعال نیست`,
  };
}

/* ------------------------------------------------------------------ */
/* Cache                                                                */
/* ------------------------------------------------------------------ */

export function ttsCacheDir(): string {
  return path.join(studioRoot(), "tts-cache");
}

function cacheKey(model: TtsModelId, request: JsonObject): string {
  return sha256Hex(JSON.stringify({ model, request: { ...request, generationConfig: (request.generationConfig as JsonObject)?.speechConfig } }));
}

function readCache(key: string): PcmAudio | null {
  const file = path.join(ttsCacheDir(), `${key}.pcm`);
  try {
    const buffer = fs.readFileSync(file);
    if (buffer.length < 8 || buffer.toString("ascii", 0, 4) !== "RTTS") return null;
    const sampleRate = buffer.readUInt32LE(4);
    const body = buffer.subarray(8);
    const samples = new Int16Array(body.length / 2);
    for (let index = 0; index < samples.length; index += 1) samples[index] = body.readInt16LE(index * 2);
    return { samples, sampleRate, channels: 1 };
  } catch {
    return null;
  }
}

function writeCache(key: string, audio: PcmAudio): void {
  const header = Buffer.alloc(8);
  header.write("RTTS", 0, "ascii");
  header.writeUInt32LE(audio.sampleRate, 4);
  const body = Buffer.from(audio.samples.buffer, audio.samples.byteOffset, audio.samples.byteLength);
  writeFileAtomic(path.join(ttsCacheDir(), `${key}.pcm`), Buffer.concat([header, body]));
}

/** Drop cached clips older than 30 days. */
export function pruneTtsCache(maxAgeDays = 30): void {
  const dir = ttsCacheDir();
  if (!fs.existsSync(dir)) return;
  const limit = Date.now() - maxAgeDays * 86_400_000;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    try {
      if (fs.statSync(file).mtimeMs < limit) fs.rmSync(file, { force: true });
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Script                                                               */
/* ------------------------------------------------------------------ */

export interface TtsScript {
  target: "dialogue" | "story";
  seed: string;
  lines: TtsLine[];
  /** Speaker id → display label for the model + gender. */
  speakers: { id: string; label: string; gender: "man" | "woman" }[];
}

function speakerLabel(name: string, fallback: string): string {
  const clean = name.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "");
  return clean.length >= 2 ? clean.slice(0, 24) : fallback;
}

export function scriptOf(content: ProjectContent, target: "dialogue" | "story"): TtsScript {
  if (target === "dialogue") {
    if (!isReeTalkContent(content)) throw new Error("only ReeTalk projects have a dialogue / فقط پروژه‌های ReeTalk گفت‌وگو دارند");
    const dialogue = content as ReetalkDraft;
    const labels = dialogue.speakers.map((speaker, index) => speakerLabel(speaker.name, `Speaker${index + 1}`));
    if (labels.length === 2 && labels[0] === labels[1]) {
      labels[0] = "Speaker1";
      labels[1] = "Speaker2";
    }
    return {
      target,
      seed: dialogue.dialogueId,
      speakers: dialogue.speakers.map((speaker, index) => ({ id: speaker.id, label: labels[index], gender: speaker.gender })),
      lines: dialogue.turns.filter((turn) => ttsText(turn.text).length > 0).map((turn) => ({ id: turn.id, text: turn.text, speaker: turn.speakerId })),
    };
  }
  if (isReeTalkContent(content)) throw new Error("ReeTalk dialogues have no story / گفت‌وگوهای ReeTalk داستان ندارند");
  const lines = storyTimingLines(content)
    .filter((line) => ttsText(line.text).length > 0)
    .map((line) => ({ id: line.id, text: line.text, speaker: "narrator", page: line.pageIndex }));
  if (lines.length === 0) throw new Error("this song has no story text yet / این آهنگ هنوز متن داستان ندارد");
  return { target, seed: content.songId, speakers: [{ id: "narrator", label: "Narrator", gender: "woman" }], lines };
}

/** Summary for the generate dialog. Sends nothing anywhere. */
export function planForProject(projectId: string, target: "dialogue" | "story"): TtsPlan {
  const content = readProjectContent(loadProject(projectId));
  const script = scriptOf(content, target);
  const media = readMedia(projectId)?.media ?? null;
  const characters = script.lines.reduce((sum, line) => sum + ttsText(line.text).length, 0);
  const existingMarks =
    target === "dialogue"
      ? readMarks(projectId).filter((mark) => mark.startMs !== null).length
      : readStoryMarks(projectId, media).filter((mark) => mark.startMs !== null).length;
  const names = isReeTalkContent(content) ? new Map(content.speakers.map((speaker) => [speaker.id, speaker.name])) : null;
  return {
    target,
    speakers: script.speakers.map((speaker) => ({ id: speaker.id, name: names?.get(speaker.id) ?? speaker.label, gender: speaker.gender })),
    voices: defaultVoices(script),
    lines: script.lines.length,
    characters,
    requests: { together: ttsRequestCount(script.lines, "together"), "per-line": ttsRequestCount(script.lines, "per-line") },
    estimatedSeconds: estimateSeconds(characters, script.lines.length),
    replaces: target === "dialogue" ? !!media : !!media?.storyAudioSha256,
    existingMarks,
  };
}

/** Voices the studio would choose for this project (the dialog shows and lets the operator change them). */
export function defaultVoices(script: TtsScript): Record<string, TtsVoiceName> {
  if (script.target === "story") return { narrator: narratorVoice(script.seed) };
  const picks = autoVoices(
    script.seed,
    script.speakers.map((speaker) => speaker.gender),
  );
  return Object.fromEntries(script.speakers.map((speaker, index) => [speaker.id, picks[index]]));
}

function checkVoices(script: TtsScript, voices: Record<string, TtsVoiceName>): Record<string, TtsVoiceName> {
  const fallback = defaultVoices(script);
  const out: Record<string, TtsVoiceName> = {};
  for (const speaker of script.speakers) {
    const chosen = voices[speaker.id];
    out[speaker.id] = isTtsVoice(chosen) ? chosen : fallback[speaker.id];
  }
  const used = Object.values(out);
  if (script.target === "dialogue" && new Set(used).size !== used.length) {
    throw new Error("the two speakers need two different voices / دو گوینده باید دو صدای متفاوت داشته باشند");
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Generation                                                           */
/* ------------------------------------------------------------------ */

export interface GeneratedAudio {
  mp3: Buffer;
  durationMs: number;
  marks: { lineId: string; startMs: number; endMs: number }[] | null;
  requests: number;
  cached: number;
  keySlots: number[];
  keySwitches: number;
}

/** Gap inserted between two "together" chunks. */
const CHUNK_GAP_MS = 500;

export async function synthesize(
  script: TtsScript,
  input: TtsGenerateInput,
  keys: KeyRing | string,
  model: TtsModelId,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
): Promise<GeneratedAudio> {
  const voices = checkVoices(script, input.voices);
  const style = paceStyle(input.pace);
  const state = { options: { ...DEFAULT_REQUEST_OPTIONS } };
  const ring = typeof keys === "string" ? KeyRing.single(keys) : keys;
  let keySlot: number | undefined;
  const labelOf = new Map(script.speakers.map((speaker) => [speaker.id, speaker.label]));
  const speakerVoices: SpeakerVoice[] = script.speakers.map((speaker) => ({ speaker: speaker.label, voice: voices[speaker.id] }));

  type Job = { lineId: string; page?: number; build: (options: RequestOptions) => JsonObject };
  const jobs: Job[] =
    input.mode === "per-line"
      ? script.lines.map((line) => ({
          lineId: line.id,
          page: line.page,
          build: (options) => singleSpeakerRequest(ttsText(line.text), voices[line.speaker], style, options),
        }))
      : chunkLines(script.lines).map((group) => ({
          lineId: group[0].id,
          build: (options) =>
            script.target === "dialogue"
              ? multiSpeakerRequest(
                  group.map((line) => ({ speaker: labelOf.get(line.speaker) ?? line.speaker, text: ttsText(line.text) })),
                  speakerVoices,
                  style,
                  options,
                )
              : singleSpeakerRequest(joinStoryLines(group), voices.narrator, style, options),
        }));

  let cached = 0;
  const clips: { lineId: string; page?: number; audio: PcmAudio }[] = [];
  onProgress({ phase: "prepare", done: 0, total: jobs.length });
  for (const [index, job] of jobs.entries()) {
    if (signal?.aborted) throw new Error("cancelled / لغو شد");
    const key0 = cacheKey(model, job.build(DEFAULT_REQUEST_OPTIONS));
    let audio = readCache(key0);
    if (audio) {
      cached += 1;
    } else {
      onProgress({ phase: "request", done: index, total: jobs.length, lineId: job.lineId, keySlot });
      audio = await generateWithRetry(
        transport,
        ring,
        model,
        job.build,
        state,
        {
          onKey: (slot) => {
            keySlot = slot;
          },
          onWait: (seconds) => onProgress({ phase: "wait", done: index, total: jobs.length, waitSeconds: seconds, lineId: job.lineId, keySlot }),
          onSwitch: (fromSlot, toSlot, reason) => {
            if (toSlot !== null) keySlot = toSlot;
            onProgress({ phase: "switch", done: index, total: jobs.length, lineId: job.lineId, fromSlot, keySlot: toSlot ?? undefined, reason });
          },
        },
        signal,
      );
      if (audio.samples.length === 0) throw new TtsError("Gemini returned empty audio / جمینی صدای خالی برگرداند", 502);
      writeCache(key0, audio);
    }
    clips.push({ lineId: job.lineId, page: job.page, audio });
    onProgress({ phase: "request", done: index + 1, total: jobs.length, lineId: job.lineId, keySlot });
  }

  onProgress({ phase: "encode", done: jobs.length, total: jobs.length });
  const sampleRate = clips[0]?.audio.sampleRate ?? TTS_SAMPLE_RATE;
  if (clips.some((clip) => clip.audio.sampleRate !== sampleRate)) throw new Error("Gemini returned mixed sample rates");

  let pcm: Int16Array;
  let marks: GeneratedAudio["marks"] = null;
  if (input.mode === "per-line") {
    const trimmed = clips.map((clip) => ({ ...clip, samples: trimSilence(clip.audio.samples, sampleRate) }));
    const layout = layoutClips(
      trimmed.map((clip) => ({ id: clip.lineId, samples: clip.samples.length, page: clip.page })),
      script.target,
      sampleRate,
    );
    pcm = joinClips(
      layout.clips.map((placed, index) => ({ offset: placed.offset, samples: trimmed[index].samples })),
      layout.totalSamples,
    );
    marks = layout.marks;
  } else {
    const gap = Math.round((sampleRate * CHUNK_GAP_MS) / 1000);
    let offset = 0;
    const placed = clips.map((clip, index) => {
      if (index > 0) offset += gap;
      const at = offset;
      offset += clip.audio.samples.length;
      return { offset: at, samples: clip.audio.samples };
    });
    pcm = joinClips(placed, offset);
  }
  const mp3 = encodeMp3({ samples: pcm, sampleRate, channels: 1 });
  const durationMs = Math.round(((pcm.length + MP3_ENCODER_DELAY) * 1000) / sampleRate);
  return { mp3, durationMs, marks, requests: jobs.length - cached, cached, keySlots: [...ring.used].sort((a, b) => a - b), keySwitches: ring.switches };
}

/** Story chunk text: lines in reading order, a blank line between pages. */
function joinStoryLines(lines: TtsLine[]): string {
  let out = "";
  lines.forEach((line, index) => {
    if (index > 0) out += lines[index - 1].page !== line.page ? "\n\n" : "\n";
    out += ttsText(line.text);
  });
  return out;
}

function tempMp3(buffer: Buffer): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-tts-"));
  const file = path.join(dir, "generated.mp3");
  fs.writeFileSync(file, buffer);
  return file;
}

/** Full flow for one project: generate, import as audio/story audio, write timings. */
export async function generateForProject(
  projectId: string,
  input: TtsGenerateInput,
  keys: KeyRing | string,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
  model: TtsModelId = ttsModel(),
): Promise<TtsGenerateResult> {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const script = scriptOf(content, input.target);
  if (input.target === "story" && !readMedia(projectId)?.media) {
    throw new Error("add the song audio before the story audio / اول صوت آهنگ را اضافه کنید");
  }
  pruneTtsCache();
  const voices = checkVoices(script, input.voices);
  const generated = await synthesize(script, { ...input, voices }, keys, model, transport, onProgress, signal);
  if (signal?.aborted) throw new Error("cancelled / لغو شد");

  onProgress({ phase: "save", done: 1, total: 1 });
  const file = tempMp3(generated.mp3);
  try {
    if (input.target === "dialogue") {
      const previous = readMedia(projectId)?.media ?? null;
      const { media } = importAudio(projectId, file, previous);
      const timed: MediaInfo = { ...media, durationMs: media.durationMs || generated.durationMs };
      saveMedia(projectId, timed, true);
      if (generated.marks) saveMarks(projectId, generated.marks, timed, content);
    } else {
      const media = readMedia(projectId)!.media;
      const updated = importStoryAudio(projectId, file, media);
      saveMedia(projectId, updated, false);
      if (generated.marks) saveStoryMarks(projectId, generated.marks);
    }
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
  audit(projectId, input.target === "dialogue" ? "tts-dialogue" : "tts-story", "operator", {
    model,
    mode: input.mode,
    pace: input.pace,
    voices,
    requests: generated.requests,
    cached: generated.cached,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    keySlots: generated.keySlots.map((slot) => slot + 1),
    keySwitches: generated.keySwitches,
  });
  flushNow();
  return {
    target: input.target,
    mode: input.mode,
    model,
    requests: generated.requests,
    cached: generated.cached,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    timed: generated.marks !== null,
    voices,
    keySlots: generated.keySlots,
    keySwitches: generated.keySwitches,
  };
}

/** Short sample for the voice list in Settings (cached, so each voice costs one request once). */
export async function voiceSample(
  voice: TtsVoiceName,
  keys: KeyRing | string,
  model: TtsModelId,
  transport: TtsTransport,
  signal?: AbortSignal,
): Promise<Buffer> {
  const text = "Hello! This is how I sound in Reedance Studio. Shall we practise a conversation together?";
  const build = (options: RequestOptions) => singleSpeakerRequest(text, voice, "", options);
  const key0 = cacheKey(model, build(DEFAULT_REQUEST_OPTIONS));
  let audio = readCache(key0);
  if (!audio) {
    audio = await generateWithRetry(transport, keys, model, build, { options: { ...DEFAULT_REQUEST_OPTIONS } }, {}, signal);
    writeCache(key0, audio);
  }
  return encodeMp3({ ...audio, samples: trimSilence(audio.samples, audio.sampleRate) });
}

/* ------------------------------------------------------------------ */
/* WAV → MP3 conversion of an existing project audio                    */
/* ------------------------------------------------------------------ */

/**
 * Re-encode the project's WAV (song/dialogue audio or story audio) as a
 * 128 kbps MP3. Existing timings are kept, shifted by the encoder delay so
 * they stay on the same sound.
 */
export function convertProjectWavToMp3(projectId: string, kind: "audio" | "story-audio"): Mp3ConvertResult {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media;
  if (!media) throw new Error("this project has no audio yet");
  const source = kind === "audio" ? media.audioPath : media.storyAudioPath;
  const extension = kind === "audio" ? media.extension : media.storyAudioExtension;
  if (!source || extension !== "wav") throw new Error("only a WAV file can be converted / فقط فایل WAV تبدیل می‌شود");
  const wav = fs.readFileSync(source);
  const audio = parseWav(wav);
  const mp3 = encodeMp3(audio);
  const shift = Math.round((MP3_ENCODER_DELAY * 1000) / audio.sampleRate);
  const frames = audio.samples.length / audio.channels;
  const durationMs = Math.round(((frames + MP3_ENCODER_DELAY) * 1000) / audio.sampleRate);
  const moved = <T extends { lineId: string; startMs: number | null; endMs: number | null }>(marks: T[]) =>
    marks
      .filter((mark) => mark.startMs !== null)
      .map((mark) => ({
        lineId: mark.lineId,
        startMs: Math.min(durationMs - 1, (mark.startMs as number) + shift),
        endMs: mark.endMs === null ? null : Math.min(durationMs, mark.endMs + shift),
      }))
      .map((mark) => ({ ...mark, endMs: mark.endMs !== null && mark.endMs <= mark.startMs ? null : mark.endMs }));
  const file = tempMp3(mp3);
  let kept = 0;
  try {
    if (kind === "audio") {
      const previousMarks = moved(readMarks(projectId));
      const { media: imported } = importAudio(projectId, file, media);
      const updated = { ...imported, durationMs: imported.durationMs || durationMs };
      saveMedia(projectId, updated, true);
      const valid = previousMarks.filter((mark) => mark.startMs < durationMs);
      if (valid.length > 0) saveMarks(projectId, valid, updated, content);
      kept = valid.length;
    } else {
      const previousMarks = moved(readStoryMarks(projectId, media));
      const story = importStoryAudio(projectId, file, media);
      const updated = { ...story, storyAudioDurationMs: story.storyAudioDurationMs || durationMs };
      saveMedia(projectId, updated, false);
      if (previousMarks.length > 0) saveStoryMarks(projectId, previousMarks);
      kept = previousMarks.length;
    }
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  }
  audit(projectId, "audio-wav-to-mp3", "operator", { kind, beforeBytes: wav.length, afterBytes: mp3.length, keptMarks: kept });
  flushNow();
  return { kind, beforeBytes: wav.length, afterBytes: mp3.length, durationMs, keptMarks: kept };
}

/* ------------------------------------------------------------------ */
/* Song class (1.0.46): one teacher and one model recording             */
/* ------------------------------------------------------------------ */

const CLASS_STYLE = {
  teacher: "as a warm, encouraging Persian language teacher speaking clearly at a calm classroom pace, with a clear pause of about 0.7 seconds between lines",
  model: "with natural, clear native pronunciation, with a clear pause of about 0.7 seconds between lines",
  slow: "speaking slowly and very clearly for language learners, with a clear pause of about 0.7 seconds between lines",
} as const;

function classGenders(cls: SongClass): Record<ClassVoiceSlot, TtsGender> {
  const model = cls.voices?.model === "man" ? "man" : "woman";
  return { teacher: cls.voices?.teacher === "man" ? "man" : "woman", modelA: model, modelB: model === "man" ? "woman" : "man" };
}

/** Automatic voices for a class: stable per song, never the same voice twice. */
export function classAutoVoices(content: DraftContent): Record<ClassVoiceSlot, TtsVoiceName> {
  const genders = classGenders(content.class!);
  const [teacher, modelA, modelB] = autoVoices(`class:${content.songId}`, [genders.teacher, genders.modelA, genders.modelB]);
  return { teacher, modelA, modelB };
}

function classVoices(content: DraftContent, chosen: Partial<Record<ClassVoiceSlot, TtsVoiceName>>): Record<ClassVoiceSlot, TtsVoiceName> {
  const auto = classAutoVoices(content);
  const out = { ...auto };
  for (const slot of ["teacher", "modelA", "modelB"] as const) {
    const voice = chosen[slot];
    if (voice !== undefined) {
      if (!isTtsVoice(voice)) throw new Error(`unknown voice ${String(voice)}`);
      out[slot] = voice;
    }
  }
  return out;
}

interface ClassJob {
  chunk: ClassChunk;
  segments: ClassSegment[];
  build: (options: RequestOptions) => JsonObject;
}

/**
 * The model track in one request. Every segment is its own part with its own
 * style (slow repeat items slowly, the rest at a natural pace) and, with a
 * second speaker, its speaker label. Fallback (an API that rejects per-part
 * metadata): one transcript whose slow lines carry a [slow] tag the prompt
 * explains and forbids reading aloud.
 */
export function classModelRequest(
  segments: readonly ClassSegment[],
  voices: Record<ClassVoiceSlot, TtsVoiceName>,
  twoSpeakers: boolean,
  options: RequestOptions = DEFAULT_REQUEST_OPTIONS,
): JsonObject {
  const label = (segment: ClassSegment): string => (segment.speaker === "b" ? "B" : "A");
  const speechConfig: JsonObject = twoSpeakers
    ? {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: "A", voiceConfig: { prebuiltVoiceConfig: { voiceName: voices.modelA } } },
            { speaker: "B", voiceConfig: { prebuiltVoiceConfig: { voiceName: voices.modelB } } },
          ],
        },
      }
    : { voiceConfig: options.singleVoiceForm === "voice" ? { voice: voices.modelA } : { prebuiltVoiceConfig: { voiceName: voices.modelA } } };
  const parts: JsonObject[] =
    options.turnForm === "parts"
      ? segments.map((segment) => {
          const part: JsonObject = { text: ttsText(segment.text) };
          part.speech_metadata = metadata(segment.slow ? CLASS_STYLE.slow : CLASS_STYLE.model, twoSpeakers ? label(segment) : undefined);
          return part;
        })
      : [
          {
            text:
              `Read the following lines one by one ${CLASS_STYLE.model}. ` +
              "Lines that start with [slow] are spoken slowly and very clearly for language learners; never say the tag [slow] itself." +
              (twoSpeakers ? " A and B are the two speakers." : "") +
              "\n" +
              segments.map((segment) => `${twoSpeakers ? `${label(segment)}: ` : ""}${segment.slow ? "[slow] " : ""}${ttsText(segment.text)}`).join("\n"),
          },
        ];
  return { contents: [{ role: "user", parts }], generationConfig: generationConfig(speechConfig, options) };
}

/** One job per track (classChunks gives exactly one chunk): the whole track is one Gemini request. */
function classJobs(cls: SongClass, track: ClassTrack, voices: Record<ClassVoiceSlot, TtsVoiceName>): ClassJob[] {
  const byId = new Map((cls.segments ?? []).map((segment) => [segment.id, segment]));
  return classChunks(cls, track).map((chunk) => {
    const segments = chunk.ids.map((id) => byId.get(id)!).filter(Boolean);
    const build = (options: RequestOptions): JsonObject =>
      track === "teacher"
        ? singleSpeakerRequest(segments.map((segment) => ttsText(segment.text)).join("\n\n"), voices.teacher, CLASS_STYLE.teacher, options)
        : classModelRequest(segments, voices, chunk.twoSpeakers, options);
    return { chunk, segments, build };
  });
}

export function classPlanForProject(
  projectId: string,
  track: ClassTrack,
  stored: Partial<Record<ClassVoiceSlot, TtsVoiceName>> = {},
  model: TtsModelId = ttsModel(),
): ClassTtsPlan {
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content) || !content.class) throw new Error("this project has no class / این پروژه کلاس ندارد");
  const voices = classVoices(content, stored);
  const jobs = classJobs(content.class, track, voices);
  const characters = jobs.reduce((sum, job) => sum + job.chunk.chars, 0);
  const cachedRequests = jobs.filter((job) => readCache(cacheKey(model, job.build(DEFAULT_REQUEST_OPTIONS))) !== null).length;
  const segments = jobs.reduce((sum, job) => sum + job.segments.length, 0);
  const genders = classGenders(content.class);
  const twoSpeakers = jobs.some((job) => job.chunk.twoSpeakers);
  return {
    track,
    segments,
    characters,
    requests: jobs.length,
    cachedRequests,
    estimatedSeconds: classExpectedSeconds(track, characters, segments),
    voices: track === "teacher" ? { teacher: voices.teacher } : twoSpeakers ? { modelA: voices.modelA, modelB: voices.modelB } : { modelA: voices.modelA },
    genders: track === "teacher" ? { teacher: genders.teacher } : twoSpeakers ? { modelA: genders.modelA, modelB: genders.modelB } : { modelA: genders.modelA },
    twoSpeakers,
    replaces: false,
  };
}

/** Rough spoken length of a track: what the plan shows and what a cut-short reply is measured against. */
export function classExpectedSeconds(track: ClassTrack, characters: number, segments: number): number {
  return Math.round(characters / (track === "teacher" ? 13 : 10) + segments * 0.7);
}

/** One request carries a whole track (10+ minutes of speech), so it may take far longer than a line. */
export const CLASS_REQUEST_TIMEOUT_MS = 900_000;

/** A reply under this share of the expected length most likely stopped early (Gemini's output cap). */
export const CLASS_SHORT_RATIO = 0.5;

export interface GeneratedClassTrack {
  mp3: Buffer;
  durationMs: number;
  /** First timings from the pauses, by segment id (relative to the final MP3). */
  pieces: Map<string, { startMs: number; endMs: number; confidence: number }>;
  order: string[];
  requests: number;
  cached: number;
  keySlots: number[];
  keySwitches: number;
  /** The reply is far shorter than the text needs: probably cut off; the last segments may be missing. */
  suspectShort: boolean;
}

/** Generate one class track: a single request (cached), first timings from the pauses; Whisper refines them. */
export async function synthesizeClassTrack(
  cls: SongClass,
  track: ClassTrack,
  voices: Record<ClassVoiceSlot, TtsVoiceName>,
  keys: KeyRing | string,
  model: TtsModelId,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
): Promise<GeneratedClassTrack> {
  const jobs = classJobs(cls, track, voices);
  if (jobs.length === 0) throw new Error(`the class has no ${track} segments / کلاس تکه‌ای برای این صدا ندارد`);
  const ring = typeof keys === "string" ? KeyRing.single(keys) : keys;
  const state = { options: { ...DEFAULT_REQUEST_OPTIONS } };
  let keySlot: number | undefined;
  let cached = 0;
  const clips: { job: ClassJob; audio: PcmAudio }[] = [];
  onProgress({ phase: "prepare", done: 0, total: jobs.length });
  for (const [index, job] of jobs.entries()) {
    if (signal?.aborted) throw new Error("cancelled / لغو شد");
    const key0 = cacheKey(model, job.build(DEFAULT_REQUEST_OPTIONS));
    let audio = readCache(key0);
    if (audio) cached += 1;
    else {
      onProgress({ phase: "request", done: index, total: jobs.length, lineId: job.segments[0]?.id, keySlot });
      audio = await generateWithRetry(
        transport,
        ring,
        model,
        job.build,
        state,
        {
          onKey: (slot) => {
            keySlot = slot;
          },
          onWait: (seconds) => onProgress({ phase: "wait", done: index, total: jobs.length, waitSeconds: seconds, lineId: job.segments[0]?.id, keySlot }),
          onSwitch: (fromSlot, toSlot, reason) => {
            if (toSlot !== null) keySlot = toSlot;
            onProgress({ phase: "switch", done: index, total: jobs.length, lineId: job.segments[0]?.id, fromSlot, keySlot: toSlot ?? undefined, reason });
          },
        },
        signal,
        CLASS_REQUEST_TIMEOUT_MS,
      );
      if (audio.samples.length === 0) throw new TtsError("Gemini returned empty audio / جمینی صدای خالی برگرداند", 502);
      writeCache(key0, audio);
    }
    clips.push({ job, audio });
    onProgress({ phase: "request", done: index + 1, total: jobs.length, lineId: job.segments[0]?.id, keySlot });
  }
  onProgress({ phase: "encode", done: jobs.length, total: jobs.length });
  const sampleRate = clips[0].audio.sampleRate;
  if (clips.some((clip) => clip.audio.sampleRate !== sampleRate)) throw new Error("Gemini returned mixed sample rates");
  const gap = Math.round((sampleRate * CLASS_CHUNK_GAP_MS) / 1000);
  const lead = Math.round((sampleRate * TTS_GAPS.leadIn) / 1000);
  let offset = lead;
  const placed: { offset: number; samples: Int16Array }[] = [];
  const pieces = new Map<string, { startMs: number; endMs: number; confidence: number }>();
  const delayMs = (MP3_ENCODER_DELAY * 1000) / sampleRate;
  for (const [index, clip] of clips.entries()) {
    if (index > 0) offset += gap;
    const samples = trimSilence(clip.audio.samples, sampleRate);
    placed.push({ offset, samples });
    const baseMs = (offset * 1000) / sampleRate + delayMs;
    const split = splitBySilence(
      energyEnvelope(samples, sampleRate),
      clip.job.segments.map((segment) => [...segment.text.trim()].length),
    );
    split.forEach((piece, pieceIndex) => {
      const segment = clip.job.segments[pieceIndex];
      if (segment)
        pieces.set(segment.id, { startMs: Math.round(baseMs + piece.startMs), endMs: Math.round(baseMs + piece.endMs), confidence: piece.confidence });
    });
    offset += samples.length;
  }
  const total = offset + Math.round((sampleRate * TTS_GAPS.tail) / 1000);
  const pcm = joinClips(placed, total);
  const mp3 = encodeMp3({ samples: pcm, sampleRate, channels: 1 }, CLASS_MP3_KBPS);
  const durationMs = Math.round(((pcm.length + MP3_ENCODER_DELAY) * 1000) / sampleRate);
  const storeKeys = classSegmentKeys(cls);
  const order = jobs.flatMap((job) => job.segments.map((segment) => storeKeys.get(segment.id)!));
  const voicedMs = placed.reduce((sum, clip) => sum + (clip.samples.length * 1000) / sampleRate, 0);
  const expected = jobs.reduce((sum, job) => sum + classExpectedSeconds(track, job.chunk.chars, job.segments.length), 0);
  const suspectShort = voicedMs < expected * 1000 * CLASS_SHORT_RATIO;
  return {
    mp3,
    durationMs,
    pieces,
    order,
    requests: jobs.length - cached,
    cached,
    keySlots: [...ring.used].sort((a, b) => a - b),
    keySwitches: ring.switches,
    suspectShort,
  };
}

/** Full flow: generate, store in the class store, write the first timings (manual/confirmed ones are kept). */
export async function generateClassForProject(
  projectId: string,
  input: ClassTtsInput,
  keys: KeyRing | string,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
  model: TtsModelId = ttsModel(),
): Promise<ClassTtsResult> {
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content) || !content.class) throw new Error("this project has no class / این پروژه کلاس ندارد");
  const cls = content.class;
  pruneTtsCache();
  const voices = classVoices(content, input.voices);
  const generated = await synthesizeClassTrack(cls, input.track, voices, keys, model, transport, onProgress, signal);
  if (signal?.aborted) throw new Error("cancelled / لغو شد");
  onProgress({ phase: "save", done: 1, total: 1 });
  const usedVoices: Partial<Record<ClassVoiceSlot, TtsVoiceName>> =
    input.track === "teacher" ? { teacher: voices.teacher } : { modelA: voices.modelA, modelB: voices.modelB };
  const entry = storeClassAudio(generated.mp3, `${CLASS_TRACK_FILE[input.track]}.mp3`, "tts", {
    durationMs: generated.durationMs,
    order: generated.order,
    voices: usedVoices,
  });
  const byId = new Map(cls.segments.map((segment) => [segment.id, segment]));
  const storeKeys = classSegmentKeys(cls);
  const timings: Record<string, StoredClassTiming> = {};
  let low = 0;
  for (const [segmentId, piece] of generated.pieces) {
    const segment = byId.get(segmentId);
    if (!segment) continue;
    timings[storeKeys.get(segment.id)!] = { startMs: piece.startMs, endMs: piece.endMs, source: "tts", confidence: piece.confidence };
    if (piece.confidence < CLASS_LOW_CONFIDENCE) low += 1;
  }
  setClassTrack(projectId, input.track, entry, timings);
  // A new recording replaces every old timing of the track, also manual ones: they were measured on other audio.
  setClassVoices(projectId, { ...readClassStore(projectId).voices, ...input.voices });
  audit(projectId, `tts-class-${input.track}`, "operator", {
    model,
    voices: usedVoices,
    requests: generated.requests,
    cached: generated.cached,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    keySlots: generated.keySlots.map((slot) => slot + 1),
    keySwitches: generated.keySwitches,
    suspectShort: generated.suspectShort,
  });
  flushNow();
  return {
    track: input.track,
    model,
    requests: generated.requests,
    cached: generated.cached,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    timed: generated.pieces.size,
    lowConfidence: low,
    voices: usedVoices,
    keySlots: generated.keySlots,
    keySwitches: generated.keySwitches,
    suspectShort: generated.suspectShort,
  };
}

/* ------------------------------------------------------------------ */
/* Teacher voices (1.0.48): every box script in ONE request             */
/* ------------------------------------------------------------------ */

const VOICES_STYLE =
  "as a warm, friendly Persian language teacher explaining one point at a time at a calm, clear pace; English words and examples are pronounced naturally. " +
  "The text has several sections separated by blank lines: leave a clear silence of about two seconds between two sections";

function voicesGender(content: DraftContent): TtsGender {
  return content.voices?.teacher?.gender === "man" ? "man" : "woman";
}

/** Automatic teacher voice: stable per song and gender. */
export function voicesAutoVoice(content: DraftContent): TtsVoiceName {
  return autoVoices(`voices:${content.songId}`, [voicesGender(content)])[0];
}

function voicesVoice(content: DraftContent, chosen: TtsVoiceName | undefined): TtsVoiceName {
  if (chosen === undefined) return voicesAutoVoice(content);
  if (!isTtsVoice(chosen)) throw new Error(`unknown voice ${String(chosen)}`);
  return chosen;
}

/** The single request: all scripts in box order, a blank line between boxes. */
export function voicesRequest(scripts: readonly string[], voice: TtsVoiceName, options: RequestOptions = DEFAULT_REQUEST_OPTIONS): JsonObject {
  return singleSpeakerRequest(scripts.map((text) => ttsText(text)).join("\n\n"), voice, VOICES_STYLE, options);
}

/** Rough spoken length: 13 Persian characters a second plus the two-second pauses. */
export function voicesExpectedSeconds(characters: number, boxes: number): number {
  return Math.round(characters / 13 + Math.max(0, boxes - 1) * 2);
}

function voicesScripts(content: DraftContent): { ids: string[]; scripts: string[]; missing: string[] } {
  const boxes = voiceScriptBoxes(content.voices);
  return { ids: boxes.map((box) => box.id), scripts: boxes.map((box) => box.text), missing: boxes.filter((box) => !box.text).map((box) => box.id) };
}

export function voicesPlanForProject(projectId: string, chosen?: TtsVoiceName, model: TtsModelId = ttsModel()): VoicesTtsPlan {
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content) || !content.voices) throw new Error("this project has no voices / این پروژه ویس ندارد");
  const voice = voicesVoice(content, chosen ?? readVoicesStore(projectId).voice);
  const { ids, scripts, missing } = voicesScripts(content);
  const characters = scripts.reduce((sum, text) => sum + [...text].length + 2, 0);
  const cached = missing.length === 0 && readCache(cacheKey(model, voicesRequest(scripts, voice))) !== null;
  const doc = readVoicesStore(projectId);
  return {
    boxes: ids.length,
    characters,
    requests: 1,
    cachedRequests: cached ? 1 : 0,
    estimatedSeconds: voicesExpectedSeconds(characters, ids.length),
    gender: voicesGender(content),
    voice,
    missingScripts: missing,
    replaces: !!doc.source || Object.keys(doc.files).length > 0,
  };
}

export interface GeneratedVoices {
  /** The whole recording (lead-in + every box + tail), MP3. */
  mp3: Buffer;
  durationMs: number;
  /** Per box: its own MP3, cut at the pauses, and where it sits in the whole recording. */
  boxes: { boxId: string; mp3: Buffer; durationMs: number; startMs: number; endMs: number; confidence: number }[];
  cached: boolean;
  keySlots: number[];
  keySwitches: number;
  suspectShort: boolean;
}

/** One box slice → its own MP3 (mono, 64 kbps; the source sample rate). */
export function encodeVoiceSlice(samples: Int16Array, sampleRate: number): { mp3: Buffer; durationMs: number } {
  const mp3 = encodeMp3({ samples, sampleRate, channels: 1 }, CLASS_MP3_KBPS);
  return { mp3, durationMs: Math.max(1, Math.round(((samples.length + MP3_ENCODER_DELAY) * 1000) / sampleRate)) };
}

/** Generate every box voice with a single request (cached), cut at the two-second pauses. */
export async function synthesizeVoices(
  ids: readonly string[],
  scripts: readonly string[],
  voice: TtsVoiceName,
  keys: KeyRing | string,
  model: TtsModelId,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
): Promise<GeneratedVoices> {
  if (ids.length === 0) throw new Error("the voices have no boxes / ویس‌ها باکسی ندارند");
  const empty = ids.filter((_, index) => !scripts[index]?.trim());
  if (empty.length) throw new Error(`write scriptFa for ${empty.join(", ")} first / اول متن معلم (scriptFa) را برای ${empty.join("، ")} بنویسید`);
  const ring = typeof keys === "string" ? KeyRing.single(keys) : keys;
  const state = { options: { ...DEFAULT_REQUEST_OPTIONS } };
  const build = (options: RequestOptions): JsonObject => voicesRequest(scripts, voice, options);
  const key0 = cacheKey(model, build(DEFAULT_REQUEST_OPTIONS));
  onProgress({ phase: "prepare", done: 0, total: 1 });
  let keySlot: number | undefined;
  let audio = readCache(key0);
  const cached = audio !== null;
  if (!audio) {
    onProgress({ phase: "request", done: 0, total: 1, lineId: ids[0], keySlot });
    audio = await generateWithRetry(
      transport,
      ring,
      model,
      build,
      state,
      {
        onKey: (slot) => {
          keySlot = slot;
        },
        onWait: (seconds) => onProgress({ phase: "wait", done: 0, total: 1, waitSeconds: seconds, lineId: ids[0], keySlot }),
        onSwitch: (fromSlot, toSlot, reason) => {
          if (toSlot !== null) keySlot = toSlot;
          onProgress({ phase: "switch", done: 0, total: 1, lineId: ids[0], fromSlot, keySlot: toSlot ?? undefined, reason });
        },
      },
      signal,
      CLASS_REQUEST_TIMEOUT_MS,
    );
    if (audio.samples.length === 0) throw new TtsError("Gemini returned empty audio / جمینی صدای خالی برگرداند", 502);
    writeCache(key0, audio);
  }
  if (signal?.aborted) throw new Error("cancelled / لغو شد");
  onProgress({ phase: "request", done: 1, total: 1, lineId: ids[0], keySlot });
  onProgress({ phase: "encode", done: 1, total: 1 });
  const sampleRate = audio.sampleRate;
  const samples = trimSilence(audio.samples, sampleRate);
  const lead = Math.round((sampleRate * TTS_GAPS.leadIn) / 1000);
  const tail = Math.round((sampleRate * TTS_GAPS.tail) / 1000);
  const pcm = joinClips([{ offset: lead, samples }], lead + samples.length + tail);
  const mp3 = encodeMp3({ samples: pcm, sampleRate, channels: 1 }, CLASS_MP3_KBPS);
  const durationMs = Math.round(((pcm.length + MP3_ENCODER_DELAY) * 1000) / sampleRate);
  // Bounds on the whole recording's timeline (the MP3 shifts everything by the encoder delay).
  const delayMs = Math.round((MP3_ENCODER_DELAY * 1000) / sampleRate);
  const bounds = voiceBoundsFromEnvelope(
    ids,
    energyEnvelope(pcm, sampleRate),
    scripts.map((text) => [...text.trim()].length),
    durationMs,
    undefined,
    delayMs,
  );
  const boxes = bounds.map((bound) => {
    const from = Math.max(0, Math.round(((bound.startMs - delayMs) * sampleRate) / 1000));
    const to = Math.min(pcm.length, Math.round(((bound.endMs - delayMs) * sampleRate) / 1000));
    const slice = encodeVoiceSlice(pcm.subarray(from, Math.max(from + 1, to)), sampleRate);
    return {
      boxId: bound.boxId,
      mp3: slice.mp3,
      durationMs: slice.durationMs,
      startMs: bound.startMs,
      endMs: bound.endMs,
      confidence: bound.confidence ?? 0.4,
    };
  });
  const characters = scripts.reduce((sum, text) => sum + [...text.trim()].length, 0);
  const suspectShort = (samples.length * 1000) / sampleRate < voicesExpectedSeconds(characters, ids.length) * 1000 * CLASS_SHORT_RATIO;
  return { mp3, durationMs, boxes, cached, keySlots: [...ring.used].sort((a, b) => a - b), keySwitches: ring.switches, suspectShort };
}

/** Full flow: generate, keep the whole recording and its bounds, store one file per box. */
export async function generateVoicesForProject(
  projectId: string,
  input: VoicesTtsInput,
  keys: KeyRing | string,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
  model: TtsModelId = ttsModel(),
): Promise<VoicesTtsResult> {
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content) || !content.voices) throw new Error("this project has no voices / این پروژه ویس ندارد");
  pruneTtsCache();
  const voice = voicesVoice(content, input.voice);
  const { ids, scripts } = voicesScripts(content);
  const generated = await synthesizeVoices(ids, scripts, voice, keys, model, transport, onProgress, signal);
  if (signal?.aborted) throw new Error("cancelled / لغو شد");
  onProgress({ phase: "save", done: 1, total: 1 });
  const keysByBox = Object.fromEntries((content.voices.boxes ?? []).map((box) => [box.id, scriptKey(box.scriptFa)]));
  const source = storeVoiceAsset(generated.mp3, "Gemini TTS · voices.mp3", generated.durationMs);
  const bounds: Record<string, VoiceBound> = {};
  for (const box of generated.boxes) bounds[box.boxId] = { startMs: box.startMs, endMs: box.endMs, source: "tts", confidence: box.confidence };
  // A new recording replaces every old bound, also confirmed ones: they were measured on other audio.
  setVoiceSource(
    projectId,
    { ...source, origin: "tts", voice, order: ids, scriptKeys: keysByBox, ...(generated.suspectShort ? { suspectShort: true } : {}) },
    {},
  );
  saveVoiceBounds(
    projectId,
    generated.boxes.map((box) => ({ boxId: box.boxId, ...bounds[box.boxId] })),
    true,
  );
  for (const box of generated.boxes) {
    const asset = storeVoiceAsset(box.mp3, `voice-${box.boxId}.mp3`, box.durationMs);
    setVoiceBoxFile(projectId, box.boxId, {
      ...asset,
      origin: "cut",
      cutFrom: { sourceSha: source.sha256, startMs: box.startMs, endMs: box.endMs },
      scriptKey: keysByBox[box.boxId],
    });
  }
  setVoicesVoice(projectId, input.voice ?? readVoicesStore(projectId).voice ?? null);
  const low = generated.boxes.filter((box) => box.confidence < VOICE_LOW_CONFIDENCE).length;
  audit(projectId, "tts-voices", "operator", {
    model,
    voice,
    requests: generated.cached ? 0 : 1,
    cached: generated.cached,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    boxes: generated.boxes.length,
    lowConfidence: low,
    keySlots: generated.keySlots.map((slot) => slot + 1),
    keySwitches: generated.keySwitches,
    suspectShort: generated.suspectShort,
  });
  flushNow();
  return {
    model,
    requests: generated.cached ? 0 : 1,
    cached: generated.cached ? 1 : 0,
    durationMs: generated.durationMs,
    bytes: generated.mp3.length,
    voice,
    boxes: generated.boxes.length,
    lowConfidence: low,
    keySlots: generated.keySlots,
    keySwitches: generated.keySwitches,
    suspectShort: generated.suspectShort,
  };
}
