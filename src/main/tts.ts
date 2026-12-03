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
 * The electron-specific key storage lives in `ttsKey.ts`, so this module runs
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
  type Mp3ConvertResult,
  type TtsGenerateInput,
  type TtsGenerateResult,
  type TtsLine,
  type TtsModelId,
  type TtsPlan,
  type TtsProgressEvent,
  type TtsTestResult,
  type TtsVoiceName,
} from "../shared/tts";
import { storyTimingLines } from "../shared/storyTiming";
import { isReeTalkContent, type MediaInfo, type ProjectContent, type ReetalkDraft } from "../shared/types";
import { audit, flushNow, getSetting, setSetting } from "./db";
import { importAudio, importStoryAudio } from "./media";
import { studioRoot, writeFileAtomic } from "./paths";
import { loadProject, readMarks, readMedia, readProjectContent, readStoryMarks, saveMarks, saveMedia, saveStoryMarks } from "./projects";
import { sha256Hex } from "./util";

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

type JsonObject = Record<string, unknown>;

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
            text:
              (style ? `Read this conversation ${style}:\n` : "") +
              turns.map((turn) => `${turn.speaker}: ${turn.text}`).join("\n"),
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
    throw new TtsError(
      `Gemini returned no audio${candidate?.finishReason ? ` (${candidate.finishReason})` : ""} / جمینی صدایی برنگرداند`,
      502,
      true,
    );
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
  return details.some((detail) =>
    ((detail.violations as JsonObject[] | undefined) ?? []).some((violation) =>
      /PerDay/i.test(String(violation.quotaId ?? "")),
    ),
  );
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
    return new TtsError(
      `The key has no access to this model (${status}) / این کلید به این مدل دسترسی ندارد — ${raw}`,
      status,
    );
  }
  if (status === 404) return new TtsError(`Model not found for this key / این مدل برای این کلید پیدا نشد — ${raw}`, 404);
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

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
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

async function postGenerate(
  transport: TtsTransport,
  key: string,
  model: TtsModelId,
  body: JsonObject,
  signal?: AbortSignal,
): Promise<PcmAudio> {
  const timeout = AbortSignal.timeout(240_000);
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
  return audioFromResponse(json);
}

/** A 400 caused by one of the newer request fields — retried once with the older form. */
function unknownField(error: unknown): string | null {
  if (!(error instanceof TtsError) || error.status !== 400) return null;
  const match = /(response_?format|speech_?metadata|voice_?config|"voice"|voice\b)/i.exec(error.message);
  return /unknown name|invalid json payload|cannot find field|unknown field/i.test(error.message) && match ? match[1] : null;
}

/**
 * POST with retries: rate limits wait the server's `retryDelay` (or a
 * backoff), server errors back off, an unknown-field 400 switches the request
 * to the older field form. Daily quota and key errors stop immediately.
 */
export async function generateWithRetry(
  transport: TtsTransport,
  key: string,
  model: TtsModelId,
  build: (options: RequestOptions) => JsonObject,
  state: { options: RequestOptions },
  onWait: (seconds: number) => void,
  signal?: AbortSignal,
): Promise<PcmAudio> {
  let attempt = 0;
  for (;;) {
    if (signal?.aborted) throw new Error("cancelled / لغو شد");
    try {
      return await postGenerate(transport, key, model, build(state.options), signal);
    } catch (error) {
      const field = unknownField(error);
      if (field) {
        const next = { ...state.options };
        if (/response/i.test(field) && next.rawPcm) next.rawPcm = false;
        else if (/metadata/i.test(field) && next.turnForm === "parts") next.turnForm = "transcript";
        else if (/voice/i.test(field) && next.singleVoiceForm === "voice") next.singleVoiceForm = "prebuilt";
        else throw error;
        state.options = next;
        continue;
      }
      if (!(error instanceof TtsError) || !error.retryable || attempt >= 6) throw error;
      attempt += 1;
      const seconds = Math.min(90, error.retryAfterSeconds ?? (error.status === 429 ? 20 * attempt : 4 * 2 ** (attempt - 1)));
      onWait(seconds);
      await transport.sleep(seconds * 1000, signal);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Connection test                                                      */
/* ------------------------------------------------------------------ */

/**
 * Check the key without spending speech quota: list the models the key can
 * use (models.list is free) and confirm the selected TTS model is among them.
 */
export async function testConnection(transport: TtsTransport, key: string, model: TtsModelId): Promise<TtsTestResult> {
  const started = Date.now();
  const names: string[] = [];
  let pageToken = "";
  try {
    for (let page = 0; page < 10; page += 1) {
      const response = await transport.fetch(
        `${GEMINI_BASE}/models?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
        { method: "GET", headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20_000) },
      );
      const json = parseJson(await response.text());
      if (!response.ok) {
        const error = errorFromResponse(response.status, json);
        return { ok: false, status: error.status, model, modelAvailable: false, ttsModels: [], latencyMs: Date.now() - started, message: error.message };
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
      ttsModels: [],
      latencyMs: Date.now() - started,
      message: `No connection to Google / اتصال به گوگل برقرار نشد — ${(error as Error).message}`,
    };
  }
  const ttsModels = names.filter((name) => /tts/i.test(name)).sort();
  const modelAvailable = names.includes(model);
  return {
    ok: modelAvailable,
    status: 200,
    model,
    modelAvailable,
    ttsModels,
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
      lines: dialogue.turns
        .filter((turn) => ttsText(turn.text).length > 0)
        .map((turn) => ({ id: turn.id, text: turn.text, speaker: turn.speakerId })),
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
  const picks = autoVoices(script.seed, script.speakers.map((speaker) => speaker.gender));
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
}

/** Gap inserted between two "together" chunks. */
const CHUNK_GAP_MS = 500;

export async function synthesize(
  script: TtsScript,
  input: TtsGenerateInput,
  key: string,
  model: TtsModelId,
  transport: TtsTransport,
  onProgress: (event: TtsProgressEvent) => void,
  signal?: AbortSignal,
): Promise<GeneratedAudio> {
  const voices = checkVoices(script, input.voices);
  const style = paceStyle(input.pace);
  const state = { options: { ...DEFAULT_REQUEST_OPTIONS } };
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
      onProgress({ phase: "request", done: index, total: jobs.length, lineId: job.lineId });
      audio = await generateWithRetry(
        transport,
        key,
        model,
        job.build,
        state,
        (seconds) => onProgress({ phase: "wait", done: index, total: jobs.length, waitSeconds: seconds, lineId: job.lineId }),
        signal,
      );
      if (audio.samples.length === 0) throw new TtsError("Gemini returned empty audio / جمینی صدای خالی برگرداند", 502);
      writeCache(key0, audio);
    }
    clips.push({ lineId: job.lineId, page: job.page, audio });
    onProgress({ phase: "request", done: index + 1, total: jobs.length, lineId: job.lineId });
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
  return { mp3, durationMs, marks, requests: jobs.length - cached, cached };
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
  key: string,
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
  const generated = await synthesize(script, { ...input, voices }, key, model, transport, onProgress, signal);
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
  };
}

/** Short sample for the voice list in Settings (cached, so each voice costs one request once). */
export async function voiceSample(
  voice: TtsVoiceName,
  key: string,
  model: TtsModelId,
  transport: TtsTransport,
  signal?: AbortSignal,
): Promise<Buffer> {
  const text = "Hello! This is how I sound in Reedance Studio. Shall we practise a conversation together?";
  const build = (options: RequestOptions) => singleSpeakerRequest(text, voice, "", options);
  const key0 = cacheKey(model, build(DEFAULT_REQUEST_OPTIONS));
  let audio = readCache(key0);
  if (!audio) {
    audio = await generateWithRetry(transport, key, model, build, { options: { ...DEFAULT_REQUEST_OPTIONS } }, () => undefined, signal);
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
