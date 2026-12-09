import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  SEPARATOR_MODEL,
  looksLikeWav,
  parseStemsProgress,
  stemsSplitArgs,
  type SeparatorQuality,
} from "../shared/vocalSeparator";
import { deleteDownloaded, downloadModel, modelState, pickFetch, studioRootLazy, type DownloadProgress, type FetchLike, type ModelState } from "./whisper";

/**
 * Neural vocal separation for the song lyric sync (Studio 1.0.37).
 *
 * stems.cpp's `stems-split` (pinned release, shipped under resources/stems)
 * runs Kim's Mel-Band RoFormer (downloaded once into
 * <studio>/separator/models, verified by SHA-256) on the song and writes the
 * vocal stem. The result is cached per song audio and quality in
 * <studio>/separator/cache, so a song is separated once.
 *
 * Like whisper-cli, the child gets only relative ASCII paths (`cwd` is the
 * separator home), so a Persian user name in the profile path cannot break
 * its command line.
 */

export function separatorHome(): string {
  const override = process.env.REEDANCE_SEPARATOR_HOME;
  return override && override.trim() ? path.resolve(override) : path.join(studioRootLazy(), "separator");
}

export function separatorModelsDir(): string {
  return path.join(separatorHome(), "models");
}

function workDir(): string {
  return path.join(separatorHome(), "work");
}

function cacheDir(): string {
  return path.join(separatorHome(), "cache");
}

const EXE = process.platform === "win32" ? "stems-split.exe" : "stems-split";

/** Location of stems-split: env override, packaged resources, or vendor/stems in a checkout. */
export function stemsBinary(): string | null {
  const candidates: string[] = [];
  const override = process.env.REEDANCE_STEMS_CLI;
  if (override && override.trim()) candidates.push(path.resolve(override));
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resources) candidates.push(path.join(resources, "stems", EXE));
  candidates.push(path.resolve(__dirname, "..", "..", "vendor", "stems", EXE));
  candidates.push(path.resolve(process.cwd(), "vendor", "stems", EXE));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

export function separatorModelState(): ModelState<string> {
  return modelState(SEPARATOR_MODEL, separatorModelsDir());
}

export async function downloadSeparatorModel(
  onProgress: (progress: DownloadProgress) => void,
  signal: AbortSignal,
  fetchImpl: FetchLike = pickFetch(),
): Promise<void> {
  await downloadModel(SEPARATOR_MODEL.id, onProgress, signal, fetchImpl, SEPARATOR_MODEL, separatorModelsDir());
}

export function deleteSeparatorModel(): void {
  deleteDownloaded(SEPARATOR_MODEL, separatorModelsDir());
}

/** Shown in the dialog: about the physical cores, which stems.cpp uses by default. */
export function separatorThreads(): number {
  const logical = typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length;
  return Math.max(2, Math.min(16, Math.floor(logical / 2) || 2));
}

export function vocalCachePath(audioSha: string, quality: SeparatorQuality): string {
  if (!/^[a-f0-9]{16,128}$/.test(audioSha)) throw new Error("invalid audio hash");
  return path.join(cacheDir(), `${audioSha}.${SEPARATOR_MODEL.id}.${quality}.vocals.wav`);
}

export function cachedVocal(audioSha: string, quality: SeparatorQuality): Buffer | null {
  try {
    const bytes = fs.readFileSync(vocalCachePath(audioSha, quality));
    return looksLikeWav(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

export interface SeparateOptions {
  audioSha: string;
  /** WAV bytes of the song (stems-split reads WAV only; the renderer decodes mp3/m4a). */
  wav: Uint8Array;
  quality: SeparatorQuality;
  fresh?: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
  /** Overrides for scripts/tests. */
  binary?: string;
  modelFile?: string;
  threads?: number;
}

export interface SeparateResult {
  wav: Buffer;
  cached: boolean;
  elapsedMs: number;
  threads: number;
}

let running: ChildProcess | null = null;

export function separationRunning(): boolean {
  return running !== null;
}

export function cancelSeparation(): void {
  running?.kill();
}

export async function separateVocals(options: SeparateOptions): Promise<SeparateResult> {
  const started = Date.now();
  const threads = options.threads ?? separatorThreads();
  if (!options.fresh) {
    const hit = cachedVocal(options.audioSha, options.quality);
    if (hit) return { wav: hit, cached: true, elapsedMs: Date.now() - started, threads };
  }
  const binary = options.binary ?? stemsBinary();
  if (!binary) throw new Error("the vocal separator (stems-split) is missing from this installation / جداساز وکال در نصب پیدا نشد");
  const home = separatorHome();
  let modelArg: string;
  if (options.modelFile) {
    modelArg = path.resolve(options.modelFile);
  } else {
    if (!separatorModelState().downloaded) throw new Error("download the separator model first / اول مدل جداساز را دانلود کنید");
    modelArg = path.posix.join("models", SEPARATOR_MODEL.fileName);
  }
  if (running) throw new Error("a vocal separation is already running");
  const jobId = `sep-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const wavRel = path.posix.join("work", `${jobId}.wav`);
  const outRel = path.posix.join("work", jobId);
  const wavAbs = path.join(home, "work", `${jobId}.wav`);
  const outAbs = path.join(home, "work", jobId);
  fs.mkdirSync(workDir(), { recursive: true });
  fs.writeFileSync(wavAbs, options.wav);
  const args = stemsSplitArgs({ model: modelArg, wav: wavRel, out: outRel, quality: options.quality, threads: options.threads });
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(binary, args, { cwd: home, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      running = child;
      const tail: string[] = [];
      let buffer = "";
      const onData = (chunk: Buffer): void => {
        buffer += chunk.toString("utf8");
        // Progress lines end in "\r" (rewritten in place), the rest in "\n".
        const lines = buffer.split(/[\r\n]+/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const percent = parseStemsProgress(line);
          if (percent !== null) options.onProgress?.(percent);
          else if (line.trim()) {
            tail.push(line.trim());
            if (tail.length > 30) tail.shift();
          }
        }
      };
      child.stderr?.on("data", onData);
      child.stdout?.on("data", () => {
        /* the written stem paths; the file itself is the result */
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
        else reject(new Error(`stems-split exited with code ${code}: ${tail.slice(-6).join(" | ")}`));
      });
    });
    const vocal = fs.readFileSync(path.join(outAbs, "vocals.wav"));
    if (!looksLikeWav(vocal)) throw new Error("the separator wrote no vocal stem");
    const cachePath = vocalCachePath(options.audioSha, options.quality);
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(`${cachePath}.part`, vocal);
    fs.renameSync(`${cachePath}.part`, cachePath);
    return { wav: vocal, cached: false, elapsedMs: Date.now() - started, threads };
  } finally {
    running = null;
    fs.rmSync(wavAbs, { force: true });
    fs.rmSync(outAbs, { recursive: true, force: true });
  }
}
