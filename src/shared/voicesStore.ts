import type { DraftContent, Issue } from "./types";
import type { TtsVoiceName } from "./tts";
import { scriptKey, voicesWarnings, type VoiceAudioExtension, type VoiceAudioMime } from "./songVoices";

/**
 * Studio-side voices state (1.0.76). Nothing here is part of the draft: the
 * draft (and a replaced JSON) holds only the box texts and scripts.
 *
 *  - `take`: THE one recording that narrates every box in order — the only
 *    audio the pack gets (`voice.<ext>` next to lesson.json). One Gemini
 *    request or one teacher recording; no per-box files, no bounds, no
 *    cutting.
 */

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

export interface VoiceTake extends VoiceAsset {
  /** tts = Gemini, import = a file, record = recorded in the Studio. */
  origin: "tts" | "import" | "record";
  /** Gemini voice (tts only). */
  voice?: TtsVoiceName;
  /** Box ids in narration order and their script fingerprints at generation time (tts). */
  order?: string[];
  scriptKeys?: Record<string, string>;
  /** The Gemini reply was far shorter than the text: probably cut off at the end. */
  suspectShort?: boolean;
}

export interface VoicesStoreDoc {
  version: 1;
  /** Voice chosen for the next generation (null = automatic for the teacher gender). */
  voice?: TtsVoiceName;
  take?: VoiceTake;
}

export function emptyVoicesStore(): VoicesStoreDoc {
  return { version: 1 };
}

export const VOICE_ASSET_ID = /^[a-f0-9]{24}\.(mp3|m4a|wav)$/;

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

export function normalizeVoicesStore(value: unknown): VoicesStoreDoc {
  const out = emptyVoicesStore();
  if (!value || typeof value !== "object") return out;
  const raw = value as Record<string, unknown>;
  if (typeof raw.voice === "string" && raw.voice) out.voice = raw.voice as TtsVoiceName;
  const take = normalizeAsset(raw.take);
  if (take) {
    const src = raw.take as Record<string, unknown>;
    out.take = {
      ...take,
      origin: src.origin === "tts" ? "tts" : src.origin === "record" ? "record" : "import",
      ...(typeof src.voice === "string" ? { voice: src.voice as TtsVoiceName } : {}),
      ...(Array.isArray(src.order) ? { order: src.order.filter((id): id is string => typeof id === "string" && /^v-[1-6]$/.test(id)) } : {}),
      ...(src.scriptKeys && typeof src.scriptKeys === "object"
        ? {
            scriptKeys: Object.fromEntries(
              Object.entries(src.scriptKeys as Record<string, unknown>).filter(
                (entry): entry is [string, string] => /^v-[1-6]$/.test(entry[0]) && typeof entry[1] === "string",
              ),
            ),
          }
        : {}),
      ...(src.suspectShort === true ? { suspectShort: true } : {}),
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Readiness                                                            */
/* ------------------------------------------------------------------ */

export interface VoiceBoxStatus {
  id: string;
  /** The script changed after the take was generated from it. */
  stale: boolean;
}

export interface VoicesReadiness {
  hasVoices: boolean;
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

/** Fingerprint of every box script together: the take is stale when any box changed. */
export function voicesScriptKey(voices: { boxes?: readonly { scriptFa?: string }[] } | undefined): string {
  return scriptKey((voices?.boxes ?? []).map((box) => (box.scriptFa ?? "").trim()).join("\u0000"));
}

/**
 * `errors` are the schema + V1–V12 issues of the draft voices (the main
 * process computes them with the schema; the renderer may pass the V-rules
 * only).
 */
export function voicesReadiness(content: DraftContent, doc: VoicesStoreDoc, errors: Issue[]): VoicesReadiness {
  const voices = content.voices;
  if (!voices) {
    return {
      hasVoices: false,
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
  const staleIds = (voices.boxes ?? [])
    .filter((box) => doc.take?.scriptKeys?.[box.id] !== undefined && doc.take.scriptKeys[box.id] !== scriptKey(box.scriptFa))
    .map((box) => box.id);
  const boxes: VoiceBoxStatus[] = (voices.boxes ?? []).map((box) => ({ id: box.id, stale: staleIds.includes(box.id) }));
  const totalMs = doc.take?.durationMs ?? 0;
  const warnings = voicesWarnings(content, {});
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
  if (!doc.take) {
    blockersFa.push("ویس ضبط/ساخته نشده (یک برداشت برای همهٔ باکس‌ها)");
    blockersEn.push("no voice take yet (one take for every box)");
  }
  if (staleIds.length) {
    noticesFa.push(`متن ${staleIds.join("، ")} بعد از ساخت ویس عوض شده؛ ویس با متن نمی‌خواند`);
    noticesEn.push(`the script of ${staleIds.join(", ")} changed after the take was made`);
  }
  if (doc.take?.suspectShort) {
    noticesFa.push("پاسخ Gemini کوتاه‌تر از متن بود؛ احتمالاً آخر ویس بریده شده. گوش کنید");
    noticesEn.push("the Gemini reply was shorter than the text; the end may be cut off. Listen to the take");
  }
  return {
    hasVoices: true,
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
  urls: { take?: string };
}
