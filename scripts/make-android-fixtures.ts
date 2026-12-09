/**
 * Real Studio packs for the shared package-version acceptance tests
 * (reedance-site-doc `docs/package-version-handoff.md`).
 *
 *   npm run fixture:android   (= npx tsx scripts/make-android-fixtures.ts)
 *
 * writes `contracts/fixtures/android-packs/`:
 *   song/      quiet-step v1 and v2, exported through the normal studio pipeline
 *   reetalk/   en-t01-s01 v1 (no cover) and v2 (with cover), same pipeline
 *   invalid/   packs that must be refused (built from the v2 packs, re-encrypted
 *              with the same embedded enc-main key, so only the stated defect differs)
 *   index.json every pack (identity, version, sha256, size) and every acceptance
 *              case: catalog record + installed state → expected app behaviour
 *
 * Packs carry a fresh random nonce, so every run produces new bytes; commit the
 * output together with index.json. `tests/android-fixtures.test.ts` re-checks
 * the committed files against index.json with `src/main/packCheck.ts`.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.join(__dirname, "..");
const out = path.join(repo, "contracts", "fixtures", "android-packs");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-android-fixtures-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

async function main(): Promise<void> {
  const { closeDatabase, openDatabase } = await import("../src/main/db");
  const { runQuickExport } = await import("../src/main/exporter");
  const { encodePng } = await import("../src/main/imageCodec");
  const { importDraftFile } = await import("../src/main/import");
  const { getAesKey } = await import("../src/main/keys");
  const { COVER_LIMITS, importAudio, importCover, withMeasuredDuration } = await import("../src/main/media");
  const { distributeMarks, getProjectDetail, saveContent, saveMedia, saveRights } = await import("../src/main/projects");
  const { updateSettings } = await import("../src/main/settings");
  const { decryptPack, encryptPack, packFileName } = await import("../src/main/crypto/pack");
  const { buildZip, readZipStrict, ZIP_MAX_TOTAL } = await import("../src/main/crypto/zip");
  const { inspectPack } = await import("../src/main/packCheck");
  const { sha256Hex } = await import("../src/main/util");
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")) as { version: string };
  type DraftContent = import("../src/shared/types").DraftContent;
  type ReetalkDraft = import("../src/shared/types").ReetalkDraft;
  type MediaInfo = import("../src/shared/types").MediaInfo;

  await openDatabase();
  const archiveRoot = path.join(workspace, "archive");
  updateSettings({ archiveDir: archiveRoot });
  const fixtures = path.join(repo, "contracts", "fixtures");
  const aesKey = getAesKey("enc-main");

  /** A flat two-colour PNG (no gradients), small but a real decodable image. */
  const flatPng = (width: number, height: number): Buffer => {
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4;
        const block = x < width / 2 ? [46, 112, 223] : [242, 184, 75];
        data.set([...block, 255], offset);
      }
    }
    return encodePng({ width, height, data });
  };
  const withAudio = (projectId: string): MediaInfo => {
    const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
    return imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  };

  fs.rmSync(out, { recursive: true, force: true });
  for (const dir of ["song", "reetalk", "invalid"]) fs.mkdirSync(path.join(out, dir), { recursive: true });
  const copyOut = (source: string, dir: string): string => {
    const target = path.join(out, dir, path.basename(source));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    fs.chmodSync(target, 0o644);
    return path.relative(out, target).split(path.sep).join("/");
  };

  /* ---------------- songs: quiet-step v1 → v2 ---------------- */
  const songProject = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  let songMedia = withAudio(songProject);
  const songCover = path.join(workspace, "song-cover.png");
  fs.writeFileSync(songCover, flatPng(320, 192));
  songMedia = importCover(songProject, songCover, songMedia);
  saveMedia(songProject, songMedia, true);
  saveRights(songProject, {
    audioRights: true,
    lyricsRights: true,
    coverRights: true,
    offlineDownloadAllowed: true,
    demoAudioDisclosure: true,
    evidenceRef: "fixture",
    notes: "android fixture",
    audioCredit: "Silent fixture audio",
    coverCredit: "Flat fixture cover",
  });
  distributeMarks(songProject);
  const songV1 = runQuickExport(songProject, { displayVersion: "1.0.0" }, { archiveRoot });
  const songContent = structuredClone(getProjectDetail(songProject).content as DraftContent);
  songContent.lyrics[0].translationFa = `${songContent.lyrics[0].translationFa} (ویرایش ۲)`;
  saveContent(songProject, songContent);
  const songV2 = runQuickExport(songProject, { displayVersion: "1.0.1" }, { archiveRoot });

  /* ---------------- ReeTalk: en-t01-s01 v1 (no cover) → v2 (cover) ---------------- */
  const talkDraft = path.join(workspace, "en-t01-s01.json");
  fs.copyFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), talkDraft);
  const talkProject = importDraftFile(talkDraft).projectId;
  saveMedia(talkProject, withAudio(talkProject), true);
  distributeMarks(talkProject);
  const talkV1 = runQuickExport(talkProject, {}, { archiveRoot });
  const talkCover = path.join(workspace, "talk-cover.png");
  fs.writeFileSync(talkCover, flatPng(500, 300));
  const talkMedia = importCover(talkProject, talkCover, getProjectDetail(talkProject).media!, COVER_LIMITS.reetalk);
  saveMedia(talkProject, talkMedia, false);
  const talkV2 = runQuickExport(talkProject, {}, { archiveRoot });
  const talkContent = getProjectDetail(talkProject).content as ReetalkDraft;

  const files = {
    songV1: copyOut(songV1.packPath, "song"),
    songV2: copyOut(songV2.packPath, "song"),
    talkV1: copyOut(talkV1.packPath, "reetalk"),
    talkV2: copyOut(talkV2.packPath, "reetalk"),
  };

  /* ---------------- invalid packs: one defect each ---------------- */
  const reseal = (
    source: string,
    profile: "lesson" | "reetalk",
    mutate: (files: Record<string, Buffer>) => void,
    name: string,
    nameVersion: number,
  ): string => {
    const zip = readZipStrict(decryptPack(fs.readFileSync(source), aesKey).plaintext, ZIP_MAX_TOTAL, profile);
    const contents: Record<string, Buffer> = {};
    for (const entry of zip.entries) contents[entry.name] = Buffer.from(zip.files[entry.name]);
    mutate(contents);
    const sealed = encryptPack(
      buildZip(
        zip.entries.map((entry) => ({ name: entry.name as never, data: contents[entry.name], compress: true })),
        profile,
      ),
      "enc-main",
      aesKey,
    );
    const target = path.join(out, "invalid", name, packFileName(nameVersion, sha256Hex(sealed)));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, sealed);
    return path.relative(out, target).split(path.sep).join("/");
  };
  const json = (buffer: Buffer): Record<string, unknown> => JSON.parse(buffer.toString("utf8")) as Record<string, unknown>;
  const flipAudio = (contents: Record<string, Buffer>): void => {
    const audio = contents["audio.wav"];
    audio[audio.length - 7] ^= 0x5a; // still a WAV, but not the bytes the content file declares
  };

  const invalid = {
    songNoRelease: reseal(songV2.packPath, "lesson", (c) => {
      const lesson = json(c["lesson.json"]);
      delete lesson.release;
      c["lesson.json"] = Buffer.from(JSON.stringify(lesson, null, 2));
    }, "song-no-release", 3),
    songReleaseMismatch: reseal(songV2.packPath, "lesson", (c) => {
      const lesson = json(c["lesson.json"]) as { release: { contentVersionCode: number } };
      lesson.release.contentVersionCode = 3;
      c["lesson.json"] = Buffer.from(JSON.stringify(lesson, null, 2));
    }, "song-release-3-named-4", 4),
    songBrokenAudio: reseal(songV2.packPath, "lesson", (c) => {
      const lesson = json(c["lesson.json"]) as { release: { contentVersionCode: number } };
      lesson.release.contentVersionCode = 3;
      c["lesson.json"] = Buffer.from(JSON.stringify(lesson, null, 2));
      flipAudio(c);
    }, "song-broken-audio", 3),
    talkVersionMismatch: reseal(talkV2.packPath, "reetalk", (c) => {
      const dialogue = json(c["dialogue.json"]);
      dialogue.contentVersionCode = 3;
      c["dialogue.json"] = Buffer.from(JSON.stringify(dialogue, null, 2));
    }, "reetalk-version-3-named-4", 4),
    talkBrokenAudio: reseal(talkV2.packPath, "reetalk", (c) => {
      const dialogue = json(c["dialogue.json"]);
      dialogue.contentVersionCode = 3;
      c["dialogue.json"] = Buffer.from(JSON.stringify(dialogue, null, 2));
      flipAudio(c);
    }, "reetalk-broken-audio", 3),
  };
  // Tampered ciphertext: one byte flipped after encryption (AES-GCM must fail).
  const tamperedBytes = Buffer.from(fs.readFileSync(songV2.packPath));
  tamperedBytes[tamperedBytes.length - 40] ^= 0x01;
  const tamperedPath = path.join(out, "invalid", "song-tampered", packFileName(2, sha256Hex(tamperedBytes)));
  fs.mkdirSync(path.dirname(tamperedPath), { recursive: true });
  fs.writeFileSync(tamperedPath, tamperedBytes);
  const songTampered = path.relative(out, tamperedPath).split(path.sep).join("/");

  /* ---------------- index.json ---------------- */
  const describe = (file: string, legacyOk = false) => {
    const bytes = fs.readFileSync(path.join(out, file));
    const inspection = inspectPack(bytes, aesKey, { fileName: file, requireRelease: !legacyOk });
    return {
      file,
      kind: inspection.kind,
      contentId: inspection.contentId,
      language: inspection.language,
      ...(inspection.kind === "reetalk" ? { categoryId: inspection.categoryId } : {}),
      version: inspection.version,
      sha256: inspection.sha256,
      sizeBytes: inspection.sizeBytes,
      cover: inspection.hasCover,
      entries: inspection.entries,
      installable: inspection.ok,
      ...(inspection.ok ? {} : { problems: inspection.problems }),
    };
  };
  const packs = [
    ...Object.values(files).map((file) => describe(file)),
    ...Object.values(invalid).map((file) => describe(file)),
    describe(songTampered),
  ];
  const meta = (file: string) => packs.find((pack) => pack.file === file)!;
  const named = (file: string): number => Number(/v0*(\d+)-/.exec(file)![1]);
  const songCatalog = (file: string, overrides: Record<string, unknown> = {}) => ({
    kind: "song",
    songId: "quiet-step",
    language: "en",
    packageVersion: meta(file).version ?? named(file),
    packageSha256: meta(file).sha256,
    packageSizeBytes: meta(file).sizeBytes,
    ...overrides,
  });
  const talkCatalog = (file: string, overrides: Record<string, unknown> = {}) => ({
    kind: "reetalk",
    dialogueId: talkContent.dialogueId,
    categoryId: talkContent.categoryId,
    language: talkContent.targetLanguage,
    packageVersion: meta(file).version ?? named(file),
    packageSha256: meta(file).sha256,
    packageSizeBytes: meta(file).sizeBytes,
    ...overrides,
  });
  const installedOf = (file: string) => ({ file, version: meta(file).version, sha256: meta(file).sha256 });

  const cases = [
    { id: "song-install-v1", installed: null, catalog: songCatalog(files.songV1), file: files.songV1, expect: "install", button: "download" },
    { id: "song-update-v2", installed: installedOf(files.songV1), catalog: songCatalog(files.songV2), file: files.songV2, expect: "install", button: "update" },
    { id: "song-up-to-date", installed: installedOf(files.songV2), catalog: songCatalog(files.songV2), file: null, expect: "no-action", button: "none" },
    { id: "song-rollback-v1-after-v2", installed: installedOf(files.songV2), catalog: songCatalog(files.songV1), file: null, expect: "refuse", button: "none", reason: "older than the installed version" },
    { id: "song-same-version-other-hash", installed: installedOf(files.songV2), catalog: songCatalog(files.songV2, { packageSha256: meta(files.songV1).sha256 }), file: null, expect: "refuse", button: "none", reason: "same version with a different sha256" },
    { id: "song-wrong-song-id", installed: null, catalog: songCatalog(files.songV2, { songId: "another-song" }), file: files.songV2, expect: "reject", button: "download", reason: "identity" },
    { id: "song-wrong-language", installed: null, catalog: songCatalog(files.songV2, { language: "es" }), file: files.songV2, expect: "reject", button: "download", reason: "language" },
    { id: "song-catalog-version-differs", installed: installedOf(files.songV1), catalog: songCatalog(files.songV2, { packageVersion: 3 }), file: files.songV2, expect: "reject", button: "update", reason: "pack version 2 ≠ catalog packageVersion 3" },
    { id: "song-no-release", installed: installedOf(files.songV2), catalog: songCatalog(invalid.songNoRelease, { packageVersion: 3 }), file: invalid.songNoRelease, expect: "reject", button: "update", reason: "no release block" },
    { id: "song-release-differs-from-name", installed: installedOf(files.songV2), catalog: songCatalog(invalid.songReleaseMismatch, { packageVersion: named(invalid.songReleaseMismatch) }), file: invalid.songReleaseMismatch, expect: "reject", button: "update", reason: "file name says v4 but the pack says v3" },
    { id: "song-broken-audio", installed: installedOf(files.songV2), catalog: songCatalog(invalid.songBrokenAudio), file: invalid.songBrokenAudio, expect: "reject", button: "update", reason: "audio bytes do not match" },
    { id: "song-tampered-ciphertext", installed: installedOf(files.songV1), catalog: songCatalog(songTampered, { packageVersion: 2 }), file: songTampered, expect: "reject", button: "update", reason: "AES-GCM" },
    { id: "song-download-wrong-bytes", installed: installedOf(files.songV1), catalog: songCatalog(files.songV2, { packageSha256: meta(files.talkV2).sha256 }), file: files.songV2, expect: "reject", button: "update", reason: "sha256 differs from catalog" },
    { id: "song-catalog-without-version", installed: installedOf(files.songV1), catalog: songCatalog(files.songV2, { packageVersion: null }), file: null, expect: "refuse", button: "none", reason: "no verified packageVersion" },
    { id: "reetalk-install-v1-without-cover", installed: null, catalog: talkCatalog(files.talkV1), file: files.talkV1, expect: "install", button: "download" },
    { id: "reetalk-update-v2-with-cover", installed: installedOf(files.talkV1), catalog: talkCatalog(files.talkV2), file: files.talkV2, expect: "install", button: "update" },
    { id: "reetalk-rollback-v1-after-v2", installed: installedOf(files.talkV2), catalog: talkCatalog(files.talkV1), file: null, expect: "refuse", button: "none", reason: "older than the installed version" },
    { id: "reetalk-same-version-other-hash", installed: installedOf(files.talkV2), catalog: talkCatalog(files.talkV2, { packageSha256: meta(files.talkV1).sha256 }), file: null, expect: "refuse", button: "none", reason: "same version with a different sha256" },
    { id: "reetalk-wrong-dialogue-id", installed: null, catalog: talkCatalog(files.talkV2, { dialogueId: "en-t01-s02" }), file: files.talkV2, expect: "reject", button: "download", reason: "identity" },
    { id: "reetalk-wrong-category", installed: null, catalog: talkCatalog(files.talkV2, { categoryId: "food-and-restaurants" }), file: files.talkV2, expect: "reject", button: "download", reason: "categoryId" },
    { id: "reetalk-wrong-language", installed: null, catalog: talkCatalog(files.talkV2, { language: "tr" }), file: files.talkV2, expect: "reject", button: "download", reason: "language" },
    { id: "reetalk-version-differs-from-name", installed: installedOf(files.talkV2), catalog: talkCatalog(invalid.talkVersionMismatch, { packageVersion: named(invalid.talkVersionMismatch) }), file: invalid.talkVersionMismatch, expect: "reject", button: "update", reason: "file name says v4 but the pack says v3" },
    { id: "reetalk-broken-audio", installed: installedOf(files.talkV2), catalog: talkCatalog(invalid.talkBrokenAudio), file: invalid.talkBrokenAudio, expect: "reject", button: "update", reason: "audio bytes do not match" },
  ];

  const index = {
    description:
      "Real Reedance Studio packs for the shared package-version tests (reedance-site-doc docs/package-version-handoff.md). " +
      "Every pack is encrypted with the embedded enc-main key. `cases`: given the installed state and the catalog record, " +
      "`button` is what the app shows before downloading and `expect` is the outcome after downloading `file` " +
      "(install = activate; reject = keep the previous install untouched; refuse = never download; no-action = up to date).",
    generatedBy: `Reedance Studio ${pkg.version}`,
    generatedAt: new Date().toISOString(),
    encryptionKeyId: "enc-main",
    versionRule:
      "song: lesson.json release.contentVersionCode; ReeTalk: dialogue.json contentVersionCode. Integer 1…2147483647, identity and language fixed across versions.",
    packs,
    cases,
  };
  fs.writeFileSync(path.join(out, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
  console.log(`wrote ${packs.length} packs and ${cases.length} cases to ${path.relative(repo, out)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
