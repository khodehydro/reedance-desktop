/**
 * Media offload cases (1.0.60) for docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md.
 *
 *   npm run fixture:media
 *
 * writes `contracts/fixtures/media-offload/index.json` from packs that are
 * already committed (contracts/fixtures/android-packs/, its reeview/ folder)
 * and two lesson fixtures (class, voices). No new pack is built, so the output
 * is the same on every run.
 *
 *   packs     every entry of each real pack with its size: what is kept
 *             (content JSON, cover) and what the user can remove (group, path,
 *             sha256 declared by the JSON, bytes)
 *   lessons   removable groups of the class / voices lesson fixtures
 *   update    catalog record + installed state (mediaRemoved) → decideUpdate
 *   restore   installed state + downloaded pack → planMediaRestore
 *   features  removed groups → offlineFeatures
 *
 * tests/media-offload.test.ts recomputes everything and compares.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const repo = path.join(__dirname, "..");
process.env.REEDANCE_CONTRACTS_DIR ??= path.join(repo, "contracts");
const fixtures = path.join(repo, "contracts", "fixtures");
const out = path.join(fixtures, "media-offload");

async function main(): Promise<void> {
  const { buildMediaOffloadIndex } = await import("../src/main/mediaOffloadFixtures");
  const index = buildMediaOffloadIndex(fixtures);
  fs.mkdirSync(out, { recursive: true });
  const text = `${JSON.stringify(index, null, 2)}\n`;
  fs.writeFileSync(path.join(out, "index.json"), text);
  const digest = crypto.createHash("sha256").update(text).digest("hex").slice(0, 12);
  console.log(
    `wrote contracts/fixtures/media-offload/index.json: ${index.packs.length} packs, ${index.update.length} update, ${index.restore.length} restore, ${index.features.length} feature cases (${digest})`,
  );
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
