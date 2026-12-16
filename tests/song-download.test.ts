import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { closeDatabase, openDatabase } from "../src/main/db";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { hashFile } from "../src/main/media";
import { readMedia } from "../src/main/projects";
import { importSongAudio } from "../src/main/songCover";
import { cancelDownload, downloaderStatus, runDownload, setDownloaderOptions, setSpotifySecret } from "../src/main/songDownload";
import {
  ProgressBoard,
  cleanProxy,
  debugCause,
  decodePythonAscii,
  withDebugCause,
  compareVersions,
  explainFailure,
  failureDetail,
  mergeDownloaderOptions,
  parseDownloadLink,
  parseDownloadLinks,
  parseErrorsFile,
  parseSpotdlLine,
  pickWindowsAsset,
  projectSearchQuery,
  readDownloaderOptions,
  spotdlArgs,
  spotdlEnv,
  DEFAULT_DOWNLOADER_OPTIONS,
  type DownloadProgress,
} from "../src/shared/songDownload";

/**
 * 1.0.64 «دانلود آهنگ از لینک»: spotDL in both apps. The pure parts (links, command line, log, failures,
 * engine updates) and the whole run against a stand-in engine (tests/helpers/fake-spotdl.mjs) that
 * speaks spotDL's log format: the files, the progress, the failures, stop, and the project import
 * with the cover from the downloaded file.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-song-download-test-"));
process.env.REEDANCE_STUDIO_ROOT = path.join(workspace, "studio");
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const toolsDir = path.join(workspace, "tools");
fs.mkdirSync(path.join(toolsDir, "deno-bin"), { recursive: true });
fs.mkdirSync(path.join(toolsDir, "ffmpeg-bin"), { recursive: true });
const fakeDeno = path.join(toolsDir, "deno-bin", process.platform === "win32" ? "deno.exe" : "deno");
const fakeFfmpeg = path.join(toolsDir, "ffmpeg-bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
fs.writeFileSync(fakeDeno, "");
fs.writeFileSync(fakeFfmpeg, "");
const engineEnv = {
  REEDANCE_SPOTDL: path.join(repo, "tests", "helpers", "fake-spotdl.mjs"),
  REEDANCE_SPOTDL_VERSION: "4.6.0",
  REEDANCE_DENO: fakeDeno,
  REEDANCE_FFMPEG: fakeFfmpeg,
};
const savedEnv: Record<string, string | undefined> = {};

function png(seed: number, width = 32, height = 32): Buffer {
  const pixels = new Uint8Array(width * height * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * seed) & 0xff));
  return Buffer.from(encodePng({ width, height, data: pixels }));
}

/** A WAV with an `id3 ` chunk holding an APIC front cover: what a downloaded song looks like to the importer. */
function wavWithCover(picture: Buffer): Buffer {
  const mime = Buffer.from("image/png\0", "latin1");
  const apic = Buffer.concat([Buffer.from([0]), mime, Buffer.from([3]), Buffer.from("Cover\0", "latin1"), picture]);
  const frame = Buffer.alloc(10);
  frame.write("APIC", 0, "latin1");
  frame.writeUInt32BE(apic.length, 4);
  const body = Buffer.concat([frame, apic, Buffer.alloc(16)]);
  const size = body.length;
  const tag = Buffer.concat([
    Buffer.from("ID3", "latin1"),
    Buffer.from([3, 0, 0]),
    Buffer.from([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]),
    body,
  ]);
  const wav = fs.readFileSync(path.join(fixtures, "audio.wav"));
  const chunk = Buffer.alloc(8);
  chunk.write("id3 ", 0, "latin1");
  chunk.writeUInt32LE(tag.length, 4);
  const padded = tag.length % 2 ? Buffer.concat([tag, Buffer.alloc(1)]) : tag;
  const out = Buffer.concat([wav, chunk, padded]);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

const albumArt = png(7, 64, 64);
const downloadedAudio = path.join(workspace, "downloaded.wav");
fs.writeFileSync(downloadedAudio, wavWithCover(albumArt));

before(async () => {
  await openDatabase();
  for (const [key, value] of Object.entries(engineEnv)) {
    savedEnv[key] = process.env[key];
    process.env[key] = value;
  }
  process.env.FAKE_SPOTDL_AUDIO = downloadedAudio;
});

after(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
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

test("command line: M4A keeps the stream, MP3 is 320k; YouTube Music first; no lyric lookups; spotDL's --proxy only for http IPv4", () => {
  const base = {
    queries: ["https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"],
    outputDir: "C:\\job\\out\\",
    sep: "\\" as const,
    ffmpeg: "C:\\app\\ffmpeg.exe",
    errorsFile: "C:\\job\\errors.txt",
  };
  const m4a = spotdlArgs({ ...base, format: "m4a" });
  assert.deepEqual(m4a.slice(0, 4), ["download", base.queries[0], "--output", "C:\\job\\out\\{artists} - {title}.{output-ext}"]);
  const value = (args: string[], name: string): string | undefined => args[args.indexOf(name) + 1];
  assert.equal(value(m4a, "--format"), "m4a");
  assert.equal(value(m4a, "--bitrate"), "disable");
  assert.equal(value(m4a, "--ffmpeg"), base.ffmpeg);
  assert.deepEqual(m4a.slice(m4a.indexOf("--audio") + 1, m4a.indexOf("--audio") + 3), ["youtube-music", "youtube"]);
  assert.equal(value(m4a, "--lyrics"), "--overwrite", "--lyrics is given no provider");
  assert.equal(value(m4a, "--log-format"), "@@%(levelname)s@@%(message)a", "messages as ASCII literals: safe in any Windows code page");
  assert.equal(value(m4a, "--log-level"), "DEBUG", "the real yt-dlp errors are only logged at DEBUG");
  assert.ok(m4a.includes("--simple-tui") && m4a.includes("--print-errors"));
  assert.ok(!m4a.includes("--proxy") && !m4a.includes("--use-official-api") && !m4a.includes("--cookie-file"));
  const mp3 = spotdlArgs({
    ...base,
    format: "mp3",
    proxy: "http://127.0.0.1:10809",
    cookieFile: "C:\\c.txt",
    spotify: { clientId: "id", clientSecret: "secret" },
  });
  assert.equal(value(mp3, "--bitrate"), "320k");
  assert.equal(value(mp3, "--proxy"), "http://127.0.0.1:10809");
  assert.equal(value(mp3, "--cookie-file"), "C:\\c.txt");
  assert.deepEqual(mp3.slice(mp3.indexOf("--use-official-api"), mp3.indexOf("--use-official-api") + 5), [
    "--use-official-api",
    "--client-id",
    "id",
    "--client-secret",
    "secret",
  ]);
  assert.ok(!spotdlArgs({ ...base, format: "m4a", proxy: "socks5://127.0.0.1:10808" }).includes("--proxy"), "socks goes through the environment only");
  assert.throws(() => spotdlArgs({ ...base, queries: [], format: "m4a" }), /nothing/);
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
/* Log and failures                                                  */
/* ---------------------------------------------------------------- */

test("log: spotDL's lines become events and a progress board; tracebacks stay raw", () => {
  assert.deepEqual(parseSpotdlLine("@@INFO@@Processing query: https://open.spotify.com/playlist/x"), {
    type: "query",
    query: "https://open.spotify.com/playlist/x",
  });
  assert.deepEqual(parseSpotdlLine("@@INFO@@Found 12 songs in My: List (Playlist)"), { type: "found", count: 12, list: "My: List" });
  assert.deepEqual(parseSpotdlLine("@@INFO@@AC/DC - Back: In Black: Downloading"), { type: "song", name: "AC/DC - Back: In Black", stage: "downloading" });
  assert.deepEqual(parseSpotdlLine("@@INFO@@3/12 complete"), { type: "overall", completed: 3, total: 12 });
  assert.deepEqual(parseSpotdlLine('@@INFO@@Downloaded "A - B": https://music.youtube.com/watch?v=x'), {
    type: "downloaded",
    name: "A - B",
    url: "https://music.youtube.com/watch?v=x",
  });
  assert.deepEqual(parseSpotdlLine("@@ERROR@@LookupError: nothing"), { type: "error", message: "LookupError: nothing" });
  assert.deepEqual(parseSpotdlLine("@@WARNING@@Some YouTube downloads require Deno."), { type: "warning", message: "Some YouTube downloads require Deno." });
  assert.deepEqual(parseSpotdlLine("\u001b[31mSSLError: boom\u001b[0m"), { type: "raw", line: "SSLError: boom" });
  assert.equal(parseSpotdlLine("   "), null);

  const board = new ProgressBoard([parseDownloadLink("https://open.spotify.com/playlist/4cOdK2wGLETKBW3PvgPWqT"), parseDownloadLink("Adele - Hello")]);
  assert.equal(board.snapshot().total, null, "a playlist's size is unknown at first");
  for (const line of [
    "@@INFO@@Processing query: x",
    "@@INFO@@Found 2 songs in L (Playlist)",
    "@@INFO@@A - One: Searching for song",
    "@@INFO@@A - One: Downloading",
    "@@INFO@@A - One: Searching for song",
  ]) {
    const event = parseSpotdlLine(line);
    if (event) board.apply(event);
  }
  let snapshot = board.snapshot();
  assert.equal(snapshot.total, 3, "2 from the playlist + 1 search");
  assert.deepEqual(snapshot.songs, [{ name: "A - One", stage: "searching", percent: 70 }], "the percentage never goes back");
  board.apply(parseSpotdlLine("@@INFO@@1/3 complete")!);
  board.apply(parseSpotdlLine("@@INFO@@B - Two: Error")!);
  snapshot = board.snapshot();
  assert.equal(snapshot.completed, 1);
  assert.equal(snapshot.songs[1].stage, "error");
});

test("log: messages come as Python ascii() literals (any Windows code page) and are decoded exactly", () => {
  assert.equal(decodePythonAscii("'Processing query: \\u0645\\u062d\\u0633\\u0646 \\u0686\\u0627\\u0648\\u0634\\u06cc'"), "Processing query: محسن چاوشی");
  assert.equal(decodePythonAscii(`'you\\u2019re [x] \\\\ back \\U0001f600 "q" it\\'s'`), `you’re [x] \\ back 😀 "q" it's`);
  assert.equal(decodePythonAscii(`"it's caf\\xe9\\n\\tnext"`), "it's café\n\tnext");
  assert.equal(decodePythonAscii("plain text"), "plain text");
  assert.equal(decodePythonAscii("'"), "'");
  // Exactly what spotDL 4.6.0 printed through a strict cp1252 stdout (run locally with its own init_logging).
  const pad = " ".repeat(40);
  assert.deepEqual(
    parseSpotdlLine(
      `[15:07:24] INFO     @@INFO@@'Processing query: \\u0645\\u062d\\u0633\\u0646 \\u0686\\u0627\\u0648\\u0634\\u06cc - \\u0627\\u0645\\u06cc\\u0631 \\u0628\\u06cc \\u06af\\u0632\\u0646\\u062f'${pad}<string>:7`,
    ),
    { type: "query", query: "محسن چاوشی - امیر بی گزند" },
  );
  assert.deepEqual(parseSpotdlLine(`@@INFO@@'\\u0627\\u0628\\u06cc - \\u06af\\u0644 \\u06cc\\u062e: Downloading'`), {
    type: "song",
    name: "ابی - گل یخ",
    stage: "downloading",
  });
  assert.deepEqual(parseSpotdlLine(`@@INFO@@'Downloaded "A - B": https://music.youtube.com/watch?v=x'`), {
    type: "downloaded",
    name: "A - B",
    url: "https://music.youtube.com/watch?v=x",
  });
  assert.deepEqual(parseSpotdlLine(`@@ERROR@@"LookupError: No results found for song: Guns N' Roses - X"`), {
    type: "error",
    message: "LookupError: No results found for song: Guns N' Roses - X",
  });
});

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
});

test("failures: each kind of spotDL failure gets its plain-language reason", () => {
  const code = (text: string): string => explainFailure(text).code;
  assert.equal(code("SSLError: HTTPSConnectionPool(host='music.youtube.com', port=443): Max retries exceeded"), "network");
  assert.match(explainFailure("ConnectionError: HTTPSConnectionPool(host='api.spotify.com', port=443)").fa, /api\.spotify\.com/);
  assert.equal(code("requests.exceptions.ProxyError: Unable to connect to proxy"), "network");
  assert.equal(code("ERROR: [youtube] abc: Sign in to confirm you’re not a bot"), "bot-check");
  assert.equal(code("ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users."), "age-restricted");
  assert.equal(code("spotipy.exceptions.SpotifyException: http status: 429, code:-1 - rate/request limit"), "rate-limit");
  assert.equal(code("LookupError: No results found for song: A - B"), "not-found");
  assert.equal(code("ERROR: [youtube] abc: Video unavailable"), "unavailable");
  assert.equal(
    code("WARNING: [youtube] n challenge solving failed: Some formats may be missing. Ensure you have a supported JavaScript runtime"),
    "js-runtime",
  );
  assert.equal(code("FFmpegError: Failed to convert A - B"), "ffmpeg");
  assert.equal(code("Invalid base62 id"), "bad-link");
  assert.equal(code("KeyError: 'x'"), "unknown");

  const detail = failureDetail([
    "╭──── Traceback (most recent call last) ────╮",
    "│ /site-packages/urllib3/connection.py:904 in connect │",
    "╰──────────────────────────────────────────╯",
    "During handling of the above exception, another exception occurred:",
    "SSLError: closed",
  ]);
  assert.equal(detail, "SSLError: closed");
  const failures = parseErrorsFile("2026-11-25-10-00-00\nhttps://open.spotify.com/track/abc - LookupError: No results found for song: X\n\n");
  assert.equal(failures.length, 1);
  assert.equal(failures[0].subject, "https://open.spotify.com/track/abc");
  assert.equal(failures[0].code, "not-found");
  assert.equal(failures[0].detail, "LookupError: No results found for song: X");
});

test('DEBUG lines (rich\'s time, level and source columns) and the real yt-dlp reason behind "YT-DLP download error"', () => {
  const pad = " ".repeat(40);
  // Exactly what spotDL 4.6.0's rich handler prints with --log-level DEBUG and the app's --log-format.
  assert.deepEqual(
    parseSpotdlLine(`[14:43:03] DEBUG    @@DEBUG@@ERROR: [youtube] lYBUbBu4W08: Sign in to confirm you’re not a bot. Use --cookies [x]${pad}base.py:408`),
    {
      type: "debug",
      message: "ERROR: [youtube] lYBUbBu4W08: Sign in to confirm you’re not a bot. Use --cookies [x]",
    },
  );
  assert.deepEqual(parseSpotdlLine(`[14:43:03] INFO     @@INFO@@Rick Astley - Never Gonna Give You Up: Downloading${pad}progress_handler.py:301`), {
    type: "song",
    name: "Rick Astley - Never Gonna Give You Up",
    stage: "downloading",
  });
  assert.deepEqual(
    parseSpotdlLine(`[14:43:03] ERROR    @@ERROR@@AudioProviderError: YT-DLP download error - https://music.youtube.com/watch?v=lYBUbBu4W08${pad}<string>:8`),
    {
      type: "error",
      message: "AudioProviderError: YT-DLP download error - https://music.youtube.com/watch?v=lYBUbBu4W08",
    },
  );
  assert.deepEqual(
    parseSpotdlLine(`[14:43:03] DEBUG    @@DEBUG@@Found 5 results${pad}base.py:120`),
    { type: "debug", message: "Found 5 results" },
    "DEBUG never becomes progress",
  );

  const generic = "AudioProviderError: YT-DLP download error - https://music.youtube.com/watch?v=lYBUbBu4W08";
  const debug = [
    "ERROR: [youtube] aaaaaaaaaaa: Video unavailable",
    "ERROR: [youtube] lYBUbBu4W08: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.",
    "Searching for Other - Song",
  ];
  assert.match(debugCause(generic, debug) ?? "", /lYBUbBu4W08: Sign in/, "the line of the same video, not the latest error");
  assert.equal(debugCause("LookupError: No results found", debug), null);
  const failure = withDebugCause({ subject: "https://open.spotify.com/track/x", code: "unknown", messageFa: "", messageEn: "", detail: generic }, debug);
  assert.equal(failure.code, "bot-check");
  assert.equal(failure.subject, "https://open.spotify.com/track/x");
  assert.match(failure.detail, /^ERROR: \[youtube\] lYBUbBu4W08: Sign in[^\n]*\nAudioProviderError/);
  const signature = withDebugCause({ code: "unknown", messageFa: "", messageEn: "", detail: generic }, [
    "yt_dlp.utils.DownloadError: ERROR: [youtube] zzzzzzzzzzz: nsig extraction failed: Some formats may be missing",
  ]);
  assert.equal(signature.code, "js-runtime", "no line for the video: the last yt-dlp error");
  const untouched = { code: "unknown" as const, messageFa: "a", messageEn: "b", detail: generic };
  assert.equal(withDebugCause(untouched, []), untouched);
});

test("engine update: only the Windows executable of a release with GitHub's SHA-256; versions compare by number", () => {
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
  const asset = pickWindowsAsset(release);
  assert.equal(asset.version, "4.6.1");
  assert.equal(asset.sha256, "a".repeat(64));
  assert.equal(asset.bytes, 46_939_120);
  const withAsset = (patch: Record<string, unknown>) => ({ ...release, assets: [{ ...release.assets[1], ...patch }] });
  assert.throws(() => pickWindowsAsset(withAsset({ digest: null })), /SHA-256/);
  assert.throws(() => pickWindowsAsset(withAsset({ browser_download_url: "https://evil.example/spotdl.exe" })), /address/);
  assert.throws(() => pickWindowsAsset(withAsset({ size: 1000 })), /size/);
  assert.throws(() => pickWindowsAsset({ ...release, assets: [release.assets[0]] }), /no Windows executable/);
  assert.throws(() => pickWindowsAsset({ ...release, tag_name: "nightly" }), /tag/);
  assert.equal(compareVersions("4.6.0", "4.5.2"), 1);
  assert.equal(compareVersions("v4.10.0", "4.9.9"), 1);
  assert.equal(compareVersions("4.6.0", "4.6"), 0);
  assert.equal(compareVersions("4.5.2", "4.6.0"), -1);
});

/* ---------------------------------------------------------------- */
/* A whole run against the stand-in engine                           */
/* ---------------------------------------------------------------- */

const downloads = path.join(workspace, "Music", "Reedance");
const logFile = path.join(workspace, "fake-spotdl.json");

test("status: ready with the engine, Deno and ffmpeg; each missing piece is named", () => {
  const ready = downloaderStatus();
  assert.equal(ready.ready, true);
  assert.equal(ready.engine.version, "4.6.0");
  assert.equal(ready.engine.source, "override");
  process.env.REEDANCE_DENO = path.join(workspace, "no-deno");
  process.env.REEDANCE_FFMPEG = path.join(workspace, "no-ffmpeg");
  try {
    const missing = downloaderStatus();
    // Outside the override the checkout's vendor/ folder may hold real tools; only assert what the override forces.
    if (!missing.deno) assert.ok(missing.problems.some((problem) => /Deno/.test(problem.en)));
    if (!missing.ffmpeg) assert.ok(missing.problems.some((problem) => /ffmpeg/.test(problem.en)));
  } finally {
    process.env.REEDANCE_DENO = fakeDeno;
    process.env.REEDANCE_FFMPEG = fakeFfmpeg;
  }
});

test("one song: saved in the folder with its name, progress on the way, Deno and ffmpeg on the engine's PATH, the job folder removed", async () => {
  process.env.FAKE_SPOTDL_LOG = logFile;
  const seen: DownloadProgress[] = [];
  const result = await runDownload([parseDownloadLink("https://open.spotify.com/track/OKTRACK0000000000000000".slice(0, 53))], {
    folder: downloads,
    onProgress: (progress) => seen.push(progress),
  });
  delete process.env.FAKE_SPOTDL_LOG;
  assert.equal(result.cancelled, false);
  assert.deepEqual(result.failures, []);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].name, "Good Artist - Good Song.wav");
  assert.equal(result.files[0].path, path.join(downloads, "Good Artist - Good Song.wav"));
  assert.ok(fs.readFileSync(result.files[0].path).equals(fs.readFileSync(downloadedAudio)));
  assert.equal(seen[0].phase, "starting");
  assert.ok(
    seen.some((progress) => progress.songs.some((song) => song.name === "Good Artist - Good Song")),
    "the song shows up in the progress",
  );
  assert.equal(seen.at(-1)?.phase, "finishing");

  const logged = JSON.parse(fs.readFileSync(logFile, "utf8")) as {
    args: string[];
    path: string;
    pythonioencoding: string;
    columns: string;
    httpsProxy: string | null;
  };
  const parts = logged.path.split(path.delimiter);
  assert.equal(parts[0], path.dirname(fakeDeno));
  assert.equal(parts[1], path.dirname(fakeFfmpeg));
  assert.equal(logged.args[logged.args.indexOf("--ffmpeg") + 1], fakeFfmpeg);
  assert.equal(logged.pythonioencoding, "utf-8");
  assert.equal(logged.httpsProxy, null);
  assert.deepEqual(fs.readdirSync(path.join(process.env.REEDANCE_STUDIO_ROOT!, "tmp")), [], "the job's own folder is removed");

  const again = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: downloads });
  assert.equal(again.files[0].name, "Good Artist - Good Song (2).wav", "an existing file is never overwritten");
});

test("a Persian song: its name reaches the progress list and the file name intact", async () => {
  const seen = new Set<string>();
  const result = await runDownload([parseDownloadLink("PERSIAN محسن چاوشی")], {
    folder: path.join(workspace, "persian"),
    onProgress: (progress) => {
      for (const song of progress.songs) seen.add(song.name);
      if (progress.message) seen.add(progress.message);
    },
  });
  assert.deepEqual(result.failures, []);
  assert.equal(result.files[0].name, "محسن چاوشی - امیر بی گزند.wav");
  assert.ok(fs.existsSync(result.files[0].path));
  assert.ok(seen.has("محسن چاوشی - امیر بی گزند"), [...seen].join(" | "));
  assert.ok(seen.has("PERSIAN محسن چاوشی"), "the query echo");
});

test("a playlist: the songs that came, and the one that did not with its reason", async () => {
  const result = await runDownload([parseDownloadLink("https://open.spotify.com/playlist/PLAYLIST00000000000000")], {
    folder: path.join(workspace, "playlist"),
  });
  assert.deepEqual(result.files.map((file) => file.name).sort(), ["A - One.wav", "B - Two.wav"]);
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].code, "not-found");
  assert.equal(result.failures[0].subject, "https://open.spotify.com/track/3333333333333333333333");
});

test("no connection: nothing saved, the reason names the host; YouTube's bot check is told apart", async () => {
  const offline = await runDownload([parseDownloadLink("NETFAIL - song")], { folder: path.join(workspace, "offline") });
  assert.equal(offline.files.length, 0);
  assert.equal(offline.failures.length, 1);
  assert.equal(offline.failures[0].code, "network");
  assert.match(offline.failures[0].messageFa, /music\.youtube\.com/);
  assert.match(offline.failures[0].detail, /SSLError/);
  assert.doesNotMatch(offline.failures[0].detail, /╭|│/);

  const bot = await runDownload([parseDownloadLink("BOTCHECK - song")], { folder: path.join(workspace, "bot") });
  assert.equal(bot.failures.length, 1);
  assert.equal(bot.failures[0].code, "bot-check");
  assert.match(bot.failures[0].detail, /^ERROR: \[youtube\] ccccccccccc: Sign in/, "the real reason, from spotDL's DEBUG line");
  assert.equal(bot.failures[0].subject, "https://open.spotify.com/track/4444444444444444444444");
});

test("stop: the engine and everything it started are ended, finished files stay, the next job can start", async () => {
  const pids = path.join(workspace, "pids.json");
  process.env.FAKE_SPOTDL_PIDS = pids;
  const job = runDownload([parseDownloadLink("HANG - song")], { folder: path.join(workspace, "hang") });
  await assert.rejects(runDownload([parseDownloadLink("Adele - Hello")], { folder: downloads }), /already running/);
  for (let index = 0; index < 100 && !fs.existsSync(pids); index += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(fs.existsSync(pids), "the stand-in engine started");
  const { grandchild } = JSON.parse(fs.readFileSync(pids, "utf8")) as { child: number; grandchild: number };
  assert.equal(cancelDownload(), true);
  const result = await job;
  delete process.env.FAKE_SPOTDL_PIDS;
  assert.equal(result.cancelled, true);
  assert.equal(result.files.length, 0);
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

test("settings reach the engine: the format, a proxy (environment) and an own Spotify app", async () => {
  setDownloaderOptions({ format: "mp3", proxy: "socks5://127.0.0.1:10808", spotifyClientId: "c".repeat(32) });
  setSpotifySecret("d".repeat(32));
  assert.equal(downloaderStatus().spotifySecretSet, true);
  process.env.FAKE_SPOTDL_LOG = logFile;
  try {
    await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: path.join(workspace, "settings") });
  } finally {
    delete process.env.FAKE_SPOTDL_LOG;
    setDownloaderOptions({ format: "m4a", proxy: "", spotifyClientId: "" });
    setSpotifySecret(null);
  }
  const logged = JSON.parse(fs.readFileSync(logFile, "utf8")) as { args: string[]; httpsProxy: string | null };
  assert.equal(logged.args[logged.args.indexOf("--format") + 1], "mp3");
  assert.equal(logged.httpsProxy, "socks5://127.0.0.1:10808");
  assert.ok(!logged.args.includes("--proxy"));
  assert.equal(logged.args[logged.args.indexOf("--client-secret") + 1], "d".repeat(32));
  assert.equal(downloaderStatus().spotifySecretSet, false);
  assert.throws(() => setDownloaderOptions({ cookieFile: path.join(workspace, "missing-cookies.txt") }), /not found/);
});

test("into a project: the downloaded song becomes the audio and its album art the cover, byte for byte", async () => {
  const imported = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  const projectId = imported.projectId;
  const result = await runDownload([parseDownloadLink("Good Artist - Good Song")], { folder: path.join(workspace, "project") });
  assert.equal(result.files.length, 1);
  const outcome = importSongAudio(projectId, result.files[0].path, { downloadedFrom: "search" });
  assert.equal(outcome.cover?.status, "applied");
  const media = readMedia(projectId)?.media;
  assert.ok(media?.coverPath);
  assert.equal(media?.coverSha256, hashFile(albumArt));
  assert.equal(media?.sourceName, "Good Artist - Good Song.wav");
});
