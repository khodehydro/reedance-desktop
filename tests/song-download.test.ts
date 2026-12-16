import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { closeDatabase, openDatabase } from "../src/main/db";
import { findEmbeddedCover } from "../src/main/embeddedCover";
import { ffmpegBinary } from "../src/main/ffmpeg";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { readMedia } from "../src/main/projects";
import { importSongAudio } from "../src/main/songCover";
import { cancelDownload, downloaderStatus, runDownload, setDownloaderOptions, setSpotifySecret } from "../src/main/songDownload";
import {
  ProgressBoard,
  cleanProxy,
  compareVersions,
  decodePythonAscii,
  displayName,
  explainFailure,
  failureDetail,
  ffmpegSquareCoverArgs,
  ffmpegTagArgs,
  mergeDownloaderOptions,
  parseDownloadLink,
  parseDownloadLinks,
  parseSpotdlLine,
  parseYtdlpLine,
  pickWindowsAsset,
  projectSearchQuery,
  readDownloaderOptions,
  releasesApiUrl,
  safeFileBase,
  songFromYtInfo,
  songsFromSaveFile,
  spotdlEnv,
  spotdlSaveArgs,
  unmatchedSong,
  ytdlpArgs,
  ytdlpPlaylistArgs,
  DEFAULT_DOWNLOADER_OPTIONS,
  type DownloadProgress,
} from "../src/shared/songDownload";

/**
 * «دانلود آهنگ از لینک»: spotDL finds the songs (`save --preload`), the current yt-dlp downloads them,
 * ffmpeg writes the tags and the cover. The pure parts (links, command lines, the engines' output, song
 * data, tags, failures, engine updates) and whole runs against stand-in engines (tests/helpers/fake-*.mjs):
 * the files, the progress, the failures, stop, and the project import with the cover from the file — the
 * last one also with a real ffmpeg when there is one (REEDANCE_FFMPEG).
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const realFfmpeg = ffmpegBinary();
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-song-download-test-"));
process.env.REEDANCE_STUDIO_ROOT = path.join(workspace, "studio");
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const toolsDir = path.join(workspace, "tools");
fs.mkdirSync(path.join(toolsDir, "deno-bin"), { recursive: true });
const fakeDeno = path.join(toolsDir, "deno-bin", process.platform === "win32" ? "deno.exe" : "deno");
fs.writeFileSync(fakeDeno, "");
const fakeFfmpeg = path.join(repo, "tests", "helpers", "fake-ffmpeg.mjs");
const engineEnv = {
  REEDANCE_SPOTDL: path.join(repo, "tests", "helpers", "fake-spotdl.mjs"),
  REEDANCE_SPOTDL_VERSION: "4.6.0",
  REEDANCE_YTDLP: path.join(repo, "tests", "helpers", "fake-ytdlp.mjs"),
  REEDANCE_YTDLP_VERSION: "2026.12.12",
  REEDANCE_DENO: fakeDeno,
  REEDANCE_FFMPEG: fakeFfmpeg,
};
const savedEnv: Record<string, string | undefined> = {};

function png(seed: number, width = 32, height = 32): Buffer {
  const pixels = new Uint8Array(width * height * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * seed) & 0xff));
  return Buffer.from(encodePng({ width, height, data: pixels }));
}

/** What the stand-in yt-dlp "downloads" (the stand-in ffmpeg copies it as it is). */
const downloadedAudio = path.join(workspace, "downloaded.bin");
fs.writeFileSync(downloadedAudio, Buffer.from("not really audio, but always the same bytes"));

before(async () => {
  await openDatabase();
  for (const [key, value] of Object.entries(engineEnv)) {
    savedEnv[key] = process.env[key];
    process.env[key] = value;
  }
  process.env.FAKE_YTDLP_AUDIO = downloadedAudio;
});

after(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const key of ["FAKE_YTDLP_AUDIO", "FAKE_YTDLP_THUMB"]) delete process.env[key];
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/* ---------------------------------------------------------------- */
/* Links                                                             */
/* ---------------------------------------------------------------- */

test("links: Spotify (intl, ?si=, URI, album/playlist/artist, spotify.link) and every YouTube form", () => {
  const track = "4cOdK2wGLETKBW3PvgPWqT";
  assert.deepEqual(parseDownloadLink(`https://open.spotify.com/intl-de/track/${track}?si=abc123`), {
    kind: "spotify-track",
    query: `https://open.spotify.com/track/${track}`,
    single: true,
  });
  assert.deepEqual(parseDownloadLink(`open.spotify.com/track/${track}`), {
    kind: "spotify-track",
    query: `https://open.spotify.com/track/${track}`,
    single: true,
  });
  assert.deepEqual(parseDownloadLink(`spotify:track:${track}`), { kind: "spotify-track", query: `https://open.spotify.com/track/${track}`, single: true });
  assert.equal(parseDownloadLink(`https://open.spotify.com/album/${track}`).kind, "spotify-album");
  assert.equal(parseDownloadLink(`https://open.spotify.com/playlist/${track}?si=x`).single, false);
  assert.equal(parseDownloadLink(`https://open.spotify.com/artist/${track}`).kind, "spotify-artist");
  assert.deepEqual(parseDownloadLink("https://spotify.link/AbCdEf123"), { kind: "spotify-short", query: "https://spotify.link/AbCdEf123", single: false });
  assert.throws(() => parseDownloadLink("https://spoti.fi/3xyz"), /open\.spotify\.com/);
  assert.throws(() => parseDownloadLink(`https://open.spotify.com/episode/${track}`), /not a track/);

  const music = "https://music.youtube.com/watch?v=dQw4w9WgXcQ";
  for (const link of [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ&t=42s",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "youtu.be/dQw4w9WgXcQ?si=zzz",
    "https://youtube.com/shorts/dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=share",
  ]) {
    assert.deepEqual(parseDownloadLink(link), { kind: "youtube-track", query: music, single: true }, link);
  }
  assert.deepEqual(parseDownloadLink("https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"), {
    kind: "youtube-playlist",
    query: "https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG",
    single: false,
  });
  assert.throws(() => parseDownloadLink("https://www.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs"), /mixes/);
  assert.throws(() => parseDownloadLink("https://soundcloud.com/artist/song"), /only Spotify/);
  assert.throws(() => parseDownloadLink("ftp://open.spotify.com/track/x"), /only Spotify/);
  assert.throws(() => parseDownloadLink("   "), /paste a link/);
});

test("links: anything that is not a link is a search; several lines are checked one by one", () => {
  assert.deepEqual(parseDownloadLink("  AC/DC  -  Thunderstruck "), { kind: "search", query: "AC/DC - Thunderstruck", single: true });
  assert.deepEqual(parseDownloadLink("ابی - گل یخ"), { kind: "search", query: "ابی - گل یخ", single: true });
  assert.equal(projectSearchQuery("Hello", "Adele"), "Adele - Hello");
  assert.equal(projectSearchQuery("Hello", " "), "Hello");
  assert.equal(projectSearchQuery("", "Adele"), null);

  const links = parseDownloadLinks("\nhttps://youtu.be/dQw4w9WgXcQ\n\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ\nAdele - Hello\n");
  assert.equal(links.length, 2, "the same video twice is downloaded once");
  assert.throws(() => parseDownloadLinks("Adele - Hello\nhttps://soundcloud.com/a/b"), /^Error: line 2:/);
  assert.throws(() => parseDownloadLinks(Array.from({ length: 51 }, (_, index) => `Song ${index}`).join("\n")), /at most 50/);
  assert.throws(() => parseDownloadLinks("\n \n"), /at least one/);
});

/* ---------------------------------------------------------------- */
/* Options, command line, environment                                */
/* ---------------------------------------------------------------- */

test("options: proxies and Spotify IDs are checked; stored garbage falls back to the defaults", () => {
  assert.equal(cleanProxy(" socks5://127.0.0.1:10808/ "), "socks5://127.0.0.1:10808");
  assert.equal(cleanProxy("http://user:pass@proxy.local:8080"), "http://user:pass@proxy.local:8080");
  assert.equal(cleanProxy(""), "");
  assert.throws(() => cleanProxy("127.0.0.1:10808"), /proxy must look like/);
  const merged = mergeDownloaderOptions(DEFAULT_DOWNLOADER_OPTIONS, { format: "mp3", proxy: "http://127.0.0.1:10809", spotifyClientId: "a".repeat(32) });
  assert.equal(merged.format, "mp3");
  assert.throws(() => mergeDownloaderOptions(DEFAULT_DOWNLOADER_OPTIONS, { format: "wav" }), /m4a or mp3/);
  assert.throws(() => mergeDownloaderOptions(DEFAULT_DOWNLOADER_OPTIONS, { spotifyClientId: "x y" }), /client ID/);
  assert.deepEqual(readDownloaderOptions({ format: "flac", proxy: "nope", spotifyClientId: 7, folder: "D:\\Songs" }), {
    ...DEFAULT_DOWNLOADER_OPTIONS,
    folder: "D:\\Songs",
  });
  assert.deepEqual(readDownloaderOptions(null), DEFAULT_DOWNLOADER_OPTIONS);
});

test("spotDL's command line: save --preload (finds, never downloads); YouTube Music first; no lyric lookups; --proxy only for http IPv4", () => {
  const base = {
    queries: ["https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", "Adele - Hello"],
    saveFile: "C:\\job\\songs.spotdl",
    ffmpeg: "C:\\app\\ffmpeg.exe",
  };
  const args = spotdlSaveArgs(base);
  const value = (list: string[], name: string): string | undefined => list[list.indexOf(name) + 1];
  assert.deepEqual(args.slice(0, 5), ["save", base.queries[0], base.queries[1], "--save-file", base.saveFile]);
  assert.ok(args.includes("--preload"), "the YouTube Music address of each song, found now");
  assert.ok(!args.includes("download") && !args.includes("--output") && !args.includes("--format"));
  assert.deepEqual(args.slice(args.indexOf("--audio") + 1, args.indexOf("--audio") + 3), ["youtube-music", "youtube"]);
  assert.equal(value(args, "--lyrics"), "--ffmpeg", "--lyrics is given no provider");
  assert.equal(value(args, "--ffmpeg"), base.ffmpeg);
  assert.equal(value(args, "--log-format"), "@@%(levelname)s@@%(message)a", "messages as ASCII literals: safe in any Windows code page");
  assert.ok(args.includes("--simple-tui"));
  assert.ok(!args.includes("--proxy") && !args.includes("--use-official-api") && !args.includes("--cookie-file"));
  const own = spotdlSaveArgs({ ...base, proxy: "http://127.0.0.1:10809", cookieFile: "C:\\c.txt", spotify: { clientId: "id", clientSecret: "secret" } });
  assert.equal(value(own, "--proxy"), "http://127.0.0.1:10809");
  assert.equal(value(own, "--cookie-file"), "C:\\c.txt");
  assert.deepEqual(own.slice(own.indexOf("--use-official-api"), own.indexOf("--use-official-api") + 5), [
    "--use-official-api",
    "--client-id",
    "id",
    "--client-secret",
    "secret",
  ]);
  assert.ok(!spotdlSaveArgs({ ...base, proxy: "socks5://127.0.0.1:10808" }).includes("--proxy"), "socks goes through the environment only");
  assert.throws(() => spotdlSaveArgs({ ...base, queries: [] }), /nothing/);
});

test("yt-dlp's command line: M4A keeps YouTube's AAC, MP3 is 320k; four fragments at a time; Deno for the player challenges; machine-readable progress", () => {
  const input = {
    url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    outputTemplate: "C:\\job\\dl\\0.%(ext)s",
    format: "m4a" as const,
    ffmpegDir: "C:\\app\\ffmpeg",
  };
  const args = ytdlpArgs({ ...input, deno: "C:\\app\\spotdl\\deno.exe" });
  const value = (list: string[], name: string): string | undefined => list[list.indexOf(name) + 1];
  assert.equal(args[0], input.url);
  assert.equal(value(args, "-f"), "bestaudio[ext=m4a]/bestaudio/best");
  assert.equal(value(args, "--audio-format"), "m4a");
  assert.equal(value(args, "--audio-quality"), "0");
  assert.equal(value(args, "-o"), input.outputTemplate);
  assert.equal(value(args, "--concurrent-fragments"), "4");
  assert.equal(value(args, "--js-runtimes"), "deno:C:\\app\\spotdl\\deno.exe");
  assert.equal(value(args, "--ffmpeg-location"), input.ffmpegDir);
  assert.equal(value(args, "--encoding"), "utf-8");
  assert.equal(value(args, "--convert-thumbnails"), "jpg");
  assert.ok(["--no-playlist", "--write-info-json", "--write-thumbnail", "--newline", "--no-overwrites", "-x"].every((flag) => args.includes(flag)));
  const templates = args.flatMap((arg, index) => (args[index - 1] === "--progress-template" ? [arg] : []));
  assert.deepEqual(templates, [
    "download:@@DL@@%(progress.downloaded_bytes)s@@%(progress.total_bytes)s@@%(progress.total_bytes_estimate)s@@%(progress.speed)s",
    "postprocess:@@PP@@%(progress.postprocessor)s@@%(progress.status)s",
  ]);
  assert.ok(!args.includes("--proxy") && !args.includes("--cookies"));
  const mp3 = ytdlpArgs({ ...input, format: "mp3", proxy: "socks5://127.0.0.1:10808", cookieFile: "C:\\c.txt" });
  assert.equal(value(mp3, "-f"), "bestaudio/best");
  assert.equal(value(mp3, "--audio-quality"), "320K");
  assert.equal(value(mp3, "--proxy"), "socks5://127.0.0.1:10808", "yt-dlp takes any proxy itself");
  assert.equal(value(mp3, "--cookies"), "C:\\c.txt");
  assert.ok(!mp3.includes("--js-runtimes"));
  const list = ytdlpPlaylistArgs({ url: "https://music.youtube.com/playlist?list=PLx", deno: "C:\\d.exe" });
  assert.deepEqual(list.slice(0, 4), ["https://music.youtube.com/playlist?list=PLx", "--flat-playlist", "--print", "id"]);
  assert.equal(value(list, "--js-runtimes"), "deno:C:\\d.exe");
});

test("environment: Deno and ffmpeg first on PATH (whatever its case), UTF-8, no wrapping, the proxy for every library", () => {
  const env = spotdlEnv(
    { Path: "C:\\Windows", HTTPS_PROXY: "http://old:1", KEEP: "1", EMPTY: undefined },
    ["C:\\app\\spotdl", "C:\\app\\ffmpeg"],
    ";",
    "socks5://127.0.0.1:10808",
  );
  assert.equal(env.Path, "C:\\app\\spotdl;C:\\app\\ffmpeg;C:\\Windows");
  assert.equal(env.PATH, undefined);
  assert.equal(env.PYTHONIOENCODING, "utf-8");
  assert.equal(env.PYTHONUTF8, "1");
  assert.equal(env.COLUMNS, "4000");
  assert.equal(env.HTTPS_PROXY, "socks5://127.0.0.1:10808");
  assert.equal(env.all_proxy, "socks5://127.0.0.1:10808");
  assert.equal(env.KEEP, "1");
  assert.ok(!("EMPTY" in env));
  const none = spotdlEnv({ PATH: "/usr/bin", HTTPS_PROXY: "http://old:1" }, [], ":");
  assert.equal(none.PATH, "/usr/bin");
  assert.equal(none.HTTPS_PROXY, undefined, "a proxy left in the environment is not used behind the user's back");
});

/* ---------------------------------------------------------------- */
/* The engines' output                                               */
/* ---------------------------------------------------------------- */

test("spotDL's lines: the query, a list's size, each match, the songs without one; rich's columns and tracebacks", () => {
  assert.deepEqual(parseSpotdlLine("@@INFO@@'Processing query: https://open.spotify.com/playlist/x'"), {
    type: "query",
    query: "https://open.spotify.com/playlist/x",
  });
  assert.deepEqual(parseSpotdlLine("@@INFO@@'Found 12 songs in My: List (Playlist)'"), { type: "found", count: 12, list: "My: List" });
  assert.deepEqual(parseSpotdlLine("@@INFO@@'Found url for AC/DC - Back In Black: https://music.youtube.com/watch?v=abcdefghijk'"), {
    type: "matched",
    name: "AC/DC - Back In Black",
    url: "https://music.youtube.com/watch?v=abcdefghijk",
  });
  assert.deepEqual(parseSpotdlLine("@@ERROR@@'Could not find a match for C - Three'"), { type: "error", message: "Could not find a match for C - Three" });
  assert.equal(unmatchedSong("Could not find a match for C - Three"), "C - Three");
  assert.equal(unmatchedSong("A, B - Song generated an exception: boom"), "A, B - Song");
  assert.equal(unmatchedSong("SSLError: closed"), null);
  assert.deepEqual(parseSpotdlLine("@@WARNING@@'Your YouTube Music connection is slow'"), {
    type: "warning",
    message: "Your YouTube Music connection is slow",
  });
  assert.deepEqual(parseSpotdlLine("\u001b[31mSSLError: boom\u001b[0m"), { type: "raw", line: "SSLError: boom" });
  assert.equal(parseSpotdlLine("   "), null);
  // Exactly what spotDL 4.6.0 printed through a strict cp1252 stdout (run locally with its own init_logging).
  const pad = " ".repeat(40);
  assert.deepEqual(
    parseSpotdlLine(
      `[15:07:24] INFO     @@INFO@@'Processing query: \\u0645\\u062d\\u0633\\u0646 \\u0686\\u0627\\u0648\\u0634\\u06cc - \\u0627\\u0645\\u06cc\\u0631 \\u0628\\u06cc \\u06af\\u0632\\u0646\\u062f'${pad}<string>:7`,
    ),
    { type: "query", query: "محسن چاوشی - امیر بی گزند" },
  );
  assert.deepEqual(parseSpotdlLine(`@@ERROR@@"Could not find a match for Guns N' Roses - X"${pad}save.py:60`), {
    type: "error",
    message: "Could not find a match for Guns N' Roses - X",
  });
});

test("Python ascii() literals (any Windows code page) are decoded exactly", () => {
  assert.equal(decodePythonAscii("'Processing query: \\u0645\\u062d\\u0633\\u0646 \\u0686\\u0627\\u0648\\u0634\\u06cc'"), "Processing query: محسن چاوشی");
  assert.equal(decodePythonAscii(`'you\\u2019re [x] \\\\ back \\U0001f600 "q" it\\'s'`), `you’re [x] \\ back 😀 "q" it's`);
  assert.equal(decodePythonAscii(`"it's caf\\xe9\\n\\tnext"`), "it's café\n\tnext");
  assert.equal(decodePythonAscii("plain text"), "plain text");
  assert.equal(decodePythonAscii("'"), "'");
});

test("yt-dlp's lines: bytes, total (or its estimate) and speed; the post-processing; errors and warnings", () => {
  assert.deepEqual(parseYtdlpLine("@@DL@@1048576@@4194304@@NA@@1250000.5"), { type: "progress", downloaded: 1_048_576, total: 4_194_304, speed: 1_250_000.5 });
  assert.deepEqual(
    parseYtdlpLine("@@DL@@1024@@NA@@4000000@@NA"),
    { type: "progress", downloaded: 1024, total: 4_000_000, speed: null },
    "the estimate when the size is unknown",
  );
  assert.deepEqual(parseYtdlpLine("@@DL@@1024@@None@@None@@None"), { type: "progress", downloaded: 1024, total: null, speed: null });
  assert.deepEqual(parseYtdlpLine("@@PP@@FFmpegExtractAudio@@started"), { type: "postprocess", name: "FFmpegExtractAudio", status: "started" });
  assert.deepEqual(parseYtdlpLine("ERROR: [youtube] abc: Video unavailable"), { type: "error", message: "ERROR: [youtube] abc: Video unavailable" });
  assert.deepEqual(parseYtdlpLine("WARNING: [youtube] Falling back to generic n function search"), {
    type: "warning",
    message: "[youtube] Falling back to generic n function search",
  });
  assert.deepEqual(parseYtdlpLine("[youtube] Extracting URL: https://x"), { type: "raw", line: "[youtube] Extracting URL: https://x" });
  assert.equal(parseYtdlpLine(""), null);
});

test("progress board: a list's songs join the total; a download moves inside its stage and never goes back; the speed is kept", () => {
  const board = new ProgressBoard([parseDownloadLink("https://open.spotify.com/playlist/4cOdK2wGLETKBW3PvgPWqT"), parseDownloadLink("Adele - Hello")]);
  assert.equal(board.snapshot().total, null, "a playlist's size is unknown at first");
  board.reading("x");
  board.foundList(2);
  assert.equal(board.snapshot().total, 3, "2 from the playlist + 1 search");
  assert.equal(board.snapshot().phase, "reading");
  board.song("a", "A - One", "queued");
  board.song("a", "A - One", "downloading", 0.5, 2_000_000);
  let snapshot = board.snapshot();
  assert.equal(snapshot.phase, "downloading");
  assert.deepEqual(snapshot.songs, [{ name: "A - One", stage: "downloading", percent: 48, speed: 2_000_000 }]);
  board.song("a", "A - One", "downloading", 0.2);
  assert.equal(board.snapshot().songs[0].percent, 48, "the percentage never goes back");
  board.song("a", "A - One", "converting");
  assert.equal(board.snapshot().songs[0].speed, undefined);
  board.song("b", "x", "error");
  board.rename("a", "A - Uno");
  board.song("a", "A - Uno", "done");
  snapshot = board.snapshot();
  assert.equal(snapshot.completed, 2);
  assert.deepEqual(
    snapshot.songs.map((song) => [song.name, song.stage, song.percent]),
    [
      ["A - Uno", "done", 100],
      ["x", "error", 100],
    ],
  );
  const singles = new ProgressBoard([parseDownloadLink("A - B"), parseDownloadLink("https://youtu.be/dQw4w9WgXcQ")]);
  assert.equal(singles.snapshot().total, 2);
});

/* ---------------------------------------------------------------- */
/* Song data, file names, tags                                       */
/* ---------------------------------------------------------------- */

test("spotDL's save file: each matched song with its Spotify data and YouTube address; no match, no address or a foreign address is skipped", () => {
  const entry = {
    name: "Hello",
    artists: ["Adele", "Someone"],
    artist: "Adele",
    genres: ["british soul"],
    disc_number: 1,
    disc_count: 1,
    album_name: "25",
    album_artist: "Adele",
    duration: 295,
    year: 2015,
    date: "2015-11-20",
    track_number: 1,
    tracks_count: 11,
    isrc: "GBBKS1500214",
    cover_url: "https://i.scdn.co/image/ab67616d0000b273abc",
    copyright_text: "2015 XL Recordings",
    publisher: "XL Recordings",
    url: "https://open.spotify.com/track/4sPmO7WMQUAf45kwMOtONw",
    download_url: "https://music.youtube.com/watch?v=YQHsXMglC9A",
    lyrics: null,
  };
  const songs = songsFromSaveFile(
    JSON.stringify([
      entry,
      null,
      { ...entry, download_url: null },
      { ...entry, download_url: "https://evil.example/x" },
      { ...entry, name: "", download_url: "https://youtu.be/x" },
      { name: "Bare", artists: [], artist: "Solo", download_url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", date: "garbage", cover_url: "http://insecure" },
    ]),
  );
  assert.equal(songs.length, 2);
  assert.deepEqual(songs[0], {
    downloadUrl: "https://music.youtube.com/watch?v=YQHsXMglC9A",
    meta: {
      title: "Hello",
      artists: ["Adele", "Someone"],
      album: "25",
      albumArtist: "Adele",
      date: "2015-11-20",
      trackNumber: 1,
      trackCount: 11,
      discNumber: 1,
      discCount: 1,
      genre: "british soul",
      isrc: "GBBKS1500214",
      coverUrl: "https://i.scdn.co/image/ab67616d0000b273abc",
      durationS: 295,
      publisher: "XL Recordings",
      copyright: "2015 XL Recordings",
      source: "https://open.spotify.com/track/4sPmO7WMQUAf45kwMOtONw",
    },
  });
  assert.deepEqual(songs[1].meta, { title: "Bare", artists: ["Solo"] });
  assert.equal(displayName(songs[0].meta), "Adele, Someone - Hello");
  assert.throws(() => songsFromSaveFile("{}"), /not a list/);
});

test("a YouTube video's song data: YouTube Music's own fields, else 'Artist - Title' from the title (without 'Official Video'), else the channel", () => {
  assert.deepEqual(
    songFromYtInfo(
      { track: "Hello", artists: ["Adele"], album: "25", release_year: 2015, duration: 295.4, webpage_url: "https://music.youtube.com/watch?v=x" },
      "u",
    ),
    {
      title: "Hello",
      artists: ["Adele"],
      album: "25",
      date: "2015",
      durationS: 295,
      source: "https://music.youtube.com/watch?v=x",
    },
  );
  assert.deepEqual(songFromYtInfo({ title: "Kiosk - Dele Bandi (Official Music Video)", uploader: "Kiosk", release_date: "20230105" }, "https://youtu.be/x"), {
    title: "Dele Bandi",
    artists: ["Kiosk"],
    date: "2023-01-05",
    source: "https://youtu.be/x",
  });
  assert.deepEqual(songFromYtInfo({ title: "محسن چاوشی - امیر بی گزند [موزیک ویدیو]", channel: "x" }, "u").artists, ["محسن چاوشی"]);
  assert.deepEqual(songFromYtInfo({ title: "Some Song (Lyrics)", uploader: "Band - Topic" }, "u"), { title: "Some Song", artists: ["Band"], source: "u" });
  assert.deepEqual(songFromYtInfo(null, "u"), { title: "Unknown", artists: [], source: "u" });
});

test("file names: Windows-safe, reserved names, length; Persian kept", () => {
  assert.equal(safeFileBase('AC/DC - What? "Live" <1> | x*: y'), "AC_DC - What_ _Live_ _1_ _ x__ y");
  assert.equal(safeFileBase("con"), "_con");
  assert.equal(safeFileBase(" ... "), "song");
  assert.equal(safeFileBase("ends with dots..."), "ends with dots");
  assert.equal(safeFileBase("محسن چاوشی - امیر بی گزند"), "محسن چاوشی - امیر بی گزند");
  assert.equal(safeFileBase("x".repeat(300)).length, 150);
});

test("ffmpeg tags: the stream copied (no re-encode), the cover as attached picture (M4A) or front cover (MP3), every known tag", () => {
  const meta = {
    title: "امیر بی گزند",
    artists: ["محسن چاوشی", "B"],
    album: "Album",
    date: "2024-03-01",
    trackNumber: 2,
    trackCount: 10,
    discNumber: 1,
    genre: "pop",
    publisher: "Label",
    source: "https://open.spotify.com/track/x",
  };
  const m4a = ffmpegTagArgs({ audio: "in.m4a", cover: "c.jpg", output: "out.m4a", meta, format: "m4a" });
  assert.deepEqual(m4a.slice(m4a.indexOf("-map"), m4a.indexOf("-map") + 4), ["-map", "0:a:0", "-map", "1:v:0"]);
  assert.equal(m4a[m4a.indexOf("-c") + 1], "copy");
  assert.equal(m4a[m4a.indexOf("-disposition:v:0") + 1], "attached_pic");
  const tags = (args: string[]): string[] => args.flatMap((arg, index) => (args[index - 1] === "-metadata" ? [arg] : []));
  assert.deepEqual(tags(m4a), [
    "title=امیر بی گزند",
    "artist=محسن چاوشی, B",
    "album=Album",
    "date=2024-03-01",
    "track=2/10",
    "disc=1",
    "genre=pop",
    "comment=https://open.spotify.com/track/x",
  ]);
  assert.equal(m4a.at(-1), "out.m4a");
  const mp3 = ffmpegTagArgs({ audio: "in.mp3", output: "out.mp3", meta, format: "mp3" });
  assert.ok(!mp3.includes("1:v:0") && !mp3.includes("-disposition:v:0"));
  assert.equal(mp3[mp3.indexOf("-id3v2_version") + 1], "3");
  assert.ok(tags(mp3).includes("publisher=Label"));
  const mp3Cover = ffmpegTagArgs({ audio: "in.mp3", cover: "c.jpg", output: "out.mp3", meta, format: "mp3" });
  assert.ok(mp3Cover.includes("comment=Cover (front)"));
  assert.deepEqual(
    ffmpegSquareCoverArgs("t.jpg", "s.jpg").slice(-6),
    ["-vf", "crop='min(iw,ih)':'min(iw,ih)'", "-frames:v", "1", "-q:v", "2", "s.jpg"].slice(-6),
  );
});

/* ---------------------------------------------------------------- */
/* Failures and engine updates                                       */
/* ---------------------------------------------------------------- */

test("failure detail: exception lines win over any traceback form (rich box, ASCII box, plain Python)", () => {
  const plain = [
    "Traceback (most recent call last):",
    '  File "spotdl\\console\\entry_point.py", line 51, in console_entry_point',
    "    raise SSLError(e, request=request)",
    "requests.exceptions.SSLError: HTTPSConnectionPool(host='music.youtube.com', port=443): Max retries exceeded",
  ];
  assert.equal(failureDetail(plain), "requests.exceptions.SSLError: HTTPSConnectionPool(host='music.youtube.com', port=443): Max retries exceeded");
  const asciiBox = [
    "+----------------- Traceback (most recent call last) -----------------+",
    "| C:\\x\\adapters.py:727 in send |",
    "|  > 727      raise SSLError(e, request=request) |",
    "+---------------------------------------------------------------------+",
    "SSLError: closed",
  ];
  assert.equal(failureDetail(asciiBox), "SSLError: closed");
  assert.equal(failureDetail(["Something odd happened", "+--- box ---+", "| inner |"]), "Something odd happened");
  assert.equal(failureDetail(["[youtube] Extracting URL: x", "ERROR: [youtube] abc: Video unavailable"]), "ERROR: [youtube] abc: Video unavailable");
});

test("failures: each kind of failure gets its plain-language reason", () => {
  const code = (text: string): string => explainFailure(text).code;
  assert.equal(code("SSLError: HTTPSConnectionPool(host='music.youtube.com', port=443): Max retries exceeded"), "network");
  assert.match(explainFailure("ConnectionError: HTTPSConnectionPool(host='api.spotify.com', port=443)").fa, /api\.spotify\.com/);
  assert.equal(code("requests.exceptions.ProxyError: Unable to connect to proxy"), "network");
  assert.equal(code("ERROR: [youtube] abc: Sign in to confirm you’re not a bot"), "bot-check");
  assert.equal(code("ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users."), "age-restricted");
  assert.equal(code("spotipy.exceptions.SpotifyException: http status: 429, code:-1 - rate/request limit"), "rate-limit");
  assert.equal(code("Could not find a match for A - B"), "not-found");
  assert.equal(code("ERROR: [youtube] abc: Video unavailable"), "unavailable");
  assert.equal(
    code("WARNING: [youtube] n challenge solving failed: Some formats may be missing. Ensure you have a supported JavaScript runtime"),
    "js-runtime",
  );
  assert.equal(code("ERROR: [youtube] abc: Requested format is not available"), "js-runtime");
  assert.equal(code("ERROR: Postprocessing: ffmpeg not found"), "ffmpeg");
  assert.equal(code("Invalid base62 id"), "bad-link");
  assert.equal(code("KeyError: 'x'"), "unknown");
});

test("engine updates: only the Windows executable of a release with GitHub's SHA-256 — spotDL and yt-dlp; versions compare by number", () => {
  const release = {
    tag_name: "v4.6.1",
    html_url: "https://github.com/spotDL/spotify-downloader/releases/tag/v4.6.1",
    published_at: "2026-12-01T00:00:00Z",
    assets: [
      {
        name: "spotdl-4.6.1-linux",
        size: 80_000_000,
        digest: `sha256:${"b".repeat(64)}`,
        browser_download_url: "https://github.com/spotDL/spotify-downloader/releases/download/v4.6.1/spotdl-4.6.1-linux",
      },
      {
        name: "spotdl-4.6.1-win32.exe",
        size: 46_939_120,
        digest: `sha256:${"a".repeat(64)}`,
        browser_download_url: "https://github.com/spotDL/spotify-downloader/releases/download/v4.6.1/spotdl-4.6.1-win32.exe",
      },
    ],
  };
  const asset = pickWindowsAsset(release, "spotdl");
  assert.equal(asset.version, "4.6.1");
  assert.equal(asset.sha256, "a".repeat(64));
  assert.equal(asset.bytes, 46_939_120);
  const withAsset = (patch: Record<string, unknown>) => ({ ...release, assets: [{ ...release.assets[1], ...patch }] });
  assert.throws(() => pickWindowsAsset(withAsset({ digest: null }), "spotdl"), /SHA-256/);
  assert.throws(() => pickWindowsAsset(withAsset({ browser_download_url: "https://evil.example/spotdl.exe" }), "spotdl"), /address/);
  assert.throws(() => pickWindowsAsset(withAsset({ size: 1000 }), "spotdl"), /size/);
  assert.throws(() => pickWindowsAsset({ ...release, assets: [release.assets[0]] }, "spotdl"), /no Windows executable/);
  assert.throws(() => pickWindowsAsset({ ...release, tag_name: "nightly" }, "spotdl"), /tag/);

  const ytdlp = {
    tag_name: "2026.12.12",
    html_url: "https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12",
    published_at: "2026-12-13T00:00:00Z",
    assets: [
      {
        name: "yt-dlp_x86.exe",
        size: 18_644_668,
        digest: `sha256:${"2".repeat(64)}`,
        browser_download_url: "https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp_x86.exe",
      },
      {
        name: "yt-dlp.exe",
        size: 23_676_803,
        digest: "sha256:4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
        browser_download_url: "https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp.exe",
      },
    ],
  };
  const picked = pickWindowsAsset(ytdlp, "ytdlp");
  assert.equal(picked.version, "2026.12.12");
  assert.equal(picked.name, "yt-dlp.exe", "the 64-bit build, not the x86 one");
  assert.equal(picked.sha256, "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6");
  assert.throws(() => pickWindowsAsset({ ...ytdlp, tag_name: "v4.6.1" }, "ytdlp"), /tag/);
  assert.throws(() => pickWindowsAsset(ytdlp, "spotdl"), /tag/, "the releases of one engine are never taken for the other");
  assert.throws(
    () =>
      pickWindowsAsset(
        { ...ytdlp, assets: [{ ...ytdlp.assets[1], browser_download_url: "https://github.com/someone/else/releases/download/x/yt-dlp.exe" }] },
        "ytdlp",
      ),
    /address/,
  );
  assert.equal(releasesApiUrl("ytdlp"), "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest");
  assert.equal(releasesApiUrl("spotdl"), "https://api.github.com/repos/spotDL/spotify-downloader/releases/latest");

  assert.equal(compareVersions("4.6.0", "4.5.2"), 1);
  assert.equal(compareVersions("v4.10.0", "4.9.9"), 1);
  assert.equal(compareVersions("4.6.0", "4.6"), 0);
  assert.equal(compareVersions("4.5.2", "4.6.0"), -1);
  assert.equal(compareVersions("2026.12.12", "2026.10.21"), 1);
  assert.equal(compareVersions("2026.12.12", "2026.12.6"), 1);
  assert.equal(compareVersions("2026.12.12.1", "2026.12.12"), 1);
});

/* ---------------------------------------------------------------- */
/* Whole runs against the stand-in engines                           */
/* ---------------------------------------------------------------- */

const downloads = path.join(workspace, "Music", "Reedance");
const spotdlLog = path.join(workspace, "fake-spotdl.json");
const ytdlpLog = path.join(workspace, "fake-ytdlp.jsonl");
const ffmpegLog = path.join(workspace, "fake-ffmpeg.jsonl");
const jsonLines = <T>(file: string): T[] =>
  fs.existsSync(file)
    ? fs
        .readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as T)
    : [];

test("status: ready with both engines, Deno and ffmpeg; each missing piece is named", () => {
  const ready = downloaderStatus();
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.engine.spotdl, { version: "4.6.0", source: "override" });
  assert.deepEqual(ready.engine.ytdlp, { version: "2026.12.12", source: "override" });
  process.env.REEDANCE_YTDLP = path.join(workspace, "no-ytdlp");
  process.env.REEDANCE_DENO = path.join(workspace, "no-deno");
  try {
    const missing = downloaderStatus();
    assert.equal(missing.ready, false);
    assert.equal(missing.engine.ytdlp.source, "override");
    assert.ok(missing.problems.some((problem) => /yt-dlp/.test(problem.en)));
    // Outside the override the checkout's vendor/ folder may hold a real Deno; only assert what the override forces.
    if (!missing.deno) assert.ok(missing.problems.some((problem) => /Deno/.test(problem.en)));
  } finally {
    process.env.REEDANCE_YTDLP = engineEnv.REEDANCE_YTDLP;
    process.env.REEDANCE_DENO = fakeDeno;
  }
});

test("a Spotify link: spotDL finds it, yt-dlp downloads it with Deno, ffmpeg tags it; progress with speed; the job folder removed", async () => {
  process.env.FAKE_SPOTDL_LOG = spotdlLog;
  process.env.FAKE_YTDLP_LOG = ytdlpLog;
  process.env.FAKE_FFMPEG_LOG = ffmpegLog;
  process.env.FAKE_YTDLP_SLOW = "1";
  const seen: DownloadProgress[] = [];
  try {
    const result = await runDownload([parseDownloadLink("https://open.spotify.com/track/OKTRACK0000000000000000".slice(0, 53))], {
      folder: downloads,
      onProgress: (progress) => seen.push(progress),
    });
    assert.equal(result.cancelled, false);
    assert.deepEqual(result.failures, []);
    assert.equal(result.files.length, 1);
    assert.equal(result.files[0].name, "Good Artist - Good Song.m4a");
    assert.equal(result.files[0].path, path.join(downloads, "Good Artist - Good Song.m4a"));
    assert.equal(result.files[0].tagged, true);
    assert.ok(fs.readFileSync(result.files[0].path).equals(fs.readFileSync(downloadedAudio)));
  } finally {
    for (const key of ["FAKE_SPOTDL_LOG", "FAKE_YTDLP_LOG", "FAKE_FFMPEG_LOG", "FAKE_YTDLP_SLOW"]) delete process.env[key];
  }
  assert.equal(seen[0].phase, "starting");
  assert.ok(seen.some((progress) => progress.phase === "reading"));
  assert.ok(
    seen.some((progress) =>
      progress.songs.some((song) => song.name === "Good Artist - Good Song" && song.stage === "downloading" && song.speed === 1_250_000.5),
    ),
    "speed while downloading",
  );
  assert.equal(seen.at(-1)?.phase, "finishing");
  assert.equal(seen.at(-1)?.completed, 1);

  const spotdl = JSON.parse(fs.readFileSync(spotdlLog, "utf8")) as { args: string[]; path: string; pythonioencoding: string; httpsProxy: string | null };
  assert.equal(spotdl.args[0], "save");
  const parts = spotdl.path.split(path.delimiter);
  assert.equal(parts[0], path.dirname(fakeDeno));
  assert.equal(parts[1], path.dirname(fakeFfmpeg));
  assert.equal(spotdl.pythonioencoding, "utf-8");
  assert.equal(spotdl.httpsProxy, null);
  const [ytdlp] = jsonLines<{ args: string[] }>(ytdlpLog);
  assert.equal(ytdlp.args[0], "https://music.youtube.com/watch?v=ddddddddddd", "the address spotDL found");
  assert.equal(ytdlp.args[ytdlp.args.indexOf("--js-runtimes") + 1], `deno:${fakeDeno}`);
  assert.equal(ytdlp.args[ytdlp.args.indexOf("--audio-format") + 1], "m4a");
  const tagRun = jsonLines<string[]>(ffmpegLog).find((args) => args.includes("-map_metadata"));
  assert.ok(tagRun);
  assert.ok(
    tagRun.includes("title=Good Song") && tagRun.includes("artist=Good Artist") && tagRun.includes("album=Good Song (Single)") && tagRun.includes("track=1/1"),
  );
  assert.equal(tagRun.filter((arg) => arg === "-i").length, 1, "Spotify's art unreachable here and no thumbnail: the tags only");
  assert.deepEqual(fs.readdirSync(path.join(process.env.REEDANCE_STUDIO_ROOT!, "tmp")), [], "the job's own folder is removed");

  const again = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: downloads });
  assert.equal(again.files[0].name, "Good Artist - Good Song (2).m4a", "an existing file is never overwritten");
});

test("a YouTube link: straight to yt-dlp (no spotDL); the song's name read from the video, the thumbnail cut square as the cover", async () => {
  const thumb = path.join(workspace, "thumb.jpg");
  fs.writeFileSync(thumb, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
  process.env.FAKE_YTDLP_THUMB = thumb;
  process.env.REEDANCE_SPOTDL = path.join(workspace, "no-spotdl");
  process.env.FAKE_FFMPEG_LOG = ffmpegLog;
  fs.rmSync(ffmpegLog, { force: true });
  const names = new Set<string>();
  try {
    const result = await runDownload([parseDownloadLink("https://www.youtube.com/watch?v=ytdirect001&list=RDx")], {
      folder: path.join(workspace, "youtube"),
      onProgress: (progress) => progress.songs.forEach((song) => names.add(song.name)),
    });
    assert.deepEqual(result.failures, []);
    assert.equal(result.files[0].name, "Kiosk - Dele Bandi.m4a");
    assert.ok(names.has("Kiosk - Dele Bandi"), [...names].join(" | "));
  } finally {
    delete process.env.FAKE_YTDLP_THUMB;
    delete process.env.FAKE_FFMPEG_LOG;
    process.env.REEDANCE_SPOTDL = engineEnv.REEDANCE_SPOTDL;
  }
  const runs = jsonLines<string[]>(ffmpegLog);
  assert.ok(runs[0].includes("crop='min(iw,ih)':'min(iw,ih)'"), "the 16:9 thumbnail cut to its centre square");
  const tagRun = runs.find((args) => args.includes("-map_metadata"))!;
  assert.ok(tagRun.includes("title=Dele Bandi") && tagRun.includes("artist=Kiosk") && tagRun.includes("comment=https://www.youtube.com/watch?v=ytdirect001"));
  assert.equal(tagRun[tagRun.indexOf("-i", tagRun.indexOf("-i") + 1) + 1].endsWith(".square.jpg"), true);
});

test("a YouTube playlist: its videos listed by yt-dlp, then downloaded three at a time; each song's speed shown however fast it was", async () => {
  const speeds = new Map<string, number>();
  const result = await runDownload([parseDownloadLink("https://www.youtube.com/playlist?list=PLabcdefghijklmnop")], {
    folder: path.join(workspace, "ytlist"),
    onProgress: (progress) => progress.songs.forEach((song) => song.speed && speeds.set(song.name, song.speed)),
  });
  assert.equal(speeds.size, 3, [...speeds.keys()].join(" | "));
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.files.map((file) => file.name).sort(), [
    "Channel plistsong01 - Song plistsong01.m4a",
    "Channel plistsong02 - Song plistsong02.m4a",
    "Channel plistsong03 - Song plistsong03.m4a",
  ]);
});

test("a Persian song: its name reaches the progress list, the tags and the file name intact", async () => {
  const seen = new Set<string>();
  process.env.FAKE_FFMPEG_LOG = ffmpegLog;
  fs.rmSync(ffmpegLog, { force: true });
  try {
    const result = await runDownload([parseDownloadLink("PERSIAN محسن چاوشی")], {
      folder: path.join(workspace, "persian"),
      onProgress: (progress) => {
        for (const song of progress.songs) seen.add(song.name);
        if (progress.message) seen.add(progress.message);
      },
    });
    assert.deepEqual(result.failures, []);
    assert.equal(result.files[0].name, "محسن چاوشی - امیر بی گزند.m4a");
    assert.ok(fs.existsSync(result.files[0].path));
  } finally {
    delete process.env.FAKE_FFMPEG_LOG;
  }
  assert.ok(seen.has("محسن چاوشی - امیر بی گزند"), [...seen].join(" | "));
  assert.ok(seen.has("PERSIAN محسن چاوشی"), "the query echo");
  const tagRun = jsonLines<string[]>(ffmpegLog).find((args) => args.includes("-map_metadata"))!;
  assert.ok(tagRun.includes("title=امیر بی گزند") && tagRun.includes("artist=محسن چاوشی"));
});

test("a playlist: the songs that came, and the one without a match with its reason", async () => {
  const result = await runDownload([parseDownloadLink("https://open.spotify.com/playlist/PLAYLIST00000000000000")], {
    folder: path.join(workspace, "playlist"),
  });
  assert.deepEqual(result.files.map((file) => file.name).sort(), ["A - One.m4a", "B - Two.m4a"]);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].code, "not-found");
  assert.equal(result.failures[0].subject, "C - Three");
});

test("no connection: nothing saved, the reason names the host; YouTube's bot check is told apart with yt-dlp's own words", async () => {
  const offline = await runDownload([parseDownloadLink("NETFAIL - song")], { folder: path.join(workspace, "offline") });
  assert.equal(offline.files.length, 0);
  assert.equal(offline.failures.length, 1);
  assert.equal(offline.failures[0].code, "network");
  assert.match(offline.failures[0].messageFa, /music\.youtube\.com/);
  assert.match(offline.failures[0].detail, /SSLError/);
  assert.doesNotMatch(offline.failures[0].detail, /╭|│/);

  const bot = await runDownload([parseDownloadLink("BOTCHECK - song")], { folder: path.join(workspace, "bot") });
  assert.equal(bot.files.length, 0);
  assert.equal(bot.failures.length, 1);
  assert.equal(bot.failures[0].code, "bot-check");
  assert.match(bot.failures[0].detail, /^ERROR: \[youtube\] botbotbotbo: Sign in/);
  assert.equal(bot.failures[0].subject, "Bot - Check");
});

test("a cover ffmpeg cannot write: the song is saved with its tags only, never lost", async () => {
  const thumb = path.join(workspace, "thumb2.jpg");
  fs.writeFileSync(thumb, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]));
  process.env.FAKE_YTDLP_THUMB = thumb;
  process.env.FAKE_FFMPEG_FAIL_WITH_COVER = "1";
  try {
    const result = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: path.join(workspace, "nocover") });
    assert.deepEqual(result.failures, []);
    assert.equal(result.files.length, 1);
    assert.equal(result.files[0].tagged, true);
  } finally {
    delete process.env.FAKE_YTDLP_THUMB;
    delete process.env.FAKE_FFMPEG_FAIL_WITH_COVER;
  }
});

test("stop: yt-dlp and everything it started are ended, nothing half-done is saved, the next job can start", async () => {
  const pids = path.join(workspace, "pids.json");
  process.env.FAKE_YTDLP_PIDS = pids;
  const job = runDownload([parseDownloadLink("HANG - song")], { folder: path.join(workspace, "hang") });
  await assert.rejects(runDownload([parseDownloadLink("Adele - Hello")], { folder: downloads }), /already running/);
  for (let index = 0; index < 200 && !fs.existsSync(pids); index += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(fs.existsSync(pids), "the stand-in yt-dlp started");
  const { grandchild } = JSON.parse(fs.readFileSync(pids, "utf8")) as { child: number; grandchild: number };
  assert.equal(cancelDownload(), true);
  const result = await job;
  delete process.env.FAKE_YTDLP_PIDS;
  assert.equal(result.cancelled, true);
  assert.equal(result.files.length, 0);
  assert.ok(!fs.existsSync(path.join(workspace, "hang")) || fs.readdirSync(path.join(workspace, "hang")).length === 0);
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (let index = 0; index < 60 && alive(grandchild); index += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(alive(grandchild), false, "the engine's own child process is gone too");
  assert.equal(cancelDownload(), false, "nothing left to stop");
  assert.equal(downloaderStatus().running, false);
  const next = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: path.join(workspace, "after-stop") });
  assert.equal(next.files.length, 1);
});

test("settings reach the engines: the format, a proxy (environment for spotDL, --proxy for yt-dlp) and an own Spotify app", async () => {
  setDownloaderOptions({ format: "mp3", proxy: "socks5://127.0.0.1:10808", spotifyClientId: "c".repeat(32) });
  setSpotifySecret("d".repeat(32));
  assert.equal(downloaderStatus().spotifySecretSet, true);
  process.env.FAKE_SPOTDL_LOG = spotdlLog;
  process.env.FAKE_YTDLP_LOG = ytdlpLog;
  fs.rmSync(ytdlpLog, { force: true });
  let name = "";
  try {
    const result = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: path.join(workspace, "settings") });
    name = result.files[0]?.name ?? "";
  } finally {
    delete process.env.FAKE_SPOTDL_LOG;
    delete process.env.FAKE_YTDLP_LOG;
    setDownloaderOptions({ format: "m4a", proxy: "", spotifyClientId: "" });
    setSpotifySecret(null);
  }
  assert.equal(name, "Good Artist - Good Song.mp3");
  const spotdl = JSON.parse(fs.readFileSync(spotdlLog, "utf8")) as { args: string[]; httpsProxy: string | null };
  assert.equal(spotdl.httpsProxy, "socks5://127.0.0.1:10808");
  assert.ok(!spotdl.args.includes("--proxy"));
  assert.equal(spotdl.args[spotdl.args.indexOf("--client-secret") + 1], "d".repeat(32));
  const [ytdlp] = jsonLines<{ args: string[] }>(ytdlpLog);
  assert.equal(ytdlp.args[ytdlp.args.indexOf("--audio-format") + 1], "mp3");
  assert.equal(ytdlp.args[ytdlp.args.indexOf("--proxy") + 1], "socks5://127.0.0.1:10808");
  assert.equal(downloaderStatus().spotifySecretSet, false);
  assert.throws(() => setDownloaderOptions({ cookieFile: path.join(workspace, "missing-cookies.txt") }), /not found/);
});

test(
  "with a real ffmpeg: the downloaded M4A gets its tags and the cover, and the song import makes that cover the project's",
  { skip: realFfmpeg ? false : "no ffmpeg binary (set REEDANCE_FFMPEG)", timeout: 120_000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(workspace, "real-"));
    const run = (...args: string[]): void => void execFileSync(realFfmpeg!, ["-v", "error", "-y", ...args], { stdio: "pipe" });
    const m4a = path.join(dir, "yt.m4a");
    run("-i", path.join(fixtures, "audio.wav"), "-c:a", "aac", "-b:a", "96k", m4a);
    const wide = path.join(dir, "wide.png");
    fs.writeFileSync(wide, png(11, 96, 54));
    const thumb = path.join(dir, "thumb.jpg");
    run("-i", wide, "-q:v", "3", thumb);
    process.env.FAKE_YTDLP_AUDIO = m4a;
    process.env.FAKE_YTDLP_THUMB = thumb;
    process.env.REEDANCE_FFMPEG = realFfmpeg!;
    let file = "";
    try {
      const result = await runDownload([parseDownloadLink("PERSIAN محسن چاوشی")], { folder: path.join(dir, "out") });
      assert.deepEqual(result.failures, []);
      assert.equal(result.files[0].tagged, true);
      file = result.files[0].path;
    } finally {
      process.env.FAKE_YTDLP_AUDIO = downloadedAudio;
      delete process.env.FAKE_YTDLP_THUMB;
      process.env.REEDANCE_FFMPEG = fakeFfmpeg;
    }
    const tags = execFileSync(realFfmpeg!, ["-v", "error", "-i", file, "-f", "ffmetadata", "-"], { encoding: "utf8" });
    assert.match(tags, /^title=امیر بی گزند$/m);
    assert.match(tags, /^artist=محسن چاوشی$/m);
    assert.match(tags, /^album=امیر بی گزند \(Single\)$/m);
    const cover = findEmbeddedCover(fs.readFileSync(file), "m4a");
    assert.ok(cover, "the cover is inside the file");

    const imported = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
    const outcome = importSongAudio(imported.projectId, file, { downloadedFrom: "search" });
    assert.equal(outcome.cover?.status, "applied");
    assert.deepEqual(
      [outcome.cover?.status === "applied" ? outcome.cover.width : 0, outcome.cover?.status === "applied" ? outcome.cover.height : 0],
      [54, 54],
      "the thumbnail cut to its centre square",
    );
    assert.ok(readMedia(imported.projectId)?.media.coverPath);
  },
);
