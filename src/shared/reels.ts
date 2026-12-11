/**
 * Reels / social content builder (Studio 1.0.45) — the pure model.
 *
 * A reel is a short vertical (or square / landscape) video made from a part of
 * the project's song: a background (video, image slideshow, the cover or a
 * colour), the timed lyric lines with their meaning, word cards for the
 * vocabulary heard in the clip, a hook title, branding and an end card that
 * sends viewers to the app.
 *
 * Reels are promotion material only: nothing here ever goes into the draft,
 * `lesson.json` or a pack. Specs are kept per project in the studio data
 * folder (`reels/projects/<projectId>.json`); picked videos/images are copied
 * into `reels/assets/`.
 *
 * Everything in this module is free of DOM and Electron so it can be tested in
 * Node; the renderer draws frames from it and the main process validates the
 * stored documents with `normalizeReelsDoc`.
 */

/* ------------------------------------------------------------------ */
/* Formats                                                             */
/* ------------------------------------------------------------------ */

export type ReelFormatId = "9x16" | "4x5" | "1x1" | "16x9";

export interface ReelFormat {
  id: ReelFormatId;
  width: number;
  height: number;
  labelFa: string;
  labelEn: string;
  /** Where the format is used (shown under the choice). */
  usesFa: string;
  usesEn: string;
  /**
   * Fractions of the frame covered by the platform's own interface (caption,
   * buttons, progress) — text placed outside them is never hidden.
   */
  safe: { top: number; bottom: number; left: number; right: number };
}

export const REEL_FORMATS: readonly ReelFormat[] = [
  {
    id: "9x16",
    width: 1080,
    height: 1920,
    labelFa: "عمودی ۹:۱۶",
    labelEn: "Vertical 9:16",
    usesFa: "ریلز اینستاگرام، تیک‌تاک، شورتز یوتیوب، استوری",
    usesEn: "Instagram Reels, TikTok, YouTube Shorts, Stories",
    safe: { top: 0.13, bottom: 0.22, left: 0.06, right: 0.15 },
  },
  {
    id: "4x5",
    width: 1080,
    height: 1350,
    labelFa: "پرتره ۴:۵",
    labelEn: "Portrait 4:5",
    usesFa: "پست فید اینستاگرام و فیسبوک",
    usesEn: "Instagram / Facebook feed post",
    safe: { top: 0.06, bottom: 0.08, left: 0.06, right: 0.06 },
  },
  {
    id: "1x1",
    width: 1080,
    height: 1080,
    labelFa: "مربع ۱:۱",
    labelEn: "Square 1:1",
    usesFa: "پست مربعی، تلگرام، واتس‌اپ",
    usesEn: "Square post, Telegram, WhatsApp",
    safe: { top: 0.06, bottom: 0.06, left: 0.06, right: 0.06 },
  },
  {
    id: "16x9",
    width: 1920,
    height: 1080,
    labelFa: "افقی ۱۶:۹",
    labelEn: "Landscape 16:9",
    usesFa: "یوتیوب، آپارات، وب‌سایت",
    usesEn: "YouTube, Aparat, website",
    safe: { top: 0.07, bottom: 0.12, left: 0.05, right: 0.05 },
  },
];

export function formatById(id: string): ReelFormat {
  return REEL_FORMATS.find((format) => format.id === id) ?? REEL_FORMATS[0];
}

export type ReelResolution = "full" | "720";

/** Output size: full = 1080 on the short side, 720 = two thirds (smaller file, faster export). Always even. */
export function outputSize(formatId: string, resolution: ReelResolution): { width: number; height: number } {
  const format = formatById(formatId);
  const scale = resolution === "720" ? 2 / 3 : 1;
  const even = (value: number): number => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(format.width), height: even(format.height) };
}

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */

export type ReelFontId = "estedad" | "vazirmatn" | "lalezar" | "montserrat" | "playfair" | "system";

export interface ReelFont {
  id: ReelFontId;
  label: string;
  /** CSS family list for canvas `font` (Persian + Latin; Korean falls back to the OS font). */
  family: string;
  /** Weight used for the lyric line and titles. */
  bold: number;
  regular: number;
  noteFa: string;
  noteEn: string;
}

const FALLBACK = `"Vazirmatn", "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", Tahoma, sans-serif`;

export const REEL_FONTS: readonly ReelFont[] = [
  {
    id: "estedad",
    label: "Estedad",
    family: `"Estedad", ${FALLBACK}`,
    bold: 700,
    regular: 500,
    noteFa: "فارسی و لاتین، فونت خود استودیو",
    noteEn: "Persian + Latin, the studio font",
  },
  { id: "vazirmatn", label: "Vazirmatn", family: FALLBACK, bold: 700, regular: 500, noteFa: "فارسی و لاتین، خوانا", noteEn: "Persian + Latin, very legible" },
  {
    id: "lalezar",
    label: "Lalezar",
    family: `"Lalezar", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    noteFa: "تیتر فارسی پررنگ و نمایشی",
    noteEn: "Bold Persian display face",
  },
  {
    id: "montserrat",
    label: "Montserrat",
    family: `"Montserrat", ${FALLBACK}`,
    bold: 800,
    regular: 500,
    noteFa: "لاتین و سیریلیک مدرن",
    noteEn: "Modern Latin + Cyrillic",
  },
  {
    id: "playfair",
    label: "Playfair Display",
    family: `"Playfair Display", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    noteFa: "لاتین کلاسیک و ادبی",
    noteEn: "Classic serif Latin",
  },
  {
    id: "system",
    label: "System (Segoe UI)",
    family: `"Segoe UI", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    noteFa: "فونت سیستم",
    noteEn: "Operating system font",
  },
];

export function fontById(id: string): ReelFont {
  return REEL_FONTS.find((font) => font.id === id) ?? REEL_FONTS[0];
}

/* ------------------------------------------------------------------ */
/* The spec                                                            */
/* ------------------------------------------------------------------ */

export type ReelBackgroundMode = "video" | "images" | "cover" | "color";
export type ReelTextPosition = "top" | "center" | "bottom";
export type ReelTextBox = "none" | "box" | "shadow" | "outline";
export type ReelAnimation = "fade" | "pop" | "slide" | "none";
export type ReelTranslation = "fa" | "en" | "none";
export type ReelCardSource = "highlights" | "lines" | "manual";
export type ReelCardMeaning = "fa" | "en" | "both";
export type ReelCardStyle = "light" | "dark" | "accent";
export type ReelQuality = "medium" | "high" | "very-high";
export type ReelTemplateId = "karaoke" | "word" | "cinema" | "minimal" | "hook";

/** A file copied into the studio's reels store. */
export interface ReelAssetRef {
  assetId: string;
  name: string;
}

export interface ReelSpec {
  id: string;
  name: string;
  updatedAt: string;
  templateId: ReelTemplateId;
  formatId: ReelFormatId;
  clip: {
    /** Song range, absolute ms in the project audio. */
    startMs: number;
    endMs: number;
    fadeInMs: number;
    fadeOutMs: number;
    /** 0..1 */
    songVolume: number;
  };
  background: {
    mode: ReelBackgroundMode;
    video: ReelAssetRef | null;
    /** Where in the background video the reel starts. */
    videoOffsetMs: number;
    /** Mix of the video's own sound under the song, 0..1 (0 = muted). */
    videoVolume: number;
    images: ReelAssetRef[];
    /** How long each image stays (the slideshow loops). */
    slideMs: number;
    /** Slow zoom / pan on images and the cover. */
    kenBurns: boolean;
    /** Cross-fade between images (0 = cut). */
    transitionMs: number;
    color: string;
    /** Darkening over the background, 0..0.85. */
    dim: number;
    /** Blur radius at 1080 px, 0..40. */
    blur: number;
  };
  text: {
    font: ReelFontId;
    /** Lyric size in % of the frame width. */
    sizePct: number;
    /** Meaning size in % of the frame width. */
    translationSizePct: number;
    showOriginal: boolean;
    translation: ReelTranslation;
    position: ReelTextPosition;
    color: string;
    accent: string;
    box: ReelTextBox;
    animation: ReelAnimation;
    /** Colour the words of the line that have a card / are highlighted. */
    highlightWords: boolean;
    /** Fill bar under the line that follows the singing. */
    karaokeBar: boolean;
    /** Show the previous/next line dimmed above/below. */
    showNeighbours: boolean;
  };
  cards: {
    enabled: boolean;
    source: ReelCardSource;
    /** Used when `source` is manual (and to order picks). */
    lexemeIds: string[];
    maxCards: number;
    meaning: ReelCardMeaning;
    showIpa: boolean;
    showPart: boolean;
    showExample: boolean;
    style: ReelCardStyle;
    /** Minimum time on screen. */
    minMs: number;
  };
  brand: {
    /** Big title over the first seconds ("This song teaches you 5 words"). */
    hook: string;
    hookMs: number;
    /** Song title + artist chip at the top. */
    showSongTitle: boolean;
    /** Small text in a corner for the whole reel (empty = none). */
    watermark: string;
    logo: ReelAssetRef | null;
    progressBar: boolean;
    ctaEnabled: boolean;
    ctaTitle: string;
    ctaSubtitle: string;
    /** End card over the last ms of the clip. */
    ctaMs: number;
  };
  output: {
    fps: 30 | 60;
    quality: ReelQuality;
    resolution: ReelResolution;
  };
}

export interface ReelsDoc {
  version: 1;
  reels: ReelSpec[];
}

export const REEL_LIMITS = {
  minClipMs: 2000,
  maxClipMs: 10 * 60 * 1000,
  maxReels: 50,
  maxImages: 30,
  maxCards: 12,
  nameLength: 80,
  hookLength: 140,
  ctaLength: 120,
  watermarkLength: 60,
};

/** Asset ids are content hashes with the original extension (`reels/assets/<id>`). */
export const REEL_ASSET_ID = /^[a-f0-9]{24}\.(mp4|m4v|mov|webm|jpg|jpeg|png|webp)$/;
export const REEL_VIDEO_EXTENSIONS = ["mp4", "m4v", "mov", "webm"] as const;
export const REEL_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export type ReelAssetKind = "video" | "image";

export function reelAssetKind(assetId: string): ReelAssetKind | null {
  const match = REEL_ASSET_ID.exec(assetId);
  if (!match) return null;
  return (REEL_VIDEO_EXTENSIONS as readonly string[]).includes(match[1]) ? "video" : "image";
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export interface ReelTemplate {
  id: ReelTemplateId;
  labelFa: string;
  labelEn: string;
  descriptionFa: string;
  descriptionEn: string;
  apply(spec: ReelSpec): ReelSpec;
}

function withStyle(
  spec: ReelSpec,
  patch: {
    text?: Partial<ReelSpec["text"]>;
    cards?: Partial<ReelSpec["cards"]>;
    brand?: Partial<ReelSpec["brand"]>;
    background?: Partial<ReelSpec["background"]>;
  },
  id: ReelTemplateId,
): ReelSpec {
  return {
    ...spec,
    templateId: id,
    text: { ...spec.text, ...patch.text },
    cards: { ...spec.cards, ...patch.cards },
    brand: { ...spec.brand, ...patch.brand },
    background: { ...spec.background, ...patch.background },
  };
}

/** Templates change the look only — never the clip, the media or the texts the operator typed. */
export const REEL_TEMPLATES: readonly ReelTemplate[] = [
  {
    id: "karaoke",
    labelFa: "کارائوکه",
    labelEn: "Karaoke",
    descriptionFa: "سطر بزرگ وسط تصویر، معنی زیرش و نوار پیشرفت خواندن",
    descriptionEn: "Big centred line, meaning below, a fill bar following the singing",
    apply: (spec) =>
      withStyle(
        spec,
        {
          text: {
            position: "center",
            sizePct: 7,
            translationSizePct: 4.6,
            box: "shadow",
            animation: "pop",
            karaokeBar: true,
            highlightWords: true,
            showNeighbours: true,
            showOriginal: true,
          },
          cards: { enabled: false },
          brand: { progressBar: true },
          background: { dim: 0.45, blur: 0 },
        },
        "karaoke",
      ),
  },
  {
    id: "word",
    labelFa: "واژه‌آموز",
    labelEn: "Word teacher",
    descriptionFa: "کارت واژه بزرگ در میانه، سطر و معنی پایین تصویر",
    descriptionEn: "A large word card in the middle, the line and meaning below",
    apply: (spec) =>
      withStyle(
        spec,
        {
          text: {
            position: "bottom",
            sizePct: 5.6,
            translationSizePct: 4,
            box: "box",
            animation: "slide",
            karaokeBar: false,
            highlightWords: true,
            showNeighbours: false,
            showOriginal: true,
          },
          cards: { enabled: true, style: "light", showIpa: true, showPart: true, showExample: false },
          brand: { progressBar: true },
          background: { dim: 0.35, blur: 6 },
        },
        "word",
      ),
  },
  {
    id: "cinema",
    labelFa: "سینمایی",
    labelEn: "Cinema",
    descriptionFa: "زیرنویس دوزبانه پایین، بدون کادر، فضای فیلم‌گونه",
    descriptionEn: "Bilingual subtitles at the bottom, no boxes, a film look",
    apply: (spec) =>
      withStyle(
        spec,
        {
          text: {
            position: "bottom",
            sizePct: 5,
            translationSizePct: 4.2,
            box: "outline",
            animation: "fade",
            karaokeBar: false,
            highlightWords: false,
            showNeighbours: false,
            showOriginal: true,
          },
          cards: { enabled: false },
          brand: { progressBar: false },
          background: { dim: 0.2, blur: 0 },
        },
        "cinema",
      ),
  },
  {
    id: "minimal",
    labelFa: "مینیمال",
    labelEn: "Minimal",
    descriptionFa: "متن کوچک و تمیز، فقط معنی؛ تصویر پس‌زمینه دیده می‌شود",
    descriptionEn: "Small clean text, meaning only; lets the background breathe",
    apply: (spec) =>
      withStyle(
        spec,
        {
          text: {
            position: "bottom",
            sizePct: 4.4,
            translationSizePct: 4.4,
            box: "none",
            animation: "fade",
            karaokeBar: false,
            highlightWords: false,
            showNeighbours: false,
            showOriginal: false,
            translation: "fa",
          },
          cards: { enabled: false },
          brand: { progressBar: false },
          background: { dim: 0.25, blur: 0 },
        },
        "minimal",
      ),
  },
  {
    id: "hook",
    labelFa: "قلاب تبلیغاتی",
    labelEn: "Promo hook",
    descriptionFa: "تیتر جذاب بالا، کارت واژه، نوار پیشرفت و کارت دعوت پایانی",
    descriptionEn: "Catchy title on top, word cards, progress bar and an end card",
    apply: (spec) =>
      withStyle(
        spec,
        {
          text: {
            position: "center",
            sizePct: 6.2,
            translationSizePct: 4.4,
            box: "box",
            animation: "pop",
            karaokeBar: false,
            highlightWords: true,
            showNeighbours: false,
            showOriginal: true,
          },
          cards: { enabled: true, style: "accent", showIpa: true, showPart: false, showExample: false },
          brand: { progressBar: true, ctaEnabled: true, hookMs: 4000 },
          background: { dim: 0.5, blur: 10 },
        },
        "hook",
      ),
  },
];

export function templateById(id: string): ReelTemplate {
  return REEL_TEMPLATES.find((template) => template.id === id) ?? REEL_TEMPLATES[0];
}

/* ------------------------------------------------------------------ */
/* Defaults + normalisation                                            */
/* ------------------------------------------------------------------ */

export interface ReelSongContext {
  title: string;
  artist: string;
  durationMs: number;
  /** Timed lines in song order (only lines with a start). */
  lines: ReelLine[];
}

export interface ReelLine {
  id: string;
  text: string;
  translationFa: string;
  translationEn: string;
  /** Surface + lexeme of each token (lexeme absent = not a vocabulary word). */
  tokens: { surface: string; lexemeId?: string }[];
  startMs: number;
  endMs: number;
}

export function newReelId(now: number = Date.now(), random: () => number = Math.random): string {
  return `reel-${now.toString(36)}-${Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;
}

/** The strongest ~20 s of the song: the first stretch of timed lines that fills 15–30 s. */
export function suggestClip(lines: readonly ReelLine[], durationMs: number, targetMs = 20_000): { startMs: number; endMs: number } {
  if (lines.length === 0) {
    const end = Math.min(durationMs, targetMs);
    return { startMs: 0, endMs: Math.max(Math.min(durationMs, REEL_LIMITS.minClipMs), end) };
  }
  // Prefer to start at the second line (intros are often instrumental) when the song is long enough.
  const startIndex = lines.length > 4 ? 1 : 0;
  const startMs = Math.max(0, lines[startIndex].startMs - 300);
  let endMs = startMs + targetMs;
  for (let index = startIndex; index < lines.length; index += 1) {
    const end = lines[index].endMs + 400;
    if (end - startMs >= 15_000) {
      endMs = end;
      break;
    }
    endMs = end;
  }
  endMs = Math.min(durationMs, Math.max(endMs, startMs + REEL_LIMITS.minClipMs), startMs + 30_000);
  return { startMs, endMs };
}

export function defaultReelSpec(song: ReelSongContext, options: { now?: number; id?: string; name?: string } = {}): ReelSpec {
  const now = options.now ?? Date.now();
  const clip = suggestClip(song.lines, song.durationMs);
  const base: ReelSpec = {
    id: options.id ?? newReelId(now),
    name: options.name ?? "Reel 1",
    updatedAt: new Date(now).toISOString(),
    templateId: "hook",
    formatId: "9x16",
    clip: { ...clip, fadeInMs: 600, fadeOutMs: 1200, songVolume: 1 },
    background: {
      mode: "cover",
      video: null,
      videoOffsetMs: 0,
      videoVolume: 0,
      images: [],
      slideMs: 4000,
      kenBurns: true,
      transitionMs: 600,
      color: "#151515",
      dim: 0.5,
      blur: 10,
    },
    text: {
      font: "estedad",
      sizePct: 6.2,
      translationSizePct: 4.4,
      showOriginal: true,
      translation: "fa",
      position: "center",
      color: "#ffffff",
      accent: "#f5c518",
      box: "box",
      animation: "pop",
      highlightWords: true,
      karaokeBar: false,
      showNeighbours: false,
    },
    cards: {
      enabled: true,
      source: "highlights",
      lexemeIds: [],
      maxCards: 4,
      meaning: "fa",
      showIpa: true,
      showPart: false,
      showExample: false,
      style: "accent",
      minMs: 2200,
    },
    brand: {
      hook: song.title ? `با «${song.title}» زبان یاد بگیر` : "با آهنگ زبان یاد بگیر",
      hookMs: 4000,
      showSongTitle: true,
      watermark: "Reedance",
      logo: null,
      progressBar: true,
      ctaEnabled: true,
      ctaTitle: "Reedance",
      ctaSubtitle: "یادگیری زبان با آهنگ — همین حالا نصب کن",
      ctaMs: 3000,
    },
    output: { fps: 30, quality: "high", resolution: "full" },
  };
  return templateById("hook").apply(base);
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const isObj = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function num(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}
function text(value: unknown, fallback: string, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : fallback;
}
function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
function color(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}
function asset(value: unknown, kind: ReelAssetKind): ReelAssetRef | null {
  if (!isObj(value) || typeof value.assetId !== "string" || reelAssetKind(value.assetId) !== kind) return null;
  return { assetId: value.assetId, name: text(value.name, value.assetId, 200) || value.assetId };
}

/**
 * Bring a stored / received spec into shape: unknown fields dropped, every
 * value clamped, ids checked. `durationMs` (when known) bounds the clip.
 */
export function normalizeReelSpec(raw: unknown, fallback: ReelSpec, durationMs?: number): ReelSpec {
  const value = isObj(raw) ? raw : {};
  const clipIn = isObj(value.clip) ? value.clip : {};
  const bg = isObj(value.background) ? value.background : {};
  const tx = isObj(value.text) ? value.text : {};
  const cd = isObj(value.cards) ? value.cards : {};
  const br = isObj(value.brand) ? value.brand : {};
  const out = isObj(value.output) ? value.output : {};
  const limit = durationMs && durationMs > 0 ? durationMs : Number.MAX_SAFE_INTEGER;
  let startMs = Math.round(num(clipIn.startMs, fallback.clip.startMs, 0, limit));
  let endMs = Math.round(num(clipIn.endMs, fallback.clip.endMs, 0, limit));
  if (endMs - startMs < REEL_LIMITS.minClipMs) {
    endMs = Math.min(limit, startMs + REEL_LIMITS.minClipMs);
    if (endMs - startMs < REEL_LIMITS.minClipMs) startMs = Math.max(0, endMs - REEL_LIMITS.minClipMs);
  }
  if (endMs - startMs > REEL_LIMITS.maxClipMs) endMs = startMs + REEL_LIMITS.maxClipMs;
  const clipMs = endMs - startMs;
  const images = Array.isArray(bg.images)
    ? bg.images.map((entry) => asset(entry, "image")).filter((entry): entry is ReelAssetRef => entry !== null)
    : fallback.background.images;
  const lexemeIds = Array.isArray(cd.lexemeIds)
    ? [...new Set(cd.lexemeIds.filter((entry): entry is string => typeof entry === "string" && entry.length > 0 && entry.length < 200))].slice(0, 200)
    : fallback.cards.lexemeIds;
  return {
    id: typeof value.id === "string" && /^[a-z0-9-]{3,64}$/.test(value.id) ? value.id : fallback.id,
    name: text(value.name, fallback.name, REEL_LIMITS.nameLength).trim() || fallback.name,
    updatedAt: typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt)) ? value.updatedAt : fallback.updatedAt,
    templateId: pick(
      value.templateId,
      REEL_TEMPLATES.map((template) => template.id),
      fallback.templateId,
    ),
    formatId: pick(
      value.formatId,
      REEL_FORMATS.map((format) => format.id),
      fallback.formatId,
    ),
    clip: {
      startMs,
      endMs,
      fadeInMs: Math.round(num(clipIn.fadeInMs, fallback.clip.fadeInMs, 0, Math.min(5000, clipMs / 2))),
      fadeOutMs: Math.round(num(clipIn.fadeOutMs, fallback.clip.fadeOutMs, 0, Math.min(8000, clipMs / 2))),
      songVolume: num(clipIn.songVolume, fallback.clip.songVolume, 0, 1),
    },
    background: {
      mode: pick(bg.mode, ["video", "images", "cover", "color"] as const, fallback.background.mode),
      video: bg.video === null ? null : (asset(bg.video, "video") ?? fallback.background.video),
      videoOffsetMs: Math.round(num(bg.videoOffsetMs, fallback.background.videoOffsetMs, 0, 24 * 3600_000)),
      videoVolume: num(bg.videoVolume, fallback.background.videoVolume, 0, 1),
      images: images.slice(0, REEL_LIMITS.maxImages),
      slideMs: Math.round(num(bg.slideMs, fallback.background.slideMs, 800, 60_000)),
      kenBurns: bool(bg.kenBurns, fallback.background.kenBurns),
      transitionMs: Math.round(num(bg.transitionMs, fallback.background.transitionMs, 0, 3000)),
      color: color(bg.color, fallback.background.color),
      dim: num(bg.dim, fallback.background.dim, 0, 0.85),
      blur: num(bg.blur, fallback.background.blur, 0, 40),
    },
    text: {
      font: pick(
        tx.font,
        REEL_FONTS.map((font) => font.id),
        fallback.text.font,
      ),
      sizePct: num(tx.sizePct, fallback.text.sizePct, 2.5, 12),
      translationSizePct: num(tx.translationSizePct, fallback.text.translationSizePct, 2, 10),
      showOriginal: bool(tx.showOriginal, fallback.text.showOriginal),
      translation: pick(tx.translation, ["fa", "en", "none"] as const, fallback.text.translation),
      position: pick(tx.position, ["top", "center", "bottom"] as const, fallback.text.position),
      color: color(tx.color, fallback.text.color),
      accent: color(tx.accent, fallback.text.accent),
      box: pick(tx.box, ["none", "box", "shadow", "outline"] as const, fallback.text.box),
      animation: pick(tx.animation, ["fade", "pop", "slide", "none"] as const, fallback.text.animation),
      highlightWords: bool(tx.highlightWords, fallback.text.highlightWords),
      karaokeBar: bool(tx.karaokeBar, fallback.text.karaokeBar),
      showNeighbours: bool(tx.showNeighbours, fallback.text.showNeighbours),
    },
    cards: {
      enabled: bool(cd.enabled, fallback.cards.enabled),
      source: pick(cd.source, ["highlights", "lines", "manual"] as const, fallback.cards.source),
      lexemeIds,
      maxCards: Math.round(num(cd.maxCards, fallback.cards.maxCards, 1, REEL_LIMITS.maxCards)),
      meaning: pick(cd.meaning, ["fa", "en", "both"] as const, fallback.cards.meaning),
      showIpa: bool(cd.showIpa, fallback.cards.showIpa),
      showPart: bool(cd.showPart, fallback.cards.showPart),
      showExample: bool(cd.showExample, fallback.cards.showExample),
      style: pick(cd.style, ["light", "dark", "accent"] as const, fallback.cards.style),
      minMs: Math.round(num(cd.minMs, fallback.cards.minMs, 800, 10_000)),
    },
    brand: {
      hook: text(br.hook, fallback.brand.hook, REEL_LIMITS.hookLength),
      hookMs: Math.round(num(br.hookMs, fallback.brand.hookMs, 0, 15_000)),
      showSongTitle: bool(br.showSongTitle, fallback.brand.showSongTitle),
      watermark: text(br.watermark, fallback.brand.watermark, REEL_LIMITS.watermarkLength),
      logo: br.logo === null ? null : (asset(br.logo, "image") ?? fallback.brand.logo),
      progressBar: bool(br.progressBar, fallback.brand.progressBar),
      ctaEnabled: bool(br.ctaEnabled, fallback.brand.ctaEnabled),
      ctaTitle: text(br.ctaTitle, fallback.brand.ctaTitle, REEL_LIMITS.ctaLength),
      ctaSubtitle: text(br.ctaSubtitle, fallback.brand.ctaSubtitle, REEL_LIMITS.ctaLength),
      ctaMs: Math.round(num(br.ctaMs, fallback.brand.ctaMs, 1000, 10_000)),
    },
    output: {
      fps: out.fps === 60 ? 60 : out.fps === 30 ? 30 : fallback.output.fps,
      quality: pick(out.quality, ["medium", "high", "very-high"] as const, fallback.output.quality),
      resolution: pick(out.resolution, ["full", "720"] as const, fallback.output.resolution),
    },
  };
}

/** A neutral fallback used when nothing about the song is known (main process validation). */
export function blankReelSpec(): ReelSpec {
  return defaultReelSpec({ title: "", artist: "", durationMs: 30_000, lines: [] }, { now: 0, id: "reel-blank" });
}

export function normalizeReelsDoc(raw: unknown): ReelsDoc {
  const value = isObj(raw) ? raw : {};
  const list = Array.isArray(value.reels) ? value.reels : [];
  const seen = new Set<string>();
  const reels: ReelSpec[] = [];
  for (const entry of list.slice(0, REEL_LIMITS.maxReels)) {
    const fallback = blankReelSpec();
    const spec = normalizeReelSpec(entry, { ...fallback, id: newReelId() });
    if (seen.has(spec.id)) continue;
    seen.add(spec.id);
    reels.push(spec);
  }
  return { version: 1, reels };
}

/** Every asset a document still uses (the store keeps these). */
export function reelAssetIds(doc: ReelsDoc): string[] {
  const ids = new Set<string>();
  for (const spec of doc.reels) {
    if (spec.background.video) ids.add(spec.background.video.assetId);
    for (const image of spec.background.images) ids.add(image.assetId);
    if (spec.brand.logo) ids.add(spec.brand.logo.assetId);
  }
  return [...ids];
}

/* ------------------------------------------------------------------ */
/* Clip helpers                                                        */
/* ------------------------------------------------------------------ */

export function clipDuration(spec: ReelSpec): number {
  return Math.max(0, spec.clip.endMs - spec.clip.startMs);
}

/** Lines that are (at least partly) heard in the clip. */
export function linesInClip(lines: readonly ReelLine[], spec: ReelSpec): ReelLine[] {
  return lines.filter((line) => line.endMs > spec.clip.startMs && line.startMs < spec.clip.endMs);
}

/** Clip set from a first/last line (with a short lead-in and tail). */
export function clipFromLines(
  lines: readonly ReelLine[],
  firstId: string,
  lastId: string,
  durationMs: number,
  leadMs = 300,
  tailMs = 500,
): { startMs: number; endMs: number } | null {
  const first = lines.findIndex((line) => line.id === firstId);
  const last = lines.findIndex((line) => line.id === lastId);
  if (first < 0 || last < 0) return null;
  const [a, b] = first <= last ? [first, last] : [last, first];
  const startMs = Math.max(0, lines[a].startMs - leadMs);
  let endMs = Math.min(durationMs, lines[b].endMs + tailMs);
  if (endMs - startMs < REEL_LIMITS.minClipMs) endMs = Math.min(durationMs, startMs + REEL_LIMITS.minClipMs);
  return { startMs, endMs };
}

/** Song gain at reel time `tMs` (fade in / out), 0..1 times the song volume. */
export function songGainAt(spec: ReelSpec, tMs: number): number {
  const total = clipDuration(spec);
  if (tMs < 0 || tMs > total) return 0;
  let gain = spec.clip.songVolume;
  if (spec.clip.fadeInMs > 0 && tMs < spec.clip.fadeInMs) gain *= tMs / spec.clip.fadeInMs;
  if (spec.clip.fadeOutMs > 0 && total - tMs < spec.clip.fadeOutMs) gain *= (total - tMs) / spec.clip.fadeOutMs;
  return clamp(gain, 0, 1);
}

/** Position in the background video for reel time `tMs` (loops when the video is shorter). */
export function videoTimeAt(spec: ReelSpec, tMs: number, videoMs: number): number {
  if (videoMs <= 0) return 0;
  const offset = Math.min(spec.background.videoOffsetMs, Math.max(0, videoMs - 100));
  const usable = Math.max(100, videoMs - offset);
  return offset + (Math.max(0, tMs) % usable);
}

/** Which image(s) are on screen at `tMs` and the cross-fade mix towards the next one. */
export function slideAt(count: number, slideMs: number, transitionMs: number, tMs: number): { index: number; next: number; mix: number; localMs: number } {
  if (count <= 0) return { index: -1, next: -1, mix: 0, localMs: 0 };
  const step = Math.max(1, slideMs);
  const slot = Math.floor(Math.max(0, tMs) / step);
  const index = slot % count;
  const next = (slot + 1) % count;
  const localMs = Math.max(0, tMs) - slot * step;
  const fade = Math.min(transitionMs, step / 2);
  const mix = count > 1 && fade > 0 && localMs > step - fade ? (localMs - (step - fade)) / fade : 0;
  return { index, next, mix: clamp(mix, 0, 1), localMs };
}

/** Slow zoom/pan for image `index` at its local time — returns scale and offset (fractions of the frame). */
export function kenBurns(index: number, localMs: number, slideMs: number): { scale: number; dx: number; dy: number } {
  const p = clamp(localMs / Math.max(1, slideMs + 600), 0, 1);
  const directions = [
    [1, 0.4],
    [-1, -0.3],
    [0.5, -1],
    [-0.6, 1],
  ];
  const [x, y] = directions[index % directions.length];
  const zoomIn = index % 2 === 0;
  const scale = zoomIn ? 1.04 + 0.1 * p : 1.14 - 0.1 * p;
  return { scale, dx: x * 0.025 * (p - 0.5), dy: y * 0.025 * (p - 0.5) };
}

/* ------------------------------------------------------------------ */
/* Captions                                                            */
/* ------------------------------------------------------------------ */

export interface CaptionState {
  line: ReelLine;
  index: number;
  previous: ReelLine | null;
  next: ReelLine | null;
  /** 0..1 entrance (1 = fully in). */
  enter: number;
  /** 0..1 exit (1 = gone). */
  exit: number;
  /** 0..1 how far the line has been sung. */
  progress: number;
}

export const CAPTION_IN_MS = 220;
export const CAPTION_OUT_MS = 180;
/** A line stays at least this long (short interjections stay readable). */
export const CAPTION_MIN_MS = 900;

/** The line on screen at reel time `tMs`, with its animation phases. */
export function captionAt(lines: readonly ReelLine[], spec: ReelSpec, tMs: number): CaptionState | null {
  const songMs = spec.clip.startMs + tMs;
  if (tMs < 0 || tMs > clipDuration(spec)) return null;
  let found = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const nextStart = lines[index + 1]?.startMs ?? Number.POSITIVE_INFINITY;
    const end = Math.min(Math.max(line.endMs, line.startMs + CAPTION_MIN_MS), nextStart);
    if (songMs >= line.startMs && songMs < end) {
      found = index;
      break;
    }
  }
  if (found < 0) return null;
  const line = lines[found];
  const nextStart = lines[found + 1]?.startMs ?? Number.POSITIVE_INFINITY;
  const shownEnd = Math.min(Math.max(line.endMs, line.startMs + CAPTION_MIN_MS), nextStart);
  // A line already running when the clip starts is simply there (no entrance).
  const visibleFrom = Math.max(line.startMs, spec.clip.startMs);
  const enter = line.startMs < spec.clip.startMs ? 1 : clamp((songMs - visibleFrom) / CAPTION_IN_MS, 0, 1);
  const gapAfter = nextStart - shownEnd;
  // Back-to-back lines swap without an exit fade; a gap (or the clip end) fades out.
  const exit = gapAfter < 60 && Number.isFinite(nextStart) ? 0 : clamp((songMs - (shownEnd - CAPTION_OUT_MS)) / CAPTION_OUT_MS, 0, 1);
  const sungEnd = Math.max(line.startMs + 1, line.endMs);
  return {
    line,
    index: found,
    previous: lines[found - 1] ?? null,
    next: lines[found + 1] ?? null,
    enter,
    exit,
    progress: clamp((songMs - line.startMs) / (sungEnd - line.startMs), 0, 1),
  };
}

/** Split a line into spans, marking the token surfaces of `highlight` lexemes (case/punctuation kept). */
export function segmentLine(line: Pick<ReelLine, "text" | "tokens">, highlight: ReadonlySet<string>): { text: string; highlighted: boolean }[] {
  const spans: { text: string; highlighted: boolean }[] = [];
  const lower = line.text.toLocaleLowerCase();
  let cursor = 0;
  for (const token of line.tokens) {
    const surface = token.surface.trim();
    if (!surface) continue;
    const at = lower.indexOf(surface.toLocaleLowerCase(), cursor);
    if (at < 0) continue;
    if (!token.lexemeId || !highlight.has(token.lexemeId)) {
      continue;
    }
    if (at > cursor) spans.push({ text: line.text.slice(cursor, at), highlighted: false });
    spans.push({ text: line.text.slice(at, at + surface.length), highlighted: true });
    cursor = at + surface.length;
  }
  if (cursor < line.text.length) spans.push({ text: line.text.slice(cursor), highlighted: false });
  return mergeSpans(spans);
}

function mergeSpans(spans: { text: string; highlighted: boolean }[]): { text: string; highlighted: boolean }[] {
  const merged: { text: string; highlighted: boolean }[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.highlighted === span.highlighted) last.text += span.text;
    else merged.push({ ...span });
  }
  return merged;
}

export interface WrappedWord {
  text: string;
  highlighted: boolean;
  /** Width measured with the current font. */
  width: number;
  /** Touches the previous word with no space (punctuation after a coloured word, "shine,"). */
  glue?: boolean;
}

/** Width of a wrapped row: words plus one space before every word that is not glued. */
export function rowWidth(row: readonly WrappedWord[], space: number): number {
  return row.reduce((sum, word, index) => sum + word.width + (index > 0 && !word.glue ? space : 0), 0);
}

/**
 * Greedy word wrap of spans into lines no wider than `maxWidth`. `measure`
 * returns the width of a string in the current font. A single word wider
 * than the line stays alone on its row (the caller shrinks the font). Pieces
 * with no whitespace between them (a coloured word and its comma) stay
 * together and are drawn without a space.
 */
export function wrapSpans(spans: readonly { text: string; highlighted: boolean }[], maxWidth: number, measure: (value: string) => number): WrappedWord[][] {
  const clusters: WrappedWord[][] = [];
  let spaceBefore = true;
  for (const span of spans) {
    for (const part of span.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        spaceBefore = true;
        continue;
      }
      const word: WrappedWord = { text: part, highlighted: span.highlighted, width: measure(part) };
      if (!spaceBefore && clusters.length > 0) clusters[clusters.length - 1].push({ ...word, glue: true });
      else clusters.push([word]);
      spaceBefore = false;
    }
  }
  const space = measure(" ");
  const rows: WrappedWord[][] = [];
  let row: WrappedWord[] = [];
  let width = 0;
  for (const cluster of clusters) {
    const w = cluster.reduce((sum, word) => sum + word.width, 0);
    const needed = row.length === 0 ? w : width + space + w;
    if (row.length > 0 && needed > maxWidth) {
      rows.push(row);
      row = [...cluster];
      width = w;
    } else {
      row.push(...cluster);
      width = needed;
    }
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/** Plain text wrap (meaning lines, cards). */
export function wrapText(value: string, maxWidth: number, measure: (value: string) => number): string[] {
  return wrapSpans([{ text: value, highlighted: false }], maxWidth, measure).map((row) =>
    row.map((word, index) => (index > 0 && !word.glue ? " " : "") + word.text).join(""),
  );
}

/**
 * Largest font size ≤ `size` (down to `min`) at which `value` wraps into at
 * most `maxRows` rows of `maxWidth`. `measureAt(size)` returns a measure for
 * that size.
 */
export function fitFontSize(
  value: string,
  size: number,
  min: number,
  maxWidth: number,
  maxRows: number,
  measureAt: (size: number) => (text: string) => number,
): number {
  let current = size;
  while (current > min) {
    const measure = measureAt(current);
    const rows = wrapText(value, maxWidth, measure);
    if (rows.length <= maxRows && rows.every((row) => measure(row) <= maxWidth)) return current;
    current = Math.max(min, current - Math.max(1, size * 0.06));
  }
  return min;
}

/* ------------------------------------------------------------------ */
/* Word cards                                                          */
/* ------------------------------------------------------------------ */

export interface ReelWord {
  lexemeId: string;
  lemma: string;
  translationFa: string;
  translationEn: string;
  ipa?: string;
  partFa?: string;
  partEn?: string;
  example?: string;
}

export interface ScheduledCard {
  word: ReelWord;
  /** Reel time. */
  startMs: number;
  endMs: number;
  lineId: string;
}

/** Which lexemes may get a card, in priority order. */
export function cardCandidates(
  spec: ReelSpec,
  clipLines: readonly ReelLine[],
  highlightIds: readonly string[],
  words: ReadonlyMap<string, ReelWord>,
): string[] {
  const known = (id: string): boolean => words.has(id);
  if (spec.cards.source === "manual") return spec.cards.lexemeIds.filter(known);
  if (spec.cards.source === "highlights") {
    const list = highlightIds.filter(known);
    if (list.length > 0) return list;
  }
  // Every vocabulary word heard in the clip, in order of appearance.
  const ids: string[] = [];
  for (const line of clipLines)
    for (const token of line.tokens) if (token.lexemeId && known(token.lexemeId) && !ids.includes(token.lexemeId)) ids.push(token.lexemeId);
  return ids;
}

/**
 * Cards for the clip: each candidate word appears with the first clip line
 * that sings it, for that line (at least `minMs`), never overlapping the next
 * card, the hook or the end card.
 */
export function scheduleCards(
  spec: ReelSpec,
  lines: readonly ReelLine[],
  highlightIds: readonly string[],
  words: ReadonlyMap<string, ReelWord>,
): ScheduledCard[] {
  if (!spec.cards.enabled) return [];
  const total = clipDuration(spec);
  const clipLines = linesInClip(lines, spec);
  const candidates = new Set(cardCandidates(spec, clipLines, highlightIds, words));
  if (candidates.size === 0) return [];
  const ctaStart = spec.brand.ctaEnabled ? Math.max(0, total - spec.brand.ctaMs) : total;
  const hookEnd = spec.brand.hook.trim() && spec.brand.hookMs > 0 ? spec.brand.hookMs : 0;
  const cards: ScheduledCard[] = [];
  const used = new Set<string>();
  for (const line of clipLines) {
    if (cards.length >= spec.cards.maxCards) break;
    const token = line.tokens.find((candidate) => candidate.lexemeId && candidates.has(candidate.lexemeId) && !used.has(candidate.lexemeId));
    if (!token?.lexemeId) continue;
    const word = words.get(token.lexemeId);
    if (!word) continue;
    // Cards wait for the opening hook headline (they would cover it).
    const startMs = Math.max(0, line.startMs - spec.clip.startMs, hookEnd);
    if (startMs >= ctaStart - 600) break;
    // A card the hook pushed to the end of its line would show over the next line: let a later line carry the word.
    if (hookEnd > 0 && line.endMs - spec.clip.startMs - startMs < 700) continue;
    const previous = cards[cards.length - 1];
    if (previous && previous.endMs > startMs) {
      // The earlier card yields, but keeps at least a second on screen.
      previous.endMs = Math.max(previous.startMs + 1000, startMs);
      if (previous.endMs > startMs) continue;
    }
    const endMs = Math.min(ctaStart, Math.max(line.endMs - spec.clip.startMs, startMs + spec.cards.minMs));
    if (endMs - startMs < 700) continue;
    used.add(token.lexemeId);
    cards.push({ word, startMs, endMs, lineId: line.id });
  }
  return cards;
}

export function cardAt(cards: readonly ScheduledCard[], tMs: number): { card: ScheduledCard; enter: number; exit: number } | null {
  for (const card of cards) {
    if (tMs >= card.startMs && tMs < card.endMs) {
      return { card, enter: clamp((tMs - card.startMs) / 260, 0, 1), exit: clamp((tMs - (card.endMs - 220)) / 220, 0, 1) };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Overlays timing                                                     */
/* ------------------------------------------------------------------ */

/** Hook title visibility 0..1 at reel time. */
export function hookAlpha(spec: ReelSpec, tMs: number): number {
  if (!spec.brand.hook.trim() || spec.brand.hookMs <= 0) return 0;
  if (tMs < 0 || tMs > spec.brand.hookMs) return 0;
  const fadeIn = clamp(tMs / 300, 0, 1);
  const fadeOut = clamp((spec.brand.hookMs - tMs) / 400, 0, 1);
  return Math.min(fadeIn, fadeOut);
}

/** End card visibility 0..1 at reel time. */
export function ctaAlpha(spec: ReelSpec, tMs: number): number {
  if (!spec.brand.ctaEnabled) return 0;
  const total = clipDuration(spec);
  const start = Math.max(0, total - spec.brand.ctaMs);
  if (tMs < start) return 0;
  return clamp((tMs - start) / 450, 0, 1);
}

/* ------------------------------------------------------------------ */
/* Checks                                                              */
/* ------------------------------------------------------------------ */

export interface ReelIssue {
  level: "warn" | "info";
  fa: string;
  en: string;
}

/** Hints shown before export (nothing blocks — they are promotion videos). */
export function reelIssues(spec: ReelSpec, lines: readonly ReelLine[], context: { hasCover: boolean; cards: number }): ReelIssue[] {
  const issues: ReelIssue[] = [];
  const total = clipDuration(spec);
  const clipLines = linesInClip(lines, spec);
  if (lines.length === 0)
    issues.push({
      level: "warn",
      fa: "هیچ سطری زمان‌گذاری نشده؛ ویدیو بدون متن آهنگ ساخته می‌شود.",
      en: "No line is timed yet; the video will have no lyrics.",
    });
  else if (clipLines.length === 0) issues.push({ level: "warn", fa: "در این بازه هیچ سطر زمان‌داری نیست.", en: "No timed line falls inside this range." });
  if (spec.formatId === "9x16" && total > 90_000)
    issues.push({
      level: "info",
      fa: "برای ریلز و شورتز معمولاً ویدیوهای زیر ۹۰ ثانیه بهتر دیده می‌شوند.",
      en: "Reels and Shorts under 90 s usually perform better.",
    });
  if (total < 5000) issues.push({ level: "info", fa: "بازه کوتاه‌تر از ۵ ثانیه است.", en: "The range is shorter than 5 seconds." });
  if (spec.background.mode === "video" && !spec.background.video)
    issues.push({ level: "warn", fa: "ویدیوی پس‌زمینه انتخاب نشده.", en: "No background video is chosen." });
  if (spec.background.mode === "images" && spec.background.images.length === 0)
    issues.push({ level: "warn", fa: "هیچ تصویری برای پس‌زمینه انتخاب نشده.", en: "No background image is chosen." });
  if (spec.background.mode === "cover" && !context.hasCover)
    issues.push({ level: "warn", fa: "این پروژه کاور ندارد؛ رنگ پس‌زمینه به کار می‌رود.", en: "This project has no cover; the background colour is used." });
  if (spec.cards.enabled && context.cards === 0)
    issues.push({ level: "info", fa: "در این بازه واژه‌ای برای کارت پیدا نشد.", en: "No word for a card was found in this range." });
  if (spec.text.translation === "none" && !spec.text.showOriginal)
    issues.push({ level: "warn", fa: "نه متن اصلی نمایش داده می‌شود نه معنی.", en: "Neither the line nor its meaning is shown." });
  if (spec.brand.ctaEnabled && spec.brand.ctaMs > total / 2)
    issues.push({ level: "info", fa: "کارت پایانی بیش از نیمی از ویدیو را می‌پوشاند.", en: "The end card covers more than half of the video." });
  return issues;
}

/* ------------------------------------------------------------------ */
/* Subtitles + names                                                   */
/* ------------------------------------------------------------------ */

function srtTime(ms: number): string {
  const value = Math.max(0, Math.round(ms));
  const h = Math.floor(value / 3600_000);
  const m = Math.floor((value % 3600_000) / 60_000);
  const s = Math.floor((value % 60_000) / 1000);
  const rest = value % 1000;
  const pad = (n: number, width = 2): string => String(n).padStart(width, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(rest, 3)}`;
}

/** Subtitles of the clip (reel time), for platforms that take a caption file. */
export function buildSrt(lines: readonly ReelLine[], spec: ReelSpec): string {
  const total = clipDuration(spec);
  const blocks: string[] = [];
  const clipLines = linesInClip(lines, spec);
  clipLines.forEach((line, index) => {
    const nextStart = clipLines[index + 1]?.startMs ?? Number.POSITIVE_INFINITY;
    const start = Math.max(0, line.startMs - spec.clip.startMs);
    const end = Math.min(total, Math.min(Math.max(line.endMs, line.startMs + CAPTION_MIN_MS), nextStart) - spec.clip.startMs);
    if (end <= start) return;
    const rows: string[] = [];
    if (spec.text.showOriginal || spec.text.translation === "none") rows.push(line.text);
    const meaning = spec.text.translation === "fa" ? line.translationFa : spec.text.translation === "en" ? line.translationEn : "";
    if (meaning.trim()) rows.push(meaning);
    if (rows.length === 0) return;
    blocks.push(`${blocks.length + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${rows.join("\n")}`);
  });
  return blocks.length > 0 ? `${blocks.join("\n\n")}\n` : "";
}

/** File name for an export: `<song>-<reel>-<format>.mp4`, ASCII-safe. */
export function reelFileName(songId: string, spec: ReelSpec, extension: "mp4" | "png" | "srt"): string {
  const safe = (value: string): string =>
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  const parts = [safe(songId) || "reel", safe(spec.name), spec.formatId].filter(Boolean);
  return `${parts.join("-")}.${extension}`;
}
