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
  explainFailure,
  failureDetail,
  failureFrom,
  mergeDownloaderOptions,
  parseErrorsFile,
  parseSpotdlLine,
  pickWindowsAsset,
  readDownloaderOptions,
  spotdlArgs,
  spotdlEnv,
  withDebugCause,
  type DownloadFailure,
  type DownloadLink,
  type DownloadProgress,
  type DownloadResult,
  type DownloadedFile,
  type DownloaderEngineInfo,
  type DownloaderOptions,
  type DownloaderStatus,
  type DownloaderUpdateCheck,
} from "../shared/songDownload";

/**
 * The song downloader (1.0.64): spotDL, pinned and shipped with both apps in resources/spotdl
 * (scripts/fetch-spotdl.mjs), next to Deno (yt-dlp needs a JavaScript runtime for YouTube) and the
 * bundled ffmpeg. One job runs at a time; it writes into an empty folder of its own, so the result
 * is exactly the files that appear there — never a guess from the log. The log only drives the
 * progress shown to the user and the explanation of a failure.
 */

const OPTIONS_KEY = "downloader.options";
const SECRET_KEY = "downloader.spotifySecret";
const ENGINE_KEY = "downloader.engine";
const RELEASES_URL = "https://api.github.com/repos/spotDL/spotify-downloader/releases/latest";
/** No output for this long = the engine is stuck (a dead connection): stop it. */
const STALL_MS = 6 * 60_000;
const AUDIO_OUT = new Set([".m4a", ".mp3", ".opus", ".ogg", ".flac", ".wav"]);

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
/* Engine                                                            */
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

function toolsDir(): string {
  return path.join(studioRoot(), "tools", "spotdl");
}

function engineRecord(): EngineRecord | null {
  const raw = getSetting(ENGINE_KEY);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw) as EngineRecord;
    if (typeof record.file !== "string" || typeof record.version !== "string") return null;
    const file = path.join(toolsDir(), path.basename(record.file));
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size === record.bytes ? { ...record, file } : null;
  } catch {
    return null;
  }
}

function bundledBuild(): { spotdl?: string; deno?: string } {
  const dir = bundledToolDir("spotdl");
  if (!dir) return {};
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "BUILD.json"), "utf8")) as { spotdl?: string; deno?: string };
  } catch {
    return {};
  }
}

interface Tools {
  engine: string | null;
  info: DownloaderEngineInfo;
  deno: string | null;
  ffmpeg: string | null;
}

function tools(): Tools {
  const build = bundledBuild();
  const deno = bundledTool("spotdl", "deno", "REEDANCE_DENO");
  const ffmpeg = bundledTool("ffmpeg", "ffmpeg", "REEDANCE_FFMPEG");
  const override = process.env.REEDANCE_SPOTDL?.trim();
  if (override) {
    return {
      engine: isFile(override) ? path.resolve(override) : null,
      info: { version: process.env.REEDANCE_SPOTDL_VERSION ?? null, source: "override", denoVersion: build.deno ?? null },
      deno,
      ffmpeg,
    };
  }
  const updated = engineRecord();
  if (updated) return { engine: updated.file, info: { version: updated.version, source: "updated", denoVersion: build.deno ?? null }, deno, ffmpeg };
  const bundled = bundledTool("spotdl", "spotdl");
  return {
    engine: bundled,
    info: { version: bundled ? (build.spotdl ?? null) : null, source: bundled ? "bundled" : "missing", denoVersion: build.deno ?? null },
    deno,
    ffmpeg,
  };
}

let current: { child: ChildProcess; cancelled: boolean } | null = null;

export function downloaderStatus(): DownloaderStatus {
  const found = tools();
  const options = downloaderOptions();
  const problems: { fa: string; en: string }[] = [];
  if (!found.engine)
    problems.push({
      fa: "موتور دانلود (spotDL) در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.",
      en: "The download engine (spotDL) is missing from this installation; reinstall the app.",
    });
  if (!found.ffmpeg)
    problems.push({ fa: "ffmpeg در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.", en: "ffmpeg is missing from this installation; reinstall the app." });
  if (!found.deno)
    problems.push({
      fa: "Deno (لازم برای یوتیوب) در این نصب نیست؛ نصب‌کنندهٔ تازه را نصب کنید.",
      en: "Deno (needed for YouTube) is missing from this installation; reinstall the app.",
    });
  return {
    ready: problems.length === 0,
    problems,
    engine: found.info,
    deno: !!found.deno,
    ffmpeg: !!found.ffmpeg,
    options,
    folder: downloadFolder(options),
    spotifySecretSet: !!spotifySecret(),
    running: current !== null,
  };
}

/** Starts the engine. A .js/.mjs engine (tests) runs on this process's own Node / Electron-as-Node. */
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
 * Stop the engine with everything it started. spotDL's Windows executable is a PyInstaller
 * one-file program: the process we started unpacks Python and runs it as a child, so killing only
 * the first process would leave the download running.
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
  if (!current) return false;
  current.cancelled = true;
  killTree(current.child);
  return true;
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

export interface DownloadRunOptions {
  /** Overrides the folder of the options (used by tests). */
  folder?: string;
  onProgress?: (progress: DownloadProgress) => void;
}

/**
 * Download the given links / searches. Resolves with what was saved and what failed; rejects only
 * when nothing could start (engine missing, another job running) — a song that fails is a
 * `failures` entry, not an exception.
 */
export async function runDownload(links: DownloadLink[], run: DownloadRunOptions = {}): Promise<DownloadResult> {
  if (!links.length) throw new Error("nothing to download / چیزی برای دانلود نیست");
  if (current) throw new Error("a download is already running; wait for it or stop it / یک دانلود در جریان است؛ صبر کنید یا آن را متوقف کنید");
  const found = tools();
  const status = downloaderStatus();
  if (!found.engine || !found.ffmpeg) throw new Error(status.problems.map((problem) => problem.fa).join(" ") || "the download engine is not available");
  const options = downloaderOptions();
  const folder = run.folder ? path.resolve(run.folder) : downloadFolder(options);
  fs.mkdirSync(folder, { recursive: true });

  const tmpRoot = path.join(studioRoot(), "tmp");
  fs.mkdirSync(tmpRoot, { recursive: true });
  const jobDir = fs.mkdtempSync(path.join(tmpRoot, "download-"));
  const outputDir = path.join(jobDir, "out");
  fs.mkdirSync(outputDir);
  const errorsFile = path.join(jobDir, "errors.txt");

  const secret = options.spotifyClientId ? spotifySecret() : null;
  const args = spotdlArgs({
    queries: links.map((link) => link.query),
    outputDir,
    sep: path.sep === "\\" ? "\\" : "/",
    format: options.format,
    ffmpeg: found.ffmpeg,
    errorsFile,
    ...(options.cookieFile && isFile(options.cookieFile) ? { cookieFile: options.cookieFile } : {}),
    ...(options.proxy ? { proxy: options.proxy } : {}),
    ...(options.spotifyClientId && secret ? { spotify: { clientId: options.spotifyClientId, clientSecret: secret } } : {}),
    threads: links.every((link) => link.single) ? Math.min(3, links.length) : 3,
  });
  // yt-dlp finds Deno and ffmpeg on PATH (it needs ffmpeg itself to repair YouTube's DASH audio).
  const extraPath = [found.deno ? path.dirname(found.deno) : null, path.dirname(found.ffmpeg)].filter((dir): dir is string => !!dir);
  const env = spotdlEnv(process.env, extraPath, path.delimiter === ";" ? ";" : ":", options.proxy || undefined);

  const board = new ProgressBoard(links);
  let lastSent = 0;
  let pending: NodeJS.Timeout | null = null;
  const send = (force = false): void => {
    if (!run.onProgress) return;
    const now = Date.now();
    if (!force && now - lastSent < 200) {
      if (!pending) pending = setTimeout(() => ((pending = null), send(true)), 200);
      return;
    }
    lastSent = now;
    run.onProgress(board.snapshot());
  };
  send(true);

  const tail: string[] = [];
  const logErrors: string[] = [];
  /** spotDL's DEBUG messages (the real yt-dlp errors are only there): for explanations, never shown as such. */
  const debug: string[] = [];
  let stalled = false;
  let exitCode: number | null = null;
  let spawnError: Error | null = null;
  const job = { child: spawnEngine(found.engine, args, env), cancelled: false };
  current = job;

  try {
    await new Promise<void>((resolve) => {
      let watchdog: NodeJS.Timeout = setTimeout(stall, STALL_MS);
      function stall(): void {
        stalled = true;
        killTree(job.child);
      }
      const onText = (() => {
        const buffers = { out: "", err: "" };
        return (which: "out" | "err", chunk: string): void => {
          clearTimeout(watchdog);
          watchdog = setTimeout(stall, STALL_MS);
          buffers[which] += chunk;
          const lines = buffers[which].split(/\r?\n|\r/);
          buffers[which] = lines.pop() ?? "";
          for (const line of lines) {
            const event = parseSpotdlLine(line);
            if (!event) continue;
            if (event.type === "debug") {
              debug.push(event.message);
              if (debug.length > 400) debug.shift();
              continue;
            }
            tail.push(event.type === "raw" ? event.line : line.replace(/^\s*@@[A-Z]+@@/, ""));
            if (tail.length > 120) tail.shift();
            if (event.type === "error") logErrors.push(event.message);
            board.apply(event);
            send();
          }
        };
      })();
      // Decoded as streams: a Persian song name split across two chunks stays whole.
      job.child.stdout?.setEncoding("utf8");
      job.child.stderr?.setEncoding("utf8");
      job.child.stdout?.on("data", (chunk: string) => onText("out", chunk));
      job.child.stderr?.on("data", (chunk: string) => onText("err", chunk));
      job.child.on("error", (error) => {
        spawnError = error;
        clearTimeout(watchdog);
        resolve();
      });
      job.child.on("close", (code) => {
        exitCode = code;
        clearTimeout(watchdog);
        resolve();
      });
    });
    if (pending) clearTimeout(pending);
    board.finishing();
    send(true);

    // What the job produced: every finished audio file in its own folder.
    const files: DownloadedFile[] = [];
    for (const entry of fs.readdirSync(outputDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!AUDIO_OUT.has(ext)) continue;
      const from = path.join(outputDir, entry.name);
      const bytes = fs.statSync(from).size;
      if (bytes <= 0) continue;
      const name = freeName(folder, entry.name);
      const to = path.join(folder, name);
      moveFile(from, to);
      files.push({ path: to, name, bytes, extension: ext.slice(1) });
    }

    const failures: DownloadFailure[] = [];
    if (isFile(errorsFile)) failures.push(...parseErrorsFile(fs.readFileSync(errorsFile, "utf8")));
    const detail = failureDetail(tail);
    if (spawnError) {
      failures.push({
        code: "engine",
        messageFa: "موتور دانلود اجرا نشد. نصب‌کنندهٔ تازه را نصب کنید؛ اگر آنتی‌ویروس آن را قرنطینه کرده، پوشهٔ نصب را مجاز کنید.",
        messageEn: "The download engine did not start. Reinstall the app; if an antivirus quarantined it, allow the install folder.",
        detail: (spawnError as Error).message,
      });
    } else if (stalled) {
      failures.push({
        code: "network",
        messageFa: "دانلود چند دقیقه بی‌پاسخ ماند و متوقف شد. اتصال یا فیلترشکن را بررسی کنید و دوباره امتحان کنید.",
        messageEn: "The download made no progress for several minutes and was stopped. Check the connection / VPN and try again.",
        detail,
      });
    } else if (!job.cancelled && files.length === 0 && failures.length === 0) {
      // Nothing saved and no per-song error: spotDL failed before downloading (network, a bad link…).
      const text = [...logErrors, ...tail].join("\n");
      const explained = explainFailure(text);
      failures.push({
        code: explained.code,
        messageFa: explained.fa,
        messageEn: explained.en,
        detail: failureDetail([...logErrors, ...tail]) || `exit code ${exitCode}`,
      });
    } else if (!job.cancelled && exitCode !== 0 && failures.length === 0 && files.length < links.length && links.every((link) => link.single)) {
      failures.push(failureFrom(failureDetail(tail) || `exit code ${exitCode}`));
    }
    return { folder, files, failures: failures.map((failure) => withDebugCause(failure, debug)), cancelled: job.cancelled };
  } finally {
    current = null;
    fs.rmSync(jobDir, { recursive: true, force: true });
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

async function latestRelease(): Promise<ReturnType<typeof pickWindowsAsset>> {
  const response = await webFetch()(RELEASES_URL, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "Reedance-Studio" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} / گیت‌هاب پاسخ ${response.status} داد`);
  return pickWindowsAsset(await response.json());
}

export async function checkEngineUpdate(): Promise<DownloaderUpdateCheck> {
  const latest = await latestRelease();
  const currentVersion = tools().info.version;
  return {
    current: currentVersion,
    latest: latest.version,
    newer: !currentVersion || compareVersions(latest.version, currentVersion) > 0,
    bytes: latest.bytes,
    publishedAt: latest.publishedAt,
    notesUrl: latest.notesUrl,
  };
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
 * Fetch the newest spotDL Windows executable from its GitHub release, check the SHA-256 GitHub
 * publishes for it, check that it runs and reports that version, then use it instead of the
 * bundled one. YouTube changes often; this keeps the downloader working without a new installer.
 */
export async function updateEngine(onProgress?: (progress: DownloadProgress) => void): Promise<DownloaderEngineInfo> {
  if (process.platform !== "win32") throw new Error("engine updates are for the Windows app");
  if (current) throw new Error("wait for the running download to finish / صبر کنید دانلود فعلی تمام شود");
  const asset = await latestRelease();
  const installed = tools().info;
  if (installed.version && compareVersions(asset.version, installed.version) <= 0) return installed;
  const dir = toolsDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `spotdl-${asset.version}.exe`);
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
      onProgress?.({ phase: "engine", total: null, completed: 0, songs: [], percent: Math.min(99, Math.round((received / asset.bytes) * 100)) });
    }
  } finally {
    fs.closeSync(out);
  }
  const digest = hash.digest("hex");
  if (received !== asset.bytes || digest !== asset.sha256) {
    fs.rmSync(partial, { force: true });
    throw new Error("the downloaded engine does not match GitHub's SHA-256; nothing was changed / فایل دریافتی با هش گیت‌هاب نمی‌خواند؛ چیزی عوض نشد");
  }
  fs.renameSync(partial, target);
  const reported = await runVersion(target).catch((error: Error) => error.message);
  if (!reported.includes(asset.version)) {
    fs.rmSync(target, { force: true });
    throw new Error(`the new engine did not start (${reported.slice(0, 200)}); the previous one stays / موتور تازه اجرا نشد؛ موتور قبلی می‌ماند`);
  }
  const record: EngineRecord = { version: asset.version, file: path.basename(target), sha256: digest, bytes: received, installedAt: new Date().toISOString() };
  setSetting(ENGINE_KEY, JSON.stringify(record));
  flushNow();
  for (const entry of fs.readdirSync(dir)) {
    if (entry !== path.basename(target)) fs.rmSync(path.join(dir, entry), { force: true, recursive: true });
  }
  onProgress?.({ phase: "engine", total: null, completed: 0, songs: [], percent: 100 });
  return tools().info;
}

/** Back to the engine that came with the installer. */
export function resetEngine(): DownloaderEngineInfo {
  if (current) throw new Error("wait for the running download to finish / صبر کنید دانلود فعلی تمام شود");
  setSetting(ENGINE_KEY, "");
  flushNow();
  fs.rmSync(toolsDir(), { recursive: true, force: true });
  return tools().info;
}
