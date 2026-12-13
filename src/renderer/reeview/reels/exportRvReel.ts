import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  UrlSource,
  getFirstEncodableVideoCodec,
  type InputAudioTrack,
} from "mediabunny";
import { rvGainAt, type RvReelSpec } from "@shared/reeviewReels";
import { pickAudioCodec, REEL_SAMPLE_RATE, ReelExportCancelled, type ReelExportProgress, type ReelExportResult } from "../../reels/exportReel";
import { drawRvFrame, type RvScene, type Sized } from "./compositor";

/**
 * ReeView reel export (1.0.54): every frame drawn by the compositor, the film
 * picture read from the card's cut clip (or the linked film) through the media
 * protocol, the film's own sound for the same part with its fades, encoded
 * with WebCodecs into an MP4 (H.264 + AAC when available). Fully offline.
 */

export interface RvMediaSource {
  /** rdmedia URL of the clip or the film (range requests). */
  url: string;
  /** Film time of the source's 0 (the clip's start; 0 for the film). */
  offsetMs: number;
  /** Audio track of the film to use (undefined = the primary one). */
  audioTrackId?: number;
  kind: "clip" | "film";
}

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

function qualityOf(spec: RvReelSpec): Quality {
  return new Quality(spec.output.quality === "very-high" ? "very-high" : spec.output.quality === "medium" ? "medium" : "high");
}

function openSource(source: RvMediaSource): Input {
  return new Input({ source: new UrlSource(source.url, { parallelism: 2, maxCacheSize: 64 * 1024 * 1024 }), formats: ALL_FORMATS });
}

async function audioTrackOf(input: Input, wanted: number | undefined): Promise<InputAudioTrack | null> {
  const tracks = await input.getAudioTracks();
  return tracks.find((track) => track.id === wanted) ?? (await input.getPrimaryAudioTrack());
}

/** The source's sound for `[fromMs, toMs)` (source time) and where `fromMs` falls inside it. */
async function decodeRange(track: InputAudioTrack, fromMs: number, toMs: number): Promise<{ buffer: AudioBuffer; skipSec: number } | null> {
  const sink = new AudioBufferSink(track);
  const parts: AudioBuffer[] = [];
  let first: number | null = null;
  for await (const wrapped of sink.buffers(Math.max(0, fromMs / 1000), toMs / 1000)) {
    first ??= wrapped.timestamp;
    parts.push(wrapped.buffer);
  }
  if (parts.length === 0 || first === null) return null;
  const rate = parts[0].sampleRate;
  const channels = Math.min(2, Math.max(...parts.map((part) => part.numberOfChannels)));
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const joined = new AudioBuffer({ length, numberOfChannels: channels, sampleRate: rate });
  let offset = 0;
  for (const part of parts) {
    for (let channel = 0; channel < channels; channel += 1)
      joined.copyToChannel(part.getChannelData(Math.min(channel, part.numberOfChannels - 1)), channel, offset);
    offset += part.length;
  }
  return { buffer: joined, skipSec: Math.max(0, fromMs / 1000 - first) };
}

/** The reel soundtrack: the film's sound of the part with its volume and fades, silence under the end card. */
export async function renderRvAudio(scene: RvScene, sound: { buffer: AudioBuffer; skipSec: number } | null): Promise<AudioBuffer> {
  const { spec, timeline } = scene;
  const seconds = Math.max(0.1, timeline.totalMs / 1000);
  const context = new OfflineAudioContext(2, Math.ceil(seconds * REEL_SAMPLE_RATE), REEL_SAMPLE_RATE);
  if (!sound) return context.startRendering();
  const gain = context.createGain();
  gain.connect(context.destination);
  const points = Math.max(2, Math.min(4000, Math.ceil(seconds * 50)));
  const curve = new Float32Array(points);
  for (let index = 0; index < points; index += 1) curve[index] = rvGainAt(spec, timeline, (index / (points - 1)) * timeline.totalMs);
  gain.gain.setValueCurveAtTime(curve, 0, seconds);
  const source = context.createBufferSource();
  source.buffer = sound.buffer;
  source.connect(gain);
  source.start(0, sound.skipSec, timeline.sceneMs / 1000);
  return context.startRendering();
}

/** Source time (s) of the film picture at reel time `tMs` (frozen on the last frame under the end card). */
export function sourceSecondsAt(scene: RvScene, source: RvMediaSource, tMs: number): number {
  const { timeline } = scene;
  const abs = timeline.startMs + Math.min(Math.max(0, tMs), Math.max(0, timeline.sceneMs - 40));
  return Math.max(0, (abs - source.offsetMs) / 1000);
}

function frameSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, 1920 / Math.max(width, height, 1));
  const even = (value: number): number => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

export interface RvExportInput {
  scene: RvScene;
  source: RvMediaSource | null;
  onProgress?: (progress: ReelExportProgress) => void;
  signal?: AbortSignal;
}

export async function exportRvReel(input: RvExportInput): Promise<ReelExportResult> {
  const { scene, signal } = input;
  const spec = scene.spec;
  const { width, height } = scene;
  const fps = spec.output.fps;
  const durationMs = scene.timeline.totalMs;
  const frames = Math.max(1, Math.round((durationMs / 1000) * fps));
  const warnings: string[] = [];
  const report = (progress: ReelExportProgress): void => input.onProgress?.(progress);
  const check = (): void => {
    if (signal?.aborted) throw new ReelExportCancelled();
  };
  report({ stage: "prepare", fraction: 0 });

  const videoCodec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height, quality: qualityOf(spec) });
  if (!videoCodec) throw new Error("This computer cannot encode video (no H.264 / HEVC / VP9 / AV1 encoder in WebCodecs).");
  if (videoCodec !== "avc") warnings.push(`H.264 is not available here; the video uses ${videoCodec.toUpperCase()} (some apps may not accept it).`);
  const audioCodec = await pickAudioCodec();
  if (!audioCodec) warnings.push("No audio encoder is available; the video is silent.");
  else if (audioCodec !== "aac") warnings.push(`AAC is not available here; the sound uses ${audioCodec}.`);

  let media: Input | null = null;
  let frameIterator: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null, void, unknown> | null = null;
  let sound: { buffer: AudioBuffer; skipSec: number } | null = null;
  let picture = { width: 0, height: 0 };
  if (input.source) {
    const source = input.source;
    media = openSource(source);
    const track = await media.getPrimaryVideoTrack();
    if (track && (await track.canDecode())) {
      picture = frameSize(track.displayWidth, track.displayHeight);
      const sink = new CanvasSink(track, { width: picture.width, height: picture.height, fit: "fill", poolSize: 3 });
      const times = function* (): Generator<number> {
        for (let index = 0; index < frames; index += 1) yield sourceSecondsAt(scene, source, (index * 1000) / fps);
      };
      frameIterator = sink.canvasesAtTimestamps(times());
    } else warnings.push("The film picture cannot be decoded on this computer; a placeholder is drawn instead.");
    if (spec.video.volume > 0 && audioCodec) {
      const audio = await audioTrackOf(media, source.kind === "film" ? source.audioTrackId : undefined);
      if (audio && (await audio.canDecode())) {
        const from = scene.timeline.startMs - source.offsetMs;
        sound = await decodeRange(audio, from, from + scene.timeline.sceneMs + 50).catch(() => null);
      }
      if (!sound) warnings.push("The scene's sound cannot be decoded; the video is silent.");
    }
  } else warnings.push("No clip and no film: the picture is a placeholder.");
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
      const mixed = await renderRvAudio(scene, sound);
      check();
      await audioSource.add(mixed);
      audioSource.close();
    }
    let last: Sized | null = null;
    for (let index = 0; index < frames; index += 1) {
      check();
      const tMs = (index * 1000) / fps;
      if (frameIterator) {
        const next = await frameIterator.next();
        const wrapped = next.done ? null : next.value;
        if (wrapped) last = { source: wrapped.canvas, width: picture.width, height: picture.height };
      }
      drawRvFrame(context, scene, tMs, last);
      await videoSource.add(index / fps, 1 / fps);
      if (index % 6 === 0 || index === frames - 1) report({ stage: "video", fraction: 0.05 + 0.9 * ((index + 1) / frames), frame: index + 1, frames });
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
    media?.dispose?.();
  }
  if (!target.buffer) throw new Error("the encoder produced no file");
  report({ stage: "finish", fraction: 1 });
  return { bytes: target.buffer, videoCodec, audioCodec, frames, durationMs, warnings };
}

/** The film picture at reel time `tMs` (for a PNG still). */
export async function rvFrameAt(scene: RvScene, source: RvMediaSource, tMs: number): Promise<Sized | null> {
  const input = openSource(source);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const size = frameSize(track.displayWidth, track.displayHeight);
    const sink = new CanvasSink(track, { width: size.width, height: size.height, fit: "fill" });
    const wrapped = await sink.getCanvas(sourceSecondsAt(scene, source, tMs));
    return wrapped ? { source: wrapped.canvas, width: size.width, height: size.height } : null;
  } finally {
    input.dispose?.();
  }
}

/** One frame as PNG (cover image for the post). */
export async function renderRvPng(scene: RvScene, tMs: number, picture: Sized | null): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = scene.width;
  canvas.height = scene.height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("canvas 2D is not available");
  drawRvFrame(context, scene, tMs, picture);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("could not encode the frame");
  return blob.arrayBuffer();
}
