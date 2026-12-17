import { clipDuration, fillReelText, fontById, wordTimings, wrapText, type ReelInviteAnim, type ReelLine, type ReelSpec, type ReelStoreId, type ReelWord } from "@shared/reels";
import {
  clamp,
  cssFont,
  drawCover,
  easeBack,
  easeBounce,
  easeOut,
  fillRound,
  inkOn,
  isRtl,
  luminance,
  measureWith,
  mix,
  noShadow,
  rgba,
  roundRect,
  type Ctx,
  type Sized,
} from "./canvasKit";
import type { Geo } from "./decor";

/**
 * The per-word card row and the invite-to-install end card (1.0.72).
 *
 * Word row: one small card per word of the sung line with the meaning of
 * that word, above or below the line; cards pop in as each word is sung,
 * one after another, or together.
 *
 * Invite card: multi-line title and subtitle, a size for every part, store
 * badges or icons, an entrance per part (staggered) and its own background.
 */

/* ------------------------------------------------------------------ */
/* Word row                                                            */
/* ------------------------------------------------------------------ */

export interface WordRowScene {
  spec: ReelSpec;
  words?: ReadonlyMap<string, ReelWord>;
}

interface RowCard {
  index: number;
  word: string;
  meaning: string;
  w: number;
  h: number;
  x: number;
  y: number;
}

export interface WordRowLayout {
  cards: RowCard[];
  width: number;
  height: number;
  wordSize: number;
  meaningSize: number;
}

const PUNCT = /^[\s"'“”‘’«»()[\]{}.,!?;:…\-–—]+|[\s"'“”‘’«»()[\]{}.,!?;:…\-–—]+$/gu;

function meaningOf(scene: WordRowScene, token: ReelLine["tokens"][number]): string {
  const fa = scene.spec.wordRow.meaning === "fa";
  const own = fa ? token.meaningFa : token.meaningEn;
  if (own && own.trim()) return own.trim();
  const word = token.lexemeId ? scene.words?.get(token.lexemeId) : undefined;
  if (!word) return "";
  return (fa ? word.translationFa : word.translationEn)?.trim() ?? "";
}

export function layoutWordRow(ctx: Ctx, scene: WordRowScene, line: ReelLine, maxWidth: number, u: number): WordRowLayout | null {
  const { wordRow, text } = scene.spec;
  if (!wordRow.enabled) return null;
  const face = fontById(text.font);
  const tface = fontById(text.translationFont);
  const wordSize = u * 3.3 * wordRow.scale;
  const meaningSize = u * 3 * wordRow.scale;
  const padX = u * 2.2 * wordRow.scale;
  const padY = u * 1.5 * wordRow.scale;
  const gap = u * 1.6 * wordRow.scale;
  const measureWord = measureWith(ctx, cssFont(face, face.bold, wordSize));
  const measureMeaning = measureWith(ctx, cssFont(tface, tface.regular, meaningSize));
  const items: { index: number; word: string; meaning: string }[] = [];
  line.tokens.forEach((token, index) => {
    const word = token.surface.replace(PUNCT, "");
    if (!word) return;
    if (wordRow.words === "vocab" && !token.lexemeId) return;
    items.push({ index, word, meaning: meaningOf(scene, token) });
  });
  if (items.length === 0) return null;
  const cardH = padY * 2 + wordSize * 1.15 + meaningSize * 1.35 + u * 0.4;
  const cards: RowCard[] = [];
  let rowStart = 0;
  let x = 0;
  let y = 0;
  const rows: RowCard[][] = [[]];
  for (const item of items) {
    const w = Math.min(maxWidth, Math.max(measureWord(item.word), item.meaning ? measureMeaning(item.meaning) : 0) + padX * 2);
    if (x > 0 && x + w > maxWidth) {
      x = 0;
      y += cardH + gap;
      rows.push([]);
      rowStart = cards.length;
    }
    const card = { index: item.index, word: item.word, meaning: item.meaning, w, h: cardH, x, y };
    cards.push(card);
    rows[rows.length - 1].push(card);
    x += w + gap;
  }
  void rowStart;
  // Centre each row; right-to-left lines read from the right.
  const rtl = isRtl(line.text);
  for (const row of rows) {
    const rowW = row.reduce((sum, card) => sum + card.w, 0) + gap * (row.length - 1);
    let cx = (maxWidth - rowW) / 2;
    const ordered = rtl ? [...row].reverse() : row;
    for (const card of ordered) {
      card.x = cx;
      cx += card.w + gap;
    }
  }
  return { cards, width: maxWidth, height: y + cardH, wordSize, meaningSize };
}

interface RowColours {
  bg: string;
  word: string;
  meaning: string;
  stroke: string | null;
  shadow: boolean;
}

function rowColours(spec: ReelSpec): RowColours {
  const accent = spec.text.accent;
  // A pale accent cannot carry text on white: darken it there.
  const onWhite = luminance(accent) > 0.6 ? mix(accent, "#1d1d1f", 0.65) : accent;
  switch (spec.wordRow.style) {
    case "dark":
      return { bg: "rgba(18, 18, 18, 0.88)", word: "#ffffff", meaning: accent, stroke: null, shadow: true };
    case "accent":
      return { bg: accent, word: inkOn(accent), meaning: rgba(inkOn(accent), 0.85), stroke: null, shadow: true };
    case "glass":
      return { bg: "rgba(255, 255, 255, 0.18)", word: "#ffffff", meaning: "rgba(255, 255, 255, 0.85)", stroke: "rgba(255, 255, 255, 0.35)", shadow: false };
    case "outline":
      return { bg: "rgba(0, 0, 0, 0)", word: spec.text.color, meaning: spec.text.translationColor, stroke: spec.text.color, shadow: false };
    case "sticker":
      return { bg: "#ffffff", word: "#111111", meaning: onWhite, stroke: "#111111", shadow: true };
    case "paper":
      return { bg: "#fffdf6", word: "#1d1d1f", meaning: mix("#1d1d1f", onWhite, 0.6), stroke: null, shadow: true };
    default:
      return { bg: "#ffffff", word: "#141414", meaning: mix("#141414", onWhite, 0.75), stroke: null, shadow: true };
  }
}

/** Draw the row with its top-left at (left, top). */
export function drawWordRow(ctx: Ctx, scene: WordRowScene, layout: WordRowLayout, line: ReelLine, left: number, top: number, songMs: number, alpha: number, u: number): void {
  const { wordRow, text } = scene.spec;
  const colours = rowColours(scene.spec);
  const face = fontById(text.font);
  const tface = fontById(text.translationFont);
  const timings = wordTimings(line.text, line.startMs, Math.max(line.endMs, line.startMs + 200));
  let current = -1;
  for (let i = 0; i < timings.length; i += 1) if (songMs + 40 >= timings[i].startMs) current = i;
  ctx.save();
  layout.cards.forEach((card, order) => {
    let p: number;
    if (wordRow.reveal === "sung") {
      const at = timings[Math.min(card.index, timings.length - 1)]?.startMs ?? line.startMs;
      p = clamp((songMs - at + 60) / 240, 0, 1);
    } else if (wordRow.reveal === "stagger") p = clamp((songMs - line.startMs - order * 130) / 260, 0, 1);
    else p = clamp((songMs - line.startMs) / 260, 0, 1);
    if (p <= 0) return;
    const scale = easeBack(p, 1.8);
    const cx = left + card.x + card.w / 2;
    const cy = top + card.y + card.h / 2;
    const live = wordRow.reveal === "sung" && card.index === current && songMs < line.endMs;
    ctx.save();
    ctx.globalAlpha = alpha * clamp(p * 1.6, 0, 1);
    ctx.translate(cx, cy - (live ? u * 0.8 : 0));
    ctx.scale(scale, scale);
    const x = -card.w / 2;
    const y = -card.h / 2;
    const r = Math.min(card.h * 0.32, u * 3);
    if (colours.shadow) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
      ctx.shadowBlur = u * 2;
      ctx.shadowOffsetY = u * 0.6;
    }
    if (wordRow.style === "sticker") {
      fillRound(ctx, x + u * 0.6, y + u * 0.6, card.w, card.h, r, "#111111");
      noShadow(ctx);
    }
    fillRound(ctx, x, y, card.w, card.h, r, live && wordRow.style !== "accent" ? mix(colours.bg.startsWith("#") ? colours.bg : "#ffffff", text.accent, 0.18) : colours.bg);
    noShadow(ctx);
    if (colours.stroke || live) {
      ctx.strokeStyle = live ? text.accent : (colours.stroke as string);
      ctx.lineWidth = Math.max(1.5, u * (live ? 0.6 : 0.35));
      roundRect(ctx, x, y, card.w, card.h, r);
      ctx.stroke();
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = cssFont(face, face.bold, layout.wordSize);
    ctx.direction = isRtl(card.word) ? "rtl" : "ltr";
    ctx.fillStyle = colours.word;
    const wordY = card.meaning ? y + card.h * 0.36 : 0;
    ctx.fillText(card.word, 0, wordY);
    if (card.meaning) {
      ctx.font = cssFont(tface, tface.regular, layout.meaningSize);
      ctx.direction = isRtl(card.meaning) ? "rtl" : "ltr";
      ctx.fillStyle = colours.meaning;
      ctx.fillText(card.meaning, 0, y + card.h * 0.7);
    }
    ctx.restore();
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Invite card                                                         */
/* ------------------------------------------------------------------ */

export interface InviteScene {
  spec: ReelSpec;
  width: number;
  height: number;
  media: { cover: Sized | null; logo: Sized | null };
}

interface PartMotion {
  alpha: number;
  dx: number;
  dy: number;
  scale: number;
  blur: number;
  /** Visible share of the letters (typewriter). */
  chars: number;
}

export function partMotion(anim: ReelInviteAnim, p: number, g: Geo): PartMotion {
  const base: PartMotion = { alpha: 1, dx: 0, dy: 0, scale: 1, blur: 0, chars: 1 };
  if (anim === "none") return base;
  const e = easeOut(p);
  switch (anim) {
    case "fade":
      return { ...base, alpha: p };
    case "rise":
      return { ...base, alpha: p, dy: (1 - e) * g.u * 9 };
    case "drop":
      return { ...base, alpha: p, dy: -(1 - e) * g.u * 11 };
    case "pop":
      return { ...base, alpha: clamp(p * 2, 0, 1), scale: Math.max(0.01, easeBack(p, 2.2)) };
    case "zoom":
      return { ...base, alpha: p, scale: 0.55 + 0.45 * e };
    case "slide":
      return { ...base, alpha: p, dx: (1 - e) * g.W * 0.35 };
    case "bounce":
      return { ...base, alpha: clamp(p * 3, 0, 1), dy: -(1 - easeBounce(p)) * g.u * 16 };
    case "blur":
      return { ...base, alpha: p, blur: (1 - p) * g.u * 2.2 };
    case "typewriter":
      return { ...base, chars: p };
  }
  return base;
}

interface StoreInfo {
  fa: string;
  en: string;
  color: string;
}

const STORES: Record<ReelStoreId, StoreInfo> = {
  bazaar: { fa: "کافه‌بازار", en: "Cafe Bazaar", color: "#29b34a" },
  myket: { fa: "مایکت", en: "Myket", color: "#2e5bff" },
  "google-play": { fa: "گوگل‌پلی", en: "Google Play", color: "#ffffff" },
  "app-store": { fa: "اپ‌استور", en: "App Store", color: "#1689ff" },
  web: { fa: "وب‌سایت", en: "Website", color: "#0090ff" },
};

/** A store icon (simple flat marks, not the stores' official artwork) in a square of side `s`. */
function storeIcon(ctx: Ctx, store: ReelStoreId, x: number, y: number, s: number): void {
  const info = STORES[store];
  const r = s * 0.24;
  ctx.save();
  fillRound(ctx, x, y, s, s, r, store === "google-play" ? "#ffffff" : info.color);
  const cx = x + s / 2;
  const cy = y + s / 2;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (store) {
    case "bazaar": {
      // A shopping bag.
      fillRound(ctx, cx - s * 0.26, cy - s * 0.1, s * 0.52, s * 0.38, s * 0.07, "#ffffff");
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.1, s * 0.14, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.08, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "myket": {
      ctx.lineWidth = s * 0.1;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.24, cy + s * 0.2);
      ctx.lineTo(cx - s * 0.24, cy - s * 0.18);
      ctx.lineTo(cx, cy + s * 0.06);
      ctx.lineTo(cx + s * 0.24, cy - s * 0.18);
      ctx.lineTo(cx + s * 0.24, cy + s * 0.2);
      ctx.stroke();
      break;
    }
    case "google-play": {
      const colours = ["#34a853", "#fbbc04", "#ea4335", "#4285f4"];
      const ax = cx - s * 0.2;
      const top = cy - s * 0.27;
      const bottom = cy + s * 0.27;
      const tip = cx + s * 0.27;
      const mid = cx + s * 0.02;
      const tri = (points: number[][], colour: string): void => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (const point of points.slice(1)) ctx.lineTo(point[0], point[1]);
        ctx.closePath();
        ctx.fill();
      };
      tri([[ax, top], [mid, cy], [ax, bottom]], colours[3]);
      tri([[ax, top], [tip - s * 0.08, cy - s * 0.09], [mid, cy]], colours[0]);
      tri([[ax, bottom], [mid, cy], [tip - s * 0.08, cy + s * 0.09]], colours[2]);
      tri([[mid, cy], [tip - s * 0.08, cy - s * 0.09], [tip, cy], [tip - s * 0.08, cy + s * 0.09]], colours[1]);
      break;
    }
    case "app-store": {
      ctx.lineWidth = s * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.2, cy + s * 0.24);
      ctx.lineTo(cx + s * 0.06, cy - s * 0.24);
      ctx.moveTo(cx + s * 0.2, cy + s * 0.24);
      ctx.lineTo(cx - s * 0.06, cy - s * 0.24);
      ctx.moveTo(cx - s * 0.27, cy + s * 0.08);
      ctx.lineTo(cx + s * 0.27, cy + s * 0.08);
      ctx.stroke();
      break;
    }
    case "web": {
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.27, 0, Math.PI * 2);
      ctx.moveTo(cx - s * 0.27, cy);
      ctx.lineTo(cx + s * 0.27, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, s * 0.12, s * 0.27, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function storeBadgeWidth(ctx: Ctx, store: ReelStoreId, h: number, persian: boolean): number {
  const info = STORES[store];
  const face = fontById("estedad");
  ctx.font = cssFont(face, 800, h * 0.34);
  const name = ctx.measureText(persian ? info.fa : info.en).width;
  ctx.font = cssFont(face, 500, h * 0.2);
  const small = ctx.measureText(persian ? "دریافت از" : "GET IT ON").width;
  return h * 0.95 + Math.max(name, small) + h * 0.35;
}

function storeBadge(ctx: Ctx, store: ReelStoreId, x: number, y: number, h: number, persian: boolean): number {
  const info = STORES[store];
  const w = storeBadgeWidth(ctx, store, h, persian);
  fillRound(ctx, x, y, w, h, h * 0.22, "#0b0b0b");
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = Math.max(1, h * 0.025);
  roundRect(ctx, x, y, w, h, h * 0.22);
  ctx.stroke();
  const s = h * 0.62;
  const iconX = persian ? x + w - h * 0.19 - s : x + h * 0.19;
  storeIcon(ctx, store, iconX, y + (h - s) / 2, s);
  const face = fontById("estedad");
  const tx = persian ? iconX - h * 0.16 : iconX + s + h * 0.16;
  ctx.textAlign = persian ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.direction = persian ? "rtl" : "ltr";
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  ctx.font = cssFont(face, 500, h * 0.2);
  ctx.fillText(persian ? "دریافت از" : "GET IT ON", tx, y + h * 0.32);
  ctx.fillStyle = "#ffffff";
  ctx.font = cssFont(face, 800, h * 0.34);
  ctx.fillText(persian ? info.fa : info.en, tx, y + h * 0.66);
  return w;
}

interface StoreLayout {
  rows: { stores: ReelStoreId[]; width: number }[];
  h: number;
  gap: number;
  height: number;
}

function layoutStores(ctx: Ctx, spec: ReelSpec, g: Geo, maxW: number, persian: boolean): StoreLayout | null {
  const { invite } = spec;
  if (invite.stores.length === 0) return null;
  const icon = invite.storeStyle === "icon";
  const h = g.u * (icon ? 11 : 9.5) * invite.storeSize;
  const gap = g.u * 2.2;
  const rows: { stores: ReelStoreId[]; width: number }[] = [{ stores: [], width: 0 }];
  for (const store of invite.stores) {
    const w = icon ? h : storeBadgeWidth(ctx, store, h, persian);
    const row = rows[rows.length - 1];
    if (row.stores.length && row.width + gap + w > maxW) rows.push({ stores: [store], width: w });
    else {
      row.width += (row.stores.length ? gap : 0) + w;
      row.stores.push(store);
    }
  }
  return { rows, h, gap, height: rows.length * h + (rows.length - 1) * gap };
}

function paragraphs(value: string, maxW: number, measure: (value: string) => number): string[] {
  return value
    .split("\n")
    .map((row) => row.trim())
    .flatMap((row) => (row ? wrapText(row, maxW, measure) : []));
}

/** Local time of the invite card (0 = it starts), or null while it is not on screen. */
export function inviteClock(spec: ReelSpec, tMs: number): number | null {
  if (!spec.brand.ctaEnabled) return null;
  const start = Math.max(0, clipDuration(spec) - spec.brand.ctaMs);
  return tMs < start ? null : tMs - start;
}

export interface InviteHelpers {
  vars: Parameters<typeof fillReelText>[1];
  drawMark: (cx: number, cy: number, size: number) => void;
}

/** The full-page and card styles (the bottom pill keeps its own compact layout). */
export function drawInvitePage(ctx: Ctx, scene: InviteScene, g: Geo, tMs: number, alpha: number, help: InviteHelpers): void {
  const local = inviteClock(scene.spec, tMs);
  if (local === null || alpha <= 0) return;
  const { brand, invite, text } = scene.spec;
  const card = brand.ctaStyle === "card";
  const title = fillReelText(brand.ctaTitle, help.vars).trim();
  const subtitle = fillReelText(brand.ctaSubtitle, help.vars).trim();
  const button = fillReelText(brand.ctaButton.trim(), help.vars);
  const persian = isRtl(`${title}${subtitle}${button}`);
  const face = fontById(text.font);
  const maxW = (g.right - g.left) * (card ? 0.8 : 0.92);
  ctx.save();
  // Background.
  ctx.globalAlpha = alpha;
  switch (invite.background) {
    case "blur": {
      const canvas = (ctx as { canvas?: CanvasImageSource }).canvas;
      if (canvas) {
        ctx.save();
        ctx.filter = `blur(${(g.u * 2.4).toFixed(1)}px)`;
        ctx.drawImage(canvas, 0, 0, g.W, g.H);
        ctx.restore();
      }
      ctx.fillStyle = rgba(invite.bgColor, invite.bgOpacity * 0.45);
      ctx.fillRect(0, 0, g.W, g.H);
      break;
    }
    case "color":
      ctx.fillStyle = rgba(invite.bgColor, invite.bgOpacity);
      ctx.fillRect(0, 0, g.W, g.H);
      break;
    case "brand": {
      ctx.fillStyle = rgba(invite.bgColor, invite.bgOpacity);
      ctx.fillRect(0, 0, g.W, g.H);
      // Soft rings spreading from the middle, slowly.
      ctx.strokeStyle = rgba(inkOn(invite.bgColor), 0.07);
      ctx.lineWidth = g.u * 2.4;
      const grow = (local / 1000) * g.u * 6;
      for (let ring = 0; ring < 9; ring += 1) {
        const r = ((ring * g.u * 16 + grow) % (g.u * 150)) + g.u * 8;
        ctx.beginPath();
        ctx.arc(g.W / 2, g.H / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case "cover":
      if (scene.media.cover) drawCover(ctx, scene.media.cover, { x: 0, y: 0, w: g.W, h: g.H }, 1.08 + (local / 1000) * 0.01);
      ctx.fillStyle = rgba(invite.bgColor === "#ffffff" ? "#000000" : invite.bgColor, invite.bgOpacity * 0.7);
      ctx.fillRect(0, 0, g.W, g.H);
      break;
    default:
      ctx.fillStyle = `rgba(0, 0, 0, ${(invite.bgOpacity * 0.85).toFixed(3)})`;
      ctx.fillRect(0, 0, g.W, g.H);
  }
  // Measure the parts.
  const markSize = g.u * (card ? 15 : 20) * invite.markSize;
  const titleSize = g.u * (card ? 6.6 : 8.6) * invite.titleSize;
  const subSize = g.u * (card ? 3.8 : 4.4) * invite.subtitleSize;
  const titleRows = title ? paragraphs(title, maxW, measureWith(ctx, cssFont(face, face.bold, titleSize))) : [];
  const subRows = subtitle ? paragraphs(subtitle, maxW, measureWith(ctx, cssFont(face, face.regular, subSize))) : [];
  const btnSize = g.u * 4 * invite.buttonSize;
  const stores = layoutStores(ctx, scene.spec, g, maxW, persian);
  const gap = g.u * 4;
  const heights = {
    mark: markSize > 0 ? markSize : 0,
    title: titleRows.length * titleSize * 1.28,
    subtitle: subRows.length * subSize * 1.5,
    button: button ? btnSize * 2.3 : 0,
    stores: stores?.height ?? 0,
  };
  const parts = (["mark", "title", "subtitle", "button", "stores"] as const).filter((part) => heights[part] > 0);
  const contentH = parts.reduce((sum, part) => sum + heights[part], 0) + gap * Math.max(0, parts.length - 1);
  const pad = g.u * 6;
  let top: number;
  if (invite.align === "top") top = g.top + (card ? pad : g.u * 4);
  else if (invite.align === "bottom") top = g.bottom - contentH - (card ? pad : g.u * 4);
  else top = (g.top + g.bottom) / 2 - contentH / 2;
  const cx = g.W / 2;
  const fg = card ? "#141414" : invite.textColor;
  if (card) {
    const p = easeBack(clamp(local / 450, 0, 1), 1.4);
    ctx.save();
    ctx.translate(cx, top + contentH / 2);
    ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
    ctx.translate(-cx, -(top + contentH / 2));
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = g.u * 4;
    fillRound(ctx, g.left, top - pad, g.right - g.left, contentH + pad * 2, g.u * 5, "#ffffff");
    ctx.restore();
  }
  let y = top;
  parts.forEach((part, order) => {
    const p = clamp((local - order * invite.staggerMs) / 480, 0, 1);
    const motion = partMotion(invite.anim[part], p, g);
    const h = heights[part];
    const partTop = y;
    y += h + gap;
    if (motion.alpha <= 0.001 || motion.chars <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha * motion.alpha;
    const cy = partTop + h / 2;
    ctx.translate(cx + motion.dx, cy + motion.dy);
    ctx.scale(motion.scale, motion.scale);
    ctx.translate(-cx, -cy);
    if (motion.blur > 0.3) ctx.filter = `blur(${motion.blur.toFixed(1)}px)`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const typed = (rows: string[]): string[] => {
      if (motion.chars >= 1) return rows;
      let budget = Math.floor(rows.join("").length * motion.chars);
      return rows.map((row) => {
        const take = row.slice(0, Math.max(0, budget));
        budget -= row.length;
        return take;
      });
    };
    switch (part) {
      case "mark":
        help.drawMark(cx, cy, markSize);
        break;
      case "title": {
        ctx.font = cssFont(face, face.bold, titleSize);
        ctx.fillStyle = fg;
        let ry = partTop;
        for (const row of typed(titleRows)) {
          ctx.direction = isRtl(row) ? "rtl" : "ltr";
          ctx.fillText(row, cx, ry + titleSize * 0.64);
          ry += titleSize * 1.28;
        }
        break;
      }
      case "subtitle": {
        ctx.font = cssFont(face, face.regular, subSize);
        ctx.fillStyle = card ? "#555555" : rgba(fg, 0.9);
        let ry = partTop;
        for (const row of typed(subRows)) {
          ctx.direction = isRtl(row) ? "rtl" : "ltr";
          ctx.fillText(row, cx, ry + subSize * 0.75);
          ry += subSize * 1.5;
        }
        break;
      }
      case "button": {
        const bface = fontById("estedad");
        ctx.font = cssFont(bface, 800, btnSize);
        ctx.direction = isRtl(button) ? "rtl" : "ltr";
        const shown = typed([button])[0];
        const w = ctx.measureText(button).width + btnSize * 2.6;
        const bh = btnSize * 2.3;
        const pulse = 1 + Math.max(0, Math.sin(local / 260)) * 0.03 * (p >= 1 ? 1 : 0);
        ctx.translate(cx, cy);
        ctx.scale(pulse, pulse);
        ctx.translate(-cx, -cy);
        ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
        ctx.shadowBlur = g.u * 2;
        ctx.shadowOffsetY = g.u * 0.6;
        const fill = invite.background === "brand" && invite.bgColor.toLowerCase() === text.accent.toLowerCase() ? "#ffffff" : text.accent;
        fillRound(ctx, cx - w / 2, partTop, w, bh, bh / 2, fill);
        noShadow(ctx);
        ctx.fillStyle = inkOn(fill) === "#ffffff" ? "#ffffff" : fill === "#ffffff" ? invite.bgColor : "#111111";
        ctx.fillText(shown, cx, partTop + bh / 2);
        break;
      }
      case "stores": {
        if (!stores) break;
        let ry = partTop;
        for (const row of stores.rows) {
          let rx = cx - row.width / 2;
          for (const store of row.stores) {
            if (scene.spec.invite.storeStyle === "icon") {
              ctx.save();
              ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
              ctx.shadowBlur = g.u * 1.5;
              storeIcon(ctx, store, rx, ry, stores.h);
              ctx.restore();
              rx += stores.h + stores.gap;
            } else rx += storeBadge(ctx, store, rx, ry, stores.h, persian) + stores.gap;
          }
          ry += stores.h + stores.gap;
        }
        break;
      }
    }
    ctx.restore();
  });
  ctx.restore();
}
