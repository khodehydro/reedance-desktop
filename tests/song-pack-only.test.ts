import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, Lesson, MediaInfo, RightsChecklist } from "../src/shared/types";
import { stageExport } from "../src/main/archive";
import { decryptPack } from "../src/main/crypto/pack";
import { readZipStrict } from "../src/main/crypto/zip";
import { all, closeDatabase, openDatabase } from "../src/main/db";
import { runQuickExport, verifyExport } from "../src/main/exporter";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { getAesKey } from "../src/main/keys";
import { importAudio, importCover, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, getProjectDetail, projectPackageDir, removeProject, saveMedia, saveRights } from "../src/main/projects";
import { getSettings, updateSettings } from "../src/main/settings";
import { extendRelease, newAjv, validateLessonStructure } from "../src/main/validation";
import { sha256Hex } from "../src/main/util";
import type { SongCatalog } from "../src/shared/catalog";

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

test("a song export is the .rdpack plus a readable cover and catalog.json: no latest.json, no manifests/", () => {
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  const dir = path.dirname(outcome.packPath);
  assert.equal(path.resolve(dir), path.resolve(archiveRoot, "en", "quiet-step"));
  assert.equal(path.resolve(projectPackageDir(projectId, archiveRoot)), path.resolve(dir), "the library card's folder button opens the export folder (1.0.38)");
  assert.equal(outcome.catalogPath, path.join(dir, "catalog.json"));
  assert.ok(outcome.coverPath && fs.existsSync(outcome.coverPath), "cover.* sits next to the pack");
  assert.equal(path.dirname(outcome.coverPath ?? ""), dir);
  // The web sidecar (1.0.75) is part of the song export: lesson.json + sync.json + audio beside the pack.
  const webDir = `${path.basename(outcome.packPath, ".rdpack")}.web`;
  assert.equal(outcome.webBundlePath, path.join(dir, webDir));
  assert.deepEqual(fs.readdirSync(dir).sort(), [path.basename(outcome.packPath), "catalog.json", "cover.png", webDir].sort());
  assert.deepEqual(fs.readdirSync(path.join(dir, webDir)).sort(), ["audio.wav", "lesson.json", "sync.json"]);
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
test("catalog.json is the full panel record of the newest song pack, valid and byte-stable", () => {
  const outcome = runQuickExport(projectId, { access: "premium", displayVersion: "3.0.0" }, { archiveRoot });
  const file = path.join(path.dirname(outcome.packPath), "catalog.json");
  const bytes = fs.readFileSync(file, "utf8");
  const catalog = JSON.parse(bytes) as SongCatalog;
  const validate = newAjv().compile(JSON.parse(fs.readFileSync(path.join(repo, "contracts", "catalog.schema.json"), "utf8")));
  assert.ok(validate(catalog), JSON.stringify(validate.errors));
  assert.equal(bytes, `${JSON.stringify(catalog, null, 2)}\n`, "two-space JSON with a final newline");
  assert.deepEqual(outcome.catalog, catalog);
  const { lesson, entries } = unpackLesson(outcome.packPath);
  assert.equal(catalog.kind, "song");
  assert.equal(catalog.id, lesson.songId);
  assert.equal(catalog.title, lesson.title);
  assert.equal(catalog.artist, lesson.artist);
  assert.equal(catalog.level, lesson.level);
  assert.equal(catalog.access, "paid", "premium in the pack is paid in the catalog");
  assert.equal(catalog.accessTier, "premium");
  assert.equal(catalog.packageVersion, outcome.versionCode);
  assert.equal(catalog.displayVersion, "3.0.0");
  assert.equal(catalog.package.fileName, path.basename(outcome.packPath));
  assert.equal(catalog.package.sha256, outcome.packSha256);
  assert.equal(catalog.package.sizeBytes, fs.statSync(outcome.packPath).size);
  assert.equal(catalog.packageSizeBytes, catalog.package.sizeBytes);
  assert.deepEqual(catalog.package.entries.map((entry) => entry.name).sort(), entries);
  assert.deepEqual(catalog.vocabulary.map((item) => item.lexemeId), lesson.vocabulary.map((item) => item.lexemeId));
  assert.deepEqual(catalog.grammar.map((item) => item.id), lesson.grammar.map((item) => item.id));
  assert.deepEqual(catalog.sentences.map((item) => [item.id, item.kind]), lesson.sentences.map((item) => [item.id, item.kind]));
  assert.deepEqual(catalog.notes.map((item) => [item.id, item.kind]), lesson.notes.map((item) => [item.id, item.kind]));
  assert.equal(catalog.counts.questions.total, lesson.questions.length);
  assert.equal(catalog.counts.lyricLines, lesson.lyrics.length);
  assert.equal(catalog.cover?.fileName, "cover.png");
  assert.equal(catalog.cover?.sha256, sha256Hex(fs.readFileSync(path.join(path.dirname(outcome.packPath), "cover.png"))));
  for (const forbidden of ["exportedAt", "releasedAt", "packageUrl", "studioVersion", "packPath"]) assert.ok(!bytes.includes(`"${forbidden}"`), forbidden);
  assert.ok(!bytes.includes(archiveRoot), "no machine path");
  // The same pack again: the file is not rewritten and stays byte-identical.
  const mtime = fs.statSync(file).mtimeMs;
  const again = runQuickExport(projectId, { access: "premium", displayVersion: "3.0.0" }, { archiveRoot });
  assert.equal(again.placement, "same");
  assert.equal(fs.readFileSync(file, "utf8"), bytes);
  assert.equal(fs.statSync(file).mtimeMs, mtime);
});

test("retired publishing switches are dropped from stored settings", () => {
  updateSettings({ publishHighlights: false, embedReleaseInLesson: false, publishStoryWordLinks: false } as never);
  const settings = getSettings() as unknown as Record<string, unknown>;
  for (const key of ["publishHighlights", "embedReleaseInLesson", "publishStoryWordLinks"]) assert.equal(key in settings, false, key);
});

test("staging a song export copies the pack, the cover and its catalog.json", () => {
  const latest = getProjectDetail(projectId).exports[0];
  const folder = path.join(workspace, "staged");
  const bundle = stageExport(latest.exportId, folder);
  assert.equal(bundle.catalogPath, path.join(folder, "catalog.json"));
  // The web folder travels with the pack (1.0.75).
  const webDir = `${path.basename(bundle.packPath, ".rdpack")}.web`;
  assert.equal(bundle.webBundlePath, path.join(folder, webDir));
  assert.deepEqual(fs.readdirSync(folder).sort(), [path.basename(bundle.packPath), "catalog.json", "cover.png", webDir].sort());
  // An older version is staged without the catalog: catalog.json describes the newest export only.
  const older = getProjectDetail(projectId).exports.find((item) => item.versionCode < latest.versionCode);
  if (older) {
    const oldFolder = path.join(workspace, "staged-old");
    const oldBundle = stageExport(older.exportId, oldFolder);
    assert.equal(oldBundle.catalogPath, undefined);
    assert.ok(!fs.readdirSync(oldFolder).includes("catalog.json"));
  }
});

test("the manifest era is gone: no purge helper, no manifest columns, no signing", () => {
  assert.ok(!fs.existsSync(path.join(repo, "src", "main", "songPacks.ts")), "nothing writes manifests, so nothing purges them");
  const columns = (table: string): string[] => all<{ name: string }>(`PRAGMA table_info(${table})`).map((row) => row.name);
  for (const name of ["manifest_path", "manifest_sha256", "signature_key_id", "used_test_keys"]) assert.ok(!columns("exports").includes(name), name);
  assert.ok(!columns("publications").includes("remote_manifest_sha256"));
  assert.ok(columns("publications").includes("pack_url"));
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

test("deleting a song project removes its export records; the package folder only on request", () => {
  const dir = projectPackageDir(projectId, archiveRoot);
  const detail = getProjectDetail(projectId);
  assert.ok(detail.exports.length >= 2);
  const songId = detail.summary.songId;
  // A second project of another song, deleted with its packages.
  const other = importDraftFile(path.join(fixtures, "story-night.rddraft.json")).projectId;
  const otherDir = projectPackageDir(other, archiveRoot);
  fs.mkdirSync(otherDir, { recursive: true });
  fs.writeFileSync(path.join(otherDir, "v000001.rdpack"), "x", { mode: 0o444 });
  fs.mkdirSync(path.join(otherDir, "generated-covers"));
  fs.writeFileSync(path.join(otherDir, "generated-covers", "cover.jpg"), "y", { mode: 0o444 });
  const gone = removeProject(other, { archiveRoot, deletePackages: true });
  assert.equal(gone.packagesDeleted, true);
  assert.ok(!fs.existsSync(otherDir));

  const outcome = removeProject(projectId, { archiveRoot });
  assert.equal(outcome.exportsRemoved, detail.exports.length);
  assert.equal(outcome.packagesDeleted, false);
  assert.equal(outcome.packageDir, dir);
  assert.ok(fs.existsSync(path.join(dir, "catalog.json")), "packs and catalog.json stay unless asked");
  for (const table of ["exports", "host_names", "host_copies"]) {
    assert.equal(all(`SELECT 1 FROM ${table} WHERE song_id = ?`, [songId]).length, 0, table);
  }
  assert.equal(all("SELECT 1 FROM content_access WHERE content_id = ?", [songId]).length, 0);
  assert.equal(all("SELECT 1 FROM projects WHERE project_id = ?", [projectId]).length, 0);
  assert.equal(all("SELECT 1 FROM publications").length, 0);
  assert.throws(() => getProjectDetail(projectId));
});
