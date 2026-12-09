/**
 * Fetch the pinned stems.cpp vocal separator for the installer (Studio 1.0.37).
 *
 *   node scripts/fetch-stems.mjs [--out vendor/stems]
 *
 * Downloads the official Windows x64 "core" runtime of the pinned release
 * (stems-split.exe, stems.dll, the ggml core with one CPU backend per
 * instruction level, the Visual C++ runtime and the licences), checks the
 * SHA-256 that GitHub publishes for that asset, and extracts it into
 * `vendor/stems`, which electron-builder ships as `resources/stems`.
 * The model (Mel-Band RoFormer, 457 MB) is not shipped: the studio downloads
 * it once, on demand, and verifies its SHA-256 (src/shared/vocalSeparator.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

export const STEMS_BUILD = "v0.1.10";
const ASSET = {
  name: `stems-${STEMS_BUILD}-windows-x64-core.zip`,
  sha256: "c9035e11236725b55feb0eff0e276fc1a70bc1c695df35113922150b1f622071",
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const out = path.resolve(root, option("--out", "vendor/stems"));

const url = `https://github.com/betweentwomidnights/stems.cpp/releases/download/${STEMS_BUILD}/${ASSET.name}`;
console.log(`downloading ${url}`);
const response = await fetch(url, { redirect: "follow" });
if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
const zip = new Uint8Array(await response.arrayBuffer());
const digest = createHash("sha256").update(zip).digest("hex");
if (digest !== ASSET.sha256) throw new Error(`sha256 mismatch for ${ASSET.name}: ${digest}`);
console.log(`sha256 ok (${zip.length} bytes)`);

const files = unzipSync(zip);
const names = Object.keys(files);
const cli = names.find((name) => /(^|\/)stems-split\.exe$/i.test(name));
if (!cli) throw new Error(`stems-split.exe not found in ${ASSET.name}: ${names.join(", ")}`);
// The archive is flat at its root, but tolerate one wrapping folder.
const dir = cli.includes("/") ? cli.slice(0, cli.lastIndexOf("/") + 1) : "";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let count = 0;
for (const name of names) {
  if (!name.startsWith(dir) || name.endsWith("/")) continue;
  const rest = name.slice(dir.length);
  const base = rest.split("/").pop() ?? rest;
  // The HTTP server, the C header and import libraries are not needed by the studio.
  if (/^stems-server\.exe$/i.test(base) || /\.(h|lib|exp|pdb)$/i.test(base)) continue;
  const target = path.join(out, ...rest.split("/"));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, files[name]);
  count += 1;
}
writeFileSync(path.join(out, "BUILD.txt"), `stems.cpp ${STEMS_BUILD} (${ASSET.name}, sha256 ${ASSET.sha256})\n`);
console.log(`extracted ${count} files from ${dir || "/"} into ${path.relative(root, out)}`);
