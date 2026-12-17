/**
 * ReeView film formats (Studio 1.0.52).
 *
 * The film the operator links is only a source: each card is cut into its own
 * small MP4 (H.264 + AAC) inside the studio and only those clips go into the
 * pack. Two engines read the film:
 *
 *   "browser"  MP4/MOV/MKV/WebM whose codecs Chromium decodes (H.264, VP8/9,
 *              AV1 with AAC, MP3, Opus, Vorbis or FLAC): the renderer plays it
 *              directly and cuts with mediabunny/WebCodecs (1.0.50).
 *   "ffmpeg"   everything else (AVI, WMV, FLV, TS, MPG, 3GP, OGV, HEVC,
 *              Dolby/DTS audio, …): the bundled ffmpeg reads the original,
 *              makes a light preview MP4 for the timeline and cuts the clips.
 *
 * Everything here is pure (no Node, no DOM) so it is shared by the main
 * process, the renderer and the tests.
 */

import type { ClipCensorPlan } from "./reeviewCensor";

/** Extensions the film picker accepts. */
/** Subtitle files the automatic sync reads (1.0.58). */
export const SUBTITLE_EXTENSIONS = ["srt", "ass", "ssa", "vtt"] as const;

export const REEVIEW_VIDEO_EXTENSIONS = [
  "mp4",
  "m4v",
  "mov",
  "mkv",
  "webm",
  "avi",
  "divx",
  "wmv",
  "asf",
  "flv",
  "f4v",
  "ts",
  "m2ts",
  "mts",
  "m2t",
  "mpg",
  "mpeg",
  "m2v",
  "vob",
  "3gp",
  "3g2",
  "ogv",
  "ogm",
  "rm",
  "rmvb",
  "dv",
  "mxf",
  "nut",
  "y4m",
] as const;

/** Extensions Chromium can open without ffmpeg (when their codecs decode). */
export const REEVIEW_BROWSER_EXTENSIONS = ["mp4", "m4v", "mov", "mkv", "webm"] as const;

export type ReeviewEngine = "browser" | "ffmpeg";

/* ------------------------------------------------------------------------ */
/* Clip sizes (shared by the mediabunny and the ffmpeg cut)                  */
/* ------------------------------------------------------------------------ */

export type ClipSize = "720" | "540";

export const CLIP_SIZES: Record<ClipSize, { height: number; videoBitrate: number; fa: string; en: string }> = {
  "720": { height: 720, videoBitrate: 1_500_000, fa: "۷۲۰p (حدود ۵ مگ برای ۳۰ ثانیه)", en: "720p (about 5 MB per 30 s)" },
  "540": { height: 540, videoBitrate: 950_000, fa: "۵۴۰p (حدود ۳٫۵ مگ برای ۳۰ ثانیه)", en: "540p (about 3.5 MB per 30 s)" },
};

export const CLIP_AUDIO_BITRATE = 112_000;
export const CLIP_AUDIO_RATE = 48_000;

const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);

/** Clip frame size: at most the chosen height, never upscaled, display aspect kept, even numbers. */
export function clipDimensions(sourceWidth: number, sourceHeight: number, size: ClipSize): { width: number; height: number } {
  const height = Math.min(CLIP_SIZES[size].height, sourceHeight || CLIP_SIZES[size].height);
  const width = sourceWidth && sourceHeight ? even((sourceWidth / sourceHeight) * height) : even((16 / 9) * height);
  return { width, height: even(height) };
}

/* ------------------------------------------------------------------------ */
/* What ffmpeg reports about a file                                         */
/* ------------------------------------------------------------------------ */

export interface FfVideoStream {
  index: number;
  codec: string;
  /** Coded size. */
  width: number;
  height: number;
  /** Size as shown (sample aspect applied). */
  displayWidth: number;
  displayHeight: number;
  pixelFormat: string | null;
}

export interface FfAudioStream {
  index: number;
  codec: string;
  language: string;
  title?: string;
  channels: number | null;
  sampleRate: number | null;
}

export interface FfMedia {
  /** ffmpeg demuxer name ("matroska,webm", "avi", "mov,mp4,m4a,3gp,3g2,mj2", …). */
  container: string;
  durationMs: number | null;
  video: FfVideoStream | null;
  audio: FfAudioStream[];
}

function channelCount(layout: string): number | null {
  const text = layout.trim().toLowerCase();
  if (text === "mono") return 1;
  if (text === "stereo" || text === "downmix") return 2;
  if (text.startsWith("2.1") || text.startsWith("3.0")) return 3;
  if (text.startsWith("quad") || text.startsWith("4.0") || text.startsWith("3.1")) return 4;
  if (text.startsWith("4.1") || text.startsWith("5.0")) return 5;
  if (text.startsWith("5.1") || text.startsWith("6.0")) return 6;
  if (text.startsWith("6.1") || text.startsWith("7.0")) return 7;
  if (text.startsWith("7.1")) return 8;
  const match = /^(\d+) channels?/.exec(text);
  return match ? Number(match[1]) : null;
}

/**
 * Parses what `ffmpeg -hide_banner -i <file>` prints (no ffprobe needed).
 * Throws when ffmpeg could not open the file.
 */
export function parseFfmpegInfo(stderr: string): FfMedia {
  const lines = stderr.split(/\r?\n/);
  const input = lines.findIndex((line) => /^Input #0, /.test(line));
  if (input < 0) {
    const reason = lines.map((line) => line.trim()).filter((line) => line && !/output file must be specified/i.test(line));
    throw new Error(`ffmpeg could not open the file${reason.length ? `: ${reason.slice(-2).join(" | ")}` : ""}`);
  }
  const container = /^Input #0, (.+?), from /.exec(lines[input])?.[1]?.trim() ?? "unknown";
  let durationMs: number | null = null;
  let video: FfVideoStream | null = null;
  const audio: FfAudioStream[] = [];
  let current: FfAudioStream | null = null;
  for (const line of lines.slice(input + 1)) {
    if (/^(Input #1|Output #|Stream mapping|At least one output)/.test(line)) break;
    const duration = /^\s+Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(line);
    if (duration) {
      durationMs = Math.round((Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])) * 1000);
      continue;
    }
    const stream = /^\s+Stream #0:(\d+)(?:\[[^\]]*\])?(?:\(([A-Za-z]{2,8})\))?: (Video|Audio|Subtitle|Data|Attachment): ([A-Za-z0-9_-]+)(.*)$/.exec(line);
    if (stream) {
      current = null;
      const [, index, language, type, codec, rest] = stream;
      if (type === "Video") {
        // Cover art in MKV/MP4 is a one-frame "video" stream; the film is the first real one.
        if (video || /\(attached pic\)/.test(rest) || /^(mjpeg|png|bmp|gif|webp)$/i.test(codec)) continue;
        const size = /,\s*(\d{2,5})x(\d{2,5})\b/.exec(rest);
        if (!size) continue;
        const width = Number(size[1]);
        const height = Number(size[2]);
        const sar = /SAR (\d+):(\d+)/.exec(rest);
        const sarW = sar ? Number(sar[1]) : 1;
        const sarH = sar ? Number(sar[2]) : 1;
        const displayWidth = sarW > 0 && sarH > 0 ? even((width * sarW) / sarH) : width;
        const pixel = /,\s*((?:yuvj?|yuva|nv|p0|gray|rgb|bgr|gbr|xyz)[a-z0-9]*)\b/i.exec(rest);
        video = {
          index: Number(index),
          codec: codec.toLowerCase(),
          width,
          height,
          displayWidth,
          displayHeight: height,
          pixelFormat: pixel ? pixel[1].toLowerCase() : null,
        };
      } else if (type === "Audio") {
        const hz = /,\s*(\d{4,6}) Hz,\s*([^,]+)/.exec(rest);
        current = {
          index: Number(index),
          codec: codec.toLowerCase(),
          language: (language ?? "und").toLowerCase(),
          channels: hz ? channelCount(hz[2]) : null,
          sampleRate: hz ? Number(hz[1]) : null,
        };
        audio.push(current);
      }
      continue;
    }
    const title = /^\s{6,}title\s*:\s*(.+)$/.exec(line);
    if (title && current && !current.title) current.title = title[1].trim().slice(0, 80);
  }
  return { container, durationMs, video, audio };
}

/* ------------------------------------------------------------------------ */
/* Which engine                                                             */
/* ------------------------------------------------------------------------ */

const BROWSER_CONTAINERS = [/^mov,mp4/, /^matroska/];
const BROWSER_VIDEO = new Set(["h264", "vp8", "vp9", "av1"]);
const BROWSER_PIXELS = new Set(["yuv420p", "yuvj420p"]);
const BROWSER_AUDIO = new Set(["aac", "mp3", "opus", "vorbis", "flac"]);

/** The audio stream to use: the chosen one, else the first in the film's language, else the first. */
export function pickFfAudio(audio: readonly FfAudioStream[], languageCodes: readonly string[], chosen?: number): FfAudioStream | null {
  return audio.find((item) => item.index === chosen) ?? audio.find((item) => languageCodes.includes(item.language)) ?? audio[0] ?? null;
}

/**
 * "browser" when Chromium can play and cut the film itself, "ffmpeg" otherwise.
 * The original-language track decides for audio: a decodable dub next to an
 * AC3 original still needs ffmpeg.
 */
export function chooseEngine(media: FfMedia, extension: string, languageCodes: readonly string[]): { engine: ReeviewEngine; reasons: string[] } {
  const reasons: string[] = [];
  const ext = extension.toLowerCase().replace(/^\./, "");
  if (!(REEVIEW_BROWSER_EXTENSIONS as readonly string[]).includes(ext) || !BROWSER_CONTAINERS.some((pattern) => pattern.test(media.container)))
    reasons.push(`container ${media.container}`);
  if (!media.video) reasons.push("no video stream");
  else {
    if (!BROWSER_VIDEO.has(media.video.codec)) reasons.push(`video ${media.video.codec}`);
    if (media.video.pixelFormat && !BROWSER_PIXELS.has(media.video.pixelFormat)) reasons.push(`pixels ${media.video.pixelFormat}`);
  }
  const track = pickFfAudio(media.audio, languageCodes);
  if (track && !BROWSER_AUDIO.has(track.codec)) reasons.push(`audio ${track.codec}`);
  return { engine: reasons.length ? "ffmpeg" : "browser", reasons };
}

/* ------------------------------------------------------------------------ */
/* ffmpeg command lines                                                      */
/* ------------------------------------------------------------------------ */

const seconds = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(3);

const COMMON_HEAD = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "error", "-y", "-progress", "pipe:1"];
const COMMON_TAIL = ["-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1", "-max_muxing_queue_size", "4096", "-movflags", "+faststart", "-f", "mp4"];
/**
 * Reproducible clips (1.0.72): a fixed encoder thread count (x264 output depends on it) and bit-exact
 * muxing (no encoder version string or time in the MP4), so the same film, card and settings cut with
 * this Studio's ffmpeg give the same bytes on every computer, and so the same pack.
 */
export const CLIP_REPRODUCIBLE = ["-threads", "4", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact"];

export const PREVIEW_HEIGHT = 540;

/** Whether the preview can keep the film's own video (fast) instead of re-encoding it. */
export function previewCopiesVideo(video: FfVideoStream): boolean {
  return video.codec === "h264" && (video.pixelFormat === null || BROWSER_PIXELS.has(video.pixelFormat));
}

/**
 * The timeline preview: one MP4 the renderer can play and read the waveform
 * of, on the same time axis as the original (it starts at 0, like every
 * player). H.264 video is copied as is; anything else becomes a light 540p
 * H.264. Only the original-language audio is kept (AAC stereo). It lives in
 * the studio cache and never goes into a pack.
 */
export function previewArgs(input: string, media: FfMedia, audioIndex: number, output: string): string[] {
  if (!media.video) throw new Error("the film has no video stream");
  const video = media.video;
  const videoArgs = previewCopiesVideo(video)
    ? ["-c:v", "copy"]
    : (() => {
        const height = even(Math.min(PREVIEW_HEIGHT, video.displayHeight));
        const width = even((video.displayWidth / video.displayHeight) * height);
        return [
          "-vf",
          `yadif=deint=interlaced,scale=${width}:${height}:flags=bilinear,setsar=1,format=yuv420p`,
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-crf",
          "27",
          "-g",
          "48",
          "-pix_fmt",
          "yuv420p",
        ];
      })();
  return [
    ...COMMON_HEAD,
    "-fflags",
    "+genpts",
    "-i",
    input,
    "-map",
    `0:${video.index}`,
    "-map",
    `0:${audioIndex}`,
    ...videoArgs,
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ac",
    "2",
    "-ar",
    String(CLIP_AUDIO_RATE),
    ...COMMON_TAIL,
    output,
  ];
}

/**
 * One card clip from the original film: frame-exact start (input seek with
 * re-encode), H.264 High + AAC stereo, the same size and bitrate as the
 * mediabunny cut, a key frame every 2 s, interlaced sources deinterlaced.
 */
export function clipArgs(options: {
  input: string;
  media: FfMedia;
  audioIndex: number;
  startMs: number;
  endMs: number;
  size: ClipSize;
  output: string;
  /** 1.0.56: parts cut out and pictures covered (times relative to the card start). */
  censor?: Pick<ClipCensorPlan, "keep" | "covers">;
}): {
  args: string[];
  width: number;
  height: number;
} {
  const video = options.media.video;
  if (!video) throw new Error("the film has no video stream");
  const { width, height } = clipDimensions(video.displayWidth, video.displayHeight, options.size);
  const bitrate = CLIP_SIZES[options.size].videoBitrate;
  if (options.censor) return { args: censoredClipArgs(options, video.index, width, height, bitrate, options.censor), width, height };
  const args = [
    ...COMMON_HEAD,
    "-fflags",
    "+genpts",
    "-ss",
    seconds(options.startMs),
    "-i",
    options.input,
    "-t",
    seconds(options.endMs - options.startMs),
    "-map",
    `0:${video.index}`,
    "-map",
    `0:${options.audioIndex}`,
    "-vf",
    `yadif=deint=interlaced,scale=${width}:${height}:flags=bicubic,setsar=1,format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    "faster",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-b:v",
    String(bitrate),
    "-maxrate",
    String(Math.round(bitrate * 1.5)),
    "-bufsize",
    String(bitrate * 2),
    "-force_key_frames",
    "expr:gte(t,n_forced*2)",
    "-c:a",
    "aac",
    "-b:a",
    String(CLIP_AUDIO_BITRATE),
    "-ac",
    "2",
    "-ar",
    String(CLIP_AUDIO_RATE),
    "-avoid_negative_ts",
    "make_zero",
    ...CLIP_REPRODUCIBLE,
    ...COMMON_TAIL,
    options.output,
  ];
  return { args, width, height };
}

/**
 * The censored cut (1.0.56): the same encode as `clipArgs`, through one
 * filter graph. Covered parts are blurred (a heavy box blur) or blacked out
 * on the picture only; then each kept segment is trimmed from the picture and
 * the sound and the segments are joined, so a cut part leaves both.
 */
function censoredClipArgs(
  options: { input: string; audioIndex: number; startMs: number; endMs: number; output: string },
  videoIndex: number,
  width: number,
  height: number,
  bitrate: number,
  censor: Pick<ClipCensorPlan, "keep" | "covers">,
): string[] {
  const keep = censor.keep.filter((span) => span.endMs - span.startMs >= 40);
  if (keep.length === 0) throw new Error("nothing of the card is left after censorship");
  const between = (startMs: number, endMs: number): string => `enable='between(t,${seconds(startMs)},${seconds(endMs)})'`;
  // Luma radius limited by the chroma plane (half size): at most a quarter of the short side.
  const radius = Math.max(8, Math.min(Math.round(Math.min(width, height) / 14), Math.floor(Math.min(width, height) / 4) - 1));
  const covers = censor.covers.map((span) =>
    span.mode === "black"
      ? `drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:${between(span.startMs, span.endMs)}`
      : `boxblur=luma_radius=${radius}:luma_power=3:${between(span.startMs, span.endMs)}`,
  );
  const picture = [`yadif=deint=interlaced`, `scale=${width}:${height}:flags=bicubic`, `setsar=1`, `format=yuv420p`, ...covers].join(",");
  const graph: string[] = [];
  const n = keep.length;
  if (n === 1) {
    const [span] = keep;
    graph.push(`[0:${videoIndex}]${picture},trim=start=${seconds(span.startMs)}:end=${seconds(span.endMs)},setpts=PTS-STARTPTS[vout]`);
    graph.push(`[0:${options.audioIndex}]atrim=start=${seconds(span.startMs)}:end=${seconds(span.endMs)},asetpts=PTS-STARTPTS[aout]`);
  } else {
    graph.push(`[0:${videoIndex}]${picture},split=${n}${keep.map((_, index) => `[vs${index}]`).join("")}`);
    graph.push(`[0:${options.audioIndex}]asplit=${n}${keep.map((_, index) => `[as${index}]`).join("")}`);
    keep.forEach((span, index) => {
      graph.push(`[vs${index}]trim=start=${seconds(span.startMs)}:end=${seconds(span.endMs)},setpts=PTS-STARTPTS[v${index}]`);
      graph.push(`[as${index}]atrim=start=${seconds(span.startMs)}:end=${seconds(span.endMs)},asetpts=PTS-STARTPTS[a${index}]`);
    });
    graph.push(`${keep.map((_, index) => `[v${index}][a${index}]`).join("")}concat=n=${n}:v=1:a=1[vout][aout]`);
  }
  return [
    ...COMMON_HEAD,
    "-fflags",
    "+genpts",
    "-ss",
    seconds(options.startMs),
    "-t",
    seconds(options.endMs - options.startMs),
    "-i",
    options.input,
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "faster",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-b:v",
    String(bitrate),
    "-maxrate",
    String(Math.round(bitrate * 1.5)),
    "-bufsize",
    String(bitrate * 2),
    "-force_key_frames",
    "expr:gte(t,n_forced*2)",
    "-c:a",
    "aac",
    "-b:a",
    String(CLIP_AUDIO_BITRATE),
    "-ac",
    "2",
    "-ar",
    String(CLIP_AUDIO_RATE),
    ...CLIP_REPRODUCIBLE,
    ...COMMON_TAIL,
    options.output,
  ];
}

/** `out_time_us=` / `out_time_ms=` lines of `-progress pipe:1`, in milliseconds. */
export function parseFfmpegProgress(line: string): number | null {
  const match = /^out_time_(?:us|ms)=(\d+)$/.exec(line.trim());
  return match ? Math.round(Number(match[1]) / 1000) : null;
}
