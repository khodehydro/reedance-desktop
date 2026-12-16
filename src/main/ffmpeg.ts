import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseFfmpegInfo, parseFfmpegProgress, type FfMedia } from "../shared/reeviewMedia";
import { frameDb, quantizeDb, SPEECH_FRAME_MS } from "../shared/reeviewSync";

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

/** Sample rate of the loudness read: enough for speech (up to 3.4 kHz) and light to decode. */
const LOUDNESS_RATE = 8000;

/**
 * Loudness of one audio stream per `SPEECH_FRAME_MS` frame (1.0.58, ReeView
 * automatic sync): one byte per frame (`quantizeDb`). The dialogue band only
 * (200–3400 Hz) and, in a 5.1 / 7.1 mix, only the centre channel, where films
 * put the dialogue. A feature film takes about a minute; nothing is written.
 */
export function readAudioLoudness(
  file: string,
  streamIndex: number,
  options: { channels?: number | null; onTime?: (ms: number) => void; signal?: AbortSignal } = {},
): Promise<Uint8Array> {
  const binary = requireBinary();
  if (options.signal?.aborted) return Promise.reject(new FfmpegCancelled());
  const centre = (options.channels ?? 0) >= 6 ? "pan=mono|c0=c2," : "";
  const args = [
    "-hide_banner",
    "-nostdin",
    "-loglevel",
    "error",
    "-nostats",
    "-progress",
    "pipe:2",
    "-i",
    file,
    "-map",
    `0:${streamIndex}`,
    "-vn",
    "-sn",
    "-dn",
    "-af",
    `${centre}highpass=f=200,lowpass=f=3400`,
    "-ac",
    "1",
    "-ar",
    String(LOUDNESS_RATE),
    "-f",
    "s16le",
    "pipe:1",
  ];
  const perFrame = (LOUDNESS_RATE * SPEECH_FRAME_MS) / 1000;
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let frames = new Uint8Array(360_000);
    let count = 0;
    let sum = 0;
    let inFrame = 0;
    let carry: number | null = null;
    const push = (byte: number): void => {
      if (count === frames.length) {
        const grown = new Uint8Array(frames.length * 2);
        grown.set(frames);
        frames = grown;
      }
      frames[count] = byte;
      count += 1;
    };
    const sample = (value: number): void => {
      sum += value * value;
      inFrame += 1;
      if (inFrame === perFrame) {
        push(quantizeDb(frameDb(sum, inFrame)));
        sum = 0;
        inFrame = 0;
      }
    };
    child.stdout?.on("data", (chunk: Buffer) => {
      let offset = 0;
      if (carry !== null && chunk.length > 0) {
        const value = (chunk[0] << 8) | carry;
        sample(value >= 0x8000 ? value - 0x10000 : value);
        carry = null;
        offset = 1;
      }
      const end = offset + ((chunk.length - offset) & ~1);
      for (let index = offset; index < end; index += 2) sample(chunk.readInt16LE(index));
      if (end < chunk.length) carry = chunk[end];
    });
    const tail: string[] = [];
    let err = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      err += chunk.toString("utf8");
      const lines = err.split(/\r?\n/);
      err = lines.pop() ?? "";
      for (const line of lines) {
        const ms = parseFfmpegProgress(line);
        if (ms !== null) options.onTime?.(ms);
        else if (line.trim() && !/^[a-z_]+=/.test(line.trim())) {
          tail.push(line.trim());
          if (tail.length > 20) tail.shift();
        }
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
      if (options.signal?.aborted) reject(new FfmpegCancelled());
      else if (code !== 0) reject(new Error(`ffmpeg exited with code ${code}: ${tail.slice(-4).join(" | ") || "no message"}`));
      else {
        if (inFrame > 0) push(quantizeDb(frameDb(sum, inFrame)));
        resolve(frames.slice(0, count));
      }
    });
  });
}
