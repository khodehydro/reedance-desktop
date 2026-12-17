import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, Lesson, MediaInfo, RightsChecklist } from "../src/shared/types";
import { stageExport } from "../src/main/archive";
import { decryptPack } from "../src/main/crypto/pack";
import { readZipStrict } from "../src/main/crypto/zip";
import { closeDatabase, openDatabase, run } from "../src/main/db";
import { runQuickExport, verifyExport } from "../src/main/exporter";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { getAesKey } from "../src/main/keys";
import { importAudio, importCover, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, getProjectDetail, projectPackageDir, saveMedia, saveRights } from "../src/main/projects";
import { getSettings, updateSettings } from "../src/main/settings";
import { purgeSongManifests } from "../src/main/songPacks";
import { extendRelease, validateLessonStructure } from "../src/main/validation";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-songpack-test-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: true,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "demo-licence-2026-01",
  notes: "fixture",
  audioCredit: "Silent fixture audio",
  coverCredit: "Fixture cover",
};

let projectId = "";

function envelope(payload: object): string {
  return JSON.stringify({
    signatureKeyId: "sig-main",
    payload: Buffer.from(JSON.stringify(payload), "utf8").toString("base64url"),
    signature: Buffer.alloc(64).toString("base64url"),
  });
}

function unpackLesson(packPath: string): { lesson: Lesson; entries: string[] } {
  const { plaintext } = decryptPack(fs.readFileSync(packPath), getAesKey("enc-main"));
  const zip = readZipStrict(plaintext);
  return { lesson: JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson, entries: Object.keys(zip.files).sort() };
}

before(async () => {
  await openDatabase();
  updateSettings({ archiveDir: archiveRoot });
  projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  let media: MediaInfo = imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  const pixels = new Uint8Array(40 * 24 * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * 13) & 0xff));
  const coverFile = path.join(workspace, "cover-source.png");
  fs.writeFileSync(coverFile, encodePng({ width: 40, height: 24, data: pixels }));
  media = importCover(projectId, coverFile, media);
  saveMedia(projectId, media, true);
  saveRights(projectId, rights);
  distributeMarks(projectId);
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("the release fragment is strict: three required fields, no extra keys", () => {
  const schema = extendRelease({ type: "object", properties: {}, additionalProperties: false }) as {
    properties: Record<string, { $ref?: string }>;
    $defs: Record<string, { required?: string[]; additionalProperties?: boolean }>;
  };
  assert.equal(schema.properties.release?.$ref, "#/$defs/release", "release is merged into the lesson properties");
  const release = schema.$defs.release;
  assert.deepEqual([...(release.required ?? [])].sort(), ["contentVersionCode", "displayVersion"], "no date: packs are deterministic (1.0.72)");
  assert.equal(release.additionalProperties, false);
});

test("a song export is the .rdpack plus a readable cover: no latest.json, no manifests/", () => {
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  const dir = path.dirname(outcome.packPath);
  assert.equal(path.resolve(dir), path.resolve(archiveRoot, "en", "quiet-step"));
  assert.equal(path.resolve(projectPackageDir(projectId, archiveRoot)), path.resolve(dir), "the library card's folder button opens the export folder (1.0.38)");
  assert.equal(outcome.manifestPath, "");
  assert.equal(outcome.manifestUrlHint, "");
  assert.ok(outcome.coverPath && fs.existsSync(outcome.coverPath), "cover.* sits next to the pack");
  assert.equal(path.dirname(outcome.coverPath ?? ""), dir);
  assert.deepEqual(fs.readdirSync(dir).sort(), [path.basename(outcome.packPath), "cover.png"].sort());
  const { lesson, entries } = unpackLesson(outcome.packPath);
  assert.deepEqual(entries, ["audio.wav", "cover.png", "lesson.json"]);
  assert.equal(lesson.release?.contentVersionCode, outcome.versionCode, "the version always travels inside lesson.json (1.0.31)");
  assert.equal(outcome.releaseEmbedded, true);
  const verdict = verifyExport(outcome.exportId);
  assert.equal(verdict.verified, true, verdict.detail.join("; "));
});

test("the version travels inside lesson.json and validates", () => {
  {
    const outcome = runQuickExport(projectId, { access: "free", displayVersion: "2.1.0" }, { archiveRoot });
    const { lesson } = unpackLesson(outcome.packPath);
    assert.equal(outcome.releaseEmbedded, true);
    assert.equal(lesson.release?.contentVersionCode, outcome.versionCode);
    assert.equal(lesson.release?.displayVersion, "2.1.0");
    assert.equal("releasedAt" in (lesson.release ?? {}), false, "nothing time-dependent inside a pack (1.0.72)");
    assert.equal(path.basename(outcome.packPath), `v${String(outcome.versionCode).padStart(6, "0")}.rdpack`);
    assert.deepEqual(validateLessonStructure(lesson), []);
    assert.ok(
      validateLessonStructure({ ...lesson, release: { ...lesson.release!, extra: 1 } as never }).length > 0,
      "unknown keys inside release are rejected",
    );
    assert.equal(verifyExport(outcome.exportId).verified, true);
  }
});

test("retired publishing switches are dropped from stored settings", () => {
  updateSettings({ publishHighlights: false, embedReleaseInLesson: false, publishStoryWordLinks: false } as never);
  const settings = getSettings() as unknown as Record<string, unknown>;
  for (const key of ["publishHighlights", "embedReleaseInLesson", "publishStoryWordLinks"]) assert.equal(key in settings, false, key);
});

test("staging a song export copies the pack and the cover only", () => {
  const latest = getProjectDetail(projectId).exports[0];
  const folder = path.join(workspace, "staged");
  const bundle = stageExport(latest.exportId, folder);
  assert.equal(bundle.manifestPath, "");
  assert.deepEqual(fs.readdirSync(folder).sort(), [path.basename(bundle.packPath), "cover.png"].sort());
});

test("old latest.json and manifests/ are removed for songs and, since 1.0.34, ReeTalk too", () => {
  const songDir = path.join(archiveRoot, "en", "old-song");
  const talkDir = path.join(archiveRoot, "en", "talk-1");
  fs.mkdirSync(path.join(songDir, "manifests"), { recursive: true });
  fs.mkdirSync(path.join(talkDir, "manifests"), { recursive: true });
  const songManifest = envelope({ manifestVersion: 1, songId: "old-song", contentVersionCode: 1 });
  const talkManifest = envelope({ manifestVersion: 2, contentType: "reetalk", dialogueId: "talk-1", contentVersionCode: 1 });
  for (const file of [path.join(songDir, "latest.json"), path.join(songDir, "manifests", "v000001.json")]) {
    fs.writeFileSync(file, songManifest, { mode: 0o444 });
  }
  for (const file of [path.join(talkDir, "latest.json"), path.join(talkDir, "manifests", "v000001.json")]) {
    fs.writeFileSync(file, talkManifest, { mode: 0o444 });
  }
  fs.writeFileSync(path.join(songDir, "notes.json"), "{}");

  // An export row of the manifest era points at its old manifest copy.
  const latest = getProjectDetail(projectId).exports[0];
  const legacyCopy = path.join(archiveRoot, "en", "quiet-step", "manifests", "v000099.json");
  fs.mkdirSync(path.dirname(legacyCopy), { recursive: true });
  fs.writeFileSync(legacyCopy, songManifest, { mode: 0o444 });
  run("UPDATE exports SET manifest_path = ?, manifest_sha256 = 'x' WHERE export_id = ?", [legacyCopy, latest.exportId]);

  const report = purgeSongManifests(archiveRoot);
  assert.ok(!fs.existsSync(path.join(songDir, "latest.json")));
  assert.ok(!fs.existsSync(path.join(songDir, "manifests")));
  assert.ok(fs.existsSync(path.join(songDir, "notes.json")), "unrelated files stay");
  assert.ok(!fs.existsSync(legacyCopy));
  assert.ok(!fs.existsSync(path.join(talkDir, "latest.json")), "ReeTalk latest.json removed (pack-only since 1.0.34)");
  assert.ok(!fs.existsSync(path.join(talkDir, "manifests")), "ReeTalk manifests/ removed");
  assert.equal(report.removedFiles.length, 5);
  assert.equal(report.clearedRows, 1);
  assert.equal(verifyExport(latest.exportId).verified, true, "a cleared row verifies as a pack-only release");
  assert.deepEqual(purgeSongManifests(archiveRoot).removedFiles, [], "idempotent");
});

test("the manifest of a song is never deleted while it is unreadable as a song manifest", () => {
  const dir = path.join(archiveRoot, "en", "odd");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "latest.json"), "not json");
  fs.writeFileSync(path.join(dir, "manifests.json"), "{}");
  const foreign = path.join(dir, "manifests");
  fs.mkdirSync(foreign, { recursive: true });
  // A manifest-shaped file that is neither a studio song nor ReeTalk payload stays.
  fs.writeFileSync(path.join(foreign, "other.json"), envelope({ manifestVersion: 3, kind: "something-else" }));
  purgeSongManifests(archiveRoot);
  assert.ok(fs.existsSync(path.join(dir, "latest.json")));
  assert.ok(fs.existsSync(path.join(foreign, "other.json")));
});

test("the Android prompt embeds the exact release fragment", () => {
  const prompt = fs.readFileSync(path.join(repo, "docs", "prompts", "ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md"), "utf8");
  const marker = prompt.indexOf("<!-- release-fragment -->");
  assert.ok(marker >= 0, "marker present");
  const block = /```json\r?\n([\s\S]*?)\r?\n```/.exec(prompt.slice(marker));
  assert.ok(block, "json block after the marker");
  const fragment = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "lesson-release.fragment.json"), "utf8"));
  assert.deepEqual(JSON.parse(block![1]), fragment);
});
