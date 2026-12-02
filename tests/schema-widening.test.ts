import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import type { DraftContent } from "../src/shared/types";

/**
 * The studio must keep validating with an older vendored contract (e.g. the
 * Android 0.1.3 copy that pins `^(?:en|es|ko|tr)`): every language alternation
 * in a pattern and every language enum is widened in memory. This file runs in
 * its own process so the schema cache sees the old copy.
 */
const repo = path.join(__dirname, "..");
const oldContracts = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-old-contracts-"));
for (const name of fs.readdirSync(path.join(repo, "contracts"))) {
  const source = path.join(repo, "contracts", name);
  if (!name.endsWith(".json") || !fs.statSync(source).isFile()) continue;
  const text = fs
    .readFileSync(source, "utf8")
    .replaceAll("^(?:en|es|ko|tr|de|fr|ru)", "^(?:en|es|ko|tr)")
    .replaceAll('["en", "es", "ko", "tr", "de", "fr", "ru"]', '["en", "es", "ko", "tr"]');
  fs.writeFileSync(path.join(oldContracts, name), text);
}
process.env.REEDANCE_CONTRACTS_DIR = oldContracts;

after(() => fs.rmSync(oldContracts, { recursive: true, force: true }));

test("a ru draft validates against an en/es/ko/tr contract copy (widened in memory)", async () => {
  assert.ok(fs.readFileSync(path.join(oldContracts, "lesson.schema.json"), "utf8").includes("^(?:en|es|ko|tr):"));
  const { validateDraftStructure } = await import("../src/main/validation");
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "quiet-step.rddraft.json"), "utf8")) as DraftContent;
  const text = JSON.stringify(draft).replaceAll('"en:', '"ru:');
  const ru = JSON.parse(text) as DraftContent;
  ru.targetLanguage = "ru";
  ru.locale = "ru-RU";
  assert.deepEqual(validateDraftStructure(ru), []);

  const bad = JSON.parse(text) as DraftContent;
  bad.targetLanguage = "ru";
  bad.locale = "xx-RU";
  assert.ok(validateDraftStructure(bad).some((issue) => issue.path.includes("locale")), "the locale pattern is still enforced");
});
