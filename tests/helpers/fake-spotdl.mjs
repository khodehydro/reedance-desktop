#!/usr/bin/env node
/**
 * A stand-in for spotDL in tests/song-download.test.ts: `save <queries…> --save-file <f> --preload`, the
 * same log lines (`--log-format @@%(levelname)s@@%(message)a`, `--simple-tui`) and the same save file
 * (UTF-8 JSON, one entry per song, null for a song without a match). What it does is chosen by the query:
 *   OKTRACK / anything else  "Good Artist - Good Song"          → ddddddddddd
 *   PLAYLIST                 three songs, the third without a match (A - One, B - Two)
 *   NETFAIL                  YouTube Music unreachable at start-up (rich traceback, exit 1)
 *   BOTCHECK                 a song whose download hits YouTube's bot check → botbotbotbo
 *   HANG                     a song whose download never ends → hanghanghan
 *   PERSIAN                  «محسن چاوشی - امیر بی گزند» (every message as Python's ascii()) → eeeeeeeeeee
 * FAKE_SPOTDL_LOG (optional) receives the argv and the parts of the environment the app sets.
 */
import fs from "node:fs";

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
const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";

if (args[0] !== "save" || !args.includes("--preload")) {
  log("ERROR", `unexpected command line: ${args.join(" ")}`);
  process.exit(2);
}
const saveFile = option("--save-file");
const queries = [];
for (const arg of args.slice(1)) {
  if (arg.startsWith("--")) break;
  queries.push(arg);
}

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

let number = 0;
function song(artists, name, id, extra = {}) {
  number += 1;
  const display = `${artists.join(", ")} - ${name}`;
  const url = `https://music.youtube.com/watch?v=${id}`;
  log("INFO", `Found url for ${display}: ${url}`);
  return {
    name,
    artists,
    artist: artists[0],
    genres: ["pop"],
    disc_number: 1,
    disc_count: 1,
    album_name: `${name} (Single)`,
    album_artist: artists[0],
    duration: 201,
    year: 2024,
    date: "2024-03-01",
    track_number: 1,
    tracks_count: 1,
    song_id: `song${number}`.padEnd(22, "0"),
    explicit: false,
    publisher: "Test Records",
    url: `https://open.spotify.com/track/${`song${number}`.padEnd(22, "0")}`,
    isrc: "TEST00000001",
    // Refused at once (nothing listens on port 9): the cover falls back to the video thumbnail.
    cover_url: "https://127.0.0.1:9/cover.jpg",
    copyright_text: "2024 Test Records",
    download_url: url,
    lyrics: null,
    popularity: 50,
    album_id: "album".padEnd(22, "0"),
    list_name: null,
    list_url: null,
    list_position: null,
    list_length: null,
    artist_id: "artist".padEnd(22, "0"),
    album_type: "single",
    ...extra,
  };
}

const saved = [];
for (const query of queries) {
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
  if (query.includes("PLAYLIST")) {
    log("INFO", "Found 3 songs in Test List (Playlist)");
    saved.push(song(["A"], "One", "aaaaaaaaaaa"), song(["B"], "Two", "bbbbbbbbbbb"));
    log("ERROR", "Could not find a match for C - Three");
    saved.push(null);
  } else if (query.includes("BOTCHECK")) saved.push(song(["Bot"], "Check", "botbotbotbo"));
  else if (query.includes("HANG")) saved.push(song(["Hang"], "Forever", "hanghanghan"));
  else if (query.includes("PERSIAN")) saved.push(song(["محسن چاوشی"], "امیر بی گزند", "eeeeeeeeeee", { genres: [] }));
  else saved.push(song(["Good Artist"], "Good Song", "ddddddddddd"));
}
fs.writeFileSync(saveFile, JSON.stringify(saved, null, 4), "utf8");
log("INFO", `Saved ${saved.length} song${saved.length > 1 ? "s" : ""} to ${saveFile}`);
