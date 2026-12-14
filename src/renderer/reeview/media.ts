import {
  ALL_FORMATS,
  AudioBufferSink,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  UrlSource,
  canEncodeAudio,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type AudioSample,
  type InputAudioTrack,
  type VideoCodec,
  type VideoSample,
} from "mediabunny";
import { clipCensorPlan, planCoverAt, planIsPlain, planPieces, planTime, type ClipCensorPlan } from "@shared/reeviewCensor";
import { pickAudioTrack, type ReeviewAudioTrack, type ReeviewCard } from "@shared/reeview";
import type { ReeviewVideoProbe, TargetLanguage } from "@shared/types";
import { CLIP_AUDIO_BITRATE, CLIP_AUDIO_RATE, CLIP_SIZES, clipDimensions, type ClipSize } from "@shared/reeviewMedia";

export { CLIP_SIZES, clipDimensions, type ClipSize };

/**
 * ReeView media in the renderer (1.0.50), all through mediabunny/WebCodecs
 * (no ffmpeg): open the operator's film over rdmedia:// with range requests
 * (a 2-hour film is never loaded whole), list its audio tracks, decode a
 * window of the original-language audio for the timeline waveform, and cut
 * one MP4 (H.264 + AAC) per card. Films whose format or codecs Chromium
 * cannot read go through the bundled ffmpeg in the main process instead
 * (1.0.52, src/shared/reeviewMedia.ts).
 */

const AUDIO_BITRATE = CLIP_AUDIO_BITRATE;
const AUDIO_RATE = CLIP_AUDIO_RATE;

function openUrl(url: string): Input {
  return new Input({ source: new UrlSource(url, { parallelism: 2, maxCacheSize: 48 * 1024 * 1024 }), formats: ALL_FORMATS });
}

/** Persian + English reasons a codec cannot be used, for the operator. */
function codecHint(kind: "video" | "audio", codec: string | null): string {
  const name = codec ?? "?";
  if (kind === "audio" && /ac3|eac3|dts|truehd/i.test(name))
    return `صدای ${name} (دالبی/DTS) در برنامه باز نمی‌شود؛ یک نسخهٔ MP4 با صدای AAC بگیرید یا صدا را به AAC تبدیل کنید / ${name} audio cannot be decoded; use an MP4 with AAC audio`;
  if (kind === "video" && /hevc|h265/i.test(name))
    return `ویدیوی HEVC روی این سیستم باز نمی‌شود؛ نسخهٔ H.264 بگیرید / HEVC video does not decode on this machine; use an H.264 release`;
  return `کدک ${name} (${kind}) قابل خواندن نیست / the ${kind} codec ${name} cannot be decoded`;
}

export interface FilmProbe extends ReeviewVideoProbe {
  problems: string[];
}

/** Opens the film and reports what can be used. Never throws for codec problems; they come back in `problems`. */
export async function probeFilm(url: string): Promise<FilmProbe> {
  const input = openUrl(url);
  try {
    const problems: string[] = [];
    const durationMs = Math.round((await input.computeDuration()) * 1000);
    const video = await input.getPrimaryVideoTrack();
    const audios = await input.getAudioTracks();
    const audioTracks: ReeviewAudioTrack[] = [];
    for (const track of audios) {
      audioTracks.push({
        id: track.id,
        language: track.languageCode || "und",
        ...(track.name ? { name: track.name } : {}),
        ...(track.codec ? { codec: track.codec } : {}),
        channels: track.numberOfChannels,
        decodable: await track.canDecode(),
      });
    }
    const canDecodeVideo = video ? await video.canDecode() : false;
    if (!video) problems.push("فایل تصویر ندارد / the file has no video track");
    else if (!canDecodeVideo) problems.push(codecHint("video", video.codec));
    if (audioTracks.length === 0) problems.push("فایل صدا ندارد / the file has no audio track");
    else if (!audioTracks.some((track) => track.decodable)) problems.push(codecHint("audio", audioTracks[0].codec ?? null));
    return {
      durationMs,
      ...(video ? { width: video.displayWidth, height: video.displayHeight, videoCodec: video.codec ?? "unknown" } : {}),
      ...(audioTracks[0]?.codec ? { audioCodec: audioTracks[0].codec } : {}),
      canDecodeVideo,
      canDecodeAudio: audioTracks.some((track) => track.decodable),
      audioTracks,
      problems,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { problems: [`فایل ویدیو باز نشد / the video could not be opened: ${message}`], canDecodeVideo: false, canDecodeAudio: false };
  } finally {
    input.dispose();
  }
}

async function audioTrackOf(input: Input, wanted: number | undefined): Promise<InputAudioTrack | null> {
  const tracks = await input.getAudioTracks();
  return tracks.find((track) => track.id === wanted) ?? (await input.getPrimaryAudioTrack());
}

export interface Peaks {
  fromMs: number;
  toMs: number;
  /** Peak level (0..1) of every bucket. */
  values: Float32Array;
  bucketMs: number;
}

/** Peaks of the chosen audio track between `fromMs` and `toMs` (for the card waveform). */
export async function audioPeaks(url: string, trackId: number | undefined, fromMs: number, toMs: number, bucketMs = 20): Promise<Peaks | null> {
  const input = openUrl(url);
  try {
    const track = await audioTrackOf(input, trackId);
    if (!track || !(await track.canDecode())) return null;
    const buckets = Math.max(1, Math.ceil((toMs - fromMs) / bucketMs));
    const values = new Float32Array(buckets);
    const sink = new AudioBufferSink(track);
    for await (const { buffer, timestamp } of sink.buffers(fromMs / 1000, toMs / 1000)) {
      const rate = buffer.sampleRate;
      const channels = Math.min(2, buffer.numberOfChannels);
      const data = Array.from({ length: channels }, (_, index) => buffer.getChannelData(index));
      const startMs = timestamp * 1000;
      for (let index = 0; index < buffer.length; index += 4) {
        const at = startMs + (index / rate) * 1000;
        const bucket = Math.floor((at - fromMs) / bucketMs);
        if (bucket < 0 || bucket >= buckets) continue;
        let level = 0;
        for (const channel of data) level = Math.max(level, Math.abs(channel[index]));
        if (level > values[bucket]) values[bucket] = level;
      }
    }
    // Normalise to the loudest bucket so quiet dialogue still shows.
    let max = 0;
    for (const value of values) max = Math.max(max, value);
    if (max > 0) for (let index = 0; index < values.length; index += 1) values[index] = Math.min(1, values[index] / max);
    return { fromMs, toMs, values, bucketMs };
  } finally {
    input.dispose();
  }
}

let aacFallback: Promise<boolean> | null = null;

async function pickClipAudioCodec(): Promise<AudioCodec | null> {
  const options = { numberOfChannels: 2, sampleRate: AUDIO_RATE, bitrate: AUDIO_BITRATE };
  if (await canEncodeAudio("aac", options)) return "aac";
  aacFallback ??= import("@mediabunny/aac-encoder")
    .then((module) => {
      module.registerAacEncoder();
      return true;
    })
    .catch(() => false);
  if ((await aacFallback) && (await canEncodeAudio("aac", options))) return "aac";
  return null;
}

export interface CutProgress {
  cardId: string;
  index: number;
  total: number;
  /** 0..1 of the current card. */
  fraction: number;
}

export interface CutClip {
  cardId: string;
  bytes: Uint8Array;
  startMs: number;
  endMs: number;
  durationMs: number;
  width: number;
  height: number;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec;
  /** The card's censor key the clip was cut with ("" = uncensored). */
  censorKey: string;
}

/**
 * Frames of a censored card (timestamps are clip time from the card start):
 * a frame in a cut part is dropped, later frames move up by what was cut, and
 * a frame in a covered part is redrawn blurred (shrunk to 1/24 and stretched
 * back, so nothing can be made out) or black.
 */
function censorVideo(plan: ClipCensorPlan): (sample: VideoSample) => VideoSample | OffscreenCanvas | null {
  let canvas: OffscreenCanvas | null = null;
  let small: OffscreenCanvas | null = null;
  return (sample) => {
    const ms = sample.timestamp * 1000;
    const out = planTime(plan, ms);
    if (out === null) return null;
    sample.setTimestamp(out / 1000);
    const cover = planCoverAt(plan, ms);
    if (!cover) return sample;
    const width = sample.displayWidth;
    const height = sample.displayHeight;
    if (!canvas || canvas.width !== width || canvas.height !== height) canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2D canvas for the censor cover");
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    if (cover === "blur") {
      const sw = Math.max(4, Math.round(width / 24));
      const sh = Math.max(4, Math.round(height / 24));
      if (!small || small.width !== sw || small.height !== sh) small = new OffscreenCanvas(sw, sh);
      const tiny = small.getContext("2d");
      if (!tiny) throw new Error("no 2D canvas for the censor cover");
      tiny.imageSmoothingEnabled = true;
      tiny.imageSmoothingQuality = "high";
      sample.draw(tiny, 0, 0, sw, sh);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(small, 0, 0, width, height);
    }
    return canvas;
  };
}

/** Sound of a censored card: the parts inside a cut are trimmed away to the frame, later sound moves up. */
function censorAudio(plan: ClipCensorPlan): (sample: AudioSample) => AudioSample | AudioSample[] | null {
  return (sample) => {
    const startMs = sample.timestamp * 1000;
    const endMs = startMs + sample.duration * 1000;
    const pieces = planPieces(plan, startMs, endMs);
    if (pieces.length === 0) return null;
    const frames = sample.numberOfFrames;
    const out: AudioSample[] = [];
    for (const piece of pieces) {
      const from = Math.max(0, Math.min(frames, Math.round(((piece.fromMs - startMs) / 1000) * sample.sampleRate)));
      const to = Math.max(from, Math.min(frames, Math.round(((piece.toMs - startMs) / 1000) * sample.sampleRate)));
      if (to <= from) continue;
      const part = from === 0 && to === frames ? sample : sample.trim(from, to);
      part.setTimestamp(piece.outMs / 1000);
      out.push(part);
    }
    return out.length ? out : null;
  };
}

export class CutCancelled extends Error {
  constructor() {
    super("cut cancelled");
    this.name = "CutCancelled";
  }
}

export interface CutJob {
  cancel: () => void;
  done: Promise<void>;
}

/**
 * Cuts every card, one after another, handing each finished clip to `onClip`
 * (which stores it) before the next one starts, so a failure or a cancel
 * keeps the clips already made. Video is re-encoded so the cut is frame
 * exact at the card start; only the chosen audio track is kept.
 */
export function cutClips(options: {
  url: string;
  cards: readonly Pick<ReeviewCard, "id" | "startMs" | "endMs" | "censor">[];
  sourceWidth: number;
  sourceHeight: number;
  audioTracks: readonly ReeviewAudioTrack[];
  audioTrackId?: number;
  language: TargetLanguage;
  size: ClipSize;
  onProgress: (progress: CutProgress) => void;
  onClip: (clip: CutClip) => Promise<void>;
}): CutJob {
  let cancelled = false;
  let current: Conversion | null = null;
  const done = (async () => {
    const { width, height } = clipDimensions(options.sourceWidth, options.sourceHeight, options.size);
    const videoCodec = await getFirstEncodableVideoCodec(["avc", "hevc"], { width, height, bitrate: CLIP_SIZES[options.size].videoBitrate });
    if (!videoCodec) throw new Error("این سیستم ویدیوی H.264 نمی‌سازد / this machine cannot encode H.264 video");
    const audioCodec = await pickClipAudioCodec();
    if (!audioCodec) throw new Error("این سیستم صدای AAC نمی‌سازد / this machine cannot encode AAC audio");
    const chosen = pickAudioTrack(options.audioTracks, options.language, options.audioTrackId);
    for (const [index, card] of options.cards.entries()) {
      if (cancelled) throw new CutCancelled();
      options.onProgress({ cardId: card.id, index, total: options.cards.length, fraction: 0 });
      const input = openUrl(options.url);
      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
      // 1.0.56: censored parts leave the clip (frames and sound dropped, later ones moved up) or have their picture covered.
      const plan = clipCensorPlan(card);
      const censored = !planIsPlain(plan, card.endMs - card.startMs);
      try {
        const conversion = await Conversion.init({
          input,
          output,
          trim: { start: card.startMs / 1000, end: card.endMs / 1000 },
          video: (_track, n) =>
            n === 1
              ? {
                  width,
                  height,
                  fit: "contain",
                  codec: videoCodec,
                  bitrate: CLIP_SIZES[options.size].videoBitrate,
                  keyFrameInterval: 2,
                  ...(censored ? { forceTranscode: true, process: censorVideo(plan) } : {}),
                }
              : { discard: true },
          audio: (track) =>
            !chosen || track.id === chosen.id
              ? {
                  codec: audioCodec,
                  numberOfChannels: 2,
                  sampleRate: AUDIO_RATE,
                  bitrate: AUDIO_BITRATE,
                  ...(censored ? { forceTranscode: true, process: censorAudio(plan) } : {}),
                }
              : { discard: true },
          tags: {},
          showWarnings: false,
        });
        if (!conversion.isValid) {
          const reasons = conversion.discardedTracks.map((item) => `${item.track.type}: ${item.reason}`).join(", ");
          throw new Error(`${card.id}: the film cannot be converted (${reasons})`);
        }
        if (!conversion.utilizedTracks.some((track) => track.type === "audio"))
          throw new Error(`${card.id}: no usable audio track / صدای قابل استفاده پیدا نشد`);
        current = conversion;
        conversion.onProgress = (fraction) => options.onProgress({ cardId: card.id, index, total: options.cards.length, fraction });
        await conversion.execute();
        current = null;
        if (cancelled) throw new CutCancelled();
        const buffer = target.buffer;
        if (!buffer) throw new Error(`${card.id}: the cut produced no file`);
        const bytes = new Uint8Array(buffer);
        // Measure what was really written (the store checks it against the card).
        const check = new Input({ source: new BlobSource(new Blob([bytes])), formats: ALL_FORMATS });
        const durationMs = Math.round((await check.computeDuration()) * 1000);
        check.dispose();
        await options.onClip({
          cardId: card.id,
          bytes,
          startMs: card.startMs,
          endMs: card.endMs,
          durationMs,
          width,
          height,
          videoCodec,
          audioCodec,
          censorKey: plan.key,
        });
        options.onProgress({ cardId: card.id, index, total: options.cards.length, fraction: 1 });
      } catch (error) {
        if (cancelled || (error instanceof Error && error.name === "ConversionCanceledError")) throw new CutCancelled();
        throw error;
      } finally {
        input.dispose();
      }
    }
  })();
  return {
    cancel: () => {
      cancelled = true;
      void current?.cancel();
    },
    done,
  };
}

/** Clip sizes estimated before cutting (video + audio bitrate). */
export function estimateClipBytes(cards: readonly Pick<ReeviewCard, "startMs" | "endMs">[], size: ClipSize): number {
  const seconds = cards.reduce((sum, card) => sum + Math.max(0, card.endMs - card.startMs) / 1000, 0);
  return Math.round((seconds * (CLIP_SIZES[size].videoBitrate + AUDIO_BITRATE)) / 8);
}
