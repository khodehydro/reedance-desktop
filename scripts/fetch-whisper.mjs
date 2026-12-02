/**
 * Fetch the pinned whisper.cpp engine for the installer (Studio 1.0.16).
 *
 *   node scripts/fetch-whisper.mjs [--variant cpu|blas] [--out vendor/whisper]
 *
 * Downloads the official Windows x64 build of the pinned release, checks the
 * SHA-256 published by GitHub for that asset, and extracts whisper-cli.exe
 * with its DLLs (flattened) into `vendor/whisper`, which electron-builder
 * ships as `resources/whisper`. The upstream licence is copied next to it.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

export const WHISPER_BUILD = "b5907";
const ASSETS = {
  cpu: { name: "whisper-bin-x64.zip", sha256: "ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b" },
  blas: { name: "whisper-blas-bin-x64.zip", sha256: "98a4691eb23a3a2afe91b0773bea5b2b4bcd5e7432a49e588724e84268711f11" },
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const variant = option("--variant", "blas");
const out = path.resolve(root, option("--out", "vendor/whisper"));
const asset = ASSETS[variant];
if (!asset) throw new Error(`unknown variant ${variant}`);

const url = `https://github.com/ggml-org/whisper.cpp/releases/download/${WHISPER_BUILD}/${asset.name}`;
console.log(`downloading ${url}`);
const response = await fetch(url, { redirect: "follow" });
if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
const zip = new Uint8Array(await response.arrayBuffer());
const digest = createHash("sha256").update(zip).digest("hex");
if (digest !== asset.sha256) throw new Error(`sha256 mismatch for ${asset.name}: ${digest}`);
console.log(`sha256 ok (${zip.length} bytes)`);

const files = unzipSync(zip);
const names = Object.keys(files);
const cli = names.find((name) => /(^|\/)whisper-cli\.exe$/i.test(name));
if (!cli) throw new Error(`whisper-cli.exe not found in ${asset.name}: ${names.join(", ")}`);
const dir = cli.includes("/") ? cli.slice(0, cli.lastIndexOf("/") + 1) : "";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let count = 0;
for (const name of names) {
  if (!name.startsWith(dir) || name.endsWith("/")) continue;
  const rest = name.slice(dir.length);
  if (rest.includes("/")) continue;
  // Only the CLI and the libraries it loads; the other demo programs are not needed.
  if (!/\.dll$/i.test(rest) && rest.toLowerCase() !== "whisper-cli.exe") continue;
  writeFileSync(path.join(out, rest), files[name]);
  count += 1;
}
const licence = names.find((name) => /(^|\/)LICENSE(\.txt)?$/i.test(name));
const licenceText = licence
  ? files[licence]
  : new TextEncoder().encode("whisper.cpp — MIT License — Copyright (c) 2023-2026 The ggml authors\nhttps://github.com/ggml-org/whisper.cpp/blob/master/LICENSE\n");
writeFileSync(path.join(out, "LICENSE-whisper.cpp.txt"), licenceText);
writeFileSync(path.join(out, "BUILD.txt"), `whisper.cpp ${WHISPER_BUILD} (${asset.name}, sha256 ${asset.sha256})\n`);
console.log(`extracted ${count} files from ${dir || "/"} into ${path.relative(root, out)}`);
