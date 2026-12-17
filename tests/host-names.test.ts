/**
 * 1.0.35 — simple pack file names on the download host (e.g. `01.rdpack`).
 *
 *  - one name rule shared with the panel and Android (`src/shared/packNames.ts`);
 *  - Studio keeps the versioned archive and writes the newest pack under the
 *    chosen simple name next to it, tracks it, renames/removes it safely;
 *  - catalog rules: a simple name needs the catalog sha256, a versioned name
 *    must agree with the catalog.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ReetalkDraft } from "../src/shared/types";
import {
  classifyPackName,
  normalizeHostFileName,
  packageUrlName,
} from "../src/shared/packNames";
import { closeDatabase, openDatabase } from "../src/main/db";
import { runQuickExport } from "../src/main/exporter";
import { hostCopyInfo, setHostFileName } from "../src/main/hostCopy";
import { importDraftFile } from "../src/main/import";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";
import { importAudio, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, getProjectDetail, saveMedia } from "../src/main/projects";
import { rescanArchive, stageExport } from "../src/main/archive";
import { publishExport } from "../src/main/publication";
import { checkAgainstCatalog, decideUpdate, inspectPack, type CatalogEntry } from "../src/main/packCheck";
import { sha256Hex } from "../src/main/util";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-host-names-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
  ensureStudioKeys();
});
after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/**
 * The panel's check (reedance-site-doc `package-identity.js`), as 1.0.72
 * requires it: the versioned name carries the version only (no hash), so the
 * two rules cannot drift apart unnoticed.
 */
function panelAccepts(name: string): boolean {
  const m = /^v([0-9]{6,10})\.rdpack$/.exec(name);
  if (!m && (!/^[a-z0-9][a-z0-9_-]{0,63}\.rdpack$/.test(name) || /^v[0-9]/.test(name))) return false;
  if (m) {
    const version = Number(m[1]);
    if (!Number.isSafeInteger(version) || version < 1 || version > 2147483647 || String(version).padStart(6, "0") !== m[1]) return false;
  }
  return true;
}

const SHA = "ab".repeat(32);
const NAMES: [string, "versioned" | "simple" | null][] = [
  ["01.rdpack", "simple"],
  ["1.rdpack", "simple"],
  ["en-t01-s01.rdpack", "simple"],
  ["quiet_step.rdpack", "simple"],
  ["video.rdpack", "simple"],
  ["v.rdpack", "simple"],
  [`${"a".repeat(64)}.rdpack`, "simple"],
  ["v000001.rdpack", "versioned"],
  ["v2147483647.rdpack", "versioned"],
  ["v01.rdpack", null],
  ["v1.rdpack", null],
  ["v0000001.rdpack", null],
  ["v000000.rdpack", null],
  ["v2147483648.rdpack", null],
  [`v000001-${SHA}.rdpack`, null],
  ["01.RDPACK", null],
  ["Song.rdpack", null],
  ["-01.rdpack", null],
  ["_01.rdpack", null],
  ["01 .rdpack", null],
  ["01.repack", null],
  ["01", null],
  [".rdpack", null],
  [`${"a".repeat(65)}.rdpack`, null],
  ["ترانه.rdpack", null],
];

test("one file-name rule: Studio classifies exactly what the panel accepts", () => {
  for (const [name, expected] of NAMES) {
    const classified = classifyPackName(name);
    assert.equal(classified?.type ?? null, expected, name);
    assert.equal(panelAccepts(name), expected !== null, `panel parity: ${name}`);
  }
});

test("normalizeHostFileName: what the operator types becomes a valid simple name", () => {
  assert.equal(normalizeHostFileName("01"), "01.rdpack");
  assert.equal(normalizeHostFileName("  01.RDPACK "), "01.rdpack");
  assert.equal(normalizeHostFileName("EN-T01-S01"), "en-t01-s01.rdpack");
  for (const bad of ["", "   ", "v01", "V2", "-a", "a b", "a.b", "ü", "a".repeat(65)]) {
    assert.throws(() => normalizeHostFileName(bad), Error, JSON.stringify(bad));
  }
});

test("package links: https, no query/fragment/credentials, valid name", () => {
  assert.deepEqual(packageUrlName("https://dl.reedance.ir/reetalk/en/01.rdpack"), {
    fileName: "01.rdpack",
    name: { type: "simple" },
  });
  for (const bad of [
    "http://dl.reedance.ir/01.rdpack",
    "https://dl.reedance.ir/01.rdpack?v=2",
    "https://dl.reedance.ir/01.rdpack#x",
    "https://user:pw@dl.reedance.ir/01.rdpack",
    "https://dl.reedance.ir/v01.rdpack",
    "https://dl.reedance.ir/01.zip",
    "not a url",
  ]) {
    assert.ok("error" in packageUrlName(bad), bad);
  }
});

test("catalog rules for simple names: the version decides, stale host bytes rejected", () => {
  const base: CatalogEntry = {
    kind: "reetalk",
    dialogueId: "en-t01-s01",
    categoryId: "daily-life",
    language: "en",
    packageVersion: 2,
    packageSizeBytes: 100,
    packageUrl: "https://dl.reedance.ir/reetalk/en/01.rdpack",
    access: "free",
  };
  assert.equal(decideUpdate(base, null).action, "download");
  assert.equal(decideUpdate(base, { version: 1 }).action, "update");
  assert.equal(decideUpdate(base, { version: 2 }).action, "up-to-date");
  assert.equal(decideUpdate({ ...base, packageSizeBytes: undefined }, null).action, "download", "the size is only for progress");
  assert.equal(decideUpdate({ ...base, packageUrl: "https://dl.reedance.ir/v01.rdpack" }, null).action, "refuse");
  assert.equal(decideUpdate({ ...base, packageUrl: null }, null).action, "refuse", "premium: no public link");
  // Versioned link must agree with the catalog before anything is downloaded.
  assert.equal(decideUpdate({ ...base, packageUrl: "https://dl.reedance.ir/v000003.rdpack" }, null).action, "refuse");
  assert.equal(decideUpdate({ ...base, packageUrl: `https://dl.reedance.ir/v000002-${SHA}.rdpack` }, null).action, "refuse", "the old name with a hash is not a pack name");
  assert.equal(decideUpdate({ ...base, packageUrl: "https://dl.reedance.ir/v000002.rdpack" }, null).action, "download");
});

function readTalk(dialogueId: string): ReetalkDraft {
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), "utf8")) as ReetalkDraft;
  return { ...draft, dialogueId };
}

function exportableTalk(dialogueId: string): string {
  const file = path.join(workspace, `${dialogueId}.json`);
  fs.writeFileSync(file, JSON.stringify(readTalk(dialogueId)));
  const projectId = importDraftFile(file).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  saveMedia(projectId, imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000), true);
  distributeMarks(projectId);
  return projectId;
}

test("Studio writes the newest pack under the simple name, keeps the versioned archive, renames and removes safely", () => {
  const projectId = exportableTalk("en-t09-s01");
  const id = "en-t09-s01";

  // A name set before any export: stored, nothing written yet.
  assert.equal(setHostFileName(id, "01"), null);
  assert.equal(getProjectDetail(projectId).hostFileName, "01.rdpack");

  const v1 = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  const folder = path.dirname(v1.packPath);
  const copy01 = path.join(folder, "01.rdpack");
  assert.equal(v1.hostCopy?.path, copy01);
  assert.equal(v1.hostCopy?.versionCode, 1);
  assert.equal(sha256Hex(fs.readFileSync(copy01)), v1.packSha256);

  const v2 = runQuickExport(projectId, { access: "free", versionCode: 2 }, { archiveRoot });
  assert.equal(v2.hostCopy?.versionCode, 2);
  assert.equal(sha256Hex(fs.readFileSync(copy01)), v2.packSha256, "the simple name always holds the newest export");
  assert.ok(fs.existsSync(v1.packPath) && fs.existsSync(v2.packPath), "versioned archive files stay");
  assert.equal(path.basename(v2.packPath), "v000002.rdpack");

  // The simple copy is a real, installable pack: version from inside, name means nothing.
  const inspection = inspectPack(fs.readFileSync(copy01), getAesKey("enc-main"), { fileName: "01.rdpack" });
  assert.equal(inspection.ok, true, inspection.problems.join("; "));
  assert.equal(inspection.version, 2);
  const catalog: CatalogEntry = {
    kind: "reetalk",
    dialogueId: id,
    categoryId: inspection.categoryId,
    language: "en",
    packageVersion: 2,
    packageSizeBytes: v2.packSize,
    packageUrl: "https://dl.reedance.ir/reetalk/en/01.rdpack",
    access: "free",
  };
  assert.deepEqual(checkAgainstCatalog(inspection, catalog), []);
  // Host still serving v1 under the same name while the catalog says v2 → rejected with a clear reason.
  const stale = inspectPack(fs.readFileSync(v1.packPath), getAesKey("enc-main"), { fileName: "01.rdpack" });
  assert.ok(checkAgainstCatalog(stale, catalog).some((problem) => /still serves v1/.test(problem)));

  // Rescan: the copy is Studio's own file, not an orphan.
  const report = rescanArchive(archiveRoot);
  assert.deepEqual(report.orphans, []);

  // Rename: 01 disappears, 02 holds the newest pack, without a new export.
  const renamed = setHostFileName(id, "02.rdpack");
  assert.equal(renamed?.path, path.join(folder, "02.rdpack"));
  assert.equal(fs.existsSync(copy01), false);
  assert.equal(sha256Hex(fs.readFileSync(path.join(folder, "02.rdpack"))), v2.packSha256);

  // A file the operator put there under another name is never overwritten.
  fs.writeFileSync(path.join(folder, "03.rdpack"), "not ours");
  assert.throws(() => setHostFileName(id, "03"), /already exists/);
  assert.equal(getProjectDetail(projectId).hostFileName, "02.rdpack", "the refused name is not saved");
  assert.equal(fs.readFileSync(path.join(folder, "03.rdpack"), "utf8"), "not ours");

  // Staging writes the simple-name copy into the deploy folder too.
  const deploy = path.join(workspace, "deploy");
  const staged = stageExport(v2.exportId, deploy);
  assert.equal(staged.hostCopyPath, path.join(deploy, "02.rdpack"));
  assert.equal(sha256Hex(fs.readFileSync(path.join(deploy, "02.rdpack"))), v2.packSha256);

  // Off: the copy is removed, the archive stays.
  assert.equal(setHostFileName(id, null), null);
  assert.equal(fs.existsSync(path.join(folder, "02.rdpack")), false);
  assert.equal(hostCopyInfo(id), null);
  assert.ok(fs.existsSync(v2.packPath));
  assert.throws(() => setHostFileName(id, "v01"), /v \+ digit/);
});

test("publish refuses a link name the panel and Android would refuse, before any download", async () => {
  const projectId = exportableTalk("en-t09-s02");
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  await assert.rejects(publishExport(outcome.exportId, "https://dl.reedance.ir/V01.rdpack"), /invalid pack file name/);
  await assert.rejects(publishExport(outcome.exportId, "https://dl.reedance.ir/01.rdpack?v=2"), /query/);
});
