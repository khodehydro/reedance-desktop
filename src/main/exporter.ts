import fs from "node:fs";
import path from "node:path";
import {
  isReeTalkContent,
  type ExportOutcome,
  type HostCopyInfo,
  type Lesson,
  type ManifestEnvelope,
  type ManifestPayload,
  type MediaInfo,
  type PreflightReport,
  type ReetalkDialogue,
  type ReetalkManifestPayload,
} from "../shared/types";
import { all, audit, flushNow, get, run, scalar, transaction } from "./db";
import { ensureStudioKeys, getAesKey, getSigningPrivateKey, getSigningPublicKey, PACK_KEY_ID, SIGNING_KEY_ID } from "./keys";
import { assertInside, packageDirFor, writeFileAtomic } from "./paths";
import {
  buildLessonForExport,
  classForExport,
  buildReeTalkForExport,
  exportGatesFor,
  exportRow,
  loadProject,
  preflight,
  readMedia,
  readPayload,
  readProjectContent,
} from "./projects";
import { writePackageCover } from "./media";
import { purgePackManifests } from "./songPacks";
import { validateReeTalkDialogue } from "./reetalk";
import { nowIso, sha256Hex } from "./util";
import { decryptPack, encryptPack, packFileName, parsePackHeader } from "./crypto/pack";
import { buildZip, readZipStrict, ZIP_MAX_TOTAL, type ZipEntryInput, type ZipProfile } from "./crypto/zip";
import { normalizeKey, validatePublishedClass, validatePublishedVoices, validateLessonSemantics, validateLessonStructure } from "./validation";
import { voicesForExport } from "./voices";
import { refreshHostCopy } from "./hostCopy";
import { resolveExportAccess, type AccessDecision } from "./contentAccess";
import { readPackAccess, type ContentAccessTier } from "../shared/access";
import { packStorage } from "../shared/packMedia";
import { hasPracticeV2, withoutPracticeV2 } from "../shared/practice";
import { getSettings } from "./settings";

const LESSON_MAX_BYTES = 4 * 1024 * 1024;
const PACK_MAX_BYTES = 256 * 1024 * 1024;

export interface ExportOptions {
  encryptionKeyId: string;
  signatureKeyId: string;
  displayVersion: string;
  manifestBaseUrl: string;
  /**
   * Free / premium for this export (1.0.59). Omitted = the tier stored for the
   * content id. Written into the pack only with Settings → publishAccess on,
   * and then a tier is required.
   */
  access?: ContentAccessTier;
}

export interface ExportContext {
  archiveRoot: string;
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function nextFreeVersion(songId: string, songDir: string): number {
  const fromDb = Number(scalar<number>("SELECT COALESCE(MAX(version_code), 0) FROM exports WHERE song_id = ?", [songId]) ?? 0);
  let fromFiles = 0;
  try {
    for (const file of fs.readdirSync(songDir)) {
      const match = /^v(\d{6,10})-[a-f0-9]{64}\.rdpack$/.exec(file);
      if (match) fromFiles = Math.max(fromFiles, Number(match[1]));
    }
  } catch {
    fromFiles = 0;
  }
  const next = Math.max(fromDb, fromFiles) + 1;
  if (next > 2147483647) throw new Error("contentVersionCode limit reached for this song");
  return next;
}

/**
 * Identity is fixed across versions (package-version handoff): every earlier
 * export of this id must carry the same language (and, for ReeTalk, the same
 * category). The panel and Android compare the new pack with the installed one
 * and refuse a change, so the studio refuses it before writing a file.
 */
function assertStableIdentity(contentId: string, language: string, categoryId?: string): void {
  const rows = all<{ payload_json: string; version_code: number }>("SELECT payload_json, version_code FROM exports WHERE song_id = ?", [contentId]);
  for (const row of rows) {
    let payload: { targetLanguage?: unknown; categoryId?: unknown };
    try {
      payload = JSON.parse(row.payload_json) as typeof payload;
    } catch {
      continue;
    }
    if (typeof payload.targetLanguage === "string" && payload.targetLanguage !== language) {
      throw new Error(`"${contentId}" was exported as ${payload.targetLanguage} (v${row.version_code}); the language of a package can never change`);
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
  manifestBaseUrl?: string;
  access?: ContentAccessTier;
}

/**
 * The single button the operator uses.
 *
 * Everything the contract needs is resolved here: the studio keys (created on
 * first use), a version string and an optional manifest base URL. No key picker,
 * no confirmation dialogs.
 */
export function runQuickExport(projectId: string, input: QuickExportInput, context: ExportContext): ExportOutcome {
  const { encryptionKeyId, signatureKeyId } = ensureStudioKeys();
  const requested = (input.displayVersion ?? "").trim();
  return runExport(
    projectId,
    {
      encryptionKeyId,
      signatureKeyId,
      displayVersion: /^\d+\.\d+\.\d+$/.test(requested) ? requested : "1.0.0",
      manifestBaseUrl: (input.manifestBaseUrl ?? "").trim(),
      ...(input.access !== undefined ? { access: input.access } : {}),
    },
    context,
  );
}

/** Package folder `<archive>/<lang>/<id>/`; ReeTalk also keeps its `manifests/` copies there. */
export function songArchiveDir(context: ExportContext, targetLanguage: string, songId: string, withManifests = true): string {
  const dir = packageDirFor(context.archiveRoot, targetLanguage, songId);
  ensureDir(dir);
  if (withManifests) ensureDir(path.join(dir, "manifests"));
  return dir;
}

/**
 * Build `lesson.json`, wrap it into a ZIP with the locally selected audio (and
 * optional cover), encrypt it as `.rdpack`, sign the manifest and record the
 * immutable version. Everything is re-opened and verified before the operator
 * sees a success message.
 */
/**
 * Export dispatch: the profile of the stored project decides whether a song
 * `lesson.json` pack or a ReeTalk `dialogue.json` pack is produced. Both use
 * the same container, keys, signing domain and versioning rules.
 */
export function runExport(projectId: string, options: ExportOptions, context: ExportContext): ExportOutcome {
  const content = readProjectContent(loadProject(projectId));
  return isReeTalkContent(content) ? runReeTalkExport(projectId, options, context) : runSongExport(projectId, options, context);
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
  if (options.manifestBaseUrl && !options.manifestBaseUrl.startsWith("https://")) {
    throw new Error("manifest base URL must be https, or empty when nothing is hosted yet");
  }
  // The pack key is embedded in the binary; a released pack must carry the
  // embedded key id. Any other id can never be opened by the Android app.
  if (options.encryptionKeyId !== PACK_KEY_ID) {
    throw new Error(`packs must use the embedded pack key ${PACK_KEY_ID}`);
  }
  if (options.signatureKeyId !== SIGNING_KEY_ID) {
    throw new Error(`packs must use the embedded signing key ${SIGNING_KEY_ID}`);
  }
}

/**
 * Song export (1.0.28): the `.rdpack` is the whole release. No latest.json and
 * no manifests/ copy are written; the version can travel inside lesson.json
 * (`release`, Settings) and always in the file name `v<code>-<sha256>.rdpack`.
 * A readable cover is written next to the pack for the panel's image link.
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
  const songDir = songArchiveDir(context, stored.targetLanguage, stored.songId, false);
  const versionCode = nextFreeVersion(stored.songId, songDir);
  const releasedAt = nowIso();
  // 1.0.31: the version always travels inside lesson.json (no setting any more).
  const embedRelease = true;
  const built = buildLessonForExport(projectId, {
    contentVersionCode: versionCode,
    displayVersion: options.displayVersion,
    releasedAt,
  });
  const media = built.media;
  let lesson = built.lesson;
  // Practice v2 (1.0.61): listening / speaking questions, gapFill and echo only with Settings → publishPractice.
  const authored = lesson;
  const practicePublished = getSettings().publishPractice === true;
  if (!practicePublished && hasPracticeV2(lesson)) lesson = withoutPracticeV2(lesson);
  const practice = {
    published: practicePublished,
    listening: authored.questions.filter((question) => !!question.listen).length,
    speaking: authored.questions.filter((question) => question.type === "speak").length,
    gapFill: !!authored.gapFill,
    echo: !!authored.echo,
  };
  // Song class (1.0.46): only with the publish switch on and a complete class; never blocks the song.
  const classPart = classForExport(projectId, stored);
  let classSkipped = classPart.skippedReason;
  let classSkippedFa = classPart.skippedReasonFa;
  if (classPart.published) {
    const { cls, teacher, model } = classPart.published;
    const candidate: Lesson = {
      ...lesson,
      media: {
        ...lesson.media,
        classTeacher: {
          path: `class-teacher.${teacher.audio.extension}` as NonNullable<Lesson["media"]["classTeacher"]>["path"],
          mimeType: teacher.audio.mimeType,
          durationMs: teacher.audio.durationMs,
          sha256: teacher.audio.sha256,
        },
        classModel: {
          path: `class-model.${model.audio.extension}` as NonNullable<Lesson["media"]["classModel"]>["path"],
          mimeType: model.audio.mimeType,
          durationMs: model.audio.durationMs,
          sha256: model.audio.sha256,
        },
      },
      class: cls,
    };
    const classProblems = [...validateLessonStructure(candidate), ...validatePublishedClass(candidate).filter((issue) => issue.severity === "error")];
    if (classProblems.length) {
      classSkipped = `class: ${classProblems[0].path} ${classProblems[0].message}`;
      classSkippedFa = `کلاس با قرارداد lesson.json نمی‌خواند: ${classProblems[0].path} ${classProblems[0].message}`;
    } else lesson = candidate;
  }
  if (classSkipped) audit(projectId, "class-not-published", "system", { reason: classSkipped });
  // Teacher voices (1.0.48): the same rule — only with the switch on and complete voices; never blocks the song.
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
  // Access tier (1.0.59): last root field, authenticated with the rest of lesson.json by the pack's AES-GCM tag.
  if (access.embed && access.tier) {
    lesson = { ...lesson, access: { tier: access.tier } };
    const problems = validateLessonStructure(lesson);
    if (problems.length) throw new Error(`access: ${problems[0].path} ${problems[0].message}`);
  }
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
  if (lesson.class && classPart.published) {
    entries.push(
      { name: lesson.media.classTeacher!.path, data: classPart.published.teacher.bytes, compress: true },
      { name: lesson.media.classModel!.path, data: classPart.published.model.bytes, compress: true },
    );
  }
  if (lesson.voices && voicesPart.published) {
    for (const file of voicesPart.published.files) entries.push({ name: file.name as ZipEntryInput["name"], data: file.bytes, compress: true });
  }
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

  const fileName = packFileName(versionCode, packSha);
  const packPath = path.join(songDir, fileName);
  if (fs.existsSync(packPath)) {
    const existing = fs.readFileSync(packPath);
    if (sha256Hex(existing) !== packSha) throw new Error("an unrelated pack already occupies this version path");
  } else {
    writeFileAtomic(packPath, pack, 0o444);
  }
  // Readable cover next to the pack (best effort: the pack is the contract).
  let coverPath: string | undefined;
  if (coverBytes && media.coverExtension) {
    try {
      coverPath = writePackageCover(songDir, coverBytes, media.coverExtension);
    } catch (error) {
      audit(projectId, "package-cover-failed", "system", { message: (error as Error).message });
    }
  }
  // Leftovers of the manifest era are removed with every song export.
  purgePackManifests(context.archiveRoot);

  // Unsigned record of this release, kept in the database only (never written as a file).
  const payload: ManifestPayload = {
    manifestVersion: 1,
    songId: lesson.songId,
    targetLanguage: lesson.targetLanguage,
    contentVersionCode: versionCode,
    displayVersion: options.displayVersion,
    containerVersion: 1,
    lessonSchemaVersion: 1,
    releasedAt,
    package: {
      fileName,
      sizeBytes: pack.length,
      sha256: packSha,
      encryptionKeyId: options.encryptionKeyId,
    },
  };
  const payloadBytes = Buffer.from(JSON.stringify(payload), "utf8");

  // Re-open everything we just produced before recording the version.
  const verification = verifyArtifacts({
    packPath,
    manifestPath: "",
    contentBytes: lessonBytes,
    audioSha256: media.audioSha256,
    mediaDurationMs: media.durationMs,
    publicKey: null,
    aesKey,
    expectedSha: packSha,
    profile: "lesson",
    versionCode,
    access: access.embed ? access.tier : null,
  });

  const exportId = `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const revision = get<{ revision_id: string }>("SELECT revision_id FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1", [projectId]);
  transaction(() => {
    run(
      `INSERT INTO exports(export_id, project_id, revision_id, song_id, version_code, display_version, pack_path, pack_sha256, pack_size,
        manifest_path, manifest_sha256, payload_json, encryption_key_id, signature_key_id, used_test_keys, exported_at, file_state,
        access_tier, access_embedded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, 'present', ?, ?)`,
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
        options.signatureKeyId,
        0,
        releasedAt,
        access.tier,
        access.embed ? 1 : 0,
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
      `INSERT INTO export_counts(export_id, sentence_count, grammar_count, lyric_line_count, idiom_count, question_count, vocab_table_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        exportId,
        lesson.sentences.length,
        lesson.grammar.length,
        lesson.lyrics.length,
        lesson.idioms.length,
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
      usedTestKeys: false,
      classPublished: !!lesson.class,
      voicesPublished: !!lesson.voices,
      accessTier: access.tier,
      accessEmbedded: access.embed,
    });
  });
  flushNow();
  const host = writeHostCopy(stored.songId);

  return {
    exportId,
    versionCode,
    displayVersion: options.displayVersion,
    packPath,
    packSha256: packSha,
    packSize: pack.length,
    manifestPath: "",
    manifestSha256: "",
    manifestUrlHint: "",
    ...(coverPath ? { coverPath } : {}),
    ...host,
    releaseEmbedded: embedRelease,
    ...(stored.class
      ? {
          classPublished: !!lesson.class,
          ...(classSkipped ? { classSkippedReason: classSkipped, classSkippedReasonFa: classSkippedFa ?? classSkipped } : {}),
        }
      : {}),
    ...(stored.voices
      ? {
          voicesPublished: !!lesson.voices,
          ...(voicesSkipped ? { voicesSkippedReason: voicesSkipped, voicesSkippedReasonFa: voicesSkippedFa ?? voicesSkipped } : {}),
        }
      : {}),
    access: accessOutcome(access),
    storage,
    practice,
    usedTestKeys: false,
    verification: {
      packLength: verification.packLength,
      packSha256: verification.packSha256,
      audioSha256: verification.audioSha256,
      lessonSchemaOk: verification.lessonSchemaOk,
      signatureVerified: false,
      zipEntries: verification.zipEntries,
      nonceBase64url: verification.nonceBase64url,
    },
  };
}

/**
 * ReeTalk export: `dialogue.json + audio` (+ the optional cover) sealed under the
 * same container/keys as a song pack, with a manifestVersion 2 payload. The
 * version code is reserved first because it is embedded in dialogue.json, and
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
  const songDir = songArchiveDir(context, stored.targetLanguage, stored.dialogueId, false);
  const versionCode = nextFreeVersion(stored.dialogueId, songDir);
  const built = buildReeTalkForExport(projectId, versionCode);
  const media = built.media;
  // Access tier (1.0.59): the same block as lesson.json, the last root field.
  const dialogue: ReetalkDialogue = access.embed && access.tier ? { ...built.dialogue, access: { tier: access.tier } } : built.dialogue;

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

  const fileName = packFileName(versionCode, packSha);
  const packPath = path.join(songDir, fileName);
  if (fs.existsSync(packPath)) {
    const existing = fs.readFileSync(packPath);
    if (sha256Hex(existing) !== packSha) throw new Error("an unrelated pack already occupies this version path");
  } else {
    writeFileAtomic(packPath, pack, 0o444);
  }

  // 1.0.34 (package-version handoff): the .rdpack is the whole ReeTalk release
  // too — dialogue.json carries the version and identity. No latest.json or
  // manifests/ are written; this record stays in the database only.
  const payload: ReetalkManifestPayload & { categoryId: string } = {
    manifestVersion: 2,
    contentType: "reetalk",
    dialogueId: dialogue.dialogueId,
    targetLanguage: dialogue.targetLanguage,
    categoryId: dialogue.categoryId,
    dialogueSchemaVersion: 1,
    contentVersionCode: versionCode,
    package: {
      fileName,
      sizeBytes: pack.length,
      sha256: packSha,
      encryptionKeyId: options.encryptionKeyId,
    },
  };
  const payloadBytes = Buffer.from(JSON.stringify(payload), "utf8");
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
  // Leftovers of the manifest era (songs and dialogues) are removed with every export.
  purgePackManifests(context.archiveRoot);

  const verification = verifyArtifacts({
    packPath,
    manifestPath: "",
    contentBytes: dialogueBytes,
    audioSha256: media.audioSha256,
    mediaDurationMs: media.durationMs,
    publicKey: null,
    aesKey,
    expectedSha: packSha,
    profile: "reetalk",
    versionCode,
    access: access.embed ? access.tier : null,
  });

  const exportId = `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const revision = get<{ revision_id: string }>("SELECT revision_id FROM revisions WHERE project_id = ? ORDER BY imported_at DESC LIMIT 1", [projectId]);
  transaction(() => {
    run(
      `INSERT INTO exports(export_id, project_id, revision_id, song_id, version_code, display_version, pack_path, pack_sha256, pack_size,
        manifest_path, manifest_sha256, payload_json, encryption_key_id, signature_key_id, used_test_keys, exported_at, file_state,
        access_tier, access_embedded)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'present', ?, ?)`,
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
        "",
        "",
        payloadBytes.toString("utf8"),
        options.encryptionKeyId,
        options.signatureKeyId,
        0,
        nowIso(),
        access.tier,
        access.embed ? 1 : 0,
      ],
    );
    const grammarTables = dialogue.learning.grammar.reduce((total, card) => total + card.tables.length, 0);
    run(
      `INSERT INTO export_counts(export_id, sentence_count, grammar_count, lyric_line_count, idiom_count, question_count, vocab_table_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        exportId,
        dialogue.learning.phrases.length,
        dialogue.learning.grammar.length,
        dialogue.turns.length,
        0,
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
      usedTestKeys: false,
      accessTier: access.tier,
      accessEmbedded: access.embed,
    });
  });
  flushNow();
  const host = writeHostCopy(stored.dialogueId);

  return {
    exportId,
    versionCode,
    displayVersion: options.displayVersion,
    packPath,
    packSha256: packSha,
    packSize: pack.length,
    manifestPath: "",
    manifestSha256: "",
    manifestUrlHint: "",
    ...(coverPath ? { coverPath } : {}),
    ...host,
    access: accessOutcome(access),
    storage,
    usedTestKeys: false,
    verification: {
      packLength: verification.packLength,
      packSha256: verification.packSha256,
      audioSha256: verification.audioSha256,
      lessonSchemaOk: verification.lessonSchemaOk,
      signatureVerified: verification.signatureVerified,
      zipEntries: verification.zipEntries,
      nonceBase64url: verification.nonceBase64url,
    },
  };
}

interface VerifyInput {
  packPath: string;
  manifestPath: string;
  contentBytes: Buffer;
  audioSha256: string;
  mediaDurationMs: number;
  publicKey: Buffer | null;
  aesKey: Buffer;
  expectedSha: string;
  profile: ZipProfile;
  /** Song packs: the version code of the file name; `release` in lesson.json must agree. */
  versionCode?: number;
  /** The tier the content JSON must carry (1.0.59); null / omitted = no `access` block. */
  access?: ContentAccessTier | null;
}

function accessOutcome(access: AccessDecision): { tier: ContentAccessTier | null; embedded: boolean } {
  return { tier: access.tier, embedded: access.embed };
}

/** The reopened content JSON must carry exactly the tier that was chosen (or none). */
function assertPackAccess(content: unknown, expected: ContentAccessTier | null | undefined, label: string): string {
  const read = readPackAccess(content);
  if ("error" in read) throw new Error(`${label}: ${read.error}`);
  if (expected === undefined) return read.declared ? `access ${read.tier} (not checked)` : "no access block";
  const want = expected;
  const got = read.declared ? read.tier : null;
  if (got !== want) throw new Error(`${label} carries access ${got ?? "none"}, the export chose ${want ?? "none"}`);
  return got ? `access ${got} ok` : "no access block (free unless the catalog says paid)";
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
    for (const classAudio of [lesson.media.classTeacher, lesson.media.classModel]) {
      if (!classAudio) continue;
      const bytes = zip.files[classAudio.path];
      if (!bytes) throw new Error(`pack is missing ${classAudio.path} referenced by lesson.json`);
      if (sha256Hex(bytes) !== classAudio.sha256) throw new Error(`${classAudio.path} hash mismatch inside the pack`);
      detail.push(`${classAudio.path} sha256 ok`);
    }
    if (!!lesson.class !== !!(lesson.media.classTeacher && lesson.media.classModel)) throw new Error("class and its two recordings must ship together");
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
    // Handoff: a new song pack without its version inside is an error.
    if (!lesson.release) throw new Error("lesson.json has no release block; every new song pack carries its version inside");
    if (input.versionCode !== undefined && lesson.release.contentVersionCode !== input.versionCode) {
      throw new Error("release.contentVersionCode in lesson.json does not match the pack version");
    }
    if (lesson.release) detail.push(`release v${lesson.release.contentVersionCode} (${lesson.release.displayVersion}) inside lesson.json`);
    contentOk = true;
  }

  // Songs (1.0.28) and ReeTalk (1.0.34) carry no manifest: the file itself is the release.
  const named = /^v(\d{6,10})-([a-f0-9]{64})\.rdpack$/.exec(path.basename(input.packPath));
  if (!named || named[2] !== packSha) throw new Error("pack file name must be v<code>-<sha256 of the file>.rdpack");
  if (input.versionCode !== undefined && Number(named[1]) !== input.versionCode) throw new Error("pack file name carries a different version");
  detail.push("pack-only release: the version and identity live inside the pack; the file name carries version and sha256");
  return {
    packLength: packBytes.length,
    packSha256: packSha,
    audioSha256: audioSha,
    lessonSchemaOk: contentOk,
    signatureVerified: false,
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
    const payload = readPayload(exportId) as ManifestPayload;
    if (payload.package.sha256 !== sha) throw new Error("recorded payload hash mismatch");
    // Pack-only releases (songs 1.0.28, ReeTalk 1.0.34): name, hash and the version inside are the release.
    const named = /^v(\d{6,10})-([a-f0-9]{64})\.rdpack$/.exec(path.basename(row.pack_path));
    if (!named || named[2] !== sha || Number(named[1]) !== row.version_code) throw new Error("pack file name does not match its version and hash");
    if (reetalk) {
      const dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
      if (dialogue.dialogueId !== row.song_id) throw new Error("dialogueId inside the pack differs from the recorded id");
      if (dialogue.contentVersionCode !== row.version_code) throw new Error("contentVersionCode in dialogue.json does not match the recorded version");
      detail.push(`contentVersionCode v${dialogue.contentVersionCode} inside dialogue.json`);
    } else {
      const lesson = JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson;
      if (lesson.songId !== row.song_id) throw new Error("songId inside the pack differs from the recorded id");
      if (lesson.release && lesson.release.contentVersionCode !== row.version_code) {
        throw new Error("release.contentVersionCode in lesson.json does not match the recorded version");
      }
      detail.push(
        lesson.release
          ? `release v${lesson.release.contentVersionCode} inside lesson.json`
          : "legacy pack (before 1.0.31): version only in the file name, no release block",
      );
    }
    if (sha256Hex(zip.files[audioPath] ?? Buffer.alloc(0)) !== audioDeclaredSha) throw new Error(`audio bytes differ from ${audioPath}`);
    detail.push(`audio bytes match ${audioPath}`);
    detail.push("pack-only release (no latest.json or manifest needed)");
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
