import fs from "node:fs";
import path from "node:path";
import {
  SUPPORTED_LANGUAGES,
  isReeTalkContent,
  isTargetLanguage,
  type DraftContent,
  type ImportOutcome,
  type Issue,
  type LyricSyncLoad,
  type LyricSyncReport,
  type ReplaceDraftOutcome,
  type Level,
  type ReetalkDraft,
  type TargetLanguage,
} from "../shared/types";
import { isLyricSyncFileName, LYRIC_SYNC_MAX_BYTES, lyricSyncNameFor, lyricSyncStem, parseLyricSync, planLyricSync, type LyricSyncFile } from "../shared/lyricsync";
import { audit, flushNow } from "./db";
import { readFileLimited } from "./paths";
import { applyLyricSync, createProject, getProjectDetail, loadProject, readMedia, readProjectContent, replaceProjectDraft, saveRawSnapshot } from "./projects";
import { isReeTalkDraft, validateReeTalkDraft } from "./reetalk";
import { sha256Hex } from "./util";
import {
  findForbiddenKeys,
  formatIssues,
  parseStrictJson,
  validateContentSemantics,
  validateDraftStructure,
} from "./validation";

const DRAFT_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Import of a content-only draft: a song `.rddraft.json` or a ReeTalk
 * `.reetalkdraft.json`.
 *
 * The draft is untrusted input: it is read as UTF-8 (BOM rejected), parsed with
 * a duplicate-key rejecting parser and scanned for media/timings/keys. The
 * profile is decided by `contentType` — a ReeTalk file never enters the song
 * pipeline (and vice versa) — then the matching validator runs. Only after all
 * of that is a local project created; the original bytes are kept as an
 * immutable snapshot.
 */
export type ParsedDraft =
  | { kind: "reetalk"; draft: ReetalkDraft; bytes: Buffer; sha: string; warnings: Issue[] }
  | { kind: "song"; draft: DraftContent; bytes: Buffer; sha: string; warnings: Issue[] };

/**
 * Read + fully validate a draft file without touching the database. Shared by
 * the first import and by "replace JSON" on an existing project.
 */
export function parseDraftFile(filePath: string): ParsedDraft {
  if (isLyricSyncFileName(path.basename(filePath))) {
    throw new Error(
      `this is a lyric sync file, not a draft: import "${lyricSyncStem(path.basename(filePath))}.rddraft.json" next to it — its timings are read automatically. ` +
        "این فایل سینک لیریک است، نه پیش‌نویس: فایل ‎.rddraft.json‎ کنارش را وارد کنید؛ سینک خودکار خوانده می‌شود.",
    );
  }
  const bytes = readFileLimited(filePath, DRAFT_MAX_BYTES);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new Error("draft starts with a UTF-8 BOM; save it as UTF-8 without BOM");
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("draft is not valid UTF-8");
  }
  let parsed: unknown;
  try {
    parsed = parseStrictJson(text);
  } catch (error) {
    throw new Error(`draft is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const forbidden = findForbiddenKeys(parsed);
  if (forbidden.length) {
    throw new Error(`draft contains media/timing data that only Windows may add: ${formatIssues(forbidden.slice(0, 4))}`);
  }
  const sha = sha256Hex(bytes);

  if (isReeTalkDraft(parsed) || (parsed && typeof parsed === "object" && (parsed as { contentType?: unknown }).contentType === "reetalk")) {
    const issues = validateReeTalkDraft(parsed);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length) {
      throw new Error(`ReeTalk draft failed validation: ${formatIssues(errors.slice(0, 6))}`);
    }
    return { kind: "reetalk", draft: parsed as ReetalkDraft, bytes, sha, warnings: issues.filter((issue) => issue.severity === "warning") };
  }

  const structural = validateDraftStructure(parsed);
  if (structural.length) {
    throw new Error(`draft failed schema validation: ${formatIssues(structural.slice(0, 6))}`);
  }
  const draft = parsed as DraftContent;
  const semantic = validateContentSemantics(draft);
  const errors = semantic.filter((issue) => issue.severity === "error");
  if (errors.length) {
    throw new Error(`draft has blocking content errors: ${formatIssues(errors.slice(0, 6))}`);
  }
  return { kind: "song", draft, bytes, sha, warnings: semantic.filter((issue) => issue.severity === "warning") };
}

export function importDraftFile(filePath: string): ImportOutcome {
  const parsed = parseDraftFile(filePath);
  const snapshotPath = saveRawSnapshot(parsed.sha, parsed.bytes);
  const projectId = createProject({ draft: parsed.draft, rawPath: snapshotPath, rawSha256: parsed.sha });
  audit(projectId, "raw-snapshot-stored", "system", { rawPath: snapshotPath, rawSha256: parsed.sha });
  if (parsed.kind === "reetalk") {
    audit(projectId, "reetalk-draft-imported", "operator", { dialogueId: parsed.draft.dialogueId, turns: parsed.draft.turns.length });
  }
  const lyricSync = importSidecarSync(projectId, filePath, parsed.bytes);
  flushNow();
  const outcome: ImportOutcome =
    parsed.kind === "reetalk"
      ? { projectId, songId: parsed.draft.dialogueId, title: parsed.draft.title.fa, issues: [], warnings: parsed.warnings }
      : { projectId, songId: parsed.draft.songId, title: parsed.draft.title, issues: [], warnings: parsed.warnings };
  return lyricSync ? { ...outcome, lyricSync } : outcome;
}

/* ----------------------- synced lyrics (1.0.40) ----------------------- */

/** sha256 of the draft bytes as written, with LF and with CRLF line ends (git may convert them). */
function draftShaVariants(bytes: Buffer): Set<string> {
  const text = bytes.toString("utf8");
  const lf = text.replace(/\r\n/g, "\n");
  return new Set([sha256Hex(bytes), sha256Hex(Buffer.from(lf, "utf8")), sha256Hex(Buffer.from(lf.replace(/\n/g, "\r\n"), "utf8"))]);
}

function readLyricSyncFile(file: string): LyricSyncFile {
  const bytes = readFileLimited(file, LYRIC_SYNC_MAX_BYTES);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("lyric sync file: not valid UTF-8");
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw new Error("lyric sync file: starts with a UTF-8 BOM; save it as UTF-8 without BOM");
  return parseLyricSync(text);
}

/**
 * The optional `<stem>.lyricsync.json` next to a draft that was just
 * imported or used to replace a project's JSON. A broken, foreign or stale
 * file never fails the draft: it comes back `rejected` with the reason.
 */
function importSidecarSync(projectId: string, draftPath: string, draftBytes: Buffer): LyricSyncReport | undefined {
  const fileName = lyricSyncNameFor(path.basename(draftPath));
  const file = path.join(path.dirname(draftPath), fileName);
  if (!fs.existsSync(file)) return undefined;
  const empty: LyricSyncReport = { fileName, applied: 0, lowConfidence: 0, skipped: 0, skippedReasons: {}, unmatched: 0, lineCount: 0, rejected: null, warnings: [] };
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content)) return { ...empty, rejected: "lyric sync files are for songs only" };
  let sync: LyricSyncFile;
  try {
    sync = readLyricSyncFile(file);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    audit(projectId, "lyric-sync-rejected", "system", { fileName, reason });
    return { ...empty, lineCount: content.lyrics.length, rejected: reason };
  }
  const plan = planLyricSync(
    sync,
    { songId: content.songId, targetLanguage: content.targetLanguage, lines: content.lyrics },
    { hashMatches: !!sync.draftSha256 && draftShaVariants(draftBytes).has(sync.draftSha256), durationMs: readMedia(projectId)?.media.durationMs ?? 0 },
  );
  if (plan.rejected) audit(projectId, "lyric-sync-rejected", "system", { fileName, reason: plan.rejected });
  return applyLyricSync(projectId, plan, fileName);
}

/**
 * A sync file picked on the timeline: checked against the song as it is now
 * (its draft hash against the JSON the project was last imported from).
 * Nothing is written — the timeline applies it as one undoable step.
 */
export function loadLyricSyncFor(projectId: string, file: string): LyricSyncLoad {
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (isReeTalkContent(content)) throw new Error("lyric sync files are for songs only");
  const sync = readLyricSyncFile(file);
  let hashes = new Set([row.raw_sha256]);
  try {
    if (row.raw_json_path && fs.existsSync(row.raw_json_path)) hashes = draftShaVariants(fs.readFileSync(row.raw_json_path));
  } catch {
    // the stored hash alone
  }
  const plan = planLyricSync(
    sync,
    { songId: content.songId, targetLanguage: content.targetLanguage, lines: content.lyrics },
    { hashMatches: !!sync.draftSha256 && hashes.has(sync.draftSha256), durationMs: readMedia(projectId)?.media.durationMs ?? 0 },
  );
  audit(projectId, "lyric-sync-loaded", "operator", { fileName: path.basename(file), candidates: plan.candidates.length, rejected: plan.rejected });
  return { fileName: path.basename(file), plan };
}

/**
 * Replace the content of an existing project with a new draft file (same id,
 * same language, same profile). Audio, cover and the timings of every line or
 * turn whose id survives are kept; the next export gets a new version.
 */
export function replaceDraftFile(projectId: string, filePath: string): ReplaceDraftOutcome {
  const parsed = parseDraftFile(filePath);
  const snapshotPath = saveRawSnapshot(parsed.sha, parsed.bytes);
  const outcome = replaceProjectDraft(projectId, parsed.draft, { rawPath: snapshotPath, rawSha256: parsed.sha });
  const lyricSync = importSidecarSync(projectId, filePath, parsed.bytes);
  if (!lyricSync) return { ...outcome, warnings: parsed.warnings.length };
  flushNow();
  return { ...outcome, detail: lyricSync.applied ? getProjectDetail(projectId) : outcome.detail, warnings: parsed.warnings.length, lyricSync };
}

const SONG_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALE = new RegExp(`^(?:${SUPPORTED_LANGUAGES.join("|")})(?:-[A-Za-z0-9]{2,8}){1,3}$`);

export function createEmptyDraft(input: {
  songId: string;
  title: string;
  artist: string;
  targetLanguage: TargetLanguage;
  locale: string;
  level: Level;
}): ImportOutcome {
  const songId = input.songId.trim().toLowerCase();
  if (!SONG_ID.test(songId)) throw new Error("songId must be lowercase letters, digits and dashes (slug)");
  if (!input.title.trim()) throw new Error("title is required");
  if (!LOCALE.test(input.locale)) throw new Error("locale must look like en-GB, es-ES or ko-KR");
  if (!input.locale.startsWith(input.targetLanguage)) throw new Error("locale must start with the target language");

  const draft: DraftContent = {
    draftSchemaVersion: 1,
    songId,
    targetLanguage: input.targetLanguage,
    locale: input.locale,
    title: input.title.trim(),
    artist: input.artist.trim(),
    level: input.level,
    createdAt: new Date().toISOString(),
    generator: "Reedance Studio — blank project",
    notes: "Blank project created inside the studio. Fill lines, vocabulary, grammar and questions, then select audio from the system.",
    sources: {
      lyrics: { description: "Operator-created content", rightsStatus: "unverified" },
      lesson: { description: "Operator-created content", rightsStatus: "unverified" },
    },
    credits: { lyrics: "", noticeFa: "", noticeEn: "" },
    lyrics: [{ id: "line-1", text: "", translationFa: "", translationEn: "", tokens: [] }],
    vocabulary: [],
    grammar: [],
    idioms: [],
    sentences: [],
    vocabularyTables: [],
    questions: [],
  };
  const bytes = Buffer.from(JSON.stringify(draft, null, 2), "utf8");
  const sha = sha256Hex(bytes);
  const snapshotPath = saveRawSnapshot(sha, bytes);
  const projectId = createProject({ draft, rawPath: snapshotPath, rawSha256: sha });
  return { projectId, songId, title: draft.title, issues: [], warnings: [] };
}

export function readDraftPreview(filePath: string): { songId: string; title: string; targetLanguage: TargetLanguage; lines: number } {
  const bytes = readFileLimited(filePath, DRAFT_MAX_BYTES);
  const draft = JSON.parse(bytes.toString("utf8")) as DraftContent;
  return {
    songId: draft.songId,
    title: draft.title,
    targetLanguage: draft.targetLanguage,
    lines: draft.lyrics?.length ?? 0,
  };
}

export function draftFileName(songId: string): string {
  return `${songId}.rddraft.json`;
}

export function pickExisting(target: string): boolean {
  try {
    return fs.statSync(path.resolve(target)).isFile();
  } catch {
    return false;
  }
}
