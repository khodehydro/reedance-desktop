import type { DraftContent, Issue } from "./types";
import type { TtsVoiceName } from "./tts";
import { scriptKey, voicesWarnings, type VoiceAudioExtension, type VoiceAudioMime } from "./songVoices";
import { splitBySilence } from "./classSplit";
import { ENVELOPE_HOP_MS } from "./autoSync";

/**
 * Studio-side voices state (1.0.48). Nothing here is part of the draft: the
 * draft (and a replaced JSON) holds only the box texts and scripts.
 *
 *  - `files[boxId]`: the audio of each box, the only thing the pack gets
 *    (`voice-<boxId>.<ext>`). Either uploaded for that box, or cut from the
 *    single recording.
 *  - `source`: the optional single recording (one Gemini request or one
 *    teacher recording) and `bounds[boxId]`: where each box starts and ends
 *    in it. Cutting turns source + bounds into `files`.
 */

export type VoiceBoundSource = "tts" | "silence" | "whisper" | "manual";

export interface VoiceBound {
  startMs: number;
  endMs: number;
  source: VoiceBoundSource;
  /** 0–1 (pause split, Whisper). */
  confidence?: number;
  /** The operator listened and accepted it, or moved it by hand. */
  confirmed?: boolean;
}

export const VOICE_LOW_CONFIDENCE = 0.6;

export interface VoiceAsset {
  /** File in the voices store: `<sha24>.<ext>`. */
  assetId: string;
  sha256: string;
  extension: VoiceAudioExtension;
  mimeType: VoiceAudioMime;
  durationMs: number;
  bytes: number;
  /** Original file name, or "Gemini TTS". */
  label: string;
  createdAt: string;
}

export interface VoiceSourceAudio extends VoiceAsset {
  /** tts = Gemini, import = a file, record = recorded in the Studio (1.0.49). */
  origin: "tts" | "import" | "record";
  /** Gemini voice (tts only). */
  voice?: TtsVoiceName;
  /** Box ids in recording order and their script fingerprints at generation time (tts). */
  order?: string[];
  scriptKeys?: Record<string, string>;
  /** The Gemini reply was far shorter than the text: probably cut off at the end. */
  suspectShort?: boolean;
}

export interface VoiceBoxFile extends VoiceAsset {
  /** upload = a file, cut = from the single recording, record = recorded in the Studio (1.0.49). */
  origin: "upload" | "cut" | "record";
  /** cut: the source and the range it came from (a later change of bounds asks for a new cut). */
  cutFrom?: { sourceSha: string; startMs: number; endMs: number };
  /** Script fingerprint the audio was made from (tts cut). */
  scriptKey?: string;
}

export interface VoicesStoreDoc {
  version: 1;
  /** Voice chosen for the next generation (null = automatic for the teacher gender). */
  voice?: TtsVoiceName;
  source?: VoiceSourceAudio;
  bounds: Record<string, VoiceBound>;
  files: Record<string, VoiceBoxFile>;
}

export function emptyVoicesStore(): VoicesStoreDoc {
  return { version: 1, bounds: {}, files: {} };
}

export const VOICE_ASSET_ID = /^[a-f0-9]{24}\.(mp3|m4a|wav)$/;
const BOX_ID = /^v-[1-6]$/;
const SOURCES: readonly VoiceBoundSource[] = ["tts", "silence", "whisper", "manual"];

export function normalizeBound(value: unknown): VoiceBound | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const startMs = Number(raw.startMs);
  const endMs = Number(raw.endMs);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) return null;
  const out: VoiceBound = {
    startMs: Math.round(startMs),
    endMs: Math.round(endMs),
    source: SOURCES.includes(raw.source as VoiceBoundSource) ? (raw.source as VoiceBoundSource) : "manual",
  };
  if (typeof raw.confidence === "number" && Number.isFinite(raw.confidence)) out.confidence = Math.max(0, Math.min(1, raw.confidence));
  if (raw.confirmed === true) out.confirmed = true;
  return out;
}

function normalizeAsset(value: unknown): VoiceAsset | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.assetId !== "string" || !VOICE_ASSET_ID.test(raw.assetId)) return null;
  if (typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(raw.sha256)) return null;
  const extension = raw.assetId.slice(raw.assetId.lastIndexOf(".") + 1) as VoiceAudioExtension;
  return {
    assetId: raw.assetId,
    sha256: raw.sha256,
    extension,
    mimeType: extension === "mp3" ? "audio/mpeg" : extension === "m4a" ? "audio/mp4" : "audio/wav",
    durationMs: Math.max(0, Math.round(Number(raw.durationMs) || 0)),
    bytes: Math.max(0, Math.round(Number(raw.bytes) || 0)),
    label: typeof raw.label === "string" ? raw.label.slice(0, 200) : "",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
  };
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) if (BOX_ID.test(key) && typeof item === "string") out[key] = item.slice(0, 64);
  return out;
}

export function normalizeVoicesStore(value: unknown): VoicesStoreDoc {
  const out = emptyVoicesStore();
  if (!value || typeof value !== "object") return out;
  const raw = value as Record<string, unknown>;
  if (typeof raw.voice === "string" && raw.voice) out.voice = raw.voice as TtsVoiceName;
  const source = normalizeAsset(raw.source);
  if (source) {
    const src = raw.source as Record<string, unknown>;
    out.source = {
      ...source,
      origin: src.origin === "tts" ? "tts" : src.origin === "record" ? "record" : "import",
      ...(typeof src.voice === "string" ? { voice: src.voice as TtsVoiceName } : {}),
      ...(Array.isArray(src.order) ? { order: src.order.filter((id): id is string => typeof id === "string" && BOX_ID.test(id)) } : {}),
      ...(stringRecord(src.scriptKeys) ? { scriptKeys: stringRecord(src.scriptKeys) } : {}),
      ...(src.suspectShort === true ? { suspectShort: true } : {}),
    };
  }
  if (raw.bounds && typeof raw.bounds === "object") {
    for (const [id, item] of Object.entries(raw.bounds as Record<string, unknown>)) {
      const bound = BOX_ID.test(id) ? normalizeBound(item) : null;
      if (bound) out.bounds[id] = bound;
    }
  }
  if (raw.files && typeof raw.files === "object") {
    for (const [id, item] of Object.entries(raw.files as Record<string, unknown>)) {
      const asset = BOX_ID.test(id) ? normalizeAsset(item) : null;
      if (!asset) continue;
      const file = item as Record<string, unknown>;
      const cut = file.cutFrom as Record<string, unknown> | undefined;
      out.files[id] = {
        ...asset,
        origin: file.origin === "cut" ? "cut" : file.origin === "record" ? "record" : "upload",
        ...(cut && typeof cut.sourceSha === "string" && Number.isFinite(Number(cut.startMs)) && Number.isFinite(Number(cut.endMs))
          ? { cutFrom: { sourceSha: cut.sourceSha, startMs: Math.round(Number(cut.startMs)), endMs: Math.round(Number(cut.endMs)) } }
          : {}),
        ...(typeof file.scriptKey === "string" ? { scriptKey: file.scriptKey.slice(0, 64) } : {}),
      };
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Readiness                                                            */
/* ------------------------------------------------------------------ */

export interface VoiceBoxStatus {
  id: string;
  file: VoiceBoxFile | null;
  bound: VoiceBound | null;
  /** The script changed after this voice was generated from it. */
  stale: boolean;
  /** Cut from the recording, but the boundaries (or the recording) changed since: cut again. */
  recut: boolean;
}

export interface VoicesReadiness {
  hasVoices: boolean;
  /** Settings → «انتشار ویس‌ها». */
  publish: boolean;
  boxes: VoiceBoxStatus[];
  totalMs: number;
  errors: Issue[];
  warnings: Issue[];
  /** Everything needed for the pack is there and valid. */
  complete: boolean;
  blockersFa: string[];
  blockersEn: string[];
  /** Not blocking, but worth a look before export. */
  noticesFa: string[];
  noticesEn: string[];
}

/** Durations by box id, from the box files. */
export function voiceDurations(doc: VoicesStoreDoc): Record<string, number> {
  return Object.fromEntries(Object.entries(doc.files).map(([id, file]) => [id, file.durationMs]));
}

/**
 * `errors` are the schema + V1–V12 issues of the draft voices (the main
 * process computes them with the schema; the renderer may pass the V-rules
 * only).
 */
export function voicesReadiness(content: DraftContent, doc: VoicesStoreDoc, errors: Issue[], publish = false): VoicesReadiness {
  const voices = content.voices;
  if (!voices) {
    return {
      hasVoices: false,
      publish,
      boxes: [],
      totalMs: 0,
      errors: [],
      warnings: [],
      complete: false,
      blockersFa: [],
      blockersEn: [],
      noticesFa: [],
      noticesEn: [],
    };
  }
  const boxes: VoiceBoxStatus[] = (voices.boxes ?? []).map((box) => {
    const file = doc.files[box.id] ?? null;
    const bound = doc.bounds[box.id] ?? null;
    const stale = !!(file?.scriptKey && file.scriptKey !== scriptKey(box.scriptFa));
    const recut =
      !!file?.cutFrom &&
      (!doc.source || file.cutFrom.sourceSha !== doc.source.sha256 || !bound || bound.startMs !== file.cutFrom.startMs || bound.endMs !== file.cutFrom.endMs);
    return { id: box.id, file, bound, stale, recut };
  });
  const totalMs = boxes.reduce((sum, box) => sum + (box.file?.durationMs ?? 0), 0);
  const warnings = voicesWarnings(content, voiceDurations(doc));
  const blockersFa: string[] = [];
  const blockersEn: string[] = [];
  const noticesFa: string[] = [];
  const noticesEn: string[] = [];
  if (errors.length) {
    blockersFa.push(`${errors.length} خطای ساختار/قانون V در ویس‌ها`);
    blockersEn.push(`${errors.length} schema/V-rule error(s) in the voices`);
  }
  if (!voices.teacher?.nameFa?.trim() || !voices.teacher?.gender) {
    blockersFa.push("نام مدرس یا جنسیت صدا تعیین نشده");
    blockersEn.push("teacher name or voice gender is not set");
  }
  const missing = boxes.filter((box) => !box.file).map((box) => box.id);
  if (missing.length) {
    blockersFa.push(`${missing.length} باکس صدا ندارد (${missing.join("، ")})`);
    blockersEn.push(`${missing.length} box(es) have no audio (${missing.join(", ")})`);
  }
  const recut = boxes.filter((box) => box.recut).map((box) => box.id);
  if (recut.length) {
    noticesFa.push(`مرز ${recut.join("، ")} بعد از برش عوض شده؛ دوباره «برش به فایل باکس‌ها» را بزنید`);
    noticesEn.push(`the boundaries of ${recut.join(", ")} changed after the cut; cut again`);
  }
  const stale = boxes.filter((box) => box.stale).map((box) => box.id);
  if (stale.length) {
    noticesFa.push(`متن ${stale.join("، ")} بعد از ساخت صدا عوض شده؛ صدا با متن نمی‌خواند`);
    noticesEn.push(`the script of ${stale.join(", ")} changed after its voice was made`);
  }
  if (doc.source?.suspectShort) {
    noticesFa.push("پاسخ Gemini کوتاه‌تر از متن بود؛ احتمالاً آخر صدا بریده شده. باکس آخر را گوش کنید");
    noticesEn.push("the Gemini reply was shorter than the text; the end may be cut off. Listen to the last box");
  }
  return {
    hasVoices: true,
    publish,
    boxes,
    totalMs,
    errors,
    warnings,
    complete: blockersFa.length === 0,
    blockersFa,
    blockersEn,
    noticesFa,
    noticesEn,
  };
}

/** What the voices tab receives (main → renderer). */
export interface VoicesState {
  doc: VoicesStoreDoc;
  readiness: VoicesReadiness;
  /** rdmedia://media/voices/<assetId> */
  urls: { source?: string; files: Record<string, string> };
}

/* ------------------------------------------------------------------ */
/* Boundaries                                                           */
/* ------------------------------------------------------------------ */

/**
 * Bounds from Whisper (or any per-box start/end): every box gets a little air
 * before and after its speech, never past the middle of the gap to its
 * neighbours, never outside the recording.
 */
export function padBounds(
  raw: readonly { id: string; startMs: number; endMs: number }[],
  durationMs: number,
  leadMs = 250,
  tailMs = 450,
): { id: string; startMs: number; endMs: number }[] {
  const sorted = [...raw].sort((a, b) => a.startMs - b.startMs);
  return sorted.map((entry, index) => {
    const previous = sorted[index - 1];
    const next = sorted[index + 1];
    const floor = previous ? Math.round((previous.endMs + entry.startMs) / 2) : 0;
    const ceiling = next ? Math.round((entry.endMs + next.startMs) / 2) : durationMs;
    const startMs = Math.max(floor, Math.max(0, entry.startMs - leadMs));
    const endMs = Math.min(ceiling, Math.min(durationMs, entry.endMs + tailMs));
    return { id: entry.id, startMs, endMs: Math.max(startMs + 1, endMs) };
  });
}

/** Bound problems that keep the cut from running: overlap, outside the recording, too short. */
export function boundProblems(ids: readonly string[], bounds: Readonly<Record<string, VoiceBound>>, durationMs: number): string[] {
  const out: string[] = [];
  let previousEnd = -1;
  for (const id of ids) {
    const bound = bounds[id];
    if (!bound) {
      out.push(`${id}: no boundary`);
      continue;
    }
    if (bound.endMs > durationMs + 50) out.push(`${id}: ends after the recording`);
    if (bound.endMs - bound.startMs < 3000) out.push(`${id}: shorter than 3 s`);
    if (bound.startMs < previousEnd) out.push(`${id}: overlaps the box before it`);
    previousEnd = bound.endMs;
  }
  return out;
}

/** Boxes are read with a pause of about two seconds; a pause from 1.2 s on is a sure boundary. */
export const VOICE_SPLIT = { clearPauseMs: 1200, distanceWeight: 0.02 } as const;

/**
 * First boundaries of a single recording from its pauses (Gemini voice or a
 * teacher recording). `weights` are the expected lengths (script characters);
 * without scripts equal weights work too, because the two-second pauses are
 * what is searched for. Confidence 0.8 when exactly one clear pause was found
 * between every two boxes, else 0.4 (check by ear or run Whisper).
 */
export function voiceBoundsFromEnvelope(
  ids: readonly string[],
  envelope: Float32Array,
  weights: readonly number[],
  durationMs: number,
  hopMs = ENVELOPE_HOP_MS,
  offsetMs = 0,
): ({ boxId: string } & VoiceBound)[] {
  if (ids.length === 0) return [];
  const pieces = splitBySilence(
    envelope,
    ids.map((_, index) => Math.max(1, weights[index] ?? 1)),
    hopMs,
    VOICE_SPLIT,
  );
  const padded = padBounds(
    pieces.map((piece, index) => ({ id: ids[index], startMs: piece.startMs + offsetMs, endMs: piece.endMs + offsetMs })),
    durationMs,
    200,
    400,
  );
  return padded.map((entry, index) => ({
    boxId: entry.id,
    startMs: entry.startMs,
    endMs: entry.endMs,
    source: "silence" as const,
    confidence: pieces[index].confidence > 0.7 ? 0.8 : 0.4,
  }));
}
