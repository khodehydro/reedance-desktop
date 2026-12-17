/**
 * 1.0.34 — the package-version handoff (reedance-site-doc
 * `docs/package-version-handoff.md`), Studio side:
 *
 *  - the version travels inside the pack (song `release.contentVersionCode`,
 *    ReeTalk `contentVersionCode`), the file name repeats it;
 *  - ReeTalk is pack-only (no latest.json / manifests/);
 *  - identity, language and (ReeTalk) category never change across versions;
 *  - `src/main/packCheck.ts` holds the shared app-side rules, checked here
 *    against the committed real packs in `contracts/fixtures/android-packs/`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ReetalkDraft } from "../src/shared/types";
import { closeDatabase, openDatabase, run } from "../src/main/db";
import { runQuickExport } from "../src/main/exporter";
import { importDraftFile, replaceDraftFile } from "../src/main/import";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";
import { importAudio, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, saveMedia } from "../src/main/projects";
import { validateReeTalkDraft } from "../src/main/reetalk";
import {
  checkAgainstCatalog,
  decideUpdate,
  inspectPack,
  MAX_CONTENT_VERSION,
  parsePackName,
  type CatalogEntry,
} from "../src/main/packCheck";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const androidPacks = path.join(fixtures, "android-packs");
const talkFixture = path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json");

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-pack-check-"));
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

const aesKey = (): Buffer => getAesKey("enc-main");
const readTalk = (): ReetalkDraft => JSON.parse(fs.readFileSync(talkFixture, "utf8")) as ReetalkDraft;
const writeJson = (name: string, value: unknown): string => {
  const file = path.join(workspace, name);
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
  return file;
};

function exportableTalk(draft: ReetalkDraft, name: string): string {
  const projectId = importDraftFile(writeJson(name, draft)).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  saveMedia(projectId, imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000), true);
  distributeMarks(projectId);
  return projectId;
}

/* ------------------------------------------------------------------ */
/* ReeTalk id format                                                   */
/* ------------------------------------------------------------------ */

test("ReeTalk dialogueId must be <language>-tNN-sNN and start with the dialogue language", () => {
  const ok = readTalk();
  assert.equal(validateReeTalkDraft(ok).filter((issue) => issue.severity === "error").length, 0);
  for (const bad of ["greeting", "greeting-dialogue", "en-t1-s01", "EN-t01-s01", "en-t01-s01-x", "eng-t01-s01"]) {
    const issues = validateReeTalkDraft({ ...ok, dialogueId: bad }).filter((issue) => issue.path === "$.dialogueId");
    assert.ok(issues.some((issue) => issue.severity === "error"), `${bad} must be rejected`);
  }
  const wrongLanguage = validateReeTalkDraft({ ...ok, dialogueId: "tr-t01-s01" }).filter((issue) => issue.path === "$.dialogueId");
  assert.ok(wrongLanguage.some((issue) => issue.severity === "error"), "an en dialogue cannot be called tr-…");
});

/* ------------------------------------------------------------------ */
/* Stable identity                                                     */
/* ------------------------------------------------------------------ */

test("categoryId is immutable when the JSON of a ReeTalk project is replaced", () => {
  const draft = { ...readTalk(), dialogueId: "en-t05-s01" };
  const projectId = importDraftFile(writeJson("cat-a.json", draft)).projectId;
  const moved = { ...draft, categoryId: draft.categoryId === "food-and-restaurants" ? "daily-life" : "food-and-restaurants" };
  assert.throws(() => replaceDraftFile(projectId, writeJson("cat-b.json", moved)), /categoryId is immutable/);
  // The same category with edited text is fine.
  const edited = structuredClone(draft);
  edited.title = { ...edited.title, en: `${edited.title.en} (edited)` };
  replaceDraftFile(projectId, writeJson("cat-c.json", edited));
});

test("a published identity keeps its language and category in later exports", () => {
  const draft = { ...readTalk(), dialogueId: "en-t06-s01" };
  const projectId = exportableTalk(draft, "stable.json");
  const first = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.equal(first.versionCode, 1);

  // Simulate an older record of the same dialogue exported in another category.
  run("UPDATE exports SET payload_json = json_set(payload_json, '$.categoryId', 'food-and-restaurants') WHERE export_id = ?", [first.exportId]);
  assert.throws(() => runQuickExport(projectId, { access: "free" }, { archiveRoot }), /category of a dialogue can never change/);

  run("UPDATE exports SET payload_json = json_set(payload_json, '$.categoryId', ?, '$.language', 'de') WHERE export_id = ?", [
    draft.categoryId,
    first.exportId,
  ]);
  assert.throws(() => runQuickExport(projectId, { access: "free" }, { archiveRoot }), /language of a package can never change/);
});

test("ReeTalk exports write the pack and its catalog.json only, and the version is inside dialogue.json", () => {
  const draft = { ...readTalk(), dialogueId: "en-t07-s01" };
  const projectId = exportableTalk(draft, "pack-only.json");
  const v1 = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.equal(runQuickExport(projectId, { access: "free" }, { archiveRoot }).placement, "same", "unchanged content is the same file");
  const v2 = runQuickExport(projectId, { access: "free", versionCode: 2 }, { archiveRoot });
  assert.deepEqual([v1.versionCode, v2.versionCode], [1, 2]);
  const folder = path.dirname(v2.packPath);
  assert.deepEqual(
    fs.readdirSync(folder).filter((name) => !name.endsWith(".rdpack")),
    ["catalog.json"],
    "only packs and catalog.json (no cover, no manifest) live in the dialogue folder",
  );
  const catalog = JSON.parse(fs.readFileSync(path.join(folder, "catalog.json"), "utf8"));
  assert.equal(catalog.kind, "reetalk");
  assert.equal(catalog.packageVersion, 2, "catalog.json describes the newest export");
  assert.equal(catalog.package.sha256, v2.packSha256);
  for (const outcome of [v1, v2]) {
    assert.equal(outcome.catalogPath, path.join(folder, "catalog.json"));
    const inspection = inspectPack(fs.readFileSync(outcome.packPath), aesKey(), { fileName: path.basename(outcome.packPath) });
    assert.equal(inspection.ok, true, inspection.problems.join("; "));
    assert.equal(inspection.version, outcome.versionCode);
    assert.equal(inspection.contentId, "en-t07-s01");
    assert.equal(inspection.categoryId, draft.categoryId);
    assert.equal(inspection.sha256, outcome.packSha256);
  }
});

/* ------------------------------------------------------------------ */
/* Pure rules                                                          */
/* ------------------------------------------------------------------ */

test("pack file names: v + 6–10 digits, the version only (1.0.72)", () => {
  const sha = "a".repeat(64);
  assert.deepEqual(parsePackName("v000001.rdpack"), { version: 1 });
  assert.deepEqual(parsePackName(`v${MAX_CONTENT_VERSION}.rdpack`), { version: MAX_CONTENT_VERSION });
  for (const bad of ["v1.rdpack", "v000000.rdpack", "v2147483648.rdpack", "v0000001.rdpack", `v000001-${sha}.rdpack`, "pack.rdpack"]) {
    assert.equal(parsePackName(bad), null, bad);
  }
});

test("decideUpdate: the catalog version against the installed one — download, update, up to date, no rollback", () => {
  const entry = (packageVersion: number): CatalogEntry => ({
    kind: "song",
    songId: "quiet-step",
    language: "en",
    packageVersion,
  });
  const installed = { version: 2 };
  assert.equal(decideUpdate(entry(2), null).action, "download");
  assert.equal(decideUpdate(entry(3), installed).action, "update");
  assert.equal(decideUpdate(entry(2), installed).action, "up-to-date");
  assert.equal(decideUpdate(entry(1), installed).action, "refuse");
  assert.equal(decideUpdate(entry(0), null).action, "refuse");
  assert.equal(decideUpdate(entry(MAX_CONTENT_VERSION + 1), installed).action, "refuse");
  assert.equal(decideUpdate({ ...entry(3), packageVersion: null as unknown as number }, installed).action, "refuse");
});

/* ------------------------------------------------------------------ */
/* The committed Android acceptance packs                               */
/* ------------------------------------------------------------------ */

interface IndexPack {
  file: string;
  kind: "song" | "reetalk" | null;
  contentId: string;
  language: string;
  categoryId?: string;
  version: number | null;
  sha256: string;
  sizeBytes: number;
  cover: boolean;
  entries: string[];
  installable: boolean;
}
interface IndexCase {
  id: string;
  installed: { file: string; version: number; sha256: string } | null;
  catalog: CatalogEntry;
  file: string | null;
  expect: "install" | "reject" | "refuse" | "no-action";
  button: "download" | "update" | "none";
}
const index = JSON.parse(fs.readFileSync(path.join(androidPacks, "index.json"), "utf8")) as {
  packs: IndexPack[];
  cases: IndexCase[];
};

test("contracts/fixtures/android-packs: every pack matches index.json", () => {
  const onDisk = new Set<string>();
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      // reeview/ has its own index.json (tests/reeview-fixtures.test.ts).
      if (entry.isDirectory()) {
        if (path.relative(androidPacks, full) !== "reeview") walk(full);
      }
      else if (entry.name.endsWith(".rdpack")) onDisk.add(path.relative(androidPacks, full).split(path.sep).join("/"));
    }
  };
  walk(androidPacks);
  assert.deepEqual([...onDisk].sort(), index.packs.map((pack) => pack.file).sort(), "index.json lists exactly the packs on disk");

  for (const pack of index.packs) {
    const bytes = fs.readFileSync(path.join(androidPacks, pack.file));
    const inspection = inspectPack(bytes, aesKey(), { fileName: pack.file });
    assert.equal(inspection.ok, pack.installable, `${pack.file}: ${inspection.problems.join("; ")}`);
    assert.equal(inspection.sha256, pack.sha256, pack.file);
    assert.equal(inspection.sizeBytes, pack.sizeBytes, pack.file);
    assert.equal(inspection.version, pack.version, pack.file);
    assert.equal(inspection.kind, pack.kind, pack.file);
    if (pack.installable) {
      assert.equal(inspection.hasCover, pack.cover, pack.file);
      assert.deepEqual(inspection.entries, pack.entries, pack.file);
    }
  }
  // The valid set covers a cover-less ReeTalk v1 and a ReeTalk v2 with a cover.
  const talks = index.packs.filter((pack) => pack.kind === "reetalk" && pack.installable && pack.file.startsWith("reetalk/"));
  assert.deepEqual(talks.map((pack) => [pack.version, pack.cover]), [[1, false], [2, true]]);
  assert.ok(talks.every((pack) => pack.contentId === "en-t01-s01" && pack.language === "en"));
  // 1.0.35: the simple-name copies are byte-identical to the versioned packs.
  const simple = index.packs.filter((pack) => pack.file.startsWith("simple/"));
  assert.equal(simple.length, 4);
  for (const pack of simple) {
    assert.equal(path.posix.basename(pack.file), "01.rdpack");
    assert.ok(index.packs.some((other) => other.file !== pack.file && !other.file.startsWith("simple/") && other.sha256 === pack.sha256));
  }
});

test("contracts/fixtures/android-packs: every acceptance case gives the stated outcome", () => {
  assert.ok(index.cases.length >= 31); // 1.0.72: the four hash cases are gone (no hash anywhere).
  assert.ok(index.cases.every((item) => "packageUrl" in item.catalog), "every catalog record carries its link");
  for (const item of index.cases) {
    const decision = decideUpdate(item.catalog, item.installed);
    const button = decision.action === "download" ? "download" : decision.action === "update" ? "update" : "none";
    assert.equal(button, item.button, `${item.id}: button`);
    if (item.expect === "refuse") {
      assert.equal(decision.action, "refuse", item.id);
      continue;
    }
    if (item.expect === "no-action") {
      assert.equal(decision.action, "up-to-date", item.id);
      continue;
    }
    assert.ok(item.file, item.id);
    const inspection = inspectPack(fs.readFileSync(path.join(androidPacks, item.file)), aesKey(), { fileName: item.file });
    const problems = checkAgainstCatalog(inspection, item.catalog);
    if (item.expect === "install") assert.deepEqual(problems, [], item.id);
    else assert.ok(problems.length > 0, `${item.id} must be rejected`);
  }
});
