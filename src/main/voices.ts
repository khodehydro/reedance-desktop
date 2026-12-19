import { publishedVoices, scriptKey as scriptKeyOf, voiceAudioPath, type SongVoices, type VoiceAudio } from "../shared/songVoices";
import { RECORD_MAX_MS, RECORD_MIN_MS } from "../shared/voiceRecording";
import { voicesReadiness, type VoicesStoreDoc } from "../shared/voicesStore";
import type { DraftContent } from "../shared/types";
import { audit } from "./db";
import { encodeVoiceSlice } from "./tts";
import { validateDraftVoices, validateVoicesStructure } from "./validation";
import { readVoiceAsset, readVoicesStore, setVoiceTake, storeVoiceAsset } from "./voicesStore";

/**
 * Teacher voices (Studio 1.0.76): ONE take that narrates every box in order
 * (no cutting), and the voices part of a song export.
 */

/**
 * A take recorded in the Studio: mono 16-bit PCM from the renderer, encoded
 * to the Studio's speech MP3 (mono, 64 kbps). The script fingerprints are
 * kept so a later script edit is flagged.
 */
export function storeVoiceRecording(projectId: string, voices: SongVoices, sampleRate: number, pcm: Int16Array): VoicesStoreDoc {
  const ms = (pcm.length / sampleRate) * 1000;
  if (ms < RECORD_MIN_MS) throw new Error("the take is shorter than one second / ضبط کوتاه‌تر از یک ثانیه است");
  if (ms > RECORD_MAX_MS + 1000) throw new Error(`the take is longer than ${Math.round(RECORD_MAX_MS / 60_000)} minutes / ضبط بیش از حد طولانی است`);
  const encoded = encodeVoiceSlice(pcm, sampleRate);
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const asset = storeVoiceAsset(encoded.mp3, `ضبط استودیو ${stamp}`, encoded.durationMs);
  const scriptKeys = Object.fromEntries(voices.boxes.filter((box) => box.scriptFa?.trim()).map((box) => [box.id, scriptKeyOf(box.scriptFa)]));
  const doc = setVoiceTake(projectId, { ...asset, origin: "record", order: voices.boxes.map((box) => box.id), scriptKeys });
  audit(projectId, "voices-record", "operator", { durationMs: encoded.durationMs, sampleRate });
  return doc;
}

export interface VoicesExportPart {
  published: { voices: SongVoices; files: { name: string; bytes: Buffer }[] } | null;
  skippedReason: string | null;
  skippedReasonFa: string | null;
}

/**
 * The voices part of a song export: `voices` with the single take at the
 * section plus the `voice.<ext>` file, or nothing (with the reason) when the
 * voices are incomplete. Never throws for incomplete voices.
 */
export function voicesForExport(projectId: string, content: DraftContent): VoicesExportPart {
  if (!content.voices) return { published: null, skippedReason: null, skippedReasonFa: null };
  const structure = validateVoicesStructure(content.voices, false);
  if (structure.length) {
    const where = `${structure[0].path} ${structure[0].message}`;
    return { published: null, skippedReason: `voices schema: ${where}`, skippedReasonFa: `ساختار ویس‌ها با قرارداد نمی‌خواند: ${where}` };
  }
  const doc = readVoicesStore(projectId);
  const readiness = voicesReadiness(content, doc, validateDraftVoices(content));
  if (!readiness.complete) return { published: null, skippedReason: readiness.blockersEn.join("; "), skippedReasonFa: readiness.blockersFa.join("، ") };
  const take = doc.take!;
  const bytes = readVoiceAsset(take, "the voice take");
  const name = voiceAudioPath(take.extension);
  const audio: VoiceAudio = { path: name, mimeType: take.mimeType, durationMs: take.durationMs, sha256: take.sha256 };
  return { published: { voices: publishedVoices(content.voices, audio), files: [{ name, bytes }] }, skippedReason: null, skippedReasonFa: null };
}
