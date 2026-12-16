/**
 * ReeView social studio (Studio 1.0.54) — the pure model of a reel made from
 * one film card (scene).
 *
 * A ReeView reel is a short video for Instagram / TikTok / Shorts built from
 * a card's clip: the scene plays inside a poster in the style of the app's
 * "share lyric line" story (palette background, the Reedance mascot and
 * wordmark, a rounded card with the picture on top, the sentence and its
 * Persian meaning under it, the Bazaar call to action), and — the learning
 * part — every element (token) of the sentence being spoken appears one by
 * one at the bottom of the card with its meaning.
 *
 * Like the song reels (`reels.ts`) these are promotion material only: nothing
 * here ever goes into the ReeView JSON or a pack. Specs live per film in the
 * studio data folder (`reels/reeview/<projectId>.json`).
 *
 * No DOM and no Electron in this module: the renderer draws frames from it,
 * the main process validates stored documents with `normalizeRvReelsDoc`, and
 * the tests run it in Node.
 */
import { REEL_FONTS, REEL_FORMATS, type ReelFontId, type ReelFormatId, type ReelQuality, type ReelResolution } from "./reels";
import type { ReeviewCard, ReeviewLine } from "./reeview";

/* ------------------------------------------------------------------ */
/* Choices                                                             */
/* ------------------------------------------------------------------ */

export type RvTemplateId = "poster" | "split" | "cinema" | "focus" | "minimal";
/** Which tokens get a chip: every one in turn, all at once, only vocabulary words, or none. */
export type RvTokenMode = "sequence" | "all" | "vocab" | "off";
/** Chips stay until the sentence changes (stack) or only the newest one is shown (single). */
export type RvTokenKeep = "stack" | "single";
export type RvChipStyle = "soft" | "solid" | "outline" | "glass";
export type RvAnimation = "pop" | "rise" | "fade";
export type RvVideoShape = "16x9" | "4x3" | "1x1" | "4x5" | "21x9";
export type RvSource = "clip" | "film";

export const RV_VIDEO_SHAPES: readonly { id: RvVideoShape; ratio: number; fa: string; en: string }[] = [
  { id: "16x9", ratio: 16 / 9, fa: "۱۶:۹ (اصل فیلم)", en: "16:9 (film)" },
  { id: "21x9", ratio: 21 / 9, fa: "۲۱:۹ سینمایی", en: "21:9 cinema" },
  { id: "4x3", ratio: 4 / 3, fa: "۴:۳", en: "4:3" },
  { id: "1x1", ratio: 1, fa: "مربع", en: "Square" },
  { id: "4x5", ratio: 4 / 5, fa: "۴:۵ عمودی", en: "4:5 tall" },
];

export function shapeRatio(id: RvVideoShape): number {
  return RV_VIDEO_SHAPES.find((shape) => shape.id === id)?.ratio ?? 16 / 9;
}

/**
 * The poster palettes of the Android share stories (`posterPalettes` in
 * CardSharing.kt), so a reel and a shared lyric line look like one family.
 * `card` is the content card on that background, `badge` the strong colour
 * (avatar, solid chips).
 */
export interface RvPalette {
  id: string;
  fa: string;
  en: string;
  background: string;
  accent: string;
  card: string;
  badge: string;
}

export const RV_PALETTES: readonly RvPalette[] = [
  { id: "blue", fa: "آبی", en: "Blue", background: "#b3c8ff", accent: "#213b77", card: "#ffffff", badge: "#2f5bd8" },
  { id: "lilac", fa: "یاسی", en: "Lilac", background: "#d7c5f6", accent: "#503578", card: "#fcf9ff", badge: "#7a4fc0" },
  { id: "mint", fa: "نعنایی", en: "Mint", background: "#b6dbc8", accent: "#1b5341", card: "#f6fcf8", badge: "#1f8a5e" },
  { id: "peach", fa: "هلویی", en: "Peach", background: "#ffccb3", accent: "#753d30", card: "#fffaf6", badge: "#d8643a" },
  { id: "charcoal", fa: "زغالی", en: "Charcoal", background: "#232936", accent: "#cad6f9", card: "#fff8e1", badge: "#3557f5" },
  { id: "reedance", fa: "آبی ری‌دنس", en: "Reedance blue", background: "#2e70df", accent: "#ffffff", card: "#ffffff", badge: "#2e70df" },
  { id: "dark", fa: "خاکستری تیره", en: "Dark gray", background: "#272727", accent: "#f4f4f4", card: "#fff8e1", badge: "#3557f5" },
];

export interface RvTemplate {
  id: RvTemplateId;
  fa: string;
  en: string;
  descriptionFa: string;
  descriptionEn: string;
  apply(spec: RvReelSpec): RvReelSpec;
}

/* ------------------------------------------------------------------ */
/* The spec                                                            */
/* ------------------------------------------------------------------ */

export interface RvReelSpec {
  id: string;
  name: string;
  updatedAt: string;
  templateId: RvTemplateId;
  formatId: ReelFormatId;
  /** The card (scene) the reel is made from. */
  cardId: string;
  /** Part of the card: from one sentence to another (null = the whole card), with room before and after. */
  lines: { from: string; to: string } | null;
  leadMs: number;
  tailMs: number;
  /** Picture and sound from the cut clip (what the app plays) or straight from the linked film. */
  source: RvSource;
  palette: { id: string; background: string; accent: string; card: string; badge: string };
  video: {
    shape: RvVideoShape;
    /** 1 = cover the box; up to 2.5 zooms in. */
    zoom: number;
    /** -1..1: which part of the picture stays in a cropped box. */
    focusX: number;
    focusY: number;
    /** Corner radius at 1080 px. */
    radius: number;
    /** Film sound level, 0..1.5. */
    volume: number;
    fadeInMs: number;
    fadeOutMs: number;
    /** Darkening over the picture (cinema template text sits on it), 0..0.8. */
    dim: number;
  };
  text: {
    /** Font of the film-language sentence and chips. */
    font: ReelFontId;
    /** Font of the Persian meaning, titles and brand texts. */
    faFont: ReelFontId;
    /** Sentence size in px at 1080. */
    sentenceSize: number;
    meaningSize: number;
    showSpeaker: boolean;
    showMeaning: boolean;
    /** Colour the sentence's word that the newest chip belongs to. */
    karaoke: boolean;
    /** Rows the sentence may wrap into before it shrinks. */
    maxRows: number;
  };
  tokens: {
    mode: RvTokenMode;
    keep: RvTokenKeep;
    style: RvChipStyle;
    animation: RvAnimation;
    /** Chip word size in px at 1080 (the meaning is ~0.62 of it). */
    size: number;
    showMeaning: boolean;
    /** Vocabulary words of the card get the strong colour. */
    highlightVocab: boolean;
    /** Wait after the sentence starts before the first chip. */
    leadMs: number;
    /** Part of the sentence's time over which its chips appear (0.3..1). */
    spread: number;
    /** Chip rows; more chips shrink, then page. */
    maxRows: number;
  };
  brand: {
    header: boolean;
    brandText: string;
    tagline: string;
    cta: boolean;
    ctaText: string;
    /** Film title and «صحنهٔ N از M» row at the bottom of the card. */
    footer: boolean;
    progress: boolean;
    /** Opening headline over the first seconds (empty = none). */
    hook: string;
    hookMs: number;
    /** End card after the scene. */
    outro: boolean;
    outroMs: number;
    outroTitle: string;
    outroSubtitle: string;
    /** Small corner text for the whole reel (empty = none). */
    watermark: string;
    /** Keep everything inside the platform's safe area (away from the app's buttons and caption). */
    safeArea: boolean;
  };
  output: { fps: 30 | 60; quality: ReelQuality; resolution: ReelResolution };
}

export interface RvReelsDoc {
  version: 1;
  reels: RvReelSpec[];
}

export const RV_REEL_LIMITS = {
  maxReels: 60,
  nameLength: 80,
  textLength: 140,
  minRangeMs: 1000,
  maxLeadMs: 3000,
  maxOutroMs: 8000,
};

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function restyle(
  spec: RvReelSpec,
  id: RvTemplateId,
  patch: {
    video?: Partial<RvReelSpec["video"]>;
    text?: Partial<RvReelSpec["text"]>;
    tokens?: Partial<RvReelSpec["tokens"]>;
    brand?: Partial<RvReelSpec["brand"]>;
  },
): RvReelSpec {
  return {
    ...spec,
    templateId: id,
    video: { ...spec.video, ...patch.video },
    text: { ...spec.text, ...patch.text },
    tokens: { ...spec.tokens, ...patch.tokens },
    brand: { ...spec.brand, ...patch.brand },
  };
}

/** Templates change the look only — never the scene, the part or the texts the operator typed. */
export const RV_TEMPLATES: readonly RvTemplate[] = [
  {
    id: "poster",
    fa: "پوستر (کارت اشتراک خط)",
    en: "Poster (share-line card)",
    descriptionFa: "مثل کارت اشتراک خط لیریک اپ: نشان ری‌دنس، کارت گرد با صحنه، جمله و معنی، کلمه‌ها یکی‌یکی پایین کارت",
    descriptionEn: "Like the app's share-line story: Reedance mark, a rounded card with the scene, sentence and meaning, words one by one at the bottom",
    apply: (spec) =>
      restyle(spec, "poster", {
        video: { shape: "16x9", radius: 64, dim: 0 },
        text: { sentenceSize: 58, meaningSize: 40, maxRows: 2 },
        tokens: { style: "soft", animation: "pop", size: 40, maxRows: 2 },
        brand: { header: true, cta: true, footer: true },
      }),
  },
  {
    id: "split",
    fa: "دوتکه",
    en: "Split",
    descriptionFa: "صحنه تمام‌عرض بالا، جمله و کلمه‌ها روی رنگ پالت پایین",
    descriptionEn: "Edge-to-edge scene on top, sentence and words on the palette below",
    apply: (spec) =>
      restyle(spec, "split", {
        video: { shape: "4x3", radius: 0, dim: 0 },
        text: { sentenceSize: 62, meaningSize: 42, maxRows: 2 },
        tokens: { style: "solid", animation: "rise", size: 42, maxRows: 3 },
        brand: { header: true, cta: true, footer: true },
      }),
  },
  {
    id: "cinema",
    fa: "سینمایی",
    en: "Cinema",
    descriptionFa: "صحنه تمام‌صفحه، زیرنویس دوزبانه و کلمه‌های شیشه‌ای روی تصویر",
    descriptionEn: "Full-screen scene, bilingual subtitle and glass word chips over the picture",
    apply: (spec) =>
      restyle(spec, "cinema", {
        video: { radius: 0, dim: 0.25 },
        text: { sentenceSize: 56, meaningSize: 40, maxRows: 2 },
        tokens: { style: "glass", animation: "rise", size: 38, maxRows: 2 },
        brand: { header: true, cta: false, footer: false },
      }),
  },
  {
    id: "focus",
    fa: "کلمه‌به‌کلمه بزرگ",
    en: "Word focus",
    descriptionFa: "هر کلمه با معنی‌اش بزرگ وسط کارت می‌آید؛ جمله بالای آن کلمه را رنگی نشان می‌دهد",
    descriptionEn: "Each word comes big in the middle of the card with its meaning; the sentence above colours it",
    apply: (spec) =>
      restyle(spec, "focus", {
        video: { shape: "16x9", radius: 56, dim: 0 },
        text: { sentenceSize: 46, meaningSize: 34, maxRows: 2, karaoke: true },
        tokens: { mode: spec.tokens.mode === "off" ? "sequence" : spec.tokens.mode, keep: "single", style: "solid", animation: "pop", size: 84, maxRows: 1 },
        brand: { header: true, cta: true, footer: true },
      }),
  },
  {
    id: "minimal",
    fa: "مینیمال",
    en: "Minimal",
    descriptionFa: "فقط صحنه، جمله، معنی و کلمه‌های کوچک؛ بدون تبلیغ",
    descriptionEn: "Just the scene, sentence, meaning and small chips; no promotion",
    apply: (spec) =>
      restyle(spec, "minimal", {
        video: { shape: "16x9", radius: 36, dim: 0 },
        text: { sentenceSize: 52, meaningSize: 38, maxRows: 2 },
        tokens: { style: "outline", animation: "fade", size: 34, maxRows: 2 },
        brand: { header: false, cta: false, footer: false },
      }),
  },
];

export function rvTemplateById(id: string): RvTemplate {
  return RV_TEMPLATES.find((template) => template.id === id) ?? RV_TEMPLATES[0];
}

export function rvPaletteById(id: string): RvPalette {
  return RV_PALETTES.find((palette) => palette.id === id) ?? RV_PALETTES[0];
}

/* ------------------------------------------------------------------ */
/* Defaults + normalisation                                            */
/* ------------------------------------------------------------------ */

export interface RvFilmContext {
  title: string;
  /** Cards in film order (for the default scene and the «N از M» label). */
  cards: readonly Pick<ReeviewCard, "id" | "titleFa" | "startMs" | "endMs" | "lines">[];
}

export function newRvReelId(now: number = Date.now(), random: () => number = Math.random): string {
  return `rvreel-${now.toString(36)}-${Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;
}

export function defaultRvReel(film: RvFilmContext, options: { cardId?: string; id?: string; name?: string; now?: number } = {}): RvReelSpec {
  const now = options.now ?? Date.now();
  const card = film.cards.find((item) => item.id === options.cardId) ?? film.cards[0];
  const base: RvReelSpec = {
    id: options.id ?? newRvReelId(now),
    name: options.name ?? "Reel 1",
    updatedAt: new Date(now).toISOString(),
    templateId: "poster",
    formatId: "9x16",
    cardId: card?.id ?? "c-1",
    lines: null,
    leadMs: 400,
    tailMs: 600,
    source: "clip",
    palette: { ...pickPalette(RV_PALETTES[0]) },
    video: { shape: "16x9", zoom: 1, focusX: 0, focusY: 0, radius: 64, volume: 1, fadeInMs: 300, fadeOutMs: 700, dim: 0 },
    text: { font: "estedad", faFont: "estedad", sentenceSize: 58, meaningSize: 40, showSpeaker: true, showMeaning: true, karaoke: true, maxRows: 2 },
    tokens: {
      mode: "sequence",
      keep: "stack",
      style: "soft",
      animation: "pop",
      size: 40,
      showMeaning: true,
      highlightVocab: true,
      leadMs: 150,
      spread: 0.85,
      maxRows: 2,
    },
    brand: {
      header: true,
      brandText: "Reedance",
      tagline: "آموزش زبان با فیلم",
      cta: true,
      ctaText: "ری‌دنس را از بازار دانلود کنید",
      footer: true,
      progress: true,
      hook: film.title ? `این صحنه از «${film.title}» را بفهم` : "",
      hookMs: 2500,
      outro: true,
      outroMs: 2500,
      outroTitle: "Reedance",
      outroSubtitle: "زبان را با صحنه‌های فیلم یاد بگیر",
      watermark: "",
      safeArea: false,
    },
    output: { fps: 30, quality: "high", resolution: "full" },
  };
  return rvTemplateById("poster").apply(base);
}

function pickPalette(palette: RvPalette): RvReelSpec["palette"] {
  return { id: palette.id, background: palette.background, accent: palette.accent, card: palette.card, badge: palette.badge };
}

/** A palette choice: a preset replaces every colour; "custom" keeps the current ones. */
export function withPalette(spec: RvReelSpec, id: string): RvReelSpec {
  if (id === "custom") return { ...spec, palette: { ...spec.palette, id: "custom" } };
  return { ...spec, palette: pickPalette(rvPaletteById(id)) };
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const isObj = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const int = (value: unknown, fallback: number, min: number, max: number): number => Math.round(num(value, fallback, min, max));
const str = (value: unknown, fallback: string, max: number): string => (typeof value === "string" ? value.slice(0, max) : fallback);
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
const hex = (value: unknown, fallback: string): string => (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback);
const LINE_ID = /^c-\d{1,3}-l-\d{1,3}$/;

/** Bring a stored / received spec into shape: unknown fields dropped, every value clamped. */
export function normalizeRvReel(raw: unknown, fallback: RvReelSpec): RvReelSpec {
  const value = isObj(raw) ? raw : {};
  const lines = isObj(value.lines) ? value.lines : null;
  const pal = isObj(value.palette) ? value.palette : {};
  const vd = isObj(value.video) ? value.video : {};
  const tx = isObj(value.text) ? value.text : {};
  const tk = isObj(value.tokens) ? value.tokens : {};
  const br = isObj(value.brand) ? value.brand : {};
  const out = isObj(value.output) ? value.output : {};
  const fonts = REEL_FONTS.map((font) => font.id);
  const range =
    lines && typeof lines.from === "string" && typeof lines.to === "string" && LINE_ID.test(lines.from) && LINE_ID.test(lines.to)
      ? { from: lines.from, to: lines.to }
      : value.lines === null
        ? null
        : fallback.lines;
  return {
    id: typeof value.id === "string" && /^[a-z0-9-]{3,64}$/.test(value.id) ? value.id : fallback.id,
    name: str(value.name, fallback.name, RV_REEL_LIMITS.nameLength).trim() || fallback.name,
    updatedAt: typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt)) ? value.updatedAt : fallback.updatedAt,
    templateId: pick(
      value.templateId,
      RV_TEMPLATES.map((template) => template.id),
      fallback.templateId,
    ),
    formatId: pick(
      value.formatId,
      REEL_FORMATS.map((format) => format.id),
      fallback.formatId,
    ),
    cardId: typeof value.cardId === "string" && /^c-\d{1,3}$/.test(value.cardId) ? value.cardId : fallback.cardId,
    lines: range,
    leadMs: int(value.leadMs, fallback.leadMs, 0, RV_REEL_LIMITS.maxLeadMs),
    tailMs: int(value.tailMs, fallback.tailMs, 0, RV_REEL_LIMITS.maxLeadMs),
    source: pick(value.source, ["clip", "film"] as const, fallback.source),
    palette: {
      id: typeof pal.id === "string" && (pal.id === "custom" || RV_PALETTES.some((item) => item.id === pal.id)) ? pal.id : fallback.palette.id,
      background: hex(pal.background, fallback.palette.background),
      accent: hex(pal.accent, fallback.palette.accent),
      card: hex(pal.card, fallback.palette.card),
      badge: hex(pal.badge, fallback.palette.badge),
    },
    video: {
      shape: pick(
        vd.shape,
        RV_VIDEO_SHAPES.map((shape) => shape.id),
        fallback.video.shape,
      ),
      zoom: num(vd.zoom, fallback.video.zoom, 1, 2.5),
      focusX: num(vd.focusX, fallback.video.focusX, -1, 1),
      focusY: num(vd.focusY, fallback.video.focusY, -1, 1),
      radius: int(vd.radius, fallback.video.radius, 0, 120),
      volume: num(vd.volume, fallback.video.volume, 0, 1.5),
      fadeInMs: int(vd.fadeInMs, fallback.video.fadeInMs, 0, 3000),
      fadeOutMs: int(vd.fadeOutMs, fallback.video.fadeOutMs, 0, 4000),
      dim: num(vd.dim, fallback.video.dim, 0, 0.8),
    },
    text: {
      font: pick(tx.font, fonts, fallback.text.font),
      faFont: pick(tx.faFont, fonts, fallback.text.faFont),
      sentenceSize: int(tx.sentenceSize, fallback.text.sentenceSize, 24, 110),
      meaningSize: int(tx.meaningSize, fallback.text.meaningSize, 20, 90),
      showSpeaker: bool(tx.showSpeaker, fallback.text.showSpeaker),
      showMeaning: bool(tx.showMeaning, fallback.text.showMeaning),
      karaoke: bool(tx.karaoke, fallback.text.karaoke),
      maxRows: int(tx.maxRows, fallback.text.maxRows, 1, 3),
    },
    tokens: {
      mode: pick(tk.mode, ["sequence", "all", "vocab", "off"] as const, fallback.tokens.mode),
      keep: pick(tk.keep, ["stack", "single"] as const, fallback.tokens.keep),
      style: pick(tk.style, ["soft", "solid", "outline", "glass"] as const, fallback.tokens.style),
      animation: pick(tk.animation, ["pop", "rise", "fade"] as const, fallback.tokens.animation),
      size: int(tk.size, fallback.tokens.size, 20, 120),
      showMeaning: bool(tk.showMeaning, fallback.tokens.showMeaning),
      highlightVocab: bool(tk.highlightVocab, fallback.tokens.highlightVocab),
      leadMs: int(tk.leadMs, fallback.tokens.leadMs, 0, 2000),
      spread: num(tk.spread, fallback.tokens.spread, 0.3, 1),
      maxRows: int(tk.maxRows, fallback.tokens.maxRows, 1, 4),
    },
    brand: {
      header: bool(br.header, fallback.brand.header),
      brandText: str(br.brandText, fallback.brand.brandText, 40),
      tagline: str(br.tagline, fallback.brand.tagline, RV_REEL_LIMITS.textLength),
      cta: bool(br.cta, fallback.brand.cta),
      ctaText: str(br.ctaText, fallback.brand.ctaText, RV_REEL_LIMITS.textLength),
      footer: bool(br.footer, fallback.brand.footer),
      progress: bool(br.progress, fallback.brand.progress),
      hook: str(br.hook, fallback.brand.hook, RV_REEL_LIMITS.textLength),
      hookMs: int(br.hookMs, fallback.brand.hookMs, 0, 10_000),
      outro: bool(br.outro, fallback.brand.outro),
      outroMs: int(br.outroMs, fallback.brand.outroMs, 1000, RV_REEL_LIMITS.maxOutroMs),
      outroTitle: str(br.outroTitle, fallback.brand.outroTitle, RV_REEL_LIMITS.textLength),
      outroSubtitle: str(br.outroSubtitle, fallback.brand.outroSubtitle, RV_REEL_LIMITS.textLength),
      watermark: str(br.watermark, fallback.brand.watermark, 60),
      safeArea: bool(br.safeArea, fallback.brand.safeArea),
    },
    output: {
      fps: out.fps === 60 ? 60 : out.fps === 30 ? 30 : fallback.output.fps,
      quality: pick(out.quality, ["medium", "high", "very-high"] as const, fallback.output.quality),
      resolution: pick(out.resolution, ["full", "720"] as const, fallback.output.resolution),
    },
  };
}

export function blankRvReel(): RvReelSpec {
  return defaultRvReel({ title: "", cards: [] }, { now: 0, id: "rvreel-blank" });
}

export function normalizeRvReelsDoc(raw: unknown): RvReelsDoc {
  const value = isObj(raw) ? raw : {};
  const list = Array.isArray(value.reels) ? value.reels : [];
  const seen = new Set<string>();
  const reels: RvReelSpec[] = [];
  for (const entry of list.slice(0, RV_REEL_LIMITS.maxReels)) {
    // A fresh id never collides with one already kept (two made in the same ms could).
    let freshId = newRvReelId();
    while (seen.has(freshId)) freshId = newRvReelId();
    const spec = normalizeRvReel(entry, { ...blankRvReel(), id: freshId });
    if (seen.has(spec.id)) continue;
    seen.add(spec.id);
    reels.push(spec);
  }
  return { version: 1, reels };
}

/* ------------------------------------------------------------------ */
/* Time                                                                */
/* ------------------------------------------------------------------ */

export interface RvTimeline {
  /** Film time of the reel start / end of the scene part. */
  startMs: number;
  endMs: number;
  /** Scene part length; the end card follows it. */
  sceneMs: number;
  outroMs: number;
  totalMs: number;
}

/** The part of the card a reel shows, in film time, never outside the card (its clip). */
export function rvTimeline(spec: RvReelSpec, card: Pick<ReeviewCard, "startMs" | "endMs" | "lines">): RvTimeline {
  let startMs = card.startMs;
  let endMs = card.endMs;
  if (spec.lines) {
    const first = card.lines.findIndex((line) => line.id === spec.lines?.from);
    const last = card.lines.findIndex((line) => line.id === spec.lines?.to);
    if (first >= 0 && last >= 0) {
      const [a, b] = first <= last ? [first, last] : [last, first];
      startMs = Math.max(card.startMs, card.lines[a].startMs - spec.leadMs);
      endMs = Math.min(card.endMs, card.lines[b].endMs + spec.tailMs);
    }
  }
  if (endMs - startMs < RV_REEL_LIMITS.minRangeMs) endMs = Math.min(card.endMs, startMs + RV_REEL_LIMITS.minRangeMs);
  if (endMs - startMs < RV_REEL_LIMITS.minRangeMs) startMs = Math.max(card.startMs, endMs - RV_REEL_LIMITS.minRangeMs);
  const sceneMs = Math.max(0, endMs - startMs);
  const outroMs = spec.brand.outro ? spec.brand.outroMs : 0;
  return { startMs, endMs, sceneMs, outroMs, totalMs: sceneMs + outroMs };
}

export function rvLinesInRange(card: Pick<ReeviewCard, "lines">, timeline: Pick<RvTimeline, "startMs" | "endMs">): ReeviewLine[] {
  return card.lines.filter((line) => line.endMs > timeline.startMs && line.startMs < timeline.endMs);
}

/** Film sound gain at reel time `tMs`: fade in, fade out at the end of the scene part, silence under the end card. */
export function rvGainAt(spec: RvReelSpec, timeline: RvTimeline, tMs: number): number {
  if (tMs < 0 || tMs >= timeline.sceneMs) return 0;
  const fadeIn = spec.video.fadeInMs > 0 ? clamp(tMs / spec.video.fadeInMs, 0, 1) : 1;
  const fadeOut = spec.video.fadeOutMs > 0 ? clamp((timeline.sceneMs - tMs) / spec.video.fadeOutMs, 0, 1) : 1;
  return Math.min(fadeIn, fadeOut) * spec.video.volume;
}

export interface RvLineState {
  line: ReeviewLine;
  index: number;
  /** 0..1 over the first 280 ms. */
  enter: number;
  /** 0..1 while it fades out after its hold. */
  exit: number;
}

/**
 * The sentence on screen at film time `absMs`: the one being spoken, or the
 * last one for `holdMs` after it ended (until the next starts), so the chips
 * can be read.
 */
export function rvLineAt(lines: readonly ReeviewLine[], absMs: number, holdMs = 1400): RvLineState | null {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const next = lines[index + 1];
    const until = Math.min(next ? next.startMs : Number.POSITIVE_INFINITY, Math.max(line.endMs + holdMs, line.endMs));
    if (absMs >= line.startMs && absMs < until) {
      const enter = clamp((absMs - line.startMs) / 280, 0, 1);
      const exit = next && next.startMs <= line.endMs + holdMs ? 0 : clamp((absMs - (until - 300)) / 300, 0, 1);
      return { line, index, enter, exit };
    }
  }
  return null;
}

/** A token that carries meaning on screen (not bare punctuation). */
export function isChipToken(surface: string): boolean {
  return /[\p{L}\p{N}]/u.test(surface);
}

export interface RvChipTime {
  /** Index into `line.tokens`. */
  index: number;
  /** Film time the chip appears. */
  atMs: number;
}

/**
 * When each element of a sentence appears. Without word timings, the chips
 * share the sentence time (from `leadMs` over `spread` of it) in proportion
 * to their length, so a long word waits longer — close to how they are
 * spoken. "all" shows them together with a short stagger; "vocab" only the
 * card's vocabulary words.
 */
export function rvChipTimes(
  line: Pick<ReeviewLine, "startMs" | "endMs" | "tokens">,
  spec: Pick<RvReelSpec, "tokens">,
  vocab: ReadonlySet<string>,
): RvChipTime[] {
  const mode = spec.tokens.mode;
  if (mode === "off") return [];
  const chosen = line.tokens
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => isChipToken(token.surface) && (mode !== "vocab" || (!!token.lexemeId && vocab.has(token.lexemeId))));
  if (chosen.length === 0) return [];
  if (mode === "all") return chosen.map(({ index }, order) => ({ index, atMs: line.startMs + order * 70 }));
  const start = line.startMs + Math.min(spec.tokens.leadMs, Math.max(0, (line.endMs - line.startMs) * 0.4));
  const span = Math.max(300, (line.endMs - start) * spec.tokens.spread);
  const weights = chosen.map(({ token }) => Math.max(2, token.surface.trim().length));
  const sum = weights.reduce((total, weight) => total + weight, 0);
  let before = 0;
  return chosen.map(({ index }, order) => {
    const atMs = Math.round(start + (span * before) / sum);
    before += weights[order];
    return { index, atMs };
  });
}

/** Chips visible at `absMs` with their entrance (0..1), and the newest one (karaoke). */
export function rvVisibleChips(times: readonly RvChipTime[], absMs: number, keep: RvTokenKeep): { index: number; enter: number }[] {
  const shown = times.filter((item) => item.atMs <= absMs);
  const list = keep === "single" ? shown.slice(-1) : shown;
  return list.map((item) => ({ index: item.index, enter: clamp((absMs - item.atMs) / 280, 0, 1) }));
}

/**
 * The sentence split around its tokens, so the word of the newest chip can be
 * coloured: pieces of `text` with the token index they belong to (or null).
 */
export function rvSentenceSpans(line: Pick<ReeviewLine, "text" | "tokens">): { text: string; token: number | null }[] {
  const spans: { text: string; token: number | null }[] = [];
  const lower = line.text.toLocaleLowerCase();
  let cursor = 0;
  line.tokens.forEach((token, index) => {
    const surface = token.surface.trim();
    if (!surface) return;
    const at = lower.indexOf(surface.toLocaleLowerCase(), cursor);
    if (at < 0) return;
    if (at > cursor) spans.push({ text: line.text.slice(cursor, at), token: null });
    spans.push({ text: line.text.slice(at, at + surface.length), token: index });
    cursor = at + surface.length;
  });
  if (cursor < line.text.length) spans.push({ text: line.text.slice(cursor), token: null });
  return spans;
}

/** Opening headline visibility 0..1 at reel time. */
export function rvHookAlpha(spec: RvReelSpec, tMs: number): number {
  if (!spec.brand.hook.trim() || spec.brand.hookMs <= 0 || tMs < 0 || tMs > spec.brand.hookMs) return 0;
  return Math.min(clamp(tMs / 300, 0, 1), clamp((spec.brand.hookMs - tMs) / 400, 0, 1));
}

/** End card visibility 0..1 at reel time (it slides in over the last frame of the scene). */
export function rvOutroAlpha(timeline: RvTimeline, tMs: number): number {
  if (timeline.outroMs <= 0 || tMs < timeline.sceneMs) return 0;
  return clamp((tMs - timeline.sceneMs) / 380, 0, 1);
}

/** Persian digits (the app writes «صحنهٔ ۳ از ۱۲»). */
export function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

/* ------------------------------------------------------------------ */
/* Checks, subtitles, names                                            */
/* ------------------------------------------------------------------ */

export interface RvReelIssue {
  level: "bad" | "warn" | "info";
  fa: string;
  en: string;
}

/** Hints before export; "bad" ones block it (nothing to read the picture from). */
export function rvReelIssues(
  spec: RvReelSpec,
  card: Pick<ReeviewCard, "startMs" | "endMs" | "lines"> | undefined,
  context: { clipOk: boolean; filmUrl: boolean },
): RvReelIssue[] {
  const issues: RvReelIssue[] = [];
  if (!card) return [{ level: "bad", fa: "کارت این ریلز دیگر وجود ندارد؛ کارت دیگری انتخاب کنید.", en: "This reel's card no longer exists; choose another." }];
  const timeline = rvTimeline(spec, card);
  const lines = rvLinesInRange(card, timeline);
  if (!context.clipOk && !context.filmUrl)
    issues.push({
      level: "bad",
      fa: "نه کلیپ این کارت بریده شده و نه فیلم وصل است؛ اول فیلم را وصل کنید یا کارت را ببرید.",
      en: "This card has no cut clip and no film is linked; link the film or cut the card first.",
    });
  else if (spec.source === "clip" && !context.clipOk)
    issues.push({
      level: "warn",
      fa: "کلیپ این کارت هنوز بریده نشده یا کهنه است؛ ویدیو از خود فیلم ساخته می‌شود.",
      en: "This card's clip is missing or out of date; the video is made from the film.",
    });
  else if (spec.source === "film" && !context.filmUrl)
    issues.push({
      level: "warn",
      fa: "فیلم وصل نیست؛ ویدیو از کلیپ بریده‌شده ساخته می‌شود.",
      en: "The film is not linked; the video is made from the cut clip.",
    });
  if (lines.length === 0) issues.push({ level: "warn", fa: "در این بازه جمله‌ای نیست.", en: "No sentence falls inside this part." });
  const untranslated = lines.reduce(
    (count, line) => count + line.tokens.filter((token) => isChipToken(token.surface) && !token.translationFa.trim()).length,
    0,
  );
  if (spec.tokens.mode !== "off" && spec.tokens.showMeaning && untranslated > 0)
    issues.push({
      level: "info",
      fa: `${faDigits(untranslated)} کلمه معنی فارسی ندارد و بدون معنی نشان داده می‌شود.`,
      en: `${untranslated} word(s) have no Persian meaning and show without one.`,
    });
  if (spec.formatId === "9x16" && timeline.totalMs > 90_000)
    issues.push({ level: "info", fa: "ریلزهای زیر ۹۰ ثانیه معمولاً بهتر دیده می‌شوند.", en: "Reels under 90 s usually perform better." });
  if (!spec.text.showMeaning && spec.tokens.mode === "off")
    issues.push({
      level: "info",
      fa: "نه معنی جمله نشان داده می‌شود نه کلمه‌ها؛ ریلز آموزشی نیست.",
      en: "Neither the meaning nor the words are shown; the reel teaches nothing.",
    });
  return issues;
}

function srtTime(ms: number): string {
  const value = Math.max(0, Math.round(ms));
  const pad = (n: number, width = 2): string => String(n).padStart(width, "0");
  return `${pad(Math.floor(value / 3600_000))}:${pad(Math.floor((value % 3600_000) / 60_000))}:${pad(Math.floor((value % 60_000) / 1000))},${pad(value % 1000, 3)}`;
}

/** Subtitles of the reel (reel time): the sentence and, when shown, its Persian meaning. */
export function rvBuildSrt(spec: RvReelSpec, card: Pick<ReeviewCard, "startMs" | "endMs" | "lines">): string {
  const timeline = rvTimeline(spec, card);
  const blocks: string[] = [];
  for (const line of rvLinesInRange(card, timeline)) {
    const start = Math.max(0, line.startMs - timeline.startMs);
    const end = Math.min(timeline.sceneMs, line.endMs - timeline.startMs);
    if (end <= start) continue;
    const rows = [line.text, spec.text.showMeaning ? line.translationFa : ""].filter((row) => row.trim());
    blocks.push(`${blocks.length + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${rows.join("\n")}`);
  }
  return blocks.length ? `${blocks.join("\n\n")}\n` : "";
}

/** `<movieId>-<card>-<reel>-<format>.<ext>`, ASCII-safe. */
export function rvReelFileName(movieId: string, spec: RvReelSpec, extension: "mp4" | "png" | "srt"): string {
  const safe = (value: string): string =>
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  return `${[safe(movieId) || "reeview", spec.cardId, safe(spec.name), spec.formatId].filter(Boolean).join("-")}.${extension}`;
}

/* ------------------------------------------------------------------ */
/* Cards renumbered (1.0.56)                                           */
/* ------------------------------------------------------------------ */

/**
 * The film's reels after cards or sentences were added or removed (a censor
 * step, the editor): each reel follows its card and its sentence range to
 * their new ids. A reel whose card was removed is dropped, because it would
 * show the next card or a scene that was censored. A range whose sentence
 * went becomes the whole card. `renamed` is renumberDraft's id map (old → new).
 */
export function rekeyRvReels(
  doc: RvReelsDoc,
  renamed: Readonly<Record<string, string>>,
  cards: readonly Pick<ReeviewCard, "id" | "lines">[],
): { doc: RvReelsDoc; removed: number; changed: boolean } {
  const targets = new Set(Object.values(renamed));
  const cardIds = new Set(cards.map((card) => card.id));
  const lineIds = new Set(cards.flatMap((card) => card.lines.map((line) => line.id)));
  // Old id → new id, or null when the thing it named is gone (its id now belongs to another one, or does not exist).
  const follow = (id: string, live: ReadonlySet<string>): string | null => {
    if (Object.prototype.hasOwnProperty.call(renamed, id)) return renamed[id];
    if (targets.has(id)) return null;
    return live.has(id) ? id : null;
  };
  let removed = 0;
  let changed = false;
  const reels: RvReelSpec[] = [];
  for (const reel of doc.reels) {
    const cardId = follow(reel.cardId, cardIds);
    if (!cardId) {
      removed += 1;
      changed = true;
      continue;
    }
    let lines = reel.lines;
    if (lines) {
      const from = follow(lines.from, lineIds);
      const to = follow(lines.to, lineIds);
      lines = from && to ? { from, to } : null;
    }
    if (cardId !== reel.cardId || JSON.stringify(lines) !== JSON.stringify(reel.lines)) changed = true;
    reels.push(cardId === reel.cardId && lines === reel.lines ? reel : { ...reel, cardId, lines });
  }
  return { doc: changed ? { ...doc, reels } : doc, removed, changed };
}
