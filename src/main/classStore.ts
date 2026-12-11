import fs from "node:fs";
import path from "node:path";
import {
  CLASS_ASSET_ID,
  classReadiness,
  emptyClassStore,
  mergeClassTimings,
  normalizeClassStore,
  resolveClassTimings,
  type ClassState,
  type ClassStoreDoc,
  type ClassTimingSource,
  type ClassTrackAudio,
} from "../shared/classStore";
import { classSegmentKeys, type ClassTrack } from "../shared/songClass";
import type { DraftContent } from "../shared/types";
import { AUDIO_MAX_BYTES, hashFile, probeAudio } from "./media";
import { assertInside, readFileLimited, studioRoot, writeFileAtomic } from "./paths";

/**
 * Class store (Studio 1.0.46): per-project class recordings and segment
 * timings. Like the reels store, nothing here is part of the draft; the pack
 * gets the class only through the export gate (`classForExport`).
 *
 *   <studio>/class/projects/<projectId>.json   ClassStoreDoc
 *   <studio>/class/audio/<sha24>.<ext>         recordings, content-addressed
 */

export function classRoot(): string {
  return path.join(studioRoot(), "class");
}

function audioDir(): string {
  return path.join(classRoot(), "audio");
}

function docFile(projectId: string): string {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(projectId)) throw new Error("invalid project id");
  const dir = path.join(classRoot(), "projects");
  return assertInside(dir, path.join(dir, `${projectId}.json`));
}

export function classAssetPath(assetId: string): string | null {
  if (!CLASS_ASSET_ID.test(assetId)) return null;
  const file = assertInside(audioDir(), path.join(audioDir(), assetId));
  return fs.existsSync(file) ? file : null;
}

export function classAssetMime(assetId: string): string {
  return assetId.endsWith(".wav") ? "audio/wav" : assetId.endsWith(".m4a") ? "audio/mp4" : "audio/mpeg";
}

export function classAssetUrl(assetId: string): string {
  return `rdmedia://media/class/${assetId}`;
}

export function readClassStore(projectId: string): ClassStoreDoc {
  const file = docFile(projectId);
  if (!fs.existsSync(file)) return emptyClassStore();
  try {
    return normalizeClassStore(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      /* ignore */
    }
    return emptyClassStore();
  }
}

export function writeClassStore(projectId: string, doc: ClassStoreDoc): ClassStoreDoc {
  const normalized = normalizeClassStore(doc);
  writeFileAtomic(docFile(projectId), `${JSON.stringify(normalized, null, 2)}\n`);
  return normalized;
}

export function removeClassStore(projectId: string): void {
  const file = docFile(projectId);
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
}

export function classState(projectId: string, content: DraftContent, publish: boolean): ClassState {
  const doc = readClassStore(projectId);
  const timings = resolveClassTimings(content.class, doc);
  return {
    doc,
    timings: Object.fromEntries(timings),
    readiness: classReadiness(content, doc, publish),
    urls: {
      ...(doc.tracks.teacher && classAssetPath(doc.tracks.teacher.assetId) ? { teacher: classAssetUrl(doc.tracks.teacher.assetId) } : {}),
      ...(doc.tracks.model && classAssetPath(doc.tracks.model.assetId) ? { model: classAssetUrl(doc.tracks.model.assetId) } : {}),
    },
  };
}

/** Store a recording (bytes already in memory) and return its track entry. */
export function storeClassAudio(buffer: Buffer, label: string, source: "tts" | "import", extra: Partial<ClassTrackAudio> = {}): ClassTrackAudio {
  const probe = probeAudio(buffer, label);
  if (probe.durationMs === null && !extra.durationMs)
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
    durationMs: extra.durationMs ?? probe.durationMs ?? 0,
    bytes: buffer.length,
    source,
    label: label.slice(0, 200),
    createdAt: new Date().toISOString(),
    ...(extra.order ? { order: extra.order } : {}),
    ...(extra.voices ? { voices: extra.voices } : {}),
  };
}

/**
 * Operator-recorded (or externally made) class audio. Timings of that track
 * are kept only if they were measured on this very file; otherwise the old
 * automatic timings are dropped and manual/confirmed ones are kept for review.
 */
export function importClassAudio(projectId: string, track: ClassTrack, sourcePath: string): ClassStoreDoc {
  const buffer = readFileLimited(sourcePath, AUDIO_MAX_BYTES);
  const entry = storeClassAudio(buffer, path.basename(sourcePath), "import");
  return setClassTrack(projectId, track, entry);
}

export function setClassTrack(projectId: string, track: ClassTrack, entry: ClassTrackAudio, timings?: ClassStoreDoc["timings"]["teacher"]): ClassStoreDoc {
  const doc = readClassStore(projectId);
  const previous = doc.tracks[track];
  doc.tracks[track] = entry;
  if (!previous || previous.sha256 !== entry.sha256) {
    // A new recording: automatic timings belong to the old one.
    doc.timings[track] = timings ?? {};
  } else if (timings) {
    doc.timings[track] = { ...doc.timings[track], ...timings };
  }
  return writeClassStore(projectId, doc);
}

export function removeClassTrack(projectId: string, track: ClassTrack): ClassStoreDoc {
  const doc = readClassStore(projectId);
  delete doc.tracks[track];
  doc.timings[track] = {};
  return writeClassStore(projectId, doc);
}

export function saveClassTimings(
  projectId: string,
  content: DraftContent,
  track: ClassTrack,
  entries: { segmentId: string; startMs: number; endMs: number; source: ClassTimingSource; confidence?: number; confirmed?: boolean }[],
  overwrite: boolean,
): { applied: number; kept: number } {
  if (!content.class) throw new Error("this project has no class / این پروژه کلاس ندارد");
  const doc = readClassStore(projectId);
  if (!doc.tracks[track]) throw new Error("add the class audio first / اول صدای کلاس را اضافه کنید");
  const duration = doc.tracks[track]!.durationMs;
  const clamped = entries.map((entry) => ({
    ...entry,
    startMs: Math.max(0, Math.min(Math.round(entry.startMs), Math.max(0, duration - 1))),
    endMs: Math.max(1, Math.min(Math.round(entry.endMs), duration)),
  }));
  const merged = mergeClassTimings(doc, content.class, track, clamped, overwrite);
  writeClassStore(projectId, merged.doc);
  return { applied: merged.applied, kept: merged.kept };
}

export function clearClassTimings(projectId: string, content: DraftContent, track: ClassTrack, segmentIds: string[] | null): ClassStoreDoc {
  const doc = readClassStore(projectId);
  if (!segmentIds) {
    doc.timings[track] = {};
  } else if (content.class) {
    const resolved = new Map((content.class.segments ?? []).map((segment) => [segment.id, segment]));
    const keys = classSegmentKeys(content.class);
    for (const id of segmentIds) {
      const segment = resolved.get(id);
      if (!segment || segment.track !== track) continue;
      delete doc.timings[track][keys.get(segment.id)!];
    }
  }
  return writeClassStore(projectId, doc);
}

export function setClassVoices(projectId: string, voices: ClassStoreDoc["voices"]): ClassStoreDoc {
  const doc = readClassStore(projectId);
  doc.voices = { ...voices };
  return writeClassStore(projectId, doc);
}
