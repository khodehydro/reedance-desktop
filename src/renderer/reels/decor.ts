import { clipDuration, fontById, levelAt, type ReelLevels, type ReelSpec } from "@shared/reels";
import {
  clamp,
  clock,
  cssFont,
  drawCover,
  ellipsize,
  fillRound,
  hash01,
  inkOn,
  isRtl,
  mix,
  noShadow,
  rgba,
  roundRect,
  type Ctx,
  type Rect,
  type Sized,
} from "./canvasKit";

/**
 * Reel decor (1.0.68): film texture (grain, vignette, scan lines, bars,
 * border), floating particles, the audio visualiser and the designed scenes
 * around the text (music player, vinyl, cassette, polaroid, notes, window,
 * paper, film strip, CRT TV, magazine cover).
 */

export interface Geo {
  W: number;
  H: number;
  /** 1% of the short side. */
  u: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface DecorScene {
  spec: ReelSpec;
  width: number;
  height: number;
  song: { title: string; artist: string };
  media: { cover: Sized | null; images: (Sized | null)[]; logo: Sized | null };
  levels?: ReelLevels | null;
}

/** The picture a frame shows in its art slot (cover, else the first image). */
export function artOf(scene: DecorScene): Sized | null {
  return scene.media.cover ?? scene.media.images.find((image): image is Sized => !!image) ?? null;
}

/** Song loudness at reel time (a gentle stand-in until the song is decoded). */
export function loudness(scene: DecorScene, tMs: number, lagMs = 0): number {
  const songMs = scene.spec.clip.startMs + tMs - lagMs;
  if (scene.levels) return levelAt(scene.levels, songMs);
  return 0.35 + 0.3 * Math.abs(Math.sin(songMs / 210)) * (0.6 + 0.4 * Math.sin(songMs / 1300));
}

/* ------------------------------------------------------------------ */
/* Texture                                                             */
/* ------------------------------------------------------------------ */

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(width: number, height: number): AnyCanvas | null {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  return null;
}

let noiseTiles: AnyCanvas[] | null = null;

function noise(): AnyCanvas[] {
  if (noiseTiles) return noiseTiles;
  const tiles: AnyCanvas[] = [];
  for (let variant = 0; variant < 4; variant += 1) {
    const canvas = makeCanvas(192, 192);
    const context = canvas?.getContext("2d") as OffscreenCanvasRenderingContext2D | null | undefined;
    if (!canvas || !context || typeof context.createImageData !== "function") break;
    const image = context.createImageData(192, 192);
    if (!image) break;
    for (let index = 0; index < image.data.length; index += 4) {
      const n = hash01(index * 7 + variant * 1_000_003);
      const v = n > 0.5 ? 255 : 0;
      image.data[index] = v;
      image.data[index + 1] = v;
      image.data[index + 2] = v;
      image.data[index + 3] = Math.round(Math.abs(n - 0.5) * 2 * 255);
    }
    context.putImageData(image, 0, 0);
    tiles.push(canvas);
  }
  noiseTiles = tiles;
  return tiles;
}

export function drawGrain(ctx: Ctx, g: Geo, amount: number, tMs: number): void {
  if (amount <= 0) return;
  const tiles = noise();
  if (tiles.length === 0) return;
  const frame = Math.floor(tMs / 42);
  const tile = tiles[frame % tiles.length];
  const pattern = ctx.createPattern(tile as CanvasImageSource, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = clamp(amount, 0, 1) * 0.16;
  const scale = Math.max(1, g.u / 6);
  ctx.translate(-hash01(frame) * 192 * scale, -hash01(frame + 99) * 192 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, (g.W + 400 * scale) / scale, (g.H + 400 * scale) / scale);
  ctx.restore();
}

const vignetteCache = new Map<string, AnyCanvas>();

/** Dark soft edges: a thick black border blurred inwards (cached per size). */
export function drawVignette(ctx: Ctx, g: Geo, amount: number): void {
  if (amount <= 0) return;
  const key = `${g.W}x${g.H}`;
  let layer = vignetteCache.get(key);
  if (!layer) {
    const canvas = makeCanvas(Math.max(1, Math.round(g.W / 4)), Math.max(1, Math.round(g.H / 4)));
    const context = canvas?.getContext("2d") as OffscreenCanvasRenderingContext2D | null | undefined;
    if (canvas && context) {
      const w = canvas.width;
      const h = canvas.height;
      const m = Math.min(w, h);
      context.filter = `blur(${(m * 0.12).toFixed(1)}px)`;
      context.strokeStyle = "#000000";
      context.lineWidth = m * 0.42;
      context.strokeRect(0, 0, w, h);
      layer = canvas;
      if (vignetteCache.size > 8) vignetteCache.clear();
      vignetteCache.set(key, canvas);
    }
  }
  if (!layer) return;
  ctx.save();
  ctx.globalAlpha = clamp(amount, 0, 1) * 0.9;
  ctx.drawImage(layer as CanvasImageSource, 0, 0, g.W, g.H);
  ctx.restore();
}

export function drawScanlines(ctx: Ctx, g: Geo, tMs: number): void {
  const step = Math.max(3, Math.round(g.H / 480));
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
  for (let y = 0; y < g.H; y += step * 2) ctx.fillRect(0, y, g.W, step);
  // A slow brighter band rolling down, like an old tube.
  const band = ((tMs / 6000) % 1) * (g.H + g.u * 30) - g.u * 15;
  ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
  ctx.fillRect(0, band, g.W, g.u * 12);
  ctx.restore();
}

export function drawLetterbox(ctx: Ctx, g: Geo, amount: number): void {
  if (amount <= 0) return;
  const h = g.H * clamp(amount, 0, 0.25);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, g.W, h);
  ctx.fillRect(0, g.H - h, g.W, h);
}

export function drawBorder(ctx: Ctx, g: Geo, width: number, color: string): void {
  if (width <= 0) return;
  const line = Math.max(1, Math.min(g.W, g.H) * width);
  const inset = g.u * 3 + line / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = line;
  ctx.strokeRect(inset, inset, g.W - inset * 2, g.H - inset * 2);
  ctx.lineWidth = Math.max(1, line / 3);
  const inner = inset + line * 2;
  ctx.strokeRect(inner, inner, g.W - inner * 2, g.H - inner * 2);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Particles                                                           */
/* ------------------------------------------------------------------ */

function star(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let index = 0; index < 8; index += 1) {
    const radius = index % 2 === 0 ? r : r * 0.32;
    const angle = (index * Math.PI) / 4 - Math.PI / 2;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function heart(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.3, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.6, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  ctx.closePath();
  ctx.fill();
}

export function drawParticles(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number): void {
  const { decor } = scene.spec;
  if (decor.particles === "none" || decor.particleAmount <= 0) return;
  const count = Math.round(6 + decor.particleAmount * 54);
  const t = tMs / 1000;
  ctx.save();
  ctx.fillStyle = decor.particleColor;
  ctx.strokeStyle = decor.particleColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let index = 0; index < count; index += 1) {
    const a = hash01(index * 3 + 1);
    const b = hash01(index * 3 + 2);
    const c = hash01(index * 3 + 3);
    const margin = g.u * 8;
    const span = g.H + margin * 2;
    let speed: number;
    let size: number;
    switch (decor.particles) {
      case "dust":
        speed = g.u * (0.6 + b * 1.6);
        size = g.u * (0.15 + c * 0.45);
        break;
      case "bubbles":
        speed = g.u * (3 + b * 5);
        size = g.u * (0.8 + c * 2.4);
        break;
      default:
        speed = g.u * (2 + b * 4);
        size = g.u * (1.4 + c * 2.6);
    }
    const y = g.H + margin - ((a * span + t * speed) % span);
    const sway = Math.sin(t * (0.5 + c) + index) * g.u * (decor.particles === "dust" ? 1.5 : 3);
    const x = ((a * 7.3 + b * 3.1) % 1) * g.W + sway;
    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(t * (1 + b * 2) + index * 1.7));
    ctx.globalAlpha = (decor.particles === "dust" ? 0.55 : 0.75) * twinkle;
    switch (decor.particles) {
      case "dust":
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "notes":
        ctx.font = `${Math.round(size * 2.2)}px "Segoe UI Symbol", "Noto Sans Symbols", sans-serif`;
        ctx.fillText(index % 2 === 0 ? "♪" : "♫", x, y);
        break;
      case "stars":
        star(ctx, x, y, size * (0.6 + 0.4 * twinkle));
        break;
      case "hearts":
        heart(ctx, x, y, size * 0.7);
        break;
      case "bubbles":
        ctx.lineWidth = Math.max(1, size * 0.12);
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - size * 0.35, y - size * 0.35, size * 0.18, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Visualiser                                                          */
/* ------------------------------------------------------------------ */

/** Height the bottom visualisers take (the caption keeps clear of it). */
export function visualizerReserve(scene: DecorScene, g: Geo): number {
  const kind = scene.spec.decor.visualizer;
  if (kind === "bars" || kind === "wave") return g.u * 12;
  if (kind === "dots") return g.u * 7;
  return 0;
}

/** Band-like energies from the loudness history (no spectrum is stored). */
function bands(scene: DecorScene, tMs: number, count: number): number[] {
  const out: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const lag = (index % 9) * 28 + Math.floor(index / 9) * 11;
    const base = loudness(scene, tMs, lag);
    const shape = 0.55 + 0.45 * Math.abs(Math.sin(index * 1.93 + tMs / 260 + Math.sin(index)));
    const tilt = 1 - Math.abs(index / Math.max(1, count - 1) - 0.35) * 0.55;
    out.push(clamp(base * shape * tilt * 1.25, 0.03, 1));
  }
  return out;
}

/** Centre and radius of the ring visualiser (around the vinyl / the cover). */
export function ringGeometry(scene: DecorScene, g: Geo, contentTop: number): { cx: number; cy: number; r: number } {
  const r = Math.min((g.right - g.left) * 0.3, (g.bottom - contentTop) * 0.22);
  return { cx: g.W / 2, cy: contentTop + r * 1.35, r };
}

export function drawVisualizer(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, contentTop: number): number {
  const { decor } = scene.spec;
  if (decor.visualizer === "none") return 0;
  ctx.save();
  ctx.fillStyle = decor.visualizerColor;
  ctx.strokeStyle = decor.visualizerColor;
  const width = g.right - g.left;
  const base = g.bottom;
  if (decor.visualizer === "bars") {
    const count = 28;
    const values = bands(scene, tMs, count);
    const gap = width / count;
    const barW = gap * 0.62;
    const maxH = g.u * 10;
    values.forEach((value, index) => {
      const h = Math.max(barW * 0.5, value * maxH);
      fillRound(ctx, g.left + index * gap + (gap - barW) / 2, base - h, barW, h, barW * 0.3, decor.visualizerColor);
    });
  } else if (decor.visualizer === "wave") {
    const points = 64;
    const maxH = g.u * 5;
    const mid = base - g.u * 6;
    ctx.lineWidth = Math.max(2, g.u * 0.5);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const direction of [1, -1]) {
      ctx.globalAlpha = direction === 1 ? 1 : 0.45;
      ctx.beginPath();
      for (let index = 0; index <= points; index += 1) {
        const value = loudness(scene, tMs, (points - index) * 24);
        const x = g.left + (index / points) * width;
        const y = mid - direction * value * maxH * Math.sin((index / points) * Math.PI) * (0.6 + 0.4 * Math.sin(index * 0.9 + tMs / 140));
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else if (decor.visualizer === "dots") {
    const count = 11;
    const values = bands(scene, tMs, count);
    const gap = width / count;
    values.forEach((value, index) => {
      ctx.globalAlpha = 0.5 + value * 0.5;
      ctx.beginPath();
      ctx.arc(g.left + gap * (index + 0.5), base - g.u * 3.5, g.u * (0.8 + value * 2.2), 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (decor.visualizer === "ring") {
    const { cx, cy, r } = ringGeometry(scene, g, contentTop);
    const count = 72;
    const values = bands(scene, tMs, count);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, ((Math.PI * 2 * r) / count) * 0.5);
    values.forEach((value, index) => {
      const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
      const inner = r * 1.06;
      const outer = inner + g.u * 1 + value * r * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    });
    // The cover in the middle when no scene frame holds it.
    if (scene.spec.decor.frame === "none") {
      const art = artOf(scene);
      const pulse = 1 + loudness(scene, tMs) * 0.04 * scene.spec.decor.beatPulse;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * pulse, 0, Math.PI * 2);
      ctx.clip();
      if (art) drawCover(ctx, art, { x: cx - r * pulse, y: cy - r * pulse, w: r * 2 * pulse, h: r * 2 * pulse });
      else {
        ctx.fillStyle = scene.spec.text.accent;
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
    return 0;
  }
  ctx.restore();
  return visualizerReserve(scene, g);
}

/* ------------------------------------------------------------------ */
/* Scene frames                                                        */
/* ------------------------------------------------------------------ */

export interface FrameSlot {
  /** Area the caption block is laid out in. */
  box: Rect;
  /** The text sits on the frame's own panel (it takes the frame ink). */
  panel: boolean;
  /** Overrides the text position inside the box. */
  anchor?: "top" | "center" | "bottom";
}

/** Space a frame takes at the top before the text area starts (magazine masthead). */
export function frameReserveTop(scene: DecorScene, g: Geo): number {
  if (scene.spec.decor.frame === "magazine") return g.u * 26;
  return 0;
}

interface PlayerGeom {
  card: Rect;
  art: Rect;
  titleY: number;
  barY: number;
  controlsY: number;
  lyrics: Rect;
  pad: number;
}

function playerGeom(g: Geo, top: number): PlayerGeom {
  const pad = g.u * 4;
  const landscape = g.W > g.H * 1.05;
  const availH = g.bottom - top;
  if (landscape) {
    const cardH = Math.min(availH, g.u * 92);
    const card = { x: g.left, y: top + (availH - cardH) / 2, w: g.right - g.left, h: cardH };
    const artSize = cardH - pad * 2;
    const art = { x: card.x + pad, y: card.y + pad, w: artSize, h: artSize };
    const colX = art.x + artSize + pad;
    const colW = card.x + card.w - pad - colX;
    const titleY = card.y + pad;
    const controlsY = card.y + card.h - pad - g.u * 4;
    const barY = controlsY - g.u * 8;
    const lyricsTop = titleY + g.u * 11;
    return { card, art, titleY, barY, controlsY, lyrics: { x: colX, y: lyricsTop, w: colW, h: barY - g.u * 3 - lyricsTop }, pad };
  }
  const w = g.right - g.left;
  const lyricsH = clamp(availH * 0.3, g.u * 22, g.u * 60);
  const fixedH = pad * 2 + g.u * 3 + g.u * 10 + g.u * 7 + g.u * 11;
  const artSize = Math.max(g.u * 20, Math.min(w - pad * 2, availH - fixedH - lyricsH));
  const cardH = fixedH + artSize + lyricsH;
  const card = { x: g.left, y: top + Math.max(0, (availH - cardH) / 2), w, h: cardH };
  const art = { x: card.x + (w - artSize) / 2, y: card.y + pad, w: artSize, h: artSize };
  const titleY = art.y + artSize + g.u * 3;
  const barY = titleY + g.u * 10.5;
  const controlsY = barY + g.u * 9.5;
  const lyricsTop = controlsY + g.u * 6.5;
  return { card, art, titleY, barY, controlsY, lyrics: { x: card.x + pad, y: lyricsTop, w: w - pad * 2, h: card.y + card.h - pad - lyricsTop }, pad };
}

interface ObjectGeom {
  /** The object (record, cassette, polaroid) box. */
  box: Rect;
  /** Text area below it. */
  below: Rect;
}

function objectGeom(scene: DecorScene, g: Geo, top: number): ObjectGeom {
  const frame = scene.spec.decor.frame;
  const w = g.right - g.left;
  const availH = g.bottom - top;
  let bw: number;
  let bh: number;
  if (frame === "cassette") {
    bw = Math.min(w * 0.94, (availH * 0.46) / 0.64);
    bh = bw * 0.64;
  } else if (frame === "polaroid") {
    bh = Math.min(availH * 0.56, (w * 0.8) / 0.84);
    bw = bh * 0.84;
  } else {
    bw = Math.min(w * 0.86, availH * 0.48);
    bh = bw;
  }
  const box = { x: (g.W - bw) / 2, y: top + g.u * 2, w: bw, h: bh };
  const belowTop = box.y + bh + g.u * 4;
  return { box, below: { x: g.left, y: belowTop, w, h: Math.max(g.u * 10, g.bottom - belowTop) } };
}

/** Where a frame puts the text; null = the plain layout. */
export function frameSlot(scene: DecorScene, g: Geo, top: number): FrameSlot | null {
  const frame = scene.spec.decor.frame;
  switch (frame) {
    case "player":
      return { box: playerGeom(g, top).lyrics, panel: true, anchor: "center" };
    case "vinyl":
    case "cassette":
    case "polaroid":
      return { box: objectGeom(scene, g, top).below, panel: false };
    case "notes": {
      const pad = g.u * 5;
      const headerH = g.u * 24;
      return { box: { x: g.left + pad, y: top + headerH, w: g.right - g.left - pad * 2, h: g.bottom - top - headerH - pad }, panel: true, anchor: "top" };
    }
    case "chat": {
      const headerH = g.u * 14;
      return { box: { x: g.left, y: top + headerH + g.u * 3, w: g.right - g.left, h: g.bottom - top - headerH - g.u * 3 }, panel: false, anchor: "bottom" };
    }
    case "notify": {
      const clockH = g.u * 34;
      return { box: { x: g.left + g.u * 4, y: top + clockH, w: g.right - g.left - g.u * 8, h: g.bottom - top - clockH }, panel: true, anchor: "top" };
    }
    case "window": {
      const win = windowRect(g, top);
      return { box: { x: win.x + g.u * 5, y: win.y + g.u * 11, w: win.w - g.u * 10, h: win.h - g.u * 15 }, panel: true, anchor: "center" };
    }
    case "paper": {
      const sheet = paperRect(g, top);
      return { box: { x: sheet.x + g.u * 11, y: sheet.y + g.u * 7, w: sheet.w - g.u * 15, h: sheet.h - g.u * 12 }, panel: true, anchor: "center" };
    }
    case "tv": {
      const screen = tvScreen(g);
      return { box: { x: screen.x + g.u * 4, y: screen.y + g.u * 9, w: screen.w - g.u * 8, h: screen.h - g.u * 13 }, panel: false };
    }
    default:
      return null;
  }
}

function windowRect(g: Geo, top: number): Rect {
  const w = g.right - g.left;
  const h = Math.min(g.bottom - top, Math.max(g.u * 70, (g.bottom - top) * 0.5));
  return { x: g.left, y: top + (g.bottom - top - h) / 2, w, h };
}

function paperRect(g: Geo, top: number): Rect {
  const w = g.right - g.left;
  const h = Math.min(g.bottom - top - g.u * 4, Math.max(g.u * 80, (g.bottom - top) * 0.62));
  return { x: g.left, y: top + (g.bottom - top - h) / 2, w, h };
}

function tvScreen(g: Geo): Rect {
  const landscape = g.W > g.H * 1.05;
  const side = g.W * (landscape ? 0.1 : 0.06);
  const topM = g.H * (landscape ? 0.08 : 0.12);
  const bottomM = g.H * (landscape ? 0.16 : 0.22);
  return { x: side, y: topM, w: g.W - side * 2, h: g.H - topM - bottomM };
}

function text(ctx: Ctx, value: string, x: number, y: number, css: string, color: string, align: CanvasTextAlign = "left"): void {
  ctx.font = css;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(value) ? "rtl" : "ltr";
  if (ctx.direction === "rtl" && align === "left") ctx.textAlign = "right";
  ctx.fillText(value, ctx.direction === "rtl" && align === "left" ? x + ctx.measureText(value).width : x, y);
}

function songLabel(scene: DecorScene): string {
  return scene.song.title.trim() || "Reedance";
}

function drawArt(ctx: Ctx, scene: DecorScene, box: Rect, radius: number): void {
  const art = artOf(scene);
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, radius);
  ctx.clip();
  if (art) drawCover(ctx, art, box);
  else {
    ctx.fillStyle = scene.spec.text.accent;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = inkOn(scene.spec.text.accent);
    ctx.font = cssFont(fontById("montserrat"), 800, box.h * 0.4);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText("♪", box.x + box.w / 2, box.y + box.h / 2);
  }
  ctx.restore();
}

function playIcon(ctx: Ctx, cx: number, cy: number, r: number, playing: boolean, color: string): void {
  ctx.fillStyle = color;
  if (playing) {
    ctx.fillRect(cx - r * 0.5, cy - r * 0.6, r * 0.34, r * 1.2);
    ctx.fillRect(cx + r * 0.16, cy - r * 0.6, r * 0.34, r * 1.2);
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.6);
    ctx.lineTo(cx + r * 0.6, cy);
    ctx.lineTo(cx - r * 0.4, cy + r * 0.6);
    ctx.closePath();
    ctx.fill();
  }
}

function skipIcon(ctx: Ctx, cx: number, cy: number, r: number, forward: boolean, color: string): void {
  const d = forward ? 1 : -1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - d * r * 0.5, cy - r * 0.5);
  ctx.lineTo(cx + d * r * 0.3, cy);
  ctx.lineTo(cx - d * r * 0.5, cy + r * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(forward ? cx + r * 0.3 : cx - r * 0.45, cy - r * 0.5, r * 0.15, r);
}

function reelSongTime(scene: DecorScene, tMs: number): number {
  return scene.spec.clip.startMs + tMs;
}

/** Draw the frame behind the text. */
export function drawFrame(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, top: number, songDurationMs: number): void {
  const { decor, text: look } = scene.spec;
  const panel = decor.frameColor;
  const ink = decor.frameInk;
  const sans = fontById("poppins");
  const ui = fontById("system");
  ctx.save();
  noShadow(ctx);
  switch (decor.frame) {
    case "player": {
      const p = playerGeom(g, top);
      ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
      ctx.shadowBlur = g.u * 4;
      ctx.shadowOffsetY = g.u;
      fillRound(ctx, p.card.x, p.card.y, p.card.w, p.card.h, g.u * 4, panel);
      noShadow(ctx);
      drawArt(ctx, scene, p.art, g.u * 2.4);
      const colX = g.W > g.H * 1.05 ? p.art.x + p.art.w + p.pad : p.card.x + p.pad;
      const colW = p.card.x + p.card.w - p.pad - colX;
      ctx.font = cssFont(sans, 800, g.u * 4.4);
      text(ctx, ellipsize(ctx, songLabel(scene), colW - g.u * 8), colX, p.titleY + g.u * 2.4, cssFont(sans, 800, g.u * 4.4), ink);
      if (scene.song.artist.trim()) text(ctx, scene.song.artist, colX, p.titleY + g.u * 7, cssFont(sans, 500, g.u * 3.2), rgba(ink, 0.65));
      // Heart on the right of the title.
      ctx.fillStyle = look.accent;
      ctx.beginPath();
      const hx = colX + colW - g.u * 2.6;
      const hy = p.titleY + g.u * 3.6;
      const hr = g.u * 1.5;
      ctx.moveTo(hx, hy + hr * 0.9);
      ctx.bezierCurveTo(hx - hr * 1.6, hy - hr * 0.2, hx - hr * 0.6, hy - hr * 1.3, hx, hy - hr * 0.45);
      ctx.bezierCurveTo(hx + hr * 0.6, hy - hr * 1.3, hx + hr * 1.6, hy - hr * 0.2, hx, hy + hr * 0.9);
      ctx.fill();
      // Progress in song time.
      const songMs = reelSongTime(scene, tMs);
      const total = Math.max(songDurationMs, scene.spec.clip.endMs, 1);
      const barH = Math.max(3, g.u * 0.8);
      fillRound(ctx, colX, p.barY, colW, barH, barH / 2, rgba(ink, 0.22));
      fillRound(ctx, colX, p.barY, Math.max(barH, colW * clamp(songMs / total, 0, 1)), barH, barH / 2, ink);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(colX + colW * clamp(songMs / total, 0, 1), p.barY + barH / 2, barH * 1.6, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, clock(songMs), colX, p.barY + g.u * 3.6, cssFont(ui, 500, g.u * 2.6), rgba(ink, 0.6));
      text(ctx, `-${clock(total - songMs)}`, colX + colW, p.barY + g.u * 3.6, cssFont(ui, 500, g.u * 2.6), rgba(ink, 0.6), "right");
      const cx = colX + colW / 2;
      const cy = p.controlsY;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(cx, cy, g.u * 4.2, 0, Math.PI * 2);
      ctx.fill();
      playIcon(ctx, cx + (tMs < clipDuration(scene.spec) ? 0 : g.u * 0.3), cy, g.u * 2.2, true, panel);
      skipIcon(ctx, cx - g.u * 13, cy, g.u * 2.6, false, ink);
      skipIcon(ctx, cx + g.u * 13, cy, g.u * 2.6, true, ink);
      break;
    }
    case "vinyl": {
      const { box } = objectGeom(scene, g, top);
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const r = box.w / 2;
      const angle = (tMs / 1000) * Math.PI * 2 * (33.3 / 60);
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = g.u * 5;
      ctx.fillStyle = panel;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      noShadow(ctx);
      ctx.strokeStyle = rgba(inkOn(panel) === "#ffffff" ? "#ffffff" : "#000000", 0.07);
      ctx.lineWidth = Math.max(1, g.u * 0.25);
      for (let ring = 0.42; ring < 0.98; ring += 0.055) {
        ctx.beginPath();
        ctx.arc(cx, cy, r * ring, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Fixed light reflections (two wedges), like a lamp on the record.
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      for (const start of [-0.9, 2.25]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r * 0.97, start, start + 0.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.clip();
      const art = artOf(scene);
      if (art) drawCover(ctx, art, { x: -r * 0.36, y: -r * 0.36, w: r * 0.72, h: r * 0.72 });
      else {
        ctx.fillStyle = look.accent;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.font = cssFont(fontById("playfair"), 700, r * 0.09);
        ctx.fillStyle = inkOn(look.accent);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(ellipsize(ctx, songLabel(scene), r * 0.6), 0, -r * 0.14);
      }
      ctx.restore();
      ctx.fillStyle = "#0b0b0b";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.035, 0, Math.PI * 2);
      ctx.fill();
      // Tone arm.
      ctx.strokeStyle = ink;
      ctx.lineCap = "round";
      ctx.lineWidth = g.u * 1.1;
      const px = box.x + box.w - g.u * 1;
      const py = box.y + g.u * 3;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - r * 0.12, py + r * 0.85);
      ctx.lineTo(px - r * 0.34, py + r * 1.15);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(px, py, g.u * 2.4, 0, Math.PI * 2);
      ctx.fill();
      fillRound(ctx, px - r * 0.34 - g.u * 2, py + r * 1.15 - g.u * 1.2, g.u * 4, g.u * 2.4, g.u * 0.6, ink);
      break;
    }
    case "cassette": {
      const { box } = objectGeom(scene, g, top);
      const r = box.w * 0.04;
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = g.u * 4;
      ctx.shadowOffsetY = g.u;
      fillRound(ctx, box.x, box.y, box.w, box.h, r, panel);
      noShadow(ctx);
      // Label
      const label = { x: box.x + box.w * 0.07, y: box.y + box.h * 0.08, w: box.w * 0.86, h: box.h * 0.6 };
      fillRound(ctx, label.x, label.y, label.w, label.h, r * 0.6, mix(panel, "#ffffff", 0.55));
      ctx.fillStyle = look.accent;
      ctx.fillRect(label.x, label.y + label.h * 0.22, label.w, label.h * 0.06);
      ctx.strokeStyle = rgba(ink, 0.25);
      ctx.lineWidth = Math.max(1, g.u * 0.2);
      for (const row of [0.14, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(label.x + label.w * 0.1, label.y + label.h * row);
        ctx.lineTo(label.x + label.w * 0.9, label.y + label.h * row);
        ctx.stroke();
      }
      const marker = fontById("marker");
      ctx.font = cssFont(marker, 400, label.h * 0.12);
      text(ctx, ellipsize(ctx, songLabel(scene), label.w * 0.66), label.x + label.w * 0.12, label.y + label.h * 0.09, cssFont(marker, 400, label.h * 0.12), ink);
      text(ctx, "A", label.x + label.w * 0.05, label.y + label.h * 0.09, cssFont(fontById("bebas"), 400, label.h * 0.16), look.accent);
      text(ctx, "NOW PLAYING", label.x + label.w * 0.88, label.y + label.h * 0.09, cssFont(fontById("typewriter"), 700, label.h * 0.07), rgba(ink, 0.7), "right");
      // Window with the two reels.
      const win = { x: label.x + label.w * 0.2, y: label.y + label.h * 0.4, w: label.w * 0.6, h: label.h * 0.42 };
      fillRound(ctx, win.x, win.y, win.w, win.h, win.h * 0.5, "#2a2420");
      const reelR = win.h * 0.36;
      const angle = (tMs / 1000) * Math.PI * 1.4;
      const progress = clamp(tMs / Math.max(1, clipDuration(scene.spec)), 0, 1);
      for (const [index, side] of [0.24, 0.76].entries()) {
        const cx = win.x + win.w * side;
        const cy = win.y + win.h / 2;
        // Tape wound on each reel (left empties, right fills).
        const wound = reelR * (index === 0 ? 1.05 - progress * 0.35 : 0.7 + progress * 0.35);
        ctx.fillStyle = "#4a2e1c";
        ctx.beginPath();
        ctx.arc(cx, cy, wound, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f4efe6";
        ctx.beginPath();
        ctx.arc(cx, cy, reelR * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.fillStyle = "#2a2420";
        for (let tooth = 0; tooth < 6; tooth += 1) {
          ctx.rotate(Math.PI / 3);
          ctx.fillRect(-reelR * 0.06, reelR * 0.18, reelR * 0.12, reelR * 0.22);
        }
        ctx.restore();
      }
      // Bottom trapezoid with screws.
      ctx.fillStyle = mix(panel, "#000000", 0.12);
      ctx.beginPath();
      ctx.moveTo(box.x + box.w * 0.2, box.y + box.h);
      ctx.lineTo(box.x + box.w * 0.26, box.y + box.h * 0.76);
      ctx.lineTo(box.x + box.w * 0.74, box.y + box.h * 0.76);
      ctx.lineTo(box.x + box.w * 0.8, box.y + box.h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgba(ink, 0.45);
      for (const [sx, sy] of [
        [0.035, 0.05],
        [0.965, 0.05],
        [0.035, 0.95],
        [0.965, 0.95],
        [0.5, 0.88],
      ]) {
        ctx.beginPath();
        ctx.arc(box.x + box.w * sx, box.y + box.h * sy, box.w * 0.012, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "polaroid": {
      const { box } = objectGeom(scene, g, top);
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.rotate(-0.045);
      ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
      ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
      ctx.shadowBlur = g.u * 4;
      ctx.shadowOffsetY = g.u * 1.2;
      ctx.fillStyle = panel;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      noShadow(ctx);
      const m = box.w * 0.06;
      const photo = { x: box.x + m, y: box.y + m, w: box.w - m * 2, h: box.w - m * 2 };
      drawArt(ctx, scene, photo, 0);
      const script = fontById("pacifico");
      const size = Math.min(box.h - photo.h - m * 2, box.w * 0.09) * 0.62;
      ctx.font = cssFont(script, 400, size);
      text(ctx, ellipsize(ctx, songLabel(scene), photo.w * 0.92), box.x + box.w / 2, photo.y + photo.h + (box.y + box.h - photo.y - photo.h) / 2, cssFont(script, 400, size), ink, "center");
      // Tape on top.
      ctx.fillStyle = rgba("#f7e9a8", 0.75);
      ctx.translate(box.x + box.w / 2, box.y);
      ctx.rotate(0.06);
      ctx.fillRect(-box.w * 0.14, -g.u * 2, box.w * 0.28, g.u * 4.5);
      break;
    }
    case "notes": {
      const pad = g.u * 5;
      const sheet = { x: g.left, y: top, w: g.right - g.left, h: g.bottom - top };
      ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
      ctx.shadowBlur = g.u * 3;
      fillRound(ctx, sheet.x, sheet.y, sheet.w, sheet.h, g.u * 3.5, panel);
      noShadow(ctx);
      const accent = look.accent;
      text(ctx, "‹ Notes", sheet.x + pad, sheet.y + g.u * 6, cssFont(ui, 500, g.u * 3.8), accent);
      text(ctx, "Done", sheet.x + sheet.w - pad, sheet.y + g.u * 6, cssFont(ui, 700, g.u * 3.8), accent, "right");
      text(ctx, "Today", sheet.x + sheet.w / 2, sheet.y + g.u * 12, cssFont(ui, 500, g.u * 2.6), rgba(ink, 0.45), "center");
      ctx.font = cssFont(ui, 700, g.u * 5.6);
      text(ctx, ellipsize(ctx, songLabel(scene), sheet.w - pad * 2), sheet.x + pad, sheet.y + g.u * 19, cssFont(ui, 700, g.u * 5.6), ink);
      break;
    }
    case "chat": {
      const headerH = g.u * 14;
      const bar = { x: g.left, y: top, w: g.right - g.left, h: headerH };
      ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
      ctx.shadowBlur = g.u * 2;
      fillRound(ctx, bar.x, bar.y, bar.w, bar.h, g.u * 3, panel);
      noShadow(ctx);
      text(ctx, "‹", bar.x + g.u * 3, bar.y + headerH / 2, cssFont(ui, 400, g.u * 7), look.accent);
      const ax = bar.x + g.u * 12;
      const ar = g.u * 4.2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ax, bar.y + headerH / 2, ar, 0, Math.PI * 2);
      ctx.clip();
      drawArt(ctx, scene, { x: ax - ar, y: bar.y + headerH / 2 - ar, w: ar * 2, h: ar * 2 }, 0);
      ctx.restore();
      const name = scene.song.artist.trim() || songLabel(scene);
      ctx.font = cssFont(sans, 700, g.u * 3.6);
      text(ctx, ellipsize(ctx, name, bar.w - g.u * 30), ax + ar + g.u * 2.5, bar.y + headerH * 0.38, cssFont(sans, 700, g.u * 3.6), ink);
      text(ctx, "online", ax + ar + g.u * 2.5, bar.y + headerH * 0.7, cssFont(sans, 500, g.u * 2.6), "#2fbf71");
      break;
    }
    case "notify": {
      // Lock-screen clock and date over the picture.
      const songMs = reelSongTime(scene, tMs);
      const minutes = 41 + Math.floor(songMs / 60000);
      const bebas = fontById("montserrat");
      text(ctx, "Reedance", g.W / 2, top + g.u * 4, cssFont(sans, 600, g.u * 3), "rgba(255, 255, 255, 0.85)", "center");
      ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
      ctx.shadowBlur = g.u * 2;
      text(ctx, `9:${String(minutes % 60).padStart(2, "0")}`, g.W / 2, top + g.u * 16, cssFont(bebas, 800, g.u * 17), "#ffffff", "center");
      noShadow(ctx);
      break;
    }
    case "window": {
      const win = windowRect(g, top);
      const bevel = Math.max(2, g.u * 0.5);
      ctx.fillStyle = "#000000";
      ctx.fillRect(win.x + g.u, win.y + g.u, win.w, win.h);
      ctx.fillStyle = panel;
      ctx.fillRect(win.x, win.y, win.w, win.h);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(win.x, win.y, win.w, bevel);
      ctx.fillRect(win.x, win.y, bevel, win.h);
      ctx.fillStyle = "#404040";
      ctx.fillRect(win.x, win.y + win.h - bevel, win.w, bevel);
      ctx.fillRect(win.x + win.w - bevel, win.y, bevel, win.h);
      const barH = g.u * 7;
      ctx.fillStyle = look.accent;
      ctx.fillRect(win.x + bevel * 2, win.y + bevel * 2, win.w - bevel * 4, barH);
      ctx.font = cssFont(fontById("system"), 700, g.u * 3.2);
      text(ctx, ellipsize(ctx, `lyrics.txt — ${songLabel(scene)}`, win.w - g.u * 30), win.x + g.u * 3, win.y + bevel * 2 + barH / 2, cssFont(fontById("system"), 700, g.u * 3.2), inkOn(look.accent));
      for (const [index, glyph] of ["×", "□", "_"].entries()) {
        const bx = win.x + win.w - bevel * 2 - g.u * 1.2 - (index + 1) * g.u * 6;
        const by = win.y + bevel * 2 + g.u * 1;
        ctx.fillStyle = panel;
        ctx.fillRect(bx, by, g.u * 5, barH - g.u * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx, by, g.u * 5, bevel / 2);
        text(ctx, glyph, bx + g.u * 2.5, by + (barH - g.u * 2) / 2, cssFont(fontById("system"), 700, g.u * 3), "#111111", "center");
      }
      const inner = { x: win.x + g.u * 3, y: win.y + g.u * 10, w: win.w - g.u * 6, h: win.h - g.u * 13 };
      ctx.fillStyle = "#808080";
      ctx.fillRect(inner.x - bevel, inner.y - bevel, inner.w + bevel * 2, inner.h + bevel * 2);
      ctx.fillStyle = mix(panel, "#ffffff", 0.92);
      ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
      break;
    }
    case "paper": {
      const sheet = paperRect(g, top);
      ctx.translate(sheet.x + sheet.w / 2, sheet.y + sheet.h / 2);
      ctx.rotate(-0.018);
      ctx.translate(-(sheet.x + sheet.w / 2), -(sheet.y + sheet.h / 2));
      ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
      ctx.shadowBlur = g.u * 3;
      ctx.shadowOffsetY = g.u;
      ctx.fillStyle = panel;
      ctx.fillRect(sheet.x, sheet.y, sheet.w, sheet.h);
      noShadow(ctx);
      ctx.strokeStyle = "rgba(70, 120, 200, 0.28)";
      ctx.lineWidth = Math.max(1, g.u * 0.2);
      for (let y = sheet.y + g.u * 9; y < sheet.y + sheet.h - g.u * 2; y += g.u * 5.5) {
        ctx.beginPath();
        ctx.moveTo(sheet.x, y);
        ctx.lineTo(sheet.x + sheet.w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(220, 60, 60, 0.55)";
      ctx.beginPath();
      ctx.moveTo(sheet.x + g.u * 8, sheet.y);
      ctx.lineTo(sheet.x + g.u * 8, sheet.y + sheet.h);
      ctx.stroke();
      ctx.fillStyle = rgba("#000000", 0.12);
      for (let y = sheet.y + g.u * 10; y < sheet.y + sheet.h - g.u * 4; y += g.u * 16) {
        ctx.beginPath();
        ctx.arc(sheet.x + g.u * 3.5, y, g.u * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = rgba("#f7e9a8", 0.7);
      ctx.save();
      ctx.translate(sheet.x + sheet.w * 0.5, sheet.y);
      ctx.rotate(-0.05);
      ctx.fillRect(-sheet.w * 0.12, -g.u * 2.2, sheet.w * 0.24, g.u * 4.4);
      ctx.restore();
      break;
    }
    case "tv": {
      const screen = tvScreen(g);
      const radius = g.u * 7;
      // Bezel: everything but the rounded screen.
      ctx.beginPath();
      ctx.rect(0, 0, g.W, g.H);
      roundRect(ctx, screen.x, screen.y, screen.w, screen.h, radius);
      ctx.fillStyle = panel;
      ctx.fill("evenodd");
      ctx.strokeStyle = mix(panel, "#ffffff", 0.18);
      ctx.lineWidth = g.u * 1.2;
      roundRect(ctx, screen.x - g.u * 0.6, screen.y - g.u * 0.6, screen.w + g.u * 1.2, screen.h + g.u * 1.2, radius + g.u * 0.6);
      ctx.stroke();
      // Glass shine.
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      roundRect(ctx, screen.x + g.u * 3, screen.y + g.u * 2, screen.w * 0.55, screen.h * 0.18, radius);
      ctx.fill();
      const knobY = screen.y + screen.h + (g.H - screen.y - screen.h) * 0.42;
      const knobR = Math.min(g.u * 5, (g.H - screen.y - screen.h) * 0.22);
      for (const kx of [g.W * 0.72, g.W * 0.86]) {
        ctx.fillStyle = mix(panel, "#ffffff", 0.25);
        ctx.beginPath();
        ctx.arc(kx, knobY, knobR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = panel;
        ctx.lineWidth = knobR * 0.25;
        ctx.beginPath();
        ctx.moveTo(kx, knobY);
        ctx.lineTo(kx + knobR * 0.7, knobY - knobR * 0.5);
        ctx.stroke();
      }
      ctx.fillStyle = mix(panel, "#000000", 0.4);
      for (let line = 0; line < 5; line += 1) fillRound(ctx, g.W * 0.12, knobY - knobR + line * knobR * 0.45, g.W * 0.4, knobR * 0.2, knobR * 0.1, mix(panel, "#000000", 0.4));
      // On-screen display.
      const osd = fontById("pixel");
      const blink = Math.floor(tMs / 600) % 2 === 0;
      text(ctx, "PLAY ▶", screen.x + g.u * 5, screen.y + g.u * 5, cssFont(osd, 400, g.u * 2.8), "#ffffff");
      if (blink) {
        ctx.fillStyle = "#ff3b30";
        ctx.beginPath();
        ctx.arc(screen.x + screen.w - g.u * 16, screen.y + g.u * 5, g.u * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      text(ctx, "REC", screen.x + screen.w - g.u * 5, screen.y + g.u * 5, cssFont(osd, 400, g.u * 2.8), "#ffffff", "right");
      text(ctx, `SP ${clock(tMs)}`, screen.x + screen.w - g.u * 5, screen.y + screen.h - g.u * 4, cssFont(osd, 400, g.u * 2.4), "rgba(255, 255, 255, 0.85)", "right");
      break;
    }
    case "film": {
      const strip = Math.max(g.u * 7, g.W * 0.07);
      ctx.fillStyle = "#0b0b0b";
      ctx.fillRect(0, 0, strip, g.H);
      ctx.fillRect(g.W - strip, 0, strip, g.H);
      const hole = strip * 0.42;
      const step = hole * 1.9;
      const offset = ((tMs / 1000) * g.u * 18) % step;
      ctx.fillStyle = "rgba(245, 240, 230, 0.88)";
      for (let y = -step + offset; y < g.H + step; y += step) {
        roundRect(ctx, (strip - hole) / 2, y, hole, hole * 0.72, hole * 0.15);
        ctx.fill();
        roundRect(ctx, g.W - strip + (strip - hole) / 2, y, hole, hole * 0.72, hole * 0.15);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(strip * 0.5, g.H * 0.5);
      ctx.rotate(-Math.PI / 2);
      text(ctx, `REEDANCE 400  ▸  ${String(Math.floor(tMs / 1000) + 1).padStart(2, "0")}A`, 0, strip * 0.0, cssFont(fontById("typewriter"), 700, strip * 0.18), "#e8a33d", "center");
      ctx.restore();
      break;
    }
    case "magazine": {
      const title = (scene.spec.brand.watermark.trim() || "REEDANCE").toUpperCase();
      const serif = fontById("playfair");
      const maxW = g.right - g.left;
      let size = g.u * 20;
      ctx.font = cssFont(serif, 700, size);
      const measured = ctx.measureText(title).width;
      if (measured > maxW) size *= maxW / measured;
      text(ctx, title, g.W / 2, top + g.u * 10, cssFont(serif, 700, size), panel, "center");
      const issue = [scene.song.artist.trim(), "ISSUE 01", "SONG EDITION"].filter(Boolean).join("  ·  ");
      ctx.font = cssFont(fontById("montserrat"), 800, g.u * 2.6);
      text(ctx, ellipsize(ctx, issue.toUpperCase(), maxW), g.W / 2, top + g.u * 21.5, cssFont(fontById("montserrat"), 800, g.u * 2.6), ink, "center");
      // Side cover lines.
      const lines = [songLabel(scene).toUpperCase(), "NEW WORDS", "SING & LEARN"];
      lines.forEach((value, index) => {
        ctx.font = cssFont(fontById("bebas"), 400, g.u * (index === 0 ? 5.2 : 3.6));
        text(ctx, ellipsize(ctx, value, maxW * 0.5), g.left, top + g.u * (34 + index * 7), cssFont(fontById("bebas"), 400, g.u * (index === 0 ? 5.2 : 3.6)), index === 0 ? panel : ink);
      });
      // Barcode.
      const bw = g.u * 16;
      const bh = g.u * 9;
      const bx = g.right - bw;
      const by = top + g.u * 30;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bx - g.u, by - g.u, bw + g.u * 2, bh + g.u * 2);
      ctx.fillStyle = "#111111";
      let x = bx;
      let seed = 7;
      while (x < bx + bw) {
        const w = Math.max(1, g.u * (0.25 + hash01(seed++) * 0.7));
        if (hash01(seed++) > 0.35) ctx.fillRect(x, by, w, bh);
        x += w + Math.max(1, g.u * 0.3);
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
}
