#!/usr/bin/env node
/**
 * A stand-in for spotDL in tests/song-download.test.ts: same command line, same log lines
 * (`--log-format @@%(levelname)s@@%(message)s`, `--simple-tui`), same errors file. What it does is
 * chosen by the query:
 *   OKTRACK / "Good Artist - Good Song"  one song (the bytes of FAKE_SPOTDL_AUDIO)
 *   PLAYLIST                            three songs, the third not found
 *   NETFAIL                             YouTube Music unreachable at start-up (rich traceback, exit 1)
 *   BOTCHECK                            the song fails on YouTube's bot check
 *   HANG                                starts a grandchild and waits forever (for "stop")
 *   PERSIAN                             one song with a Persian name (every message as Python's ascii())
 * FAKE_SPOTDL_LOG (optional) receives the argv and the parts of the environment the app sets.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("4.6.0");
  process.exit(0);
}

const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
/** Python's ascii(): what `--log-format @@%(levelname)s@@%(message)a` writes. */
function pyAscii(text) {
  const quote = text.includes("'") && !text.includes('"') ? '"' : "'";
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0);
    if (char === "\\" || char === quote) out += `\\${char}`;
    else if (char === "\n") out += "\\n";
    else if (char === "\r") out += "\\r";
    else if (char === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0xff)) out += `\\x${code.toString(16).padStart(2, "0")}`;
    else if (code > 0xffff) out += `\\U${code.toString(16).padStart(8, "0")}`;
    else if (code > 0xff) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else out += char;
  }
  return `${quote}${out}${quote}`;
}
const log = (level, message) => process.stdout.write(`@@${level}@@${pyAscii(message)}\n`);
const output = option("--output");
const errorsFile = option("--save-errors");
const query = args[1];
const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";

if (process.env.FAKE_SPOTDL_LOG) {
  fs.writeFileSync(
    process.env.FAKE_SPOTDL_LOG,
    JSON.stringify({
      args,
      path: process.env[pathKey],
      pythonioencoding: process.env.PYTHONIOENCODING,
      columns: process.env.COLUMNS,
      httpsProxy: process.env.HTTPS_PROXY ?? null,
    }),
  );
}

const ext = path.extname(process.env.FAKE_SPOTDL_AUDIO ?? "x.m4a").slice(1) || option("--format");
function save(artist, title) {
  const target = output.replace("{artists}", artist).replace("{title}", title).replace("{output-ext}", ext);
  fs.writeFileSync(target, fs.readFileSync(process.env.FAKE_SPOTDL_AUDIO));
}
function song(artist, title, url) {
  const name = `${artist} - ${title}`;
  for (const stage of ["Searching for song", "Getting audio meta", "Downloading", "Embedding metadata"]) log("INFO", `${name}: ${stage}`);
  save(artist, title);
  log("INFO", `${name}: Done`);
  log("INFO", `Downloaded "${name}": ${url}`);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

log("INFO", `Processing query: ${query}`);

if (query.includes("NETFAIL")) {
  process.stdout.write("╭─────────────── Traceback (most recent call last) ────────────────╮\n");
  process.stdout.write("│ /site-packages/urllib3/connectionpool.py:470 in _make_request     │\n");
  process.stdout.write("╰───────────────────────────────────────────────────────────────────╯\n");
  process.stdout.write(
    "SSLError: HTTPSConnectionPool(host='music.youtube.com', port=443): Max retries exceeded with url: / (Caused by SSLError(SSLZeroReturnError(6, 'TLS/SSL connection has been closed (EOF)')))\n",
  );
  process.exit(1);
}

if (query.includes("HANG")) {
  const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  if (process.env.FAKE_SPOTDL_PIDS) fs.writeFileSync(process.env.FAKE_SPOTDL_PIDS, JSON.stringify({ child: process.pid, grandchild: grandchild.pid }));
  log("INFO", "Hang - Forever: Searching for song");
  setInterval(() => {}, 1000);
} else if (query.includes("PLAYLIST")) {
  log("INFO", "Found 3 songs in Test List (Playlist)");
  song("A", "One", "https://music.youtube.com/watch?v=aaaaaaaaaaa");
  log("INFO", "1/3 complete");
  await sleep(30);
  song("B", "Two", "https://music.youtube.com/watch?v=bbbbbbbbbbb");
  log("INFO", "2/3 complete");
  log("INFO", "C - Three: Error");
  log("ERROR", "LookupError: No results found for song: C - Three");
  log("INFO", "3/3 complete");
  fs.appendFileSync(
    errorsFile,
    "2026-11-25-10-00-00\nhttps://open.spotify.com/track/3333333333333333333333 - LookupError: No results found for song: C - Three\n",
  );
  log("ERROR", "https://open.spotify.com/track/3333333333333333333333 - LookupError: No results found for song: C - Three");
  log("INFO", `Saved errors to ${errorsFile}`);
} else if (query.includes("BOTCHECK")) {
  // As spotDL 4.6.0 does: the yt-dlp reason only at DEBUG (with rich's columns), then the generic error.
  process.stdout.write(
    `[10:00:00] DEBUG    @@DEBUG@@${pyAscii("ERROR: [youtube] ccccccccccc: Sign in to confirm you’re not a bot. Use --cookies")}${" ".repeat(30)}base.py:408\n`,
  );
  log("INFO", "Bot - Check: Error");
  log("ERROR", "AudioProviderError: YT-DLP download error - https://music.youtube.com/watch?v=ccccccccccc");
  fs.appendFileSync(
    errorsFile,
    "2026-11-25-10-00-00\nhttps://open.spotify.com/track/4444444444444444444444 - AudioProviderError: YT-DLP download error - https://music.youtube.com/watch?v=ccccccccccc\n",
  );
} else if (query.includes("PERSIAN")) {
  song("محسن چاوشی", "امیر بی گزند", "https://music.youtube.com/watch?v=eeeeeeeeeee");
  log("INFO", "1/1 complete");
} else {
  song("Good Artist", "Good Song", "https://music.youtube.com/watch?v=ddddddddddd");
  log("INFO", "1/1 complete");
}
