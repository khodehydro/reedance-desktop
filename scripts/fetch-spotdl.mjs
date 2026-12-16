/**
 * Fetch the pinned song downloader for both installers (Studio 1.0.64; yt-dlp since 1.0.65).
 *
 *   node scripts/fetch-spotdl.mjs [--out vendor/spotdl]
 *
 * Three programs, each checked against the SHA-256 that GitHub publishes for the release asset:
 *  - yt-dlp (Unlicense, github.com/yt-dlp/yt-dlp): the official Windows executable, which carries
 *    yt-dlp-ejs (YouTube's player challenges, solved with Deno). It downloads every song. YouTube changes
 *    often and yt-dlp follows within days — the app fetches its newest release once a day; this pin is
 *    only what a fresh installation starts with.
 *  - spotDL (MIT, github.com/spotDL/spotify-downloader): the official Windows executable. It only finds
 *    the songs (`save --preload`: Spotify's data + the YouTube Music address). It does not download: its
 *    executable freezes the yt-dlp of its release day, too old for YouTube a few weeks later — slow
 *    (throttled) or refused downloads, which is why 1.0.65 hands the download to the current yt-dlp.
 *  - Deno (MIT, github.com/denoland/deno): the JavaScript runtime yt-dlp needs for YouTube
 *    (`--js-runtimes deno:<path>`); the app also puts this folder first on the engines' PATH.
 * ffmpeg comes from scripts/fetch-ffmpeg.mjs (resources/ffmpeg).
 *
 * electron-builder ships `vendor/spotdl` as `resources/spotdl` (src/main/songDownload.ts).
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";

export const YTDLP_VERSION = "2026.12.12";
export const SPOTDL_VERSION = "4.6.0";
export const DENO_VERSION = "2.9.9";
const SPOTDL = {
  name: `spotdl-${SPOTDL_VERSION}-win32.exe`,
  bytes: 46_939_120,
  sha256: "e674030c3337cd74120a3a086887ce1a5195765cfc17e1971a2807e0a398b505",
  url: `https://github.com/spotDL/spotify-downloader/releases/download/v${SPOTDL_VERSION}/spotdl-${SPOTDL_VERSION}-win32.exe`,
};
const YTDLP = {
  name: "yt-dlp.exe",
  bytes: 23_676_803,
  sha256: "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
  url: `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp.exe`,
};
const DENO = {
  name: "deno-x86_64-pc-windows-msvc.zip",
  bytes: 44_360_302,
  sha256: "efdeb5d780faba02b4af2dddaaae6b360c188f97f0e43774df56e0240b7aeade",
  url: `https://github.com/denoland/deno/releases/download/v${DENO_VERSION}/deno-x86_64-pc-windows-msvc.zip`,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const out = path.resolve(root, option("--out", "vendor/spotdl"));

async function fetchChecked(asset) {
  console.log(`downloading ${asset.url}`);
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(asset.url, { redirect: "follow" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (bytes.length !== asset.bytes || digest !== asset.sha256) throw new Error(`sha256/size mismatch for ${asset.name}: ${digest} (${bytes.length} bytes)`);
      console.log(`sha256 ok: ${asset.name} (${bytes.length} bytes)`);
      return bytes;
    } catch (error) {
      lastError = error;
      if (/mismatch/.test(String(error))) break;
      console.log(`attempt ${attempt} failed: ${error.message}`);
    }
  }
  throw new Error(`download failed: ${asset.name}: ${lastError?.message ?? lastError}`);
}

const ytdlp = await fetchChecked(YTDLP);
const spotdl = await fetchChecked(SPOTDL);
const denoZip = await fetchChecked(DENO);
const files = unzipSync(denoZip, { filter: (file) => /(^|\/)deno\.exe$/i.test(file.name) });
const denoName = Object.keys(files)[0];
if (!denoName) throw new Error(`deno.exe not found in ${DENO.name}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "yt-dlp.exe"), ytdlp);
writeFileSync(path.join(out, "spotdl.exe"), spotdl);
writeFileSync(path.join(out, "deno.exe"), files[denoName]);
writeFileSync(
  path.join(out, "BUILD.json"),
  `${JSON.stringify(
    {
      ytdlp: YTDLP_VERSION,
      spotdl: SPOTDL_VERSION,
      deno: DENO_VERSION,
      assets: [
        { file: "yt-dlp.exe", from: YTDLP.url, sha256: YTDLP.sha256 },
        { file: "spotdl.exe", from: SPOTDL.url, sha256: SPOTDL.sha256 },
        { file: "deno.exe", from: DENO.url, zipSha256: DENO.sha256, sha256: createHash("sha256").update(files[denoName]).digest("hex") },
      ],
    },
    null,
    2,
  )}\n`,
);
writeFileSync(
  path.join(out, "NOTICE.txt"),
  [
    `yt-dlp ${YTDLP_VERSION} — The Unlicense (public domain) — https://github.com/yt-dlp/yt-dlp (its Windows build bundles third-party components listed in THIRD_PARTY_LICENSES.txt of the release).`,
    `spotDL ${SPOTDL_VERSION} — MIT License — https://github.com/spotDL/spotify-downloader (LICENSE in the repository).`,
    `Deno ${DENO_VERSION} — MIT License — https://github.com/denoland/deno (LICENSE.md in the repository).`,
    "Downloaded music is for personal language learning; respect the rights of the songs' owners.",
    "",
  ].join("\n"),
);
console.log(
  `yt-dlp.exe (${ytdlp.length} bytes), spotdl.exe (${spotdl.length} bytes) and deno.exe (${files[denoName].length} bytes) are in ${path.relative(root, out)}`,
);
