import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  buildPublishedReeview,
  clipFileName,
  clipStatus,
  reeviewReadiness,
  anchorsOf,
  applyTimeMap,
  cleanTimeMap,
  IDENTITY_MAP,
  isReeviewDraft,
  originalTimesOf,
  pickAudioTrack,
  rekeyIds,
  REEVIEW_TRACK_LANGUAGES,
  summaryOf,
  type ReeviewClip,
  type ReeviewDraft,
  type ReeviewMediaState,
  type ReeviewProjectDoc,
  type ReeviewOriginalTimes,
  type ReeviewState,
  type ReeviewSummary,
  type ReeviewSyncSubtitle,
  type ReeviewTiming,
  type ReeviewVideo,
  type TimeMap,
} from "../shared/reeview";
import type { Issue, PackPlacementKind, PackVersionInfo, ProjectRemoveOutcome } from "../shared/types";
import { cleanAccessTier, type ContentAccessTier } from "../shared/access";
import { packStorage, type PackStorage } from "../shared/packMedia";
import { assertInside, studioRoot, writeFileAtomic } from "./paths";
import { validatePublishedReeview, validateReeviewDraft, validateReeviewStructure } from "./reeviewValidation";
import { decryptPack, encryptPack, packFileName } from "./crypto/pack";
import { highestVersionFile, placePack } from "./packVersions";
import { writePackCatalog } from "./packCatalog";
import { MAX_CONTENT_VERSION, VERSION_LOWER, VERSION_TAKEN } from "../shared/packNames";
import { buildZip, readZipStrict, ZIP_MAX_TOTAL, type ClipEntryName, type ZipEntryInput } from "./crypto/zip";
import { ensureStudioKeys, getAesKey } from "./keys";
import { packageDirFor, removeTree } from "./paths";
import { parseStrictJson } from "./validation";
import { migrateReeviewDraft } from "./contentMigration";
import { ffmpegBinary, FfmpegCancelled, inspectMedia, readAudioLoudness, runFfmpeg } from "./ffmpeg";
import {
  alignSubtitles,
  decodeSubtitleBytes,
  draftCues,
  parseSubtitleText,
  speechActivity,
  SPEECH_FRAME_MS,
  SUBTITLE_MAX_BYTES,
  SUBTITLE_MAX_CUES,
  subtitleMatch,
  type ReeviewSyncSuggestion,
} from "../shared/reeviewSync";
import { censorKey, clipCensorPlan, keptDurationMs, planIsPlain } from "../shared/reeviewCensor";
import {
  chooseEngine,
  clipArgs,
  pickFfAudio,
  previewArgs,
  previewCopiesVideo,
  REEVIEW_BROWSER_EXTENSIONS,
  REEVIEW_VIDEO_EXTENSIONS,
  SUBTITLE_EXTENSIONS,
  type ClipSize,
  type FfMedia,
} from "../shared/reeviewMedia";

/**
 * ReeView store (Studio 1.0.50). Kept apart from the song/ReeTalk project
 * database: a ReeView project is one film JSON, a link to the operator's video
 * and the clips cut from it.
 *
 *   <studio>/reeview/projects/<movieId>.json   project doc (draft, times, video link, clips)
 *   <studio>/reeview/clips/<sha24>.mp4          cut clips, content-addressed, read-only
 *   <studio>/reeview/previews/<id>-<key>-a<n>.mp4  timeline preview of a film only ffmpeg reads (1.0.52)
 *
 * The film itself is referenced, never copied (it can be several GB). If it is
 * moved the operator links it again; clips already cut keep working.
 */

export const REEVIEW_DRAFT_MAX_BYTES = 20 * 1024 * 1024;
export const REEVIEW_CLIP_MAX_BYTES = 400 * 1024 * 1024;
export { REEVIEW_VIDEO_EXTENSIONS, SUBTITLE_EXTENSIONS };
const PROJECT_ID = /^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLIP_ASSET = /^[0-9a-f]{24}\.mp4$/;

export function reeviewRoot(): string {
  return path.join(studioRoot(), "reeview");
}

function projectsDir(): string {
  return path.join(reeviewRoot(), "projects");
}

function clipsDir(): string {
  return path.join(reeviewRoot(), "clips");
}

function previewsDir(): string {
  return path.join(reeviewRoot(), "previews");
}

function docFile(projectId: string): string {
  if (!PROJECT_ID.test(projectId) || projectId.length > 80) throw new Error("invalid ReeView project id");
  return assertInside(projectsDir(), path.join(projectsDir(), `${projectId}.json`));
}

function now(): string {
  return new Date().toISOString();
}

/* ------------------------------------------------------------------------ */
/* Docs                                                                      */
/* ------------------------------------------------------------------------ */

/** Unique card ids of `value` that exist in the draft, in their stored order. */
function idList(value: unknown, cardIds: ReadonlySet<string>): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && cardIds.has(id)))] : [];
}

function normalizeDoc(raw: unknown, projectId: string): ReeviewProjectDoc {
  const src = (raw && typeof raw === "object" ? raw : {}) as Partial<ReeviewProjectDoc>;
  if (!isReeviewDraft(src.draft)) throw new Error(`ReeView project ${projectId} is damaged (no draft)`);
  const draft = src.draft;
  const cardIds = new Set(draft.cards.map((card) => card.id));
  const clips: Record<string, ReeviewClip> = {};
  for (const [cardId, clip] of Object.entries(src.clips ?? {})) {
    if (!clip || typeof clip !== "object" || !CLIP_ASSET.test(String(clip.assetId))) continue;
    if (cardIds.has(cardId)) clips[cardId] = clip;
  }
  const map = cleanTimeMap(src.map) ?? IDENTITY_MAP;
  return {
    version: 1,
    id: projectId,
    createdAt: typeof src.createdAt === "string" ? src.createdAt : now(),
    updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : now(),
    sourceName: typeof src.sourceName === "string" ? src.sourceName : "",
    sourceSha256: typeof src.sourceSha256 === "string" ? src.sourceSha256 : "",
    draft,
    original: src.original && typeof src.original === "object" && src.original.cards ? src.original : originalTimesOf(draft),
    // Before 1.0.53 the hand-placed cards were stored as `confirmed`.
    pinned: idList(src.pinned ?? (src as { confirmed?: unknown }).confirmed, cardIds),
    needsFix: idList(src.needsFix, cardIds),
    map,
    ...(src.video && typeof src.video === "object" && typeof src.video.path === "string" ? { video: src.video } : {}),
    clips,
    contentVersionCode: Number.isInteger(src.contentVersionCode) && (src.contentVersionCode as number) > 0 ? (src.contentVersionCode as number) : 1,
    exports: Array.isArray(src.exports) ? src.exports : [],
    ...(validSyncSubtitle(src.syncSubtitle) ? { syncSubtitle: src.syncSubtitle } : {}),
    ...(cleanAccessTier(src.access) ? { access: cleanAccessTier(src.access)! } : {}),
  };
}

function validSyncSubtitle(value: unknown): value is ReeviewSyncSubtitle {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ReeviewSyncSubtitle>;
  return (
    typeof item.fileName === "string" &&
    typeof item.sha256 === "string" &&
    typeof item.match === "number" &&
    typeof item.addedAt === "string" &&
    Array.isArray(item.cues) &&
    item.cues.length <= SUBTITLE_MAX_CUES &&
    item.cues.every((cue) => Array.isArray(cue) && cue.length === 2 && Number.isFinite(cue[0]) && Number.isFinite(cue[1]) && cue[1] > cue[0])
  );
}

export function readReeviewDoc(projectId: string): ReeviewProjectDoc {
  const file = docFile(projectId);
  if (!fs.existsSync(file)) throw new Error(`no ReeView project ${projectId} / پروژهٔ ReeView «${projectId}» پیدا نشد`);
  return normalizeDoc(JSON.parse(fs.readFileSync(file, "utf8")), projectId);
}

export function writeReeviewDoc(doc: ReeviewProjectDoc): ReeviewProjectDoc {
  const next = normalizeDoc({ ...doc, updatedAt: now() }, doc.id);
  writeFileAtomic(docFile(doc.id), JSON.stringify(next, null, 2));
  return next;
}

export function reeviewProjectExists(projectId: string): boolean {
  try {
    return fs.existsSync(docFile(projectId));
  } catch {
    return false;
  }
}

export function listReeviewProjects(): ReeviewSummary[] {
  const dir = projectsDir();
  if (!fs.existsSync(dir)) return [];
  const out: ReeviewSummary[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const doc = readReeviewDoc(name.slice(0, -5));
      out.push(summaryOf(doc, validateReeviewDraft(doc.draft, doc.video?.durationMs)));
    } catch {
      /* a damaged doc is skipped, not fatal for the library */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Delete a film project (1.0.73): its project file, previews and every cut
 * clip no other film still uses (clips are stored by content, so two films can
 * share one). `deletePackages` also deletes the film's package folder in the
 * archive (`.rdpack` versions and `catalog.json`); without it the packs stay.
 */
export function deleteReeviewProject(projectId: string, options: { archiveRoot?: string; deletePackages?: boolean } = {}): ProjectRemoveOutcome {
  const file = docFile(projectId);
  let doc: ReeviewProjectDoc | null = null;
  try {
    doc = fs.existsSync(file) ? readReeviewDoc(projectId) : null;
  } catch {
    doc = null;
  }
  const movieId = doc?.draft.movieId ?? null;
  const otherIds = fs.existsSync(projectsDir())
    ? fs.readdirSync(projectsDir()).filter((name) => name.endsWith(".json") && name !== `${projectId}.json`).map((name) => name.slice(0, -5))
    : [];
  let unreadable = 0;
  const otherDocs = otherIds.flatMap((id) => {
    try {
      return [readReeviewDoc(id)];
    } catch {
      unreadable += 1;
      return [];
    }
  });
  const sharedWith = movieId ? otherDocs.filter((item) => item.draft.movieId === movieId).length : 0;
  if (fs.existsSync(file)) fs.rmSync(file);
  removePreviews(projectId);
  // Clips no remaining film refers to: this film's, and leftovers of earlier
  // recuts. With an unreadable project file around only this film's own clips go.
  const used = new Set(otherDocs.flatMap((item) => Object.values(item.clips).map((clip) => clip.assetId)));
  const own = new Set(Object.values(doc?.clips ?? {}).map((clip) => clip.assetId));
  if (fs.existsSync(clipsDir())) {
    for (const name of fs.readdirSync(clipsDir())) {
      if (!CLIP_ASSET.test(name) || used.has(name)) continue;
      if (unreadable === 0 || own.has(name)) fs.rmSync(path.join(clipsDir(), name), { force: true });
    }
  }
  const packageDir = options.archiveRoot && doc && movieId ? packageDirFor(options.archiveRoot, doc.draft.targetLanguage, movieId) : null;
  let packagesDeleted = false;
  if (options.deletePackages && packageDir && sharedWith === 0 && fs.existsSync(packageDir)) {
    removeTree(packageDir);
    packagesDeleted = true;
  }
  return { exportsRemoved: doc?.exports.length ?? 0, packageDir, packagesDeleted, sharedWith };
}

/* ------------------------------------------------------------------------ */
/* Import                                                                    */
/* ------------------------------------------------------------------------ */

export interface ReeviewImportOutcome {
  projectId: string;
  title: string;
  replaced: boolean;
  cards: number;
  warnings: number;
  /** Cards whose clip and confirmation were kept on a re-import (same id, same times). */
  kept: string[];
}

/** True when the bytes look like a ReeView JSON (cheap sniff before the full parse). */
export function looksLikeReeview(bytes: Buffer): boolean {
  const head = bytes.subarray(0, Math.min(bytes.length, 4096)).toString("utf8");
  return /"contentType"\s*:\s*"reeview"/.test(head) || /"contentType"\s*:\s*"reeview"/.test(bytes.toString("utf8"));
}

function formatList(issues: readonly Issue[]): string {
  const shown = issues.slice(0, 12).map((item) => `• ${item.path}: ${item.message}`);
  return shown.join("\n") + (issues.length > 12 ? `\n… +${issues.length - 12}` : "");
}

/**
 * Imports the content agent's JSON. A film already in the studio (same
 * movieId) gets the new content; its video link stays, and the clip and
 * confirmation of every card whose id and times did not change are kept.
 */
export function importReeviewDraft(filePath: string): ReeviewImportOutcome {
  const stat = fs.statSync(filePath);
  if (stat.size > REEVIEW_DRAFT_MAX_BYTES) throw new Error("the ReeView JSON is larger than 20 MB");
  const bytes = fs.readFileSync(filePath);
  return importReeviewBytes(bytes, path.basename(filePath));
}

export function importReeviewBytes(bytes: Buffer, sourceName: string): ReeviewImportOutcome {
  let parsed: unknown;
  try {
    parsed = parseStrictJson(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`the JSON cannot be read / جیسون خوانده نشد: ${error instanceof Error ? error.message : String(error)}`);
  }
  // 1.0.74: a film written before sentences & notes (card idioms) moves first.
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) migrateReeviewDraft(parsed as Record<string, unknown>);
  const structure = validateReeviewStructure(parsed);
  if (structure.length) throw new Error(`the ReeView JSON does not match the contract / جیسون با قرارداد ReeView نمی‌خواند:\n${formatList(structure)}`);
  const draft = parsed as ReeviewDraft;
  const issues = validateReeviewDraft(draft);
  const errors = issues.filter((item) => item.severity === "error");
  if (errors.length) throw new Error(`the ReeView JSON has errors / جیسون خطا دارد:\n${formatList(errors)}`);
  const projectId = draft.movieId;
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  const original = originalTimesOf(draft);
  if (!reeviewProjectExists(projectId)) {
    const doc: ReeviewProjectDoc = {
      version: 1,
      id: projectId,
      createdAt: now(),
      updatedAt: now(),
      sourceName,
      sourceSha256: sha,
      draft,
      original,
      pinned: [],
      needsFix: [],
      map: IDENTITY_MAP,
      clips: {},
      contentVersionCode: 1,
      exports: [],
    };
    writeReeviewDoc(doc);
    return { projectId, title: draft.title.fa, replaced: false, cards: draft.cards.length, warnings: issues.length, kept: [] };
  }
  const previous = readReeviewDoc(projectId);
  const kept: string[] = [];
  const clips: Record<string, ReeviewClip> = {};
  const pinned: string[] = [];
  const needsFix: string[] = [];
  const shift = (ms: number): number => applyTimeMap(ms, previous.map);
  for (const card of draft.cards) {
    const old = previous.draft.cards.find((item) => item.id === card.id);
    const oldOriginal = previous.original.cards[card.id];
    // Same subtitle times as before: the operator's corrected times, clip and marks still apply.
    if (old && oldOriginal && oldOriginal[0] === card.startMs && oldOriginal[1] === card.endMs) {
      card.startMs = old.startMs;
      card.endMs = old.endMs;
      for (const line of card.lines) {
        const oldLine = old.lines.find((item) => item.id === line.id);
        const oldLineOriginal = previous.original.lines[line.id];
        if (oldLine && oldLineOriginal && oldLineOriginal[0] === line.startMs && oldLineOriginal[1] === line.endMs) {
          line.startMs = oldLine.startMs;
          line.endMs = oldLine.endMs;
        } else {
          // A new sentence in a kept card: on the film's clock like the rest (1.0.53).
          line.startMs = shift(line.startMs);
          line.endMs = shift(line.endMs);
        }
      }
      if (previous.clips[card.id]) clips[card.id] = previous.clips[card.id];
      if (previous.pinned.includes(card.id)) pinned.push(card.id);
      if (previous.needsFix.includes(card.id)) needsFix.push(card.id);
      kept.push(card.id);
    } else {
      // New subtitle times: the film's offset and speed already found apply to them too (1.0.53).
      card.startMs = shift(card.startMs);
      card.endMs = shift(card.endMs);
      for (const line of card.lines) {
        line.startMs = shift(line.startMs);
        line.endMs = shift(line.endMs);
      }
    }
  }
  writeReeviewDoc({ ...previous, sourceName, sourceSha256: sha, draft, original, clips, pinned, needsFix });
  return { projectId, title: draft.title.fa, replaced: true, cards: draft.cards.length, warnings: issues.length, kept };
}

/* ------------------------------------------------------------------------ */
/* Editing                                                                   */
/* ------------------------------------------------------------------------ */

/**
 * Saves the edited draft (editor, timeline). Incomplete content is allowed
 * while editing (the issues are reported); the shape and the movie id are not.
 */
export function saveReeviewDraft(projectId: string, draft: unknown, renamed: Record<string, string> = {}, timing?: Partial<ReeviewTiming>): ReeviewProjectDoc {
  let doc = readReeviewDoc(projectId);
  if (Object.keys(renamed).length && isReeviewDraft(draft) && Array.isArray(draft.cards)) {
    // Cards added or removed in the studio: subtitle times, clips and marks follow their card.
    const cardIds = draft.cards.map((card) => card.id);
    const lineIds = draft.cards.flatMap((card) => (Array.isArray(card.lines) ? card.lines.map((line) => line.id) : []));
    const rekey = (ids: readonly string[]): string[] => Object.keys(rekeyIds(Object.fromEntries(ids.map((id) => [id, true])), renamed, cardIds));
    doc = {
      ...doc,
      original: { cards: rekeyIds(doc.original.cards, renamed, cardIds), lines: rekeyIds(doc.original.lines, renamed, lineIds) },
      clips: rekeyIds(doc.clips, renamed, cardIds),
      pinned: rekey(doc.pinned),
      needsFix: rekey(doc.needsFix),
    };
  }
  checkDraft(doc, draft);
  // Original times of cards added in the studio are their current times.
  const original = structuredClone(doc.original);
  for (const card of draft.cards) {
    original.cards[card.id] ??= [card.startMs, card.endMs];
    for (const line of card.lines) original.lines[line.id] ??= [line.startMs, line.endMs];
  }
  return writeReeviewDoc(withTiming({ ...doc, draft, original }, timing));
}

function checkDraft(doc: ReeviewProjectDoc, draft: unknown): asserts draft is ReeviewDraft {
  if (!isReeviewDraft(draft) || !Array.isArray(draft.cards) || draft.cards.length === 0) throw new Error("not a ReeView draft");
  if (draft.movieId !== doc.draft.movieId) throw new Error("movieId cannot change (it is the project id); import a new JSON instead");
  if (JSON.stringify(draft).length > REEVIEW_DRAFT_MAX_BYTES) throw new Error("the draft is larger than 20 MB");
}

function checkMap(map: TimeMap): TimeMap {
  if (!Number.isFinite(map.rate) || map.rate < 0.9 || map.rate > 1.1) throw new Error("rate must be between 0.9 and 1.1");
  if (!Number.isFinite(map.offsetMs) || Math.abs(map.offsetMs) > 3_600_000) throw new Error("offset must be within one hour");
  const clean = cleanTimeMap(map);
  if (!clean) throw new Error("the time map points are invalid (out of order, too close or running backwards)");
  return clean;
}

/** Applies the given timing lists and map; the lists keep only cards of the doc's draft. */
function withTiming(doc: ReeviewProjectDoc, timing: Partial<ReeviewTiming> | undefined): ReeviewProjectDoc {
  const ids = new Set(doc.draft.cards.map((card) => card.id));
  return {
    ...doc,
    pinned: idList(timing?.pinned ?? doc.pinned, ids),
    needsFix: idList(timing?.needsFix ?? doc.needsFix, ids),
    map: timing?.map ? checkMap(timing.map) : doc.map,
  };
}

export function setReeviewTiming(projectId: string, input: Partial<ReeviewTiming>): ReeviewProjectDoc {
  return writeReeviewDoc(withTiming(readReeviewDoc(projectId), input));
}

export interface ReeviewRestoreInput extends ReeviewTiming {
  draft: unknown;
  original: ReeviewOriginalTimes;
  /** Clips the restored state had; used for cards that have none now (a removed card coming back). */
  clips: Record<string, ReeviewClip>;
  /** Id changes from the current draft to the restored one (the reverse of an added or removed card). */
  renamed: Record<string, string>;
}

function validClip(value: unknown): value is ReeviewClip {
  if (!value || typeof value !== "object") return false;
  const clip = value as Record<string, unknown>;
  const numbers = ["bytes", "durationMs", "width", "height", "startMs", "endMs"].every((key) => typeof clip[key] === "number" && Number.isFinite(clip[key]));
  return (
    numbers &&
    typeof clip.assetId === "string" &&
    CLIP_ASSET.test(clip.assetId) &&
    typeof clip.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(clip.sha256) &&
    typeof clip.videoKey === "string" &&
    typeof clip.cutAt === "string" &&
    reeviewClipPath(clip.assetId) !== null
  );
}

function validPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every((item) => typeof item === "number" && Number.isFinite(item) && item >= 0);
}

/**
 * Undo / redo of the studio (1.0.53): puts back an earlier draft with its
 * subtitle times, marks and map. Clips cut since then stay (they follow their
 * card through `renamed`); a card that comes back gets its old clip again
 * when the file is still there. A clip whose times no longer match shows as
 * stale, like after any edit.
 */
export function restoreReeview(projectId: string, input: ReeviewRestoreInput): ReeviewProjectDoc {
  const doc = readReeviewDoc(projectId);
  const draft = input.draft;
  checkDraft(doc, draft);
  const cardIds = draft.cards.map((card) => card.id);
  const clips = rekeyIds(doc.clips, input.renamed ?? {}, cardIds);
  for (const id of cardIds) if (!clips[id] && validClip(input.clips?.[id])) clips[id] = input.clips[id];
  const original: ReeviewOriginalTimes = { cards: {}, lines: {} };
  for (const card of draft.cards) {
    const cardTimes = input.original?.cards?.[card.id];
    original.cards[card.id] = validPair(cardTimes) ? [cardTimes[0], cardTimes[1]] : (doc.original.cards[card.id] ?? [card.startMs, card.endMs]);
    for (const line of card.lines) {
      const lineTimes = input.original?.lines?.[line.id];
      original.lines[line.id] = validPair(lineTimes) ? [lineTimes[0], lineTimes[1]] : (doc.original.lines[line.id] ?? [line.startMs, line.endMs]);
    }
  }
  return writeReeviewDoc(withTiming({ ...doc, draft, original, clips }, input));
}

/* ------------------------------------------------------------------------ */
/* Video                                                                     */
/* ------------------------------------------------------------------------ */

const KEY_CHUNK = 4 * 1024 * 1024;

/** sha256 over the size and the first and last 4 MiB: identifies a multi-GB file in milliseconds. */
export function videoKeyOf(file: string): { key: string; bytes: number; mtimeMs: number } {
  const stat = fs.statSync(file);
  const hash = crypto.createHash("sha256").update(String(stat.size));
  const fd = fs.openSync(file, "r");
  try {
    const head = Buffer.alloc(Math.min(KEY_CHUNK, stat.size));
    fs.readSync(fd, head, 0, head.length, 0);
    hash.update(head);
    if (stat.size > KEY_CHUNK) {
      const tail = Buffer.alloc(Math.min(KEY_CHUNK, stat.size - head.length));
      fs.readSync(fd, tail, 0, tail.length, stat.size - tail.length);
      hash.update(tail);
    }
  } finally {
    fs.closeSync(fd);
  }
  return { key: hash.digest("hex"), bytes: stat.size, mtimeMs: stat.mtimeMs };
}

export function linkReeviewVideo(projectId: string, file: string): ReeviewProjectDoc {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (!(REEVIEW_VIDEO_EXTENSIONS as readonly string[]).includes(extension)) throw new Error(`video must be ${REEVIEW_VIDEO_EXTENSIONS.join(", ")}`);
  if (!(REEVIEW_BROWSER_EXTENSIONS as readonly string[]).includes(extension) && !ffmpegBinary())
    throw new Error(`.${extension} needs ffmpeg, which is missing from this installation / فرمت ‎.${extension}‎ به ffmpeg نیاز دارد که در این نصب نیست`);
  const doc = readReeviewDoc(projectId);
  const { key, bytes, mtimeMs } = videoKeyOf(file);
  if (bytes < 1024) throw new Error("the video file is empty");
  const same = doc.video?.key === key;
  if (!same) removePreviews(projectId);
  const video: ReeviewVideo = {
    ...(same ? doc.video : {}),
    path: path.resolve(file),
    fileName: path.basename(file),
    bytes,
    mtimeMs,
    key,
    linkedAt: now(),
  };
  return writeReeviewDoc({ ...doc, video });
}

/** What the renderer found when it opened the video (mediabunny). */
export function saveReeviewVideoProbe(
  projectId: string,
  probe: Partial<Pick<ReeviewVideo, "durationMs" | "width" | "height" | "videoCodec" | "audioCodec" | "canDecodeVideo" | "canDecodeAudio" | "audioTracks">> & {
    audioTrackId?: number | null;
  },
): ReeviewProjectDoc {
  const doc = readReeviewDoc(projectId);
  if (!doc.video) throw new Error("no video linked");
  const clean: Partial<ReeviewVideo> = {};
  if (Number.isFinite(probe.durationMs) && (probe.durationMs as number) > 0) clean.durationMs = Math.round(probe.durationMs as number);
  if (Number.isInteger(probe.width)) clean.width = probe.width;
  if (Number.isInteger(probe.height)) clean.height = probe.height;
  if (typeof probe.videoCodec === "string") clean.videoCodec = probe.videoCodec.slice(0, 40);
  if (typeof probe.audioCodec === "string") clean.audioCodec = probe.audioCodec.slice(0, 40);
  if (typeof probe.canDecodeVideo === "boolean") clean.canDecodeVideo = probe.canDecodeVideo;
  if (typeof probe.canDecodeAudio === "boolean") clean.canDecodeAudio = probe.canDecodeAudio;
  if (Array.isArray(probe.audioTracks)) {
    clean.audioTracks = probe.audioTracks.slice(0, 32).flatMap((track) =>
      track && Number.isInteger(track.id)
        ? [
            {
              id: track.id,
              language: String(track.language ?? "und").slice(0, 8),
              ...(track.name ? { name: String(track.name).slice(0, 80) } : {}),
              ...(track.codec ? { codec: String(track.codec).slice(0, 40) } : {}),
              ...(Number.isInteger(track.channels) ? { channels: track.channels } : {}),
              decodable: track.decodable === true,
            },
          ]
        : [],
    );
  }
  if (probe.audioTrackId === null) delete doc.video.audioTrackId;
  else if (Number.isInteger(probe.audioTrackId)) clean.audioTrackId = probe.audioTrackId as number;
  return writeReeviewDoc({ ...doc, video: { ...doc.video, ...clean } });
}

/** The linked film, when it is still where it was (same size). */
export function reeviewVideoPath(projectId: string): string | null {
  try {
    const doc = readReeviewDoc(projectId);
    if (!doc.video) return null;
    const stat = fs.statSync(doc.video.path);
    return stat.isFile() && stat.size === doc.video.bytes ? doc.video.path : null;
  } catch {
    return null;
  }
}

export function reeviewVideoMime(file: string): string {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (extension === "mkv") return "video/x-matroska";
  if (extension === "webm") return "video/webm";
  if (extension === "mov") return "video/quicktime";
  return "video/mp4";
}

/* ------------------------------------------------------------------------ */
/* Any format through ffmpeg (1.0.52)                                        */
/* ------------------------------------------------------------------------ */

function removePreviews(projectId: string, withSpeech = true): void {
  // "<id>-<key12>-a<n>.mp4" (and the sync loudness "….speech1"): exact pattern, so "en-a" never touches "en-a-b".
  const pattern = withSpeech ? /^[0-9a-f]{12}-a\d+\.(mp4|speech1)(\.part)?$/ : /^[0-9a-f]{12}-a\d+\.mp4(\.part)?$/;
  const own = (name: string): boolean => name.startsWith(`${projectId}-`) && pattern.test(name.slice(projectId.length + 1));
  try {
    for (const name of fs.readdirSync(previewsDir())) if (own(name)) fs.rmSync(path.join(previewsDir(), name), { force: true });
  } catch {
    /* no previews yet */
  }
}

/** The audio stream the clips (and the preview) use, as an ffmpeg stream index. */
function chosenFfAudio(doc: ReeviewProjectDoc): number | null {
  const tracks = doc.video?.audioTracks ?? [];
  return pickAudioTrack(tracks, doc.draft.targetLanguage, doc.video?.audioTrackId)?.id ?? null;
}

function previewFileName(doc: ReeviewProjectDoc, audioIndex: number): string {
  return `${doc.id}-${doc.video!.key.slice(0, 12)}-a${audioIndex}.mp4`;
}

/** The ffmpeg preview of the film, when it exists and carries the chosen audio. */
export function reeviewPreviewPath(projectId: string, doc = readReeviewDoc(projectId)): string | null {
  const preview = doc.video?.preview;
  const audio = chosenFfAudio(doc);
  if (!doc.video || doc.video.engine !== "ffmpeg" || !preview || audio === null || preview.audioTrackId !== audio) return null;
  if (preview.fileName !== previewFileName(doc, audio)) return null;
  const file = assertInside(previewsDir(), path.join(previewsDir(), preview.fileName));
  try {
    return fs.statSync(file).size === preview.bytes ? file : null;
  } catch {
    return null;
  }
}

/** What the renderer plays: the film itself, or its ffmpeg preview. */
export function reeviewPlayablePath(projectId: string): string | null {
  try {
    const doc = readReeviewDoc(projectId);
    if (doc.video?.engine === "ffmpeg") return reeviewVideoPath(projectId) ? reeviewPreviewPath(projectId, doc) : null;
    return reeviewVideoPath(projectId);
  } catch {
    return null;
  }
}

export function reeviewPlayableMime(file: string): string {
  return path.dirname(file) === previewsDir() ? "video/mp4" : reeviewVideoMime(file);
}

/** Opens the film with ffmpeg; `ffmpeg` engine fills every probe field, `browser` leaves the probe to the renderer. */
async function ffInspect(doc: ReeviewProjectDoc): Promise<{ media: FfMedia; engine: "browser" | "ffmpeg"; reasons: string[] }> {
  const media = await inspectMedia(doc.video!.path);
  const { engine, reasons } = chooseEngine(media, path.extname(doc.video!.path), REEVIEW_TRACK_LANGUAGES[doc.draft.targetLanguage] ?? []);
  return { media, engine, reasons };
}

/**
 * Decides who reads the linked film. Called after linking (and again with
 * `force` when the renderer could not decode a film it was given). Without
 * ffmpeg (a development checkout) the renderer probe decides, as in 1.0.50.
 */
export async function inspectReeviewVideo(projectId: string, force = false): Promise<ReeviewProjectDoc> {
  let doc = readReeviewDoc(projectId);
  if (!doc.video) throw new Error("no video linked");
  if (!ffmpegBinary()) {
    if (force) throw new Error("ffmpeg is missing from this installation / ffmpeg در نصب پیدا نشد");
    return doc;
  }
  if (!force && doc.video.engine) return doc;
  const { media, engine: decided, reasons } = await ffInspect(doc);
  if (!media.video) throw new Error("the file has no video track / فایل تصویر ندارد");
  if (media.audio.length === 0) throw new Error("the file has no audio track / فایل صدا ندارد");
  const engine = force ? "ffmpeg" : decided;
  doc = readReeviewDoc(projectId);
  if (!doc.video) throw new Error("no video linked");
  const base = { ...doc.video, engine, container: media.container, engineReasons: force ? [...reasons, "browser decode failed"] : reasons };
  if (engine === "browser") return writeReeviewDoc({ ...doc, video: base });
  const audioTracks = media.audio.map((item) => ({
    id: item.index,
    language: item.language,
    ...(item.title ? { name: item.title } : {}),
    codec: item.codec,
    ...(item.channels ? { channels: item.channels } : {}),
    decodable: true,
  }));
  const keepChoice = doc.video.engine === "ffmpeg" && base.audioTrackId !== undefined && audioTracks.some((item) => item.id === base.audioTrackId);
  const video: ReeviewVideo = {
    ...base,
    ...(media.durationMs ? { durationMs: media.durationMs } : {}),
    width: media.video.displayWidth,
    height: media.video.displayHeight,
    videoCodec: media.video.codec,
    audioCodec: audioTracks[0].codec,
    canDecodeVideo: true,
    canDecodeAudio: true,
    audioTracks,
  };
  if (!keepChoice) delete video.audioTrackId;
  return writeReeviewDoc({ ...doc, video });
}

export interface FfProgress {
  projectId: string;
  /** "sync" (1.0.58): listening to the film for the automatic sync. */
  phase: "preview" | "cut" | "sync";
  /** 0..1 of the current step. */
  fraction: number;
  cardId?: string;
  index?: number;
  total?: number;
  /** Set once a clip is stored (the renderer reloads the state). */
  stored?: string;
}

let ffJob: { projectId: string; controller: AbortController } | null = null;

function startJob(projectId: string): AbortController {
  if (ffJob) throw new Error("ffmpeg is already working on a film / ffmpeg مشغول کار دیگری است");
  const controller = new AbortController();
  ffJob = { projectId, controller };
  return controller;
}

export function cancelReeviewFfmpeg(): void {
  ffJob?.controller.abort();
}

/**
 * Builds the timeline preview for a film only ffmpeg reads. H.264 video is
 * copied (a minute or two for a feature film), other codecs become a light
 * 540p. It stays in the studio cache and is never packed.
 */
export async function buildReeviewPreview(projectId: string, onProgress: (progress: FfProgress) => void): Promise<ReeviewProjectDoc> {
  let doc = readReeviewDoc(projectId);
  if (!doc.video || doc.video.engine !== "ffmpeg") throw new Error("this film plays without a preview");
  if (!reeviewVideoPath(projectId)) throw new Error("the film file was not found; link it again / فایل فیلم پیدا نشد");
  if (reeviewPreviewPath(projectId, doc)) return doc;
  const audio = chosenFfAudio(doc);
  if (audio === null) throw new Error("the film has no audio track");
  const controller = startJob(projectId);
  try {
    const media = await inspectMedia(doc.video.path);
    if (!media.video) throw new Error("the film has no video stream");
    const fileName = previewFileName(doc, audio);
    fs.mkdirSync(previewsDir(), { recursive: true });
    const target = assertInside(previewsDir(), path.join(previewsDir(), fileName));
    const part = `${target}.part`;
    const total = media.durationMs ?? doc.video.durationMs ?? 0;
    onProgress({ projectId, phase: "preview", fraction: 0 });
    // One preview per film: the one for another audio track goes first (it can be GBs). The sync loudness stays.
    removePreviews(projectId, false);
    try {
      await runFfmpeg(previewArgs(doc.video.path, media, audio, part), {
        signal: controller.signal,
        onTime: (ms) => total > 0 && onProgress({ projectId, phase: "preview", fraction: Math.min(1, ms / total) }),
      });
      fs.renameSync(part, target);
    } finally {
      fs.rmSync(part, { force: true });
    }
    const bytes = fs.statSync(target).size;
    const check = await inspectMedia(target);
    doc = readReeviewDoc(projectId);
    if (!doc.video) throw new Error("no video linked");
    onProgress({ projectId, phase: "preview", fraction: 1 });
    return writeReeviewDoc({
      ...doc,
      video: {
        ...doc.video,
        ...(check.durationMs && !doc.video.durationMs ? { durationMs: check.durationMs } : {}),
        preview: { fileName, audioTrackId: audio, bytes, copiedVideo: previewCopiesVideo(media.video), builtAt: now() },
      },
    });
  } finally {
    ffJob = null;
  }
}

/* ------------------------------------------------------------------------ */
/* Automatic sync from the film's audio (1.0.58)                             */
/* ------------------------------------------------------------------------ */

/** Reads a subtitle file (SRT, ASS/SSA, WebVTT) for the sync; only its cue times are kept. */
export function readSyncSubtitle(projectId: string, file: string): ReeviewSyncSubtitle {
  const doc = readReeviewDoc(projectId);
  const extension = path.extname(file).slice(1).toLowerCase();
  if (!(SUBTITLE_EXTENSIONS as readonly string[]).includes(extension))
    throw new Error("the subtitle must be .srt, .ass, .ssa or .vtt / زیرنویس باید srt، ass، ssa یا vtt باشد");
  const bytes = fs.readFileSync(file);
  if (bytes.length > SUBTITLE_MAX_BYTES) throw new Error("the subtitle file is larger than 8 MB");
  const cues = parseSubtitleText(decodeSubtitleBytes(bytes));
  if (cues.length < 20) throw new Error(`only ${cues.length} lines were found in the subtitle / در این زیرنویس فقط ${cues.length} خط پیدا شد`);
  const times = cues.map((cue): [number, number] => [cue.startMs, cue.endMs]);
  return {
    fileName: path.basename(file),
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    cues: times,
    match: subtitleMatch(times, doc.original.lines),
    addedAt: now(),
  };
}

/** Keeps (or with null forgets) the subtitle file the sync listens with. */
export function setSyncSubtitle(projectId: string, subtitle: ReeviewSyncSubtitle | null): ReeviewProjectDoc {
  const doc = readReeviewDoc(projectId);
  const { syncSubtitle: _old, ...rest } = doc;
  return writeReeviewDoc(subtitle ? { ...rest, syncSubtitle: subtitle } : rest);
}

function speechFileName(doc: ReeviewProjectDoc, stream: number): string {
  return `${doc.id}-${doc.video!.key.slice(0, 12)}-a${stream}.speech1`;
}

/**
 * Listens to the film and proposes a map from the subtitle clock to the film
 * (nothing is changed: the operator sees the drift and applies it, undoable).
 * The loudness of the chosen audio track is cached next to the previews, so a
 * second run (another subtitle, more hand-placed cards) takes a second.
 */
export async function autoSyncReeview(projectId: string, onProgress: (progress: FfProgress) => void): Promise<ReeviewSyncSuggestion> {
  const doc = readReeviewDoc(projectId);
  if (!doc.video) throw new Error("link the film first / اول فیلم را وصل کنید");
  const film = reeviewVideoPath(projectId);
  if (!film) throw new Error("the film file was not found; link it again / فایل فیلم پیدا نشد");
  if (!ffmpegBinary()) throw new Error("ffmpeg is missing from this installation / ffmpeg در نصب پیدا نشد");
  const controller = startJob(projectId);
  try {
    onProgress({ projectId, phase: "sync", fraction: 0 });
    const media = await inspectMedia(film);
    // The track the clips use (ffmpeg films), else the original-language one (browser films keep other track ids).
    const chosen = doc.video.engine === "ffmpeg" ? (chosenFfAudio(doc) ?? undefined) : undefined;
    const track = pickFfAudio(media.audio, REEVIEW_TRACK_LANGUAGES[doc.draft.targetLanguage] ?? [], chosen);
    if (!track) throw new Error("the film has no audio track / فیلم صدا ندارد");
    fs.mkdirSync(previewsDir(), { recursive: true });
    const cache = assertInside(previewsDir(), path.join(previewsDir(), speechFileName(doc, track.index)));
    let loudness: Uint8Array | null = null;
    let cached = false;
    try {
      const stored = fs.readFileSync(cache);
      if (stored.length > 0) {
        loudness = new Uint8Array(stored.buffer, stored.byteOffset, stored.length);
        cached = true;
      }
    } catch {
      /* not read yet */
    }
    if (!loudness) {
      const total = media.durationMs ?? doc.video.durationMs ?? 0;
      loudness = await readAudioLoudness(film, track.index, {
        channels: track.channels,
        signal: controller.signal,
        onTime: (ms) => total > 0 && onProgress({ projectId, phase: "sync", fraction: Math.min(0.95, (ms / total) * 0.95) }),
      });
      if (loudness.length === 0) throw new Error("no audio could be read from the film / صدای فیلم خوانده نشد");
      writeFileAtomic(cache, Buffer.from(loudness.buffer, loudness.byteOffset, loudness.length));
    }
    onProgress({ projectId, phase: "sync", fraction: 0.97 });
    const current = readReeviewDoc(projectId);
    const subtitle = current.syncSubtitle;
    const cues = subtitle ? subtitle.cues.map(([startMs, endMs]) => ({ startMs, endMs })) : draftCues(current.original.lines);
    const fixed = anchorsOf(current.draft, current.original, new Set(current.pinned));
    const cards = current.draft.cards.map((card) => ({
      id: card.id,
      lines: card.lines.map((line) => current.original.lines[line.id]).filter((pair): pair is [number, number] => Array.isArray(pair)),
    }));
    const result = alignSubtitles({ activity: speechActivity(loudness), frameMs: SPEECH_FRAME_MS, cues, cards, fixed });
    onProgress({ projectId, phase: "sync", fraction: 1 });
    return {
      ...result,
      source: subtitle ? "subtitle" : "draft",
      subtitleName: subtitle?.fileName ?? null,
      subtitleMatch: subtitle ? subtitle.match : null,
      cueCount: cues.length,
      filmMs: loudness.length * SPEECH_FRAME_MS,
      audioTrack: { id: track.index, language: track.language, channels: track.channels },
      cached,
      anchors: fixed.length,
      at: now(),
    };
  } finally {
    ffJob = null;
  }
}

export interface FfCutOutcome {
  made: number;
  errors: string[];
  cancelled: boolean;
  doc: ReeviewProjectDoc;
}

/**
 * Cuts the given cards from the original film with ffmpeg, one after
 * another; each clip is stored (same checks as a mediabunny clip) before the
 * next starts, so a failure or a cancel keeps what was made.
 */
export async function cutReeviewClipsWithFfmpeg(
  projectId: string,
  cardIds: readonly string[],
  size: ClipSize,
  onProgress: (progress: FfProgress) => void,
): Promise<FfCutOutcome> {
  const doc = readReeviewDoc(projectId);
  if (!doc.video) throw new Error("no video linked");
  const film = reeviewVideoPath(projectId);
  if (!film) throw new Error("the film file was not found; link it again / فایل فیلم پیدا نشد");
  const audio = chosenFfAudio(doc);
  if (audio === null) throw new Error("the film has no audio track");
  const videoKey = doc.video.key;
  const controller = startJob(projectId);
  const errors: string[] = [];
  let made = 0;
  let cancelled = false;
  const work = path.join(reeviewRoot(), "work");
  try {
    const media = await inspectMedia(film);
    fs.mkdirSync(work, { recursive: true });
    const cards = cardIds.map((id) => doc.draft.cards.find((card) => card.id === id)).filter((card): card is NonNullable<typeof card> => !!card);
    for (const [index, card] of cards.entries()) {
      if (controller.signal.aborted) {
        cancelled = true;
        break;
      }
      const plan = clipCensorPlan(card);
      const length = card.endMs - card.startMs;
      onProgress({ projectId, phase: "cut", cardId: card.id, index, total: cards.length, fraction: 0 });
      const output = path.join(work, `${projectId}-${card.id}-${crypto.randomBytes(3).toString("hex")}.mp4`);
      try {
        const { args, width, height } = clipArgs({
          input: film,
          media,
          audioIndex: audio,
          startMs: card.startMs,
          endMs: card.endMs,
          size,
          output,
          ...(planIsPlain(plan, length) ? {} : { censor: plan }),
        });
        await runFfmpeg(args, {
          signal: controller.signal,
          onTime: (ms) =>
            onProgress({ projectId, phase: "cut", cardId: card.id, index, total: cards.length, fraction: Math.min(1, ms / Math.max(1, keptDurationMs(card))) }),
        });
        const check = await inspectMedia(output);
        storeReeviewClip(projectId, card.id, fs.readFileSync(output), {
          startMs: card.startMs,
          endMs: card.endMs,
          videoKey,
          durationMs: check.durationMs ?? 0,
          width,
          height,
          videoCodec: "avc",
          audioCodec: "aac",
          censorKey: plan.key,
        });
        made += 1;
        onProgress({ projectId, phase: "cut", cardId: card.id, index, total: cards.length, fraction: 1, stored: card.id });
      } catch (error) {
        if (error instanceof FfmpegCancelled) {
          cancelled = true;
          break;
        }
        errors.push(`${card.id}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        fs.rmSync(output, { force: true });
      }
    }
  } finally {
    ffJob = null;
  }
  return { made, errors, cancelled, doc: readReeviewDoc(projectId) };
}

/* ------------------------------------------------------------------------ */
/* Clips                                                                     */
/* ------------------------------------------------------------------------ */

export function reeviewClipPath(assetId: string): string | null {
  if (!CLIP_ASSET.test(assetId)) return null;
  const file = assertInside(clipsDir(), path.join(clipsDir(), assetId));
  return fs.existsSync(file) ? file : null;
}

export interface ClipInput {
  startMs: number;
  endMs: number;
  videoKey: string;
  durationMs: number;
  width: number;
  height: number;
  videoCodec?: string;
  audioCodec?: string;
  /** The card's censor key the clip was cut with (1.0.56); "" or absent = uncensored. */
  censorKey?: string;
}

/** An MP4 cut for one card (renderer mediabunny, or ffmpeg in the main process). */
export function storeReeviewClip(projectId: string, cardId: string, bytes: Buffer, input: ClipInput): ReeviewProjectDoc {
  const doc = readReeviewDoc(projectId);
  const card = doc.draft.cards.find((item) => item.id === cardId);
  if (!card) throw new Error(`unknown card ${cardId}`);
  if (bytes.length < 1024 || bytes.length > REEVIEW_CLIP_MAX_BYTES) throw new Error("the clip size is out of range");
  if (bytes.subarray(4, 8).toString("ascii") !== "ftyp") throw new Error("the clip is not an MP4 file");
  if (!doc.video || input.videoKey !== doc.video.key) throw new Error("the clip was cut from another video");
  if (input.startMs !== card.startMs || input.endMs !== card.endMs) throw new Error(`${cardId}: the card times changed during the cut; cut again`);
  const key = censorKey(card);
  if ((input.censorKey ?? "") !== key) throw new Error(`${cardId}: the censored parts changed during the cut; cut again / بخش‌های سانسور عوض شد؛ دوباره ببرید`);
  const expected = keptDurationMs(card);
  if (!(input.durationMs > 500) || Math.abs(input.durationMs - expected) > 1500)
    throw new Error(`${cardId}: the clip is ${Math.round(input.durationMs)} ms, the card ${expected} ms${key ? " after censorship" : ""}`);
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  const assetId = `${sha.slice(0, 24)}.mp4`;
  const file = assertInside(clipsDir(), path.join(clipsDir(), assetId));
  if (!fs.existsSync(file)) writeFileAtomic(file, bytes, 0o444);
  const clip: ReeviewClip = {
    assetId,
    sha256: sha,
    bytes: bytes.length,
    durationMs: Math.round(input.durationMs),
    width: Math.round(input.width),
    height: Math.round(input.height),
    startMs: card.startMs,
    endMs: card.endMs,
    videoKey: input.videoKey,
    ...(input.videoCodec ? { videoCodec: String(input.videoCodec).slice(0, 40) } : {}),
    ...(input.audioCodec ? { audioCodec: String(input.audioCodec).slice(0, 40) } : {}),
    cutAt: now(),
    ...(key ? { censorKey: key } : {}),
  };
  return writeReeviewDoc({ ...doc, clips: { ...doc.clips, [cardId]: clip } });
}

/* ------------------------------------------------------------------------ */
/* State for the renderer                                                    */
/* ------------------------------------------------------------------------ */

export function reeviewState(projectId: string, doc = readReeviewDoc(projectId)): ReeviewState {
  const videoPath = reeviewVideoPath(projectId);
  const clips: Record<string, string> = {};
  for (const [cardId, clip] of Object.entries(doc.clips)) if (reeviewClipPath(clip.assetId)) clips[cardId] = `rdmedia://media/reeview-clip/${clip.assetId}`;
  const engine = doc.video?.engine ?? "browser";
  const preview = engine === "ffmpeg" && videoPath ? reeviewPreviewPath(projectId, doc) : null;
  const playable = engine === "ffmpeg" ? preview : videoPath;
  const media: ReeviewMediaState = {
    engine,
    ffmpeg: !!ffmpegBinary(),
    previewNeeded: engine === "ffmpeg" && !!videoPath,
    previewReady: !!preview,
  };
  const tag =
    engine === "ffmpeg" && doc.video?.preview ? `${doc.video.key.slice(0, 12)}-a${doc.video.preview.audioTrackId}` : (doc.video?.key.slice(0, 12) ?? "");
  return {
    doc,
    issues: validateReeviewDraft(doc.draft, doc.video?.durationMs),
    urls: { video: playable ? `rdmedia://media/reeview-video/${projectId}?k=${tag}` : null, clips },
    videoMissing: !!doc.video && !videoPath,
    media,
  };
}

export function staleClips(doc: ReeviewProjectDoc): string[] {
  return doc.draft.cards.filter((card) => clipStatus(card, doc.clips[card.id], doc.video?.key) === "stale").map((card) => card.id);
}

/* ------------------------------------------------------------------------ */
/* Export                                                                    */
/* ------------------------------------------------------------------------ */

const PACK_MAX_BYTES = 256 * 1024 * 1024;
const REEVIEW_JSON_MAX_BYTES = 4 * 1024 * 1024;

export interface ReeviewExportOutcome {
  packPath: string;
  fileName: string;
  /** 1.0.72: "same" = the export produced byte for byte the file already there. */
  placement: PackPlacementKind;
  sha256: string;
  bytes: number;
  versionCode: number;
  clips: number;
  clipBytes: number;
  /** Access tier written into reeview.json (1.0.59; required since 1.0.62). */
  access: { tier: ContentAccessTier };
  /** Installed size on the phone: reeview.json stays, the clips can be removed (1.0.60). */
  storage?: PackStorage;
  /** `catalog.json` written next to the pack (1.0.73): the panel's record, read back from the pack. */
  catalogPath: string;
}

/** Newest version built for this film on this computer (its export records and `v000003.rdpack` files); 0 = none. */
function highestReeviewVersion(doc: ReeviewProjectDoc, dir: string | null): number {
  return Math.max(0, highestVersionFile(dir), ...doc.exports.map((record) => record.contentVersionCode));
}

/** The version field of the ReeView export (1.0.72): chosen by the owner, never counted by exports. */
export function reeviewPackVersionInfo(projectId: string, archiveRoot: string): PackVersionInfo {
  const doc = readReeviewDoc(projectId);
  const dir = archiveRoot ? packageDirFor(archiveRoot, doc.draft.targetLanguage, doc.draft.movieId) : null;
  const highest = highestReeviewVersion(doc, dir);
  return { highest, suggested: Math.max(1, highest) };
}

/**
 * `reeview.json` + `clip-c-N.mp4` sealed in the same `.rdpack` container as a
 * song (AES-GCM, embedded key), written as `<archive>/<lang>/<movieId>/v000003.rdpack`
 * with `catalog.json` next to it. The film itself never ships. The pack is
 * reopened and checked before it counts.
 */
export function exportReeviewPack(
  projectId: string,
  archiveRoot: string,
  options: { access?: ContentAccessTier; versionCode?: number; replaceVersion?: boolean } = {},
): ReeviewExportOutcome {
  if (options.versionCode !== undefined || options.replaceVersion) return exportReeviewPackAt(projectId, archiveRoot, options);
  // No version chosen: unchanged cards rebuild the newest version (the same file); changed ones become the next version.
  try {
    return exportReeviewPackAt(projectId, archiveRoot, options);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith(VERSION_TAKEN)) throw error;
    return exportReeviewPackAt(projectId, archiveRoot, { ...options, versionCode: reeviewPackVersionInfo(projectId, archiveRoot).highest + 1 });
  }
}

function exportReeviewPackAt(
  projectId: string,
  archiveRoot: string,
  options: { access?: ContentAccessTier; versionCode?: number; replaceVersion?: boolean },
): ReeviewExportOutcome {
  if (!archiveRoot) throw new Error("choose the archive folder in Settings first / اول پوشهٔ آرشیو را در تنظیمات انتخاب کنید");
  if (options.access !== undefined && !cleanAccessTier(options.access)) throw new Error('access must be "free" or "premium"');
  let doc = readReeviewDoc(projectId);
  // Access tier (1.0.59): the one chosen with this export is remembered for the next.
  if (options.access && doc.access !== options.access) doc = writeReeviewDoc({ ...doc, access: options.access });
  // Every pack carries its tier (1.0.62): never a silent default.
  const tier = doc.access ?? null;
  if (!tier) throw new Error("choose the access of this pack first: free or premium / اول نوع دسترسی بسته را انتخاب کنید: رایگان یا پریمیوم");
  const issues = validateReeviewDraft(doc.draft, doc.video?.durationMs);
  const state = reeviewState(projectId, doc);
  const readiness = reeviewReadiness(
    doc,
    issues,
    state.videoMissing && !doc.draft.cards.every((card) => clipStatus(card, doc.clips[card.id], doc.video?.key) === "ok"),
  );
  if (!readiness.ready) throw new Error(`${readiness.blockersEn.join("; ")} / ${readiness.blockersFa.join("؛ ")}`);

  const dir = packageDirFor(archiveRoot, doc.draft.targetLanguage, doc.draft.movieId);
  fs.mkdirSync(dir, { recursive: true });
  // 1.0.72: the owner's version; the same film, cards and version always give the same pack.
  const highest = highestReeviewVersion(doc, dir);
  const versionCode = options.versionCode ?? Math.max(1, highest);
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > MAX_CONTENT_VERSION) {
    throw new Error(`the version must be a whole number 1…${MAX_CONTENT_VERSION} / شمارهٔ نسخه باید عدد صحیح ۱ تا ${MAX_CONTENT_VERSION} باشد`);
  }
  if (versionCode < highest) {
    throw new Error(
      `${VERSION_LOWER}: v${versionCode} is lower than v${highest}, the newest version built for this film / نسخهٔ ${versionCode} از نسخهٔ ${highest} (آخرین نسخهٔ ساخته‌شده) پایین‌تر است`,
    );
  }
  const published = buildPublishedReeview(doc.draft, doc.clips, versionCode, tier);
  const problems = validatePublishedReeview(published).filter((item) => item.severity === "error");
  if (problems.length) throw new Error(`reeview.json is not valid:\n${formatList(problems)}`);
  const json = Buffer.from(JSON.stringify(published, null, 2), "utf8");
  if (json.length > REEVIEW_JSON_MAX_BYTES) throw new Error("reeview.json exceeds 4 MiB");

  const entries: ZipEntryInput[] = [{ name: "reeview.json", data: json, compress: true }];
  let clipBytes = 0;
  for (const card of doc.draft.cards) {
    const clip = doc.clips[card.id];
    const file = clip && reeviewClipPath(clip.assetId);
    if (!clip || !file) throw new Error(`${card.id}: the clip file is missing; cut it again`);
    const data = fs.readFileSync(file);
    if (crypto.createHash("sha256").update(data).digest("hex") !== clip.sha256) throw new Error(`${card.id}: the clip file changed on disk; cut it again`);
    clipBytes += data.length;
    // MP4 is already compressed: STORE keeps the export fast and the pack the same size.
    entries.push({ name: clipFileName(card.id) as ClipEntryName, data, compress: false });
  }
  const zip = buildZip(entries, "reeview");
  const storage = packStorage("reeview", published, Object.fromEntries(entries.map((entry) => [entry.name, entry.data.length])));
  const { encryptionKeyId } = ensureStudioKeys();
  const aesKey = getAesKey(encryptionKeyId);
  const pack = encryptPack(zip, encryptionKeyId, aesKey);
  if (pack.length > PACK_MAX_BYTES) throw new Error(`the pack is ${Math.round(pack.length / 1048576)} MiB; the limit is 256 MiB (cut the clips smaller)`);

  // Reopen what will be written: decrypt, strict unzip, every clip hash.
  const reopened = readZipStrict(decryptPack(pack, aesKey).plaintext, ZIP_MAX_TOTAL, "reeview");
  const film = JSON.parse(reopened.files["reeview.json"].toString("utf8")) as typeof published;
  for (const card of film.cards) {
    const bytes = reopened.files[card.clip.path];
    if (!bytes || crypto.createHash("sha256").update(bytes).digest("hex") !== card.clip.sha256) throw new Error(`verification failed for ${card.clip.path}`);
  }
  if (film.access?.tier !== tier) throw new Error("verification failed: reeview.json does not carry the chosen access");

  const sha = crypto.createHash("sha256").update(pack).digest("hex");
  const fileName = packFileName(versionCode);
  const packPath = assertInside(dir, path.join(dir, fileName));
  const placement = placePack(doc.draft.movieId, packPath, pack, versionCode, !!options.replaceVersion);
  // The panel's record of this film, read back from the written pack (1.0.73).
  const { catalogPath } = writePackCatalog(dir, "reeview", pack, fileName, aesKey);
  writeReeviewDoc({
    ...doc,
    contentVersionCode: versionCode,
    exports: [
      // One record per version: the same bytes again or a rebuilt (unpublished) version replace it.
      ...doc.exports.filter((record) => record.contentVersionCode !== versionCode),
      {
        at: now(),
        fileName,
        path: packPath,
        bytes: pack.length,
        sha256: sha,
        contentVersionCode: versionCode,
        access: tier,
      },
    ].slice(-50),
  });
  return {
    packPath,
    fileName,
    placement,
    sha256: sha,
    bytes: pack.length,
    versionCode,
    clips: doc.draft.cards.length,
    clipBytes,
    access: { tier },
    storage,
    catalogPath,
  };
}

/** Free / premium for the next exports of this film (1.0.59); null clears the choice. */
export function setReeviewAccess(projectId: string, tier: ContentAccessTier | null): ReeviewProjectDoc {
  const doc = readReeviewDoc(projectId);
  const { access: _previous, ...rest } = doc;
  void _previous;
  return writeReeviewDoc(tier ? { ...rest, access: tier } : rest);
}
