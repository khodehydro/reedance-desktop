import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { getAesKey } from "../src/main/keys";
import { checkAgainstCatalog, inspectPack, type CatalogEntry } from "../src/main/packCheck";

const repo = path.join(__dirname, "..");
process.env.REEDANCE_CONTRACTS_DIR ??= path.join(repo, "contracts");
const root = path.join(repo, "contracts", "fixtures", "access-packs");

interface PackRecord {
  path: string;
  kind: "song" | "reetalk";
  contentId: string;
  version: number;
  sha256: string;
  sizeBytes: number;
  ok: boolean;
  access: "free" | "premium" | null;
  problems: string[];
}
const index = JSON.parse(fs.readFileSync(path.join(root, "index.json"), "utf8")) as {
  packs: Record<string, PackRecord>;
  cases: { name: string; pack: string; catalogAccess: string | null; expect: "install" | "refuse"; enforcedTier: "free" | "premium" | null }[];
};

test("every committed access pack still inspects as recorded", () => {
  const key = getAesKey("enc-main");
  for (const [name, record] of Object.entries(index.packs)) {
    const inspection = inspectPack(fs.readFileSync(path.join(root, record.path)), key, { fileName: path.basename(record.path) });
    assert.equal(inspection.ok, record.ok, `${name}: ${inspection.problems.join("; ")}`);
    assert.equal(inspection.sha256, record.sha256, name);
    assert.deepEqual(inspection.access, record.access, name);
    if (!record.ok) assert.match(inspection.problems.join(" "), /access/, `${name} is refused because of access`);
  }
  assert.equal(index.packs.songPremium.access, "premium");
  assert.equal(index.packs.songFree.access, "free");
  assert.equal(index.packs.talkPremium.access, "premium");
  assert.equal(index.packs.missing.access, null);
  assert.equal(index.packs.missing.ok, false);
});

test("catalog cases: verdict and the tier the app enforces", () => {
  const key = getAesKey("enc-main");
  for (const item of index.cases) {
    const record = index.packs[item.pack];
    const inspection = inspectPack(fs.readFileSync(path.join(root, record.path)), key, { fileName: path.basename(record.path) });
    const entry: CatalogEntry = {
      kind: record.kind,
      ...(record.kind === "song" ? { songId: record.contentId } : { dialogueId: record.contentId, categoryId: inspection.categoryId }),
      language: "en",
      packageVersion: record.version,
      packageSha256: record.sha256,
      packageSizeBytes: record.sizeBytes,
      ...(item.catalogAccess !== null ? { access: item.catalogAccess } : {}),
    };
    const problems = checkAgainstCatalog(inspection, entry);
    assert.equal(problems.length === 0 ? "install" : "refuse", item.expect, `${item.name}: ${problems.join("; ")}`);
    // The pack is the only source of the tier once installed.
    const enforced = problems.length === 0 ? inspection.access : null;
    assert.equal(enforced, item.enforcedTier, item.name);
  }
});
