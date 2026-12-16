#!/usr/bin/env node
/**
 * A stand-in for yt-dlp in tests/song-download.test.ts: the app's command line (ytdlpArgs /
 * ytdlpPlaylistArgs), the `--progress-template` lines, `<base>.info.json`, `<base>.jpg` and the audio as
 * `<base>.<--audio-format>` (the bytes of FAKE_YTDLP_AUDIO). What it does is chosen by the video id:
 *   botbotbotbo   YouTube's bot check (ERROR line, exit 1)
 *   hanghanghan   starts a grandchild and waits forever (for "stop"); FAKE_YTDLP_PIDS gets the pids
 *   ytdirect001   a video titled "Kiosk - Dele Bandi (Official Music Video)" by the channel "Kiosk"
 *   persianvid1   a video titled «محسن چاوشی - امیر بی گزند (Official Video)»
 *   anything else a plain song
 * FAKE_YTDLP_SLOW spaces the progress lines 250 ms apart (the app shows at most five updates a second).
 * A playlist link (`--flat-playlist`) lists three ids. FAKE_YTDLP_LOG (optional) gets one JSON line per run.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";

const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("2026.12.12");
  process.exit(0);
}
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const url = args[0];
if (process.env.FAKE_YTDLP_LOG) fs.appendFileSync(process.env.FAKE_YTDLP_LOG, `${JSON.stringify({ args, httpsProxy: process.env.HTTPS_PROXY ?? null })}\n`);

if (args.includes("--flat-playlist")) {
  for (const id of ["plistsong01", "plistsong02", "plistsong03"]) console.log(id);
  process.exit(0);
}

const id = /[?&]v=([\w-]{11})/.exec(url)?.[1] ?? "unknownvide";
const template = option("-o");
const base = template.replace(/\.%\(ext\)s$/, "");
const format = option("--audio-format");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (id === "botbotbotbo") {
  console.error(`ERROR: [youtube] ${id}: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.`);
  process.exit(1);
}
if (id === "hanghanghan") {
  const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  if (process.env.FAKE_YTDLP_PIDS) fs.writeFileSync(process.env.FAKE_YTDLP_PIDS, JSON.stringify({ child: process.pid, grandchild: grandchild.pid }));
  console.log("@@DL@@1024@@NA@@4000000@@50000.5");
  setInterval(() => {}, 1000);
} else {
  const info =
    id === "ytdirect001"
      ? { id, title: "Kiosk - Dele Bandi (Official Music Video)", uploader: "Kiosk", duration: 245, upload_date: "20230101" }
      : id === "persianvid1"
        ? { id, title: "محسن چاوشی - امیر بی گزند (Official Video)", uploader: "Mohsen Chavoshi", duration: 230 }
        : { id, title: `Song ${id}`, uploader: `Channel ${id}`, duration: 200 };
  fs.writeFileSync(`${base}.info.json`, JSON.stringify({ ...info, webpage_url: `https://www.youtube.com/watch?v=${id}` }), "utf8");
  if (process.env.FAKE_YTDLP_THUMB) fs.copyFileSync(process.env.FAKE_YTDLP_THUMB, `${base}.jpg`);
  const total = 4_000_000;
  for (const done of [0, 1_000_000, 2_500_000, total]) {
    console.log(`@@DL@@${done}@@${total}@@NA@@${done ? 1_250_000.5 : "NA"}`);
    await sleep(process.env.FAKE_YTDLP_SLOW ? 250 : 10);
  }
  console.log("@@PP@@FFmpegExtractAudio@@started");
  fs.copyFileSync(process.env.FAKE_YTDLP_AUDIO, `${base}.${format}`);
  console.log("@@PP@@FFmpegExtractAudio@@finished");
}
