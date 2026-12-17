/**
 * One export on a fresh Studio (its own data folder and database), as a second
 * computer would do it: `REEDANCE_STUDIO_ROOT=<empty dir> tsx exportOnce.ts song|reetalk`.
 * Prints `{"packPath","sha256","placement","catalogSha256"}` (tests/deterministic-pack.test.ts).
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.join(__dirname, "..", "..");
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

async function main(): Promise<void> {
  const kind = process.argv[2] === "reetalk" ? "reetalk" : "song";
  const workspace = process.env.REEDANCE_STUDIO_ROOT;
  if (!workspace) throw new Error("REEDANCE_STUDIO_ROOT is required");
  const { closeDatabase, openDatabase } = await import("../../src/main/db");
  const { runQuickExport } = await import("../../src/main/exporter");
  const { encodePng } = await import("../../src/main/imageCodec");
  const { importDraftFile } = await import("../../src/main/import");
  const { importAudio, importCover, withMeasuredDuration } = await import("../../src/main/media");
  const { distributeMarks, saveMedia, saveRights } = await import("../../src/main/projects");
  const { updateSettings } = await import("../../src/main/settings");
  const { sha256Hex } = await import("../../src/main/util");
  await openDatabase();
  const archiveRoot = path.join(workspace, "archive");
  updateSettings({ archiveDir: archiveRoot });
  const fixtures = path.join(repo, "contracts", "fixtures");
  let draftFile = path.join(fixtures, "quiet-step.rddraft.json");
  if (kind === "reetalk") {
    draftFile = path.join(workspace, "en-t01-s01.json");
    fs.copyFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), draftFile);
  }
  const projectId = importDraftFile(draftFile).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  let media = imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  if (kind === "song") {
    const pixels = new Uint8Array(40 * 24 * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * 13) & 0xff));
    const coverFile = path.join(workspace, "cover-source.png");
    fs.writeFileSync(coverFile, encodePng({ width: 40, height: 24, data: pixels }));
    media = importCover(projectId, coverFile, media);
  }
  saveMedia(projectId, media, true);
  if (kind === "song") {
    saveRights(projectId, {
      audioRights: true,
      lyricsRights: true,
      coverRights: true,
      offlineDownloadAllowed: true,
      demoAudioDisclosure: true,
      evidenceRef: "fixture",
      notes: "determinism",
      audioCredit: "Silent fixture audio",
      coverCredit: "Fixture cover",
    });
  }
  distributeMarks(projectId);
  const outcome = runQuickExport(projectId, { access: "free", displayVersion: "1.0.0", versionCode: 3 }, { archiveRoot });
  process.stdout.write(
    JSON.stringify({
      packPath: outcome.packPath,
      sha256: sha256Hex(fs.readFileSync(outcome.packPath)),
      placement: outcome.placement,
      catalogSha256: sha256Hex(fs.readFileSync(outcome.catalogPath)),
    }),
  );
  closeDatabase();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
