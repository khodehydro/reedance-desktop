import fs from "node:fs";
import path from "node:path";
import {
  ANDROID_PENDING_LANGUAGES,
  LANGUAGE_META,
  contentKindOf,
  isReeTalkContent,
  type ContentKind,
  type DraftContent,
  type ExportSummary,
  type Issue,
  type Lesson,
  type LessonRelease,
  type LibraryData,
  type LyricMark,
  type MediaInfo,
  type PreflightGate,
  type PreflightReport,
  type ProjectContent,
  type ProjectDetail,
  type ProjectState,
  type ProjectSummary,
  type ReetalkDialogue,
  type ReetalkDraft,
  type ReplaceDraftOutcome,
  type RightsChecklist,
  type StoryMark,
  type TargetLanguage,
  type MarkPatch,
  type MarkSource,
  type LyricSyncReport,
} from "../shared/types";
import { countReasons, LOW_SYNC_CONFIDENCE, mergeTimings, type LyricSyncPlan } from "../shared/lyricsync";
import { checkStorySync, storyTimingLines } from "../shared/storyTiming";
import { all, audit, flushNow, get, run, scalar, transaction } from "./db";
import { packageDirFor, projectDir, rawDraftPath, revisionsDir, writeFileAtomic } from "./paths";
import { hashJson, nowIso, sha256Hex } from "./util";
import { assembleLesson } from "./lesson";
import { getHostFileName, hostCopyInfo } from "./hostCopy";
import { getContentAccess } from "./contentAccess";
import { cleanAccessTier } from "../shared/access";
import { getSettings } from "./settings";
import { compactHighlights } from "../shared/highlights";
import { matchParked, planSyncCarry, syncExactText, syncTextKey, type CarryUnit, type ParkedTiming } from "../shared/syncCarry";
import { assembleDialogue, turnIds, validateReeTalkDialogue, validateReeTalkDraft } from "./reetalk";
import {
  validateClassStructure,
  validateDraftVoices,
  validateContentSemantics,
  validateDraftStructure,
  validateDraftStructureWithoutClass,
  validateLessonStructure,
} from "./validation";
import { classAssetPath, readClassStore } from "./classStore";
import { readVoicesStore } from "./voicesStore";
import { voicesReadiness } from "../shared/voicesStore";
import { classReadiness, plainTimings, resolveClassTimings, type ClassTrackAudio } from "../shared/classStore";
import { classIssues, publishedClass, type SongClass } from "../shared/songClass";

export interface ProjectRow {
  project_id: string;
  song_id: string;
  raw_json_path: string;
  raw_sha256: string;
  draft_json: string;
  content_json: string;
  content_hash: string;
  state: string;
  rights_json: string;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
  approved_by: string | null;
}

export interface MediaRow {
  project_id: string;
  audio_copy_path: string;
  audio_source_name: string;
  audio_sha256: string;
  mime_type: string;
  extension: string;
  duration_ms: number;
  bytes: number;
  cover_copy_path: string | null;
  cover_sha256: string | null;
  cover_mime_type: string | null;
  cover_extension: string | null;
  cover_bytes: number | null;
  story_audio_copy_path: string | null;
  story_audio_sha256: string | null;
  story_audio_mime_type: string | null;
  story_audio_extension: string | null;
  story_audio_duration_ms: number | null;
  story_audio_bytes: number | null;
  imported_at: string;
}

interface ExportRow {
  export_id: string;
  project_id: string;
  revision_id: string | null;
  song_id: string;
  version_code: number;
  display_version: string;
  pack_path: string;
  pack_sha256: string;
  pack_size: number;
  manifest_path: string;
  manifest_sha256: string;
  payload_json: string;
  encryption_key_id: string;
  signature_key_id: string;
  used_test_keys: number;
  exported_at: string;
  file_state: string;
  /** 1.0.59; NULL for older rows. */
  access_tier?: string | null;
  access_embedded?: number | null;
}

export const EMPTY_RIGHTS: RightsChecklist = {
  audioRights: false,
  lyricsRights: false,
  coverRights: false,
  offlineDownloadAllowed: false,
  demoAudioDisclosure: false,
  evidenceRef: "",
  notes: "",
  audioCredit: "",
  coverCredit: "",
};

export function lineHash(line: DraftContent["lyrics"][number]): string {
  return hashJson({
    text: line.text,
    translationFa: line.translationFa,
    translationEn: line.translationEn,
    tokens: line.tokens,
  });
}

/**
 * Review binding since 1.0.27: only the *text* that was timed. Translations,
 * tokens and the learning layer can change without un-reviewing a line.
 * `lineHash` / `turnHash` remain accepted for reviews recorded earlier.
 */
export function syncHash(text: string | null | undefined): string {
  return hashJson({ syncText: syncExactText(text) });
}

/** Review binding for a ReeTalk turn: the same idea as `lineHash`. */
export function turnHash(turn: ReetalkDraft["turns"][number]): string {
  return hashJson({
    text: turn.text,
    translation: turn.translation,
    tokens: turn.tokens,
  });
}

/** Which content profile a stored project carries. */
export function projectKind(content: ProjectContent): ContentKind {
  return contentKindOf(content);
}

/** Parse the stored draft without assuming which profile it is. */
export function readProjectContent(row: ProjectRow): ProjectContent {
  return JSON.parse(row.content_json) as ProjectContent;
}

export function contentHash(content: ProjectContent): string {
  return hashJson(content);
}

export function timelineHash(marks: LyricMark[], storyMarks: readonly StoryMark[] = []): string {
  const lyrics = [...marks].sort((a, b) => a.lineId.localeCompare(b.lineId)).map((mark) => ({ lineId: mark.lineId, startMs: mark.startMs, endMs: mark.endMs }));
  // Without story timing the hash is exactly the pre-1.0.15 one, so existing
  // approvals stay valid; any story timing change invalidates the approval.
  const story = storyMarks
    .filter((mark) => mark.startMs !== null || mark.endMs !== null)
    .sort((a, b) => a.lineId.localeCompare(b.lineId))
    .map((mark) => ({ lineId: mark.lineId, startMs: mark.startMs, endMs: mark.endMs }));
  return story.length === 0 ? hashJson(lyrics) : hashJson({ lyrics, story });
}

export function loadProject(projectId: string): ProjectRow {
  const row = get<ProjectRow>("SELECT * FROM projects WHERE project_id = ?", [projectId]);
  if (!row) throw new Error("project not found");
  return row;
}

/**
 * The package folder of a project: `<archive>/<language>/<songId|dialogueId>/`
 * (the .rdpack versions, cover.*, ReeTalk's generated-covers/), the same
 * folder the export writes into.
 */
export function projectPackageDir(projectId: string, archiveRoot: string): string {
  const content = readProjectContent(loadProject(projectId));
  const contentId = isReeTalkContent(content) ? content.dialogueId : content.songId;
  return packageDirFor(archiveRoot, content.targetLanguage, contentId);
}

export function readContent(row: ProjectRow): DraftContent {
  return JSON.parse(row.content_json) as DraftContent;
}

export function readRights(row: ProjectRow): RightsChecklist {
  try {
    return { ...EMPTY_RIGHTS, ...(JSON.parse(row.rights_json) as Partial<RightsChecklist>) };
  } catch {
    return { ...EMPTY_RIGHTS };
  }
}

export function readMedia(projectId: string): { media: MediaInfo; row: MediaRow } | null {
  const row = get<MediaRow>("SELECT * FROM project_media WHERE project_id = ?", [projectId]);
  if (!row) return null;
  return {
    row,
    media: {
      audioPath: row.audio_copy_path,
      audioFileName: path.basename(row.audio_copy_path),
      audioSha256: row.audio_sha256,
      mimeType: row.mime_type,
      extension: row.extension as MediaInfo["extension"],
      durationMs: row.duration_ms,
      bytes: row.bytes,
      importedAt: row.imported_at,
      sourceName: row.audio_source_name,
      coverPath: row.cover_copy_path ?? undefined,
      coverSha256: row.cover_sha256 ?? undefined,
      coverMimeType: row.cover_mime_type ?? undefined,
      coverExtension: (row.cover_extension as MediaInfo["coverExtension"]) ?? undefined,
      coverBytes: row.cover_bytes ?? undefined,
      storyAudioPath: row.story_audio_copy_path ?? undefined,
      storyAudioFileName: row.story_audio_copy_path ? path.basename(row.story_audio_copy_path) : undefined,
      storyAudioSha256: row.story_audio_sha256 ?? undefined,
      storyAudioMimeType: row.story_audio_mime_type ?? undefined,
      storyAudioExtension: (row.story_audio_extension as MediaInfo["storyAudioExtension"]) ?? undefined,
      storyAudioDurationMs: row.story_audio_duration_ms ?? undefined,
      storyAudioBytes: row.story_audio_bytes ?? undefined,
    },
  };
}

export function readMarks(projectId: string): LyricMark[] {
  const rows = all<LyricMarkRow>(`SELECT ${LYRIC_MARK_COLUMNS} FROM lyric_marks WHERE project_id = ?`, [projectId]);
  return rows.map((row) => ({
    lineId: row.line_id,
    startMs: row.start_ms,
    endMs: row.end_ms,
    reviewed: false,
    reviewedAudioSha: row.reviewed_audio_sha,
    reviewedLineSha: row.reviewed_line_sha,
    source: markSource(row.source),
    confidence: row.confidence,
  }));
}

const LYRIC_MARK_COLUMNS = "line_id, start_ms, end_ms, reviewed_audio_sha, reviewed_line_sha, source, confidence";

function markSource(value: string | null | undefined): MarkSource | null {
  return value === "imported" || value === "whisper" || value === "manual" ? value : null;
}

function insertLyricMark(projectId: string, row: LyricMarkRow): void {
  run(`INSERT INTO lyric_marks(project_id, ${LYRIC_MARK_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [
    projectId,
    row.line_id,
    row.start_ms,
    row.end_ms,
    row.reviewed_audio_sha,
    row.reviewed_line_sha,
    row.source ?? null,
    row.confidence ?? null,
  ]);
}

/**
 * Story narration marks valid for the project's *current* story audio. Marks
 * made against another narration are never returned (saveMedia also deletes
 * them when the story audio changes).
 */
export function readStoryMarks(projectId: string, media?: MediaInfo | null): StoryMark[] {
  const current = media === undefined ? (readMedia(projectId)?.media ?? null) : media;
  const sha = current?.storyAudioSha256 ?? null;
  if (!sha) return [];
  const rows = all<{ line_id: string; start_ms: number | null; end_ms: number | null; audio_sha: string | null }>(
    "SELECT line_id, start_ms, end_ms, audio_sha FROM story_marks WHERE project_id = ?",
    [projectId],
  );
  return rows.filter((row) => row.audio_sha === sha).map((row) => ({ lineId: row.line_id, startMs: row.start_ms, endMs: row.end_ms, audioSha: row.audio_sha }));
}

export function markIsReviewed(mark: LyricMark, lineSha: string, audioSha: string | null): boolean {
  return mark.reviewedAudioSha === audioSha && mark.reviewedAudioSha !== null && audioSha !== null;
}

/** Attach the current review verdict to every mark (audio hash + line hash). */
export function withReviewState(marks: LyricMark[], content: ProjectContent, media: MediaInfo | null): LyricMark[] {
  const accepted = reviewHashes(content);
  return marks.map((mark) => ({
    ...mark,
    reviewed:
      mark.startMs !== null &&
      !!media &&
      mark.reviewedAudioSha === media.audioSha256 &&
      !!mark.reviewedLineSha &&
      (accepted.get(mark.lineId)?.includes(mark.reviewedLineSha) ?? false),
  }));
}

/** Review hashes that count for each line/turn id: the text-only one and the legacy full one. */
function reviewHashes(content: ProjectContent): Map<string, string[]> {
  return new Map(
    isReeTalkContent(content)
      ? content.turns.map((turn) => [turn.id, [syncHash(turn.text), turnHash(turn)]])
      : content.lyrics.map((line) => [line.id, [syncHash(line.text), lineHash(line)]]),
  );
}

/** Lines (song) or turns (ReeTalk) as sync units, first occurrence of each id. */
function syncUnits(content: ProjectContent): CarryUnit[] {
  const units = isReeTalkContent(content)
    ? content.turns.map((turn) => ({ id: turn.id, text: turn.text }))
    : content.lyrics.map((line) => ({ id: line.id, text: line.text }));
  return uniqueUnits(units);
}

/** Published story lines as sync units (songs only). */
function storySyncUnits(content: ProjectContent): CarryUnit[] {
  if (isReeTalkContent(content)) return [];
  return uniqueUnits(storyTimingLines(content).map((line) => ({ id: line.id, text: line.text })));
}

function uniqueUnits(units: CarryUnit[]): CarryUnit[] {
  const seen = new Set<string>();
  return units.filter((unit) => (typeof unit.id === "string" && !seen.has(unit.id) ? (seen.add(unit.id), true) : false));
}

type SyncTrack = "lyric" | "story";

interface ParkInput {
  lineId: string;
  text: string;
  startMs: number | null;
  endMs: number | null;
  source?: string | null;
  confidence?: number | null;
}

/** Keep timings that lost their line, per audio, instead of deleting them. */
function parkTimings(projectId: string, track: SyncTrack, audioSha: string, entries: readonly ParkInput[]): number {
  let parked = 0;
  const at = nowIso();
  for (const entry of entries) {
    if (entry.startMs === null && entry.endMs === null) continue;
    run(
      `INSERT OR REPLACE INTO parked_marks(project_id, track, audio_sha, line_id, text_key, start_ms, end_ms, parked_at, source, confidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [projectId, track, audioSha, entry.lineId, syncTextKey(entry.text), entry.startMs, entry.endMs, at, entry.source ?? null, entry.confidence ?? null],
    );
    parked += 1;
  }
  return parked;
}

function readParked(projectId: string, track: SyncTrack, audioSha: string): ParkedTiming[] {
  return all<{ line_id: string; text_key: string; start_ms: number | null; end_ms: number | null; source: string | null; confidence: number | null }>(
    "SELECT line_id, text_key, start_ms, end_ms, source, confidence FROM parked_marks WHERE project_id = ? AND track = ? AND audio_sha = ?",
    [projectId, track, audioSha],
  ).map((row) => ({ lineId: row.line_id, textKey: row.text_key, startMs: row.start_ms, endMs: row.end_ms, source: row.source, confidence: row.confidence }));
}

function unpark(projectId: string, track: SyncTrack, audioSha: string, lineIds: Iterable<string>): void {
  for (const lineId of lineIds) {
    run("DELETE FROM parked_marks WHERE project_id = ? AND track = ? AND audio_sha = ? AND line_id = ?", [projectId, track, audioSha, lineId]);
  }
}

/** Parked timings currently waiting for their line, per track (for the UI). */
export function parkedCounts(projectId: string): { lyric: number; story: number } {
  const media = readMedia(projectId)?.media ?? null;
  return {
    lyric: readParked(projectId, "lyric", media?.audioSha256 ?? "").length,
    story: media?.storyAudioSha256 ? readParked(projectId, "story", media.storyAudioSha256).length : 0,
  };
}

interface LyricMarkRow {
  line_id: string;
  start_ms: number | null;
  end_ms: number | null;
  reviewed_audio_sha: string | null;
  reviewed_line_sha: string | null;
  source: string | null;
  confidence: number | null;
}

export interface SyncCarryReport {
  kept: number;
  moved: number;
  restored: number;
  parked: number;
  /** Units whose sung/spoken text changed (timing kept, review needed). */
  textChanged: number;
  /** Units with no timing source at all (need timing). */
  fresh: number;
  /** Previous units with no successor in the new content. */
  orphaned: number;
}

const EMPTY_CARRY: SyncCarryReport = { kept: 0, moved: 0, restored: 0, parked: 0, textChanged: 0, fresh: 0, orphaned: 0 };

/**
 * Re-attach lyric/turn timings to the new content by text (see syncCarry.ts),
 * restore parked timings, and park the ones that lost their line.
 */
function carryLyricMarks(projectId: string, previous: ProjectContent, next: ProjectContent, audioSha: string): SyncCarryReport {
  const prevUnits = syncUnits(previous);
  const nextUnits = syncUnits(next);
  const plan = planSyncCarry(prevUnits, nextUnits);
  const prevText = new Map(prevUnits.map((unit) => [unit.id, unit.text]));
  const prevHashes = reviewHashes(previous);
  const rows = all<LyricMarkRow>(`SELECT ${LYRIC_MARK_COLUMNS} FROM lyric_marks WHERE project_id = ?`, [projectId]);
  const rowById = new Map(rows.map((row) => [row.line_id, row]));
  const report: SyncCarryReport = { ...EMPTY_CARRY, textChanged: plan.textChanged.length, orphaned: plan.orphaned.length };
  const out: LyricMarkRow[] = [];
  const usedRows = new Set<string>();
  for (const unit of nextUnits) {
    const source = plan.sources.get(unit.id);
    const row = source === undefined ? undefined : rowById.get(source);
    if (!row || source === undefined) continue;
    usedRows.add(source);
    const wasReviewed = !!row.reviewed_line_sha && (prevHashes.get(source)?.includes(row.reviewed_line_sha) ?? false);
    const keepReview = wasReviewed && syncExactText(prevText.get(source)) === syncExactText(unit.text);
    out.push({
      line_id: unit.id,
      start_ms: row.start_ms,
      end_ms: row.end_ms,
      reviewed_audio_sha: keepReview ? row.reviewed_audio_sha : null,
      reviewed_line_sha: keepReview ? syncHash(unit.text) : null,
      // An imported / automatic timing stays labelled when it follows its text.
      source: row.source,
      confidence: row.confidence,
    });
    if (row.start_ms !== null) {
      if (source === unit.id) report.kept += 1;
      else report.moved += 1;
    }
  }
  // Units with no mark row at all (new or returning lines): maybe a parked
  // timing is waiting for them. A row the operator cleared on purpose stays empty.
  const rowIds = new Set(out.map((row) => row.line_id));
  const waiting = nextUnits.filter((unit) => !rowIds.has(unit.id));
  const parked = readParked(projectId, "lyric", audioSha);
  const parkedById = new Map(parked.map((entry) => [entry.lineId, entry]));
  const restored = matchParked(waiting, parked);
  for (const [unitId, parkedId] of restored) {
    const entry = parkedById.get(parkedId)!;
    const index = out.findIndex((row) => row.line_id === unitId);
    const restoredRow: LyricMarkRow = {
      line_id: unitId,
      start_ms: entry.startMs,
      end_ms: entry.endMs,
      reviewed_audio_sha: null,
      reviewed_line_sha: null,
      source: entry.source ?? null,
      confidence: entry.confidence ?? null,
    };
    if (index >= 0) out[index] = restoredRow;
    else out.push(restoredRow);
  }
  report.restored = restored.size;
  unpark(projectId, "lyric", audioSha, restored.values());
  // Everything nobody inherited is parked, never deleted.
  const orphans = rows.filter((row) => !usedRows.has(row.line_id));
  report.parked = parkTimings(
    projectId,
    "lyric",
    audioSha,
    orphans.map((row) => ({
      lineId: row.line_id,
      text: prevText.get(row.line_id) ?? "",
      startMs: row.start_ms,
      endMs: row.end_ms,
      source: row.source,
      confidence: row.confidence,
    })),
  );
  const timedAfter = new Set(out.filter((row) => row.start_ms !== null).map((row) => row.line_id));
  report.fresh = nextUnits.filter((unit) => !timedAfter.has(unit.id)).length;

  run("DELETE FROM lyric_marks WHERE project_id = ?", [projectId]);
  for (const row of out) insertLyricMark(projectId, row);
  return report;
}

/** The same for story narration marks (songs only). */
function carryStoryMarks(projectId: string, previous: ProjectContent, next: ProjectContent, storySha: string | null): SyncCarryReport {
  if (isReeTalkContent(next)) return { ...EMPTY_CARRY };
  const prevUnits = storySyncUnits(previous);
  const nextUnits = storySyncUnits(next);
  const plan = planSyncCarry(prevUnits, nextUnits);
  const prevText = new Map(prevUnits.map((unit) => [unit.id, unit.text]));
  const rows = all<{ line_id: string; start_ms: number | null; end_ms: number | null; audio_sha: string | null }>(
    "SELECT line_id, start_ms, end_ms, audio_sha FROM story_marks WHERE project_id = ?",
    [projectId],
  );
  const rowById = new Map(rows.map((row) => [row.line_id, row]));
  const report: SyncCarryReport = { ...EMPTY_CARRY, textChanged: plan.textChanged.length, orphaned: plan.orphaned.length };
  const out: Array<{ line_id: string; start_ms: number | null; end_ms: number | null; audio_sha: string | null }> = [];
  const usedRows = new Set<string>();
  for (const unit of nextUnits) {
    const source = plan.sources.get(unit.id);
    const row = source === undefined ? undefined : rowById.get(source);
    if (!row || source === undefined) continue;
    usedRows.add(source);
    out.push({ ...row, line_id: unit.id });
    if (row.start_ms !== null && row.audio_sha === storySha) {
      if (source === unit.id) report.kept += 1;
      else report.moved += 1;
    }
  }
  if (storySha) {
    const rowIds = new Set(out.filter((row) => row.audio_sha === storySha).map((row) => row.line_id));
    const waiting = nextUnits.filter((unit) => !rowIds.has(unit.id));
    const parked = readParked(projectId, "story", storySha);
    const parkedById = new Map(parked.map((entry) => [entry.lineId, entry]));
    const restored = matchParked(waiting, parked);
    for (const [unitId, parkedId] of restored) {
      const entry = parkedById.get(parkedId)!;
      const index = out.findIndex((row) => row.line_id === unitId);
      const restoredRow = { line_id: unitId, start_ms: entry.startMs, end_ms: entry.endMs, audio_sha: storySha };
      if (index >= 0) out[index] = restoredRow;
      else out.push(restoredRow);
    }
    report.restored = restored.size;
    unpark(projectId, "story", storySha, restored.values());
  }
  const orphans = rows.filter((row) => !usedRows.has(row.line_id) && row.audio_sha);
  for (const sha of new Set(orphans.map((row) => row.audio_sha as string))) {
    report.parked += parkTimings(
      projectId,
      "story",
      sha,
      orphans
        .filter((row) => row.audio_sha === sha)
        .map((row) => ({ lineId: row.line_id, text: prevText.get(row.line_id) ?? "", startMs: row.start_ms, endMs: row.end_ms })),
    );
  }
  const timedAfter = new Set(out.filter((row) => row.start_ms !== null && row.audio_sha === storySha).map((row) => row.line_id));
  report.fresh = storySha ? nextUnits.filter((unit) => !timedAfter.has(unit.id)).length : 0;

  run("DELETE FROM story_marks WHERE project_id = ?", [projectId]);
  for (const row of out) {
    run("INSERT INTO story_marks(project_id, line_id, start_ms, end_ms, audio_sha) VALUES (?, ?, ?, ?, ?)", [
      projectId,
      row.line_id,
      row.start_ms,
      row.end_ms,
      row.audio_sha,
    ]);
  }
  return report;
}

function stateFor(content: ProjectContent, marks: LyricMark[], media: MediaInfo | null, approvedAt: string | null): ProjectState {
  if (approvedAt) return "approved";
  if (!media) return "raw-imported";
  const timed = marks.filter((mark) => mark.startMs !== null);
  if (timed.length === 0) return "audio-selected";
  const total = isReeTalkContent(content) ? content.turns.length : content.lyrics.length;
  if (timed.length < total) return "sync-incomplete";
  // ReeTalk has no separate review step: every recorded turn is export-ready.
  if (isReeTalkContent(content)) return "review-ready";
  const reviewable = withReviewState(marks, content, media);
  const reviewed = reviewable.filter((mark) => mark.reviewed);
  if (timed.length === total && reviewed.length === total) return "review-ready";
  return "sync-incomplete";
}

export function refreshState(projectId: string): ProjectState {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const marks = readMarks(projectId);
  const media = readMedia(projectId)?.media ?? null;
  const state = stateFor(content, marks, media, row.approved_at);
  run("UPDATE projects SET state = ? WHERE project_id = ?", [state, projectId]);
  return state;
}

function parseRowList<T>(json: string): T[] {
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

export function exportSummaries(projectId?: string, songId?: string): ExportSummary[] {
  const where: string[] = [];
  const params: string[] = [];
  if (projectId) {
    where.push("e.project_id = ?");
    params.push(projectId);
  }
  if (songId) {
    where.push("e.song_id = ?");
    params.push(songId);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const rows = all<
    ExportRow & {
      target_language: TargetLanguage;
      title: string;
      published_at: string | null;
      manifest_url: string | null;
      verified_at: string | null;
      remote_pack_sha256: string | null;
    }
  >(
    `SELECT e.*, s.target_language, s.title, p.published_at, p.manifest_url, p.verified_at, p.remote_pack_sha256
     FROM exports e
     JOIN songs s ON s.song_id = e.song_id
     LEFT JOIN publications p ON p.export_id = e.export_id
     ${clause}
     ORDER BY e.song_id, e.version_code DESC`,
    params,
  );
  const maxBySong = new Map<string, number>();
  for (const row of rows) {
    maxBySong.set(row.song_id, Math.max(maxBySong.get(row.song_id) ?? 0, row.version_code));
  }
  return rows.map((row) => {
    let present = false;
    try {
      // Pack-only releases (songs 1.0.28, ReeTalk 1.0.34) have no manifest copy to look for.
      present = fs.statSync(row.pack_path).size > 0 && (!row.manifest_path || fs.existsSync(row.manifest_path));
    } catch {
      present = false;
    }
    const maxVersion = maxBySong.get(row.song_id) ?? row.version_code;
    return {
      exportId: row.export_id,
      projectId: row.project_id,
      songId: row.song_id,
      targetLanguage: row.target_language,
      title: row.title,
      versionCode: row.version_code,
      displayVersion: row.display_version,
      packPath: row.pack_path,
      packSha256: row.pack_sha256,
      packSize: row.pack_size,
      manifestPath: row.manifest_path,
      manifestSha256: row.manifest_sha256,
      encryptionKeyId: row.encryption_key_id,
      signatureKeyId: row.signature_key_id,
      exportedAt: row.exported_at,
      usedTestKeys: row.used_test_keys === 1,
      accessTier: cleanAccessTier(row.access_tier),
      accessEmbedded: row.access_embedded === 1,
      fileState: present ? "present" : "missing",
      superseded: row.version_code < maxVersion,
      publication:
        row.published_at && row.manifest_url
          ? {
              manifestUrl: row.manifest_url,
              verifiedAt: row.verified_at ?? "",
              publishedAt: row.published_at,
              remotePackSha256: row.remote_pack_sha256 ?? "",
            }
          : null,
    };
  });
}

export function nextVersionCode(songId: string): number {
  const max = scalar<number>("SELECT COALESCE(MAX(version_code), 0) FROM exports WHERE song_id = ?", [songId]) ?? 0;
  return Number(max) + 1;
}

/**
 * de/fr/ru packs export normally but Android 0.1.3 rejects them; the warning
 * points at the Android hand-off until the language update ships.
 */
function androidLanguageWarning(language: string): Issue | null {
  if (!(ANDROID_PENDING_LANGUAGES as readonly string[]).includes(language)) return null;
  const name = LANGUAGE_META[language as TargetLanguage].en;
  return {
    path: "targetLanguage",
    message: `${name} (${language}) needs the Android language update (docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md): Android 0.1.3 only installs en/es/ko/tr packs, so publish this pack only to an Android build that accepts ${language}`,
    severity: "warning",
  };
}

function projectIssues(row: ProjectRow, content: ProjectContent, media: MediaInfo | null): { errors: Issue[]; warnings: Issue[] } {
  if (isReeTalkContent(content)) {
    // ReeTalk content is editable in the studio: the full contract validation
    // runs here as the single source of truth for the export gate.
    const issues = validateReeTalkDraft(content);
    const errors = issues.filter((issue) => issue.severity === "error");
    const warnings = issues.filter((issue) => issue.severity === "warning");
    if (!media) {
      warnings.push({ path: "media", message: "no audio selected yet; sync and export are locked", severity: "warning" });
    } else if (!media.coverPath) {
      warnings.push({
        path: "media.cover",
        message: "a ReeTalk pack always ships a cover image; select one before exporting",
        severity: "warning",
      });
    }
    const pending = androidLanguageWarning(content.targetLanguage);
    if (pending) warnings.push(pending);
    void row;
    return { errors, warnings };
  }
  const song = content;
  const structural = validateDraftStructureWithoutClass(song);
  const semantic = validateContentSemantics(song);
  const all_ = [...structural, ...semantic];
  const warnings = all_.filter((issue) => issue.severity === "warning");
  const errors = all_.filter((issue) => issue.severity === "error");
  if (!content.artist?.trim()) {
    errors.push({ path: "artist", message: "artist is required before export", severity: "error" });
  }
  if (!content.level) {
    errors.push({
      path: "level",
      message: "level is not set: choose A1–C2 in the overview tab before export",
      severity: "error",
    });
  }
  if (!media) {
    warnings.push({ path: "media", message: "no audio selected yet; timeline sync and export are locked", severity: "warning" });
  }
  const pending = androidLanguageWarning(content.targetLanguage);
  if (pending) warnings.push(pending);
  // Song class (1.0.46): never blocks the song; one summary line, details in the class tab.
  if (song.class) {
    const classStructure = validateClassStructure(song.class, false);
    const found = classStructure.length ? classStructure : classIssues(song);
    const classErrors = found.filter((issue) => issue.severity === "error").length;
    if (classErrors) {
      warnings.push({
        path: "class",
        message: `the class has ${classErrors} error(s); it is not published until they are fixed (Class tab) / کلاس ${classErrors} خطا دارد و تا رفع نشود منتشر نمی‌شود`,
        severity: "warning",
      });
    }
  }
  // Teacher voices (1.0.48): never block the song either.
  if (song.voices) {
    const voiceErrors = validateDraftVoices(song).length;
    if (voiceErrors) {
      warnings.push({
        path: "voices",
        message: `the voices have ${voiceErrors} error(s); they are not published until they are fixed (Voices tab) / ویس‌ها ${voiceErrors} خطا دارند و تا رفع نشود منتشر نمی‌شوند`,
        severity: "warning",
      });
    }
  }
  void row;
  return { errors, warnings };
}

/**
 * Song class gate (1.0.46, guide §11.6): informational only. With the
 * publish switch on and a complete class, `class` and both recordings go into
 * the pack; otherwise the song pack is built without the class.
 */
function classGate(projectId: string, content: DraftContent): PreflightGate {
  const doc = readClassStore(projectId);
  if (!content.class) {
    return { key: "class", labelFa: "کلاس آهنگ (اختیاری)", labelEn: "Song class (optional)", ok: true, detail: "کلاسی در JSON نیست" };
  }
  const publish = getSettings().publishClass;
  const readiness = classReadiness(content, doc, publish);
  if (!publish) {
    return {
      key: "class",
      labelFa: "کلاس آهنگ (اختیاری)",
      labelEn: "Song class (optional)",
      ok: true,
      detail: `«انتشار کلاس در بسته» خاموش است · ${readiness.complete ? "کلاس کامل است" : `ناقص: ${readiness.blockersFa.join("، ")}`}`,
    };
  }
  return {
    key: "class",
    labelFa: "کلاس آهنگ در بسته",
    labelEn: "Song class in the pack",
    ok: readiness.complete,
    detail: readiness.complete ? "کامل · کلاس و دو صدای آن در بسته می‌روند" : `ناقص (${readiness.blockersFa.join("، ")}) · بستهٔ آهنگ بدون کلاس ساخته می‌شود`,
  };
}

/**
 * Teacher voices gate (1.0.48): informational only, like the class. With the
 * publish switch on and complete voices, `voices` and one file per box go
 * into the pack; otherwise the song pack is built without them.
 */
function voicesGate(projectId: string, content: DraftContent): PreflightGate {
  if (!content.voices) {
    return { key: "voices", labelFa: "ویس‌های مدرس (اختیاری)", labelEn: "Teacher voices (optional)", ok: true, detail: "ویسی در JSON نیست" };
  }
  const publish = getSettings().publishVoices;
  const readiness = voicesReadiness(content, readVoicesStore(projectId), validateDraftVoices(content), publish);
  if (!publish) {
    return {
      key: "voices",
      labelFa: "ویس‌های مدرس (اختیاری)",
      labelEn: "Teacher voices (optional)",
      ok: true,
      detail: `«انتشار ویس‌ها در بسته» خاموش است · ${readiness.complete ? "ویس‌ها کامل‌اند" : `ناقص: ${readiness.blockersFa.join("، ")}`}`,
    };
  }
  return {
    key: "voices",
    labelFa: "ویس‌های مدرس در بسته",
    labelEn: "Teacher voices in the pack",
    ok: readiness.complete,
    detail: readiness.complete
      ? `کامل · ${readiness.boxes.length} باکس و ${readiness.boxes.length} فایل صدا در بسته می‌روند`
      : `ناقص (${readiness.blockersFa.join("، ")}) · بستهٔ آهنگ بدون ویس‌ها ساخته می‌شود`,
  };
}

/**
 * The class part of a song export: `class` with timings plus the two
 * recordings, or nothing (with the reason) when the switch is off or the
 * class is incomplete. Never throws for an incomplete class.
 */
export function classForExport(
  projectId: string,
  content: DraftContent,
): {
  published: { cls: SongClass; teacher: { audio: ClassTrackAudio; bytes: Buffer }; model: { audio: ClassTrackAudio; bytes: Buffer } } | null;
  skippedReason: string | null;
  skippedReasonFa: string | null;
} {
  if (!content.class) return { published: null, skippedReason: null, skippedReasonFa: null };
  const doc = readClassStore(projectId);
  if (!getSettings().publishClass) return { published: null, skippedReason: null, skippedReasonFa: null };
  const readiness = classReadiness(content, doc, true);
  const structure = validateClassStructure(content.class, false);
  if (structure.length) {
    const where = `${structure[0].path} ${structure[0].message}`;
    return { published: null, skippedReason: `class schema: ${where}`, skippedReasonFa: `ساختار کلاس با قرارداد نمی‌خواند: ${where}` };
  }
  if (!readiness.complete) return { published: null, skippedReason: readiness.blockersEn.join("; "), skippedReasonFa: readiness.blockersFa.join("، ") };
  const load = (track: "teacher" | "model"): { audio: ClassTrackAudio; bytes: Buffer } => {
    const audio = doc.tracks[track]!;
    const file = classAssetPath(audio.assetId);
    if (!file) throw new Error(`the ${track} class recording is missing from the class store`);
    const bytes = fs.readFileSync(file);
    if (sha256Hex(bytes) !== audio.sha256) throw new Error(`the ${track} class recording changed on disk`);
    return { audio, bytes };
  };
  const timings = plainTimings(resolveClassTimings(content.class, doc));
  return {
    published: { cls: publishedClass(content.class, timings), teacher: load("teacher"), model: load("model") },
    skippedReason: null,
    skippedReasonFa: null,
  };
}

/**
 * Gates that actually protect the produced file.
 *
 * Review flags, the rights checklist and the human approval used to block the
 * export; they are still recorded when the operator uses them, but export now
 * depends only on what would make the pack wrong: audio, measured duration,
 * complete timings, and valid lesson content.
 */
export const EXPORT_GATES = ["audio", "duration", "timed", "timing", "story-timed", "content"] as const;
/** The cover is not a gate since 1.0.24: a ReeTalk pack may ship without one. */
export const EXPORT_GATES_REETALK = ["audio", "duration", "timed", "timing", "content"] as const;

export function exportGatesFor(kind: ContentKind): readonly string[] {
  return kind === "reetalk" ? EXPORT_GATES_REETALK : EXPORT_GATES;
}

/** Preflight for a ReeTalk dialogue: audio, cover, complete non-overlapping timings, valid content. */
function reetalkPreflight(
  projectId: string,
  content: ReetalkDraft,
  media: MediaInfo | null,
  marks: LyricMark[],
  issues: Issue[],
  errors: Issue[],
  currentContentHash: string,
  currentTimelineHash: string,
): PreflightReport {
  const row = loadProject(projectId);
  const turnCount = content.turns.length;
  const timed = marks.filter((mark) => mark.startMs !== null);
  const byId = new Map(marks.map((mark) => [mark.lineId, mark]));
  const sorted = [...timed].sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
  const strictlyIncreasing = sorted.every((mark, index) => index === 0 || (mark.startMs ?? 0) > (sorted[index - 1].startMs ?? 0));
  const withinAudio = media ? sorted.every((mark) => (mark.startMs ?? 0) < media.durationMs) : false;
  // Recorded ends must also respect the contract: end after start and no
  // overlap with the next turn (silence between turns is fine).
  let endsSane = true;
  for (let index = 0; index < content.turns.length; index += 1) {
    const mark = byId.get(content.turns[index].id);
    if (!mark || mark.startMs === null || mark.endMs === null) continue;
    if (mark.endMs <= mark.startMs) endsSane = false;
    const next = content.turns[index + 1];
    const nextStart = next ? (byId.get(next.id)?.startMs ?? null) : null;
    if (nextStart !== null && mark.endMs > nextStart) endsSane = false;
  }
  const coverReady = !!media?.coverPath && !!media.coverSha256 && !!media.coverMimeType && !!media.coverExtension;

  const gates: PreflightGate[] = [
    {
      key: "audio",
      labelFa: "صوت ضبط‌شده انتخاب و کپی شده است",
      labelEn: "Recorded audio selected and copied into the project",
      ok: !!media,
      detail: media ? `${media.audioFileName} · ${Math.round(media.durationMs / 1000)}s · ${media.audioSha256.slice(0, 12)}…` : "صوتی انتخاب نشده",
    },
    {
      key: "duration",
      labelFa: "مدت صوت اندازه‌گیری شده است",
      labelEn: "Audio duration measured",
      ok: !!media && media.durationMs > 0,
      detail: media ? `${media.durationMs} ms` : "—",
    },
    {
      key: "timed",
      labelFa: "همهٔ نوبت‌ها زمان شروع دارند",
      labelEn: "Every turn has a start time",
      ok: turnCount > 0 && timed.length === turnCount,
      detail: `${timed.length}/${turnCount}`,
    },
    {
      key: "timing",
      labelFa: "بازه‌ها صعودی، داخل صوت و بدون هم‌پوشانی‌اند",
      labelEn: "Intervals increase, stay inside the audio and never overlap",
      ok: timed.length === turnCount && strictlyIncreasing && withinAudio && endsSane,
      detail: `${timed.length}/${turnCount} · ${strictlyIncreasing ? "ascending" : "out of order"}${withinAudio ? "" : " · outside audio"}${endsSane ? "" : " · overlap"}`,
    },
    {
      key: "cover",
      labelFa: "کاور (اختیاری)",
      labelEn: "Cover (optional)",
      // Informational only — not in EXPORT_GATES_REETALK.
      ok: true,
      detail: coverReady ? `${media?.coverExtension} · ${media?.coverSha256?.slice(0, 12)}…` : "بدون کاور — بسته بدون تصویر ساخته می‌شود",
    },
    {
      key: "content",
      labelFa: "محتوای مکالمه بدون خطاست",
      labelEn: "Dialogue content has no blocking errors",
      ok: errors.length === 0,
      detail: errors.length ? `${errors.length} خطا` : "بدون خطا",
    },
  ];

  return {
    projectId,
    canExport: gates.filter((gate) => (EXPORT_GATES_REETALK as readonly string[]).includes(gate.key)).every((gate) => gate.ok),
    gates,
    issues,
    nextVersionCode: nextVersionCode(row.song_id),
    contentHash: currentContentHash,
    timelineHash: currentTimelineHash,
    audioSha256: media?.audioSha256 ?? null,
  };
}

/**
 * Story narration sync gate (1.0.15). Without a story audio there is nothing
 * to sync and the gate passes; with one, every published story line must be
 * timed inside the narration, in order and without overlaps.
 */
function storyGate(content: DraftContent, media: MediaInfo | null, storyMarks: StoryMark[]): PreflightGate {
  const base = {
    key: "story-timed",
    labelFa: "سطرهای داستان با صوت داستان سینک شده‌اند",
    labelEn: "Story lines are synced to the story audio",
  };
  if (!media?.storyAudioPath) {
    return { ...base, ok: true, detail: "صوت داستان ندارد — سینک لازم نیست / no story audio" };
  }
  const duration = media.storyAudioDurationMs ?? 0;
  const check = checkStorySync(content, storyMarks, duration);
  if (check.total === 0) {
    return { ...base, ok: false, detail: "صوت داستان هست ولی داستان سطری ندارد / story audio without story lines" };
  }
  const problems = [
    duration > 0 ? "" : "duration unknown",
    check.ascending ? "" : "out of order",
    check.withinAudio ? "" : "outside story audio",
    check.endsSane ? "" : "overlap",
    check.duplicates.length ? `duplicate ids: ${check.duplicates.slice(0, 3).join(", ")}` : "",
  ].filter(Boolean);
  return { ...base, ok: check.ok, detail: `${check.timed}/${check.total}${problems.length ? ` · ${problems.join(" · ")}` : ""}` };
}

/**
 * Informational only (never blocks): how many "most important" items the
 * song marks; they always go into lesson.json (1.0.31).
 */
function highlightsGate(content: DraftContent): PreflightGate {
  const highlights = compactHighlights(content.highlights);
  const parts = [
    highlights?.vocabulary?.length ? `${highlights.vocabulary.length} واژه` : "",
    highlights?.grammar?.length ? `${highlights.grammar.length} گرامر` : "",
    highlights?.idioms?.length ? `${highlights.idioms.length} اصطلاح` : "",
    highlights?.sentences?.length ? `${highlights.sentences.length} جمله` : "",
  ].filter(Boolean);
  return {
    key: "highlights",
    labelFa: "«مهم‌ها» (اختیاری)",
    labelEn: "Highlights (optional)",
    ok: true,
    detail: !highlights ? "تعریف نشده" : `${parts.join(" · ")} · در بسته منتشر می‌شود`,
  };
}

export function preflight(projectId: string): PreflightReport {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media ?? null;
  const marks = withReviewState(readMarks(projectId), content, media);
  const { errors, warnings } = projectIssues(row, content, media);
  const issues = [...errors, ...warnings];
  const storyMarks = isReeTalkContent(content) ? [] : readStoryMarks(projectId, media);
  const currentContentHash = contentHash(content);
  const currentTimelineHash = timelineHash(marks, storyMarks);

  if (isReeTalkContent(content)) {
    return reetalkPreflight(projectId, content, media, marks, issues, errors, currentContentHash, currentTimelineHash);
  }

  const rights = readRights(row);
  const lineShas = new Map(content.lyrics.map((line) => [line.id, lineHash(line)]));
  const timed = marks.filter((mark) => mark.startMs !== null);
  const sorted = [...timed].sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
  const strictlyIncreasing = sorted.every((mark, index) => index === 0 || (mark.startMs ?? 0) > (sorted[index - 1].startMs ?? 0));
  const withinAudio = media ? sorted.every((mark) => (mark.startMs ?? 0) < media.durationMs) : false;
  const reviewedCount = withReviewState(marks, content, media).filter((mark) => mark.reviewed).length;
  void lineShas;

  const rightsComplete =
    rights.audioRights &&
    rights.lyricsRights &&
    (media?.coverPath ? rights.coverRights : true) &&
    rights.offlineDownloadAllowed &&
    rights.evidenceRef.trim().length > 0;

  const revision = get<{ revision_id: string; content_hash: string; timeline_sha256: string; media_sha256: string | null }>(
    "SELECT revision_id, content_hash, timeline_sha256, media_sha256 FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1",
    [projectId],
  );
  const approvalMatchesRevision =
    !!row.approved_at &&
    !!revision &&
    revision.content_hash === currentContentHash &&
    revision.timeline_sha256 === currentTimelineHash &&
    revision.media_sha256 === (media?.audioSha256 ?? null);

  const gates: PreflightGate[] = [
    {
      key: "audio",
      labelFa: "فایل صوتی انتخاب و کپی شده است",
      labelEn: "Audio selected and copied into the project",
      ok: !!media,
      detail: media ? `${media.audioFileName} · ${Math.round(media.durationMs / 1000)}s · ${media.audioSha256.slice(0, 12)}…` : "صوتی انتخاب نشده",
    },
    {
      key: "duration",
      labelFa: "مدت صوت اندازه‌گیری شده است",
      labelEn: "Audio duration measured",
      ok: !!media && media.durationMs > 0,
      detail: media ? `${media.durationMs} ms` : "—",
    },
    {
      key: "timed",
      labelFa: "همهٔ سطرها زمان دارند",
      labelEn: "Every lyric line is timed",
      ok: content.lyrics.length > 0 && timed.length === content.lyrics.length,
      detail: `${timed.length}/${content.lyrics.length}`,
    },
    {
      key: "timing",
      labelFa: "زمان‌ها صعودی و داخل مدت صوت‌اند",
      labelEn: "Timings increase strictly and stay inside the audio",
      ok: timed.length === content.lyrics.length && strictlyIncreasing && withinAudio,
      detail: `${timed.length}/${content.lyrics.length} · ${strictlyIncreasing ? "ascending" : "out of order"}${withinAudio ? "" : " · outside audio"}`,
    },
    storyGate(content, media, storyMarks),
    {
      key: "reviewed",
      labelFa: "همهٔ سطرها با همین صوت بازبینی شده‌اند",
      labelEn: "Every line reviewed against the current audio",
      ok: content.lyrics.length > 0 && reviewedCount === content.lyrics.length,
      detail: `${reviewedCount}/${content.lyrics.length}`,
    },
    {
      key: "content",
      labelFa: "محتوای آموزشی بدون خطاست",
      labelEn: "Lesson content has no blocking errors",
      ok: errors.length === 0,
      detail: errors.length ? `${errors.length} خطا` : "بدون خطا",
    },
    highlightsGate(content),
    classGate(projectId, content),
    voicesGate(projectId, content),
    {
      key: "rights",
      labelFa: "چک‌لیست حقوق کامل است",
      labelEn: "Rights checklist is complete",
      ok: rightsComplete,
      detail: rightsComplete ? rights.evidenceRef : "مدرک/تأیید ناقص",
    },
    {
      key: "approved",
      labelFa: "تأیید نهایی انسانی ثبت شده است",
      labelEn: "Human approval recorded",
      ok: !!row.approved_at,
      detail: row.approved_at ? `${row.approved_by ?? ""} · ${row.approved_at.slice(0, 19)}` : "تأیید نشده",
    },
    {
      key: "approval-current",
      labelFa: "تأیید با نسخهٔ فعلی محتوا/صوت/زمان‌ها می‌خواند",
      labelEn: "Approval still matches content, audio and timeline",
      ok: approvalMatchesRevision,
      detail: approvalMatchesRevision ? "هم‌خوان" : "پس از تأیید تغییر کرده است",
    },
  ];

  return {
    projectId,
    canExport: gates.filter((gate) => (EXPORT_GATES as readonly string[]).includes(gate.key)).every((gate) => gate.ok),
    gates,
    issues,
    nextVersionCode: nextVersionCode(row.song_id),
    contentHash: currentContentHash,
    timelineHash: currentTimelineHash,
    audioSha256: media?.audioSha256 ?? null,
  };
}

export function projectSummary(row: ProjectRow): ProjectSummary {
  const content = readProjectContent(row);
  const reetalk = isReeTalkContent(content);
  const marks = readMarks(row.project_id);
  const media = readMedia(row.project_id)?.media ?? null;
  const exports = exportSummaries(row.project_id);
  const { errors, warnings } = projectIssues(row, content, media);
  const timed = marks.filter((mark) => mark.startMs !== null).length;
  const reviewed = withReviewState(marks, content, media).filter((mark) => mark.reviewed).length;
  const latest = exports.reduce((max, item) => Math.max(max, item.versionCode), 0);
  return {
    projectId: row.project_id,
    kind: reetalk ? "reetalk" : "song",
    songId: row.song_id,
    targetLanguage: content.targetLanguage,
    locale: content.locale,
    title: reetalk ? content.title.fa : content.title,
    artist: reetalk ? "" : (content.artist ?? ""),
    ...(reetalk ? { categoryId: content.categoryId } : {}),
    level: content.level ?? "",
    state: (row.state as ProjectState) ?? "raw-imported",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvedAt: row.approved_at,
    approvedBy: row.approved_by,
    audio: media
      ? {
          fileName: media.audioFileName,
          sha256: media.audioSha256,
          durationMs: media.durationMs,
          bytes: media.bytes,
          mimeType: media.mimeType,
          hasCover: !!media.coverPath,
        }
      : null,
    lineCount: reetalk ? content.turns.length : content.lyrics.length,
    timedCount: timed,
    reviewedCount: reetalk ? timed : reviewed,
    exportCount: exports.length,
    latestExportVersion: latest || null,
    issueCount: errors.length,
    warningCount: warnings.length,
  };
}

export function listLibrary(archiveDir: string, dataDir: string): LibraryData {
  const rows = all<ProjectRow>("SELECT * FROM projects ORDER BY updated_at DESC");
  const projects = rows.map(projectSummary);
  const exports = exportSummaries();
  for (const row of rows) refreshState(row.project_id);
  for (const item of exports) {
    const present = item.fileState === "present";
    run("UPDATE exports SET file_state = ? WHERE export_id = ?", [present ? "present" : "missing", item.exportId]);
  }
  return {
    projects,
    exports,
    archiveDir,
    dataDir,
    counts: {
      songs: new Set(projects.map((project) => project.songId)).size,
      projects: projects.length,
      exports: exports.length,
      published: exports.filter((item) => item.publication).length,
      missing: exports.filter((item) => item.fileState === "missing").length,
    },
  };
}

export interface CreateProjectInput {
  draft: ProjectContent;
  rawPath: string;
  rawSha256: string;
}

export function createProject(input: CreateProjectInput): string {
  const { draft } = input;
  // The `song_id` column stores the songId (song projects) or the dialogueId
  // (ReeTalk projects): the immutable per-language identity of the project.
  const contentId = isReeTalkContent(draft) ? draft.dialogueId : draft.songId;
  const title = isReeTalkContent(draft) ? draft.title.fa : draft.title;
  const artist = isReeTalkContent(draft) ? "" : (draft.artist ?? "");
  // `projects` has no language column: the id is pinned to one language in
  // `songs`, so the duplicate check must join through it.
  const existing = get<{ project_id: string }>(
    `SELECT p.project_id FROM projects p JOIN songs s ON s.song_id = p.song_id
      WHERE p.song_id = ? AND s.target_language = ?`,
    [contentId, draft.targetLanguage],
  );
  if (existing) {
    throw new Error(`a project for id "${contentId}" (${draft.targetLanguage}) already exists; open it instead of importing twice`);
  }
  // An identity is immutable once created, so reuse the row if it exists.
  const song = get<{ song_id: string }>("SELECT song_id FROM songs WHERE song_id = ?", [contentId]);
  const projectId = `prj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const timestamp = nowIso();

  transaction(() => {
    if (!song) {
      run("INSERT INTO songs(song_id, target_language, title, artist, created_at) VALUES (?, ?, ?, ?, ?)", [
        contentId,
        draft.targetLanguage,
        title,
        artist,
        timestamp,
      ]);
    } else {
      const songRow = get<{ target_language: string }>("SELECT target_language FROM songs WHERE song_id = ?", [contentId]);
      if (songRow && songRow.target_language !== draft.targetLanguage) {
        throw new Error(`id "${contentId}" is already pinned to targetLanguage "${songRow.target_language}"`);
      }
    }
    run(
      `INSERT INTO projects(project_id, song_id, raw_json_path, raw_sha256, draft_json, content_json, content_hash, state, rights_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'raw-imported', ?, ?, ?)`,
      [
        projectId,
        contentId,
        input.rawPath,
        input.rawSha256,
        JSON.stringify(draft),
        JSON.stringify(draft),
        contentHash(draft),
        JSON.stringify(EMPTY_RIGHTS),
        timestamp,
        timestamp,
      ],
    );
    audit(projectId, "draft-imported", "operator", { songId: contentId, rawSha256: input.rawSha256 });
  });
  flushNow();
  return projectId;
}

export function saveRawSnapshot(sha256: string, bytes: Buffer): string {
  const target = rawDraftPath(sha256);
  if (!fs.existsSync(target)) writeFileAtomic(target, bytes, 0o444);
  return target;
}

export function getProjectDetail(projectId: string): ProjectDetail {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media ?? null;
  const marks = withReviewState(readMarks(projectId), content, media);
  const rights = readRights(row);
  const { errors, warnings } = projectIssues(row, content, media);
  const revisionCount = scalar<number>("SELECT COUNT(*) FROM revisions WHERE project_id = ?", [projectId]) ?? 0;
  return {
    summary: projectSummary(row),
    hostFileName: getHostFileName(row.song_id),
    hostCopy: hostCopyInfo(row.song_id),
    accessTier: getContentAccess(row.song_id),
    content,
    marks,
    storyMarks: isReeTalkContent(content) ? [] : readStoryMarks(projectId, media),
    media,
    rights,
    rawSha256: row.raw_sha256,
    rawJsonPath: row.raw_json_path,
    contentEditedAt: row.updated_at,
    revisionCount: Number(revisionCount),
    issues: errors,
    warnings,
    exports: exportSummaries(projectId),
    preflight: preflight(projectId),
  };
}

function invalidateApproval(projectId: string, reason: string): void {
  const row = loadProject(projectId);
  if (!row.approved_at) return;
  run("UPDATE projects SET approved_at = NULL, approved_by = NULL WHERE project_id = ?", [projectId]);
  audit(projectId, "approval-invalidated", "system", { reason });
}

interface ContentDiff {
  total: number;
  added: string[];
  removed: string[];
  changed: string[];
  lyricSync?: SyncCarryReport;
  storySync?: SyncCarryReport;
}

/** Line (song) or turn (ReeTalk) diff by id + timed text (translations/tokens do not count). */
function diffUnits(previous: ProjectContent, next: ProjectContent): ContentDiff {
  const units = (content: ProjectContent): Map<string, string> => new Map(syncUnits(content).map((unit) => [unit.id, syncExactText(unit.text)]));
  const before = units(previous);
  const after = units(next);
  const added: string[] = [];
  const changed: string[] = [];
  for (const [id, hash] of after) {
    if (!before.has(id)) added.push(id);
    else if (before.get(id) !== hash) changed.push(id);
  }
  const removed = [...before.keys()].filter((id) => !after.has(id));
  return { total: after.size, added, removed, changed };
}

/** Identity rules shared by editing and replacing: same profile, id and language. */
function assertSameIdentity(previous: ProjectContent, next: ProjectContent): void {
  if (!next || typeof next !== "object") throw new Error("content must be an object");
  if (isReeTalkContent(previous) !== isReeTalkContent(next)) {
    throw new Error(
      isReeTalkContent(previous)
        ? "this project is a ReeTalk dialogue; a song draft cannot replace it / این پروژه ری‌تاک است و فایل آهنگ جایگزینش نمی‌شود"
        : "this project is a song; a ReeTalk draft cannot replace it / این پروژه آهنگ است و فایل ری‌تاک جایگزینش نمی‌شود",
    );
  }
  if (isReeTalkContent(previous) && isReeTalkContent(next)) {
    if (next.dialogueId !== previous.dialogueId) {
      throw new Error(`dialogueId is immutable ("${previous.dialogueId}" ≠ "${next.dialogueId}") / شناسهٔ دیالوگ نباید عوض شود`);
    }
    if (next.targetLanguage !== previous.targetLanguage) throw new Error("targetLanguage is immutable for a dialogueId");
    if (next.categoryId !== previous.categoryId) {
      throw new Error(`categoryId is immutable ("${previous.categoryId}" ≠ "${next.categoryId}") / دستهٔ دیالوگ نباید عوض شود`);
    }
    if (!Array.isArray(next.turns) || next.turns.length === 0) throw new Error("a dialogue needs at least one turn");
    return;
  }
  const song = next as DraftContent;
  const before = previous as DraftContent;
  if (song.songId !== before.songId) throw new Error(`songId is immutable ("${before.songId}" ≠ "${song.songId}") / شناسهٔ آهنگ نباید عوض شود`);
  if (song.targetLanguage !== before.targetLanguage) throw new Error("targetLanguage is immutable for a songId");
  if (!Array.isArray(song.lyrics) || song.lyrics.length === 0) throw new Error("a project needs at least one lyric line");
}

/**
 * Write new content, keeping timings of every surviving line/turn id:
 * removed ids lose their mark, changed ids keep the timing but need review
 * again, and any real change invalidates the approval.
 */
function applyContent(projectId: string, next: ProjectContent, raw: { rawPath: string; rawSha256: string } | null): ContentDiff {
  const row = loadProject(projectId);
  const previous = readProjectContent(row);
  assertSameIdentity(previous, next);
  const diff = diffUnits(previous, next);
  const nextContentHash = contentHash(next);
  const title = isReeTalkContent(next) ? (next.title?.fa ?? "") : next.title;
  const artist = isReeTalkContent(next) ? "" : (next.artist ?? "");

  transaction(() => {
    if (raw) {
      run(
        `UPDATE projects SET content_json = ?, draft_json = ?, content_hash = ?, raw_json_path = ?, raw_sha256 = ?, updated_at = ?
          WHERE project_id = ?`,
        [JSON.stringify(next), JSON.stringify(next), nextContentHash, raw.rawPath, raw.rawSha256, nowIso(), projectId],
      );
    } else {
      run("UPDATE projects SET content_json = ?, content_hash = ?, updated_at = ? WHERE project_id = ?", [
        JSON.stringify(next),
        nextContentHash,
        nowIso(),
        projectId,
      ]);
    }
    run("UPDATE songs SET title = ?, artist = ? WHERE song_id = ?", [title, artist, row.song_id]);
    // Timings follow the text, never the learning layer: renumbered or
    // inserted lines keep their timing, vanished ones are parked (not deleted)
    // and come back when the same line returns. See syncCarry.ts.
    const media = readMedia(projectId)?.media ?? null;
    diff.lyricSync = carryLyricMarks(projectId, previous, next, media?.audioSha256 ?? "");
    diff.storySync = carryStoryMarks(projectId, previous, next, media?.storyAudioSha256 ?? null);
    if (nextContentHash !== row.content_hash) invalidateApproval(projectId, raw ? "draft replaced" : "content changed");
    audit(projectId, raw ? "draft-replaced" : "content-saved", "operator", {
      changedLines: diff.changed.length,
      removedLines: diff.removed.length,
      addedLines: diff.added.length,
      ...(diff.lyricSync && (diff.lyricSync.moved || diff.lyricSync.restored || diff.lyricSync.parked)
        ? { timingsMoved: diff.lyricSync.moved, timingsRestored: diff.lyricSync.restored, timingsParked: diff.lyricSync.parked }
        : {}),
      ...(diff.storySync && (diff.storySync.moved || diff.storySync.restored || diff.storySync.parked)
        ? { storyMoved: diff.storySync.moved, storyRestored: diff.storySync.restored, storyParked: diff.storySync.parked }
        : {}),
      ...(raw ? { rawSha256: raw.rawSha256 } : {}),
    });
  });
  refreshState(projectId);
  return diff;
}

export function saveContent(projectId: string, content: ProjectContent): ProjectDetail {
  applyContent(projectId, content, null);
  return getProjectDetail(projectId);
}

/** Replace the project's draft with a newly imported file (see import.ts). */
export function replaceProjectDraft(
  projectId: string,
  draft: ProjectContent,
  raw: { rawPath: string; rawSha256: string },
): Omit<ReplaceDraftOutcome, "warnings"> {
  const diff = applyContent(projectId, draft, raw);
  flushNow();
  const detail = getProjectDetail(projectId);
  const timingsKept = detail.marks.filter((mark) => mark.startMs !== null).length;
  const lyric = diff.lyricSync ?? EMPTY_CARRY;
  const story = diff.storySync ?? EMPTY_CARRY;
  return {
    detail,
    total: diff.total,
    added: lyric.fresh,
    removed: lyric.orphaned,
    changed: lyric.textChanged,
    timingsKept,
    timingsMoved: lyric.moved,
    timingsRestored: lyric.restored,
    timingsParked: lyric.parked,
    story: {
      total: storySyncUnits(draft).length,
      kept: story.kept,
      moved: story.moved,
      restored: story.restored,
      parked: story.parked,
      needTiming: story.fresh,
    },
    nextVersionCode: detail.preflight.nextVersionCode,
    ...(!isReeTalkContent(draft) && draft.class
      ? (() => {
          const kept = resolveClassTimings(draft.class, readClassStore(projectId)).size;
          return { classSync: { segments: draft.class.segments.length, kept, needTiming: draft.class.segments.length - kept } };
        })()
      : {}),
  };
}

export function saveRights(projectId: string, rights: RightsChecklist): ProjectDetail {
  const row = loadProject(projectId);
  const previous = readRights(row);
  const merged: RightsChecklist = { ...EMPTY_RIGHTS, ...rights };
  if (JSON.stringify(previous) !== JSON.stringify(merged)) {
    invalidateApproval(projectId, "rights checklist changed");
  }
  run("UPDATE projects SET rights_json = ?, updated_at = ? WHERE project_id = ?", [JSON.stringify(merged), nowIso(), projectId]);
  refreshState(projectId);
  return getProjectDetail(projectId);
}

/** Park every lyric/turn timing under the old audio and restore any parked under the new one. */
function swapAudioMarks(projectId: string, oldSha: string, newSha: string): void {
  const content = readProjectContent(loadProject(projectId));
  const units = syncUnits(content);
  const text = new Map(units.map((unit) => [unit.id, unit.text]));
  const rows = all<LyricMarkRow>(`SELECT ${LYRIC_MARK_COLUMNS} FROM lyric_marks WHERE project_id = ?`, [projectId]);
  parkTimings(
    projectId,
    "lyric",
    oldSha,
    rows.map((row) => ({
      lineId: row.line_id,
      text: text.get(row.line_id) ?? "",
      startMs: row.start_ms,
      endMs: row.end_ms,
      source: row.source,
      confidence: row.confidence,
    })),
  );
  run("DELETE FROM lyric_marks WHERE project_id = ?", [projectId]);
  const parked = readParked(projectId, "lyric", newSha);
  const byId = new Map(parked.map((entry) => [entry.lineId, entry]));
  const restored = matchParked(units, parked);
  for (const [unitId, parkedId] of restored) {
    const entry = byId.get(parkedId)!;
    insertLyricMark(projectId, {
      line_id: unitId,
      start_ms: entry.startMs,
      end_ms: entry.endMs,
      reviewed_audio_sha: null,
      reviewed_line_sha: null,
      source: entry.source ?? null,
      confidence: entry.confidence ?? null,
    });
  }
  unpark(projectId, "lyric", newSha, restored.values());
  if (rows.length || restored.size) audit(projectId, "timings-swapped-with-audio", "system", { parked: rows.length, restored: restored.size });
}

/** The same for story narration timings. */
function swapStoryMarks(projectId: string, newSha: string | null): void {
  const content = readProjectContent(loadProject(projectId));
  const units = storySyncUnits(content);
  const text = new Map(units.map((unit) => [unit.id, unit.text]));
  const rows = all<{ line_id: string; start_ms: number | null; end_ms: number | null; audio_sha: string | null }>(
    "SELECT line_id, start_ms, end_ms, audio_sha FROM story_marks WHERE project_id = ?",
    [projectId],
  );
  for (const sha of new Set(rows.map((row) => row.audio_sha).filter((sha): sha is string => !!sha && sha !== newSha))) {
    parkTimings(
      projectId,
      "story",
      sha,
      rows
        .filter((row) => row.audio_sha === sha)
        .map((row) => ({ lineId: row.line_id, text: text.get(row.line_id) ?? "", startMs: row.start_ms, endMs: row.end_ms })),
    );
  }
  run("DELETE FROM story_marks WHERE project_id = ?", [projectId]);
  if (!newSha) return;
  const parked = readParked(projectId, "story", newSha);
  const byId = new Map(parked.map((entry) => [entry.lineId, entry]));
  const restored = matchParked(units, parked);
  for (const [unitId, parkedId] of restored) {
    const entry = byId.get(parkedId)!;
    run("INSERT INTO story_marks(project_id, line_id, start_ms, end_ms, audio_sha) VALUES (?, ?, ?, ?, ?)", [
      projectId,
      unitId,
      entry.startMs,
      entry.endMs,
      newSha,
    ]);
  }
  unpark(projectId, "story", newSha, restored.values());
}

export function saveMedia(projectId: string, media: MediaInfo, resetReview: boolean): void {
  const timestamp = nowIso();
  transaction(() => {
    const previousAudio = get<{ audio_sha256: string; story_audio_sha256: string | null }>(
      "SELECT audio_sha256, story_audio_sha256 FROM project_media WHERE project_id = ?",
      [projectId],
    );
    const audioChanged = !!previousAudio && previousAudio.audio_sha256 !== media.audioSha256;
    const storyAudioChanged = (previousAudio?.story_audio_sha256 ?? null) !== (media.storyAudioSha256 ?? null);
    run(
      `INSERT INTO project_media(project_id, audio_copy_path, audio_source_name, audio_sha256, mime_type, extension, duration_ms, bytes,
        cover_copy_path, cover_sha256, cover_mime_type, cover_extension, cover_bytes,
        story_audio_copy_path, story_audio_sha256, story_audio_mime_type, story_audio_extension, story_audio_duration_ms, story_audio_bytes,
        imported_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET
         audio_copy_path = excluded.audio_copy_path,
         audio_source_name = excluded.audio_source_name,
         audio_sha256 = excluded.audio_sha256,
         mime_type = excluded.mime_type,
         extension = excluded.extension,
         duration_ms = excluded.duration_ms,
         bytes = excluded.bytes,
         cover_copy_path = excluded.cover_copy_path,
         cover_sha256 = excluded.cover_sha256,
         cover_mime_type = excluded.cover_mime_type,
         cover_extension = excluded.cover_extension,
         cover_bytes = excluded.cover_bytes,
         story_audio_copy_path = excluded.story_audio_copy_path,
         story_audio_sha256 = excluded.story_audio_sha256,
         story_audio_mime_type = excluded.story_audio_mime_type,
         story_audio_extension = excluded.story_audio_extension,
         story_audio_duration_ms = excluded.story_audio_duration_ms,
         story_audio_bytes = excluded.story_audio_bytes,
         imported_at = excluded.imported_at`,
      [
        projectId,
        media.audioPath,
        media.sourceName,
        media.audioSha256,
        media.mimeType,
        media.extension,
        Math.round(media.durationMs),
        media.bytes,
        media.coverPath ?? null,
        media.coverSha256 ?? null,
        media.coverMimeType ?? null,
        media.coverExtension ?? null,
        media.coverBytes ?? null,
        media.storyAudioPath ?? null,
        media.storyAudioSha256 ?? null,
        media.storyAudioMimeType ?? null,
        media.storyAudioExtension ?? null,
        media.storyAudioDurationMs === undefined ? null : Math.round(media.storyAudioDurationMs),
        media.storyAudioBytes ?? null,
        media.importedAt,
      ],
    );
    if (resetReview) {
      if (audioChanged) {
        // Different audio means the old millisecond positions no longer point
        // at the same syllables, so they are not just "unreviewed" — they are
        // gone. The operator re-syncs against the new waveform.
        // They are parked under the old audio, so choosing that audio again
        // (a wrong file picked by mistake) brings every timing back.
        swapAudioMarks(projectId, previousAudio.audio_sha256, media.audioSha256);
      } else {
        run("UPDATE lyric_marks SET reviewed_audio_sha = NULL, reviewed_line_sha = NULL WHERE project_id = ?", [projectId]);
      }
      invalidateApproval(projectId, audioChanged ? "audio replaced" : "audio re-imported");
    }
    if (storyAudioChanged) {
      // Story timing points into one narration: another (or no) story audio
      // makes every story mark meaningless. Re-saving the same file keeps them.
      // Parked per narration: switching back to the earlier narration restores them.
      swapStoryMarks(projectId, media.storyAudioSha256 ?? null);
      if (previousAudio) invalidateApproval(projectId, media.storyAudioSha256 ? "story audio replaced" : "story audio removed");
    }
    run("UPDATE projects SET updated_at = ? WHERE project_id = ?", [timestamp, projectId]);
    audit(projectId, resetReview ? "audio-imported" : "media-updated", "operator", {
      sha256: media.audioSha256,
      durationMs: media.durationMs,
      sourceName: media.sourceName,
    });
  });
  refreshState(projectId);
}

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(total % 1000).padStart(3, "0")}`;
}

export function saveMarks(projectId: string, patch: MarkPatch[], media: MediaInfo | null, content: ProjectContent): void {
  const validIds = new Set(isReeTalkContent(content) ? turnIds(content) : content.lyrics.map((line) => line.id));
  transaction(() => {
    for (const mark of patch) {
      if (!validIds.has(mark.lineId)) {
        throw new Error(isReeTalkContent(content) ? `unknown dialogue turn "${mark.lineId}"` : `unknown lyric line "${mark.lineId}"`);
      }
      if (mark.startMs !== null && (!Number.isInteger(mark.startMs) || mark.startMs < 0)) {
        throw new Error(`invalid startMs for ${mark.lineId}`);
      }
      if (mark.endMs !== null && (!Number.isInteger(mark.endMs) || mark.endMs < 0)) {
        throw new Error(`invalid endMs for ${mark.lineId}`);
      }
      // Only a *known* duration can reject a mark: with an unmeasured (0)
      // duration every start used to be refused and the whole batch was lost.
      if (media && media.durationMs > 0 && mark.startMs !== null && mark.startMs >= media.durationMs) {
        throw new Error(
          `startMs for ${mark.lineId} is outside the audio: ${clock(mark.startMs)} ≥ audio length ${clock(media.durationMs)}. ` +
            `زمان شروع ${mark.lineId} بعد از پایان فایل صوتی است — اگر طول صوت اشتباه است، فایل صوتی را دوباره انتخاب کنید.`,
        );
      }
      if (mark.startMs !== null && mark.endMs !== null && mark.endMs <= mark.startMs) {
        throw new Error(`endMs for ${mark.lineId} must be after startMs`);
      }
      // 1.0.40: a timing knows where it came from; absent = the operator's own.
      const source: MarkSource = mark.startMs === null ? "manual" : (mark.source ?? "manual");
      const confidence =
        source !== "manual" && typeof mark.confidence === "number" && Number.isFinite(mark.confidence) ? Math.min(1, Math.max(0, mark.confidence)) : null;
      const existing = get<{ start_ms: number | null; end_ms: number | null; source: string | null; confidence: number | null }>(
        "SELECT start_ms, end_ms, source, confidence FROM lyric_marks WHERE project_id = ? AND line_id = ?",
        [projectId, mark.lineId],
      );
      if (!existing) {
        run("INSERT INTO lyric_marks(project_id, line_id, start_ms, end_ms, source, confidence) VALUES (?, ?, ?, ?, ?, ?)", [
          projectId,
          mark.lineId,
          mark.startMs,
          mark.endMs,
          source,
          confidence,
        ]);
      } else if (existing.start_ms !== mark.startMs || existing.end_ms !== mark.endMs) {
        run(
          "UPDATE lyric_marks SET start_ms = ?, end_ms = ?, reviewed_audio_sha = NULL, reviewed_line_sha = NULL, source = ?, confidence = ? WHERE project_id = ? AND line_id = ?",
          [mark.startMs, mark.endMs, source, confidence, projectId, mark.lineId],
        );
        invalidateApproval(projectId, `timing changed for ${mark.lineId}`);
      } else if ((markSource(existing.source) ?? "manual") !== source || (existing.confidence ?? null) !== confidence) {
        // Same times, other label (an undo / redo across an import): the review stays.
        run("UPDATE lyric_marks SET source = ?, confidence = ? WHERE project_id = ? AND line_id = ?", [source, confidence, projectId, mark.lineId]);
      }
    }
    run("UPDATE projects SET updated_at = ? WHERE project_id = ?", [nowIso(), projectId]);
  });
  refreshState(projectId);
}

/**
 * Put the timings of checked draft timings (`lyrics[].sync`) on a song (1.0.40, import
 * and replace JSON). "Fill" only: a timing the operator made, an automatic
 * one, or an imported one already confirmed stays; an unconfirmed imported
 * timing may be refreshed by the newer file. Every written row is labelled
 * `imported` with its confidence and is not reviewed.
 */
export function applyLyricSync(projectId: string, plan: LyricSyncPlan, fileName: string): LyricSyncReport {
  const content = readProjectContent(loadProject(projectId));
  const base: LyricSyncReport = {
    fileName,
    applied: 0,
    lowConfidence: 0,
    skipped: plan.skipped.length,
    skippedReasons: countReasons(plan.skipped),
    unmatched: plan.unmatched,
    lineCount: plan.lineCount,
    rejected: plan.rejected,
    warnings: plan.warnings,
  };
  if (isReeTalkContent(content)) return { ...base, rejected: "lyric sync files are for songs only" };
  if (plan.rejected || plan.candidates.length === 0) return base;
  const order = content.lyrics.map((line) => line.id);
  const rows = all<LyricMarkRow>(`SELECT ${LYRIC_MARK_COLUMNS} FROM lyric_marks WHERE project_id = ?`, [projectId]);
  const existing = Object.fromEntries(
    rows.map((row) => [
      row.line_id,
      { startMs: row.start_ms, endMs: row.end_ms, locked: row.start_ms !== null && (row.source !== "imported" || row.reviewed_audio_sha !== null) },
    ]),
  );
  const merged = mergeTimings(order, existing, plan.candidates);
  const byId = new Map(plan.candidates.map((candidate) => [candidate.lineId, candidate]));
  transaction(() => {
    for (const entry of merged.applied) {
      const confidence = byId.get(entry.lineId)?.confidence ?? null;
      run("DELETE FROM lyric_marks WHERE project_id = ? AND line_id = ?", [projectId, entry.lineId]);
      insertLyricMark(projectId, {
        line_id: entry.lineId,
        start_ms: entry.startMs,
        end_ms: entry.endMs,
        reviewed_audio_sha: null,
        reviewed_line_sha: null,
        source: "imported",
        confidence,
      });
    }
    for (const lineId of merged.cleared) {
      run("UPDATE lyric_marks SET start_ms = NULL, end_ms = NULL, source = NULL, confidence = NULL WHERE project_id = ? AND line_id = ?", [projectId, lineId]);
    }
    if (merged.applied.length || merged.cleared.length) {
      invalidateApproval(projectId, "imported lyric timings");
      run("UPDATE projects SET updated_at = ? WHERE project_id = ?", [nowIso(), projectId]);
    }
  });
  const skipped = [...plan.skipped, ...merged.skipped];
  const report: LyricSyncReport = {
    ...base,
    applied: merged.applied.length,
    lowConfidence: merged.applied.filter((entry) => (byId.get(entry.lineId)?.confidence ?? 1) < LOW_SYNC_CONFIDENCE).length,
    skipped: skipped.length,
    skippedReasons: countReasons(skipped),
  };
  audit(projectId, "lyric-sync-imported", "operator", { fileName, applied: report.applied, skipped: report.skipped, lowConfidence: report.lowConfidence });
  refreshState(projectId);
  return report;
}

/**
 * Fill every lyric line with an evenly spaced start time.
 *
 * 46 lines of a 3-minute song are impractical to click one by one, so the
 * timeline offers this as a starting grid: the operator then drags the markers
 * that matter. It never runs on its own — the file is only correct once the
 * operator looked at it.
 */
export function distributeMarks(projectId: string): ProjectDetail {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media ?? null;
  if (!media || media.durationMs <= 0) throw new Error("select the audio first: distribution needs its duration");
  const targets = isReeTalkContent(content) ? content.turns : content.lyrics;
  if (targets.length === 0) throw new Error("this project has no lines to time");
  const step = media.durationMs / targets.length;
  const patch = targets.map((line, index) => ({
    lineId: line.id,
    startMs: Math.min(media.durationMs - 1, Math.round(step * index)),
    endMs: null,
  }));
  saveMarks(projectId, patch, media, content);
  audit(projectId, "timeline-distributed", "operator", { lines: patch.length, durationMs: media.durationMs });
  return getProjectDetail(projectId);
}

/**
 * Write story narration marks (1.0.15). Same validation as the lyric marks,
 * against the story audio: known published story line, integer ms, start
 * inside the narration, end after start and not past the narration.
 */
export function saveStoryMarks(projectId: string, patch: { lineId: string; startMs: number | null; endMs: number | null }[]): void {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (isReeTalkContent(content)) throw new Error("ReeTalk dialogues have no story");
  const media = readMedia(projectId)?.media ?? null;
  const sha = media?.storyAudioSha256 ?? null;
  if (!media || !sha) throw new Error("add the story audio before syncing the story / اول صوت داستان را اضافه کنید");
  const duration = media.storyAudioDurationMs ?? 0;
  const validIds = new Set(storyTimingLines(content).map((line) => line.id));
  transaction(() => {
    for (const mark of patch) {
      if (!validIds.has(mark.lineId)) throw new Error(`unknown story line "${mark.lineId}"`);
      if (mark.startMs !== null && (!Number.isInteger(mark.startMs) || mark.startMs < 0)) {
        throw new Error(`invalid startMs for ${mark.lineId}`);
      }
      if (mark.endMs !== null && (!Number.isInteger(mark.endMs) || mark.endMs < 0)) {
        throw new Error(`invalid endMs for ${mark.lineId}`);
      }
      if (duration > 0 && mark.startMs !== null && mark.startMs >= duration) {
        throw new Error(
          `startMs for ${mark.lineId} is outside the story audio: ${clock(mark.startMs)} ≥ ${clock(duration)}. ` +
            `زمان شروع ${mark.lineId} بعد از پایان صوت داستان است.`,
        );
      }
      if (duration > 0 && mark.endMs !== null && mark.endMs > duration) {
        throw new Error(`endMs for ${mark.lineId} is past the end of the story audio (${clock(duration)})`);
      }
      if (mark.startMs !== null && mark.endMs !== null && mark.endMs <= mark.startMs) {
        throw new Error(`endMs for ${mark.lineId} must be after startMs`);
      }
      const existing = get<{ start_ms: number | null; end_ms: number | null; audio_sha: string | null }>(
        "SELECT start_ms, end_ms, audio_sha FROM story_marks WHERE project_id = ? AND line_id = ?",
        [projectId, mark.lineId],
      );
      const endMs = mark.startMs === null ? null : mark.endMs;
      if (!existing) {
        run("INSERT INTO story_marks(project_id, line_id, start_ms, end_ms, audio_sha) VALUES (?, ?, ?, ?, ?)", [
          projectId,
          mark.lineId,
          mark.startMs,
          endMs,
          sha,
        ]);
        if (mark.startMs !== null) invalidateApproval(projectId, `story timing changed for ${mark.lineId}`);
      } else if (existing.start_ms !== mark.startMs || existing.end_ms !== endMs || existing.audio_sha !== sha) {
        run("UPDATE story_marks SET start_ms = ?, end_ms = ?, audio_sha = ? WHERE project_id = ? AND line_id = ?", [
          mark.startMs,
          endMs,
          sha,
          projectId,
          mark.lineId,
        ]);
        invalidateApproval(projectId, `story timing changed for ${mark.lineId}`);
      }
    }
    run("UPDATE projects SET updated_at = ? WHERE project_id = ?", [nowIso(), projectId]);
  });
  refreshState(projectId);
}

/** Even starting grid for the story narration (the operator refines it by ear). */
export function distributeStoryMarks(projectId: string): ProjectDetail {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (isReeTalkContent(content)) throw new Error("ReeTalk dialogues have no story");
  const media = readMedia(projectId)?.media ?? null;
  const duration = media?.storyAudioDurationMs ?? 0;
  if (!media?.storyAudioSha256 || duration <= 0) throw new Error("add the story audio first: distribution needs its duration");
  const lines = storyTimingLines(content);
  if (lines.length === 0) throw new Error("the story has no lines to time");
  const step = duration / lines.length;
  const patch = lines.map((line, index) => ({
    lineId: line.id,
    startMs: Math.min(duration - 1, Math.round(step * index)),
    endMs: null,
  }));
  saveStoryMarks(projectId, patch);
  audit(projectId, "story-timeline-distributed", "operator", { lines: patch.length, durationMs: duration });
  return getProjectDetail(projectId);
}

export function setReviewed(projectId: string, lineIds: string[], reviewed: boolean): ProjectDetail {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media ?? null;
  if (reviewed && !media) throw new Error("select the audio before reviewing lines");
  const lineShas = new Map(syncUnits(content).map((unit) => [unit.id, syncHash(unit.text)]));
  transaction(() => {
    for (const lineId of lineIds) {
      const mark = get<{ start_ms: number | null }>("SELECT start_ms FROM lyric_marks WHERE project_id = ? AND line_id = ?", [projectId, lineId]);
      if (!mark || mark.start_ms === null) {
        if (reviewed) throw new Error(`line "${lineId}" has no start time yet`);
        continue;
      }
      if (reviewed && media) {
        run("UPDATE lyric_marks SET reviewed_audio_sha = ?, reviewed_line_sha = ? WHERE project_id = ? AND line_id = ?", [
          media.audioSha256,
          lineShas.get(lineId) ?? "",
          projectId,
          lineId,
        ]);
      } else {
        run("UPDATE lyric_marks SET reviewed_audio_sha = NULL, reviewed_line_sha = NULL WHERE project_id = ? AND line_id = ?", [projectId, lineId]);
        invalidateApproval(projectId, "timeline review reset");
      }
    }
    run("UPDATE projects SET updated_at = ? WHERE project_id = ?", [nowIso(), projectId]);
  });
  refreshState(projectId);
  return getProjectDetail(projectId);
}

/**
 * Gates that must hold *before* a human can record an approval.
 *
 * `approved` and `approval-current` are deliberately excluded: they describe
 * the approval that is about to be created, so including them would make
 * approval impossible. The export path keeps using the full `preflight`.
 */
export const PRE_APPROVAL_GATES = ["audio", "duration", "timed", "timing", "story-timed", "reviewed", "content", "rights"] as const;

export function approveProject(projectId: string, approver: string, note: string): ProjectDetail {
  const report = preflight(projectId);
  const blocking = report.gates.filter((gate) => !gate.ok && (PRE_APPROVAL_GATES as readonly string[]).includes(gate.key));
  if (blocking.length) {
    throw new Error(`approval blocked: ${blocking.map((gate) => `${gate.labelEn} (${gate.detail})`).join("; ")}`);
  }
  if (!approver.trim()) throw new Error("approver name is required");
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const marks = readMarks(projectId);
  const media = readMedia(projectId)?.media ?? null;
  const rights = readRights(row);
  const revisionId = `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const snapshot = {
    revisionId,
    projectId,
    songId: row.song_id,
    approvedAt: nowIso(),
    approver,
    note,
    content,
    marks,
    storyMarks: readStoryMarks(projectId, media),
    media,
    rights,
  };
  const snapshotBytes = Buffer.from(JSON.stringify(snapshot, null, 2), "utf8");
  const snapshotPath = path.join(revisionsDir(), `${revisionId}.json`);
  writeFileAtomic(snapshotPath, snapshotBytes, 0o444);
  const snapshotSha = sha256Hex(snapshotBytes);
  const timestamp = nowIso();

  transaction(() => {
    run(
      `INSERT INTO revisions(revision_id, project_id, song_id, snapshot_path, snapshot_sha256, media_sha256, timeline_sha256,
        content_hash, status, imported_at, approved_at, approver, rights_checklist_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?)`,
      [
        revisionId,
        projectId,
        row.song_id,
        snapshotPath,
        snapshotSha,
        media?.audioSha256 ?? null,
        report.timelineHash,
        report.contentHash,
        timestamp,
        timestamp,
        approver,
        rights.evidenceRef,
      ],
    );
    run("UPDATE projects SET approved_at = ?, approved_by = ?, updated_at = ? WHERE project_id = ?", [timestamp, approver, timestamp, projectId]);
    run("UPDATE projects SET state = 'approved' WHERE project_id = ?", [projectId]);
    audit(projectId, "approved", approver, { revisionId, note, contentHash: report.contentHash, timelineHash: report.timelineHash });
  });
  flushNow();
  return getProjectDetail(projectId);
}

export function revokeApproval(projectId: string, actor: string): ProjectDetail {
  loadProject(projectId);
  transaction(() => {
    run("UPDATE projects SET approved_at = NULL, approved_by = NULL, updated_at = ? WHERE project_id = ?", [nowIso(), projectId]);
    audit(projectId, "approval-revoked", actor, {});
  });
  refreshState(projectId);
  return getProjectDetail(projectId);
}

export function removeProject(projectId: string): void {
  const row = loadProject(projectId);
  const exportsForProject = scalar<number>("SELECT COUNT(*) FROM exports WHERE project_id = ?", [projectId]) ?? 0;
  if (Number(exportsForProject) > 0) {
    throw new Error("this project already produced exports; archive the project instead of deleting it");
  }
  transaction(() => {
    run("DELETE FROM lyric_marks WHERE project_id = ?", [projectId]);
    run("DELETE FROM story_marks WHERE project_id = ?", [projectId]);
    run("DELETE FROM parked_marks WHERE project_id = ?", [projectId]);
    run("DELETE FROM project_media WHERE project_id = ?", [projectId]);
    run("DELETE FROM revisions WHERE project_id = ?", [projectId]);
    run("DELETE FROM projects WHERE project_id = ?", [projectId]);
    audit(projectId, "project-deleted", "operator", { songId: row.song_id });
  });
  try {
    fs.rmSync(projectDir(projectId), { recursive: true, force: true });
  } catch {
    /* the database record is gone; stale files are harmless */
  }
  const remaining = scalar<number>("SELECT COUNT(*) FROM projects WHERE song_id = ?", [row.song_id]) ?? 0;
  if (Number(remaining) === 0) run("DELETE FROM songs WHERE song_id = ?", [row.song_id]);
  flushNow();
}

export function latestRevision(projectId: string) {
  return get<{ revision_id: string; snapshot_path: string; content_hash: string; timeline_sha256: string; media_sha256: string | null }>(
    "SELECT revision_id, snapshot_path, content_hash, timeline_sha256, media_sha256 FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1",
    [projectId],
  );
}

export function buildLessonForExport(projectId: string, release?: LessonRelease): { lesson: Lesson; media: MediaInfo; content: DraftContent } {
  const row = loadProject(projectId);
  const stored = readProjectContent(row);
  if (isReeTalkContent(stored)) throw new Error("this project is a ReeTalk dialogue: export it as a dialogue pack");
  const content = stored;
  const media = readMedia(projectId)?.media ?? null;
  if (!media) throw new Error("select audio from the system before exporting");
  const marks = readMarks(projectId);
  const storyMarks = readStoryMarks(projectId, media);
  const lesson = assembleLesson({
    content,
    marks,
    storyMarks,
    media,
    rights: readRights(row),
    release,
  });
  const structural = validateLessonStructure(lesson);
  if (structural.length) {
    throw new Error(
      `lesson.json failed schema validation: ${structural
        .map((issue) => `${issue.path} ${issue.message}`)
        .slice(0, 5)
        .join("; ")}`,
    );
  }
  return { lesson, media, content };
}

/**
 * Build the published `dialogue.json` for a ReeTalk project. The version code
 * is decided before assembly because it is embedded in the JSON itself.
 */
export function buildReeTalkForExport(projectId: string, contentVersionCode: number): { dialogue: ReetalkDialogue; media: MediaInfo; draft: ReetalkDraft } {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (!isReeTalkContent(content)) throw new Error("this project is a song lesson, not a ReeTalk dialogue");
  const media = readMedia(projectId)?.media ?? null;
  if (!media) throw new Error("select the recorded audio from the system before exporting");
  const marks = readMarks(projectId);
  const dialogue = assembleDialogue({ draft: content, marks, media, contentVersionCode });
  const errors = validateReeTalkDialogue(dialogue, media.durationMs, media.audioSha256).filter((issue) => issue.severity === "error");
  if (errors.length) {
    throw new Error(
      `dialogue.json failed validation: ${errors
        .map((issue) => `${issue.path} ${issue.message}`)
        .slice(0, 5)
        .join("; ")}`,
    );
  }
  return { dialogue, media, draft: content };
}

export function readPayload(exportId: string): unknown {
  const row = get<{ payload_json: string }>("SELECT payload_json FROM exports WHERE export_id = ?", [exportId]);
  if (!row) throw new Error("export not found");
  return JSON.parse(row.payload_json);
}

export function exportRow(exportId: string) {
  return get<ExportRow>("SELECT * FROM exports WHERE export_id = ?", [exportId]);
}

export { parseRowList };
