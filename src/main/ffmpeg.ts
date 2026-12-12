import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseFfmpegInfo, parseFfmpegProgress, type FfMedia } from "../shared/reeviewMedia";

/**
 * The bundled ffmpeg (Studio 1.0.52, pinned in scripts/fetch-ffmpeg.mjs and
 * shipped as resources/ffmpeg/ffmpeg.exe). ReeView uses it to read films in
 * any format and cut the card clips; it never touches the network.
 */

const EXE = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";

/** Location of ffmpeg: env override, packaged resources, or vendor/ffmpeg in a checkout. */
export function ffmpegBinary(): string | null {
  const candidates: string[] = [];
  const override = process.env.REEDANCE_FFMPEG;
  if (override && override.trim()) candidates.push(path.resolve(override));
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resources) candidates.push(path.join(resources, "ffmpeg", EXE));
  candidates.push(path.resolve(__dirname, "..", "..", "vendor", "ffmpeg", EXE));
  candidates.push(path.resolve(process.cwd(), "vendor", "ffmpeg", EXE));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

function requireBinary(): string {
  const binary = ffmpegBinary();
  if (!binary) throw new Error("ffmpeg is missing from this installation / ffmpeg در نصب پیدا نشد؛ نصب‌کنندهٔ تازه را نصب کنید");
  return binary;
}

/** What is inside a media file (streams, codecs, duration). */
export function inspectMedia(file: string, timeoutMs = 60_000): Promise<FfMedia> {
  const binary = requireBinary();
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ["-hide_banner", "-nostdin", "-i", file], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < 512 * 1024) stderr += chunk.toString("utf8");
    });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    // Exit code 1 is normal here ("At least one output file must be specified").
    child.on("close", () => {
      clearTimeout(timer);
      try {
        resolve(parseFfmpegInfo(stderr));
      } catch (error) {
        reject(error);
      }
    });
  });
}

export class FfmpegCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "FfmpegCancelled";
  }
}

/** Runs ffmpeg with `-progress pipe:1` in the arguments; reports the output time in ms. */
export function runFfmpeg(args: readonly string[], options: { onTime?: (ms: number) => void; signal?: AbortSignal } = {}): Promise<void> {
  const binary = requireBinary();
  if (options.signal?.aborted) return Promise.reject(new FfmpegCancelled());
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [...args], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const tail: string[] = [];
    let out = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      out += chunk.toString("utf8");
      const lines = out.split(/\r?\n/);
      out = lines.pop() ?? "";
      for (const line of lines) {
        const ms = parseFfmpegProgress(line);
        if (ms !== null) options.onTime?.(ms);
      }
    });
    let err = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      err += chunk.toString("utf8");
      const lines = err.split(/\r?\n/);
      err = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        tail.push(line.trim());
        if (tail.length > 20) tail.shift();
      }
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
      if (err.trim()) tail.push(err.trim());
      if (options.signal?.aborted) reject(new FfmpegCancelled());
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${tail.slice(-4).join(" | ") || "no message"}`));
    });
  });
}
