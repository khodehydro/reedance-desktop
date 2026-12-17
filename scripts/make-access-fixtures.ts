/**
 * Real Studio packs that carry the access tier (1.0.59), for the Android
 * tests of docs/interop/PREMIUM_ACCESS_ANDROID_FA.md.
 *
 *   npm run fixture:access
 *
 * writes `contracts/fixtures/access-packs/`:
 *   song/      quiet-step v1 (premium) and v2 (free), the normal export pipeline
 *   reetalk/   en-t01-s01 v1 (premium)
 *   invalid/   packs that must be refused: no access block, an unknown tier,
 *              an extra key (re-encrypted with the embedded enc-main key, one
 *              defect each). Since 1.0.62 every pack carries access; nothing
 *              was released before, so there is no older pack to accept.
 *   index.json every pack with its expected access, and catalog cases
 *              (catalog access + pack → expected verdict and enforced tier)
 *
 * Packs are deterministic (1.0.72: the nonce is derived from the key and the
 * ZIP), so running this again on unchanged sources writes the same bytes;
 * commit the
 * output together with index.json. tests/access-fixtures.test.ts re-checks the
 * committed files against index.json with src/main/packCheck.ts.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.join(__dirname, "..");
const out = path.join(repo, "contracts", "fixtures", "access-packs");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-access-fixtures-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

async function main(): Promise<void> {
  const { closeDatabase, openDatabase } = await import("../src/main/db");
  const { runQuickExport } = await import("../src/main/exporter");
  const { importDraftFile } = await import("../src/main/import");
  const { getAesKey } = await import("../src/main/keys");
  const { importAudio, withMeasuredDuration } = await import("../src/main/media");
  const { distributeMarks, saveMedia, saveRights } = await import("../src/main/projects");
  const { updateSettings } = await import("../src/main/settings");
  const { decryptPack, encryptPack, packFileName } = await import("../src/main/crypto/pack");
  const { buildZip, readZipStrict, ZIP_MAX_TOTAL } = await import("../src/main/crypto/zip");
  const { inspectPack } = await import("../src/main/packCheck");
  const { sha256Hex } = await import("../src/main/util");
  const pkg = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")) as { version: string };

  await openDatabase();
  const archiveRoot = path.join(workspace, "archive");
  updateSettings({ archiveDir: archiveRoot });
  const fixtures = path.join(repo, "contracts", "fixtures");
  const aesKey = getAesKey("enc-main");
  const withAudio = (projectId: string) => {
    const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
    return imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  };

  fs.rmSync(out, { recursive: true, force: true });
  const copyOut = (source: string, dir: string): string => {
    const target = path.join(out, dir, path.basename(source));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    fs.chmodSync(target, 0o644);
    return path.relative(out, target).split(path.sep).join("/");
  };

  const songProject = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  saveMedia(songProject, withAudio(songProject), true);
  saveRights(songProject, {
    audioRights: true,
    lyricsRights: true,
    coverRights: true,
    offlineDownloadAllowed: true,
    demoAudioDisclosure: true,
    evidenceRef: "fixture",
    notes: "access fixture",
    audioCredit: "Silent fixture audio",
    coverCredit: "",
  });
  distributeMarks(songProject);
  const songPremium = runQuickExport(songProject, { displayVersion: "1.0.0", access: "premium" }, { archiveRoot });
  const songFree = runQuickExport(songProject, { displayVersion: "1.0.1", access: "free", versionCode: 2 }, { archiveRoot });

  const talkDraft = path.join(workspace, "en-t01-s01.json");
  fs.copyFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), talkDraft);
  const talkProject = importDraftFile(talkDraft).projectId;
  saveMedia(talkProject, withAudio(talkProject), true);
  distributeMarks(talkProject);
  const talkPremium = runQuickExport(talkProject, { access: "premium" }, { archiveRoot });

  const files = {
    songPremium: copyOut(songPremium.packPath, "song"),
    songFree: copyOut(songFree.packPath, "song"),
    talkPremium: copyOut(talkPremium.packPath, "reetalk"),
  };

  const reseal = (source: string, mutate: (lesson: Record<string, unknown>) => void, name: string, version: number): string => {
    const zip = readZipStrict(decryptPack(fs.readFileSync(source), aesKey).plaintext, ZIP_MAX_TOTAL, "lesson");
    const contents: Record<string, Buffer> = {};
    for (const entry of zip.entries) contents[entry.name] = Buffer.from(zip.files[entry.name]);
    const lesson = JSON.parse(contents["lesson.json"].toString("utf8")) as Record<string, unknown>;
    mutate(lesson);
    contents["lesson.json"] = Buffer.from(JSON.stringify(lesson, null, 2));
    const sealed = encryptPack(buildZip(zip.entries.map((entry) => ({ name: entry.name as never, data: contents[entry.name], compress: true }))), "enc-main", aesKey);
    const target = path.join(out, "invalid", name, packFileName(version));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, sealed);
    return path.relative(out, target).split(path.sep).join("/");
  };
  const invalid = {
    missing: reseal(songFree.packPath, (lesson) => delete lesson.access, "song-access-missing", 2),
    unknownTier: reseal(songPremium.packPath, (lesson) => (lesson.access = { tier: "gold" }), "song-access-gold", 1),
    extraKey: reseal(songPremium.packPath, (lesson) => (lesson.access = { tier: "premium", expiresAt: "2030-01-01" }), "song-access-extra-key", 1),
  };

  const describe = (relative: string) => {
    const bytes = fs.readFileSync(path.join(out, relative));
    const inspection = inspectPack(bytes, aesKey, { fileName: path.basename(relative) });
    return {
      path: relative,
      kind: inspection.kind,
      contentId: inspection.contentId,
      version: inspection.version,
      sha256: inspection.sha256,
      sizeBytes: inspection.sizeBytes,
      ok: inspection.ok,
      access: inspection.access,
      problems: inspection.problems,
    };
  };
  const packs = Object.fromEntries(Object.entries({ ...files, ...invalid }).map(([key, relative]) => [key, describe(relative)]));
  for (const key of Object.keys(files)) if (!packs[key].ok) throw new Error(`${key} should be valid: ${packs[key].problems.join("; ")}`);
  for (const key of Object.keys(invalid)) if (packs[key].ok) throw new Error(`${key} should be refused`);

  // The panel takes the catalog value from the pack; the app refuses any disagreement and any pack without access.
  const cases = [
    { name: "premium-pack-paid-catalog", pack: "songPremium", catalogAccess: "paid", expect: "install", enforcedTier: "premium" },
    { name: "premium-pack-free-catalog", pack: "songPremium", catalogAccess: "free", expect: "refuse", enforcedTier: null },
    { name: "premium-pack-no-catalog-access", pack: "songPremium", catalogAccess: null, expect: "refuse", enforcedTier: null },
    { name: "premium-pack-unknown-catalog-value", pack: "songPremium", catalogAccess: "vip", expect: "refuse", enforcedTier: null },
    { name: "free-pack-free-catalog", pack: "songFree", catalogAccess: "free", expect: "install", enforcedTier: "free" },
    { name: "free-pack-paid-catalog", pack: "songFree", catalogAccess: "paid", expect: "refuse", enforcedTier: null },
    { name: "free-pack-no-catalog-access", pack: "songFree", catalogAccess: null, expect: "refuse", enforcedTier: null },
    { name: "reetalk-premium-paid-catalog", pack: "talkPremium", catalogAccess: "paid", expect: "install", enforcedTier: "premium" },
    { name: "missing-access", pack: "missing", catalogAccess: "free", expect: "refuse", enforcedTier: null },
    { name: "unknown-tier", pack: "unknownTier", catalogAccess: "paid", expect: "refuse", enforcedTier: null },
    { name: "extra-key", pack: "extraKey", catalogAccess: "paid", expect: "refuse", enforcedTier: null },
  ];

  const index = {
    comment:
      "Reedance access-tier packs (docs/interop/PREMIUM_ACCESS_ANDROID_FA.md). Generated by `npm run fixture:access`; re-checked by tests/access-fixtures.test.ts. enforcedTier = the tier the app stores for the installed pack (null = not installed). Every pack must carry access and the catalog must say the same (free / paid).",
    generatedBy: `Reedance Studio ${pkg.version}`,
    packKeyId: "enc-main",
    packs,
    cases,
  };
  fs.writeFileSync(path.join(out, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
  console.log(`wrote ${path.relative(repo, out)}: ${Object.keys(packs).length} packs, ${cases.length} cases`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
