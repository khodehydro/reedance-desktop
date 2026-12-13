import { fontById, formatById, type ReelFont } from "@shared/reels";
import type { ReeviewCard, ReeviewLine } from "@shared/reeview";
import {
  faDigits,
  rvChipTimes,
  rvHookAlpha,
  rvLineAt,
  rvLinesInRange,
  rvOutroAlpha,
  rvSentenceSpans,
  rvTimeline,
  rvVisibleChips,
  shapeRatio,
  type RvChipTime,
  type RvReelSpec,
  type RvTimeline,
} from "@shared/reeviewReels";

/**
 * ReeView reel compositor (1.0.54): draws one frame of a reel made from a
 * film card. Everything is laid out in the 1080-px design space of the
 * Android lyric-line story (`drawLyricPoster`) and scaled (`k`) to the output,
 * so the preview, the PNG still and every exported frame are identical.
 *
 * Templates: poster (the share card: mascot + wordmark, a rounded card with
 * the scene on top, the sentence, its meaning, the words one by one at the
 * bottom of the card, a footer, then the tagline and the Bazaar capsule),
 * focus (one big word at a time), minimal, split (scene on top, a bottom
 * sheet under it) and cinema (full-screen scene, glass chips).
 */

export interface Sized {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface RvBrandMedia {
  /** The app header's mascot (colour). */
  mascot: Sized | null;
  /** One-colour mascot (tinted). */
  mono: Sized | null;
  /** The Bazaar bag (tinted). */
  bazaar: Sized | null;
}

export interface RvScene {
  spec: RvReelSpec;
  width: number;
  height: number;
  card: ReeviewCard;
  /** Sentences inside the reel's part of the card. */
  lines: ReeviewLine[];
  timeline: RvTimeline;
  /** Lexeme ids of the card's vocabulary (strong chips, the "vocab" mode). */
  vocab: ReadonlySet<string>;
  /** Speaker id → the name shown over a sentence. */
  speakers: ReadonlyMap<string, string>;
  filmTitle: string;
  /** 1-based position of the card in the film, and the card count. */
  sceneIndex: number;
  sceneCount: number;
  media: RvBrandMedia;
}

export function buildRvScene(input: {
  spec: RvReelSpec;
  width: number;
  height: number;
  card: ReeviewCard;
  cards: readonly Pick<ReeviewCard, "id">[];
  speakers: readonly { id: string; name: string }[];
  filmTitle: string;
  media: RvBrandMedia;
}): RvScene {
  const timeline = rvTimeline(input.spec, input.card);
  const vocab = new Set<string>();
  for (const word of input.card.vocabulary ?? []) if (word.lexemeId) vocab.add(word.lexemeId);
  return {
    spec: input.spec,
    width: input.width,
    height: input.height,
    card: input.card,
    lines: rvLinesInRange(input.card, timeline),
    timeline,
    vocab,
    speakers: new Map(input.speakers.map((speaker) => [speaker.id, speaker.name])),
    filmTitle: input.filmTitle,
    sceneIndex: Math.max(1, input.cards.findIndex((item) => item.id === input.card.id) + 1),
    sceneCount: Math.max(1, input.cards.length),
    media: input.media,
  };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const easeOut = (p: number): number => 1 - (1 - p) ** 3;
const easeBack = (p: number): number => {
  const c = 1.70158;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
};
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const isRtl = (value: string): boolean => RTL.test(value);

function rgba(hex: string, alpha: number): string {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#000000";
  const r = parseInt(value.slice(1, 3), 16);
  const g = parseInt(value.slice(3, 5), 16);
  const b = parseInt(value.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function luminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0;
  const channel = (offset: number): number => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

interface Inks {
  ink: string;
  muted: string;
  faint: string;
  hair: string;
  /** True when the inks are light (dark surface or the picture). */
  light: boolean;
}

/** The Android poster's text colours on a light card, white ones on a dark surface. */
function inksOn(surface: string): Inks {
  return luminance(surface) > 0.35
    ? { ink: "#111418", muted: "#4A5261", faint: "#7C8494", hair: "rgba(17, 20, 24, 0.12)", light: false }
    : { ink: "#ffffff", muted: "rgba(255, 255, 255, 0.84)", faint: "rgba(255, 255, 255, 0.64)", hair: "rgba(255, 255, 255, 0.2)", light: true };
}

const GLASS: Inks = { ink: "#ffffff", muted: "rgba(255, 255, 255, 0.88)", faint: "rgba(255, 255, 255, 0.7)", hair: "rgba(255, 255, 255, 0.22)", light: true };

function css(face: ReelFont, weight: number, px: number): string {
  return `${weight} ${Math.max(1, px).toFixed(1)}px ${face.family}`;
}

/** Rounded rectangle path with its own radius per corner: [top-left, top-right, bottom-right, bottom-left]. */
function roundPath(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number | [number, number, number, number]): void {
  const [tl, tr, br, bl] = (typeof radius === "number" ? [radius, radius, radius, radius] : radius).map((r) => clamp(r, 0, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

/** Cover-fit `media` into the box with zoom and a focus point (-1..1 on each axis). */
function drawCropped(ctx: Ctx, media: Sized, x: number, y: number, w: number, h: number, zoom: number, fx: number, fy: number): void {
  if (media.width <= 0 || media.height <= 0) return;
  const scale = Math.max(w / media.width, h / media.height) * Math.max(1, zoom);
  const dw = media.width * scale;
  const dh = media.height * scale;
  const dx = x - (dw - w) * ((clamp(fx, -1, 1) + 1) / 2);
  const dy = y - (dh - h) * ((clamp(fy, -1, 1) + 1) / 2);
  ctx.drawImage(media.source, dx, dy, dw, dh);
}

function drawContained(ctx: Ctx, media: Sized, x: number, y: number, w: number, h: number): void {
  if (media.width <= 0 || media.height <= 0) return;
  const scale = Math.min(w / media.width, h / media.height);
  const dw = media.width * scale;
  const dh = media.height * scale;
  ctx.drawImage(media.source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

const tintCache = new WeakMap<object, Map<string, Sized>>();

/** A one-colour mark (the image's alpha filled with `color`), cached per colour. */
function tinted(media: Sized, color: string): Sized {
  const key = media.source as unknown as object;
  let byColor = tintCache.get(key);
  if (!byColor) {
    byColor = new Map();
    tintCache.set(key, byColor);
  }
  const hit = byColor.get(color);
  if (hit) return hit;
  if (typeof document === "undefined") return media;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, media.width);
  canvas.height = Math.max(1, media.height);
  const context = canvas.getContext("2d");
  if (!context) return media;
  context.drawImage(media.source, 0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const out: Sized = { source: canvas, width: canvas.width, height: canvas.height };
  byColor.set(color, out);
  return out;
}

function drawMark(ctx: Ctx, media: Sized | null, color: string | null, x: number, y: number, w: number, h: number): void {
  if (!media) return;
  drawContained(ctx, color ? tinted(media, color) : media, x, y, w, h);
}

/** Text at a centre point, with the right direction for Persian. */
function centered(ctx: Ctx, value: string, cx: number, cy: number): void {
  ctx.direction = isRtl(value) ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(value, cx, cy);
}

/** Size at which `value` fits one line (≤ `max`, ≥ `min`), like the poster's `singleLineSize`. */
function oneLineSize(ctx: Ctx, value: string, face: ReelFont, weight: number, max: number, min: number, width: number): number {
  ctx.font = css(face, weight, max);
  const measured = ctx.measureText(value).width;
  return measured <= width || measured <= 0 ? max : Math.max(min, ((max * width) / measured) * 0.98);
}

function ellipsize(ctx: Ctx, value: string, width: number): string {
  if (ctx.measureText(value).width <= width) return value;
  let text = value;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > width) text = text.slice(0, -1);
  return `${text.trimEnd()}…`;
}

function wrapWords(ctx: Ctx, value: string, width: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(next).width > width) {
      rows.push(row);
      row = word;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}

const shadeCache = new Map<string, Sized | null>();

/** A 1-px-wide ramp of black rows (0 → `alpha`, eased), drawn once and stretched with smoothing. */
function shadeRamp(alpha: number): Sized | null {
  const key = alpha.toFixed(3);
  if (shadeCache.has(key)) return shadeCache.get(key) ?? null;
  let out: Sized | null = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
      for (let row = 0; row < 256; row += 1) {
        const p = (row + 0.5) / 256;
        context.fillStyle = `rgba(0, 0, 0, ${(alpha * p * p).toFixed(4)})`;
        context.fillRect(0, row, 1, 1);
      }
      out = { source: canvas, width: 1, height: 256 };
    }
  }
  shadeCache.set(key, out);
  return out;
}

/** Soft darkening from transparent to `alpha`, downward (or upward), without a shader. */
function scrim(ctx: Ctx, x: number, y: number, w: number, h: number, alpha: number, downward = true): void {
  const ramp = shadeRamp(alpha);
  if (!ramp || h <= 0) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (downward) ctx.drawImage(ramp.source, x, y, w, h);
  else {
    ctx.translate(0, y + h);
    ctx.scale(1, -1);
    ctx.drawImage(ramp.source, x, 0, w, h);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Sizes in the 1080 design space                                      */
/* ------------------------------------------------------------------ */

const D = {
  margin: 92,
  headerLogo: 132,
  brandSize: 56,
  headerH: 132 + 92,
  compactHeaderH: 104,
  card: 952,
  side: 56,
  avatar: 68,
  capsule: 88,
  ctaH: 52 + 22 + 88,
  gap: 34,
  chipGap: 14,
};

function chipPad(size: number): number {
  return size * 0.34;
}

function chipHeight(spec: RvReelSpec, size: number): number {
  return chipPad(size) * 2 + size * 1.15 + (spec.tokens.showMeaning ? size * 0.62 * 1.32 + size * 0.06 : 0);
}

/** Natural heights (design px) of the text panel parts. */
function panelParts(
  spec: RvReelSpec,
  withFooter: boolean,
): { top: number; speaker: number; sentence: number; meaning: number; chips: number; footer: number; bottom: number; total: number } {
  const S = spec.text.sentenceSize;
  const M = spec.text.meaningSize;
  const T = spec.tokens.size;
  const speaker = spec.text.showSpeaker ? 46 : 0;
  const sentence = spec.text.maxRows * S * 1.22;
  const meaning = spec.text.showMeaning ? 14 + M * 1.5 : 0;
  const rows = spec.tokens.keep === "single" ? 1 : spec.tokens.maxRows;
  const chips = spec.tokens.mode === "off" ? 0 : 36 + rows * chipHeight(spec, T) + (rows - 1) * D.chipGap;
  const footer = withFooter && spec.brand.footer ? 36 + D.avatar : 0;
  const top = 30;
  const bottom = withFooter && spec.brand.footer ? 44 : 36;
  return { top, speaker, sentence, meaning, chips, footer, bottom, total: top + speaker + sentence + meaning + chips + footer + bottom };
}

/* ------------------------------------------------------------------ */
/* Sentence, meaning and the word chips                                */
/* ------------------------------------------------------------------ */

interface Word {
  text: string;
  token: number | null;
  glue: boolean;
  width: number;
}

function sentenceRows(ctx: Ctx, line: ReeviewLine, face: ReelFont, size: number, width: number): Word[][] {
  ctx.font = css(face, face.bold, size);
  const words: Word[] = [];
  let spaceBefore = true;
  for (const span of rvSentenceSpans(line)) {
    for (const part of span.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        spaceBefore = true;
        continue;
      }
      words.push({ text: part, token: span.token, glue: !spaceBefore && words.length > 0, width: ctx.measureText(part).width });
      spaceBefore = false;
    }
  }
  const space = ctx.measureText(" ").width;
  const rows: Word[][] = [];
  let row: Word[] = [];
  let rowWidth = 0;
  // Glued pieces (a word and its comma) move together.
  const clusters: Word[][] = [];
  for (const word of words) {
    if (word.glue && clusters.length) clusters[clusters.length - 1].push(word);
    else clusters.push([word]);
  }
  for (const cluster of clusters) {
    const w = cluster.reduce((sum, word) => sum + word.width, 0);
    const needed = row.length === 0 ? w : rowWidth + space + w;
    if (row.length > 0 && needed > width) {
      rows.push(row);
      row = [...cluster];
      rowWidth = w;
    } else {
      row.push(...cluster);
      rowWidth = needed;
    }
  }
  if (row.length) rows.push(row);
  return rows;
}

function rowWidthOf(row: readonly Word[], space: number): number {
  return row.reduce((sum, word, index) => sum + word.width + (index > 0 && !word.glue ? space : 0), 0);
}

const sentenceCache = new Map<string, { size: number; rows: Word[][]; space: number }>();

function fitSentence(
  ctx: Ctx,
  line: ReeviewLine,
  face: ReelFont,
  size: number,
  maxRows: number,
  width: number,
): { size: number; rows: Word[][]; space: number } {
  const key = `${line.id}|${line.text}|${face.id}|${size.toFixed(1)}|${maxRows}|${width.toFixed(0)}`;
  const hit = sentenceCache.get(key);
  if (hit) return hit;
  let current = size;
  let rows = sentenceRows(ctx, line, face, current, width);
  const space = (): number => {
    ctx.font = css(face, face.bold, current);
    return ctx.measureText(" ").width;
  };
  while (current > size * 0.42 && (rows.length > maxRows || rows.some((row) => rowWidthOf(row, space()) > width))) {
    current = Math.max(size * 0.42, current - size * 0.05);
    rows = sentenceRows(ctx, line, face, current, width);
  }
  const out = { size: current, rows, space: space() };
  if (sentenceCache.size > 600) sentenceCache.clear();
  sentenceCache.set(key, out);
  return out;
}

interface ChipBox {
  index: number;
  word: string;
  meaning: string;
  vocab: boolean;
  x: number;
  row: number;
  w: number;
}

interface ChipLayout {
  scale: number;
  chipH: number;
  /** Chips with their row (and page = floor(row / maxRows)). */
  chips: ChipBox[];
  rowWidths: number[];
  rtl: boolean;
}

const chipCache = new Map<string, ChipLayout>();

function chipWidth(ctx: Ctx, spec: RvReelSpec, face: ReelFont, faFace: ReelFont, size: number, word: string, meaning: string): number {
  ctx.font = css(face, face.bold, size);
  let w = ctx.measureText(word).width;
  if (spec.tokens.showMeaning && meaning) {
    ctx.font = css(faFace, faFace.regular, size * 0.62);
    w = Math.max(w, ctx.measureText(meaning).width);
  }
  return w + chipPad(size) * 2.4;
}

function layoutChips(ctx: Ctx, scene: RvScene, line: ReeviewLine, times: readonly RvChipTime[], width: number, k: number): ChipLayout {
  const spec = scene.spec;
  const face = fontById(spec.text.font);
  const faFace = fontById(spec.text.faFont);
  const key = [
    line.id,
    line.text,
    width.toFixed(0),
    k.toFixed(4),
    spec.tokens.size,
    spec.tokens.showMeaning,
    face.id,
    faFace.id,
    spec.tokens.mode,
    spec.tokens.maxRows,
    times.length,
  ].join("|");
  const hit = chipCache.get(key);
  if (hit) return hit;
  const items = times.map(({ index }) => {
    const token = line.tokens[index];
    return { index, word: token.surface.trim(), meaning: token.translationFa.trim(), vocab: !!token.lexemeId && scene.vocab.has(token.lexemeId) };
  });
  const gap = D.chipGap * k;
  let scale = 1;
  let chips: ChipBox[] = [];
  let rowWidths: number[] = [];
  for (;;) {
    const size = spec.tokens.size * k * scale;
    chips = [];
    rowWidths = [];
    let row = 0;
    let x = 0;
    for (const item of items) {
      const w = Math.min(width, chipWidth(ctx, spec, face, faFace, size, item.word, item.meaning));
      if (x > 0 && x + w > width) {
        rowWidths[row] = x - gap;
        row += 1;
        x = 0;
      }
      chips.push({ ...item, x, row, w });
      x += w + gap;
    }
    rowWidths[row] = Math.max(0, x - gap);
    if (row + 1 <= spec.tokens.maxRows || scale <= 0.62) break;
    scale = Math.max(0.62, scale - 0.06);
  }
  const out: ChipLayout = { scale, chipH: chipHeight(spec, spec.tokens.size * k * scale), chips, rowWidths, rtl: isRtl(line.text) };
  if (chipCache.size > 600) chipCache.clear();
  chipCache.set(key, out);
  return out;
}

interface ChipLook {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  word: string;
  meaning: string;
}

function chipLook(scene: RvScene, inks: Inks, vocab: boolean, glass: boolean): ChipLook {
  const { spec } = scene;
  const badge = spec.palette.badge;
  const onBadge = luminance(badge) > 0.45 ? "#111418" : "#ffffff";
  const strong = (): ChipLook => ({
    fill: badge,
    stroke: null,
    strokeWidth: 0,
    word: onBadge,
    meaning: rgba(onBadge === "#ffffff" ? "#ffffff" : "#111418", 0.86),
  });
  const style = glass ? "glass" : spec.tokens.style;
  const highlight = vocab && spec.tokens.highlightVocab;
  switch (style) {
    case "solid":
      return highlight
        ? { ...strong(), stroke: rgba(badge, 0.45), strokeWidth: 3 }
        : { fill: rgba(badge, 0.86), stroke: null, strokeWidth: 0, word: onBadge, meaning: rgba(onBadge === "#ffffff" ? "#ffffff" : "#111418", 0.82) };
    case "outline":
      return highlight
        ? { fill: rgba(badge, 0.1), stroke: badge, strokeWidth: 3.5, word: inks.light ? "#ffffff" : badge, meaning: inks.muted }
        : { fill: null, stroke: inks.light ? "rgba(255, 255, 255, 0.5)" : rgba(badge, 0.5), strokeWidth: 2.5, word: inks.ink, meaning: inks.muted };
    case "glass":
      return highlight
        ? {
            fill: rgba(badge, 0.88),
            stroke: "rgba(255, 255, 255, 0.35)",
            strokeWidth: 2,
            word: onBadge,
            meaning: rgba(onBadge === "#ffffff" ? "#ffffff" : "#111418", 0.86),
          }
        : { fill: "rgba(10, 12, 18, 0.5)", stroke: "rgba(255, 255, 255, 0.24)", strokeWidth: 2, word: "#ffffff", meaning: "rgba(255, 255, 255, 0.84)" };
    default:
      return highlight
        ? strong()
        : { fill: inks.light ? "rgba(255, 255, 255, 0.14)" : rgba(badge, 0.11), stroke: null, strokeWidth: 0, word: inks.ink, meaning: inks.muted };
  }
}

function drawChip(
  ctx: Ctx,
  scene: RvScene,
  inks: Inks,
  glass: boolean,
  chip: { word: string; meaning: string; vocab: boolean },
  x: number,
  y: number,
  w: number,
  h: number,
  size: number,
  enter: number,
  k: number,
): void {
  const { spec } = scene;
  const face = fontById(spec.text.font);
  const faFace = fontById(spec.text.faFont);
  const look = chipLook(scene, inks, chip.vocab, glass);
  const p = clamp(enter, 0, 1);
  ctx.save();
  let alpha = p;
  const cx = x + w / 2;
  const cy = y + h / 2;
  if (spec.tokens.animation === "pop") {
    const s = 0.55 + 0.45 * easeBack(p);
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    alpha = clamp(p * 1.6, 0, 1);
  } else if (spec.tokens.animation === "rise") {
    ctx.translate(0, (1 - easeOut(p)) * 34 * k);
    alpha = easeOut(p);
  }
  ctx.globalAlpha *= alpha;
  const radius = Math.min(h / 2, size * 0.62);
  if (look.fill) {
    if (p < 1 || !glass) {
      ctx.shadowColor = glass ? "rgba(0, 0, 0, 0.3)" : "rgba(17, 20, 24, 0.12)";
      ctx.shadowBlur = 16 * k;
      ctx.shadowOffsetY = 4 * k;
    }
    ctx.fillStyle = look.fill;
    roundPath(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }
  if (look.stroke && look.strokeWidth > 0) {
    ctx.strokeStyle = look.stroke;
    ctx.lineWidth = look.strokeWidth * k;
    roundPath(ctx, x, y, w, h, radius);
    ctx.stroke();
  }
  const pad = chipPad(size);
  const inner = w - pad * 2;
  const wordY = y + pad + size * 0.58;
  ctx.fillStyle = look.word;
  const wordSize = oneLineSize(ctx, chip.word, face, face.bold, size, size * 0.5, inner);
  ctx.font = css(face, face.bold, wordSize);
  centered(ctx, chip.word, cx, wordY);
  if (spec.tokens.showMeaning) {
    const meaning = chip.meaning || "—";
    const mSize = oneLineSize(ctx, meaning, faFace, faFace.regular, size * 0.62, size * 0.36, inner);
    ctx.font = css(faFace, faFace.regular, mSize);
    ctx.fillStyle = look.meaning;
    centered(ctx, meaning, cx, wordY + size * 0.58 + size * 0.06 + size * 0.62 * 0.66);
  }
  ctx.restore();
}

/**
 * The text panel of a card / sheet / subtitle block: speaker, the sentence
 * (karaoke-coloured), its Persian meaning, then the elements of the sentence
 * appearing one by one with their meaning, and the footer.
 */
function drawPanel(
  ctx: Ctx,
  scene: RvScene,
  x: number,
  y: number,
  w: number,
  h: number,
  k: number,
  inks: Inks,
  absMs: number,
  options: { glass?: boolean; footer?: boolean; highlight?: string; align?: "center" | "bottom" } = {},
): void {
  const { spec } = scene;
  const face = fontById(spec.text.font);
  const faFace = fontById(spec.text.faFont);
  const parts = panelParts(spec, options.footer ?? false);
  const side = D.side * k;
  const contentW = w - side * 2;
  const cx = x + w / 2;
  const highlight = options.highlight ?? spec.palette.badge;

  // Footer pinned to the bottom; the text block centred in the rest (or sat on the bottom).
  const footerTop = y + h - (parts.footer + parts.bottom) * k;
  const blockH = (parts.speaker + parts.sentence + parts.meaning + parts.chips) * k;
  const areaTop = y + parts.top * k;
  const areaBottom = parts.footer ? footerTop : y + h - parts.bottom * k;
  let cursor = options.align === "bottom" ? areaBottom - blockH : areaTop + Math.max(0, (areaBottom - areaTop - blockH) / 2);

  const state = rvLineAt(scene.lines, absMs);
  const times = state ? chipTimesOf(scene, state.line) : [];
  const visible = state ? rvVisibleChips(times, absMs, spec.tokens.keep) : [];
  const newest = visible.length ? visible[visible.length - 1].index : null;
  // Every chip already reached (also in the one-at-a-time display) counts as read in the sentence.
  const shownTokens = new Set(times.filter((item) => item.atMs <= absMs).map((item) => item.index));
  const timedTokens = new Set(times.map((item) => item.index));
  const lineAlpha = state ? easeOut(state.enter) * (1 - state.exit) : 0;
  const rise = state ? (1 - easeOut(state.enter)) * 18 * k : 0;

  // Speaker
  if (parts.speaker) {
    const name = state ? (scene.speakers.get(state.line.speakerId) ?? "") : "";
    if (name && lineAlpha > 0) {
      ctx.save();
      ctx.globalAlpha *= lineAlpha;
      ctx.font = css(faFace, faFace.bold, 28 * k);
      const label = ellipsize(ctx, name, contentW * 0.7);
      const tw = ctx.measureText(label).width;
      const ph = 40 * k;
      ctx.fillStyle = options.glass ? "rgba(255, 255, 255, 0.16)" : rgba(spec.palette.badge, 0.12);
      roundPath(ctx, cx - tw / 2 - 18 * k, cursor + rise, tw + 36 * k, ph, ph / 2);
      ctx.fill();
      ctx.fillStyle = options.glass ? "#ffffff" : inks.light ? "#ffffff" : spec.palette.badge;
      centered(ctx, label, cx, cursor + rise + ph / 2 + 1 * k);
      ctx.restore();
    }
    cursor += parts.speaker * k;
  }

  // Sentence
  const sentenceTop = cursor;
  const sentenceH = parts.sentence * k;
  if (state) {
    const fit = fitSentence(ctx, state.line, face, spec.text.sentenceSize * k, spec.text.maxRows, contentW);
    const rowH = fit.size * 1.22;
    let rowY = sentenceTop + (sentenceH - rowH * fit.rows.length) / 2 + rowH / 2 + rise;
    const rtl = isRtl(state.line.text);
    ctx.save();
    ctx.globalAlpha *= lineAlpha;
    ctx.font = css(face, face.bold, fit.size);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.direction = "ltr";
    if (options.glass) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = 14 * k;
      ctx.shadowOffsetY = 2 * k;
    }
    for (const row of fit.rows) {
      const total = rowWidthOf(row, fit.space);
      let wx = rtl ? cx + total / 2 : cx - total / 2;
      row.forEach((word, index) => {
        const gapBefore = index > 0 && !word.glue ? fit.space : 0;
        let colour = inks.ink;
        let alpha = 1;
        if (spec.text.karaoke && word.token !== null && spec.tokens.mode !== "off") {
          if (word.token === newest) colour = highlight;
          else if (spec.tokens.mode === "sequence" && timedTokens.has(word.token) && !shownTokens.has(word.token)) alpha = 0.36;
        }
        ctx.fillStyle = colour;
        ctx.globalAlpha = lineAlpha * alpha;
        if (rtl) {
          wx -= gapBefore + word.width;
          ctx.fillText(word.text, wx, rowY);
        } else {
          wx += gapBefore;
          ctx.fillText(word.text, wx, rowY);
          wx += word.width;
        }
      });
      rowY += rowH;
    }
    ctx.restore();
  } else if (scene.card.titleFa) {
    // Between sentences: the scene's title, quietly.
    ctx.save();
    ctx.fillStyle = inks.faint;
    const size = oneLineSize(ctx, scene.card.titleFa, faFace, faFace.bold, spec.text.meaningSize * k, 18 * k, contentW);
    ctx.font = css(faFace, faFace.bold, size);
    centered(ctx, scene.card.titleFa, cx, sentenceTop + sentenceH / 2);
    ctx.restore();
  }
  cursor += sentenceH;

  // Meaning: one line, shrinking; very long ones take two smaller rows.
  if (parts.meaning) {
    const meaning = state?.line.translationFa.trim() ?? "";
    if (meaning && lineAlpha > 0) {
      ctx.save();
      ctx.globalAlpha *= lineAlpha;
      ctx.fillStyle = inks.muted;
      if (options.glass) {
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = 12 * k;
      }
      const M = spec.text.meaningSize * k;
      const area = parts.meaning * k - 14 * k;
      const size = oneLineSize(ctx, meaning, faFace, faFace.regular, M, M * 0.62, contentW);
      ctx.font = css(faFace, faFace.regular, size);
      if (ctx.measureText(meaning).width <= contentW * 1.01) centered(ctx, meaning, cx, cursor + 14 * k + area / 2 + rise);
      else {
        const small = M * 0.56;
        ctx.font = css(faFace, faFace.regular, small);
        const rows = wrapWords(ctx, meaning, contentW).slice(0, 2);
        rows.forEach((row, index) =>
          centered(
            ctx,
            index === 1 && rows.length === 2 ? ellipsize(ctx, row, contentW) : row,
            cx,
            cursor + 14 * k + area / 2 + (index - (rows.length - 1) / 2) * small * 1.3 + rise,
          ),
        );
      }
      ctx.restore();
    }
    cursor += parts.meaning * k;
  }

  // The words, one by one, at the bottom of the card.
  if (parts.chips) {
    const chipsTop = cursor + 36 * k;
    const chipsH = parts.chips * k - 36 * k;
    // A hairline between the sentence and its words.
    ctx.fillStyle = inks.hair;
    ctx.fillRect(cx - contentW * 0.18, cursor + 16 * k, contentW * 0.36, Math.max(1, 2 * k));
    if (state && visible.length) {
      ctx.save();
      ctx.globalAlpha *= 1 - state.exit;
      if (spec.tokens.keep === "single") {
        const item = visible[visible.length - 1];
        const token = state.line.tokens[item.index];
        const chip = { word: token.surface.trim(), meaning: token.translationFa.trim(), vocab: !!token.lexemeId && scene.vocab.has(token.lexemeId) };
        let size = spec.tokens.size * k;
        let cw = chipWidth(ctx, spec, face, faFace, size, chip.word, chip.meaning);
        if (cw > contentW) {
          size *= contentW / cw;
          cw = contentW;
        }
        const ch = chipHeight(spec, size);
        drawChip(ctx, scene, inks, !!options.glass, chip, cx - cw / 2, chipsTop + (chipsH - ch) / 2, cw, ch, size, item.enter, k);
      } else {
        const layout = layoutChips(ctx, scene, state.line, times, contentW, k);
        const rowsPerPage = spec.tokens.maxRows;
        const newestBox = layout.chips.find((chip) => chip.index === newest);
        const page = newestBox ? Math.floor(newestBox.row / rowsPerPage) : 0;
        const enterOf = new Map(visible.map((item) => [item.index, item.enter]));
        const pageRows = layout.rowWidths.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).length;
        const used = pageRows * layout.chipH + Math.max(0, pageRows - 1) * D.chipGap * k;
        const top = chipsTop + Math.max(0, (chipsH - used) / 2);
        const size = spec.tokens.size * k * layout.scale;
        for (const chip of layout.chips) {
          const enter = enterOf.get(chip.index);
          if (enter === undefined || Math.floor(chip.row / rowsPerPage) !== page) continue;
          const rowW = layout.rowWidths[chip.row];
          const left = cx - rowW / 2;
          const cxw = layout.rtl ? left + rowW - chip.x - chip.w : left + chip.x;
          const cy = top + (chip.row - page * rowsPerPage) * (layout.chipH + D.chipGap * k);
          drawChip(ctx, scene, inks, !!options.glass, chip, cxw, cy, chip.w, layout.chipH, size, enter, k);
        }
      }
      ctx.restore();
    }
    cursor += parts.chips * k;
  }

  if (parts.footer) drawFooter(ctx, scene, x, footerTop + 36 * k, w, k, inks);
}

const chipTimeCache = new WeakMap<RvScene, Map<string, RvChipTime[]>>();

function chipTimesOf(scene: RvScene, line: ReeviewLine): RvChipTime[] {
  let byLine = chipTimeCache.get(scene);
  if (!byLine) {
    byLine = new Map();
    chipTimeCache.set(scene, byLine);
  }
  let times = byLine.get(line.id);
  if (!times) {
    times = rvChipTimes(line, scene.spec, scene.vocab);
    byLine.set(line.id, times);
  }
  return times;
}

/** Round mascot avatar, the film title, a hairline and «صحنهٔ N از M» — one centred row, like the poster's artist row. */
function drawFooter(ctx: Ctx, scene: RvScene, x: number, top: number, w: number, k: number, inks: Inks): void {
  const { spec } = scene;
  const faFace = fontById(spec.text.faFont);
  const avatar = D.avatar * k;
  ctx.save();
  ctx.font = css(faFace, faFace.bold, 30 * k);
  const title = ellipsize(ctx, scene.filmTitle || scene.card.titleFa || "ReeView", 320 * k);
  const titleW = ctx.measureText(title).width;
  ctx.font = css(faFace, faFace.regular, 28 * k);
  const label = `صحنهٔ ${faDigits(scene.sceneIndex)} از ${faDigits(scene.sceneCount)}`;
  const labelW = ctx.measureText(label).width;
  const gap = 20 * k;
  const divider = 52 * k;
  const rowW = avatar + gap + titleW + divider + labelW;
  let cursor = x + (w - rowW) / 2;
  const middle = top + avatar / 2;
  ctx.fillStyle = spec.palette.badge;
  ctx.beginPath();
  ctx.arc(cursor + avatar / 2, middle, avatar / 2, 0, Math.PI * 2);
  ctx.fill();
  drawMark(
    ctx,
    scene.media.mono,
    luminance(spec.palette.badge) > 0.45 ? "#111418" : "#ffffff",
    cursor + avatar * 0.18,
    top + avatar * 0.16,
    avatar * 0.64,
    avatar * 0.68,
  );
  cursor += avatar + gap;
  ctx.fillStyle = inks.ink;
  ctx.font = css(faFace, faFace.bold, 30 * k);
  ctx.direction = isRtl(title) ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, cursor + titleW / 2, middle);
  cursor += titleW;
  ctx.fillStyle = inks.hair;
  ctx.fillRect(cursor + divider / 2 - Math.max(1, k), middle - 18 * k, Math.max(1.5, 2 * k), 36 * k);
  cursor += divider;
  ctx.fillStyle = inks.faint;
  ctx.font = css(faFace, faFace.regular, 28 * k);
  centered(ctx, label, cursor + labelW / 2, middle);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Brand pieces                                                        */
/* ------------------------------------------------------------------ */

/** The header: the colour mascot and the wordmark under it (or side by side when `compact`). */
function drawHeader(ctx: Ctx, scene: RvScene, cx: number, top: number, k: number, colour: string, compact: boolean): void {
  const { spec } = scene;
  const faFace = fontById(spec.text.faFont);
  const brand = spec.brand.brandText.trim();
  const mascot = scene.media.mascot;
  ctx.save();
  ctx.fillStyle = colour;
  if (compact) {
    const logoH = 88 * k;
    const logoW = mascot ? (logoH * mascot.width) / mascot.height : 0;
    ctx.font = css(faFace, 700, 50 * k);
    const textW = brand ? ctx.measureText(brand).width : 0;
    const gap = brand && mascot ? 18 * k : 0;
    const total = logoW + gap + textW;
    let x = cx - total / 2;
    if (mascot) ctx.drawImage(mascot.source, x, top + (D.compactHeaderH * k - logoH) / 2, logoW, logoH);
    x += logoW + gap;
    if (brand) {
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(brand, x, top + (D.compactHeaderH * k) / 2 + 2 * k);
    }
  } else {
    const logoH = D.headerLogo * k;
    if (mascot) {
      const logoW = (logoH * mascot.width) / mascot.height;
      ctx.drawImage(mascot.source, cx - logoW / 2, top, logoW, logoH);
    }
    if (brand) {
      ctx.font = css(faFace, 700, D.brandSize * k);
      centered(ctx, brand, cx, top + logoH + 46 * k);
    }
  }
  ctx.restore();
}

/** Tagline over the "get it on Bazaar" capsule; returns nothing, drawn so its bottom sits on `bottom`. */
function drawCta(ctx: Ctx, scene: RvScene, cx: number, bottom: number, k: number, colour: string, withTagline: boolean, maxWidth: number): void {
  const { spec } = scene;
  const faFace = fontById(spec.text.faFont);
  const capsuleH = D.capsule * k;
  const capsuleTop = bottom - capsuleH;
  ctx.save();
  if (withTagline && spec.brand.tagline.trim()) {
    ctx.fillStyle = rgba(colour, 0.9);
    const size = oneLineSize(ctx, spec.brand.tagline, faFace, faFace.bold, 36 * k, 20 * k, maxWidth);
    ctx.font = css(faFace, faFace.bold, size);
    centered(ctx, spec.brand.tagline, cx, capsuleTop - 52 * k);
  }
  const text = spec.brand.ctaText.trim();
  if (text) {
    const bazaar = 40 * k;
    const mascot = 48 * k;
    const gap = 16 * k;
    const pad = 26 * k;
    let size = 34 * k;
    ctx.font = css(faFace, faFace.bold, size);
    let textW = ctx.measureText(text).width;
    const room = maxWidth - (pad * 2 + bazaar + mascot + gap * 2);
    if (textW > room && room > 0) {
      size *= room / textW;
      ctx.font = css(faFace, faFace.bold, size);
      textW = room;
    }
    const capsuleW = pad * 2 + bazaar + mascot + gap * 2 + textW;
    const left = cx - capsuleW / 2;
    const middle = capsuleTop + capsuleH / 2;
    ctx.fillStyle = rgba(colour, 34 / 255);
    roundPath(ctx, left, capsuleTop, capsuleW, capsuleH, capsuleH / 2);
    ctx.fill();
    drawMark(ctx, scene.media.bazaar, colour, left + pad, middle - bazaar / 2, bazaar, bazaar);
    ctx.fillStyle = colour;
    centered(ctx, text, left + pad + bazaar + gap + textW / 2, middle + 1 * k);
    drawMark(ctx, scene.media.mono, colour, left + capsuleW - pad - mascot, middle - mascot / 2, mascot, mascot);
  }
  ctx.restore();
}

/** The film picture into a box (or a placeholder while it loads / when there is none). */
function drawVideoBox(ctx: Ctx, scene: RvScene, video: Sized | null, x: number, y: number, w: number, h: number, k: number): void {
  const { spec } = scene;
  if (video) drawCropped(ctx, video, x, y, w, h, spec.video.zoom, spec.video.focusX, spec.video.focusY);
  else {
    ctx.fillStyle = spec.palette.badge;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    const faFace = fontById(spec.text.faFont);
    const title = scene.card.titleFa || scene.filmTitle;
    if (title) {
      const size = oneLineSize(ctx, title, faFace, faFace.bold, 48 * k, 18 * k, w * 0.8);
      ctx.font = css(faFace, faFace.bold, size);
      centered(ctx, title, x + w / 2, y + h / 2);
    }
  }
  if (spec.video.dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${spec.video.dim})`;
    ctx.fillRect(x, y, w, h);
  }
}

function drawProgress(ctx: Ctx, scene: RvScene, x: number, y: number, w: number, k: number, tMs: number, onPicture: boolean): void {
  if (!scene.spec.brand.progress) return;
  const h = Math.max(3, 8 * k);
  const p = clamp(tMs / Math.max(1, scene.timeline.totalMs), 0, 1);
  ctx.fillStyle = onPicture ? "rgba(255, 255, 255, 0.28)" : rgba(scene.spec.palette.accent, 0.18);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = onPicture ? "#ffffff" : scene.spec.palette.badge;
  ctx.fillRect(x, y, w * p, h);
}

/** The opening headline over the picture. */
function drawHook(ctx: Ctx, scene: RvScene, cx: number, cy: number, maxWidth: number, k: number, alpha: number): void {
  if (alpha <= 0) return;
  const faFace = fontById(scene.spec.text.faFont);
  const text = scene.spec.brand.hook.trim();
  ctx.save();
  ctx.globalAlpha *= alpha;
  const size = 58 * k;
  ctx.font = css(faFace, faFace.bold, size);
  const rows = wrapWords(ctx, text, maxWidth - 64 * k).slice(0, 3);
  const rowH = size * 1.35;
  const boxW = Math.min(maxWidth, Math.max(...rows.map((row) => ctx.measureText(row).width)) + 64 * k);
  const boxH = rows.length * rowH + 40 * k;
  const s = 0.92 + 0.08 * easeOut(alpha);
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = "rgba(10, 12, 18, 0.72)";
  roundPath(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, 28 * k);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  rows.forEach((row, index) => centered(ctx, row, cx, cy - ((rows.length - 1) * rowH) / 2 + index * rowH));
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function areaOf(scene: RvScene): Area {
  const W = scene.width;
  const H = scene.height;
  if (scene.spec.brand.safeArea) {
    const safe = formatById(scene.spec.formatId).safe;
    return { left: W * safe.left, right: W * (1 - safe.right), top: H * safe.top, bottom: H * (1 - safe.bottom) };
  }
  const m = Math.min(W, H) * 0.02;
  return { left: m, right: W - m, top: m, bottom: H - m };
}

/** poster / focus / minimal: the share-card column (portrait) or brand column + card (landscape). */
function drawCardTemplate(ctx: Ctx, scene: RvScene, tMs: number, absMs: number, video: Sized | null): void {
  const { spec } = scene;
  const W = scene.width;
  const H = scene.height;
  const area = areaOf(scene);
  const ratio = shapeRatio(spec.video.shape);
  const parts = panelParts(spec, true);
  const videoH = D.card / ratio;
  const cardH = videoH + parts.total;
  const sheet = spec.templateId !== "minimal";
  const accent = spec.palette.accent;
  const landscape = W > H * 1.2;

  let k: number;
  let cardX: number;
  let cardY: number;
  if (landscape) {
    const columnW = (area.right - area.left) * 0.38;
    const cardArea = { left: area.left + columnW, right: area.right, top: area.top, bottom: area.bottom };
    k = Math.min((cardArea.right - cardArea.left) / (D.card + 120), (cardArea.bottom - cardArea.top) / (cardH + 80));
    cardX = (cardArea.left + cardArea.right) / 2 - (D.card * k) / 2;
    cardY = (cardArea.top + cardArea.bottom) / 2 - (cardH * k) / 2;
    // Brand column: header, tagline and capsule stacked in the middle.
    const bk = Math.min(k * 1.05, columnW / 760);
    const cx = area.left + columnW / 2;
    const stack = (spec.brand.header ? D.headerH : 0) + (spec.brand.cta ? 70 + D.ctaH : 0);
    let top = (area.top + area.bottom) / 2 - (stack * bk) / 2;
    if (spec.brand.header) {
      drawHeader(ctx, scene, cx, top, bk, accent, false);
      top += D.headerH * bk + 70 * bk;
    }
    if (spec.brand.cta) drawCta(ctx, scene, cx, top + D.ctaH * bk, bk, accent, true, columnW * 0.94);
  } else {
    const compact = (area.bottom - area.top) / (area.right - area.left) < 1.5;
    const headerH = spec.brand.header ? (compact ? D.compactHeaderH : D.headerH) : 0;
    const ctaH = spec.brand.cta ? (compact ? D.capsule : D.ctaH) : 0;
    const margin = spec.brand.safeArea ? 24 : compact ? 40 : D.margin * 0.75;
    const natural = margin * 2 + headerH + (headerH ? D.gap : 0) + cardH + 44 + (ctaH ? D.gap + 18 : 0) + ctaH;
    k = Math.min((area.right - area.left) / 1080, (area.bottom - area.top) / natural);
    const cx = (area.left + area.right) / 2;
    const top = area.top + margin * k;
    const bottom = area.bottom - margin * k;
    if (spec.brand.header) drawHeader(ctx, scene, cx, top, k, accent, compact);
    if (spec.brand.cta) drawCta(ctx, scene, cx, bottom, k, accent, !compact, (area.right - area.left) * 0.94);
    // The card centred between the header and the call to action, like the poster.
    const spaceTop = top + (headerH ? headerH + D.gap * 0.5 : 0) * k;
    const spaceBottom = bottom - (ctaH ? ctaH + (compact ? D.gap : 52 + 40) : 0) * k;
    cardX = cx - (D.card * k) / 2;
    cardY = spaceTop + Math.max(0, (spaceBottom - spaceTop - cardH * k) / 2) + (sheet ? 22 * k : 0);
    if (cardY + cardH * k > spaceBottom + 1) cardY = Math.max(area.top, spaceBottom - cardH * k);
  }

  const cardW = D.card * k;
  const radius = spec.video.radius * k;
  const totalH = cardH * k;
  // The second sheet peeking out behind the card (poster geometry: +72, +44, +52, -44).
  if (sheet) {
    ctx.fillStyle = rgba(accent, 70 / 255);
    roundPath(ctx, cardX + 72 * k, cardY + 44 * k, cardW - 20 * k, totalH - 88 * k, radius);
    ctx.fill();
  }
  ctx.save();
  ctx.shadowColor = "rgba(17, 20, 24, 0.16)";
  ctx.shadowBlur = 48 * k;
  ctx.shadowOffsetY = 18 * k;
  ctx.fillStyle = spec.palette.card;
  roundPath(ctx, cardX, cardY, cardW, totalH, radius);
  ctx.fill();
  ctx.restore();

  // Top: the scene, clipped to the card's rounded top corners, with the poster's seam shade.
  const vh = videoH * k;
  ctx.save();
  roundPath(ctx, cardX, cardY, cardW, totalH, radius);
  ctx.clip();
  drawVideoBox(ctx, scene, video, cardX, cardY, cardW, vh, k);
  scrim(ctx, cardX, cardY + vh - 110 * k, cardW, 110 * k, 0.2);
  drawProgress(ctx, scene, cardX, cardY + vh - Math.max(3, 8 * k), cardW, k, tMs, true);
  ctx.restore();
  drawHook(ctx, scene, cardX + cardW / 2, cardY + vh / 2, cardW * 0.9, k, rvHookAlpha(spec, tMs));

  drawPanel(ctx, scene, cardX, cardY + vh, cardW, totalH - vh, k, inksOn(spec.palette.card), absMs, { footer: true });
}

/** split: the scene edge to edge on top, a bottom sheet with the text and the call to action. */
function drawSplitTemplate(ctx: Ctx, scene: RvScene, tMs: number, absMs: number, video: Sized | null): void {
  const { spec } = scene;
  const W = scene.width;
  const H = scene.height;
  const area = areaOf(scene);
  const landscape = W > H * 1.2;
  const k = Math.min(W, H) / 1080;
  const ratio = shapeRatio(spec.video.shape);
  const radius = 56 * k;
  const ctaColour = spec.palette.badge;
  const inks = inksOn(spec.palette.card);
  let sheet: { x: number; y: number; w: number; h: number };
  let pictureBox: { x: number; y: number; w: number; h: number };
  if (landscape) {
    pictureBox = { x: 0, y: 0, w: W * 0.56, h: H };
    sheet = { x: W * 0.56 - radius, y: 0, w: W * 0.44 + radius, h: H };
  } else {
    const vh = Math.min(W / ratio, H * 0.48);
    pictureBox = { x: 0, y: 0, w: W, h: vh + radius };
    sheet = { x: 0, y: vh, w: W, h: H - vh };
  }
  drawVideoBox(ctx, scene, video, pictureBox.x, pictureBox.y, pictureBox.w, pictureBox.h, k);
  scrim(ctx, pictureBox.x, pictureBox.y, pictureBox.w, 200 * k, 0.45, false);
  drawProgress(ctx, scene, 0, 0, landscape ? pictureBox.w : W, k, tMs, true);

  // Header: a translucent pill on the picture.
  if (spec.brand.header) {
    const faFace = fontById(spec.text.faFont);
    const top = Math.max(area.top, 40 * k);
    const left = Math.max(area.left, 40 * k);
    const ph = 76 * k;
    ctx.font = css(faFace, 700, 36 * k);
    const brand = spec.brand.brandText.trim();
    const textW = brand ? ctx.measureText(brand).width : 0;
    const logoW = scene.media.mascot ? (56 * k * scene.media.mascot.width) / scene.media.mascot.height : 0;
    const pw = 28 * k + logoW + (brand ? 14 * k + textW : 0) + 28 * k;
    ctx.fillStyle = "rgba(10, 12, 18, 0.45)";
    roundPath(ctx, left, top, pw, ph, ph / 2);
    ctx.fill();
    if (scene.media.mascot) ctx.drawImage(scene.media.mascot.source, left + 28 * k, top + 10 * k, logoW, 56 * k);
    if (brand) {
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(brand, left + 28 * k + logoW + 14 * k, top + ph / 2 + 2 * k);
    }
  }
  const pictureCenterY = landscape ? H / 2 : (pictureBox.h - radius) / 2;
  drawHook(ctx, scene, pictureBox.x + pictureBox.w / 2, pictureCenterY, pictureBox.w * 0.86, k, rvHookAlpha(spec, tMs));

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
  ctx.shadowBlur = 40 * k;
  ctx.fillStyle = spec.palette.card;
  roundPath(ctx, sheet.x, sheet.y, sheet.w, sheet.h, landscape ? [radius, 0, 0, radius] : [radius, radius, 0, 0]);
  ctx.fill();
  ctx.restore();
  // A grabber like a phone sheet.
  if (!landscape) {
    ctx.fillStyle = inks.hair;
    roundPath(ctx, W / 2 - 40 * k, sheet.y + 18 * k, 80 * k, 8 * k, 4 * k);
    ctx.fill();
  }
  const ctaBlock = spec.brand.cta ? D.ctaH * k + 40 * k : 0;
  const bottomLimit = Math.min(sheet.y + sheet.h, area.bottom);
  const panelX = landscape ? sheet.x + radius * 0.6 : sheet.x;
  const panelW = landscape ? sheet.w - radius * 0.6 : sheet.w;
  const panelTop = sheet.y + 30 * k;
  const panelH = Math.max(10, bottomLimit - ctaBlock - panelTop);
  const natural = panelParts(spec, true).total * k;
  const fit = Math.min(1, panelH / natural, panelW / (1080 * k));
  drawPanel(ctx, scene, panelX + (panelW - panelW * fit) / 2, panelTop, panelW * fit, panelH, k * fit, inks, absMs, { footer: true });
  if (spec.brand.cta) drawCta(ctx, scene, panelX + panelW / 2, bottomLimit - 40 * k, k * Math.min(1, fit * 1.1), ctaColour, true, panelW * 0.92);
}

/** cinema: the scene full screen, the subtitle block and glass chips over it. */
function drawCinemaTemplate(ctx: Ctx, scene: RvScene, tMs: number, absMs: number, video: Sized | null): void {
  const { spec } = scene;
  const W = scene.width;
  const H = scene.height;
  const area = areaOf(scene);
  const k = Math.min(W, H) / 1080;
  drawVideoBox(ctx, scene, video, 0, 0, W, H, k);
  scrim(ctx, 0, H * 0.4, W, H * 0.6, 0.82);
  scrim(ctx, 0, 0, W, H * 0.2, 0.5, false);
  drawProgress(ctx, scene, 0, 0, W, k, tMs, true);
  const faFace = fontById(spec.text.faFont);
  let headerBottom = area.top;
  if (spec.brand.header) {
    const top = Math.max(area.top, 46 * k);
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 18 * k;
    drawHeader(ctx, scene, W / 2, top, k * 0.82, "#ffffff", true);
    ctx.restore();
    headerBottom = top + D.compactHeaderH * k * 0.82;
  }
  if (spec.brand.footer) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 12 * k;
    const label = `${scene.filmTitle} · صحنهٔ ${faDigits(scene.sceneIndex)} از ${faDigits(scene.sceneCount)}`;
    const size = oneLineSize(ctx, label, faFace, faFace.regular, 30 * k, 16 * k, (area.right - area.left) * 0.9);
    ctx.font = css(faFace, faFace.regular, size);
    centered(ctx, label, W / 2, headerBottom + 34 * k);
    ctx.restore();
  }
  drawHook(ctx, scene, W / 2, H * 0.42, Math.min(W * 0.9, 980 * k), k, rvHookAlpha(spec, tMs));
  const ctaH = spec.brand.cta ? D.capsule * k + 30 * k : 0;
  const bottom = (spec.brand.safeArea ? area.bottom : H - 64 * k) - ctaH;
  const panelW = Math.min(area.right - area.left, (W > H ? 1500 : 1000) * k);
  const parts = panelParts(spec, false);
  const panelH = parts.total * k;
  const highlight = luminance(spec.palette.background) > 0.4 ? spec.palette.background : spec.palette.accent;
  drawPanel(ctx, scene, (area.left + area.right) / 2 - panelW / 2, bottom - panelH, panelW, panelH, k, GLASS, absMs, {
    glass: true,
    highlight,
    align: "bottom",
  });
  if (spec.brand.cta) drawCta(ctx, scene, W / 2, bottom + ctaH - 4 * k, k * 0.9, "#ffffff", false, panelW);
}

/** The end card: palette, mascot, title, subtitle and the Bazaar capsule. */
function drawOutro(ctx: Ctx, scene: RvScene, alpha: number): void {
  if (alpha <= 0) return;
  const { spec } = scene;
  const W = scene.width;
  const H = scene.height;
  const k = Math.min(W, H) / 1080;
  const faFace = fontById(spec.text.faFont);
  const accent = spec.palette.accent;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = spec.palette.background;
  ctx.fillRect(0, 0, W, H);
  ctx.translate(0, (1 - easeOut(alpha)) * 60 * k);
  const mascot = scene.media.mascot;
  const logoH = 230 * k;
  const blockH = logoH + 150 * k + 70 * k + (scene.filmTitle ? 60 * k : 0) + (spec.brand.cta ? 140 * k : 0);
  let y = H / 2 - blockH / 2;
  if (mascot) {
    const logoW = (logoH * mascot.width) / mascot.height;
    const s = 0.85 + 0.15 * easeBack(alpha);
    ctx.drawImage(mascot.source, W / 2 - (logoW * s) / 2, y + (logoH - logoH * s) / 2, logoW * s, logoH * s);
  }
  y += logoH + 80 * k;
  ctx.fillStyle = accent;
  if (spec.brand.outroTitle.trim()) {
    const size = oneLineSize(ctx, spec.brand.outroTitle, faFace, 700, 92 * k, 30 * k, W * 0.86);
    ctx.font = css(faFace, 700, size);
    centered(ctx, spec.brand.outroTitle, W / 2, y);
  }
  y += 90 * k;
  if (spec.brand.outroSubtitle.trim()) {
    ctx.fillStyle = rgba(accent, 0.86);
    const size = oneLineSize(ctx, spec.brand.outroSubtitle, faFace, faFace.regular, 44 * k, 20 * k, W * 0.86);
    ctx.font = css(faFace, faFace.regular, size);
    centered(ctx, spec.brand.outroSubtitle, W / 2, y);
  }
  y += 60 * k;
  if (scene.filmTitle) {
    ctx.fillStyle = rgba(accent, 0.66);
    const label = `«${scene.filmTitle}»`;
    const size = oneLineSize(ctx, label, faFace, faFace.regular, 34 * k, 16 * k, W * 0.8);
    ctx.font = css(faFace, faFace.regular, size);
    centered(ctx, label, W / 2, y);
    y += 60 * k;
  }
  if (spec.brand.cta) drawCta(ctx, scene, W / 2, y + 40 * k + D.capsule * k, k, accent, false, W * 0.9);
  ctx.restore();
}

/**
 * One frame at reel time `tMs` (0 = the reel's first frame). `video` is the
 * film picture for that moment (already decoded by the caller), or null.
 */
export function drawRvFrame(ctx: Ctx, scene: RvScene, tMs: number, video: Sized | null = null): void {
  const { spec, timeline } = scene;
  const absMs = timeline.startMs + clamp(tMs, 0, Math.max(0, timeline.sceneMs - 1));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = spec.palette.background;
  ctx.fillRect(0, 0, scene.width, scene.height);
  if (spec.templateId === "cinema") drawCinemaTemplate(ctx, scene, tMs, absMs, video);
  else if (spec.templateId === "split") drawSplitTemplate(ctx, scene, tMs, absMs, video);
  else drawCardTemplate(ctx, scene, tMs, absMs, video);
  drawOutro(ctx, scene, rvOutroAlpha(timeline, tMs));
  if (spec.brand.watermark.trim()) {
    const k = Math.min(scene.width, scene.height) / 1080;
    const faFace = fontById(spec.text.faFont);
    ctx.font = css(faFace, faFace.regular, 24 * k);
    ctx.fillStyle = spec.templateId === "cinema" ? "rgba(255, 255, 255, 0.6)" : rgba(inksOn(spec.palette.background).ink, 0.5);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.direction = isRtl(spec.brand.watermark) ? "rtl" : "ltr";
    ctx.fillText(spec.brand.watermark, scene.width - 28 * k, scene.height - 24 * k);
  }
  ctx.restore();
}

/** The platform's safe area (preview only): what falls outside it can sit under the app's buttons. */
export function drawRvSafeZones(ctx: Ctx, scene: RvScene): void {
  const safe = formatById(scene.spec.formatId).safe;
  const W = scene.width;
  const H = scene.height;
  ctx.save();
  ctx.fillStyle = "rgba(225, 29, 72, 0.14)";
  ctx.fillRect(0, 0, W, H * safe.top);
  ctx.fillRect(0, H * (1 - safe.bottom), W, H * safe.bottom);
  ctx.fillRect(0, H * safe.top, W * safe.left, H * (1 - safe.top - safe.bottom));
  ctx.fillRect(W * (1 - safe.right), H * safe.top, W * safe.right, H * (1 - safe.top - safe.bottom));
  ctx.strokeStyle = "rgba(225, 29, 72, 0.7)";
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = Math.max(1.5, W / 540);
  ctx.strokeRect(W * safe.left, H * safe.top, W * (1 - safe.left - safe.right), H * (1 - safe.top - safe.bottom));
  ctx.restore();
}

/** Wait until the chosen fonts can be drawn on canvas. */
export async function loadRvFonts(spec: RvReelSpec, sample: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const faces = [fontById(spec.text.font), fontById(spec.text.faFont), fontById("estedad")];
  const text = `${sample} صحنهٔ ری‌دنس Reedance`;
  await Promise.all(
    faces.flatMap((face) => [face.bold, face.regular, 700].map((weight) => document.fonts.load(`${weight} 40px ${face.family}`, text).catch(() => []))),
  );
}

function loadImage(url: string): Promise<Sized | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve(null);
    const image = new Image();
    const timer = setTimeout(() => resolve(null), 5000);
    image.onload = () => {
      clearTimeout(timer);
      resolve({ source: image, width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    image.src = url;
  });
}

let brandMedia: Promise<RvBrandMedia> | null = null;

/** The Reedance marks of the Android share stories, bundled in `public/reels/`. */
export function loadRvBrand(): Promise<RvBrandMedia> {
  brandMedia ??= Promise.all([
    loadImage("./reels/reedance_header.png"),
    loadImage("./reels/reedance_mark_mono.png"),
    loadImage("./reels/bazaar_icon.png"),
  ]).then(([mascot, mono, bazaar]) => ({ mascot, mono, bazaar }));
  return brandMedia;
}
