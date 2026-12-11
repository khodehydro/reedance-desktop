import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type VideoCodec,
} from "mediabunny";
import { clipDuration, songGainAt, videoTimeAt, type ReelSpec } from "@shared/reels";
import { drawReelFrame, type ReelScene, type Sized } from "./compositor";

/**
 * Reels export (1.0.45): renders every frame with the compositor and encodes
 * it with WebCodecs through mediabunny into an MP4 (H.264 + AAC when the
 * machine has them; HEVC/VP9/AV1 and Opus as fallbacks). Runs fully offline in
 * the renderer; the main process only writes the finished bytes.
 */

export const REEL_SAMPLE_RATE = 48_000;

export interface ReelExportProgress {
  stage: "prepare" | "audio" | "video" | "finish";
  /** 0..1 over the whole export. */
  fraction: number;
  frame?: number;
  frames?: number;
}

export interface ReelExportResult {
  bytes: ArrayBuffer;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec | null;
  frames: number;
  durationMs: number;
  warnings: string[];
}

/** A macrotask turn that is not throttled when the window is hidden (unlike setTimeout). */
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

export class ReelExportCancelled extends Error {
  constructor() {
    super("export cancelled");
    this.name = "ReelExportCancelled";
  }
}

function qualityOf(spec: ReelSpec): Quality {
  return new Quality(spec.output.quality === "very-high" ? "very-high" : spec.output.quality === "medium" ? "medium" : "high");
}

/** The first video codec this machine can encode at that size, preferring what social platforms accept best. */
export async function pickVideoCodec(width: number, height: number, spec: ReelSpec): Promise<VideoCodec | null> {
  return getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height, quality: qualityOf(spec) });
}

let aacFallback: Promise<boolean> | null = null;

/** AAC through WebCodecs, else the bundled WASM AAC encoder, else Opus. */
export async function pickAudioCodec(): Promise<AudioCodec | null> {
  const options = { numberOfChannels: 2, sampleRate: REEL_SAMPLE_RATE };
  if (await canEncodeAudio("aac", options)) return "aac";
  aacFallback ??= import("@mediabunny/aac-encoder")
    .then((module) => {
      module.registerAacEncoder();
      return true;
    })
    .catch(() => false);
  if ((await aacFallback) && (await canEncodeAudio("aac", options))) return "aac";
  if (await canEncodeAudio("opus", options)) return "opus";
  return null;
}

/** Decode the background video's own sound for `[fromMs, toMs)` into one buffer (null = no audio track). */
async function decodeVideoAudio(input: Input, fromMs: number, toMs: number): Promise<AudioBuffer | null> {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return null;
  const sink = new AudioBufferSink(track);
  const parts: AudioBuffer[] = [];
  for await (const wrapped of sink.buffers(fromMs / 1000, toMs / 1000)) parts.push(wrapped.buffer);
  if (parts.length === 0) return null;
  const rate = parts[0].sampleRate;
  const channels = Math.min(2, Math.max(...parts.map((part) => part.numberOfChannels)));
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
  let offset = 0;
  for (const part of parts) {
    for (let channel = 0; channel < channels; channel += 1) {
      joined.copyToChannel(part.getChannelData(Math.min(channel, part.numberOfChannels - 1)), channel, offset);
    }
    offset += part.length;
  }
  return joined;
}

/**
 * The reel soundtrack: the song range with fade in/out and its volume, plus
 * (optionally) the background video's sound looped with it.
 */
export async function renderReelAudio(spec: ReelSpec, song: AudioBuffer, video: { buffer: AudioBuffer; loopMs: number } | null): Promise<AudioBuffer> {
  const total = clipDuration(spec);
  const seconds = total / 1000;
  const context = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * REEL_SAMPLE_RATE)), REEL_SAMPLE_RATE);
  const master = context.createGain();
  master.connect(context.destination);
  // Fade envelope (song volume 1 here; each source has its own level).
  const points = Math.max(2, Math.min(4000, Math.ceil(seconds * 50)));
  const curve = new Float32Array(points);
  const unity = { ...spec, clip: { ...spec.clip, songVolume: 1 } };
  for (let index = 0; index < points; index += 1) curve[index] = songGainAt(unity, (index / (points - 1)) * total);
  master.gain.setValueCurveAtTime(curve, 0, seconds);

  const songGain = context.createGain();
  songGain.gain.value = spec.clip.songVolume;
  songGain.connect(master);
  const source = context.createBufferSource();
  source.buffer = song;
  source.connect(songGain);
  source.start(0, spec.clip.startMs / 1000, seconds);

  if (video && spec.background.videoVolume > 0 && video.loopMs > 0) {
    const videoGain = context.createGain();
    videoGain.gain.value = spec.background.videoVolume;
    videoGain.connect(master);
    const loop = video.loopMs / 1000;
    for (let at = 0; at < seconds; at += loop) {
      const piece = context.createBufferSource();
      piece.buffer = video.buffer;
      piece.connect(videoGain);
      piece.start(at, 0, Math.min(loop, seconds - at));
    }
  }
  return context.startRendering();
}

export interface ReelExportInput {
  /** Scene at the output size. */
  scene: ReelScene;
  /** The decoded song (any sample rate). */
  song: AudioBuffer;
  /** Background video file when the background is a video. */
  video: Blob | null;
  onProgress?: (progress: ReelExportProgress) => void;
  signal?: AbortSignal;
}

export async function exportReel(input: ReelExportInput): Promise<ReelExportResult> {
  const { scene, song, signal } = input;
  const spec = scene.spec;
  const width = scene.width;
  const height = scene.height;
  const fps = spec.output.fps;
  const durationMs = clipDuration(spec);
  const frames = Math.max(1, Math.round((durationMs / 1000) * fps));
  const warnings: string[] = [];
  const report = (progress: ReelExportProgress): void => input.onProgress?.(progress);
  const check = (): void => {
    if (signal?.aborted) throw new ReelExportCancelled();
  };
  report({ stage: "prepare", fraction: 0 });

  const videoCodec = await pickVideoCodec(width, height, spec);
  if (!videoCodec) throw new Error("This computer cannot encode video (no H.264 / HEVC / VP9 / AV1 encoder in WebCodecs).");
  if (videoCodec !== "avc") warnings.push(`H.264 is not available here; the video uses ${videoCodec.toUpperCase()} (some apps may not accept it).`);
  const audioCodec = await pickAudioCodec();
  if (!audioCodec) warnings.push("No audio encoder is available; the video is silent.");
  else if (audioCodec !== "aac") warnings.push(`AAC is not available here; the sound uses ${audioCodec}.`);

  // Background video decoder (frames are delivered already cropped to the output size).
  let videoInput: Input | null = null;
  let frameIterator: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null, void, unknown> | null = null;
  let videoAudio: { buffer: AudioBuffer; loopMs: number } | null = null;
  if (spec.background.mode === "video" && input.video) {
    videoInput = new Input({ source: new BlobSource(input.video), formats: ALL_FORMATS });
    const track = await videoInput.getPrimaryVideoTrack();
    if (track && (await track.canDecode())) {
      const videoMs = (await track.computeDuration()) * 1000;
      const sink = new CanvasSink(track, { width, height, fit: "cover", poolSize: 3 });
      const times = function* (): Generator<number> {
        for (let index = 0; index < frames; index += 1) yield videoTimeAt(spec, (index * 1000) / fps, videoMs) / 1000;
      };
      frameIterator = sink.canvasesAtTimestamps(times());
      if (spec.background.videoVolume > 0) {
        const offset = Math.min(spec.background.videoOffsetMs, Math.max(0, videoMs - 100));
        const loopMs = Math.max(100, videoMs - offset);
        const buffer = await decodeVideoAudio(videoInput, offset, offset + Math.min(loopMs, durationMs)).catch(() => null);
        if (buffer) videoAudio = { buffer, loopMs: Math.min(loopMs, buffer.duration * 1000) };
        else warnings.push("The background video has no sound that can be decoded; only the song is used.");
      }
    } else {
      warnings.push("The background video cannot be decoded on this computer; the background colour is used instead.");
    }
  }
  check();

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("canvas 2D is not available");
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, quality: qualityOf(spec), keyFrameInterval: 2 });
  output.addVideoTrack(videoSource, { frameRate: fps });
  const audioSource = audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: new Quality("high") }) : null;
  if (audioSource) output.addAudioTrack(audioSource);

  try {
    await output.start();
    if (audioSource) {
      report({ stage: "audio", fraction: 0.02 });
      const mixed = await renderReelAudio(spec, song, videoAudio);
      check();
      await audioSource.add(mixed);
      audioSource.close();
    }
    for (let index = 0; index < frames; index += 1) {
      check();
      const tMs = (index * 1000) / fps;
      let background: Sized | null = null;
      if (frameIterator) {
        const next = await frameIterator.next();
        const wrapped = next.done ? null : next.value;
        if (wrapped) background = { source: wrapped.canvas, width, height };
      }
      drawReelFrame(context, scene, tMs, background);
      await videoSource.add(index / fps, 1 / fps);
      if (index % 6 === 0 || index === frames - 1) report({ stage: "video", fraction: 0.05 + 0.9 * ((index + 1) / frames), frame: index + 1, frames });
      // Let the window breathe (progress, cancel button) during long exports.
      if (index % 15 === 14) await yieldToUi();
    }
    videoSource.close();
    report({ stage: "finish", fraction: 0.97 });
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  } finally {
    await frameIterator?.return(undefined).catch(() => undefined);
    videoInput?.dispose?.();
  }
  if (!target.buffer) throw new Error("the encoder produced no file");
  report({ stage: "finish", fraction: 1 });
  return { bytes: target.buffer, videoCodec, audioCodec, frames, durationMs, warnings };
}

/** One frame as PNG (thumbnail / cover image for the post). */
export async function renderReelPng(scene: ReelScene, tMs: number, background: Sized | null): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = scene.width;
  canvas.height = scene.height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("canvas 2D is not available");
  drawReelFrame(context, scene, tMs, background);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("could not encode the frame");
  return blob.arrayBuffer();
}

/** Decode the background video frame for a PNG still at reel time `tMs`. */
export async function videoFrameAt(video: Blob, spec: ReelSpec, tMs: number, width: number, height: number): Promise<Sized | null> {
  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const videoMs = (await track.computeDuration()) * 1000;
    const sink = new CanvasSink(track, { width, height, fit: "cover" });
    const wrapped = await sink.getCanvas(videoTimeAt(spec, tMs, videoMs) / 1000);
    return wrapped ? { source: wrapped.canvas, width, height } : null;
  } finally {
    input.dispose?.();
  }
}
