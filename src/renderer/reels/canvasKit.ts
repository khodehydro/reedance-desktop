import type { ReelFont, ReelTextEffect } from "@shared/reels";

/**
 * Small canvas helpers shared by the reel compositor and its decor
 * (1.0.68). Flat colours only (studio design rule): soft edges come from
 * blur filters and shadows, never from colour ramps.
 */

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Sized {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
export function isRtl(value: string): boolean {
  return RTL.test(value);
}

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
export const easeOut = (p: number): number => 1 - (1 - clamp(p, 0, 1)) ** 3;
export const easeInOut = (p: number): number => {
  const x = clamp(p, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
export const easeBack = (p: number, c = 1.5): number => {
  const x = clamp(p, 0, 1);
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};
/** A ball dropped on the floor (0 → 1 with two small bounces). */
export const easeBounce = (p: number): number => {
  const x = clamp(p, 0, 1);
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
  return n * (x - 2.625 / d) ** 2 + 0.984375;
};

/** Deterministic 0..1 noise for an integer seed (particles, grain offsets). */
export function hash01(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function cssFont(face: ReelFont, weight: number, px: number): string {
  return `${weight} ${Math.max(1, Math.round(px))}px ${face.family}`;
}

function rgbOf(hex: string): [number, number, number] {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "ffffff";
  const n = parseInt(value, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

/** Relative luminance 0..1. */
export function luminance(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** A readable ink on that colour. */
export function inkOn(hex: string): string {
  return luminance(hex) > 0.6 ? "#111111" : "#ffffff";
}

/** Mix two colours (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  const k = clamp(t, 0, 1);
  const hex = (value: number): string => Math.round(value).toString(16).padStart(2, "0");
  return `#${hex(x[0] + (y[0] - x[0]) * k)}${hex(x[1] + (y[1] - x[1]) * k)}${hex(x[2] + (y[2] - x[2]) * k)}`;
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fillRound(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string): void {
  ctx.fillStyle = color;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
}

export function noShadow(ctx: Ctx): void {
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

export function measureWith(ctx: Ctx, css: string, spacingPx = 0): (value: string) => number {
  return (value: string) => {
    ctx.font = css;
    setSpacing(ctx, spacingPx);
    const width = ctx.measureText(value).width;
    setSpacing(ctx, 0);
    return width;
  };
}

/** Canvas letter spacing (Chromium); a no-op where the property is missing. */
export function setSpacing(ctx: Ctx, px: number): void {
  if ("letterSpacing" in ctx || px !== 0) (ctx as { letterSpacing?: string }).letterSpacing = `${px.toFixed(2)}px`;
}

/** Shorten `value` with an ellipsis until it fits. */
export function ellipsize(ctx: Ctx, value: string, maxWidth: number): string {
  let out = value;
  while (out.length > 3 && ctx.measureText(out).width > maxWidth) out = `${out.slice(0, -2).trimEnd()}…`.replace(/……$/, "…");
  return out;
}

/**
 * Draw `media` to cover the box, zoomed by `scale` and panned by `panX/panY`
 * (-1..1 of the zoomed overflow, so the same crop shows in the preview and in
 * the export where video frames arrive already cropped to the frame).
 */
export function drawCover(ctx: Ctx, media: Sized, box: Rect, scale = 1, panX = 0, panY = 0, mirror = false): void {
  if (media.width <= 0 || media.height <= 0 || box.w <= 0 || box.h <= 0) return;
  const ratio = Math.max(box.w / media.width, box.h / media.height);
  const w = media.width * ratio * scale;
  const h = media.height * ratio * scale;
  // Pan only inside the extra zoom: the cover-fit overflow of the source is not used.
  const x = box.x + (box.w - w) / 2 + (panX * box.w * Math.max(0, scale - 1)) / 2;
  const y = box.y + (box.h - h) / 2 + (panY * box.h * Math.max(0, scale - 1)) / 2;
  if (mirror) {
    ctx.save();
    ctx.translate(box.x * 2 + box.w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(media.source, x, y, w, h);
    ctx.restore();
  } else ctx.drawImage(media.source, x, y, w, h);
}

export interface TextInk {
  fill: string;
  effect: ReelTextEffect;
  effectColor: string;
  /** 0..1 */
  strength: number;
  /** Font size in px (effects scale with it). */
  size: number;
}

/** Draw one piece of text with its effect (shadow, outline, glow, neon, extrude). */
export function paintText(ctx: Ctx, value: string, x: number, y: number, ink: TextInk): void {
  const s = ink.size;
  const k = clamp(ink.strength, 0, 1);
  switch (ink.effect) {
    case "shadow":
      ctx.shadowColor = rgba(ink.effectColor, 0.5 + 0.4 * k);
      ctx.shadowBlur = s * (0.12 + 0.38 * k);
      ctx.shadowOffsetY = s * 0.05;
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
      noShadow(ctx);
      return;
    case "outline":
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.lineWidth = s * (0.06 + 0.16 * k);
      ctx.strokeStyle = ink.effectColor;
      ctx.strokeText(value, x, y);
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
      return;
    case "glow":
      ctx.shadowColor = ink.effectColor;
      ctx.shadowBlur = s * (0.2 + 0.6 * k);
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
      ctx.fillText(value, x, y);
      noShadow(ctx);
      return;
    case "neon":
      ctx.lineJoin = "round";
      ctx.shadowColor = ink.effectColor;
      ctx.shadowBlur = s * (0.3 + 0.7 * k);
      ctx.strokeStyle = ink.effectColor;
      ctx.lineWidth = s * 0.07;
      ctx.strokeText(value, x, y);
      ctx.strokeText(value, x, y);
      ctx.shadowBlur = s * 0.12;
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
      noShadow(ctx);
      return;
    case "extrude": {
      const steps = Math.round(2 + 8 * k);
      const step = Math.max(1, s * 0.016);
      ctx.fillStyle = ink.effectColor;
      for (let index = steps; index >= 1; index -= 1) ctx.fillText(value, x + index * step, y + index * step);
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
      return;
    }
    default:
      ctx.fillStyle = ink.fill;
      ctx.fillText(value, x, y);
  }
}

/** mm:ss */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
