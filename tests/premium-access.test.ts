import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { Lesson, MediaInfo, RightsChecklist } from "../src/shared/types";
import { catalogAccessOf, cleanAccessTier, effectiveAccess, readPackAccess } from "../src/shared/access";
import { decryptPack } from "../src/main/crypto/pack";
import { readZipStrict } from "../src/main/crypto/zip";
import { all, closeDatabase, openDatabase } from "../src/main/db";
import { runQuickExport, verifyExport } from "../src/main/exporter";
import { importDraftFile } from "../src/main/import";
import { getAesKey, PACK_KEY_ID } from "../src/main/keys";
import { importAudio, withMeasuredDuration } from "../src/main/media";
import { checkAgainstCatalog, inspectPack, type CatalogEntry } from "../src/main/packCheck";
import { distributeMarks, getProjectDetail, saveMedia, saveRights } from "../src/main/projects";
import { getContentAccess, setContentAccess } from "../src/main/contentAccess";
import { getSettings, updateSettings } from "../src/main/settings";
import { extendAccess, loadSchema, validateLessonStructure } from "../src/main/validation";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-access-test-"));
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
  coverCredit: "",
};

let projectId = "";

function packLesson(packPath: string): Lesson {
  const { plaintext } = decryptPack(fs.readFileSync(packPath), getAesKey(PACK_KEY_ID));
  return JSON.parse(readZipStrict(plaintext).files["lesson.json"].toString("utf8")) as Lesson;
}

function inspect(packPath: string) {
  return inspectPack(fs.readFileSync(packPath), getAesKey(PACK_KEY_ID), { fileName: path.basename(packPath) });
}

before(async () => {
  await openDatabase();
  updateSettings({ archiveDir: archiveRoot });
  projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  const media: MediaInfo = imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  saveMedia(projectId, media, true);
  saveRights(projectId, rights);
  distributeMarks(projectId);
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("the access fragment is strict: one required key, two values, merged into lesson.json", () => {
  const schema = extendAccess({ type: "object", properties: {}, additionalProperties: false }) as {
    properties: Record<string, { $ref?: string }>;
    $defs: Record<string, { required?: string[]; additionalProperties?: boolean; properties?: Record<string, { enum?: string[] }> }>;
  };
  assert.equal(schema.properties.access?.$ref, "#/$defs/contentAccess");
  const def = schema.$defs.contentAccess;
  assert.deepEqual(def.required, ["tier"]);
  assert.equal(def.additionalProperties, false);
  assert.deepEqual(def.properties?.tier.enum, ["free", "premium"]);
  // Same block in the ReeView contract (and its Android copy).
  for (const file of ["reeview.schema.json", "reeview.android.schema.json"]) {
    const reeview = loadSchema(file) as { $defs: Record<string, unknown> };
    assert.deepEqual(reeview.$defs.contentAccess && (reeview.$defs.contentAccess as { properties: unknown }).properties, def.properties, file);
  }
});

test("shared helpers: tiers, catalog words, pack reading and the effective tier", () => {
  assert.equal(cleanAccessTier("premium"), "premium");
  assert.equal(cleanAccessTier("paid"), null);
  assert.equal(catalogAccessOf("premium"), "paid");
  assert.equal(catalogAccessOf("free"), "free");
  assert.deepEqual(readPackAccess({}), { tier: "free", declared: false });
  assert.deepEqual(readPackAccess({ access: { tier: "premium" } }), { tier: "premium", declared: true });
  assert.ok("error" in readPackAccess({ access: { tier: "premium", until: 1 } }));
  assert.ok("error" in readPackAccess({ access: "premium" }));
  // The pack wins; an older pack falls back to the catalog record (unknown = premium), then free.
  assert.equal(effectiveAccess({ tier: "free", declared: true }, "paid"), "free");
  assert.equal(effectiveAccess({ tier: "free", declared: false }, "paid"), "premium");
  assert.equal(effectiveAccess({ tier: "free", declared: false }, "gold"), "premium");
  assert.equal(effectiveAccess({ tier: "free", declared: false }, "free"), "free");
  assert.equal(effectiveAccess(null, null), "free");
});

test("switch off (default): the tier is remembered but lesson.json stays as before", () => {
  assert.equal(getSettings().publishAccess, false);
  const outcome = runQuickExport(projectId, { access: "premium" }, { archiveRoot });
  assert.deepEqual(outcome.access, { tier: "premium", embedded: false });
  assert.equal(packLesson(outcome.packPath).access, undefined, "older apps keep installing it");
  // 1.0.60: the export reports what stays on the phone and what the user can remove.
  assert.ok(outcome.storage && outcome.storage.keptBytes > 0, "lesson.json is kept");
  assert.deepEqual(
    outcome.storage.groups.map((item) => item.group),
    ["song"],
  );
  assert.equal(outcome.storage.removableBytes, outcome.storage.groups[0].bytes);
  assert.equal(getContentAccess("quiet-step"), "premium");
  const detail = getProjectDetail(projectId);
  assert.equal(detail.accessTier, "premium");
  assert.deepEqual(
    detail.exports.map((item) => [item.accessTier, item.accessEmbedded]),
    [["premium", false]],
  );
  assert.deepEqual(inspect(outcome.packPath).access, { tier: "free", declared: false });
  // No tier passed, none stored: an older caller still exports (nothing written).
  setContentAccess("quiet-step", null);
  const plain = runQuickExport(projectId, {}, { archiveRoot });
  assert.deepEqual(plain.access, { tier: null, embedded: false });
});

test("switch on: a choice is required, then lesson.json carries it and every check reads it", () => {
  updateSettings({ publishAccess: true });
  try {
    assert.throws(() => runQuickExport(projectId, {}, { archiveRoot }), /free or premium/);
    assert.throws(() => runQuickExport(projectId, { access: "gold" as "free" }, { archiveRoot }), /"free" or "premium"/);

    const premium = runQuickExport(projectId, { access: "premium" }, { archiveRoot });
    assert.deepEqual(premium.access, { tier: "premium", embedded: true });
    const lesson = packLesson(premium.packPath);
    assert.deepEqual(lesson.access, { tier: "premium" });
    assert.deepEqual(validateLessonStructure(lesson), []);
    assert.ok(validateLessonStructure({ ...lesson, access: { tier: "gold" } } as never).length > 0, "unknown tier is rejected");
    assert.ok(validateLessonStructure({ ...lesson, access: { tier: "free", note: 1 } } as never).length > 0, "extra keys are rejected");
    const verdict = verifyExport(premium.exportId);
    assert.equal(verdict.verified, true, verdict.detail.join("; "));

    const inspection = inspect(premium.packPath);
    assert.deepEqual(inspection.problems, []);
    assert.deepEqual(inspection.access, { tier: "premium", declared: true });

    // The catalog must agree with the pack; a record without access is not judged.
    const entry: CatalogEntry = {
      kind: "song",
      songId: "quiet-step",
      language: "en",
      packageVersion: premium.versionCode,
      packageSha256: premium.packSha256,
      packageSizeBytes: premium.packSize,
    };
    assert.deepEqual(checkAgainstCatalog(inspection, entry), []);
    assert.deepEqual(checkAgainstCatalog(inspection, { ...entry, access: "paid" }), []);
    assert.match(checkAgainstCatalog(inspection, { ...entry, access: "free" }).join(" "), /premium \(paid\) but the catalog says free/);

    // The stored choice is used when none is passed; changing it needs a new export (a new version).
    const again = runQuickExport(projectId, {}, { archiveRoot });
    assert.deepEqual(again.access, { tier: "premium", embedded: true });
    const free = runQuickExport(projectId, { access: "free" }, { archiveRoot });
    assert.equal(free.versionCode, again.versionCode + 1);
    assert.deepEqual(packLesson(free.packPath).access, { tier: "free" });
    assert.deepEqual(inspect(free.packPath).access, { tier: "free", declared: true });

    const audits = all<{ kind: string }>("SELECT kind FROM audit_events WHERE entity_id = ? AND kind = 'access-tier-set'", [projectId]);
    assert.ok(audits.length >= 2, "tier changes are audited");
  } finally {
    updateSettings({ publishAccess: false });
  }
});
