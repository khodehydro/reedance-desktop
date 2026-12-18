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
  type ProjectDetail,
  type ReplaceDraftOutcome,
  type Level,
  type ReetalkDraft,
  type TargetLanguage,
} from "../shared/types";
import { planLyricSync, splitDraftSync, type LyricSyncSet } from "../shared/lyricsync";
import { migrateSongContent } from "./contentMigration";
import { audit, flushNow } from "./db";
import { readFileLimited } from "./paths";
import { applyLyricSync, createProject, getProjectDetail, loadProject, readMedia, readProjectContent, replaceProjectDraft, saveRawSnapshot } from "./projects";
import { countLanguages, deleteLanguage, languageProblems, listLanguages, MAX_LANGUAGES, upsertLanguage } from "./languages";
import { isReeTalkDraft, validateReeTalkDraft } from "./reetalk";
import { sha256Hex } from "./util";
import { IS_OPERATOR } from "../shared/edition";
import {
  findForbiddenKeys,
  formatIssues,
  parseStrictJson,
  validateContentSemantics,
  validateDraftStructure,
  validateDraftStructureWithoutVoices,
  validateVoicesStructure,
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
  | {
      kind: "song";
      /** The content without any `lyrics[].sync` (that is what a project stores). */
      draft: DraftContent;
      bytes: Buffer;
      sha: string;
      warnings: Issue[];
      /** 1.0.41: the suggested timings the draft carried on its lines; null = none. */
      sync: LyricSyncSet | null;
    };

/**
 * Read + fully validate a draft file without touching the database. Shared by
 * the first import and by "replace JSON" on an existing project.
 */
export function parseDraftFile(filePath: string): ParsedDraft {
  // The name is refused before the file is read: a .lyricsync.json is never a draft, wherever it is.
  refuseLyricSyncName(path.basename(filePath));
  return parseDraftBytes(readFileLimited(filePath, DRAFT_MAX_BYTES), path.basename(filePath));
}

function refuseLyricSyncName(fileName: string): void {
  if (/\.lyricsync\.json$/i.test(fileName)) {
    throw new Error(
      "separate .lyricsync.json files are not used: the timings go into the draft itself, as lyrics[].sync on each line. " +
        "فایل جداگانهٔ سینک استفاده نمی‌شود: زمان هر سطر داخل خود پیش‌نویس، در lyrics[].sync همان سطر، می‌آید.",
    );
  }
}

/** The same checks on bytes already in memory (1.0.55: the draft inside a work package). */
export function parseDraftBytes(bytes: Buffer, fileName: string): ParsedDraft {
  if (bytes.length > DRAFT_MAX_BYTES) throw new Error("draft is larger than 4 MiB");
  refuseLyricSyncName(fileName);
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
  // 1.0.74: a draft written before sentences & notes (idioms / ReeTalk phrases /
  // a notes string) is moved to the new shape exactly like stored projects.
  const legacy: Issue[] =
    parsed && typeof parsed === "object" && !Array.isArray(parsed) && migrateSongContent(parsed as Record<string, unknown>)
      ? [
          {
            path: "$",
            severity: "warning",
            message:
              "older draft shape (before Studio 1.0.74) moved: idioms are now sentences & expressions with a kind, notes start empty / پیش‌نویس قدیمی به ساختار تازه منتقل شد: اصطلاح‌ها حالا در «جمله‌ها و اصطلاحات» با نوع هستند و فهرست نکته‌ها خالی است",
          },
        ]
      : [];

  if (isReeTalkDraft(parsed) || (parsed && typeof parsed === "object" && (parsed as { contentType?: unknown }).contentType === "reetalk")) {
    if (IS_OPERATOR) {
      throw new Error(
        "this is a ReeTalk draft; Reedance Operator works on songs only. / این پیش‌نویس ری‌تاک است؛ نرم‌افزار اپراتور فقط برای آهنگ‌هاست.",
      );
    }
    const issues = validateReeTalkDraft(parsed);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length) {
      throw new Error(`ReeTalk draft failed validation: ${formatIssues(errors.slice(0, 6))}`);
    }
    return { kind: "reetalk", draft: parsed as ReetalkDraft, bytes, sha, warnings: [...legacy, ...issues.filter((issue) => issue.severity === "warning")] };
  }

  const structural = validateDraftStructure(parsed);
  if (structural.length) {
    // Teacher voices (1.0.48): name the voices problem readably instead of the oneOf noise.
    const hasVoices = !!parsed && typeof parsed === "object" && "voices" in (parsed as object);
    const voiceIssues = hasVoices ? validateVoicesStructure((parsed as DraftContent).voices, false) : [];
    if (voiceIssues.length && validateDraftStructureWithoutVoices(parsed as DraftContent).length === 0) {
      throw new Error(`the voices in this draft failed schema validation / ساختار ویس‌های این پیش‌نویس درست نیست: ${formatIssues(voiceIssues.slice(0, 6))}`);
    }
    throw new Error(`draft failed schema validation: ${formatIssues(structural.slice(0, 6))}`);
  }
  // The timings leave the content here: a project never stores lyrics[].sync.
  const { draft, sync } = splitDraftSync(parsed as DraftContent & { lyrics: (DraftContent["lyrics"][number] & { sync?: unknown })[] });
  const semantic = validateContentSemantics(draft);
  const errors = semantic.filter((issue) => issue.severity === "error");
  if (errors.length) {
    throw new Error(`draft has blocking content errors: ${formatIssues(errors.slice(0, 6))}`);
  }
  return { kind: "song", draft, bytes, sha, warnings: [...legacy, ...semantic.filter((issue) => issue.severity === "warning")], sync };
}

export function importDraftFile(filePath: string): ImportOutcome {
  const parsed = parseDraftFile(filePath);
  const snapshotPath = saveRawSnapshot(parsed.sha, parsed.bytes);
  const projectId = createProject({ draft: parsed.draft, rawPath: snapshotPath, rawSha256: parsed.sha });
  audit(projectId, "raw-snapshot-stored", "system", { rawPath: snapshotPath, rawSha256: parsed.sha });
  if (parsed.kind === "reetalk") {
    audit(projectId, "reetalk-draft-imported", "operator", { dialogueId: parsed.draft.dialogueId, turns: parsed.draft.turns.length });
  }
  const lyricSync = parsed.kind === "song" ? applyDraftSync(projectId, parsed.sync, path.basename(filePath)) : undefined;
  flushNow();
  const outcome: ImportOutcome =
    parsed.kind === "reetalk"
      ? { projectId, songId: parsed.draft.dialogueId, title: parsed.draft.title.fa, issues: [], warnings: parsed.warnings }
      : { projectId, songId: parsed.draft.songId, title: parsed.draft.title, issues: [], warnings: parsed.warnings };
  return lyricSync ? { ...outcome, lyricSync } : outcome;
}

/* ----------------------- synced lyrics (1.0.40, in the draft since 1.0.41) ----------------------- */

/**
 * Put the timings a draft carried (`lyrics[].sync`) on the project that was
 * just imported or replaced: fill only, labelled imported, unconfirmed.
 * undefined = the draft had no timings (nothing to report, nothing changes).
 */
function applyDraftSync(projectId: string, sync: LyricSyncSet | null, fileName: string): LyricSyncReport | undefined {
  if (!sync) return undefined;
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content)) return undefined;
  const plan = planLyricSync(
    sync,
    { songId: content.songId, targetLanguage: content.targetLanguage, lines: content.lyrics },
    { durationMs: readMedia(projectId)?.media.durationMs ?? 0 },
  );
  if (plan.rejected) audit(projectId, "lyric-sync-rejected", "system", { fileName, reason: plan.rejected });
  return applyLyricSync(projectId, plan, fileName);
}

/**
 * A synced draft picked on the timeline (for a song made before its JSON had
 * timings): fully validated like an import, then its timings are checked
 * against the song as it is now — each by its line text. The project content
 * is NOT replaced and nothing is written; the timeline applies the timings as
 * one undoable step.
 */
export function loadLyricSyncFor(projectId: string, file: string): LyricSyncLoad {
  const content = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(content)) throw new Error("synced lyrics are for songs only");
  const parsed = parseDraftFile(file);
  if (parsed.kind !== "song") throw new Error("this is a ReeTalk draft, not a song");
  if (!parsed.sync || !parsed.sync.lines.length) {
    throw new Error("this JSON has no timings (no lyrics[].sync) · این جیسون زمانی ندارد (lyrics[].sync ندارد)");
  }
  const plan = planLyricSync(
    parsed.sync,
    { songId: content.songId, targetLanguage: content.targetLanguage, lines: content.lyrics },
    { durationMs: readMedia(projectId)?.media.durationMs ?? 0 },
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
  const lyricSync = parsed.kind === "song" ? applyDraftSync(projectId, parsed.sync, path.basename(filePath)) : undefined;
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
    authorNotes: "Blank project created inside the studio. Fill lines, vocabulary, grammar and questions, then select audio from the system.",
    sources: {
      lyrics: { description: "Operator-created content", rightsStatus: "unverified" },
      lesson: { description: "Operator-created content", rightsStatus: "unverified" },
    },
    credits: { lyrics: "", noticeFa: "", noticeEn: "" },
    lyrics: [{ id: "line-1", text: "", translationFa: "", translationEn: "", tokens: [] }],
    vocabulary: [],
    grammar: [],
    sentences: [],
    notes: [],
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

/* ----------------------- teaching languages (1.0.75) ----------------------- */

/**
 * Store a translated teaching-language file for a project. The file goes
 * through the exact same read + validation pipeline as a draft import
 * (size, UTF-8, strict JSON, draft schema, content semantics), then the
 * identity and line-id rules of `languageProblems` decide whether it may be
 * stored for THIS project. Adding a file never touches the base content,
 * its hash or the approval. Returns the refreshed project detail.
 */
export function addLanguageFile(projectId: string, filePath: string): ProjectDetail {
  const row = loadProject(projectId);
  const base = readProjectContent(row);
  if (isReeTalkContent(base)) throw new Error("ReeTalk dialogues have no teaching languages yet");
  const parsed = parseDraftFile(filePath);
  if (parsed.kind !== "song") throw new Error("the file is a ReeTalk dialogue; only song content can be a teaching language");
  const language = parsed.draft;
  const check = languageProblems(base, language);
  if (check.errors.length) throw new Error(check.errors.join("; "));
  const code = check.code;
  if (!listLanguages(projectId).some((item) => item.language === code) && countLanguages(projectId) >= MAX_LANGUAGES) {
    throw new Error(`this project already holds ${MAX_LANGUAGES} teaching languages; remove one before adding another`);
  }
  const { replaced, sha256 } = upsertLanguage(projectId, code, language, path.basename(filePath));
  audit(
    projectId,
    replaced ? "language-replaced" : "language-added",
    "operator",
    {
      language: code,
      file: path.basename(filePath),
      sha256,
      fileSha256: parsed.sha,
      ...(parsed.warnings.length ? { fileWarnings: parsed.warnings.map((issue) => issue.message) } : {}),
      ...(check.warnings.length ? { warnings: check.warnings } : {}),
      ...(check.missing ? { missing: check.missing } : {}),
      ...(check.extra ? { extra: check.extra } : {}),
    },
  );
  flushNow();
  return getProjectDetail(projectId);
}

/** Drop one stored teaching-language file; the pack keeps the others. */
export function removeProjectLanguage(projectId: string, language: string): ProjectDetail {
  if (!deleteLanguage(projectId, language)) throw new Error(`no teaching language "${language}" is stored for this project`);
  audit(projectId, "language-removed", "operator", { language });
  flushNow();
  return getProjectDetail(projectId);
}
