/**
 * Fetch the pinned ffmpeg for the installer (Studio 1.0.52).
 *
 *   node scripts/fetch-ffmpeg.mjs [--out vendor/ffmpeg]
 *
 * Downloads Gyan Doshi's Windows x64 "essentials" build of the pinned release
 * (static, GPL, includes libx264 and the native AAC encoder), checks the
 * SHA-256 that GitHub publishes for that asset, and extracts only ffmpeg.exe
 * and the licence into `vendor/ffmpeg`, which electron-builder ships as
 * `resources/ffmpeg`. ReeView uses it to read films in any format and cut the
 * card clips (src/main/ffmpeg.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

export const FFMPEG_BUILD = "9.1";
const ASSET = {
  name: `ffmpeg-${FFMPEG_BUILD}-essentials_build.zip`,
  sha256: "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd",
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const out = path.resolve(root, option("--out", "vendor/ffmpeg"));

const url = `https://github.com/GyanD/codexffmpeg/releases/download/${FFMPEG_BUILD}/${ASSET.name}`;
console.log(`downloading ${url}`);
const response = await fetch(url, { redirect: "follow" });
if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
const zip = new Uint8Array(await response.arrayBuffer());
const digest = createHash("sha256").update(zip).digest("hex");
if (digest !== ASSET.sha256) throw new Error(`sha256 mismatch for ${ASSET.name}: ${digest}`);
console.log(`sha256 ok (${zip.length} bytes)`);

// Only ffmpeg.exe and the licence (ffprobe/ffplay and the docs are not needed).
const wanted = (name) => /(^|\/)bin\/ffmpeg\.exe$/i.test(name) || /(^|\/)LICENSE(\.txt)?$/i.test(name) || /(^|\/)README\.txt$/i.test(name);
const files = unzipSync(zip, { filter: (file) => wanted(file.name) });
const names = Object.keys(files);
const exe = names.find((name) => /(^|\/)bin\/ffmpeg\.exe$/i.test(name));
if (!exe) throw new Error(`bin/ffmpeg.exe not found in ${ASSET.name}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "ffmpeg.exe"), files[exe]);
for (const name of names) {
  if (name === exe) continue;
  writeFileSync(path.join(out, path.posix.basename(name)), files[name]);
}
writeFileSync(path.join(out, "BUILD.txt"), `ffmpeg ${FFMPEG_BUILD} essentials (gyan.dev, ${ASSET.name}, sha256 ${ASSET.sha256})\n`);
console.log(`extracted ffmpeg.exe (${files[exe].length} bytes) and ${names.length - 1} licence files into ${path.relative(root, out)}`);
