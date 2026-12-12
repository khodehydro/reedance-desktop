import { publishedVoices, voiceAudioPath, type SongVoices, type VoiceAudio } from "../shared/songVoices";
import { voicesReadiness, type VoicesStoreDoc } from "../shared/voicesStore";
import type { DraftContent } from "../shared/types";
import { audit } from "./db";
import { getSettings } from "./settings";
import { encodeVoiceSlice } from "./tts";
import { validateDraftVoices, validateVoicesStructure } from "./validation";
import { readVoiceAsset, readVoicesStore, setVoiceBoxFile, storeVoiceAsset } from "./voicesStore";

/**
 * Teacher voices (Studio 1.0.48): cutting the single recording into one file
 * per box, and the voices part of a song export.
 */

/** Longest box slice accepted from the renderer (the contract allows 15 minutes per box). */
const SLICE_MAX_MS = 900_000;

/**
 * Store the box files cut by the renderer from the single recording. The
 * renderer decodes the recording (any format Chromium reads), slices it at the
 * stored bounds and sends 16-bit mono PCM; every slice becomes its own MP3.
 */
export function storeVoiceCuts(projectId: string, sampleRate: number, slices: readonly { boxId: string; pcm: Int16Array }[]): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  if (!doc.source) throw new Error("add the single recording first / اول فایل یکجای صدا را اضافه کنید");
  for (const slice of slices) {
    const bound = doc.bounds[slice.boxId];
    if (!bound) throw new Error(`${slice.boxId} has no boundary / ${slice.boxId} مرز ندارد`);
    if (slice.pcm.length === 0 || (slice.pcm.length / sampleRate) * 1000 > SLICE_MAX_MS) throw new Error(`${slice.boxId}: the slice is empty or too long`);
    const encoded = encodeVoiceSlice(slice.pcm, sampleRate);
    const asset = storeVoiceAsset(encoded.mp3, `voice-${slice.boxId}.mp3`, encoded.durationMs);
    const scriptKey = doc.source.origin === "tts" ? doc.source.scriptKeys?.[slice.boxId] : undefined;
    setVoiceBoxFile(projectId, slice.boxId, {
      ...asset,
      origin: "cut",
      cutFrom: { sourceSha: doc.source.sha256, startMs: bound.startMs, endMs: bound.endMs },
      ...(scriptKey ? { scriptKey } : {}),
    });
  }
  audit(projectId, "voices-cut", "operator", { boxes: slices.map((slice) => slice.boxId), sampleRate });
  return readVoicesStore(projectId);
}

export interface VoicesExportPart {
  published: { voices: SongVoices; files: { name: string; bytes: Buffer }[] } | null;
  skippedReason: string | null;
  skippedReasonFa: string | null;
}

/**
 * The voices part of a song export: `voices` with one audio entry per box
 * plus the box files, or nothing (with the reason) when the switch is off or
 * the voices are incomplete. Never throws for incomplete voices.
 */
export function voicesForExport(projectId: string, content: DraftContent): VoicesExportPart {
  if (!content.voices) return { published: null, skippedReason: null, skippedReasonFa: null };
  if (!getSettings().publishVoices) return { published: null, skippedReason: null, skippedReasonFa: null };
  const structure = validateVoicesStructure(content.voices, false);
  if (structure.length) {
    const where = `${structure[0].path} ${structure[0].message}`;
    return { published: null, skippedReason: `voices schema: ${where}`, skippedReasonFa: `ساختار ویس‌ها با قرارداد نمی‌خواند: ${where}` };
  }
  const doc = readVoicesStore(projectId);
  const readiness = voicesReadiness(content, doc, validateDraftVoices(content), true);
  if (!readiness.complete) return { published: null, skippedReason: readiness.blockersEn.join("; "), skippedReasonFa: readiness.blockersFa.join("، ") };
  const audio = new Map<string, VoiceAudio>();
  const files: { name: string; bytes: Buffer }[] = [];
  for (const box of content.voices.boxes) {
    const file = doc.files[box.id]!;
    const bytes = readVoiceAsset(file, `the voice of ${box.id}`);
    const name = voiceAudioPath(box.id, file.extension);
    audio.set(box.id, { path: name, mimeType: file.mimeType, durationMs: file.durationMs, sha256: file.sha256 });
    files.push({ name, bytes });
  }
  return { published: { voices: publishedVoices(content.voices, audio), files }, skippedReason: null, skippedReasonFa: null };
}
