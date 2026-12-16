/**
 * «دانلود آهنگ از لینک» (1.0.64): a Spotify / YouTube Music / YouTube link (or "artist - title") goes in;
 * the song comes out with its title, artist, album and cover written into the file — which the song
 * import (1.0.63) then turns into the project cover. Shipped with Reedance Studio and Reedance Operator:
 *  - spotDL (https://github.com/spotDL/spotify-downloader, MIT) finds the song of a Spotify link or a search
 *    and its YouTube Music address (`save --preload`) — it does not download;
 *  - yt-dlp (https://github.com/yt-dlp/yt-dlp, Unlicense), the current release, downloads the audio, with
 *    Deno for YouTube's player challenges; YouTube links go to it directly;
 *  - ffmpeg writes the tags and the cover without re-encoding.
 *
 * Everything here is pure (no Node, no Electron): links, command lines, reading the engines' output, song
 * data, tags, progress and the plain-language explanation of failures. `src/main/songDownload.ts` runs it.
 */

/* ---------------------------------------------------------------- */
/* Options                                                           */
/* ---------------------------------------------------------------- */

/**
 * - `m4a`: the original AAC stream from YouTube Music, saved without re-encoding (best quality, smaller);
 * - `mp3`: converted to MP3 320 kb/s (for players that want MP3).
 */
export type DownloadFormat = "m4a" | "mp3";

export interface DownloaderOptions {
  /** Where finished songs are saved; "" = the default folder (Music/Reedance). */
  folder: string;
  format: DownloadFormat;
  /** "" = none; http://, https://, socks5:// or socks5h:// host:port (optionally user:pass@). */
  proxy: string;
  /** A Netscape cookies.txt exported from a browser signed in to YouTube; "" = none. */
  cookieFile: string;
  /** Own Spotify app (developer.spotify.com); "" = spotDL's built-in client. The secret is stored encrypted, apart. */
  spotifyClientId: string;
}

export const DEFAULT_DOWNLOADER_OPTIONS: DownloaderOptions = { folder: "", format: "m4a", proxy: "", cookieFile: "", spotifyClientId: "" };

const PROXY_RE = /^(https?|socks5h?|socks4a?):\/\/(?:[^\s@/]+@)?[A-Za-z0-9.-]+:\d{1,5}\/?$/;

export function isDownloadFormat(value: unknown): value is DownloadFormat {
  return value === "m4a" || value === "mp3";
}

export function cleanProxy(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (!PROXY_RE.test(text))
    throw new Error(
      "proxy must look like http://127.0.0.1:10809 or socks5://127.0.0.1:10808 / آدرس پروکسی باید مثل http://127.0.0.1:10809 یا socks5://127.0.0.1:10808 باشد",
    );
  return text.replace(/\/$/, "");
}

export function cleanSpotifyClientId(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (!/^[A-Za-z0-9]{16,64}$/.test(text)) throw new Error("the Spotify client ID is 32 letters and digits / شناسهٔ برنامهٔ اسپاتیفای ۳۲ حرف و رقم است");
  return text;
}

/** Merge a patch from the renderer into stored options; throws on a bad value. */
export function mergeDownloaderOptions(current: DownloaderOptions, patch: Partial<Record<keyof DownloaderOptions, unknown>>): DownloaderOptions {
  const next: DownloaderOptions = { ...current };
  if (patch.folder !== undefined) next.folder = typeof patch.folder === "string" ? patch.folder.trim() : "";
  if (patch.format !== undefined) {
    if (!isDownloadFormat(patch.format)) throw new Error("format must be m4a or mp3");
    next.format = patch.format;
  }
  if (patch.proxy !== undefined) next.proxy = cleanProxy(patch.proxy);
  if (patch.cookieFile !== undefined) next.cookieFile = typeof patch.cookieFile === "string" ? patch.cookieFile.trim() : "";
  if (patch.spotifyClientId !== undefined) next.spotifyClientId = cleanSpotifyClientId(patch.spotifyClientId);
  return next;
}

/** Stored JSON (any shape) → options; unknown or broken values fall back to the defaults. */
export function readDownloaderOptions(raw: unknown): DownloaderOptions {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const safe = <T>(read: () => T, fallback: T): T => {
    try {
      return read();
    } catch {
      return fallback;
    }
  };
  return {
    folder: typeof value.folder === "string" ? value.folder : "",
    format: isDownloadFormat(value.format) ? value.format : DEFAULT_DOWNLOADER_OPTIONS.format,
    proxy: safe(() => cleanProxy(value.proxy), ""),
    cookieFile: typeof value.cookieFile === "string" ? value.cookieFile : "",
    spotifyClientId: safe(() => cleanSpotifyClientId(value.spotifyClientId), ""),
  };
}

/* ---------------------------------------------------------------- */
/* Links                                                             */
/* ---------------------------------------------------------------- */

export type DownloadLinkKind =
  "spotify-track" | "spotify-album" | "spotify-playlist" | "spotify-artist" | "spotify-short" | "youtube-track" | "youtube-playlist" | "search";

export interface DownloadLink {
  kind: DownloadLinkKind;
  /** A canonical URL, or the search text. Spotify links and searches go to spotDL, YouTube links straight to yt-dlp. */
  query: string;
  /** One song (a track, a video or a search) — the only kind a project accepts. */
  single: boolean;
}

const SPOTIFY_ID = "[A-Za-z0-9]{22}";

/**
 * Recognise one line typed or pasted by the user. Spotify links lose the `/intl-xx/` part and the
 * tracking `?si=`; every YouTube watch link (www, m., youtu.be, shorts, music.) becomes one
 * music.youtube.com/watch?v= link of that one video (no radio / mix list). Anything that is not a link is
 * a search ("artist - title").
 */
export function parseDownloadLink(input: string): DownloadLink {
  const text = input.trim().replace(/^<|>$/g, "");
  if (!text) throw new Error("paste a link or type «artist - title» / لینک را بچسبانید یا «خواننده - نام آهنگ» را بنویسید");
  if (text.length > 1000) throw new Error("the link is too long / لینک بیش از حد بلند است");

  const uri = new RegExp(`^spotify:(track|album|playlist|artist):(${SPOTIFY_ID})$`).exec(text);
  if (uri) return spotify(uri[1], uri[2]);

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^(www\.|m\.|music\.|open\.)?(youtube\.com|youtu\.be|spotify\.com|spotify\.link)\//i.test(text)) {
    if (/^\w+:\/\//.test(text) || /\.(com|net|org|ir|be|link|fi|io)\//i.test(text)) throw unsupported(text);
    if (text.length > 200) throw new Error("search text is too long / متن جستجو بیش از حد بلند است");
    return { kind: "search", query: text.replace(/\s+/g, " "), single: true };
  }

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw unsupported(text);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw unsupported(text);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (host === "open.spotify.com" || host === "play.spotify.com") {
    const match = new RegExp(`^/(?:intl-[A-Za-z-]+/)?(?:embed/)?(track|album|playlist|artist)/(${SPOTIFY_ID})/?$`).exec(url.pathname);
    if (!match) throw new Error("this Spotify link is not a track, album, playlist or artist / این لینک اسپاتیفای آهنگ، آلبوم، پلی‌لیست یا خواننده نیست");
    return spotify(match[1], match[2]);
  }
  if (host === "spotify.link") {
    if (!/^\/[A-Za-z0-9]{6,20}\/?$/.test(url.pathname)) throw unsupported(text);
    // spotDL opens the short link itself; whether it is one song is known only after that.
    return { kind: "spotify-short", query: `https://spotify.link${url.pathname.replace(/\/$/, "")}`, single: false };
  }
  if (host === "spoti.fi") {
    throw new Error(
      "open this short link in the browser and copy the full open.spotify.com link / این لینک کوتاه را در مرورگر باز کنید و لینک کامل open.spotify.com را کپی کنید",
    );
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be") {
    const video = youtubeVideoId(host, url);
    if (video) return { kind: "youtube-track", query: `https://music.youtube.com/watch?v=${video}`, single: true };
    const list = url.searchParams.get("list");
    if ((url.pathname === "/playlist" || url.pathname === "/browse") && list && /^[A-Za-z0-9_-]{10,64}$/.test(list)) {
      if (!/^(PL|OLAK5uy_)/.test(list)) {
        throw new Error(
          "only YouTube playlists (PL…) and albums (OLAK5uy_…) can be downloaded, not mixes / فقط پلی‌لیست (PL…) و آلبوم (OLAK5uy_…) یوتیوب دانلود می‌شود، نه میکس",
        );
      }
      return { kind: "youtube-playlist", query: `https://music.youtube.com/playlist?list=${list}`, single: false };
    }
    throw new Error("this YouTube link is not a video or a playlist / این لینک یوتیوب ویدیو یا پلی‌لیست نیست");
  }
  throw unsupported(text);
}

function spotify(type: string, id: string): DownloadLink {
  const kind = `spotify-${type}` as DownloadLinkKind;
  return { kind, query: `https://open.spotify.com/${type}/${id}`, single: type === "track" };
}

function youtubeVideoId(host: string, url: URL): string | null {
  const valid = (value: string | null | undefined): string | null => (value && /^[A-Za-z0-9_-]{11}$/.test(value) ? value : null);
  if (host === "youtu.be") return valid(url.pathname.slice(1).replace(/\/$/, ""));
  if (url.pathname === "/watch") return valid(url.searchParams.get("v"));
  const short = /^\/(shorts|live|embed|v)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname);
  return short ? valid(short[2]) : null;
}

function unsupported(text: string): Error {
  const shown = text.length > 80 ? `${text.slice(0, 77)}…` : text;
  return new Error(`only Spotify, YouTube Music and YouTube links are supported: ${shown} / فقط لینک اسپاتیفای، یوتیوب موزیک و یوتیوب پشتیبانی می‌شود`);
}

/** Several links, one per line (blank lines and duplicates dropped). Each bad line is reported with its number. */
export function parseDownloadLinks(text: string, max = 50): DownloadLink[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) throw new Error("paste at least one link / حداقل یک لینک بچسبانید");
  if (lines.length > max) throw new Error(`at most ${max} links at a time / هر بار حداکثر ${max} لینک`);
  const seen = new Set<string>();
  const out: DownloadLink[] = [];
  lines.forEach((line, index) => {
    let link: DownloadLink;
    try {
      link = parseDownloadLink(line);
    } catch (error) {
      throw new Error(`line ${index + 1}: ${(error as Error).message}`);
    }
    if (!seen.has(link.query)) {
      seen.add(link.query);
      out.push(link);
    }
  });
  return out;
}

/** The search for a project's song from its draft: "artist - title". */
export function projectSearchQuery(title: string | undefined, artist: string | undefined): string | null {
  const name = (title ?? "").trim();
  const by = (artist ?? "").trim();
  if (!name) return null;
  return by ? `${by} - ${name}` : name;
}

/* ---------------------------------------------------------------- */
/* The engines' command lines                                        */
/* ---------------------------------------------------------------- */

/** Log lines carry this prefix (`--log-format`, `--progress-template`), so they are told apart from anything else. */
export const LOG_PREFIX = "@@";

/** spotDL's own --proxy accepts only http(s)://IPv4:port; any other proxy goes through the environment only. */
const SPOTDL_PROXY_RE = /^(http|https):\/\/(?:(\w+)(?::(\w+))?@)?((?:\d{1,3})(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/;

export interface SpotdlSaveInput {
  queries: string[];
  /** The UTF-8 JSON spotDL writes: one entry per song (null for a song it could not match). */
  saveFile: string;
  ffmpeg: string;
  cookieFile?: string;
  proxy?: string;
  spotify?: { clientId: string; clientSecret: string };
  threads?: number;
}

/**
 * spotDL only finds the songs — `save --preload`: each song's Spotify data plus its YouTube Music address.
 * It downloads nothing. Its executable carries the yt-dlp of its release day, and YouTube changes faster
 * than that: an old yt-dlp cannot solve YouTube's player challenges, and YouTube then slows the download
 * to a crawl or refuses it. The download is done by the current yt-dlp (ytdlpArgs), updated on its own.
 */
export function spotdlSaveArgs(input: SpotdlSaveInput): string[] {
  if (!input.queries.length) throw new Error("nothing to download");
  const args = [
    "save",
    ...input.queries,
    "--save-file",
    input.saveFile,
    // The YouTube Music address of each song, found now (spotDL's matching by title, artist and duration).
    "--preload",
    "--audio",
    "youtube-music",
    "youtube",
    // The draft has the lyrics: no lyric lookups (faster, one network failure less).
    "--lyrics",
    "--ffmpeg",
    input.ffmpeg,
    "--max-retries",
    "3",
    "--threads",
    String(Math.max(1, Math.min(8, Math.round(input.threads ?? 4)))),
    "--simple-tui",
    "--log-level",
    "INFO",
    "--log-format",
    // `%(message)a` = Python's ascii(message): spotDL's Windows executable writes in the ANSI code page
    // (PyInstaller ignores PYTHONIOENCODING / PYTHONUTF8), where Persian cannot be written at all; as an
    // ASCII literal every message arrives whole and decodePythonAscii gives the exact text back.
    `${LOG_PREFIX}%(levelname)s${LOG_PREFIX}%(message)a`,
  ];
  if (input.cookieFile) args.push("--cookie-file", input.cookieFile);
  if (input.proxy && SPOTDL_PROXY_RE.test(input.proxy)) args.push("--proxy", input.proxy);
  if (input.spotify && input.spotify.clientId && input.spotify.clientSecret) {
    args.push("--use-official-api", "--client-id", input.spotify.clientId, "--client-secret", input.spotify.clientSecret);
  }
  return args;
}

export interface YtdlpArgsInput {
  url: string;
  /** e.g. `C:\…\job\dl\3.%(ext)s` — the job's own folder; the audio, `3.info.json` and `3.jpg` land there. */
  outputTemplate: string;
  format: DownloadFormat;
  /** The folder of the bundled ffmpeg (yt-dlp repairs YouTube's DASH audio and converts with it). */
  ffmpegDir: string;
  /** The bundled Deno: yt-dlp solves YouTube's player challenges with it (without them YouTube throttles). */
  deno?: string;
  cookieFile?: string;
  proxy?: string;
}

/**
 * One song with the current yt-dlp. M4A: YouTube's AAC stream as it is (no re-encode); MP3: 320 kbit/s.
 * Four fragments at a time, generous retries, the progress as machine-readable lines, the video's data
 * (title, artist, album) and thumbnail next to it for YouTube links and as the cover fallback.
 */
export function ytdlpArgs(input: YtdlpArgsInput): string[] {
  const args = [
    input.url,
    "--no-playlist",
    "-f",
    input.format === "m4a" ? "bestaudio[ext=m4a]/bestaudio/best" : "bestaudio/best",
    "-x",
    "--audio-format",
    input.format,
    "--audio-quality",
    input.format === "m4a" ? "0" : "320K",
    "-o",
    input.outputTemplate,
    "--write-info-json",
    "--write-thumbnail",
    "--convert-thumbnails",
    "jpg",
    "--ffmpeg-location",
    input.ffmpegDir,
    "--concurrent-fragments",
    "4",
    "--retries",
    "10",
    "--fragment-retries",
    "10",
    "--extractor-retries",
    "3",
    "--socket-timeout",
    "30",
    "--no-mtime",
    "--no-overwrites",
    "--encoding",
    "utf-8",
    "--color",
    "never",
    "--newline",
    "--progress",
    "--progress-template",
    `download:${LOG_PREFIX}DL${LOG_PREFIX}%(progress.downloaded_bytes)s${LOG_PREFIX}%(progress.total_bytes)s${LOG_PREFIX}%(progress.total_bytes_estimate)s${LOG_PREFIX}%(progress.speed)s`,
    "--progress-template",
    `postprocess:${LOG_PREFIX}PP${LOG_PREFIX}%(progress.postprocessor)s${LOG_PREFIX}%(progress.status)s`,
  ];
  if (input.deno) args.push("--js-runtimes", `deno:${input.deno}`);
  if (input.cookieFile) args.push("--cookies", input.cookieFile);
  // yt-dlp takes any proxy itself (http, https, socks4, socks5).
  if (input.proxy) args.push("--proxy", input.proxy);
  return args;
}

/** The video ids of a YouTube playlist (ASCII only, one per line). */
export function ytdlpPlaylistArgs(input: { url: string; cookieFile?: string; proxy?: string; deno?: string }): string[] {
  const args = [input.url, "--flat-playlist", "--print", "id", "--encoding", "utf-8", "--color", "never", "--socket-timeout", "30", "--extractor-retries", "3"];
  if (input.deno) args.push("--js-runtimes", `deno:${input.deno}`);
  if (input.cookieFile) args.push("--cookies", input.cookieFile);
  if (input.proxy) args.push("--proxy", input.proxy);
  return args;
}

/** Environment for the engines: UTF-8 everywhere (song names in any script), no colours, no line wrapping, the proxy. */
export function spotdlEnv(base: Record<string, string | undefined>, extraPath: string[], pathSep: ";" | ":", proxy?: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) if (typeof value === "string") env[key] = value;
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  env[pathKey] = [...extraPath, env[pathKey] ?? ""].filter(Boolean).join(pathSep);
  Object.assign(env, { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1", NO_COLOR: "1", TERM: "dumb", COLUMNS: "4000", LINES: "200", PYTHONUNBUFFERED: "1" });
  for (const key of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) delete env[key];
  if (proxy) for (const key of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) env[key] = proxy;
  return env;
}

/* ---------------------------------------------------------------- */
/* Reading the engines' output                                       */
/* ---------------------------------------------------------------- */

export type SpotdlEvent =
  | { type: "query"; query: string }
  | { type: "found"; count: number; list: string }
  | { type: "matched"; name: string; url: string }
  | { type: "error"; message: string }
  | { type: "warning"; message: string }
  | { type: "info"; message: string }
  | { type: "raw"; line: string };

/**
 * The text of a Python `ascii()` literal (`'...'` or `"..."` with \xNN, \uNNNN, \UNNNNNNNN, \n …);
 * anything that is not such a literal is returned as it is.
 */
export function decodePythonAscii(text: string): string {
  const quoted = /^(['"])(.*)\1$/s.exec(text);
  if (!quoted) return text;
  const simple: Record<string, string> = { "\\": "\\", "'": "'", '"': '"', n: "\n", r: "\r", t: "\t", a: "\u0007", b: "\b", f: "\f", v: "\v", "0": "\0" };
  return quoted[2].replace(/\\(U[0-9a-fA-F]{8}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\\'"abfnrtv0])/g, (_, escape: string) => {
    if (escape.length === 1) return simple[escape];
    const code = parseInt(escape.slice(1), 16);
    return escape[0] === "U" ? (code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd") : String.fromCharCode(code);
  });
}

export function parseSpotdlLine(raw: string): SpotdlEvent | null {
  const line = raw.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").replace(/\s+$/, "");
  if (!line.trim()) return null;
  // Rich may put a time and a level column before the message and the source ("save.py:61") after it.
  const prefixed = new RegExp(`${LOG_PREFIX}([A-Z]+)${LOG_PREFIX}(.*)$`).exec(line);
  if (!prefixed) return { type: "raw", line: line.trim() };
  const level = prefixed[1];
  const message = decodePythonAscii(prefixed[2].replace(/\s{2,}\S+:\d+$/, "").trim()).trim();
  if (level === "ERROR" || level === "CRITICAL") return { type: "error", message };
  if (level === "WARNING") return { type: "warning", message };
  let match = /^Processing query: (.+)$/.exec(message);
  if (match) return { type: "query", query: match[1].trim() };
  match = /^Found (\d+) songs in (.+?)(?: \((?:Playlist|Album|Artist|Saved|YTMusic\w*|\w+)\))?$/.exec(message);
  if (match) return { type: "found", count: Number(match[1]), list: match[2] };
  match = /^Found url for (.+): (https?:\/\/\S+)$/.exec(message);
  if (match) return { type: "matched", name: match[1], url: match[2] };
  return { type: "info", message };
}

/** The song spotDL could not match, from "Could not find a match for <name>". */
export function unmatchedSong(message: string): string | null {
  return /^Could not find a match for (.+)$/.exec(message)?.[1] ?? /^(.+) generated an exception: /.exec(message)?.[1] ?? null;
}

export type YtdlpEvent =
  | { type: "progress"; downloaded: number; total: number | null; speed: number | null }
  | { type: "postprocess"; name: string; status: string }
  | { type: "error"; message: string }
  | { type: "warning"; message: string }
  | { type: "raw"; line: string };

export function parseYtdlpLine(raw: string): YtdlpEvent | null {
  const line = raw.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").trim();
  if (!line) return null;
  const number = (value: string | undefined): number | null => {
    const parsed = Number(value);
    return value && value !== "NA" && value !== "None" && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  let match = new RegExp(`^${LOG_PREFIX}DL${LOG_PREFIX}([^@]*)${LOG_PREFIX}([^@]*)${LOG_PREFIX}([^@]*)${LOG_PREFIX}([^@]*)$`).exec(line);
  if (match) return { type: "progress", downloaded: number(match[1]) ?? 0, total: number(match[2]) ?? number(match[3]), speed: number(match[4]) };
  match = new RegExp(`^${LOG_PREFIX}PP${LOG_PREFIX}([^@]*)${LOG_PREFIX}([^@]*)$`).exec(line);
  if (match) return { type: "postprocess", name: match[1], status: match[2] };
  match = /^ERROR:\s*(.*)$/.exec(line);
  if (match) return { type: "error", message: `ERROR: ${match[1]}` };
  match = /^WARNING:\s*(.*)$/.exec(line);
  if (match) return { type: "warning", message: match[1] };
  return { type: "raw", line };
}

/* ---------------------------------------------------------------- */
/* Song data, file names, tags                                       */
/* ---------------------------------------------------------------- */

export interface SongMeta {
  title: string;
  artists: string[];
  album?: string;
  albumArtist?: string;
  /** "2009", "2009-10-25". */
  date?: string;
  trackNumber?: number;
  trackCount?: number;
  discNumber?: number;
  discCount?: number;
  genre?: string;
  isrc?: string;
  /** Spotify's album art (640×640 JPEG). */
  coverUrl?: string;
  durationS?: number;
  publisher?: string;
  copyright?: string;
  /** Where the data came from (the Spotify or YouTube page). */
  source?: string;
}

export interface FoundSong {
  meta: SongMeta;
  /** The YouTube Music / YouTube address yt-dlp downloads. */
  downloadUrl: string;
}

const text = (value: unknown, max = 300): string | undefined => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);
const positive = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined);
const httpsUrl = (value: unknown): string | undefined => (typeof value === "string" && /^https:\/\/[^\s]+$/.test(value) ? value : undefined);

/** spotDL's save file (`save --preload`): the songs it matched. Entries without a YouTube address are skipped. */
export function songsFromSaveFile(json: string): FoundSong[] {
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) throw new Error("spotDL's song list is not a list");
  const out: FoundSong[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const song = entry as Record<string, unknown>;
    const downloadUrl = httpsUrl(song.download_url);
    const title = text(song.name);
    if (!downloadUrl || !/^https:\/\/(?:music\.|www\.|m\.)?youtube\.com\/|^https:\/\/youtu\.be\//.test(downloadUrl) || !title) continue;
    const artists = Array.isArray(song.artists) ? song.artists.map((artist) => text(artist, 120)).filter((artist): artist is string => !!artist) : [];
    const genres = Array.isArray(song.genres) ? song.genres.map((genre) => text(genre, 60)).filter((genre): genre is string => !!genre) : [];
    const meta: SongMeta = { title, artists: artists.length ? artists : [text(song.artist, 120) ?? ""].filter(Boolean) };
    const album = text(song.album_name);
    const albumArtist = text(song.album_artist, 120);
    const date = text(song.date, 10) ?? (positive(song.year) ? String(song.year) : undefined);
    const optional: Partial<SongMeta> = {
      album,
      albumArtist,
      date: date && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(date) ? date : undefined,
      trackNumber: positive(song.track_number),
      trackCount: positive(song.tracks_count),
      discNumber: positive(song.disc_number),
      discCount: positive(song.disc_count),
      genre: genres[0],
      isrc: text(song.isrc, 20),
      coverUrl: httpsUrl(song.cover_url),
      durationS: positive(song.duration),
      publisher: text(song.publisher, 120),
      copyright: text(song.copyright_text),
      source: httpsUrl(song.url),
    };
    for (const [key, value] of Object.entries(optional)) if (value !== undefined) (meta as unknown as Record<string, unknown>)[key] = value;
    out.push({ meta, downloadUrl });
  }
  return out;
}

const NOISE =
  /\s*[([](?:official\s*(?:music\s*|lyric\s*|audio\s*|hd\s*)?(?:video|audio|visualizer)?|lyrics?(?:\s*video)?|audio|hd|hq|4k|music\s*video|video\s*clip|visualizer|موزیک\s*ویدیو|متن\s*آهنگ)[)\]]\s*/giu;

/**
 * The song data of a YouTube video from yt-dlp's `.info.json`: YouTube Music's own track / artist / album
 * when it has them, else "Artist - Title" read from the video title, else the channel as the artist.
 */
export function songFromYtInfo(info: unknown, fallbackUrl: string): SongMeta {
  const value = info && typeof info === "object" ? (info as Record<string, unknown>) : {};
  const channel = (text(value.uploader, 120) ?? text(value.channel, 120) ?? "").replace(/\s+-\s+Topic$/i, "");
  const listed = Array.isArray(value.artists) ? value.artists.map((artist) => text(artist, 120)).filter((artist): artist is string => !!artist) : [];
  const artistField = text(value.artist, 200) ?? text(value.creator, 200);
  let title = text(value.track) ?? "";
  let artists = listed.length ? listed : artistField ? artistField.split(/\s*,\s*/).filter(Boolean) : [];
  if (!title) {
    const videoTitle = (text(value.title) ?? "")
      .replace(NOISE, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    const split = /^(.+?)\s+[-–—]\s+(.+)$/.exec(videoTitle);
    if (split && !artists.length) {
      artists = [split[1].trim()];
      title = split[2].trim();
    } else title = videoTitle;
  }
  if (!artists.length && channel) artists = [channel];
  const meta: SongMeta = { title: title || "Unknown", artists };
  const album = text(value.album);
  if (album) meta.album = album;
  const releaseDate = text(value.release_date, 8);
  const year = positive(value.release_year);
  if (releaseDate && /^\d{8}$/.test(releaseDate)) meta.date = `${releaseDate.slice(0, 4)}-${releaseDate.slice(4, 6)}-${releaseDate.slice(6, 8)}`;
  else if (year) meta.date = String(year);
  const duration = positive(value.duration);
  if (duration) meta.durationS = duration;
  meta.source = httpsUrl(value.webpage_url) ?? fallbackUrl;
  return meta;
}

export function displayName(meta: SongMeta): string {
  return meta.artists.length ? `${meta.artists.join(", ")} - ${meta.title}` : meta.title;
}

/** A Windows-safe file name (no \ / : * ? " < > |, no control characters, no reserved names), at most 150 characters. */
export function safeFileBase(name: string): string {
  let base = name
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(base)) base = `_${base}`;
  if (base.length > 150)
    base = base
      .slice(0, 150)
      .trim()
      .replace(/[. ]+$/, "");
  return base || "song";
}

/** ffmpeg: the downloaded audio stream as it is (no re-encode) + the cover + the song's tags. */
export function ffmpegTagArgs(input: { audio: string; cover?: string; output: string; meta: SongMeta; format: DownloadFormat }): string[] {
  const { meta } = input;
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", input.audio];
  if (input.cover) args.push("-i", input.cover);
  args.push("-map", "0:a:0");
  if (input.cover) args.push("-map", "1:v:0");
  args.push("-c", "copy", "-map_metadata", "-1");
  if (input.format === "mp3") args.push("-id3v2_version", "3");
  if (input.cover) {
    if (input.format === "m4a") args.push("-disposition:v:0", "attached_pic");
    else args.push("-metadata:s:v", "title=Album cover", "-metadata:s:v", "comment=Cover (front)");
  }
  const tags: [string, string | undefined][] = [
    ["title", meta.title],
    ["artist", meta.artists.join(", ") || undefined],
    ["album", meta.album],
    ["album_artist", meta.albumArtist],
    ["date", meta.date],
    ["track", meta.trackNumber ? (meta.trackCount ? `${meta.trackNumber}/${meta.trackCount}` : String(meta.trackNumber)) : undefined],
    ["disc", meta.discNumber ? (meta.discCount ? `${meta.discNumber}/${meta.discCount}` : String(meta.discNumber)) : undefined],
    ["genre", meta.genre],
    ["copyright", meta.copyright],
    ["publisher", input.format === "mp3" ? meta.publisher : undefined],
    ["comment", meta.source],
  ];
  for (const [key, value] of tags) if (value) args.push("-metadata", `${key}=${value}`);
  if (input.format === "m4a") args.push("-movflags", "+faststart");
  args.push(input.output);
  return args;
}

/** ffmpeg: a YouTube thumbnail (16:9 around the album art) cut to its centre square, as JPEG. */
export function ffmpegSquareCoverArgs(input: string, output: string): string[] {
  return ["-hide_banner", "-loglevel", "error", "-y", "-i", input, "-vf", "crop='min(iw,ih)':'min(iw,ih)'", "-frames:v", "1", "-q:v", "2", output];
}

/* ---------------------------------------------------------------- */
/* Progress shown to the user                                        */
/* ---------------------------------------------------------------- */

export type SongStage = "searching" | "queued" | "downloading" | "converting" | "embedding" | "done" | "error";

export interface DownloadSongProgress {
  name: string;
  stage: SongStage;
  percent: number;
  /** Bytes per second while downloading. */
  speed?: number;
}

export interface DownloadProgress {
  /** `engine`: an engine update is being downloaded. */
  phase: "starting" | "reading" | "downloading" | "finishing" | "engine";
  /** Songs in the job, once known (null before). */
  total: number | null;
  completed: number;
  songs: DownloadSongProgress[];
  /** 0..100 for the engine update. */
  percent?: number;
  message?: string;
}

const STAGE_FLOOR: Record<SongStage, number> = { searching: 3, queued: 8, downloading: 10, converting: 88, embedding: 95, done: 100, error: 100 };

/** Folds the engines' events into the progress snapshot the renderer shows. */
export class ProgressBoard {
  private songs = new Map<string, DownloadSongProgress>();
  private total: number | null = null;
  private phase: DownloadProgress["phase"] = "starting";
  private found = 0;
  private singles = 0;
  private message: string | undefined;

  constructor(private readonly queries: DownloadLink[]) {
    this.singles = queries.filter((link) => link.single).length;
    if (queries.every((link) => link.single)) this.total = queries.length;
  }

  reading(message?: string): void {
    this.phase = "reading";
    if (message) this.message = message;
  }

  /** A list (album, playlist) of `count` songs replaces its one link in the total. */
  foundList(count: number): void {
    this.found += count;
    this.total = this.found + this.singles;
  }

  setTotal(total: number): void {
    this.total = total;
  }

  /** `fraction` (0..1) moves a downloading song inside its stage; the bar never goes back. */
  song(key: string, name: string, stage: SongStage, fraction?: number, speed?: number): void {
    if (stage === "downloading" || stage === "converting" || stage === "embedding") this.phase = "downloading";
    const known = this.songs.get(key);
    const floor = STAGE_FLOOR[stage];
    const inside = stage === "downloading" && fraction !== undefined ? 10 + Math.round(Math.min(1, Math.max(0, fraction)) * 75) : floor;
    const percent = stage === "error" || stage === "done" ? 100 : Math.max(known?.percent ?? 0, floor, inside);
    this.songs.set(key, { name, stage, percent, ...(stage === "downloading" && speed ? { speed } : {}) });
  }

  rename(key: string, name: string): void {
    const known = this.songs.get(key);
    if (known) this.songs.set(key, { ...known, name });
  }

  finishing(): void {
    this.phase = "finishing";
  }

  snapshot(): DownloadProgress {
    const songs = [...this.songs.values()];
    return {
      phase: this.phase,
      total: this.total,
      completed: songs.filter((song) => song.stage === "done" || song.stage === "error").length,
      songs: songs.slice(-200),
      ...(this.message ? { message: this.message } : {}),
    };
  }

  get links(): DownloadLink[] {
    return this.queries;
  }
}

/* ---------------------------------------------------------------- */
/* Results and failures                                              */
/* ---------------------------------------------------------------- */

export interface DownloadedFile {
  path: string;
  name: string;
  bytes: number;
  extension: string;
  /** Title, artist, album and cover written into the file (false: ffmpeg could not, the audio is as downloaded). */
  tagged: boolean;
}

export type DownloadFailureCode =
  "network" | "bot-check" | "rate-limit" | "not-found" | "age-restricted" | "unavailable" | "ffmpeg" | "js-runtime" | "bad-link" | "engine" | "unknown";

export interface DownloadFailure {
  code: DownloadFailureCode;
  /** The song or link it concerns, when known. */
  subject?: string;
  messageFa: string;
  messageEn: string;
  /** The engine's own words (last lines), for support. */
  detail: string;
}

export interface DownloadResult {
  folder: string;
  files: DownloadedFile[];
  failures: DownloadFailure[];
  cancelled: boolean;
}

interface Explanation {
  code: DownloadFailureCode;
  fa: string;
  en: string;
}

/**
 * Plain-language reason for a failure from the engines' words (spotDL, yt-dlp). The first matching rule wins, so the
 * rules go from the most specific to the most general.
 */
export function explainFailure(text: string): Explanation {
  const host =
    /host='([^']+)'/.exec(text)?.[1] ??
    /(?:https?:\/\/)?((?:[a-z0-9-]+\.)*(?:spotify\.com|youtube\.com|googlevideo\.com|ytimg\.com|spotify\.link))/i.exec(text)?.[1];
  if (/confirm your age|age[- ]restricted|inappropriate for some users/i.test(text)) {
    return {
      code: "age-restricted",
      fa: "این ویدیو محدودیت سنی دارد. در «تنظیمات دانلود» فایل کوکی یک حساب گوگلِ واردشده (cookies.txt) را بدهید.",
      en: "The video is age-restricted. Give the cookies.txt of a signed-in Google account in the download settings.",
    };
  }
  if (/Sign in to confirm|not a bot|confirm you(?:'|’)?re not a bot|HTTP Error 403|403: Forbidden/i.test(text)) {
    return {
      code: "bot-check",
      fa: "یوتیوب این درخواست را ربات تشخیص داد. سرور یا آی‌پی فیلترشکن را عوض کنید، یا در «تنظیمات دانلود» فایل کوکی یوتیوب (cookies.txt) را بدهید.",
      en: "YouTube took the request for a bot. Switch the VPN server / IP, or give a YouTube cookies.txt in the download settings.",
    };
  }
  if (/rate.?limit|Too Many Requests|\b429\b|retry.?after/i.test(text)) {
    return {
      code: "rate-limit",
      fa: "اسپاتیفای موقتاً درخواست‌ها را محدود کرده است. چند دقیقه بعد دوباره امتحان کنید، یا در «تنظیمات دانلود» شناسه و رمز برنامهٔ اسپاتیفای خودتان را بدهید.",
      en: "Spotify is rate-limiting for now. Try again in a few minutes, or give your own Spotify app ID and secret in the download settings.",
    };
  }
  if (
    /MaxRetryError|ConnectionError|ConnectTimeout|ReadTimeout|SSLError|SSLZeroReturnError|Failed to establish a new connection|getaddrinfo failed|Name or service not known|Temporary failure in name resolution|NameResolutionError|Connection (?:reset|refused|aborted)|timed out|ProxyError|Unable to connect|nodename nor servname/i.test(
      text,
    )
  ) {
    const where = host ? ` (${host})` : "";
    return {
      code: "network",
      fa: `اتصال به اینترنت یا سرور${where} برقرار نشد. فیلترشکن را روشن کنید یا در «تنظیمات دانلود» پروکسی بدهید، بعد دوباره امتحان کنید.`,
      en: `Could not connect${where}. Turn on the VPN or set a proxy in the download settings, then try again.`,
    };
  }
  if (/LookupError|No results found|Could not find a match|no matching|Could not get metadata for YouTube Music link/i.test(text)) {
    return {
      code: "not-found",
      fa: "آهنگ پیدا نشد یا نسخهٔ مطمئنی از آن در یوتیوب موزیک نبود. لینک اسپاتیفای همان آهنگ را بدهید، یا لینک یوتیوبِ نسخهٔ درست را.",
      en: "The song was not found, or no reliable match was on YouTube Music. Give the song's Spotify link, or the YouTube link of the right version.",
    };
  }
  if (/Video unavailable|This video is not available|Private video|has been removed|not available in your country|members-only|Premieres in/i.test(text)) {
    return {
      code: "unavailable",
      fa: "این ویدیو در دسترس نیست (خصوصی، حذف‌شده یا محدود به کشور). لینک دیگری از همان آهنگ بدهید.",
      en: "The video is not available (private, removed or limited by country). Give another link of the same song.",
    };
  }
  if (/Deno|JavaScript runtime|js[_-]?runtime|n challenge|nsig|signature (?:extraction|function)|Requested format is not available/i.test(text)) {
    return {
      code: "js-runtime",
      fa: "یوتیوب روش پخشش را عوض کرده و yt-dlp فعلی نتوانست صوت را باز کند. برنامه روزی یک‌بار نسخهٔ تازه را خودش می‌گیرد؛ برای همین حالا در «تنظیمات دانلود» دکمهٔ «بررسی نسخهٔ تازه» را بزنید.",
      en: 'YouTube changed how it serves audio and the current yt-dlp could not open it. The app fetches the newest one once a day; to get it now, use "check for new versions" in the download settings.',
    };
  }
  if (/FFmpegError|ffmpeg/i.test(text)) {
    return {
      code: "ffmpeg",
      fa: "تبدیل صوت با ffmpeg انجام نشد. قالب M4A را امتحان کنید یا نصب‌کنندهٔ تازه را نصب کنید.",
      en: "ffmpeg could not convert the audio. Try the M4A format, or reinstall the app.",
    };
  }
  if (/Invalid (?:url|id|base62)|404|not found|non existing id|Unsupported URL/i.test(text)) {
    return {
      code: "bad-link",
      fa: "لینک معتبر نیست یا آهنگ دیگر وجود ندارد. لینک را دوباره از اسپاتیفای یا یوتیوب کپی کنید.",
      en: "The link is not valid or the song no longer exists. Copy it again from Spotify or YouTube.",
    };
  }
  return { code: "unknown", fa: "دانلود انجام نشد. جزئیات خطا را ببینید و دوباره امتحان کنید.", en: "The download failed. See the details and try again." };
}

/** The lines worth showing from an engine's output: tracebacks lose their frame boxes, the tail is kept. */
export function failureDetail(lines: string[], max = 6): string {
  // The exception lines ("SSLError: …", "ERROR: [youtube] …") say it all when there are any. On Windows the
  // traceback around them may be rich's box, its ASCII form (| +--) or Python's plain one.
  const exceptions = lines.map((line) => line.trim()).filter((line) => /^(?:[A-Za-z_][\w.]*(?:Error|Exception|Warning|Exit)|ERROR):\s/.test(line));
  if (exceptions.length) return [...new Set(exceptions)].slice(-max).join("\n").slice(0, 1500);
  const kept = lines
    // Rich draws a traceback as a box: every frame line starts with a border; only the lines after it matter.
    .filter((line) => !/^\s*(?:[│╭╰┃┏┗|]|\+[-=+])/.test(line))
    .map((line) => line.replace(/^[\s│╭╰─┃┏┗━]+|[\s│╮╯─┃┓┛━]+$/g, "").trim())
    .filter((line) => line && !/^(Traceback|During handling|The above exception|❱|\d+ │)/.test(line) && !/^File "|site-packages|\.py:\d+/.test(line));
  return kept.slice(-max).join("\n").slice(0, 1500);
}

/** One failure from an engine's error line. */
export function failureFrom(text: string, subject?: string): DownloadFailure {
  const explained = explainFailure(text);
  const fromList = /^(https?:\/\/\S+) - (.+)$/.exec(text.trim());
  return {
    code: explained.code,
    ...(subject ? { subject } : fromList ? { subject: fromList[1] } : {}),
    messageFa: explained.fa,
    messageEn: explained.en,
    detail: (fromList ? fromList[2] : text).trim().slice(0, 1500),
  };
}

/* ---------------------------------------------------------------- */
/* Engines                                                           */
/* ---------------------------------------------------------------- */

/** spotDL finds the songs; yt-dlp downloads them. Each is shipped pinned and can be updated in the app. */
export type EngineTool = "spotdl" | "ytdlp";

export interface ToolInfo {
  /** e.g. "4.6.0" (spotDL), "2026.12.12" (yt-dlp); null when unknown. */
  version: string | null;
  /** `bundled`: shipped with the installer; `updated`: a newer release fetched in the app; `override`: REEDANCE_SPOTDL / REEDANCE_YTDLP. */
  source: "bundled" | "updated" | "override" | "missing";
}

export interface DownloaderEngineInfo {
  spotdl: ToolInfo;
  ytdlp: ToolInfo;
  denoVersion: string | null;
}

export interface DownloaderStatus {
  /** Both engines, Deno and ffmpeg are present. */
  ready: boolean;
  /** What is missing, in plain words (FA / EN). */
  problems: { fa: string; en: string }[];
  engine: DownloaderEngineInfo;
  deno: boolean;
  ffmpeg: boolean;
  options: DownloaderOptions;
  /** The folder songs go to (the default one when options.folder is ""). */
  folder: string;
  spotifySecretSet: boolean;
  running: boolean;
}

export interface ToolUpdate {
  tool: EngineTool;
  current: string | null;
  latest: string;
  newer: boolean;
  bytes: number;
  publishedAt: string;
  notesUrl: string;
}

export interface DownloaderUpdateCheck {
  tools: ToolUpdate[];
  /** Any of them has a newer release. */
  newer: boolean;
}

/** "4.6.0" > "4.5.2", "2026.12.12" > "2026.12.6"; non-numeric parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const parts = (value: string): number[] =>
    value
      .replace(/^v/i, "")
      .split(/[.+-]/)
      .map((part) => Number.parseInt(part, 10) || 0);
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

const RELEASES: Record<EngineTool, { tag: RegExp; asset: (version: string) => string; url: RegExp; repo: string; name: string }> = {
  spotdl: {
    tag: /^v(\d{1,3}\.\d{1,3}\.\d{1,3})$/,
    asset: (version) => `spotdl-${version}-win32.exe`,
    url: /^https:\/\/github\.com\/spotDL\/spotify-downloader\/releases\/download\//,
    repo: "spotDL/spotify-downloader",
    name: "spotDL",
  },
  ytdlp: {
    tag: /^(\d{4}\.\d{2}\.\d{2}(?:\.\d+)?)$/,
    asset: () => "yt-dlp.exe",
    url: /^https:\/\/github\.com\/yt-dlp\/yt-dlp\/releases\/download\//,
    repo: "yt-dlp/yt-dlp",
    name: "yt-dlp",
  },
};

export function releasesApiUrl(tool: EngineTool): string {
  return `https://api.github.com/repos/${RELEASES[tool].repo}/releases/latest`;
}

/** The Windows executable of an engine's GitHub release, with the SHA-256 GitHub publishes for it. */
export function pickWindowsAsset(
  release: unknown,
  tool: EngineTool,
): { version: string; name: string; url: string; bytes: number; sha256: string; publishedAt: string; notesUrl: string } {
  const spec = RELEASES[tool];
  const value = release && typeof release === "object" ? (release as Record<string, unknown>) : {};
  const tag = typeof value.tag_name === "string" ? value.tag_name : "";
  const version = spec.tag.exec(tag)?.[1];
  if (!version) throw new Error(`unexpected ${spec.name} release tag: ${tag || "none"}`);
  const assets = Array.isArray(value.assets) ? (value.assets as Record<string, unknown>[]) : [];
  const asset = assets.find((item) => item && item.name === spec.asset(version));
  if (!asset) throw new Error(`${spec.name} ${version} has no Windows executable yet / نسخهٔ ${version} هنوز فایل ویندوز ندارد`);
  const digest = typeof asset.digest === "string" ? asset.digest : "";
  const sha256 = /^sha256:([a-f0-9]{64})$/.exec(digest)?.[1];
  if (!sha256) throw new Error(`GitHub gave no SHA-256 for the ${spec.name} executable; the update is not safe to install`);
  const url = typeof asset.browser_download_url === "string" ? asset.browser_download_url : "";
  if (!spec.url.test(url)) throw new Error(`unexpected download address for the ${spec.name} executable`);
  const bytes = typeof asset.size === "number" ? asset.size : 0;
  if (bytes < 5_000_000 || bytes > 400_000_000) throw new Error(`unexpected size of the ${spec.name} executable`);
  return {
    version,
    name: String(asset.name),
    url,
    bytes,
    sha256,
    publishedAt: typeof value.published_at === "string" ? value.published_at : "",
    notesUrl: typeof value.html_url === "string" ? value.html_url : `https://github.com/${spec.repo}/releases/tag/${tag}`,
  };
}
