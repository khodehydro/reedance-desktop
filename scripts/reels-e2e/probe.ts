/**
 * Reels export probe (1.0.45) — runs inside a real Electron renderer on CI
 * (windows-latest) under the production CSP. Renders reels with the shipped
 * compositor + exporter, decodes the MP4s again and reports what came out.
 * Frames of the result are saved as PNG so the look can be checked by eye.
 */
import {
  ALL_FORMATS,
  AudioBufferSource,
  BufferSource as MbBufferSource,
  BufferTarget,
  CanvasSink,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import { defaultReelSpec, outputSize, scheduleCards, templateById, type ReelLine, type ReelSpec, type ReelWord } from "../../src/shared/reels";
import type { ReelScene, Sized } from "../../src/renderer/reels/compositor";
import { exportReel, pickAudioCodec, pickVideoCodec, renderReelPng, videoFrameAt } from "../../src/renderer/reels/exportReel";

declare global {
  interface Window {
    probe?: { save(name: string, bytes: ArrayBuffer): Promise<void> };
  }
}

interface Step {
  name: string;
  ok: boolean;
  ms: number;
  detail?: unknown;
  error?: string;
}

const report: { ok: boolean; userAgent: string; steps: Step[] } = { ok: false, userAgent: navigator.userAgent, steps: [] };

async function step<T>(name: string, run: () => Promise<T>): Promise<T | null> {
  const started = performance.now();
  try {
    const detail = await run();
    report.steps.push({ name, ok: true, ms: Math.round(performance.now() - started), detail });
    return detail;
  } catch (error) {
    report.steps.push({
      name,
      ok: false,
      ms: Math.round(performance.now() - started),
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    return null;
  }
}

const LINES: ReelLine[] = [
  {
    id: "l1",
    text: "I keep the light on for you",
    translationFa: "چراغ را برایت روشن نگه می‌دارم",
    translationEn: "I keep the light on for you",
    tokens: [
      { surface: "I" },
      { surface: "keep", lexemeId: "keep" },
      { surface: "the" },
      { surface: "light", lexemeId: "light" },
      { surface: "on" },
      { surface: "for" },
      { surface: "you" },
    ],
    startMs: 0,
    endMs: 1600,
  },
  {
    id: "l2",
    text: "Shine, shine, shine tonight",
    translationFa: "امشب بدرخش، بدرخش",
    translationEn: "Shine tonight",
    tokens: [
      { surface: "Shine", lexemeId: "shine" },
      { surface: "shine", lexemeId: "shine" },
      { surface: "shine", lexemeId: "shine" },
      { surface: "tonight", lexemeId: "tonight" },
    ],
    startMs: 1600,
    endMs: 3200,
  },
  {
    id: "l3",
    text: "Together we are home",
    translationFa: "با هم در خانه‌ایم",
    translationEn: "Together we are home",
    tokens: [{ surface: "Together", lexemeId: "together" }, { surface: "we" }, { surface: "are" }, { surface: "home", lexemeId: "home" }],
    startMs: 3200,
    endMs: 5600,
  },
];

const WORDS = new Map<string, ReelWord>([
  ["keep", { lexemeId: "keep", lemma: "keep", translationFa: "نگه داشتن", translationEn: "to keep", ipa: "kiːp", partFa: "فعل" }],
  ["light", { lexemeId: "light", lemma: "light", translationFa: "نور، چراغ", translationEn: "light", ipa: "laɪt" }],
  ["shine", { lexemeId: "shine", lemma: "shine", translationFa: "درخشیدن", translationEn: "to shine", ipa: "ʃaɪn" }],
  ["together", { lexemeId: "together", lemma: "together", translationFa: "با هم", translationEn: "together", ipa: "təˈɡeðər" }],
]);

function sineSong(seconds: number): AudioBuffer {
  const rate = 44_100;
  const buffer = new AudioBuffer({ length: rate * seconds, numberOfChannels: 2, sampleRate: rate });
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < data.length; index += 1) data[index] = 0.3 * Math.sin((2 * Math.PI * (440 + channel * 110) * index) / rate);
  }
  return buffer;
}

async function solidImage(width: number, height: number, hue: number): Promise<Sized> {
  const canvas = new OffscreenCanvas(width, height);
  const g = canvas.getContext("2d")!;
  g.fillStyle = `hsl(${hue} 55% 35%)`;
  g.fillRect(0, 0, width, height);
  g.fillStyle = `hsl(${(hue + 60) % 360} 70% 60%)`;
  for (let index = 0; index < 6; index += 1) {
    g.beginPath();
    g.arc((index * 197) % width, (index * 331) % height, 120, 0, Math.PI * 2);
    g.fill();
  }
  const bitmap = await createImageBitmap(canvas);
  return { source: bitmap, width, height };
}

function sceneOf(spec: ReelSpec, media: ReelScene["media"]): ReelScene {
  const size = outputSize(spec.formatId, spec.output.resolution);
  const cards = scheduleCards(spec, LINES, ["keep", "shine"], WORDS);
  return {
    spec,
    width: size.width,
    height: size.height,
    lines: LINES,
    cards,
    highlight: new Set(cards.map((card) => card.word.lexemeId)),
    song: { title: "Light On", artist: "Probe" },
    media,
  };
}

/** A small JPEG of a frame (reviewable from CI annotations, where artifacts are out of reach). */
async function saveThumb(name: string, canvas: HTMLCanvasElement | OffscreenCanvas): Promise<void> {
  const scale = 400 / Math.max(canvas.width, canvas.height);
  const thumb = new OffscreenCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  const g = thumb.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  const blob = await thumb.convertToBlob({ type: "image/jpeg", quality: 0.72 });
  await window.probe?.save(`thumb-${name}.jpg`, await blob.arrayBuffer());
}

async function inspect(bytes: ArrayBuffer, prefix: string, stills: number[]): Promise<Record<string, unknown>> {
  const input = new Input({ source: new MbBufferSource(bytes), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  if (!video) throw new Error("no video track");
  const stats = await video.computePacketStats();
  const result: Record<string, unknown> = {
    bytes: bytes.byteLength,
    duration: await input.computeDuration(),
    videoCodec: await video.getCodec(),
    width: video.displayWidth,
    height: video.displayHeight,
    packets: stats.packetCount,
    fps: stats.averagePacketRate,
    audioCodec: audio ? await audio.getCodec() : null,
    audioChannels: audio?.numberOfChannels ?? 0,
    audioRate: audio?.sampleRate ?? 0,
  };
  const sink = new CanvasSink(video);
  const brightness: number[] = [];
  for (const at of stills) {
    const wrapped = await sink.getCanvas(at);
    if (!wrapped) throw new Error(`no frame at ${at}s`);
    const canvas = wrapped.canvas as HTMLCanvasElement | OffscreenCanvas;
    const g = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 4 * 97) sum += (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
    brightness.push(Math.round(sum / (pixels.length / (4 * 97))));
    const blob =
      canvas instanceof OffscreenCanvas
        ? await canvas.convertToBlob({ type: "image/png" })
        : await new Promise<Blob>((resolve) => (canvas as HTMLCanvasElement).toBlob((b) => resolve(b!), "image/png"));
    await window.probe?.save(`${prefix}-${at.toFixed(1)}s.png`, await blob.arrayBuffer());
    await saveThumb(`${prefix}-${at.toFixed(1)}s`, canvas);
  }
  result.brightness = brightness;
  input.dispose();
  return result;
}

async function main(): Promise<void> {
  await step("codecs", async () => ({
    pickedVideo: await pickVideoCodec(1080, 1920, defaultReelSpec({ title: "", artist: "", durationMs: 6000, lines: [] })),
    pickedAudio: await pickAudioCodec(),
    avc1080: await canEncodeVideo("avc", { width: 1080, height: 1920 }),
    hevc: await canEncodeVideo("hevc", { width: 1080, height: 1920 }),
    vp9: await canEncodeVideo("vp9", { width: 1080, height: 1920 }),
    aacNative: await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48_000 }),
    opus: await canEncodeAudio("opus", { numberOfChannels: 2, sampleRate: 48_000 }),
  }));

  const song = sineSong(8);
  const images = [await solidImage(1200, 1800, 210), await solidImage(1600, 1000, 20)];

  // A: 9:16 full HD, image slideshow, hook, cards, end card ("promo hook" template).
  let base = defaultReelSpec({ title: "Light On", artist: "Probe", durationMs: 8000, lines: LINES }, { id: "reel-probe-a" });
  base = templateById("hook").apply(base);
  const specA: ReelSpec = {
    ...base,
    clip: { startMs: 0, endMs: 6000, fadeInMs: 300, fadeOutMs: 800, songVolume: 1 },
    background: {
      ...base.background,
      mode: "images",
      images: [
        { assetId: "a".repeat(24) + ".png", name: "a" },
        { assetId: "b".repeat(24) + ".png", name: "b" },
      ],
      slideMs: 2500,
    },
    brand: { ...base.brand, hook: "با این آهنگ ۵ واژه یاد بگیر", hookMs: 1500, ctaMs: 1500, watermark: "Reedance" },
    output: { fps: 30, quality: "high", resolution: "full" },
  };
  const sceneA = sceneOf(specA, { cover: null, images, logo: null });
  const exportA = await step("export A (9:16 1080p, images, cards, CTA)", async () => {
    const started = performance.now();
    const result = await exportReel({ scene: sceneA, song, video: null });
    await window.probe?.save("reel-a.mp4", result.bytes);
    return {
      ...result,
      bytes: result.bytes.byteLength,
      renderFps: Math.round((result.frames / ((performance.now() - started) / 1000)) * 10) / 10,
      raw: result.bytes,
    };
  });
  const rawA = exportA ? (exportA as unknown as { raw: ArrayBuffer }).raw : null;
  if (exportA) delete (exportA as unknown as { raw?: ArrayBuffer }).raw;
  if (rawA) await step("decode A", () => inspect(rawA, "frame-a", [0.8, 2.2, 3.4, 5.6]));

  // B: 16:9 720p over A as a background video with its sound mixed in ("karaoke" template).
  if (rawA) {
    let karaoke = templateById("karaoke").apply(
      defaultReelSpec({ title: "Light On", artist: "Probe", durationMs: 8000, lines: LINES }, { id: "reel-probe-b" }),
    );
    karaoke = {
      ...karaoke,
      formatId: "16x9",
      clip: { startMs: 1000, endMs: 5000, fadeInMs: 200, fadeOutMs: 500, songVolume: 0.8 },
      background: {
        ...karaoke.background,
        mode: "video",
        video: { assetId: "c".repeat(24) + ".mp4", name: "a.mp4" },
        videoOffsetMs: 1000,
        videoVolume: 0.5,
        dim: 0.3,
      },
      text: { ...karaoke.text, font: "montserrat" },
      brand: { ...karaoke.brand, ctaEnabled: false, hook: "" },
      output: { fps: 30, quality: "medium", resolution: "720" },
    };
    const sceneB = sceneOf(karaoke, { cover: null, images: [], logo: null });
    const videoBlob = new Blob([rawA], { type: "video/mp4" });
    const exportB = await step("export B (16:9 720p, background video + its sound)", async () => {
      const result = await exportReel({ scene: sceneB, song, video: videoBlob });
      await window.probe?.save("reel-b.mp4", result.bytes);
      return { ...result, raw: result.bytes, bytes: result.bytes.byteLength };
    });
    const rawB = exportB ? (exportB as unknown as { raw: ArrayBuffer }).raw : null;
    if (exportB) delete (exportB as unknown as { raw?: ArrayBuffer }).raw;
    if (rawB) await step("decode B", () => inspect(rawB, "frame-b", [0.5, 2.5]));
    await step("PNG still over the video", async () => {
      const frame = await videoFrameAt(videoBlob, karaoke, 1200, sceneB.width, sceneB.height);
      if (!frame) throw new Error("no background frame");
      const png = await renderReelPng(sceneB, 1200, frame);
      const head = new Uint8Array(png.slice(0, 4));
      if (head[0] !== 0x89 || head[1] !== 0x50) throw new Error("not a PNG");
      await window.probe?.save("still-b.png", png);
      const bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }));
      const still = new OffscreenCanvas(bitmap.width, bitmap.height);
      still.getContext("2d")!.drawImage(bitmap, 0, 0);
      await saveThumb("still-b", still);
      return { bytes: png.byteLength };
    });
  }

  // The bundled WASM AAC encoder (used when Windows has no AAC encoder) under the production CSP.
  await step("AAC wasm fallback (worker + wasm under CSP)", async () => {
    const module = await import("@mediabunny/aac-encoder");
    module.registerAacEncoder();
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    const source = new AudioBufferSource({ codec: "aac", quality: new Quality("high") });
    output.addAudioTrack(source);
    await output.start();
    await source.add(sineSong(1));
    source.close();
    await output.finalize();
    return { bytes: target.buffer?.byteLength ?? 0 };
  });

  report.ok = report.steps.every((entry) => entry.ok);
}

main()
  .catch((error: unknown) => report.steps.push({ name: "probe", ok: false, ms: 0, error: String(error) }))
  .finally(() => {
    console.log(`REELS_REPORT ${JSON.stringify(report)}`);
  });
