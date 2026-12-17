/**
 * Deterministic packs (1.0.72): the same content and version give the same
 * .rdpack bytes on any computer — the owner's Studio and an employee's give
 * one identical file — and versions are the owner's choice, never counted.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, MediaInfo } from "../src/shared/types";
import { closeDatabase, openDatabase, run } from "../src/main/db";
import { projectPackVersionInfo, runQuickExport } from "../src/main/exporter";
import { importDraftFile } from "../src/main/import";
import { importAudio, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, getProjectDetail, saveContent, saveMedia, saveRights } from "../src/main/projects";
import { updateSettings } from "../src/main/settings";
import { sha256Hex } from "../src/main/util";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-deterministic-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
  updateSettings({ archiveDir: archiveRoot });
});
after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/** One export on a brand-new Studio in another process (another computer). */
function exportOnFreshStudio(kind: "song" | "reetalk"): { packPath: string; sha256: string; placement: string; catalogSha256: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `reedance-computer-${kind}-`));
  try {
    const result = spawnSync(process.execPath, ["--import", "tsx", path.join(repo, "tests", "helpers", "exportOnce.ts"), kind], {
      cwd: repo,
      env: { ...process.env, REEDANCE_STUDIO_ROOT: root },
      encoding: "utf8",
      timeout: 120_000,
    });
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout.trim().split("\n").pop() ?? "{}") as { packPath: string; sha256: string; placement: string; catalogSha256: string };
    return { ...parsed, packPath: path.basename(parsed.packPath) };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

for (const kind of ["song", "reetalk"] as const) {
  test(`${kind}: two computers (fresh data folders and databases) build the identical pack`, () => {
    const owner = exportOnFreshStudio(kind);
    const employee = exportOnFreshStudio(kind);
    assert.equal(owner.packPath, "v000003.rdpack");
    assert.equal(owner.placement, "new");
    assert.equal(employee.sha256, owner.sha256, "same content + same version = same bytes and hash");
    assert.equal(employee.catalogSha256, owner.catalogSha256, "and the same catalog.json, byte for byte (1.0.73)");
    assert.equal(
      owner.catalogSha256,
      sha256Hex(fs.readFileSync(path.join(fixtures, "catalog", `${kind}.catalog.json`))),
      `contracts/fixtures/catalog/${kind}.catalog.json is exactly what the Studio writes for this pack`,
    );
  });
}

function songProject(): string {
  const projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  const media: MediaInfo = imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  saveMedia(projectId, media, true);
  saveRights(projectId, {
    audioRights: true,
    lyricsRights: true,
    coverRights: true,
    offlineDownloadAllowed: true,
    demoAudioDisclosure: true,
    evidenceRef: "fixture",
    notes: "versions",
    audioCredit: "Silent fixture audio",
    coverCredit: "",
  });
  distributeMarks(projectId);
  return projectId;
}

test("the owner chooses the version: rebuild = same file, lower refused, other content needs a new version or a replace", () => {
  const projectId = songProject();
  const context = { archiveRoot };
  assert.deepEqual(projectPackVersionInfo(projectId, context), { highest: 0, suggested: 1 });

  const first = runQuickExport(projectId, { access: "free" }, context);
  assert.equal(first.versionCode, 1);
  assert.equal(first.placement, "new");
  assert.equal(path.basename(first.packPath), "v000001.rdpack");
  const bytes = fs.readFileSync(first.packPath);

  // Exporting again (no version chosen) rebuilds v1: byte for byte the same file, the same record.
  const again = runQuickExport(projectId, { access: "free" }, context);
  assert.equal(again.placement, "same");
  assert.equal(again.exportId, first.exportId);
  assert.equal(again.packSha256, sha256Hex(bytes));
  assert.deepEqual(fs.readFileSync(first.packPath), bytes);

  // Edited content under the same version: refused, never silently overwritten.
  const content = structuredClone(getProjectDetail(projectId).content as DraftContent);
  content.lyrics[0].translationFa = `${content.lyrics[0].translationFa} (ویرایش)`;
  saveContent(projectId, content);
  distributeMarks(projectId);
  assert.throws(() => runQuickExport(projectId, { access: "free", versionCode: 1 }, context), /VERSION_TAKEN/);
  assert.deepEqual(fs.readFileSync(first.packPath), bytes, "the built file is untouched");

  // Replace (never published): v1 now holds the edited content, still one record for v1.
  const replaced = runQuickExport(projectId, { access: "free", versionCode: 1, replaceVersion: true }, context);
  assert.equal(replaced.placement, "replaced");
  assert.equal(replaced.versionCode, 1);
  assert.notDeepEqual(fs.readFileSync(first.packPath), bytes);

  // A raised version is a new file next to the old one; going back is refused.
  const second = runQuickExport(projectId, { access: "free", versionCode: 2 }, context);
  assert.equal(second.placement, "new");
  assert.equal(path.basename(second.packPath), "v000002.rdpack");
  assert.deepEqual(projectPackVersionInfo(projectId, context), { highest: 2, suggested: 2 });
  assert.throws(() => runQuickExport(projectId, { access: "free", versionCode: 1 }, context), /VERSION_LOWER/);

  // A published version can never get other bytes, not even with replace.
  run("INSERT INTO publications(export_id, pack_url, remote_pack_sha256, verified_at, published_at) VALUES (?, ?, ?, ?, ?)", [
    second.exportId,
    "https://dl.reedance.ir/songs/en/quiet-step/v000002.rdpack",
    second.packSha256,
    "2026-11-25T10:00:00Z",
    "2026-11-25T10:00:00Z",
  ]);
  const edited = structuredClone(getProjectDetail(projectId).content as DraftContent);
  edited.lyrics[0].translationFa = `${edited.lyrics[0].translationFa} ۲`;
  saveContent(projectId, edited);
  distributeMarks(projectId);
  assert.throws(() => runQuickExport(projectId, { access: "free", versionCode: 2, replaceVersion: true }, context), /published/);
  // No version chosen (library card): changed content becomes the next version, unchanged rebuilds it.
  const auto = runQuickExport(projectId, { access: "free" }, context);
  assert.equal(auto.versionCode, 3);
  assert.equal(auto.placement, "new");
  assert.equal(runQuickExport(projectId, { access: "free" }, context).placement, "same");
});
