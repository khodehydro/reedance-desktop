import fs from "node:fs";
import path from "node:path";
import {
  VOICE_ASSET_ID,
  emptyVoicesStore,
  normalizeBound,
  normalizeVoicesStore,
  voicesReadiness,
  type VoiceAsset,
  type VoiceBound,
  type VoiceBoxFile,
  type VoiceSourceAudio,
  type VoicesState,
  type VoicesStoreDoc,
} from "../shared/voicesStore";
import type { DraftContent } from "../shared/types";
import { AUDIO_MAX_BYTES, hashFile, probeAudio } from "./media";
import { assertInside, readFileLimited, studioRoot, writeFileAtomic } from "./paths";
import { validateDraftVoices } from "./validation";

/**
 * Voices store (Studio 1.0.48): per-project box recordings, the optional
 * single recording and its box boundaries. Nothing here is part of the
 * draft; the pack gets the voices only through `voicesForExport`.
 *
 *   <studio>/voices/projects/<projectId>.json   VoicesStoreDoc
 *   <studio>/voices/audio/<sha24>.<ext>         recordings, content-addressed
 */

export function voicesRoot(): string {
  return path.join(studioRoot(), "voices");
}

function audioDir(): string {
  return path.join(voicesRoot(), "audio");
}

function docFile(projectId: string): string {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(projectId)) throw new Error("invalid project id");
  const dir = path.join(voicesRoot(), "projects");
  return assertInside(dir, path.join(dir, `${projectId}.json`));
}

export function voiceAssetPath(assetId: string): string | null {
  if (!VOICE_ASSET_ID.test(assetId)) return null;
  const file = assertInside(audioDir(), path.join(audioDir(), assetId));
  return fs.existsSync(file) ? file : null;
}

export function voiceAssetMime(assetId: string): string {
  return assetId.endsWith(".wav") ? "audio/wav" : assetId.endsWith(".m4a") ? "audio/mp4" : "audio/mpeg";
}

export function voiceAssetUrl(assetId: string): string {
  return `rdmedia://media/voices/${assetId}`;
}

export function readVoicesStore(projectId: string): VoicesStoreDoc {
  const file = docFile(projectId);
  if (!fs.existsSync(file)) return emptyVoicesStore();
  try {
    return normalizeVoicesStore(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      /* ignore */
    }
    return emptyVoicesStore();
  }
}

export function writeVoicesStore(projectId: string, doc: VoicesStoreDoc): VoicesStoreDoc {
  const normalized = normalizeVoicesStore(doc);
  writeFileAtomic(docFile(projectId), `${JSON.stringify(normalized, null, 2)}\n`);
  return normalized;
}

export function removeVoicesStore(projectId: string): void {
  const file = docFile(projectId);
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
}

export function voicesState(projectId: string, content: DraftContent, publish: boolean): VoicesState {
  const doc = readVoicesStore(projectId);
  const errors = validateDraftVoices(content);
  const files: Record<string, string> = {};
  for (const [id, file] of Object.entries(doc.files)) if (voiceAssetPath(file.assetId)) files[id] = voiceAssetUrl(file.assetId);
  return {
    doc,
    readiness: voicesReadiness(content, doc, errors, publish),
    urls: {
      ...(doc.source && voiceAssetPath(doc.source.assetId) ? { source: voiceAssetUrl(doc.source.assetId) } : {}),
      files,
    },
  };
}

/** Store a recording (bytes already in memory) in the content-addressed audio folder. */
export function storeVoiceAsset(buffer: Buffer, label: string, durationMs?: number): VoiceAsset {
  const probe = probeAudio(buffer, label);
  if (probe.durationMs === null && !durationMs)
    throw new Error("the duration of this file cannot be read; use MP3 or WAV / مدت این فایل خوانده نشد؛ MP3 یا WAV بدهید");
  const sha = hashFile(buffer);
  const assetId = `${sha.slice(0, 24)}.${probe.extension}`;
  fs.mkdirSync(audioDir(), { recursive: true });
  const target = assertInside(audioDir(), path.join(audioDir(), assetId));
  if (!fs.existsSync(target)) writeFileAtomic(target, buffer, 0o444);
  return {
    assetId,
    sha256: sha,
    extension: probe.extension,
    mimeType: probe.mimeType,
    durationMs: durationMs ?? probe.durationMs ?? 0,
    bytes: buffer.length,
    label: label.slice(0, 200),
    createdAt: new Date().toISOString(),
  };
}

function boxId(value: string): string {
  if (!/^v-[1-6]$/.test(value)) throw new Error("box id must be v-1 … v-6");
  return value;
}

/** A separate recording for one box (upload path a). */
export function importVoiceBoxFile(projectId: string, box: string, sourcePath: string): VoicesStoreDoc {
  const buffer = readFileLimited(sourcePath, AUDIO_MAX_BYTES);
  const asset = storeVoiceAsset(buffer, path.basename(sourcePath));
  return setVoiceBoxFile(projectId, boxId(box), { ...asset, origin: "upload" });
}

export function setVoiceBoxFile(projectId: string, box: string, file: VoiceBoxFile): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  doc.files[boxId(box)] = file;
  return writeVoicesStore(projectId, doc);
}

export function removeVoiceBoxFile(projectId: string, box: string): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  delete doc.files[boxId(box)];
  return writeVoicesStore(projectId, doc);
}

/** The single recording of all boxes (path b, teacher recording). Old bounds belonged to the old recording. */
export function importVoiceSource(projectId: string, sourcePath: string): VoicesStoreDoc {
  const buffer = readFileLimited(sourcePath, AUDIO_MAX_BYTES);
  const asset = storeVoiceAsset(buffer, path.basename(sourcePath));
  return setVoiceSource(projectId, { ...asset, origin: "import" }, {});
}

export function setVoiceSource(projectId: string, source: VoiceSourceAudio, bounds: Record<string, VoiceBound>): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  const same = doc.source?.sha256 === source.sha256;
  doc.source = source;
  doc.bounds = same ? { ...doc.bounds, ...bounds } : bounds;
  return writeVoicesStore(projectId, doc);
}

export function removeVoiceSource(projectId: string): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  delete doc.source;
  doc.bounds = {};
  return writeVoicesStore(projectId, doc);
}

/**
 * New boundaries (pause split, Whisper or by hand). Confirmed and manual ones
 * are only replaced by another manual edit or with `overwrite`.
 */
export function saveVoiceBounds(
  projectId: string,
  entries: readonly ({ boxId: string } & VoiceBound)[],
  overwrite: boolean,
): { doc: VoicesStoreDoc; applied: number; kept: number } {
  const doc = readVoicesStore(projectId);
  if (!doc.source) throw new Error("add the single recording first / اول فایل یکجای صدا را اضافه کنید");
  const duration = doc.source.durationMs;
  let applied = 0;
  let kept = 0;
  for (const entry of entries) {
    const id = boxId(entry.boxId);
    const existing = doc.bounds[id];
    if (existing && (existing.confirmed || existing.source === "manual") && !overwrite && entry.source !== "manual") {
      kept += 1;
      continue;
    }
    const bound = normalizeBound({
      ...entry,
      startMs: Math.max(0, Math.min(entry.startMs, Math.max(0, duration - 1))),
      endMs: Math.max(1, Math.min(entry.endMs, duration)),
    });
    if (!bound) continue;
    doc.bounds[id] = bound;
    applied += 1;
  }
  return { doc: writeVoicesStore(projectId, doc), applied, kept };
}

export function setVoicesVoice(projectId: string, voice: VoicesStoreDoc["voice"] | null): VoicesStoreDoc {
  const doc = readVoicesStore(projectId);
  if (voice) doc.voice = voice;
  else delete doc.voice;
  return writeVoicesStore(projectId, doc);
}

/** The bytes of a stored asset, checked against its hash. */
export function readVoiceAsset(asset: VoiceAsset, what: string): Buffer {
  const file = voiceAssetPath(asset.assetId);
  if (!file) throw new Error(`${what} is missing from the voices store`);
  const bytes = fs.readFileSync(file);
  if (hashFile(bytes) !== asset.sha256) throw new Error(`${what} changed on disk`);
  return bytes;
}
