import fs from "node:fs";
import path from "node:path";
import {
  isReeTalkContent,
  type DraftContent,
  type ExportOutcome,
  type HostCopyInfo,
  type Lesson,
  type LessonRelease,
  type MediaInfo,
  type PreflightReport,
  type ReetalkDialogue,
} from "../shared/types";
import { all, audit, flushNow, get, run, scalar, transaction } from "./db";
import { ensureStudioKeys, getAesKey, PACK_KEY_ID } from "./keys";
import { assertInside, packageDirFor, writeFileAtomic } from "./paths";
import {
  buildLessonForExport,
  buildReeTalkForExport,
  exportGatesFor,
  exportRow,
  loadProject,
  preflight,
  readMarks,
  readMedia,
  readPayload,
  readProjectContent,
  readRights,
  readStoryMarks,
} from "./projects";
import { assembleLesson } from "./lesson";
import { languageProblems, readLanguageContents } from "./languages";
import { buildSyncFile, writeWebBundle } from "./webBundle";
import { writePackageCover } from "./media";
import { validateReeTalkDialogue } from "./reetalk";
import { nowIso, sha256Hex } from "./util";
import { decryptPack, encryptPack, packFileName, packNonce, parsePackHeader } from "./crypto/pack";
import { buildZip, LANG_ENTRY, LANG_PREFIX, readZipStrict, ZIP_MAX_TOTAL, type LangEntryName, type ZipEntryInput, type ZipProfile } from "./crypto/zip";
import { normalizeKey, validatePublishedVoices, validateLessonSemantics, validateLessonStructure } from "./validation";
import { voicesForExport } from "./voices";
import { refreshHostCopy } from "./hostCopy";
import { resolveExportAccess, type AccessDecision } from "./contentAccess";
import { ACCESS_MISSING, readPackAccess, type ContentAccessTier } from "../shared/access";
import { packStorage } from "../shared/packMedia";
import { practiceSummary } from "../shared/practice";
import { MAX_CONTENT_VERSION, parsePackName, VERSION_LOWER, VERSION_TAKEN } from "../shared/packNames";
import type { PackVersionInfo } from "../shared/types";
import { highestVersionFile, placePack } from "./packVersions";
import { writePackCatalog } from "./packCatalog";
import type { PackCatalog } from "../shared/catalog";

const LESSON_MAX_BYTES = 4 * 1024 * 1024;
const PACK_MAX_BYTES = 256 * 1024 * 1024;

export interface ExportOptions {
  encryptionKeyId: string;
  displayVersion: string;
  /**
   * Free / premium for this export (1.0.59). Omitted = the tier stored for the
   * content id; with neither, the export is refused. Always written into the
   * pack (1.0.62).
   */
  access?: ContentAccessTier;
  /**
   * 1.0.72: the version the owner chose. Omitted: the newest built version when the content is
   * unchanged (the same file again), otherwise the next one (1 for the first export).
   */
  versionCode?: number;
  /** 1.0.72: rebuild a version that already has a file with other bytes (only for a version never published). */
  replaceVersion?: boolean;
}

export interface ExportContext {
  archiveRoot: string;
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/** Highest version built for this id on this computer (database and `v000003.rdpack` files); 0 = none. */
function highestBuiltVersion(contentId: string, dir: string | null): number {
  const fromDb = Number(scalar<number>("SELECT COALESCE(MAX(version_code), 0) FROM exports WHERE song_id = ?", [contentId]) ?? 0);
  return Math.max(fromDb, highestVersionFile(dir));
}

/**
 * Versions (1.0.72) are chosen by the owner and never counted by exports: the
 * same content and the same version always give the same file, on every
 * computer. Without a request the newest built version is rebuilt (1 for a
 * first export). A version below the newest built one is refused (phones never
 * go back).
 */
export function resolvePackVersion(contentId: string, dir: string | null, requested?: number): number {
  const highest = highestBuiltVersion(contentId, dir);
  const version = requested ?? Math.max(1, highest);
  if (!Number.isInteger(version) || version < 1 || version > MAX_CONTENT_VERSION) {
    throw new Error(`the version must be a whole number 1…${MAX_CONTENT_VERSION} / شمارهٔ نسخه باید عدد صحیح ۱ تا ${MAX_CONTENT_VERSION} باشد`);
  }
  if (version < highest) {
    throw new Error(
      `${VERSION_LOWER}: v${version} is lower than v${highest}, the newest version built for "${contentId}"; phones never go back to a lower version / نسخهٔ ${version} از نسخهٔ ${highest} (آخرین نسخهٔ ساخته‌شده) پایین‌تر است؛ گوشی‌ها هرگز به نسخهٔ پایین‌تر برنمی‌گردند`,
    );
  }
  return version;
}

/** The version field of the export section (1.0.72). */
export function packVersionInfo(contentId: string, dir: string | null): PackVersionInfo {
  const highest = highestBuiltVersion(contentId, dir);
  return { highest, suggested: Math.max(1, highest) };
}

/** The database row of a built version, when it still describes exactly these bytes. */
function sameExportRow(contentId: string, versionCode: number, packSha: string): string | null {
  const row = get<{ export_id: string; pack_sha256: string }>("SELECT export_id, pack_sha256 FROM exports WHERE song_id = ? AND version_code = ?", [
    contentId,
    versionCode,
  ]);
  return row && row.pack_sha256 === packSha ? row.export_id : null;
}

/** A published version is on phones: it can never get other bytes, only a higher version can follow it. */
function assertUnpublished(contentId: string, versionCode: number): void {
  const published = scalar<number>(
    "SELECT COUNT(*) FROM publications p JOIN exports e ON e.export_id = p.export_id WHERE e.song_id = ? AND e.version_code = ?",
    [contentId, versionCode],
  );
  if (Number(published ?? 0) > 0) {
    throw new Error(
      `${VERSION_TAKEN}: v${versionCode} of "${contentId}" is published; raise the version instead / نسخهٔ ${versionCode} منتشر شده و جایگزین‌شدنی نیست؛ شمارهٔ نسخه را بالا ببرید`,
    );
  }
}

/** Forget the record of a version that is rebuilt with other bytes (one row per id and version). */
function dropExportRows(contentId: string, versionCode: number): void {
  for (const row of all<{ export_id: string }>("SELECT export_id FROM exports WHERE song_id = ? AND version_code = ?", [contentId, versionCode])) {
    run("DELETE FROM publications WHERE export_id = ?", [row.export_id]);
    run("DELETE FROM export_lexemes WHERE export_id = ?", [row.export_id]);
    run("DELETE FROM export_counts WHERE export_id = ?", [row.export_id]);
    run("DELETE FROM exports WHERE export_id = ?", [row.export_id]);
  }
}

/**
 * Identity is fixed across versions (package-version handoff): every earlier
 * export of this id must carry the same language (and, for ReeTalk, the same
 * category). The panel and Android compare the new pack with the installed one
 * and refuse a change, so the studio refuses it before writing a file.
 */
function assertStableIdentity(contentId: string, language: string, categoryId?: string): void {
  // payload_json is the catalog record of that export (1.0.73, src/shared/catalog.ts).
  const rows = all<{ payload_json: string; version_code: number }>("SELECT payload_json, version_code FROM exports WHERE song_id = ?", [contentId]);
  for (const row of rows) {
    let payload: { language?: unknown; categoryId?: unknown };
    try {
      payload = JSON.parse(row.payload_json) as typeof payload;
    } catch {
      continue;
    }
    if (typeof payload.language === "string" && payload.language !== language) {
      throw new Error(`"${contentId}" was exported as ${payload.language} (v${row.version_code}); the language of a package can never change`);
    }
    if (categoryId !== undefined && typeof payload.categoryId === "string" && payload.categoryId !== categoryId) {
      throw new Error(`"${contentId}" was exported in category ${payload.categoryId} (v${row.version_code}); the category of a dialogue can never change`);
    }
  }
}

/** The simple-name copy for the download host; never fails the export itself. */
function writeHostCopy(contentId: string): { hostCopy?: HostCopyInfo; hostCopyError?: string } {
  try {
    const copy = refreshHostCopy(contentId);
    return copy ? { hostCopy: copy } : {};
  } catch (error) {
    return { hostCopyError: error instanceof Error ? error.message : String(error) };
  }
}

export interface QuickExportInput {
  displayVersion?: string;
  access?: ContentAccessTier;
  versionCode?: number;
  replaceVersion?: boolean;
}

/**
 * The single button the operator uses.
 *
 * Everything the contract needs is resolved here: the embedded pack key and a
 * version string. No key picker, no confirmation dialogs.
 */
export function runQuickExport(projectId: string, input: QuickExportInput, context: ExportContext): ExportOutcome {
  const { encryptionKeyId } = ensureStudioKeys();
  const requested = (input.displayVersion ?? "").trim();
  return runExport(
    projectId,
    {
      encryptionKeyId,
      displayVersion: /^\d+\.\d+\.\d+$/.test(requested) ? requested : "1.0.0",
      ...(input.access !== undefined ? { access: input.access } : {}),
      ...(input.versionCode !== undefined ? { versionCode: input.versionCode } : {}),
      ...(input.replaceVersion ? { replaceVersion: true } : {}),
    },
    context,
  );
}

/** The version field of the export section for a project (song or ReeTalk). */
export function projectPackVersionInfo(projectId: string, context: ExportContext): PackVersionInfo {
  const stored = readProjectContent(loadProject(projectId));
  const contentId = isReeTalkContent(stored) ? stored.dialogueId : stored.songId;
  const dir = context.archiveRoot ? packageDirFor(context.archiveRoot, stored.targetLanguage, contentId) : null;
  return packVersionInfo(contentId, dir);
}

/** Package folder `<archive>/<lang>/<id>/`: the versioned packs, `catalog.json` and the readable cover. */
export function songArchiveDir(context: ExportContext, targetLanguage: string, songId: string): string {
  const dir = packageDirFor(context.archiveRoot, targetLanguage, songId);
  ensureDir(dir);
  return dir;
}

/**
 * Export dispatch: the profile of the stored project decides whether a song
 * `lesson.json` pack or a ReeTalk `dialogue.json` pack is produced. Both use
 * the same container, key and versioning rules; the pack is re-opened and
 * verified, and its `catalog.json` is written next to it, before the operator
 * sees a success message.
 */
export function runExport(projectId: string, options: ExportOptions, context: ExportContext): ExportOutcome {
  const content = readProjectContent(loadProject(projectId));
  const go = (chosen: ExportOptions): ExportOutcome =>
    isReeTalkContent(content) ? runReeTalkExport(projectId, chosen, context) : runSongExport(projectId, chosen, context);
  if (options.versionCode !== undefined || options.replaceVersion) return go(options);
  // No version chosen (library card, one call): unchanged content rebuilds the newest version
  // (the same file); changed content becomes the next version. A chosen version is never moved.
  try {
    return go(options);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith(VERSION_TAKEN)) throw error;
    const contentId = isReeTalkContent(content) ? content.dialogueId : content.songId;
    const dir = context.archiveRoot ? packageDirFor(context.archiveRoot, content.targetLanguage, contentId) : null;
    return go({ ...options, versionCode: highestBuiltVersion(contentId, dir) + 1 });
  }
}

function assertExportLock(report: ReturnType<typeof preflight>, kind: "song" | "reetalk"): void {
  if (report.canExport) return;
  // Only the gates that actually block an export are reported; the review and
  // approval gates still exist in the data model but never lock the file.
  const failed = report.gates
    .filter((gate) => !gate.ok && (exportGatesFor(kind) as readonly string[]).includes(gate.key))
    .map((gate) => `${gate.labelEn}: ${gate.detail}`);
  throw new Error(`export is locked — ${failed.join("; ")}`);
}

function assertCommonOptions(options: ExportOptions): void {
  if (!/^\d+\.\d+\.\d+$/.test(options.displayVersion)) {
    throw new Error("displayVersion must look like 1.0.0");
  }
  // The pack key is embedded in the binary; a released pack must carry the
  // embedded key id. Any other id can never be opened by the Android app.
  if (options.encryptionKeyId !== PACK_KEY_ID) {
    throw new Error(`packs must use the embedded pack key ${PACK_KEY_ID}`);
  }
}

interface LanguagePackParts {
  entries: { name: LangEntryName; data: Buffer }[];
  published: string[];
  skipped: { language: string; reason: string }[];
  stale: { language: string; missing: number; extra: number }[];
}

/**
 * Teaching languages (1.0.75): every stored translation that still fits the
 * base content becomes one `lang-XX.json` entry, assembled exactly like the
 * base lesson (same marks and timings, same `release` and `access`, the
 * teacher voices included) and validated against the same contracts. A file
 * that no longer matches the base or fails validation never blocks the song:
 * it is skipped with a reason and the pack ships without it — the rule voices
 * have followed since 1.0.48.
 */
function buildLanguageEntries(input: {
  projectId: string;
  base: DraftContent;
  baseLesson: Lesson;
  media: MediaInfo;
  release: LessonRelease;
  access: ContentAccessTier;
}): LanguagePackParts {
  const parts: LanguagePackParts = { entries: [], published: [], skipped: [], stale: [] };
  const stored = readLanguageContents(input.projectId);
  if (!stored.length) return parts;
  const marks = readMarks(input.projectId);
  const storyMarks = readStoryMarks(input.projectId, input.media);
  const rights = readRights(loadProject(input.projectId));
  for (const { language, content } of stored) {
    const check = languageProblems(input.base, content);
    if (check.errors.length) {
      parts.skipped.push({ language, reason: check.errors.join("; ") });
      continue;
    }
    if (check.missing || check.extra) parts.stale.push({ language, missing: check.missing, extra: check.extra });
    try {
      const assembled = assembleLesson({
        content,
        marks,
        storyMarks,
        media: input.media,
        rights,
        release: input.release,
        access: input.access,
      });
      const { access: tierBlock, ...rest } = assembled;
      const langLesson: Lesson = {
        ...rest,
        ...(input.baseLesson.voices ? { voices: input.baseLesson.voices } : {}),
        access: tierBlock,
      };
      const problems = [
        ...validateLessonStructure(langLesson),
        ...validatePublishedVoices(langLesson).filter((issue) => issue.severity === "error"),
        ...validateLessonSemantics(langLesson, input.media.durationMs, input.media.audioSha256).filter((issue) => issue.severity === "error"),
      ];
      if (problems.length) {
        parts.skipped.push({ language, reason: `${problems[0].path} ${problems[0].message}` });
        continue;
      }
      const data = Buffer.from(JSON.stringify(langLesson, null, 2), "utf8");
      if (data.length > LESSON_MAX_BYTES) {
        parts.skipped.push({ language, reason: "the language lesson exceeds the 4 MiB contract limit" });
        continue;
      }
      parts.entries.push({ name: `lang-${language}.json`, data });
      parts.published.push(language);
    } catch (error) {
      parts.skipped.push({ language, reason: (error as Error).message });
    }
  }
  return parts;
}

/**
 * Song export: the `.rdpack` is the whole release; the version travels inside
 * lesson.json (`release`) and in the file name `v000003.rdpack`. Next to the
 * pack the readable cover (the panel's image) and `catalog.json` (the panel's
 * record, 1.0.73) are written.
 */
function runSongExport(projectId: string, options: ExportOptions, context: ExportContext): ExportOutcome {
  const report = preflight(projectId);
  assertExportLock(report, "song");
  assertCommonOptions(options);

  // The version is decided first: with `release` enabled it is part of lesson.json.
  const stored = readProjectContent(loadProject(projectId));
  if (isReeTalkContent(stored)) throw new Error("this project is a ReeTalk dialogue: export it as a dialogue pack");
  assertStableIdentity(stored.songId, stored.targetLanguage);
  const access = resolveExportAccess(stored.songId, options.access, projectId);
  const songDir = songArchiveDir(context, stored.targetLanguage, stored.songId);
  const versionCode = resolvePackVersion(stored.songId, songDir, options.versionCode);
  // Local record only (database); nothing time-dependent goes into the pack (1.0.72).
  const releasedAt = nowIso();
  // 1.0.31: the version always travels inside lesson.json (no setting any more).
  const embedRelease = true;
  const built = buildLessonForExport(projectId, access.tier, {
    contentVersionCode: versionCode,
    displayVersion: options.displayVersion,
  });
  const media = built.media;
  let lesson = built.lesson;
  // Practice v2 (1.0.61): listening / speaking questions, gapFill and echo, always as authored (1.0.62).
  const practice = practiceSummary(lesson);
  // Teacher voices (1.0.48): complete voices always go in; incomplete ones never block the song.
  const voicesPart = voicesForExport(projectId, stored);
  let voicesSkipped = voicesPart.skippedReason;
  let voicesSkippedFa = voicesPart.skippedReasonFa;
  if (voicesPart.published) {
    const candidate: Lesson = { ...lesson, voices: voicesPart.published.voices };
    const problems = [...validateLessonStructure(candidate), ...validatePublishedVoices(candidate).filter((issue) => issue.severity === "error")];
    if (problems.length) {
      voicesSkipped = `voices: ${problems[0].path} ${problems[0].message}`;
      voicesSkippedFa = `ویس‌ها با قرارداد lesson.json نمی‌خوانند: ${problems[0].path} ${problems[0].message}`;
    } else lesson = candidate;
  }
  if (voicesSkipped) audit(projectId, "voices-not-published", "system", { reason: voicesSkipped });
  // Access tier (1.0.59, required 1.0.62): set by buildLessonForExport, authenticated with the rest of lesson.json by the pack's AES-GCM tag.
  // It is moved to the end so the voices block never changes its place in the file.
  const { access: tierBlock, ...rest } = lesson;
  lesson = { ...rest, access: tierBlock };
  const semantic = validateLessonSemantics(lesson, media.durationMs, media.audioSha256);
  const blocking = semantic.filter((issue) => issue.severity === "error");
  if (blocking.length) {
    throw new Error(
      `lesson validation failed: ${blocking
        .map((issue) => `${issue.path} ${issue.message}`)
        .slice(0, 6)
        .join("; ")}`,
    );
  }
  const lessonBytes = Buffer.from(JSON.stringify(lesson, null, 2), "utf8");
  if (lessonBytes.length > LESSON_MAX_BYTES) throw new Error("lesson.json exceeds the 4 MiB contract limit");

  // Media bytes come from the project copy, never from the operator's source path.
  const audioBytes = fs.readFileSync(media.audioPath);
  if (sha256Hex(audioBytes) !== media.audioSha256) {
    throw new Error("the project audio copy changed after import; re-select the audio");
  }
  // Teaching languages (1.0.75): stored translations become lang-XX.json entries.
  const languageParts = buildLanguageEntries({
    projectId,
    base: stored,
    baseLesson: lesson,
    media,
    release: { contentVersionCode: versionCode, displayVersion: options.displayVersion },
    access: access.tier,
  });
  const entries: ZipEntryInput[] = [
    { name: "lesson.json", data: lessonBytes, compress: true },
    {
      name: `audio.${media.extension}` as "audio.mp3" | "audio.m4a" | "audio.wav",
      data: audioBytes,
      compress: true,
    },
  ];
  let coverBytes: Buffer | null = null;
  if (media.coverPath && media.coverExtension) {
    coverBytes = fs.readFileSync(media.coverPath);
    entries.push({
      name: `cover.${media.coverExtension}` as "cover.jpg" | "cover.png" | "cover.webp",
      data: coverBytes,
      compress: true,
    });
  }
  if (media.storyAudioPath && media.storyAudioExtension && media.storyAudioSha256) {
    const storyBytes = fs.readFileSync(media.storyAudioPath);
    if (sha256Hex(storyBytes) !== media.storyAudioSha256) {
      throw new Error("the project story audio copy changed after import; re-select the story audio");
    }
    entries.push({
      name: `story.${media.storyAudioExtension}` as "story.mp3" | "story.m4a" | "story.wav",
      data: storyBytes,
      compress: true,
    });
  }
  if (lesson.voices && voicesPart.published) {
    for (const file of voicesPart.published.files) entries.push({ name: file.name as ZipEntryInput["name"], data: file.bytes, compress: true });
  }
  for (const entry of languageParts.entries) entries.push({ name: entry.name, data: entry.data, compress: true });
  const storage = packStorage("song", lesson, Object.fromEntries(entries.map((entry) => [entry.name, entry.data.length])));
  const zip = buildZip(entries);
  const aesKey = getAesKey(options.encryptionKeyId);
  const pack = encryptPack(zip, options.encryptionKeyId, aesKey);
  if (pack.length > PACK_MAX_BYTES) throw new Error("pack exceeds the 256 MiB contract limit");
  const packSha = sha256Hex(pack);

  // Refuse a lexemeId that already means a different word in this language.
  for (const word of lesson.vocabulary) {
    const existing = get<{ normalized_key: string }>("SELECT normalized_key FROM lexeme_registry WHERE target_language = ? AND lexeme_id = ?", [
      lesson.targetLanguage,
      word.lexemeId,
    ]);
    if (existing && existing.normalized_key !== word.normalizedKey) {
      throw new Error(
        `lexemeId "${word.lexemeId}" already points to "${existing.normalized_key}" but this version uses "${word.normalizedKey}"; keep lexeme ids stable`,
      );
    }
  }

  const fileName = packFileName(versionCode);
  const packPath = path.join(songDir, fileName);
  const placement = placePack(stored.songId, packPath, pack, versionCode, !!options.replaceVersion, () => assertUnpublished(stored.songId, versionCode));
  // Readable cover next to the pack (best effort: the pack is the contract).
  let coverPath: string | undefined;
  if (coverBytes && media.coverExtension) {
    try {
      coverPath = writePackageCover(songDir, coverBytes, media.coverExtension);
    } catch (error) {
      audit(projectId, "package-cover-failed", "system", { message: (error as Error).message });
    }
  }
  // Re-open everything we just produced before recording the version.
  const verification = verifyArtifacts({
    packPath,
    contentBytes: lessonBytes,
    audioSha256: media.audioSha256,
    mediaDurationMs: media.durationMs,
    aesKey,
    expectedSha: packSha,
    profile: "lesson",
    versionCode,
    access: access.tier,
  });
  // The panel's record of this pack, read back from the written file (1.0.73); also kept as the export's payload.
  const { catalogPath, catalog } = writePackCatalog(songDir, "song", pack, fileName, aesKey);
  const payloadBytes = Buffer.from(JSON.stringify(catalog), "utf8");

  // Web sidecar (1.0.75): lesson.json + sync.json + the audio (and every
  // language file) in the clear, beside the pack, for the web app. A failure
  // here never takes the pack down — the pack is the contract.
  let webBundlePath: string | undefined;
  let webBundleError: string | undefined;
  try {
    webBundlePath = writeWebBundle(packPath, [
      { name: "lesson.json", data: lessonBytes },
      { name: "sync.json", data: buildSyncFile(lesson) },
      { name: `audio.${media.extension}`, data: audioBytes },
      ...languageParts.entries,
    ]);
  } catch (error) {
    webBundleError = (error as Error).message;
    audit(projectId, "web-bundle-failed", "system", { message: webBundleError });
  }

  // The same bytes as the recorded version keep their record; anything else replaces it (one row per id and version).
  const kept = sameExportRow(lesson.songId, versionCode, packSha);
  const exportId = kept ?? `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const revision = get<{ revision_id: string }>("SELECT revision_id FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1", [projectId]);
  if (!kept) transaction(() => {
    dropExportRows(lesson.songId, versionCode);
    run(
      `INSERT INTO exports(export_id, project_id, revision_id, song_id, version_code, display_version, pack_path, pack_sha256, pack_size,
        payload_json, encryption_key_id, exported_at, file_state, access_tier, access_embedded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'present', ?, ?)`,
      [
        exportId,
        projectId,
        revision?.revision_id ?? null,
        lesson.songId,
        versionCode,
        options.displayVersion,
        packPath,
        packSha,
        pack.length,
        payloadBytes.toString("utf8"),
        options.encryptionKeyId,
        releasedAt,
        access.tier,
        1,
      ],
    );
    for (const word of lesson.vocabulary) {
      run(
        `INSERT INTO export_lexemes(export_id, lexeme_id, normalized_key, lemma, target_language)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT(export_id, lexeme_id) DO NOTHING`,
        [exportId, word.lexemeId, normalizeKey(word.normalizedKey), word.lemma, lesson.targetLanguage],
      );
      run(
        `INSERT INTO lexeme_registry(target_language, lexeme_id, normalized_key, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(target_language, lexeme_id) DO UPDATE SET normalized_key = excluded.normalized_key, updated_at = excluded.updated_at`,
        [lesson.targetLanguage, word.lexemeId, normalizeKey(word.normalizedKey), nowIso()],
      );
    }
    run(
      `INSERT INTO export_counts(export_id, sentence_count, grammar_count, lyric_line_count, note_count, question_count, vocab_table_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        exportId,
        lesson.sentences.length,
        lesson.grammar.length,
        lesson.lyrics.length,
        lesson.notes.length,
        lesson.questions.length,
        lesson.vocabularyTables.length,
      ],
    );
    audit(projectId, "exported", "operator", {
      exportId,
      versionCode,
      packSha256: packSha,
      sizeBytes: pack.length,
      encryptionKeyId: options.encryptionKeyId,
      packOnly: true,
      releaseEmbedded: embedRelease,
      voicesPublished: !!lesson.voices,
      accessTier: access.tier,
      ...(languageParts.published.length || languageParts.skipped.length
        ? {
            languagesPublished: languageParts.published,
            ...(languageParts.skipped.length ? { languagesSkipped: languageParts.skipped } : {}),
            ...(languageParts.stale.length ? { languagesStale: languageParts.stale } : {}),
          }
        : {}),
      ...(webBundlePath ? { webBundle: webBundlePath } : {}),
      ...(webBundleError ? { webBundleError } : {}),
    });
  });
  flushNow();
  const host = writeHostCopy(stored.songId);

  return {
    exportId,
    versionCode,
    displayVersion: options.displayVersion,
    packPath,
    placement,
    packSha256: packSha,
    packSize: pack.length,
    catalogPath,
    catalog,
    ...(coverPath ? { coverPath } : {}),
    ...host,
    releaseEmbedded: embedRelease,
    ...(stored.voices
      ? {
          voicesPublished: !!lesson.voices,
          ...(voicesSkipped ? { voicesSkippedReason: voicesSkipped, voicesSkippedReasonFa: voicesSkippedFa ?? voicesSkipped } : {}),
        }
      : {}),
    access: accessOutcome(access),
    storage,
    practice,
    ...(languageParts.published.length ? { languagesPublished: languageParts.published } : {}),
    ...(languageParts.skipped.length ? { languagesSkipped: languageParts.skipped } : {}),
    ...(languageParts.stale.length ? { languagesStale: languageParts.stale } : {}),
    ...(webBundlePath ? { webBundlePath } : {}),
    ...(webBundleError ? { webBundleError } : {}),
    verification: {
      packLength: verification.packLength,
      packSha256: verification.packSha256,
      audioSha256: verification.audioSha256,
      lessonSchemaOk: verification.lessonSchemaOk,
      zipEntries: verification.zipEntries,
      nonceBase64url: verification.nonceBase64url,
    },
  };
}

/**
 * ReeTalk export: `dialogue.json + audio` (+ the optional cover) sealed under the
 * same container/key as a song pack, with `catalog.json` next to it. The
 * version code is decided first because it is embedded in dialogue.json, and
 * every turn carries an explicit interval (recorded end, else the next turn's
 * start, else the audio duration).
 */
function runReeTalkExport(projectId: string, options: ExportOptions, context: ExportContext): ExportOutcome {
  const report = preflight(projectId);
  assertExportLock(report, "reetalk");
  assertCommonOptions(options);

  const stored = readProjectContent(loadProject(projectId));
  if (!isReeTalkContent(stored)) throw new Error("this project is not a ReeTalk dialogue");
  assertStableIdentity(stored.dialogueId, stored.targetLanguage, stored.categoryId);
  const access = resolveExportAccess(stored.dialogueId, options.access, projectId);
  const songDir = songArchiveDir(context, stored.targetLanguage, stored.dialogueId);
  const versionCode = resolvePackVersion(stored.dialogueId, songDir, options.versionCode);
  const built = buildReeTalkForExport(projectId, versionCode, access.tier);
  const media = built.media;
  const dialogue: ReetalkDialogue = built.dialogue;

  const dialogueBytes = Buffer.from(JSON.stringify(dialogue, null, 2), "utf8");
  if (dialogueBytes.length > LESSON_MAX_BYTES) throw new Error("dialogue.json exceeds the 4 MiB contract limit");

  const audioBytes = fs.readFileSync(media.audioPath);
  if (sha256Hex(audioBytes) !== media.audioSha256) {
    throw new Error("the project audio copy changed after import; re-select the audio");
  }
  // Optional cover (1.0.24): shipped when selected, otherwise the pack is
  // dialogue.json + audio. The same decision drives dialogue.media.cover.
  const coverExtension = dialogue.media.cover ? media.coverExtension : undefined;
  let coverBytes: Buffer | null = null;
  if (dialogue.media.cover && media.coverPath && coverExtension) {
    coverBytes = fs.readFileSync(media.coverPath);
    if (sha256Hex(coverBytes) !== media.coverSha256) {
      throw new Error("the project cover copy changed after import; re-select the cover");
    }
  }

  const entries: ZipEntryInput[] = [
    { name: "dialogue.json", data: dialogueBytes, compress: true },
    {
      name: `audio.${media.extension}` as "audio.mp3" | "audio.m4a" | "audio.wav",
      data: audioBytes,
      compress: true,
    },
  ];
  if (coverBytes && coverExtension) {
    entries.push({ name: `cover.${coverExtension}`, data: coverBytes, compress: true });
  }
  const storage = packStorage("reetalk", dialogue, Object.fromEntries(entries.map((entry) => [entry.name, entry.data.length])));
  const zip = buildZip(entries, "reetalk");
  const aesKey = getAesKey(options.encryptionKeyId);
  const pack = encryptPack(zip, options.encryptionKeyId, aesKey);
  if (pack.length > PACK_MAX_BYTES) throw new Error("pack exceeds the 256 MiB contract limit");
  const packSha = sha256Hex(pack);

  const fileName = packFileName(versionCode);
  const packPath = path.join(songDir, fileName);
  const placement = placePack(stored.dialogueId, packPath, pack, versionCode, !!options.replaceVersion, () =>
    assertUnpublished(stored.dialogueId, versionCode),
  );

  // Readable cover next to the pack (1.0.23). Best effort: the pack is the
  // contract, a locked cover file must not fail the export.
  let coverPath: string | undefined;
  if (coverBytes && coverExtension) {
    try {
      coverPath = writePackageCover(songDir, coverBytes, coverExtension);
    } catch (error) {
      audit(projectId, "package-cover-failed", "system", { message: (error as Error).message });
    }
  }
  const verification = verifyArtifacts({
    packPath,
    contentBytes: dialogueBytes,
    audioSha256: media.audioSha256,
    mediaDurationMs: media.durationMs,
    aesKey,
    expectedSha: packSha,
    profile: "reetalk",
    versionCode,
    access: access.tier,
  });
  const { catalogPath, catalog } = writePackCatalog(songDir, "reetalk", pack, fileName, aesKey);
  const payloadBytes = Buffer.from(JSON.stringify(catalog), "utf8");

  // The same bytes as the recorded version keep their record; anything else replaces it (one row per id and version).
  const kept = sameExportRow(dialogue.dialogueId, versionCode, packSha);
  const exportId = kept ?? `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const revision = get<{ revision_id: string }>("SELECT revision_id FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1", [projectId]);
  if (!kept) transaction(() => {
    dropExportRows(dialogue.dialogueId, versionCode);
    run(
      `INSERT INTO exports(export_id, project_id, revision_id, song_id, version_code, display_version, pack_path, pack_sha256, pack_size,
        payload_json, encryption_key_id, exported_at, file_state, access_tier, access_embedded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'present', ?, ?)`,
      [
        exportId,
        projectId,
        revision?.revision_id ?? null,
        dialogue.dialogueId,
        versionCode,
        options.displayVersion,
        packPath,
        packSha,
        pack.length,
        payloadBytes.toString("utf8"),
        options.encryptionKeyId,
        nowIso(),
        access.tier,
        1,
      ],
    );
    const grammarTables = dialogue.learning.grammar.reduce((total, card) => total + card.tables.length, 0);
    run(
      `INSERT INTO export_counts(export_id, sentence_count, grammar_count, lyric_line_count, note_count, question_count, vocab_table_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        exportId,
        dialogue.learning.sentences.length,
        dialogue.learning.grammar.length,
        dialogue.turns.length,
        dialogue.learning.notes.length,
        dialogue.learning.questions.length,
        grammarTables,
      ],
    );
    audit(projectId, "exported", "operator", {
      exportId,
      versionCode,
      contentType: "reetalk",
      packSha256: packSha,
      sizeBytes: pack.length,
      encryptionKeyId: options.encryptionKeyId,
      packOnly: true,
      accessTier: access.tier,
    });
  });
  flushNow();
  const host = writeHostCopy(stored.dialogueId);

  return {
    exportId,
    versionCode,
    displayVersion: options.displayVersion,
    packPath,
    placement,
    packSha256: packSha,
    packSize: pack.length,
    catalogPath,
    catalog,
    ...(coverPath ? { coverPath } : {}),
    ...host,
    access: accessOutcome(access),
    storage,
    verification: {
      packLength: verification.packLength,
      packSha256: verification.packSha256,
      audioSha256: verification.audioSha256,
      lessonSchemaOk: verification.lessonSchemaOk,
      zipEntries: verification.zipEntries,
      nonceBase64url: verification.nonceBase64url,
    },
  };
}

interface VerifyInput {
  packPath: string;
  contentBytes: Buffer;
  audioSha256: string;
  mediaDurationMs: number;
  aesKey: Buffer;
  expectedSha: string;
  profile: ZipProfile;
  /** Song packs: the version code of the file name; `release` in lesson.json must agree. */
  versionCode?: number;
  /** The tier the content JSON must carry (1.0.59); null / omitted = no `access` block. */
  access?: ContentAccessTier | null;
}

function accessOutcome(access: AccessDecision): { tier: ContentAccessTier } {
  return { tier: access.tier };
}

/** The reopened content JSON must carry its tier, and exactly the chosen one when it is known. */
function assertPackAccess(content: unknown, expected: ContentAccessTier | null | undefined, label: string): string {
  const read = readPackAccess(content);
  if ("error" in read) throw new Error(`${label}: ${read.error}`);
  if (read.tier === null) throw new Error(`${label}: ${ACCESS_MISSING}`);
  if (expected === undefined || expected === null) return `access ${read.tier} (not checked)`;
  if (read.tier !== expected) throw new Error(`${label} carries access ${read.tier}, the export chose ${expected}`);
  return `access ${read.tier} ok`;
}

export function verifyArtifacts(input: VerifyInput) {
  const detail: string[] = [];
  const packBytes = fs.readFileSync(input.packPath);
  const packSha = sha256Hex(packBytes);
  if (packSha !== input.expectedSha) throw new Error("written pack hash does not match the recorded hash");
  detail.push(`pack sha256 ok (${packBytes.length} bytes)`);
  const header = parsePackHeader(packBytes);
  detail.push(`header ok, keyId ${header.keyId}, nonce ${header.nonce.toString("base64url")}`);

  const { plaintext } = decryptPack(packBytes, input.aesKey);
  detail.push("AES-256-GCM tag verified");
  const zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, input.profile);
  detail.push(`zip entries: ${zip.entries.map((entry) => `${entry.name} (${entry.size})`).join(", ")}`);

  let contentOk = false;
  let audioSha = "";
  if (input.profile === "reetalk") {
    const dialogueFromPack = zip.files["dialogue.json"];
    if (!dialogueFromPack || !dialogueFromPack.equals(input.contentBytes)) {
      throw new Error("dialogue.json inside the pack differs from the reviewed dialogue");
    }
    const dialogue = JSON.parse(dialogueFromPack.toString("utf8")) as ReetalkDialogue;
    if (input.versionCode !== undefined && dialogue.contentVersionCode !== input.versionCode) {
      throw new Error("contentVersionCode in dialogue.json does not match the pack version");
    }
    const contentIssues = validateReeTalkDialogue(dialogue, input.mediaDurationMs, input.audioSha256);
    detail.push(assertPackAccess(dialogue, input.access, "dialogue.json"));
    if (contentIssues.length) {
      throw new Error(`packed dialogue failed validation: ${contentIssues[0].path} ${contentIssues[0].message}`);
    }
    const audioName = dialogue.media.audio.path;
    const audioBytes = zip.files[audioName];
    if (!audioBytes) throw new Error(`pack is missing ${audioName}`);
    audioSha = sha256Hex(audioBytes);
    if (audioSha !== input.audioSha256 || audioSha !== dialogue.media.audio.sha256) {
      throw new Error("audio hash inside the pack does not match the selected audio");
    }
    detail.push(`audio sha256 ok (${audioSha})`);
    const packedCovers = zip.entries.filter((entry) => entry.name.startsWith("cover."));
    if (dialogue.media.cover) {
      const coverBytes = zip.files[dialogue.media.cover.path];
      if (!coverBytes) throw new Error("pack is missing the cover referenced by dialogue.json");
      if (sha256Hex(coverBytes) !== dialogue.media.cover.sha256) throw new Error("cover hash mismatch inside the pack");
      detail.push("cover sha256 ok");
    } else {
      if (packedCovers.length) throw new Error("pack holds a cover that dialogue.json does not declare");
      detail.push("no cover in the pack (optional)");
    }
    contentOk = true;
  } else {
    const lessonFromPack = zip.files["lesson.json"];
    if (!lessonFromPack || !lessonFromPack.equals(input.contentBytes)) {
      throw new Error("lesson.json inside the pack differs from the reviewed lesson");
    }
    const lesson = JSON.parse(lessonFromPack.toString("utf8")) as Lesson;
    const schemaIssues = validateLessonStructure(lesson);
    if (schemaIssues.length) {
      throw new Error(`packed lesson failed schema validation: ${schemaIssues[0].path} ${schemaIssues[0].message}`);
    }
    detail.push(assertPackAccess(lesson, input.access, "lesson.json"));
    const audioName = lesson.media.audio.path;
    const audioBytes = zip.files[audioName];
    if (!audioBytes) throw new Error(`pack is missing ${audioName}`);
    audioSha = sha256Hex(audioBytes);
    if (audioSha !== input.audioSha256 || audioSha !== lesson.media.audio.sha256) {
      throw new Error("audio hash inside the pack does not match the selected audio");
    }
    detail.push(`audio sha256 ok (${audioSha})`);
    if (lesson.media.cover) {
      const coverBytes = zip.files[lesson.media.cover.path];
      if (!coverBytes) throw new Error("pack is missing the cover referenced by lesson.json");
      if (sha256Hex(coverBytes) !== lesson.media.cover.sha256) throw new Error("cover hash mismatch inside the pack");
      detail.push("cover sha256 ok");
    }
    if (lesson.media.storyAudio) {
      const storyBytes = zip.files[lesson.media.storyAudio.path];
      if (!storyBytes) throw new Error("pack is missing the story audio referenced by lesson.json");
      if (sha256Hex(storyBytes) !== lesson.media.storyAudio.sha256) throw new Error("story audio hash mismatch inside the pack");
      detail.push("story audio sha256 ok");
    }
    const declaredVoices = new Set<string>();
    for (const box of lesson.voices?.boxes ?? []) {
      if (!box.audio) throw new Error(`voice box ${box.id} has no audio in lesson.json`);
      const bytes = zip.files[box.audio.path];
      if (!bytes) throw new Error(`pack is missing ${box.audio.path} referenced by lesson.json`);
      if (sha256Hex(bytes) !== box.audio.sha256) throw new Error(`${box.audio.path} hash mismatch inside the pack`);
      declaredVoices.add(box.audio.path);
      detail.push(`${box.audio.path} sha256 ok`);
    }
    const strayVoice = zip.entries.find((entry) => entry.name.startsWith("voice-") && !declaredVoices.has(entry.name));
    if (strayVoice) throw new Error(`pack holds ${strayVoice.name} that lesson.json does not declare`);
    // Teaching languages (1.0.75): every lang-XX.json must be a lesson of this same song.
    for (const [name, bytes] of Object.entries(zip.files)) {
      if (!LANG_PREFIX.test(name)) continue;
      if (!LANG_ENTRY.test(name)) throw new Error(`pack holds unknown language entry ${name}`);
      const langLesson = JSON.parse(bytes.toString("utf8")) as Lesson;
      const langIssues = validateLessonStructure(langLesson);
      if (langIssues.length) throw new Error(`${name} failed schema validation: ${langIssues[0].path} ${langIssues[0].message}`);
      if (langLesson.songId !== lesson.songId) throw new Error(`${name} is for a different song`);
      detail.push(`${name} ok (${bytes.length} bytes)`);
    }
    // Handoff: a new song pack without its version inside is an error.
    if (!lesson.release) throw new Error("lesson.json has no release block; every new song pack carries its version inside");
    if (input.versionCode !== undefined && lesson.release.contentVersionCode !== input.versionCode) {
      throw new Error("release.contentVersionCode in lesson.json does not match the pack version");
    }
    if (lesson.release) detail.push(`release v${lesson.release.contentVersionCode} (${lesson.release.displayVersion}) inside lesson.json`);
    contentOk = true;
  }

  // The file itself is the release: the version and identity live inside the pack.
  const named = parsePackName(path.basename(input.packPath));
  if (!named) throw new Error("pack file name must be v<code>.rdpack (six to ten digits)");
  if (input.versionCode !== undefined && named.version !== input.versionCode) throw new Error("pack file name carries a different version");
  // Deterministic packs (1.0.72): the nonce is the one derived from the key and the ZIP, never random.
  if (!header.nonce.equals(packNonce(plaintext, header.keyId, input.aesKey))) throw new Error("the pack nonce is not the derived one (not a deterministic Studio pack)");
  detail.push("pack-only release: the version and identity live inside the pack; the file name carries the version only");
  detail.push("deterministic: the same content and version always give these exact bytes");
  return {
    packLength: packBytes.length,
    packSha256: packSha,
    audioSha256: audioSha,
    lessonSchemaOk: contentOk,
    zipEntries: zip.entries.map((entry) => entry.name),
    nonceBase64url: header.nonce.toString("base64url"),
    detail,
  };
}

export function verifyExport(exportId: string): { verified: boolean; detail: string[] } {
  const row = exportRow(exportId);
  if (!row) throw new Error("export not found");
  const detail: string[] = [];
  try {
    const content = readProjectContent(loadProject(row.project_id));
    const reetalk = isReeTalkContent(content);
    const profile: ZipProfile = reetalk ? "reetalk" : "lesson";
    const packBytes = fs.readFileSync(row.pack_path);
    const sha = sha256Hex(packBytes);
    if (sha !== row.pack_sha256) throw new Error("pack hash differs from the recorded hash");
    detail.push(`pack present, sha256 ${sha.slice(0, 16)}…`);
    const header = parsePackHeader(packBytes);
    detail.push(`header keyId ${header.keyId}, nonce ${header.nonce.toString("base64url")}`);
    const { plaintext } = decryptPack(packBytes, getAesKey(row.encryption_key_id));
    detail.push("AES-256-GCM decrypted and authenticated");
    const zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, profile);
    detail.push(`entries: ${zip.entries.map((entry) => entry.name).join(", ")}`);
    let audioPath = "";
    let audioDeclaredSha = "";
    if (reetalk) {
      const dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
      const issues = validateReeTalkDialogue(dialogue, dialogue.media.audio.durationMs, dialogue.media.audio.sha256);
      if (issues.some((issue) => issue.severity === "error")) {
        throw new Error(`packed dialogue failed validation: ${issues[0].path} ${issues[0].message}`);
      }
      detail.push("dialogue.json validates against the ReeTalk contract");
      const packedCovers = zip.entries.filter((entry) => entry.name.startsWith("cover."));
      if (dialogue.media.cover) {
        const coverBytes = zip.files[dialogue.media.cover.path];
        if (!coverBytes || sha256Hex(coverBytes) !== dialogue.media.cover.sha256) throw new Error("cover inside the pack does not match dialogue.json");
        detail.push(`cover bytes match ${dialogue.media.cover.path}`);
      } else {
        if (packedCovers.length) throw new Error("pack holds a cover that dialogue.json does not declare");
        detail.push("no cover in the pack (optional)");
      }
      audioPath = dialogue.media.audio.path;
      audioDeclaredSha = dialogue.media.audio.sha256;
    } else {
      const lesson = JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson;
      const issues = validateLessonStructure(lesson);
      const semantics = validateLessonSemantics(lesson, lesson.media.audio.durationMs, lesson.media.audio.sha256);
      if (issues.length || semantics.some((issue) => issue.severity === "error")) {
        throw new Error("packed lesson failed validation");
      }
      detail.push("lesson.json validates against urn:reedance:lesson:v1");
      audioPath = lesson.media.audio.path;
      audioDeclaredSha = lesson.media.audio.sha256;
    }
    const record = readPayload(exportId) as PackCatalog;
    if (record.package.sha256 !== sha) throw new Error("the recorded catalog record describes other bytes");
    // Pack-only releases: the version inside and the name v000003.rdpack are the release (1.0.72: no hash in the name).
    const named = parsePackName(path.basename(row.pack_path));
    if (!named || named.version !== row.version_code) throw new Error("pack file name does not match its version");
    if (!header.nonce.equals(packNonce(plaintext, header.keyId, getAesKey(row.encryption_key_id)))) {
      throw new Error("the pack nonce is not the derived one (not a deterministic Studio pack)");
    }
    if (reetalk) {
      const dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
      if (dialogue.dialogueId !== row.song_id) throw new Error("dialogueId inside the pack differs from the recorded id");
      if (dialogue.contentVersionCode !== row.version_code) throw new Error("contentVersionCode in dialogue.json does not match the recorded version");
      detail.push(`contentVersionCode v${dialogue.contentVersionCode} inside dialogue.json`);
    } else {
      const lesson = JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson;
      if (lesson.songId !== row.song_id) throw new Error("songId inside the pack differs from the recorded id");
      if (!lesson.release) throw new Error("lesson.json has no release block");
      if (lesson.release.contentVersionCode !== row.version_code) {
        throw new Error("release.contentVersionCode in lesson.json does not match the recorded version");
      }
      detail.push(`release v${lesson.release.contentVersionCode} inside lesson.json`);
    }
    if (sha256Hex(zip.files[audioPath] ?? Buffer.alloc(0)) !== audioDeclaredSha) throw new Error(`audio bytes differ from ${audioPath}`);
    detail.push(`audio bytes match ${audioPath}`);
    detail.push("pack-only release: the version and identity live inside the pack");
    return { verified: true, detail };
  } catch (error) {
    detail.push(error instanceof Error ? error.message : String(error));
    return { verified: false, detail };
  }
}

export function verifyExportReport(exportId: string): PreflightReport & { verified: boolean; detail: string[] } {
  const row = exportRow(exportId);
  if (!row) throw new Error("export not found");
  const report = preflight(row.project_id);
  const verification = verifyExport(exportId);
  return { ...report, verified: verification.verified, detail: verification.detail };
}

export function exportMediaInfo(projectId: string): MediaInfo | null {
  return readMedia(projectId)?.media ?? null;
}
