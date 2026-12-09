import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AUTO_SYNC_MODELS,
  autoSyncModel,
  type AutoSyncModelId,
  type AutoSyncModelSpec,
} from "../shared/autoSync";

/**
 * Local speech recognition for the automatic story sync (Studio 1.0.16).
 *
 * The engine is whisper.cpp's `whisper-cli` (pinned build, shipped in the
 * installer under resources/whisper). The model (Whisper large-v3, 3.1 GB) is
 * downloaded once on demand from the official whisper.cpp model repository,
 * verified against its SHA-256 and kept in userData/studio/whisper/models.
 * Nothing leaves the computer except that one download.
 *
 * whisper-cli reads its command line in the Windows ANSI code page, so paths
 * with Persian (or any non-ASCII) characters would break. Every path handed to
 * it is therefore relative and ASCII-only: the child runs with
 * `cwd = <studio>/whisper` and gets `models/…`, `work/…`.
 */

/** Pinned whisper.cpp release; mirrored in .github/workflows and scripts/fetch-whisper.mjs. */
export const WHISPER_BUILD = "b5907";

export function electronApp(): { isPackaged: boolean } | null {
  try {
    const loaded = require("electron") as { app?: { isPackaged: boolean } };
    return loaded.app ?? null;
  } catch {
    return null;
  }
}

export function studioRootLazy(): string {
  // Imported lazily so this module also runs in plain Node (tests, scripts).
  const { studioRoot } = require("./paths") as typeof import("./paths");
  return studioRoot();
}

export function whisperHome(): string {
  const override = process.env.REEDANCE_WHISPER_HOME;
  return override && override.trim() ? path.resolve(override) : path.join(studioRootLazy(), "whisper");
}

export function modelsDir(): string {
  return path.join(whisperHome(), "models");
}

function workDir(): string {
  return path.join(whisperHome(), "work");
}

const EXE = process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli";

/** Location of whisper-cli: env override, packaged resources, or vendor/whisper in a checkout. */
export function whisperBinary(): string | null {
  const candidates: string[] = [];
  const override = process.env.REEDANCE_WHISPER_CLI;
  if (override && override.trim()) candidates.push(path.resolve(override));
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resources) candidates.push(path.join(resources, "whisper", EXE));
  candidates.push(path.resolve(__dirname, "..", "..", "vendor", "whisper", EXE));
  candidates.push(path.resolve(process.cwd(), "vendor", "whisper", EXE));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

/** What the resumable, verified downloader needs (whisper models and, since 1.0.37, the vocal separator). */
export interface DownloadSpec {
  id: string;
  fileName: string;
  url: string;
  sha256: string;
  bytes: number;
}

export function modelPath(spec: DownloadSpec, dir: string = modelsDir()): string {
  return path.join(dir, spec.fileName);
}

function partPath(spec: DownloadSpec, dir: string = modelsDir()): string {
  return `${modelPath(spec, dir)}.part`;
}

function sizeOf(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

export interface ModelState<Id extends string = AutoSyncModelId> {
  id: Id;
  bytes: number;
  downloaded: boolean;
  partialBytes: number;
}

/**
 * A model counts as downloaded when the file has the exact published size and
 * a `.verified` stamp written after the SHA-256 check (hashing 3 GB on every
 * status call would be too slow).
 */
export function modelState<S extends DownloadSpec = AutoSyncModelSpec>(spec: S, dir: string = modelsDir()): ModelState<S["id"]> {
  const file = modelPath(spec, dir);
  const size = sizeOf(file);
  const stamp = `${file}.verified`;
  let verified = false;
  try {
    verified = fs.readFileSync(stamp, "utf8").trim() === spec.sha256 && size === spec.bytes;
  } catch {
    verified = false;
  }
  return { id: spec.id, bytes: spec.bytes, downloaded: verified, partialBytes: sizeOf(partPath(spec, dir)) };
}

export function allModelStates(): ModelState[] {
  return AUTO_SYNC_MODELS.map((spec) => modelState(spec));
}

export function deleteDownloaded(spec: DownloadSpec, dir: string = modelsDir()): void {
  for (const file of [modelPath(spec, dir), `${modelPath(spec, dir)}.verified`, partPath(spec, dir)]) fs.rmSync(file, { force: true });
}

export function deleteModel(id: AutoSyncModelId): void {
  const spec = autoSyncModel(id);
  if (!spec) throw new Error(`unknown model ${id}`);
  deleteDownloaded(spec);
}

async function freeBytes(dir: string): Promise<number | null> {
  try {
    const stats = await fs.promises.statfs(dir);
    return Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return null;
  }
}

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

export function pickFetch(): FetchLike {
  try {
    // Chromium's network stack honours the system proxy / VPN settings.
    const electron = require("electron") as { net?: { fetch?: FetchLike } };
    if (electron.net?.fetch && electronApp()) return electron.net.fetch.bind(electron.net);
  } catch {
    /* plain Node */
  }
  return (url, init) => fetch(url, init);
}

export interface DownloadProgress {
  receivedBytes: number;
  totalBytes: number;
  bytesPerSecond: number;
}

async function hashFile(file: string, hash: crypto.Hash, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 });
    const abort = (): void => {
      stream.destroy();
      reject(new Error("cancelled"));
    };
    signal.addEventListener("abort", abort, { once: true });
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => {
      signal.removeEventListener("abort", abort);
      resolve();
    });
  });
}

/**
 * Download (or resume) a model into models/, verify size and SHA-256, then
 * move it in place. Cancelling keeps the `.part` file for a later resume.
 */
export async function downloadModel(
  id: string,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal,
  fetchImpl: FetchLike = pickFetch(),
  spec: DownloadSpec | undefined = autoSyncModel(id),
  dir: string = modelsDir(),
): Promise<void> {
  if (!spec) throw new Error(`unknown model ${id}`);
  if (modelState(spec, dir).downloaded) return;
  fs.mkdirSync(dir, { recursive: true });
  const part = partPath(spec, dir);
  let offset = sizeOf(part);
  if (offset > spec.bytes) {
    fs.rmSync(part, { force: true });
    offset = 0;
  }
  const free = await freeBytes(dir);
  if (free !== null && free < spec.bytes - offset + 256 * 1024 * 1024) {
    throw new Error(
      `not enough disk space: ${(spec.bytes / 1e9).toFixed(1)} GB needed / فضای دیسک کافی نیست (${(spec.bytes / 1e9).toFixed(1)} گیگابایت لازم است)`,
    );
  }
  const hash = crypto.createHash("sha256");
  if (offset > 0) await hashFile(part, hash, signal);

  const headers: Record<string, string> = { "User-Agent": "ReedanceStudio" };
  if (offset > 0) headers.Range = `bytes=${offset}-`;
  const response = await fetchImpl(spec.url, { headers, signal });
  if (offset > 0 && response.status === 200) {
    // The server ignored the range: start over.
    offset = 0;
    hash.destroy?.();
    return downloadModelFresh(spec, response, onProgress, signal, dir);
  }
  if (!(response.status === 200 || response.status === 206) || !response.body) {
    throw new Error(`model download failed: HTTP ${response.status}`);
  }
  await streamToFile(response, part, offset, hash, spec, onProgress, signal);
  await finishModel(spec, part, hash.digest("hex"), dir);
}

async function downloadModelFresh(
  spec: DownloadSpec,
  response: Response,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal,
  dir: string,
): Promise<void> {
  const part = partPath(spec, dir);
  fs.rmSync(part, { force: true });
  const hash = crypto.createHash("sha256");
  await streamToFile(response, part, 0, hash, spec, onProgress, signal);
  await finishModel(spec, part, hash.digest("hex"), dir);
}

async function streamToFile(
  response: Response,
  part: string,
  offset: number,
  hash: crypto.Hash,
  spec: DownloadSpec,
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  const out = fs.createWriteStream(part, { flags: offset > 0 ? "a" : "w" });
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  let received = offset;
  let lastReport = 0;
  let windowStart = Date.now();
  let windowBytes = 0;
  let rate = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new Error("cancelled");
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      hash.update(value);
      received += value.length;
      windowBytes += value.length;
      if (received > spec.bytes) throw new Error("model download is larger than expected");
      if (!out.write(value)) await new Promise<void>((resolve) => out.once("drain", () => resolve()));
      const now = Date.now();
      if (now - windowStart >= 1000) {
        rate = (windowBytes * 1000) / (now - windowStart);
        windowStart = now;
        windowBytes = 0;
      }
      if (now - lastReport >= 250) {
        lastReport = now;
        onProgress({ receivedBytes: received, totalBytes: spec.bytes, bytesPerSecond: rate });
      }
    }
  } finally {
    await new Promise<void>((resolve) => out.end(() => resolve()));
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
  }
  onProgress({ receivedBytes: received, totalBytes: spec.bytes, bytesPerSecond: rate });
}

async function finishModel(spec: DownloadSpec, part: string, digest: string, dir: string): Promise<void> {
  const size = sizeOf(part);
  if (size !== spec.bytes) throw new Error(`model download incomplete (${size}/${spec.bytes} bytes) — try again to resume`);
  if (digest !== spec.sha256) {
    fs.rmSync(part, { force: true });
    throw new Error("model checksum mismatch — the file was discarded, download it again / فایل مدل خراب بود و حذف شد");
  }
  const target = modelPath(spec, dir);
  fs.rmSync(target, { force: true });
  fs.renameSync(part, target);
  fs.writeFileSync(`${target}.verified`, spec.sha256);
}

/* ------------------------------------------------------------------------ */
/* Transcription                                                            */
/* ------------------------------------------------------------------------ */

/** 16-bit PCM mono WAV. */
export function wavBytes(pcm: Int16Array, sampleRate: number): Buffer {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Threads for whisper: roughly the physical cores, 2..8. */
export function whisperThreads(): number {
  const logical = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
  return Math.max(2, Math.min(8, Math.floor(logical / 2) || 2));
}

export interface TranscribeOptions {
  pcm: Int16Array;
  sampleRate: number;
  language: string;
  modelId: AutoSyncModelId;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  /** Overrides for scripts/tests. */
  binary?: string;
  modelFile?: string;
  threads?: number;
}

export interface TranscribeResult {
  json: unknown;
  elapsedMs: number;
  threads: number;
}

let running: ChildProcess | null = null;

export function transcriptionRunning(): boolean {
  return running !== null;
}

export function whisperArgs(input: { model: string; wav: string; out: string; language: string; dtw: string; threads: number }): string[] {
  return [
    "-m", input.model,
    "-f", input.wav,
    "-l", input.language,
    "-t", String(input.threads),
    "-dtw", input.dtw,
    "-nfa", // DTW token timestamps need flash attention off
    "-mc", "0", // no cross-window text context: no hallucination loops
    "-bs", "5",
    "-bo", "5",
    "-ojf",
    "-of", input.out,
    "-pp",
  ];
}

export async function transcribe(options: TranscribeOptions): Promise<TranscribeResult> {
  const spec = autoSyncModel(options.modelId);
  if (!spec) throw new Error(`unknown model ${options.modelId}`);
  const binary = options.binary ?? whisperBinary();
  if (!binary) throw new Error("the speech engine (whisper-cli) is missing from this installation / موتور تشخیص گفتار در نصب پیدا نشد");
  const home = whisperHome();
  fs.mkdirSync(workDir(), { recursive: true });
  let modelArg: string;
  if (options.modelFile) {
    modelArg = path.resolve(options.modelFile);
  } else {
    if (!modelState(spec).downloaded) throw new Error("download the model first / اول مدل را دانلود کنید");
    modelArg = path.posix.join("models", spec.fileName);
  }
  const jobId = `job-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const wavRel = path.posix.join("work", `${jobId}.wav`);
  const outRel = path.posix.join("work", jobId);
  const wavAbs = path.join(home, "work", `${jobId}.wav`);
  const jsonAbs = path.join(home, "work", `${jobId}.json`);
  if (running) throw new Error("another automatic sync is already running");
  fs.writeFileSync(wavAbs, wavBytes(options.pcm, options.sampleRate));
  const threads = options.threads ?? whisperThreads();
  const args = whisperArgs({ model: modelArg, wav: wavRel, out: outRel, language: options.language, dtw: spec.dtw, threads });
  const started = Date.now();
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(binary, args, { cwd: home, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      running = child;
      const tail: string[] = [];
      let buffer = "";
      const onData = (chunk: Buffer): void => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const progress = /progress\s*=\s*(\d+)%/.exec(line);
          if (progress) options.onProgress?.(Math.min(100, Number(progress[1])));
          else if (line.trim()) {
            tail.push(line);
            if (tail.length > 30) tail.shift();
          }
        }
      };
      child.stderr?.on("data", onData);
      child.stdout?.on("data", () => {
        /* transcript lines; the JSON file is the result */
      });
      const abort = (): void => {
        child.kill();
      };
      options.signal?.addEventListener("abort", abort, { once: true });
      child.on("error", (error) => {
        options.signal?.removeEventListener("abort", abort);
        reject(error);
      });
      child.on("close", (code) => {
        options.signal?.removeEventListener("abort", abort);
        if (options.signal?.aborted) reject(new Error("cancelled"));
        else if (code === 0) resolve();
        else reject(new Error(`whisper-cli exited with code ${code}: ${tail.slice(-6).join(" | ")}`));
      });
    });
    const text = fs.readFileSync(jsonAbs, "utf8");
    return { json: parseWhisperJsonText(text), elapsedMs: Date.now() - started, threads };
  } finally {
    running = null;
    fs.rmSync(wavAbs, { force: true });
    fs.rmSync(jsonAbs, { force: true });
  }
}

/** whisper.cpp escapes only quotes and backslashes: drop raw control characters before parsing. */
export function parseWhisperJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // eslint-disable-next-line no-control-regex
    return JSON.parse(text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").replace(/\bnan\b|-?\binf\b/g, "0"));
  }
}

export function cancelTranscription(): void {
  running?.kill();
}
