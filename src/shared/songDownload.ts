/**
 * «دانلود آهنگ از لینک» (1.0.64): spotDL (https://github.com/spotDL/spotify-downloader, MIT) ships with
 * Reedance Studio and Reedance Operator. A Spotify / YouTube Music / YouTube link (or "artist - title")
 * goes in; the song comes out with its metadata and album cover embedded — which the song import
 * (1.0.63) then turns into the project cover.
 *
 * Everything here is pure (no Node, no Electron): link recognition, the spotDL command line, the
 * reading of spotDL's log and the plain-language explanation of its failures. The main process
 * (`src/main/songDownload.ts`) runs the engine.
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
  /** What spotDL is given: a canonical URL, or the search text. */
  query: string;
  /** One song (a track, a video or a search) — the only kind a project accepts. */
  single: boolean;
}

const SPOTIFY_ID = "[A-Za-z0-9]{22}";

/**
 * Recognise one line typed or pasted by the user. Spotify links lose the `/intl-xx/` part and the
 * tracking `?si=`; every YouTube watch link (www, m., youtu.be, shorts, music.) becomes a
 * music.youtube.com link — spotDL reads the song from YouTube Music, and treats a plain
 * youtube.com/watch link as search text. Anything that is not a link is a search ("artist - title").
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
/* The spotDL command line                                           */
/* ---------------------------------------------------------------- */

/** spotDL log lines carry this prefix (`--log-format`), so they are told apart from tracebacks. */
export const LOG_PREFIX = "@@";

export interface SpotdlArgsInput {
  queries: string[];
  /** Folder the job writes into (empty, per job). */
  outputDir: string;
  /** Path separator of the platform the engine runs on. */
  sep: "/" | "\\";
  format: DownloadFormat;
  ffmpeg: string;
  errorsFile: string;
  cookieFile?: string;
  proxy?: string;
  spotify?: { clientId: string; clientSecret: string };
  threads?: number;
}

/** spotDL's own --proxy accepts only http(s)://IPv4:port; any other proxy goes through the environment only. */
const SPOTDL_PROXY_RE = /^(http|https):\/\/(?:(\w+)(?::(\w+))?@)?((?:\d{1,3})(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/;

export function spotdlArgs(input: SpotdlArgsInput): string[] {
  if (!input.queries.length) throw new Error("nothing to download");
  const output = `${input.outputDir.replace(/[\\/]+$/, "")}${input.sep}{artists} - {title}.{output-ext}`;
  const args = [
    "download",
    ...input.queries,
    "--output",
    output,
    "--format",
    input.format,
    // m4a: the stream is kept as it is (no re-encode); mp3: the best MP3.
    "--bitrate",
    input.format === "m4a" ? "disable" : "320k",
    "--ffmpeg",
    input.ffmpeg,
    // YouTube Music first (the official audio), YouTube when it has nothing.
    "--audio",
    "youtube-music",
    "youtube",
    // The draft has the lyrics: no lyric lookups (faster, one network failure less).
    "--lyrics",
    "--overwrite",
    "force",
    "--max-retries",
    "3",
    "--threads",
    String(Math.max(1, Math.min(8, Math.round(input.threads ?? 3)))),
    "--simple-tui",
    // DEBUG: spotDL logs the real yt-dlp error only there ("YT-DLP download error" hides it); the app
    // keeps those lines apart and uses them to explain a failure (debugCause), never as progress.
    "--log-level",
    "DEBUG",
    "--log-format",
    // `%(message)a` = Python's ascii(message): spotDL's Windows executable writes in the ANSI code page
    // (PyInstaller ignores PYTHONIOENCODING / PYTHONUTF8), where Persian cannot be written at all; as an
    // ASCII literal every message arrives whole and decodePythonAscii gives the exact text back.
    `${LOG_PREFIX}%(levelname)s${LOG_PREFIX}%(message)a`,
    "--print-errors",
    "--save-errors",
    input.errorsFile,
  ];
  if (input.cookieFile) args.push("--cookie-file", input.cookieFile);
  if (input.proxy && SPOTDL_PROXY_RE.test(input.proxy)) args.push("--proxy", input.proxy);
  if (input.spotify && input.spotify.clientId && input.spotify.clientSecret) {
    args.push("--use-official-api", "--client-id", input.spotify.clientId, "--client-secret", input.spotify.clientSecret);
  }
  return args;
}

/** Environment for the engine: UTF-8 everywhere (song names in any script), no colours, no line wrapping, the proxy. */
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
/* Reading the log                                                   */
/* ---------------------------------------------------------------- */

export type SongStage = "searching" | "meta" | "downloading" | "converting" | "embedding" | "done" | "skipped" | "error";

const STAGES: Record<string, SongStage> = {
  "Searching for song": "searching",
  "Getting audio meta": "meta",
  Downloading: "downloading",
  Converting: "converting",
  "Embedding metadata": "embedding",
  Done: "done",
  Skipped: "skipped",
  Error: "error",
};

/** spotDL's own percentages for each stage (download/progress_handler.py). */
export const STAGE_PERCENT: Record<SongStage, number> = {
  searching: 25,
  meta: 40,
  downloading: 70,
  converting: 80,
  embedding: 95,
  done: 100,
  skipped: 100,
  error: 100,
};

export type SpotdlEvent =
  | { type: "query"; query: string }
  | { type: "found"; count: number; list: string }
  | { type: "song"; name: string; stage: SongStage }
  | { type: "overall"; completed: number; total: number }
  | { type: "downloaded"; name: string; url: string }
  | { type: "error"; message: string }
  | { type: "warning"; message: string }
  | { type: "info"; message: string }
  | { type: "debug"; message: string }
  | { type: "raw"; line: string };

/**
 * The text of a Python `ascii()` literal (`'...'` or `"..."` with \\xNN, \\uNNNN, \\UNNNNNNNN, \\n …);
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
  // At DEBUG, rich puts a time and a level column before the message and the source ("downloader.py:412")
  // right-aligned after it.
  const prefixed = new RegExp(`${LOG_PREFIX}([A-Z]+)${LOG_PREFIX}(.*)$`).exec(line);
  if (!prefixed) return { type: "raw", line: line.trim() };
  const level = prefixed[1];
  const message = decodePythonAscii(prefixed[2].replace(/\s{2,}\S+:\d+$/, "").trim());
  if (level === "DEBUG") return { type: "debug", message };
  if (level === "ERROR" || level === "CRITICAL") return { type: "error", message: message.trim() };
  if (level === "WARNING") return { type: "warning", message: message.trim() };
  let match = /^Processing query: (.+)$/.exec(message);
  if (match) return { type: "query", query: match[1].trim() };
  match = /^Found (\d+) songs in (.+?)(?: \((?:Playlist|Album|Artist|Saved|YTMusic\w*|\w+)\))?$/.exec(message);
  if (match) return { type: "found", count: Number(match[1]), list: match[2] };
  match = /^(\d+)\/(\d+) complete$/.exec(message);
  if (match) return { type: "overall", completed: Number(match[1]), total: Number(match[2]) };
  match = /^Downloaded "(.+)": (\S*)$/.exec(message);
  if (match) return { type: "downloaded", name: match[1], url: match[2] };
  match = /^(.+): (Searching for song|Getting audio meta|Downloading|Converting|Embedding metadata|Done|Skipped|Error)$/.exec(message);
  if (match) return { type: "song", name: match[1], stage: STAGES[match[2]] };
  return { type: "info", message: message.trim() };
}

/* ---------------------------------------------------------------- */
/* Progress shown to the user                                        */
/* ---------------------------------------------------------------- */

export interface DownloadSongProgress {
  name: string;
  stage: SongStage;
  percent: number;
}

export interface DownloadProgress {
  /** `engine`: an engine update is being downloaded. */
  phase: "starting" | "reading" | "downloading" | "finishing" | "engine";
  /** Songs in the job, once spotDL knows (null before). */
  total: number | null;
  completed: number;
  songs: DownloadSongProgress[];
  /** 0..100 for the engine update. */
  percent?: number;
  message?: string;
}

/** Folds spotDL events into the progress snapshot the renderer shows. */
export class ProgressBoard {
  private songs = new Map<string, DownloadSongProgress>();
  private total: number | null = null;
  private completed = 0;
  private phase: DownloadProgress["phase"] = "starting";
  private found = 0;
  private singles = 0;
  private message: string | undefined;

  constructor(private readonly queries: DownloadLink[]) {
    this.singles = queries.filter((link) => link.single).length;
    if (queries.every((link) => link.single)) this.total = queries.length;
  }

  apply(event: SpotdlEvent): void {
    switch (event.type) {
      case "query":
        this.phase = "reading";
        this.message = event.query;
        break;
      case "found":
        this.found += event.count;
        this.total = this.found + this.singles;
        break;
      case "overall":
        this.total = event.total;
        this.completed = event.completed;
        this.phase = "downloading";
        break;
      case "song": {
        this.phase = "downloading";
        const known = this.songs.get(event.name);
        const percent = Math.max(known?.percent ?? 0, STAGE_PERCENT[event.stage]);
        this.songs.set(event.name, { name: event.name, stage: event.stage, percent: event.stage === "error" ? 100 : percent });
        break;
      }
      case "downloaded": {
        const known = this.songs.get(event.name);
        this.songs.set(event.name, { name: event.name, stage: "done", percent: 100 });
        if (!known || known.stage !== "done")
          this.completed = Math.max(
            this.completed,
            [...this.songs.values()].filter((song) => song.stage === "done" || song.stage === "skipped" || song.stage === "error").length,
          );
        break;
      }
      default:
        break;
    }
  }

  finishing(): void {
    this.phase = "finishing";
  }

  snapshot(): DownloadProgress {
    return {
      phase: this.phase,
      total: this.total,
      completed: this.completed,
      songs: [...this.songs.values()].slice(-200),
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
}

export type DownloadFailureCode =
  "network" | "bot-check" | "rate-limit" | "not-found" | "age-restricted" | "unavailable" | "ffmpeg" | "js-runtime" | "bad-link" | "engine" | "unknown";

export interface DownloadFailure {
  code: DownloadFailureCode;
  /** The song or link it concerns, when known. */
  subject?: string;
  messageFa: string;
  messageEn: string;
  /** spotDL's own words (last lines), for support. */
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
 * Plain-language reason for a failure from spotDL's words. The first matching rule wins, so the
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
      fa: "یوتیوب روش پخشش را عوض کرده و موتور فعلی نتوانست صوت را باز کند. در «تنظیمات دانلود» دکمهٔ «بررسی نسخهٔ تازهٔ موتور» را بزنید.",
      en: 'YouTube changed how it serves audio and the current engine could not open it. Use "check for a new engine" in the download settings.',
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

/** The lines worth showing from spotDL's output: tracebacks lose their frame boxes, the tail is kept. */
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

/** One failure from a line of spotDL's error list ("<url> - <Error>: <message>") or a log error. */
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

/** spotDL's --save-errors file: a time stamp line, then one "<url> - <Error>: <message>" per failed song. */
export function parseErrorsFile(text: string): DownloadFailure[] {
  const out: DownloadFailure[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}$/.test(trimmed)) continue;
    out.push(failureFrom(trimmed));
  }
  return out;
}

/* ---------------------------------------------------------------- */
/* Engine                                                            */
/* ---------------------------------------------------------------- */

/** The video id in a YouTube / YouTube Music address. */
function videoId(text: string): string | null {
  return /(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{11})/.exec(text)?.[1] ?? null;
}

/**
 * spotDL turns every yt-dlp failure into "AudioProviderError: YT-DLP download error - <url>" and logs the
 * real reason (the bot check, an age limit, a signature change…) only at DEBUG, just before. This finds
 * that reason for the failure's video, from the DEBUG messages of the run.
 */
export function debugCause(detail: string, debug: readonly string[]): string | null {
  if (!/YT-DLP download error/i.test(detail)) return null;
  const id = videoId(detail);
  const looksLikeError = (line: string): boolean =>
    /ERROR:|Error\b|error:|Sign in|unavailable|not available|forbidden|\b403\b|\b429\b/i.test(line) && !/YT-DLP download error/i.test(line);
  for (let index = debug.length - 1; index >= 0; index -= 1) {
    const line = debug[index];
    if (id && line.includes(id) && looksLikeError(line)) return line.slice(0, 800);
  }
  for (let index = debug.length - 1; index >= 0; index -= 1) {
    if (/^(?:ERROR:|yt_dlp\.utils\.\w+Error|\w*DownloadError)/.test(debug[index])) return debug[index].slice(0, 800);
  }
  return null;
}

/** A failure with the real yt-dlp reason added and explained again (unchanged when there is none). */
export function withDebugCause(failure: DownloadFailure, debug: readonly string[]): DownloadFailure {
  const cause = debugCause(failure.detail, debug);
  if (!cause) return failure;
  const explained = explainFailure(cause);
  return { ...failure, code: explained.code, messageFa: explained.fa, messageEn: explained.en, detail: `${cause}\n${failure.detail}`.slice(0, 1500) };
}

export interface DownloaderEngineInfo {
  /** spotDL version, e.g. "4.6.0"; null when unknown. */
  version: string | null;
  /** `bundled`: shipped with the installer; `updated`: a newer release fetched in the app; `override`: REEDANCE_SPOTDL. */
  source: "bundled" | "updated" | "override" | "missing";
  denoVersion: string | null;
}

export interface DownloaderStatus {
  /** Engine, Deno and ffmpeg are all present. */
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

export interface DownloaderUpdateCheck {
  current: string | null;
  latest: string;
  newer: boolean;
  bytes: number;
  publishedAt: string;
  notesUrl: string;
}

/** "4.6.0" > "4.5.2"; non-numeric parts count as 0. */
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

/** The Windows asset of a spotDL GitHub release ("spotdl-4.6.0-win32.exe") with the sha256 GitHub publishes for it. */
export function pickWindowsAsset(release: unknown): {
  version: string;
  name: string;
  url: string;
  bytes: number;
  sha256: string;
  publishedAt: string;
  notesUrl: string;
} {
  const value = release && typeof release === "object" ? (release as Record<string, unknown>) : {};
  const tag = typeof value.tag_name === "string" ? value.tag_name : "";
  const version = tag.replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`unexpected spotDL release tag: ${tag || "none"}`);
  const assets = Array.isArray(value.assets) ? (value.assets as Record<string, unknown>[]) : [];
  const asset = assets.find((item) => item && item.name === `spotdl-${version}-win32.exe`);
  if (!asset) throw new Error(`spotDL ${version} has no Windows executable yet / نسخهٔ ${version} هنوز فایل ویندوز ندارد`);
  const digest = typeof asset.digest === "string" ? asset.digest : "";
  const sha256 = /^sha256:([a-f0-9]{64})$/.exec(digest)?.[1];
  if (!sha256) throw new Error("GitHub gave no SHA-256 for the spotDL executable; the update is not safe to install");
  const url = typeof asset.browser_download_url === "string" ? asset.browser_download_url : "";
  if (!/^https:\/\/github\.com\/spotDL\/spotify-downloader\/releases\/download\//.test(url))
    throw new Error("unexpected download address for the spotDL executable");
  const bytes = typeof asset.size === "number" ? asset.size : 0;
  if (bytes < 5_000_000 || bytes > 400_000_000) throw new Error("unexpected size of the spotDL executable");
  return {
    version,
    name: String(asset.name),
    url,
    bytes,
    sha256,
    publishedAt: typeof value.published_at === "string" ? value.published_at : "",
    notesUrl: typeof value.html_url === "string" ? value.html_url : `https://github.com/spotDL/spotify-downloader/releases/tag/${tag}`,
  };
}
