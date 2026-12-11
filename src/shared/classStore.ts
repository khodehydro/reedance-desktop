import type { DraftContent, Issue } from "./types";
import type { TtsVoiceName } from "./tts";
import {
  classChunks,
  classIssues,
  classSegmentKeys,
  publishedClass,
  validateClassTimings,
  type ClassSegment,
  type ClassTiming,
  type ClassTrack,
  type SongClass,
} from "./songClass";

/**
 * Studio-side class state (1.0.46): the two class recordings, the timing of
 * every segment and the publish switch. Nothing here is part of the draft:
 * the draft (and a replaced JSON) only holds the class text, and every timing
 * is stored under the segment's recording identity (`segmentKey`: track,
 * speaker, slow, text), so a renumbered or moved segment keeps its timing and
 * a changed text loses it.
 */

export type ClassTimingSource = "tts" | "whisper" | "manual";

export interface StoredClassTiming {
  startMs: number;
  endMs: number;
  source: ClassTimingSource;
  /** 0–1; Whisper and the TTS pause split only. */
  confidence?: number;
  /** The operator listened and accepted it (or set it by hand). */
  confirmed?: boolean;
}

export const CLASS_LOW_CONFIDENCE = 0.6;

export type ClassAudioExtension = "mp3" | "m4a" | "wav";

export interface ClassTrackAudio {
  /** File in the class store: `<sha24>.<ext>`. */
  assetId: string;
  sha256: string;
  extension: ClassAudioExtension;
  mimeType: "audio/mpeg" | "audio/mp4" | "audio/wav";
  durationMs: number;
  bytes: number;
  source: "tts" | "import";
  /** Original file name (import) or "Gemini TTS". */
  label: string;
  createdAt: string;
  /** Segment keys in recording order at generation time (TTS only). */
  order?: string[];
  voices?: Record<string, TtsVoiceName>;
}

export interface ClassStoreDoc {
  version: 1;
  /** Voices chosen for the next generation (null = automatic). */
  voices: { teacher?: TtsVoiceName; modelA?: TtsVoiceName; modelB?: TtsVoiceName };
  tracks: { teacher?: ClassTrackAudio; model?: ClassTrackAudio };
  /** Per track: segmentKey → timing. */
  timings: { teacher: Record<string, StoredClassTiming>; model: Record<string, StoredClassTiming> };
}

export function emptyClassStore(): ClassStoreDoc {
  return { version: 1, voices: {}, tracks: {}, timings: { teacher: {}, model: {} } };
}

const SOURCES: readonly ClassTimingSource[] = ["tts", "whisper", "manual"];
export const CLASS_ASSET_ID = /^[a-f0-9]{24}\.(mp3|m4a|wav)$/;

function normalizeTiming(value: unknown): StoredClassTiming | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const startMs = Number(raw.startMs);
  const endMs = Number(raw.endMs);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) return null;
  const source = SOURCES.includes(raw.source as ClassTimingSource) ? (raw.source as ClassTimingSource) : "manual";
  const out: StoredClassTiming = { startMs: Math.round(startMs), endMs: Math.round(endMs), source };
  if (typeof raw.confidence === "number" && Number.isFinite(raw.confidence)) out.confidence = Math.max(0, Math.min(1, raw.confidence));
  if (raw.confirmed === true) out.confirmed = true;
  return out;
}

function normalizeTrack(value: unknown): ClassTrackAudio | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.assetId !== "string" || !CLASS_ASSET_ID.test(raw.assetId)) return undefined;
  if (typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(raw.sha256)) return undefined;
  const extension = raw.assetId.slice(raw.assetId.lastIndexOf(".") + 1) as ClassAudioExtension;
  const mimeType = extension === "mp3" ? "audio/mpeg" : extension === "m4a" ? "audio/mp4" : "audio/wav";
  return {
    assetId: raw.assetId,
    sha256: raw.sha256,
    extension,
    mimeType,
    durationMs: Math.max(0, Math.round(Number(raw.durationMs) || 0)),
    bytes: Math.max(0, Math.round(Number(raw.bytes) || 0)),
    source: raw.source === "tts" ? "tts" : "import",
    label: typeof raw.label === "string" ? raw.label.slice(0, 200) : "",
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    ...(Array.isArray(raw.order) ? { order: raw.order.filter((item): item is string => typeof item === "string") } : {}),
    ...(raw.voices && typeof raw.voices === "object" ? { voices: raw.voices as Record<string, TtsVoiceName> } : {}),
  };
}

export function normalizeClassStore(value: unknown): ClassStoreDoc {
  const out = emptyClassStore();
  if (!value || typeof value !== "object") return out;
  const raw = value as Record<string, unknown>;
  if (raw.voices && typeof raw.voices === "object") {
    const voices = raw.voices as Record<string, unknown>;
    for (const key of ["teacher", "modelA", "modelB"] as const) {
      if (typeof voices[key] === "string") out.voices[key] = voices[key] as TtsVoiceName;
    }
  }
  const tracks = (raw.tracks ?? {}) as Record<string, unknown>;
  const teacher = normalizeTrack(tracks.teacher);
  const model = normalizeTrack(tracks.model);
  if (teacher) out.tracks.teacher = teacher;
  if (model) out.tracks.model = model;
  const timings = (raw.timings ?? {}) as Record<string, unknown>;
  for (const track of ["teacher", "model"] as const) {
    const entries = timings[track];
    if (!entries || typeof entries !== "object") continue;
    for (const [key, item] of Object.entries(entries as Record<string, unknown>)) {
      const timing = normalizeTiming(item);
      if (timing && key.length <= 600) out.timings[track][key] = timing;
    }
  }
  return out;
}

/** Timing of every segment of the current class (by segment id). */
export function resolveClassTimings(cls: SongClass | undefined, doc: ClassStoreDoc): Map<string, StoredClassTiming> {
  const out = new Map<string, StoredClassTiming>();
  if (!cls) return out;
  const keys = classSegmentKeys(cls);
  for (const segment of cls.segments ?? []) {
    const timing = doc.timings[segment.track]?.[keys.get(segment.id)!];
    if (timing) out.set(segment.id, timing);
  }
  return out;
}

/** Plain `{startMs,endMs}` view for the engine / estimates. */
export function plainTimings(map: ReadonlyMap<string, StoredClassTiming>): Map<string, ClassTiming> {
  return new Map([...map].map(([id, timing]) => [id, { startMs: timing.startMs, endMs: timing.endMs }]));
}

/** Recording order of a track: what the TTS speaks and what Whisper aligns against. */
export function classTrackOrder(cls: SongClass, track: ClassTrack): ClassSegment[] {
  const byId = new Map((cls.segments ?? []).map((segment) => [segment.id, segment]));
  return classChunks(cls, track)
    .flatMap((chunk) => chunk.ids)
    .map((id) => byId.get(id))
    .filter((segment): segment is ClassSegment => !!segment);
}

export interface ClassTrackReport {
  segments: number;
  timed: number;
  confirmed: number;
  low: number;
  /** The recording no longer matches the text (TTS order differs from the current text). */
  stale: boolean;
  durationMs: number;
}

export interface ClassReadiness {
  hasClass: boolean;
  publish: boolean;
  teacher: ClassTrackReport;
  model: ClassTrackReport;
  /** S/U errors of the class. */
  errors: Issue[];
  /** Q warnings. */
  warnings: Issue[];
  /** L1/L2 problems of the timings. */
  timingIssues: Issue[];
  /** Ready to be published inside the pack (guide §11.6). */
  complete: boolean;
  /** Why not (Persian, one line each). */
  blockersFa: string[];
  blockersEn: string[];
}

function trackReport(cls: SongClass, doc: ClassStoreDoc, track: ClassTrack, timings: ReadonlyMap<string, StoredClassTiming>): ClassTrackReport {
  const segments = (cls.segments ?? []).filter((segment) => segment.track === track);
  let timed = 0;
  let confirmed = 0;
  let low = 0;
  for (const segment of segments) {
    const timing = timings.get(segment.id);
    if (!timing) continue;
    timed += 1;
    if (timing.confirmed || timing.source === "manual") confirmed += 1;
    else if ((timing.confidence ?? 1) < CLASS_LOW_CONFIDENCE) low += 1;
  }
  const audio = doc.tracks[track];
  const order = audio?.order;
  const keys = classSegmentKeys(cls);
  const current = classTrackOrder(cls, track).map((segment) => keys.get(segment.id)!);
  const stale = !!(audio && order && (order.length !== current.length || order.some((key, index) => key !== current[index])) && timed < segments.length);
  return { segments: segments.length, timed, confirmed, low, stale, durationMs: audio?.durationMs ?? 0 };
}

export function classReadiness(content: DraftContent, doc: ClassStoreDoc, publish = false): ClassReadiness {
  const cls = content.class;
  const empty: ClassTrackReport = { segments: 0, timed: 0, confirmed: 0, low: 0, stale: false, durationMs: 0 };
  if (!cls) {
    return {
      hasClass: false,
      publish,
      teacher: empty,
      model: empty,
      errors: [],
      warnings: [],
      timingIssues: [],
      complete: false,
      blockersFa: [],
      blockersEn: [],
    };
  }
  const issues = classIssues(content);
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity !== "error");
  const timings = resolveClassTimings(cls, doc);
  const teacher = trackReport(cls, doc, "teacher", timings);
  const model = trackReport(cls, doc, "model", timings);
  const blockersFa: string[] = [];
  const blockersEn: string[] = [];
  if (errors.length) {
    blockersFa.push(`${errors.length} خطای S/U در کلاس`);
    blockersEn.push(`${errors.length} S/U error(s) in the class`);
  }
  for (const [track, report, nameFa] of [
    ["teacher", teacher, "صدای معلم"],
    ["model", model, "صدای گویندهٔ نمونه"],
  ] as const) {
    if (!doc.tracks[track]) {
      blockersFa.push(`${nameFa} ساخته نشده`);
      blockersEn.push(`${track} audio is missing`);
    } else if (report.timed < report.segments) {
      blockersFa.push(`${report.segments - report.timed} تکهٔ ${nameFa} زمان ندارد`);
      blockersEn.push(`${report.segments - report.timed} ${track} segment(s) have no timing`);
    }
  }
  let timingIssues: Issue[] = [];
  if (doc.tracks.teacher && doc.tracks.model && teacher.timed === teacher.segments && model.timed === model.segments) {
    // Published shape: every track sorted by its recording time (the TTS records slow items of a chapter first).
    timingIssues = validateClassTimings(publishedClass(cls, plainTimings(timings)), {
      teacher: doc.tracks.teacher.durationMs,
      model: doc.tracks.model.durationMs,
    });
    if (timingIssues.length) {
      blockersFa.push(`${timingIssues.length} مشکل زمان‌بندی (L1/L2)`);
      blockersEn.push(`${timingIssues.length} timing problem(s) (L1/L2)`);
    }
  }
  return {
    hasClass: true,
    publish,
    teacher,
    model,
    errors,
    warnings,
    timingIssues,
    complete: blockersFa.length === 0,
    blockersFa,
    blockersEn,
  };
}

/** What the class tab receives (main → renderer). */
export interface ClassState {
  doc: ClassStoreDoc;
  /** segment id → timing for the current class. */
  timings: Record<string, StoredClassTiming>;
  readiness: ClassReadiness;
  /** Media URLs of the two recordings (rdmedia://class/<assetId>). */
  urls: { teacher?: string; model?: string };
}

/** Applying a Whisper/manual result: confirmed and manual timings are only replaced when `overwrite` is set. */
export function mergeClassTimings(
  doc: ClassStoreDoc,
  cls: SongClass,
  track: ClassTrack,
  entries: readonly { segmentId: string; startMs: number; endMs: number; source: ClassTimingSource; confidence?: number; confirmed?: boolean }[],
  overwrite = false,
): { doc: ClassStoreDoc; applied: number; kept: number } {
  const next: ClassStoreDoc = structuredClone(doc);
  const byId = new Map((cls.segments ?? []).map((segment) => [segment.id, segment]));
  const keys = classSegmentKeys(cls);
  let applied = 0;
  let kept = 0;
  for (const entry of entries) {
    const segment = byId.get(entry.segmentId);
    if (!segment || segment.track !== track) continue;
    const key = keys.get(segment.id)!;
    const existing = next.timings[track][key];
    const protectedTiming = existing && (existing.confirmed || existing.source === "manual");
    if (protectedTiming && !overwrite && entry.source !== "manual") {
      kept += 1;
      continue;
    }
    const timing = normalizeTiming(entry);
    if (!timing) continue;
    next.timings[track][key] = timing;
    applied += 1;
  }
  return { doc: next, applied, kept };
}

export const CLASS_TRACK_FILE: Record<ClassTrack, string> = { teacher: "class-teacher", model: "class-model" };
