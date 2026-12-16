import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { bundledTool, bundledToolDir } from "./bundledTool";
import { flushNow, getSetting, setSetting } from "./db";
import { studioRoot } from "./paths";
import {
  DEFAULT_DOWNLOADER_OPTIONS,
  ProgressBoard,
  compareVersions,
  displayName,
  explainFailure,
  failureDetail,
  failureFrom,
  ffmpegSquareCoverArgs,
  ffmpegTagArgs,
  mergeDownloaderOptions,
  parseSpotdlLine,
  parseYtdlpLine,
  pickWindowsAsset,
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
  type DownloadFailure,
  type DownloadFormat,
  type DownloadLink,
  type DownloadProgress,
  type DownloadResult,
  type DownloadedFile,
  type DownloaderEngineInfo,
  type DownloaderOptions,
  type DownloaderStatus,
  type DownloaderUpdateCheck,
  type EngineTool,
  type SongMeta,
  type ToolInfo,
  type ToolUpdate,
} from "../shared/songDownload";

/**
 * The song downloader (1.0.64), shipped with both apps in resources/spotdl (scripts/fetch-spotdl.mjs):
 *  - spotDL finds the song of a Spotify link or a search and its YouTube Music address (`save --preload`);
 *  - yt-dlp — the current release, updated in the app once a day — downloads the audio (YouTube links go
 *    straight to it), with Deno for YouTube's player challenges: without them YouTube throttles the
 *    download to a crawl, which is what spotDL's own frozen yt-dlp ran into;
 *  - ffmpeg writes title, artist, album and cover into the file without re-encoding.
 * One job at a time; up to three songs download in parallel, each with four fragments at a time. A job works
 * in a folder of its own, so the result is exactly the files that appear there; the engines' output only
 * drives the progress and the explanation of a failure.
 */

const OPTIONS_KEY = "downloader.options";
const SECRET_KEY = "downloader.spotifySecret";
const ENGINE_KEYS: Record<EngineTool, string> = { spotdl: "downloader.engine.spotdl", ytdlp: "downloader.engine.ytdlp" };
const YTDLP_CHECKED_KEY = "downloader.ytdlpCheckedAt";
/** yt-dlp follows YouTube's changes within days: its newest release is looked for once a day. */
const AUTO_UPDATE_MS = 24 * 3600_000;
/** No output for this long = the process is stuck (a dead connection): stop it. */
const STALL_MS = 4 * 60_000;
/** Songs downloading at the same time. */
const PARALLEL = 3;
const AUDIO_OUT = new Set([".m4a", ".mp3"]);
const EXE_BASE: Record<EngineTool, string> = { spotdl: "spotdl", ytdlp: "yt-dlp" };
const TOOL_NAME: Record<EngineTool, string> = { spotdl: "spotDL", ytdlp: "yt-dlp" };

/* ---------------------------------------------------------------- */
/* Options and the Spotify secret                                    */
/* ---------------------------------------------------------------- */

/** Electron's API, or null under plain Node (tests): requiring the npm package there would try to download Electron. */
function electron(): Record<string, unknown> | null {
  if (!process.versions.electron) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("electron") as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function downloaderOptions(): DownloaderOptions {
  const raw = getSetting(OPTIONS_KEY);
  try {
    return readDownloaderOptions(raw ? JSON.parse(raw) : {});
  } catch {
    return { ...DEFAULT_DOWNLOADER_OPTIONS };
  }
}

export function setDownloaderOptions(patch: Partial<Record<keyof DownloaderOptions, unknown>>): DownloaderOptions {
  const next = mergeDownloaderOptions(downloaderOptions(), patch);
  if (next.cookieFile && !isFile(next.cookieFile)) throw new Error("the cookies file was not found / فایل کوکی پیدا نشد");
  setSetting(OPTIONS_KEY, JSON.stringify(next));
  flushNow();
  return next;
}

interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(bytes: Buffer): string;
}

function safeStorage(): SafeStorageLike | null {
  const loaded = electron() as { safeStorage?: SafeStorageLike } | null;
  return loaded?.safeStorage && typeof loaded.safeStorage.isEncryptionAvailable === "function" ? loaded.safeStorage : null;
}

/** The Spotify app secret, encrypted with Windows DPAPI (safeStorage) like the Gemini keys; null clears it. */
export function setSpotifySecret(secret: string | null): void {
  const text = (secret ?? "").trim();
  if (!text) {
    setSetting(SECRET_KEY, "");
    flushNow();
    return;
  }
  if (!/^[A-Za-z0-9]{16,64}$/.test(text)) throw new Error("the Spotify client secret is 32 letters and digits / رمز برنامهٔ اسپاتیفای ۳۲ حرف و رقم است");
  const storage = safeStorage();
  const value =
    storage && storage.isEncryptionAvailable()
      ? `enc:${storage.encryptString(text).toString("base64")}`
      : `plain:${Buffer.from(text, "utf8").toString("base64")}`;
  setSetting(SECRET_KEY, value);
  flushNow();
}

function spotifySecret(): string | null {
  const raw = getSetting(SECRET_KEY) ?? "";
  try {
    if (raw.startsWith("enc:")) return safeStorage()?.decryptString(Buffer.from(raw.slice(4), "base64")) ?? null;
    if (raw.startsWith("plain:")) return Buffer.from(raw.slice(6), "base64").toString("utf8");
  } catch {
    return null;
  }
  return null;
}

/** Music/Reedance (or ~/Music/Reedance outside Electron). */
export function defaultDownloadFolder(): string {
  const app = (electron() as { app?: { getPath(name: string): string } } | null)?.app;
  if (app && typeof app.getPath === "function") return path.join(app.getPath("music"), "Reedance");
  return path.join(os.homedir(), "Music", "Reedance");
}

export function downloadFolder(options = downloaderOptions()): string {
  return options.folder ? path.resolve(options.folder) : defaultDownloadFolder();
}

/* ---------------------------------------------------------------- */
/* Engines                                                           */
/* ---------------------------------------------------------------- */

interface EngineRecord {
  version: string;
  file: string;
  sha256: string;
  bytes: number;
  installedAt: string;
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function toolsDir(tool: EngineTool): string {
  return path.join(studioRoot(), "tools", tool);
}

function engineRecord(tool: EngineTool): EngineRecord | null {
  const raw = getSetting(ENGINE_KEYS[tool]);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw) as EngineRecord;
    if (typeof record.file !== "string" || typeof record.version !== "string") return null;
    const file = path.join(toolsDir(tool), path.basename(record.file));
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size === record.bytes ? { ...record, file } : null;
  } catch {
    return null;
  }
}

function bundledBuild(): { spotdl?: string; ytdlp?: string; deno?: string } {
  const dir = bundledToolDir("spotdl");
  if (!dir) return {};
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "BUILD.json"), "utf8")) as { spotdl?: string; ytdlp?: string; deno?: string };
  } catch {
    return {};
  }
}

function toolPath(tool: EngineTool, build: { spotdl?: string; ytdlp?: string }): { file: string | null; info: ToolInfo } {
  const env = tool === "spotdl" ? "REEDANCE_SPOTDL" : "REEDANCE_YTDLP";
  const override = process.env[env]?.trim();
  if (override) return { file: isFile(override) ? path.resolve(override) : null, info: { version: process.env[`${env}_VERSION`] ?? null, source: "override" } };
  const updated = engineRecord(tool);
  if (updated) return { file: updated.file, info: { version: updated.version, source: "updated" } };
  const bundled = bundledTool("spotdl", EXE_BASE[tool]);
  return { file: bundled, info: { version: bundled ? (build[tool] ?? null) : null, source: bundled ? "bundled" : "missing" } };
}

interface Tools {
  spotdl: string | null;
  ytdlp: string | null;
  deno: string | null;
  ffmpeg: string | null;
  info: DownloaderEngineInfo;
}

function tools(): Tools {
  const build = bundledBuild();
  const spotdl = toolPath("spotdl", build);
  const ytdlp = toolPath("ytdlp", build);
  return {
    spotdl: spotdl.file,
    ytdlp: ytdlp.file,
    deno: bundledTool("spotdl", "deno", "REEDANCE_DENO"),
    ffmpeg: bundledTool("ffmpeg", "ffmpeg", "REEDANCE_FFMPEG"),
    info: { spotdl: spotdl.info, ytdlp: ytdlp.info, denoVersion: build.deno ?? null },
  };
}

/** The running job (for "stop") and every process it started. */
let job: { cancelled: boolean } | null = null;
const active = new Set<ChildProcess>();
let updating: Promise<unknown> | null = null;

export function downloaderStatus(): DownloaderStatus {
  const found = tools();
  const options = downloaderOptions();
  const problems: { fa: string; en: string }[] = [];
  if (!found.ytdlp)
    problems.push({
      fa: "موتور دانلود (yt-dlp) در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.",
      en: "The download engine (yt-dlp) is missing from this installation; reinstall the app.",
    });
  if (!found.spotdl)
    problems.push({
      fa: "جستجوگر آهنگ (spotDL) در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.",
      en: "The song finder (spotDL) is missing from this installation; reinstall the app.",
    });
  if (!found.ffmpeg)
    problems.push({ fa: "ffmpeg در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.", en: "ffmpeg is missing from this installation; reinstall the app." });
  if (!found.deno)
    problems.push({
      fa: "Deno (لازم برای یوتیوب) در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.",
      en: "Deno (needed for YouTube) is missing from this installation; reinstall the app.",
    });
  maybeAutoUpdate();
  return {
    ready: problems.length === 0,
    problems,
    engine: found.info,
    deno: !!found.deno,
    ffmpeg: !!found.ffmpeg,
    options,
    folder: downloadFolder(options),
    spotifySecretSet: !!spotifySecret(),
    running: job !== null,
  };
}

/** Starts a program. A .js/.mjs engine (tests) runs on this process's own Node / Electron-as-Node. */
function spawnEngine(engine: string, args: string[], env: Record<string, string>): ChildProcess {
  const script = /\.(c|m)?js$/i.test(engine);
  const command = script ? process.execPath : engine;
  const argv = script ? [engine, ...args] : args;
  return spawn(command, argv, {
    env: script ? { ...env, ELECTRON_RUN_AS_NODE: "1" } : env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    // Its own process group outside Windows, so the whole tree can be stopped (see killTree).
    detached: process.platform !== "win32",
  });
}

/**
 * Stop a program with everything it started. The engines' Windows executables are PyInstaller one-file
 * programs: the process we started unpacks Python and runs it as a child, so killing only the first
 * process would leave the download running.
 */
function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(-child.pid!, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    }
  }, 3000).unref();
}

export function cancelDownload(): boolean {
  if (!job) return false;
  job.cancelled = true;
  for (const child of active) killTree(child);
  return true;
}

interface RunOutcome {
  code: number | null;
  error: Error | null;
  stalled: boolean;
  /** The last lines of output (both streams). */
  tail: string[];
}

/** Run a program to its end, line by line; stopped when it prints nothing for STALL_MS. */
function runProcess(exe: string, args: string[], env: Record<string, string>, onLine: (line: string) => void): Promise<RunOutcome> {
  return new Promise((resolve) => {
    const tail: string[] = [];
    let stalled = false;
    let error: Error | null = null;
    let child: ChildProcess;
    try {
      child = spawnEngine(exe, args, env);
    } catch (thrown) {
      resolve({ code: null, error: thrown as Error, stalled: false, tail });
      return;
    }
    active.add(child);
    let watchdog = setTimeout(stall, STALL_MS);
    function stall(): void {
      stalled = true;
      killTree(child);
    }
    const buffers = { out: "", err: "" };
    const onText = (which: "out" | "err", chunk: string): void => {
      clearTimeout(watchdog);
      watchdog = setTimeout(stall, STALL_MS);
      buffers[which] += chunk;
      const lines = buffers[which].split(/\r?\n|\r/);
      buffers[which] = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        tail.push(line.trim());
        if (tail.length > 80) tail.shift();
        onLine(line);
      }
    };
    // Decoded as streams: a Persian song name split across two chunks stays whole.
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => onText("out", chunk));
    child.stderr?.on("data", (chunk: string) => onText("err", chunk));
    child.on("error", (thrown) => {
      error = thrown;
    });
    child.on("close", (code) => {
      clearTimeout(watchdog);
      active.delete(child);
      for (const which of ["out", "err"] as const) {
        if (buffers[which].trim()) {
          tail.push(buffers[which].trim());
          onLine(buffers[which]);
        }
      }
      resolve({ code, error, stalled, tail });
    });
  });
}

/** "name.m4a" → "name (2).m4a" … until the name is free. */
function freeName(folder: string, name: string): string {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let candidate = name;
  for (let index = 2; fs.existsSync(path.join(folder, candidate)); index += 1) candidate = `${base} (${index})${ext}`;
  return candidate;
}

function moveFile(from: string, to: string): void {
  try {
    fs.renameSync(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    fs.copyFileSync(from, to);
    fs.rmSync(from, { force: true });
  }
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** Spotify's album art (JPEG/PNG, at most 8 MB) into `target`; null when it cannot be had. */
async function fetchCover(url: string, target: string): Promise<string | null> {
  try {
    const response = await webFetch()(url, { headers: { "User-Agent": "Reedance-Studio" }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if ((!jpeg && !png) || bytes.length > 8 * 1024 * 1024) return null;
    const file = png ? target.replace(/\.jpg$/i, ".png") : target;
    fs.writeFileSync(file, bytes);
    return file;
  } catch {
    return null;
  }
}

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await work(item);
    }
  });
  await Promise.all(lanes);
}

function failureOf(lines: string[], subject: string | undefined, fallback: string): DownloadFailure {
  const detail = failureDetail(lines) || fallback;
  const explained = explainFailure(lines.join("\n") || fallback);
  return { code: explained.code, ...(subject ? { subject } : {}), messageFa: explained.fa, messageEn: explained.en, detail };
}

const isYoutubeLink = (link: DownloadLink): boolean => link.kind === "youtube-track" || link.kind === "youtube-playlist";

export interface DownloadRunOptions {
  /** Overrides the folder of the options (used by tests). */
  folder?: string;
  onProgress?: (progress: DownloadProgress) => void;
}

interface Item {
  key: string;
  name: string;
  url: string;
  /** From spotDL (Spotify data); YouTube links get theirs from yt-dlp's .info.json. */
  meta?: SongMeta;
}

/**
 * Download the given links / searches. Resolves with what was saved and what failed; rejects only when
 * nothing could start (an engine missing, another job running) — a song that fails is a `failures`
 * entry, not an exception.
 */
export async function runDownload(links: DownloadLink[], run: DownloadRunOptions = {}): Promise<DownloadResult> {
  if (!links.length) throw new Error("nothing to download / چیزی برای دانلود نیست");
  if (job) throw new Error("a download is already running; wait for it or stop it / یک دانلود در جریان است؛ صبر کنید یا آن را متوقف کنید");
  const found = tools();
  const searches = links.filter((link) => !isYoutubeLink(link));
  const missing = [!found.ytdlp ? "yt-dlp" : null, !found.ffmpeg ? "ffmpeg" : null, searches.length && !found.spotdl ? "spotDL" : null].filter(Boolean);
  if (missing.length)
    throw new Error(
      downloaderStatus()
        .problems.map((problem) => problem.fa)
        .join(" ") || `missing: ${missing.join(", ")}`,
    );
  const ytdlp = found.ytdlp!;
  const ffmpeg = found.ffmpeg!;
  const options = downloaderOptions();
  const folder = run.folder ? path.resolve(run.folder) : downloadFolder(options);
  fs.mkdirSync(folder, { recursive: true });

  const tmpRoot = path.join(studioRoot(), "tmp");
  fs.mkdirSync(tmpRoot, { recursive: true });
  const jobDir = fs.mkdtempSync(path.join(tmpRoot, "download-"));
  const dlDir = path.join(jobDir, "dl");
  const outDir = path.join(jobDir, "out");
  fs.mkdirSync(dlDir);
  fs.mkdirSync(outDir);

  const cookieFile = options.cookieFile && isFile(options.cookieFile) ? options.cookieFile : undefined;
  const proxy = options.proxy || undefined;
  // The engines find Deno and ffmpeg on PATH too (spotDL checks for ffmpeg there before anything else).
  const extraPath = [found.deno ? path.dirname(found.deno) : null, path.dirname(ffmpeg)].filter((dir): dir is string => !!dir);
  const env = spotdlEnv(process.env, extraPath, path.delimiter === ";" ? ";" : ":", proxy);

  const board = new ProgressBoard(links);
  let lastSent = 0;
  let lastKey = "";
  let pending: NodeJS.Timeout | null = null;
  // At most five updates a second — except a new phase or message, which is shown at once.
  const send = (force = false): void => {
    if (!run.onProgress) return;
    const snapshot = board.snapshot();
    const key = `${snapshot.phase}\u0000${snapshot.message ?? ""}`;
    const now = Date.now();
    if (!force && key === lastKey && now - lastSent < 200) {
      if (!pending) pending = setTimeout(() => ((pending = null), send(true)), 200);
      return;
    }
    lastSent = now;
    lastKey = key;
    run.onProgress(snapshot);
  };
  send(true);

  const state = { cancelled: false };
  job = state;
  const files: DownloadedFile[] = [];
  const failures: DownloadFailure[] = [];
  const items: Item[] = [];

  try {
    // 1. Spotify links and searches: spotDL finds each song and its YouTube Music address.
    if (searches.length) {
      const saveFile = path.join(jobDir, "songs.spotdl");
      const errors: string[] = [];
      const unmatched: { name: string; message: string }[] = [];
      const secret = options.spotifyClientId ? spotifySecret() : null;
      board.reading(searches[0].query);
      send();
      const outcome = await runProcess(
        found.spotdl!,
        spotdlSaveArgs({
          queries: searches.map((link) => link.query),
          saveFile,
          ffmpeg,
          ...(cookieFile ? { cookieFile } : {}),
          ...(proxy ? { proxy } : {}),
          ...(options.spotifyClientId && secret ? { spotify: { clientId: options.spotifyClientId, clientSecret: secret } } : {}),
        }),
        env,
        (line) => {
          const event = parseSpotdlLine(line);
          if (!event) return;
          if (event.type === "query") board.reading(event.query);
          else if (event.type === "found") board.foundList(event.count);
          else if (event.type === "matched") board.reading(event.name);
          else if (event.type === "error") {
            const name = unmatchedSong(event.message);
            if (name) {
              unmatched.push({ name, message: event.message });
              board.song(`x:${name}`, name, "error");
            } else errors.push(event.message);
          }
          send();
        },
      );
      if (state.cancelled) return { folder, files, failures, cancelled: true };
      let songs: ReturnType<typeof songsFromSaveFile> = [];
      try {
        if (isFile(saveFile)) songs = songsFromSaveFile(fs.readFileSync(saveFile, "utf8"));
      } catch {
        songs = [];
      }
      for (const song of unmatched) failures.push(failureFrom(song.message, song.name));
      if (outcome.error) {
        failures.push({
          code: "engine",
          messageFa: "جستجوگر آهنگ (spotDL) اجرا نشد. نصب‌کنندهٔ تازه را نصب کنید؛ اگر آنتی‌ویروس آن را قرنطینه کرده، پوشهٔ نصب را مجاز کنید.",
          messageEn: "The song finder (spotDL) did not start. Reinstall the app; if an antivirus quarantined it, allow the install folder.",
          detail: outcome.error.message,
        });
      } else if (!songs.length && !unmatched.length) {
        failures.push(failureOf([...errors, ...outcome.tail], undefined, outcome.stalled ? "no answer for several minutes" : `exit code ${outcome.code}`));
      }
      for (const song of songs) items.push({ key: `s:${items.length}`, name: displayName(song.meta), url: song.downloadUrl, meta: song.meta });
    }

    // 2. YouTube links go to yt-dlp directly; a playlist is read first.
    for (const link of links.filter(isYoutubeLink)) {
      if (state.cancelled) break;
      if (link.kind === "youtube-track") {
        items.push({ key: `y:${items.length}`, name: link.query, url: link.query });
        continue;
      }
      board.reading(link.query);
      send();
      const ids: string[] = [];
      const outcome = await runProcess(
        ytdlp,
        ytdlpPlaylistArgs({ url: link.query, ...(cookieFile ? { cookieFile } : {}), ...(proxy ? { proxy } : {}), ...(found.deno ? { deno: found.deno } : {}) }),
        env,
        (line) => {
          const id = line.trim();
          if (/^[\w-]{11}$/.test(id) && !ids.includes(id)) ids.push(id);
        },
      );
      if (!ids.length) {
        if (!state.cancelled)
          failures.push(failureOf(outcome.tail.filter((line) => /^ERROR:/.test(line)).concat(outcome.tail), link.query, `exit code ${outcome.code}`));
        continue;
      }
      board.foundList(ids.length);
      for (const id of ids)
        items.push({ key: `y:${items.length}`, name: `https://music.youtube.com/watch?v=${id}`, url: `https://music.youtube.com/watch?v=${id}` });
    }
    if (state.cancelled) return { folder, files, failures, cancelled: true };
    board.setTotal(items.length + failures.filter((failure) => failure.subject && !failure.subject.startsWith("http")).length);
    for (const item of items) board.song(item.key, item.name, "queued");
    send();

    // 3. The songs, three at a time: yt-dlp, then the tags and the cover.
    await pool(
      items.map((item, index) => ({ item, index })),
      PARALLEL,
      async ({ item, index }) => {
        if (state.cancelled) return;
        const base = path.join(dlDir, String(index));
        const errors: string[] = [];
        let name = item.name;
        let named = !!item.meta;
        board.song(item.key, name, "downloading", 0);
        send();
        const outcome = await runProcess(
          ytdlp,
          ytdlpArgs({
            url: item.url,
            outputTemplate: `${base}.%(ext)s`,
            format: options.format,
            ffmpegDir: path.dirname(ffmpeg),
            ...(found.deno ? { deno: found.deno } : {}),
            ...(cookieFile ? { cookieFile } : {}),
            ...(proxy ? { proxy } : {}),
          }),
          env,
          (line) => {
            const event = parseYtdlpLine(line);
            if (!event) return;
            if (event.type === "progress") {
              if (!named && isFile(`${base}.info.json`)) {
                // yt-dlp writes the video's data before the audio: the song's name replaces the link.
                named = true;
                name = displayName(songFromYtInfo(readJson(`${base}.info.json`), item.url));
                board.rename(item.key, name);
              }
              board.song(item.key, name, "downloading", event.total ? event.downloaded / event.total : undefined, event.speed ?? undefined);
              // The last line of a download (with its speed) is always shown, however fast it was.
              if (event.total && event.downloaded >= event.total) {
                send(true);
                return;
              }
            } else if (event.type === "postprocess") board.song(item.key, name, "converting");
            else if (event.type === "error") errors.push(event.message);
            send();
          },
        );
        if (state.cancelled) return;
        const audio = fs
          .readdirSync(dlDir)
          .filter((entry) => entry.startsWith(`${index}.`) && AUDIO_OUT.has(path.extname(entry).toLowerCase()) && !entry.endsWith(".part"))
          .map((entry) => path.join(dlDir, entry))
          .find((file) => fs.statSync(file).size > 0);
        if (!audio) {
          const why = outcome.error
            ? [`the download engine (yt-dlp) did not start: ${outcome.error.message}`]
            : outcome.stalled
              ? ["ReadTimeout: no answer for several minutes", ...errors]
              : errors.length
                ? errors
                : outcome.tail;
          failures.push(failureOf(why, name, `exit code ${outcome.code}`));
          board.song(item.key, name, "error");
          send();
          return;
        }
        const meta = item.meta ?? songFromYtInfo(readJson(`${base}.info.json`), item.url);
        name = displayName(meta);
        board.song(item.key, name, "embedding");
        send();
        const format: DownloadFormat = path.extname(audio).toLowerCase() === ".mp3" ? "mp3" : "m4a";
        // The cover: Spotify's album art, else the YouTube thumbnail cut to its centre square.
        let cover = meta.coverUrl ? await fetchCover(meta.coverUrl, `${base}.cover.jpg`) : null;
        if (!cover && isFile(`${base}.jpg`)) {
          const square = `${base}.square.jpg`;
          const cut = await runProcess(ffmpeg, ffmpegSquareCoverArgs(`${base}.jpg`, square), env, () => undefined);
          cover = cut.code === 0 && isFile(square) ? square : `${base}.jpg`;
        }
        const tagged = path.join(outDir, `${index}.${format}`);
        const tag = async (withCover: string | null): Promise<boolean> => {
          fs.rmSync(tagged, { force: true });
          const result = await runProcess(
            ffmpeg,
            ffmpegTagArgs({ audio, ...(withCover ? { cover: withCover } : {}), output: tagged, meta, format }),
            env,
            () => undefined,
          );
          return result.code === 0 && isFile(tagged) && fs.statSync(tagged).size > 0;
        };
        let ok = await tag(cover);
        if (!ok && cover && !state.cancelled) ok = await tag(null);
        if (state.cancelled) return;
        const source = ok ? tagged : audio;
        const finalName = freeName(folder, `${safeFileBase(name)}.${format}`);
        const target = path.join(folder, finalName);
        moveFile(source, target);
        files.push({ path: target, name: finalName, bytes: fs.statSync(target).size, extension: format, tagged: ok });
        board.song(item.key, name, "done");
        send();
      },
    );
    if (pending) clearTimeout(pending);
    board.finishing();
    send(true);
    return { folder, files, failures, cancelled: state.cancelled };
  } finally {
    if (pending) clearTimeout(pending);
    job = null;
    fs.rmSync(jobDir, { recursive: true, force: true });
    maybeAutoUpdate();
  }
}

/* ---------------------------------------------------------------- */
/* Engine updates                                                    */
/* ---------------------------------------------------------------- */

type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

/** Electron's fetch follows the system proxy (Chromium); plain fetch outside Electron. */
function webFetch(): FetchLike {
  const net = (electron() as { net?: { fetch?: FetchLike } } | null)?.net;
  if (net && typeof net.fetch === "function") return net.fetch.bind(net);
  return fetch as unknown as FetchLike;
}

async function latestRelease(tool: EngineTool): Promise<ReturnType<typeof pickWindowsAsset>> {
  const response = await webFetch()(releasesApiUrl(tool), {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Reedance-Studio" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} / گیت‌هاب پاسخ ${response.status} داد`);
  return pickWindowsAsset(await response.json(), tool);
}

const TOOLS: EngineTool[] = ["ytdlp", "spotdl"];

export async function checkEngineUpdate(): Promise<DownloaderUpdateCheck> {
  const info = tools().info;
  const results = await Promise.allSettled(TOOLS.map((tool) => latestRelease(tool)));
  const checked: ToolUpdate[] = [];
  results.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const tool = TOOLS[index];
    const current = info[tool].version;
    const latest = result.value;
    checked.push({
      tool,
      current,
      latest: latest.version,
      newer: !current || compareVersions(latest.version, current) > 0,
      bytes: latest.bytes,
      publishedAt: latest.publishedAt,
      notesUrl: latest.notesUrl,
    });
  });
  if (!checked.length) throw (results.find((result) => result.status === "rejected") as PromiseRejectedResult).reason as Error;
  return { tools: checked, newer: checked.some((tool) => tool.newer) };
}

function runVersion(engine: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawnEngine(engine, ["--version"], spotdlEnv(process.env, [], path.delimiter === ";" ? ";" : ":"));
    let out = "";
    child.stdout?.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
    child.stderr?.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
    const timer = setTimeout(() => killTree(child), 120_000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve(out.trim());
    });
  });
}

/**
 * Fetch the newest Windows executable of an engine from its GitHub release, check the SHA-256 GitHub
 * publishes for it, check that it runs and reports that version, then use it instead of the bundled one.
 * A running download keeps the file it started with.
 */
async function updateTool(tool: EngineTool, onProgress?: (progress: DownloadProgress) => void): Promise<boolean> {
  if (process.platform !== "win32") throw new Error("engine updates are for the Windows app");
  const asset = await latestRelease(tool);
  const installed = tools().info[tool];
  if (installed.version && compareVersions(asset.version, installed.version) <= 0) return false;
  const dir = toolsDir(tool);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${EXE_BASE[tool]}-${asset.version}.exe`);
  const partial = `${target}.part`;
  const response = await webFetch()(asset.url, { headers: { "User-Agent": "Reedance-Studio" }, signal: AbortSignal.timeout(20 * 60_000) });
  if (!response.ok || !response.body) throw new Error(`download failed: HTTP ${response.status}`);
  const hash = createHash("sha256");
  const out = fs.openSync(partial, "w");
  let received = 0;
  try {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      fs.writeSync(out, value);
      received += value.length;
      onProgress?.({
        phase: "engine",
        total: null,
        completed: 0,
        songs: [],
        percent: Math.min(99, Math.round((received / asset.bytes) * 100)),
        message: TOOL_NAME[tool],
      });
    }
  } finally {
    fs.closeSync(out);
  }
  const digest = hash.digest("hex");
  if (received !== asset.bytes || digest !== asset.sha256) {
    fs.rmSync(partial, { force: true });
    throw new Error(
      `the downloaded ${TOOL_NAME[tool]} does not match GitHub's SHA-256; nothing was changed / فایل دریافتی با هش گیت‌هاب نمی‌خواند؛ چیزی عوض نشد`,
    );
  }
  fs.renameSync(partial, target);
  const reported = await runVersion(target).catch((error: Error) => error.message);
  if (!reported.includes(asset.version)) {
    fs.rmSync(target, { force: true });
    throw new Error(`the new ${TOOL_NAME[tool]} did not start (${reported.slice(0, 200)}); the previous one stays / نسخهٔ تازه اجرا نشد؛ نسخهٔ قبلی می‌ماند`);
  }
  const record: EngineRecord = { version: asset.version, file: path.basename(target), sha256: digest, bytes: received, installedAt: new Date().toISOString() };
  setSetting(ENGINE_KEYS[tool], JSON.stringify(record));
  flushNow();
  for (const entry of fs.readdirSync(dir)) {
    if (entry === path.basename(target)) continue;
    try {
      fs.rmSync(path.join(dir, entry), { force: true, recursive: true });
    } catch {
      /* still in use by a running download: removed on the next update */
    }
  }
  return true;
}

/** «به‌روزرسانی موتور»: every engine with a newer release, one after the other. */
export async function updateEngine(onProgress?: (progress: DownloadProgress) => void): Promise<DownloaderEngineInfo> {
  if (job) throw new Error("wait for the running download to finish / صبر کنید دانلود فعلی تمام شود");
  if (updating) await updating.catch(() => undefined);
  const work = (async () => {
    for (const tool of TOOLS) await updateTool(tool, onProgress);
  })();
  updating = work;
  try {
    await work;
  } finally {
    updating = null;
  }
  onProgress?.({ phase: "engine", total: null, completed: 0, songs: [], percent: 100 });
  return tools().info;
}

/** Once a day, in the background: the newest yt-dlp (YouTube changes often; yt-dlp follows within days). */
function maybeAutoUpdate(): void {
  if (process.platform !== "win32" || updating || job || process.env.REEDANCE_YTDLP) return;
  const last = Number(getSetting(YTDLP_CHECKED_KEY) ?? 0);
  if (Number.isFinite(last) && Date.now() - last < AUTO_UPDATE_MS) return;
  setSetting(YTDLP_CHECKED_KEY, String(Date.now()));
  flushNow();
  const work = updateTool("ytdlp").catch(() => false);
  updating = work;
  void work.finally(() => {
    if (updating === work) updating = null;
  });
}

/** Back to the engines that came with the installer. */
export function resetEngine(): DownloaderEngineInfo {
  if (job) throw new Error("wait for the running download to finish / صبر کنید دانلود فعلی تمام شود");
  for (const tool of TOOLS) {
    setSetting(ENGINE_KEYS[tool], "");
    try {
      fs.rmSync(toolsDir(tool), { recursive: true, force: true });
    } catch {
      /* in use; the setting already points back to the bundled engine */
    }
  }
  flushNow();
  return tools().info;
}
