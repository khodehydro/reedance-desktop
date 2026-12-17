import { clipDuration, fontById, levelAt } from "@shared/reels";
import { clamp, cssFont, drawCover, easeBack, easeOut, ellipsize, fillRound, hash01, inkOn, isRtl, mix, noShadow, rgba, roundRect, type Ctx, type Rect, type Sized } from "./canvasKit";
import type { DecorScene, Geo } from "./decor";

/**
 * Designed scenes (1.0.72): the professional frames — vinyl out of its
 * sleeve, stacked polaroids, a full lock screen, a full messenger screen,
 * joy stickers — and the Reedance signature scenes (the bunny card and the
 * bunny peeking from the bottom edge). Flat colours only (studio design
 * rule); depth comes from shadows and light overlays.
 */

function artOf(scene: DecorScene): Sized | null {
  return scene.media.cover ?? scene.media.images.find((image): image is Sized => !!image) ?? null;
}

function artAt(scene: DecorScene, index: number): Sized | null {
  const images = scene.media.images.filter((image): image is Sized => !!image);
  if (images.length > index) return images[index];
  return artOf(scene);
}

function label(ctx: Ctx, value: string, x: number, y: number, css: string, color: string, align: CanvasTextAlign = "left"): void {
  ctx.font = css;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  const rtl = isRtl(value);
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = align === "left" && rtl ? "right" : align;
  ctx.fillText(value, align === "left" && rtl ? x + ctx.measureText(value).width : x, y);
}

function placeholderArt(ctx: Ctx, scene: DecorScene, box: Rect): void {
  ctx.fillStyle = scene.spec.text.accent;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.fillStyle = inkOn(scene.spec.text.accent);
  ctx.font = cssFont(fontById("montserrat"), 800, box.h * 0.38);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  ctx.fillText("♪", box.x + box.w / 2, box.y + box.h / 2);
}

function paintArt(ctx: Ctx, scene: DecorScene, art: Sized | null, box: Rect, radius: number): void {
  ctx.save();
  roundRect(ctx, box.x, box.y, box.w, box.h, radius);
  ctx.clip();
  if (art) drawCover(ctx, art, box);
  else placeholderArt(ctx, scene, box);
  ctx.restore();
}

function level(scene: DecorScene, tMs: number): number {
  const songMs = scene.spec.clip.startMs + tMs;
  if (scene.levels) return clamp(levelAt(scene.levels, songMs), 0, 1);
  return 0.35 + 0.3 * Math.abs(Math.sin(songMs / 210));
}

/* ------------------------------------------------------------------ */
/* Vinyl out of its sleeve                                             */
/* ------------------------------------------------------------------ */

export interface VinylGeom {
  sleeve: Rect;
  r: number;
  below: Rect;
}

export function vinylGeom(g: Geo, top: number): VinylGeom {
  const w = g.right - g.left;
  const availH = g.bottom - top;
  const size = Math.min(w * 0.6, availH * 0.42);
  const r = size * 0.47;
  const total = size + r * 0.95;
  const sleeve = { x: g.left + (w - total) / 2, y: top + g.u * 3, w: size, h: size };
  const belowTop = sleeve.y + size + g.u * 5;
  return { sleeve, r, below: { x: g.left, y: belowTop, w, h: Math.max(g.u * 10, g.bottom - belowTop) } };
}

export function drawVinyl(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, top: number): void {
  const { decor, text } = scene.spec;
  const { sleeve, r } = vinylGeom(g, top);
  const slide = easeOut(clamp((tMs - 150) / 1100, 0, 1));
  const cx = sleeve.x + sleeve.w / 2 + slide * r * 1.02;
  const cy = sleeve.y + sleeve.h / 2;
  const angle = (tMs / 1000) * Math.PI * 2 * (33.3 / 60);
  // Record.
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = g.u * 5;
  ctx.shadowOffsetX = g.u;
  ctx.fillStyle = decor.frameColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  noShadow(ctx);
  // Grooves: alternating light and dark rings.
  const lineInk = inkOn(decor.frameColor) === "#ffffff" ? "#ffffff" : "#000000";
  for (let ring = 0.4, index = 0; ring < 0.985; ring += 0.018, index += 1) {
    ctx.strokeStyle = rgba(lineInk, index % 3 === 0 ? 0.09 : 0.035);
    ctx.lineWidth = Math.max(1, g.u * 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, r * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Track gaps.
  ctx.strokeStyle = rgba("#000000", 0.5);
  ctx.lineWidth = Math.max(1, g.u * 0.35);
  for (const ring of [0.55, 0.7, 0.86]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Fixed lamp reflections: two soft wedges that do not turn with the record.
  ctx.save();
  ctx.filter = `blur(${(g.u * 1.2).toFixed(1)}px)`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
  for (const start of [-1.05, 2.1]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * 0.97, start, start + 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = Math.max(1, g.u * 0.3);
  ctx.beginPath();
  ctx.arc(cx, cy, r - ctx.lineWidth, 0, Math.PI * 2);
  ctx.stroke();
  // Label with the cover, turning.
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.clip();
  const art = artOf(scene);
  if (art) drawCover(ctx, art, { x: -r * 0.34, y: -r * 0.34, w: r * 0.68, h: r * 0.68 });
  else placeholderArt(ctx, scene, { x: -r * 0.34, y: -r * 0.34, w: r * 0.68, h: r * 0.68 });
  ctx.fillStyle = rgba(text.accent, 0.9);
  ctx.fillRect(-r * 0.34, r * 0.2, r * 0.68, r * 0.05);
  ctx.restore();
  ctx.fillStyle = "#0b0b0b";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.beginPath();
  ctx.arc(cx - r * 0.008, cy - r * 0.008, r * 0.012, 0, Math.PI * 2);
  ctx.fill();

  // Sleeve on top: the cover, a worn ring and a light edge.
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = g.u * 4;
  ctx.shadowOffsetY = g.u;
  fillRound(ctx, sleeve.x, sleeve.y, sleeve.w, sleeve.h, g.u * 0.8, "#1a1a1a");
  noShadow(ctx);
  paintArt(ctx, scene, art, sleeve, g.u * 0.8);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = Math.max(1, g.u * 0.5);
  ctx.beginPath();
  ctx.arc(sleeve.x + sleeve.w / 2, sleeve.y + sleeve.h / 2, r * 0.92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
  ctx.fillRect(sleeve.x + sleeve.w - g.u * 0.7, sleeve.y, g.u * 0.7, sleeve.h);
  // Round sticker on the sleeve.
  const sr = sleeve.w * 0.12;
  const sx = sleeve.x + sleeve.w - sr * 1.15;
  const sy = sleeve.y + sr * 1.15;
  ctx.fillStyle = text.accent;
  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, "33", sx, sy - sr * 0.18, cssFont(fontById("montserrat"), 800, sr * 0.5), inkOn(text.accent), "center");
  label(ctx, "RPM", sx, sy + sr * 0.38, cssFont(fontById("montserrat"), 700, sr * 0.3), inkOn(text.accent), "center");
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Polaroid stack                                                      */
/* ------------------------------------------------------------------ */

export function polaroidBox(g: Geo, top: number): { box: Rect; below: Rect } {
  const w = g.right - g.left;
  const availH = g.bottom - top;
  const bh = Math.min(availH * 0.54, (w * 0.7) / 0.84);
  const bw = bh * 0.84;
  const box = { x: (g.W - bw) / 2, y: top + g.u * 4, w: bw, h: bh };
  const belowTop = box.y + bh + g.u * 6;
  return { box, below: { x: g.left, y: belowTop, w, h: Math.max(g.u * 10, g.bottom - belowTop) } };
}

function polaroid(ctx: Ctx, scene: DecorScene, g: Geo, box: Rect, angle: number, art: Sized | null, develop: number, caption: string, sub: string): void {
  const { decor } = scene.spec;
  ctx.save();
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
  ctx.rotate(angle);
  ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = g.u * 4;
  ctx.shadowOffsetY = g.u * 1.4;
  ctx.fillStyle = decor.frameColor;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  noShadow(ctx);
  const m = box.w * 0.065;
  const photo = { x: box.x + m, y: box.y + m, w: box.w - m * 2, h: box.w - m * 2 };
  paintArt(ctx, scene, art, photo, 0);
  // Developing: a cold grey-blue veil that clears.
  if (develop < 1) {
    ctx.fillStyle = rgba("#41505e", (1 - develop) * 0.96);
    ctx.fillRect(photo.x, photo.y, photo.w, photo.h);
  }
  // A faint inner shade at the photo edge.
  ctx.strokeStyle = "rgba(0, 0, 0, 0.12)";
  ctx.lineWidth = Math.max(1, g.u * 0.3);
  ctx.strokeRect(photo.x, photo.y, photo.w, photo.h);
  if (caption) {
    const hand = fontById("marker");
    const size = Math.min(box.h - photo.h - m * 2, box.w * 0.1) * 0.5;
    ctx.font = cssFont(hand, 400, size);
    const ink = decor.frameInk;
    const bandTop = photo.y + photo.h;
    const bandH = box.y + box.h - bandTop;
    label(ctx, ellipsize(ctx, caption, photo.w * 0.92), box.x + box.w / 2, bandTop + bandH * (sub ? 0.4 : 0.5), cssFont(hand, 400, size), ink, "center");
    if (sub) {
      const script = fontById("pacifico");
      ctx.font = cssFont(script, 400, size * 0.62);
      label(ctx, ellipsize(ctx, sub, photo.w * 0.8), box.x + box.w / 2, bandTop + bandH * 0.72, cssFont(script, 400, size * 0.62), rgba(ink, 0.7), "center");
    }
  }
  ctx.restore();
}

function washiTape(ctx: Ctx, cx: number, cy: number, w: number, h: number, angle: number, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const teeth = 5;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w / 2, -h / 2);
  for (let i = 1; i <= teeth; i += 1) ctx.lineTo(w / 2 + (i % 2 ? h * 0.08 : 0), -h / 2 + (h * i) / teeth);
  ctx.lineTo(-w / 2, h / 2);
  for (let i = teeth - 1; i >= 0; i -= 1) ctx.lineTo(-w / 2 - (i % 2 ? h * 0.08 : 0), -h / 2 + (h * i) / teeth);
  ctx.closePath();
  ctx.fillStyle = rgba(color, 0.78);
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = h * 0.16;
  for (let x = -w; x < w; x += h * 0.55) {
    ctx.beginPath();
    ctx.moveTo(x, -h);
    ctx.lineTo(x + h * 1.2, h);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPolaroids(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, top: number): void {
  const { box } = polaroidBox(g, top);
  const back = { ...box, w: box.w * 0.94, h: box.h * 0.94 };
  back.x = box.x + (box.w - back.w) / 2;
  back.y = box.y + (box.h - back.h) / 2;
  polaroid(ctx, scene, g, { ...back, x: back.x - box.w * 0.16, y: back.y + g.u * 1.5 }, -0.16, artAt(scene, 2), 1, "", "");
  polaroid(ctx, scene, g, { ...back, x: back.x + box.w * 0.16, y: back.y + g.u * 0.5 }, 0.13, artAt(scene, 1), 1, "", "");
  const drop = easeBack(clamp(tMs / 650, 0, 1), 1.2);
  const develop = clamp((tMs - 350) / 2200, 0, 1);
  const front = { ...box, y: box.y - (1 - drop) * g.u * 18 };
  ctx.save();
  ctx.globalAlpha *= clamp(tMs / 250, 0, 1);
  polaroid(ctx, scene, g, front, -0.035 - (1 - drop) * 0.12, artOf(scene), develop, scene.song.title.trim() || "Reedance", scene.song.artist.trim() ? `♪ ${scene.song.artist.trim()}` : "");
  washiTape(ctx, front.x + front.w / 2, front.y + g.u * 0.4, front.w * 0.34, g.u * 5, 0.05, scene.spec.text.accent);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Lock screen                                                         */
/* ------------------------------------------------------------------ */

export const LOCK_CLOCK_H = 46;
export const LOCK_BOTTOM_H = 20;

function statusBar(ctx: Ctx, g: Geo, y: number, color: string, time: string | null): void {
  const ui = fontById("system");
  const h = g.u * 2.4;
  if (time) label(ctx, time, g.left + g.u * 2, y, cssFont(ui, 700, g.u * 3), color);
  // Signal bars, wifi arcs and the battery on the right.
  let x = g.right - g.u * 2;
  const bw = g.u * 5.6;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, g.u * 0.3);
  roundRect(ctx, x - bw, y - h / 2, bw - g.u * 0.6, h, g.u * 0.6);
  ctx.stroke();
  fillRound(ctx, x - bw + g.u * 0.5, y - h / 2 + g.u * 0.5, (bw - g.u * 1.6) * 0.8, h - g.u, g.u * 0.3, color);
  fillRound(ctx, x - g.u * 0.4, y - h * 0.2, g.u * 0.4, h * 0.4, g.u * 0.2, color);
  x -= bw + g.u * 2;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(x - g.u * 1.6, y + h * 0.55, g.u * (0.8 + i * 0.9), -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();
  }
  x -= g.u * 5;
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i += 1) {
    const bh = h * (0.35 + i * 0.22);
    ctx.fillRect(x - g.u * (4 - i * 1.1), y + h / 2 - bh, g.u * 0.7, bh);
  }
}

export function lockSlot(g: Geo, top: number): Rect {
  const clockH = g.u * LOCK_CLOCK_H;
  return { x: g.left + g.u * 4, y: top + clockH, w: g.right - g.left - g.u * 8, h: g.bottom - top - clockH - g.u * LOCK_BOTTOM_H };
}

export function drawLockScreen(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, top: number): void {
  const songMs = scene.spec.clip.startMs + tMs;
  const minutes = 41 + Math.floor(songMs / 60000);
  const time = `9:${String(minutes % 60).padStart(2, "0")}`;
  const white = "#ffffff";
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
  ctx.shadowBlur = g.u * 1.5;
  statusBar(ctx, g, top + g.u * 1.5, white, null);
  // Padlock.
  const lx = g.W / 2;
  const ly = top + g.u * 7;
  ctx.strokeStyle = white;
  ctx.lineWidth = Math.max(1.5, g.u * 0.5);
  ctx.beginPath();
  ctx.arc(lx, ly - g.u * 0.6, g.u * 1.3, Math.PI, 0);
  ctx.stroke();
  fillRound(ctx, lx - g.u * 1.9, ly - g.u * 0.6, g.u * 3.8, g.u * 2.8, g.u * 0.6, white);
  const ui = fontById("system");
  label(ctx, "Friday, 14 June", g.W / 2, top + g.u * 13, cssFont(fontById("poppins"), 700, g.u * 3.6), rgba(white, 0.92), "center");
  label(ctx, time, g.W / 2, top + g.u * 24, cssFont(fontById("montserrat"), 700, g.u * 18), white, "center");
  // Now-playing widget pill under the clock.
  const title = scene.song.title.trim() || "Reedance";
  const pillW = Math.min(g.right - g.left - g.u * 10, g.u * 56);
  const pillH = g.u * 7;
  const px = (g.W - pillW) / 2;
  const py = top + g.u * 38.5 - pillH / 2;
  noShadow(ctx);
  fillRound(ctx, px, py, pillW, pillH, pillH / 2, "rgba(255, 255, 255, 0.2)");
  const art = artOf(scene);
  paintArt(ctx, scene, art, { x: px + g.u * 1.2, y: py + g.u * 1.2, w: pillH - g.u * 2.4, h: pillH - g.u * 2.4 }, (pillH - g.u * 2.4) / 2);
  ctx.font = cssFont(ui, 700, g.u * 2.8);
  label(ctx, ellipsize(ctx, title, pillW - pillH - g.u * 14), px + pillH + g.u * 0.5, py + pillH / 2, cssFont(ui, 700, g.u * 2.8), white);
  // Equaliser bars on the right of the pill.
  for (let i = 0; i < 4; i += 1) {
    const h = pillH * (0.2 + 0.4 * Math.abs(Math.sin(songMs / (170 + i * 40) + i)));
    fillRound(ctx, px + pillW - g.u * 3 - i * g.u * 1.5 - g.u, py + pillH / 2 - h / 2, g.u * 0.9, h, g.u * 0.45, white);
  }
  // Torch and camera, the home indicator.
  const by = g.bottom - g.u * 8;
  const br = g.u * 5.2;
  for (const [index, bx] of [g.left + g.u * 7, g.right - g.u * 7].entries()) {
    ctx.save();
    ctx.fillStyle = "rgba(20, 20, 20, 0.38)";
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = white;
    ctx.strokeStyle = white;
    ctx.lineWidth = Math.max(1, g.u * 0.4);
    if (index === 0) {
      fillRound(ctx, bx - g.u * 0.9, by - g.u * 0.6, g.u * 1.8, g.u * 3, g.u * 0.4, white);
      ctx.beginPath();
      ctx.moveTo(bx - g.u * 1.6, by - g.u * 2.6);
      ctx.lineTo(bx + g.u * 1.6, by - g.u * 2.6);
      ctx.lineTo(bx + g.u * 0.9, by - g.u * 0.8);
      ctx.lineTo(bx - g.u * 0.9, by - g.u * 0.8);
      ctx.closePath();
      ctx.fill();
    } else {
      roundRect(ctx, bx - g.u * 2.2, by - g.u * 1.3, g.u * 4.4, g.u * 3, g.u * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx, by + g.u * 0.2, g.u * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(bx - g.u * 0.9, by - g.u * 2, g.u * 1.8, g.u * 0.7);
    }
  }
  fillRound(ctx, g.W / 2 - g.u * 13, g.bottom - g.u * 1.4, g.u * 26, g.u * 1, g.u * 0.5, white);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Messenger                                                           */
/* ------------------------------------------------------------------ */

export const CHAT_HEADER_H = 15;
export const CHAT_BAR_H = 12;

export function chatSlot(g: Geo, top: number): Rect {
  const headerH = g.u * CHAT_HEADER_H;
  const barH = g.u * CHAT_BAR_H;
  return { x: g.left, y: top + headerH + g.u * 3, w: g.right - g.left, h: g.bottom - top - headerH - barH - g.u * 6 };
}

/** «typing…» shows just before and as a line starts. */
function typing(scene: DecorScene & { lines?: { startMs: number }[] }, songMs: number): boolean {
  const lines = scene.lines ?? [];
  return lines.some((line) => songMs > line.startMs - 900 && songMs < line.startMs + 250);
}

export function drawMessenger(ctx: Ctx, scene: DecorScene & { lines?: { startMs: number }[] }, g: Geo, tMs: number, top: number): void {
  const { decor, text } = scene.spec;
  const panel = decor.frameColor;
  const ink = decor.frameInk;
  const ui = fontById("poppins");
  const songMs = scene.spec.clip.startMs + tMs;
  const headerH = g.u * CHAT_HEADER_H;
  const barH = g.u * CHAT_BAR_H;
  ctx.save();
  // Doodle wallpaper inside the chat.
  ctx.fillStyle = rgba(inkOn(scene.spec.background.color) === "#ffffff" ? "#ffffff" : "#000000", 0.07);
  ctx.font = cssFont(ui, 700, g.u * 4);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const glyphs = ["♪", "♥", "✦", "♫", "☺"];
  for (let row = 0; row < 14; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      const x = g.left + ((col + (row % 2) * 0.5) / 6) * (g.right - g.left) + g.u * 3;
      const y = top + headerH + g.u * 4 + row * g.u * 11;
      if (y > g.bottom - barH) break;
      ctx.fillText(glyphs[(row * 7 + col * 3) % glyphs.length], x, y);
    }
  }
  // Header.
  ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
  ctx.shadowBlur = g.u * 2;
  fillRound(ctx, g.left, top, g.right - g.left, headerH, g.u * 4, panel);
  noShadow(ctx);
  const cy = top + headerH / 2;
  ctx.strokeStyle = text.accent;
  ctx.lineWidth = Math.max(1.5, g.u * 0.6);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(g.left + g.u * 4.6, cy - g.u * 2);
  ctx.lineTo(g.left + g.u * 2.8, cy);
  ctx.lineTo(g.left + g.u * 4.6, cy + g.u * 2);
  ctx.stroke();
  const ar = g.u * 4.4;
  const ax = g.left + g.u * 11;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, cy, ar, 0, Math.PI * 2);
  ctx.clip();
  const art = artOf(scene);
  if (art) drawCover(ctx, art, { x: ax - ar, y: cy - ar, w: ar * 2, h: ar * 2 });
  else placeholderArt(ctx, scene, { x: ax - ar, y: cy - ar, w: ar * 2, h: ar * 2 });
  ctx.restore();
  ctx.fillStyle = "#2fbf71";
  ctx.beginPath();
  ctx.arc(ax + ar * 0.72, cy + ar * 0.72, g.u * 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = panel;
  ctx.lineWidth = Math.max(1, g.u * 0.4);
  ctx.stroke();
  const name = scene.song.artist.trim() || scene.song.title.trim() || "Reedance";
  const nameX = ax + ar + g.u * 2.6;
  const iconsW = g.u * 16;
  ctx.font = cssFont(ui, 700, g.u * 3.7);
  label(ctx, ellipsize(ctx, name, g.right - nameX - iconsW), nameX, cy - g.u * 1.8, cssFont(ui, 700, g.u * 3.7), ink);
  const isTyping = typing(scene, songMs);
  label(ctx, isTyping ? "typing…" : "online", nameX, cy + g.u * 2.4, cssFont(ui, 500, g.u * 2.7), isTyping ? text.accent : "#2fbf71");
  // Video and call icons.
  const vx = g.right - g.u * 13;
  ctx.fillStyle = text.accent;
  fillRound(ctx, vx - g.u * 2.6, cy - g.u * 1.7, g.u * 3.6, g.u * 3.4, g.u * 0.7, text.accent);
  ctx.beginPath();
  ctx.moveTo(vx + g.u * 1.3, cy - g.u * 0.3);
  ctx.lineTo(vx + g.u * 2.8, cy - g.u * 1.4);
  ctx.lineTo(vx + g.u * 2.8, cy + g.u * 1.4);
  ctx.lineTo(vx + g.u * 1.3, cy + g.u * 0.3);
  ctx.closePath();
  ctx.fill();
  const px = g.right - g.u * 5;
  ctx.strokeStyle = text.accent;
  ctx.lineWidth = Math.max(1.5, g.u * 0.9);
  ctx.beginPath();
  ctx.arc(px, cy, g.u * 1.9, Math.PI * 0.55, Math.PI * 1.45);
  ctx.stroke();
  // Message bar.
  const by = g.bottom - barH;
  const micR = barH * 0.42;
  const fieldW = g.right - g.left - micR * 2 - g.u * 2;
  ctx.shadowColor = "rgba(0, 0, 0, 0.15)";
  ctx.shadowBlur = g.u * 2;
  fillRound(ctx, g.left, by + barH * 0.08, fieldW, barH * 0.84, barH * 0.42, panel);
  noShadow(ctx);
  // Smiley.
  const sx = g.left + barH * 0.45;
  const sy = by + barH / 2;
  ctx.strokeStyle = rgba(ink, 0.45);
  ctx.lineWidth = Math.max(1, g.u * 0.4);
  ctx.beginPath();
  ctx.arc(sx, sy, g.u * 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx, sy + g.u * 0.2, g.u * 1.1, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillStyle = rgba(ink, 0.45);
  ctx.fillRect(sx - g.u * 0.8, sy - g.u * 0.9, g.u * 0.5, g.u * 0.5);
  ctx.fillRect(sx + g.u * 0.3, sy - g.u * 0.9, g.u * 0.5, g.u * 0.5);
  label(ctx, "Message", sx + g.u * 3.6, sy, cssFont(ui, 500, g.u * 3.2), rgba(ink, 0.4));
  // Mic button.
  const mx = g.right - micR;
  ctx.fillStyle = text.accent;
  ctx.beginPath();
  ctx.arc(mx, sy, micR, 0, Math.PI * 2);
  ctx.fill();
  const micInk = inkOn(text.accent);
  fillRound(ctx, mx - g.u * 0.9, sy - g.u * 2.2, g.u * 1.8, g.u * 3, g.u * 0.9, micInk);
  ctx.strokeStyle = micInk;
  ctx.lineWidth = Math.max(1, g.u * 0.4);
  ctx.beginPath();
  ctx.arc(mx, sy - g.u * 0.4, g.u * 1.6, Math.PI * 0.1, Math.PI * 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(mx, sy + g.u * 1.2);
  ctx.lineTo(mx, sy + g.u * 2.2);
  ctx.stroke();
  ctx.restore();
}

/** Two read ticks (✓✓) with their right end at x. */
export function readTicks(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.16);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const shift of [size * 0.45, 0]) {
    ctx.beginPath();
    ctx.moveTo(x - size - shift, y);
    ctx.lineTo(x - size * 0.62 - shift, y + size * 0.4);
    ctx.lineTo(x - shift, y - size * 0.4);
    ctx.stroke();
  }
  ctx.restore();
}

/** A bubble tail at the bottom corner of a chat bubble. */
export function bubbleTail(ctx: Ctx, x: number, bottom: number, size: number, side: "left" | "right", color: string): void {
  const d = side === "left" ? -1 : 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, bottom - size * 1.4);
  ctx.quadraticCurveTo(x, bottom, x + d * size, bottom);
  ctx.quadraticCurveTo(x - d * size * 0.2, bottom - size * 0.1, x - d * size * 0.9, bottom - size * 0.6);
  ctx.closePath();
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Joy stickers                                                        */
/* ------------------------------------------------------------------ */

type StickerKind = "smiley" | "burst" | "heart" | "bolt" | "note" | "yay";

function stickerPath(ctx: Ctx, kind: StickerKind, r: number): void {
  ctx.beginPath();
  switch (kind) {
    case "smiley":
    case "note":
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      break;
    case "burst": {
      const spikes = 12;
      for (let i = 0; i <= spikes * 2; i += 1) {
        const a = (i / (spikes * 2)) * Math.PI * 2;
        const rr = i % 2 ? r * 0.72 : r;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      break;
    }
    case "heart":
      ctx.moveTo(0, r * 0.85);
      ctx.bezierCurveTo(-r * 1.5, -r * 0.1, -r * 0.6, -r * 1.2, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.5, -r * 0.1, 0, r * 0.85);
      break;
    case "bolt":
      ctx.moveTo(r * 0.2, -r);
      ctx.lineTo(-r * 0.6, r * 0.12);
      ctx.lineTo(-r * 0.05, r * 0.12);
      ctx.lineTo(-r * 0.25, r);
      ctx.lineTo(r * 0.6, -r * 0.15);
      ctx.lineTo(r * 0.05, -r * 0.15);
      break;
    case "yay":
      roundRect(ctx, -r * 1.25, -r * 0.7, r * 2.5, r * 1.4, r * 0.7);
      ctx.moveTo(-r * 0.5, r * 0.6);
      ctx.lineTo(-r * 0.9, r * 1.1);
      ctx.lineTo(-r * 0.1, r * 0.65);
      break;
  }
  ctx.closePath();
}

function sticker(ctx: Ctx, kind: StickerKind, r: number, fill: string, ink: string, u: number): void {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = u * 2;
  ctx.shadowOffsetY = u * 0.8;
  stickerPath(ctx, kind, r);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = u * 2.2;
  ctx.stroke();
  noShadow(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.5, r * 0.09);
  const bold = fontById("sticker");
  switch (kind) {
    case "smiley":
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.2, r * 0.09, r * 0.16, 0, 0, Math.PI * 2);
      ctx.ellipse(r * 0.32, -r * 0.2, r * 0.09, r * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 0.52, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      break;
    case "burst":
      label(ctx, "WOW!", 0, r * 0.05, cssFont(bold, 400, r * 0.5), ink, "center");
      break;
    case "note": {
      // Two beamed eighth notes.
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, r * 0.32, r * 0.2, r * 0.15, -0.4, 0, Math.PI * 2);
      ctx.ellipse(r * 0.3, r * 0.2, r * 0.2, r * 0.15, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, r * 0.09);
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, r * 0.3);
      ctx.lineTo(-r * 0.14, -r * 0.42);
      ctx.moveTo(r * 0.48, r * 0.18);
      ctx.lineTo(r * 0.48, -r * 0.54);
      ctx.stroke();
      ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.42);
      ctx.lineTo(r * 0.48, -r * 0.54);
      ctx.stroke();
      break;
    }
    case "yay":
      label(ctx, "YAY!", 0, 0, cssFont(bold, 400, r * 0.62), ink, "center");
      break;
    default:
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.35, r * 0.16, r * 0.09, -0.6, 0, Math.PI * 2);
      ctx.fill();
  }
  ctx.restore();
}

export function drawJoy(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number): void {
  const { decor, text } = scene.spec;
  const beat = level(scene, tMs);
  const set: { kind: StickerKind; x: number; y: number; r: number; fill: string; ink: string }[] = [
    { kind: "smiley", x: 0.14, y: 0.2, r: 8, fill: decor.frameColor, ink: decor.frameInk },
    { kind: "burst", x: 0.84, y: 0.17, r: 9, fill: text.accent, ink: inkOn(text.accent) },
    { kind: "heart", x: 0.1, y: 0.72, r: 6.5, fill: "#ff3d6e", ink: "#ffffff" },
    { kind: "bolt", x: 0.9, y: 0.66, r: 7, fill: "#7c5cff", ink: "#ffffff" },
    { kind: "note", x: 0.82, y: 0.86, r: 6, fill: "#2ec4b6", ink: "#ffffff" },
    { kind: "yay", x: 0.2, y: 0.88, r: 6, fill: "#ff8a3d", ink: "#ffffff" },
  ];
  for (const [index, item] of set.entries()) {
    const start = 200 + index * 330;
    const pop = easeBack(clamp((tMs - start) / 420, 0, 1), 2.2);
    if (pop <= 0) continue;
    const wobble = Math.sin(tMs / 520 + index * 1.7) * 0.09 + (hash01(index + 7) - 0.5) * 0.4;
    const bump = 1 + beat * 0.06;
    ctx.save();
    ctx.translate(g.W * item.x, g.H * item.y + Math.sin(tMs / 900 + index) * g.u * 0.8);
    ctx.rotate(wobble);
    ctx.scale(pop * bump, pop * bump);
    sticker(ctx, item.kind, g.u * item.r, item.fill, item.ink, g.u);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Reedance signature: the bunny                                       */
/* ------------------------------------------------------------------ */

export function bunnyCard(g: Geo, top: number, tall = false): Rect {
  const w = g.right - g.left;
  const availH = g.bottom - top;
  const h = tall ? clamp(availH * 0.56, g.u * 50, g.u * 110) : clamp(availH * 0.38, g.u * 34, g.u * 74);
  const y = top + (availH - h) / 2 + g.u * 7;
  return { x: g.left, y, w, h };
}

/** Closed happy eyes (the logo's ◠ ◠), centred at x, y. */
function happyEyes(ctx: Ctx, x: number, y: number, gap: number, size: number, ink: string): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(1.5, size * 0.32);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + side * gap, y + size * 0.35, size, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }
}

function ear(ctx: Ctx, x: number, y: number, w: number, h: number, angle: number, fill: string, inner: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(0, -h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.52, w * 0.24, h * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The bunny peeking over the top edge of the lyric card. */
export function drawBunny(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number, top: number): void {
  const { decor } = scene.spec;
  const card = bunnyCard(g, top, scene.spec.wordRow.enabled);
  const fill = decor.frameColor;
  const ink = decor.frameInk;
  const inner = mix(fill, "#0090ff", 0.16);
  const beat = level(scene, tMs);
  const rise = easeBack(clamp((tMs - 100) / 700, 0, 1), 1.6);
  const cx = g.W / 2;
  const headW = g.u * 30;
  const headH = g.u * 22;
  const headY = card.y + headH * (0.25 - 0.85 * rise);
  const sway = Math.sin(tMs / 700) * 0.05 + beat * 0.04;
  ctx.save();
  // Ears and head behind the card.
  ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
  ctx.shadowBlur = g.u * 2;
  ear(ctx, cx - headW * 0.22, headY + headH * 0.2, g.u * 9, g.u * 26, -0.22 - sway, fill, inner);
  ear(ctx, cx + headW * 0.22, headY + headH * 0.2, g.u * 9, g.u * 26, 0.22 + sway * 0.8, fill, inner);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(cx, headY + headH / 2, headW / 2, headH / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  noShadow(ctx);
  happyEyes(ctx, cx, headY + headH * 0.34, headW * 0.18, g.u * 1.6, ink);
  // Cheeks.
  ctx.fillStyle = "rgba(255, 120, 150, 0.28)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * headW * 0.3, headY + headH * 0.48, g.u * 2.2, g.u * 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // The card.
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = g.u * 5;
  ctx.shadowOffsetY = g.u * 1.5;
  fillRound(ctx, card.x, card.y, card.w, card.h, g.u * 7, fill);
  noShadow(ctx);
  // Paws over the card edge.
  for (const side of [-1, 1]) {
    const px = cx + side * headW * 0.36;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(px, card.y + g.u * 0.4, g.u * 4, g.u * 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(ink, 0.14);
    ctx.lineWidth = Math.max(1, g.u * 0.35);
    ctx.beginPath();
    ctx.ellipse(px, card.y + g.u * 0.4, g.u * 4, g.u * 2.6, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    for (const toe of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(px + toe * g.u * 1.1, card.y + g.u * 1.2);
      ctx.lineTo(px + toe * g.u * 1.1, card.y + g.u * 2.4);
      ctx.stroke();
    }
  }
  // Wordmark under the card.
  const brand = fontById("estedad");
  label(ctx, "Reedance", cx, card.y + card.h + g.u * 5, cssFont(brand, 900, g.u * 4.2), rgba(fill, 0.95), "center");
  ctx.restore();
}

/** The bunny rising from the bottom edge, ears up, happy eyes. */
export function earsSlot(g: Geo, top: number): Rect {
  const bottom = g.H * 0.64;
  return { x: g.left, y: top, w: g.right - g.left, h: Math.max(g.u * 20, bottom - top) };
}

export function drawEars(ctx: Ctx, scene: DecorScene, g: Geo, tMs: number): void {
  const { decor } = scene.spec;
  const fill = decor.frameColor;
  const ink = decor.frameInk;
  const inner = mix(fill, "#ff7896", 0.25);
  const beat = level(scene, tMs);
  const rise = easeBack(clamp((tMs - 150) / 800, 0, 1), 1.4);
  const ending = clipDuration(scene.spec) - tMs < 900 ? easeOut((900 - (clipDuration(scene.spec) - tMs)) / 900) : 0;
  const cx = g.W / 2;
  const headW = Math.min(g.W * 0.62, g.u * 70);
  const headH = headW * 0.78;
  const shown = headH * 0.48 * rise * (1 - ending * 0.6);
  const headTop = g.H - shown;
  const bob = Math.sin(tMs / 600) * 0.05 + beat * 0.06;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
  ctx.shadowBlur = g.u * 3;
  ear(ctx, cx - headW * 0.24, headTop + headH * 0.18, headW * 0.24, headW * 0.62, -0.28 - bob, fill, inner);
  ear(ctx, cx + headW * 0.24, headTop + headH * 0.18, headW * 0.24, headW * 0.62, 0.28 + bob * 0.8, fill, inner);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(cx, headTop + headH / 2, headW / 2, headH / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  noShadow(ctx);
  happyEyes(ctx, cx, headTop + headH * 0.3, headW * 0.17, headW * 0.05, ink);
  ctx.fillStyle = "rgba(255, 120, 150, 0.3)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * headW * 0.3, headTop + headH * 0.42, headW * 0.07, headW * 0.04, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
