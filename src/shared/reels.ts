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

export const REEL_FONT_IDS = [
  "estedad",
  "vazirmatn",
  "lalezar",
  "nastaliq",
  "montserrat",
  "poppins",
  "anton",
  "bebas",
  "playfair",
  "marker",
  "typewriter",
  "pacifico",
  "sticker",
  "pixel",
  "system",
] as const;
export type ReelFontId = (typeof REEL_FONT_IDS)[number];

export interface ReelFont {
  id: ReelFontId;
  label: string;
  /** CSS family list for canvas `font` (Persian + Latin; Korean falls back to the OS font). */
  family: string;
  /** Weight used for the lyric line and titles. */
  bold: number;
  regular: number;
  /** `fa` = draws Persian itself; `latin` = Persian falls back to Vazirmatn. */
  script: "fa" | "latin";
  /** Row height factor (Nastaliq needs much more room than a Latin face). */
  lineScale: number;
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
    script: "fa",
    lineScale: 1,
    noteFa: "فارسی و لاتین، فونت خود استودیو",
    noteEn: "Persian + Latin, the studio font",
  },
  {
    id: "vazirmatn",
    label: "Vazirmatn",
    family: FALLBACK,
    bold: 700,
    regular: 500,
    script: "fa",
    lineScale: 1,
    noteFa: "فارسی و لاتین، خوانا",
    noteEn: "Persian + Latin, very legible",
  },
  {
    id: "lalezar",
    label: "Lalezar",
    family: `"Lalezar", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "fa",
    lineScale: 1.05,
    noteFa: "تیتر فارسی پررنگ و نمایشی",
    noteEn: "Bold Persian display face",
  },
  {
    id: "nastaliq",
    label: "Nastaliq",
    family: `"Noto Nastaliq Urdu", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    script: "fa",
    lineScale: 1.75,
    noteFa: "نستعلیق شاعرانه برای معنی فارسی",
    noteEn: "Poetic Nastaliq for the Persian meaning",
  },
  {
    id: "montserrat",
    label: "Montserrat",
    family: `"Montserrat", ${FALLBACK}`,
    bold: 800,
    regular: 500,
    script: "latin",
    lineScale: 1,
    noteFa: "لاتین مدرن؛ بهترین فونت زیرنویس ریلز",
    noteEn: "Modern Latin; the classic caption face",
  },
  {
    id: "poppins",
    label: "Poppins",
    family: `"Poppins", ${FALLBACK}`,
    bold: 800,
    regular: 500,
    script: "latin",
    lineScale: 1.05,
    noteFa: "هندسی و گرد، حس خود اینستاگرام",
    noteEn: "Geometric, the native Instagram feel",
  },
  {
    id: "anton",
    label: "Anton",
    family: `"Anton", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1.05,
    noteFa: "فشرده و پرقدرت؛ زیرنویس کلمه‌به‌کلمه",
    noteEn: "Condensed and loud; word-by-word captions",
  },
  {
    id: "bebas",
    label: "Bebas Neue",
    family: `"Bebas Neue", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1,
    noteFa: "پوستر و تایپوگرافی حرکتی",
    noteEn: "Posters and kinetic type",
  },
  {
    id: "playfair",
    label: "Playfair Display",
    family: `"Playfair Display", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    script: "latin",
    lineScale: 1.05,
    noteFa: "لاتین کلاسیک، مجله‌ای و ادبی",
    noteEn: "Classic editorial serif",
  },
  {
    id: "marker",
    label: "Permanent Marker",
    family: `"Permanent Marker", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1.1,
    noteFa: "دست‌نویس با ماژیک",
    noteEn: "Hand-written marker",
  },
  {
    id: "typewriter",
    label: "Courier Prime",
    family: `"Courier Prime", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    script: "latin",
    lineScale: 1.05,
    noteFa: "ماشین تحریر و یادداشت",
    noteEn: "Typewriter and notes",
  },
  {
    id: "pacifico",
    label: "Pacifico",
    family: `"Pacifico", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1.3,
    noteFa: "خط شکسته و عاشقانه",
    noteEn: "Romantic script",
  },
  {
    id: "sticker",
    label: "Luckiest Guy",
    family: `"Luckiest Guy", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1.05,
    noteFa: "استیکری و شاد",
    noteEn: "Playful sticker face",
  },
  {
    id: "pixel",
    label: "Press Start 2P",
    family: `"Press Start 2P", ${FALLBACK}`,
    bold: 400,
    regular: 400,
    script: "latin",
    lineScale: 1.25,
    noteFa: "پیکسلی، بازی‌های ۸ بیتی",
    noteEn: "Pixel, 8-bit arcade",
  },
  {
    id: "system",
    label: "System (Segoe UI)",
    family: `"Segoe UI", ${FALLBACK}`,
    bold: 700,
    regular: 400,
    script: "latin",
    lineScale: 1,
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

export const REEL_BACKGROUND_MODES = ["video", "images", "cover", "color"] as const;
export const REEL_POSITIONS = ["top", "center", "bottom"] as const;
export const REEL_ALIGNS = ["center", "left", "right"] as const;
export const REEL_CASES = ["none", "upper", "lower", "title"] as const;
/** line = the sung line; chunks = 1–5 big words at a time; stack = lyric sheet; poster = stacked words, key words big. */
export const REEL_LAYOUTS = ["line", "chunks", "stack", "poster"] as const;
export const REEL_BOXES = ["none", "rows", "card", "band", "marker", "sticker"] as const;
export const REEL_EFFECTS = ["none", "shadow", "outline", "glow", "neon", "extrude"] as const;
export const REEL_ENTRANCES = ["none", "fade", "pop", "slide", "rise", "drop", "zoom", "blur", "wipe", "typewriter", "bounce"] as const;
export const REEL_EXITS = ["cut", "fade", "rise", "fall", "zoom", "blur"] as const;
export const REEL_WORD_MOTIONS = ["none", "color", "fill", "pop", "bounce", "glow", "underline", "marker", "pill", "reveal"] as const;
export const REEL_BLOCK_MOTIONS = ["none", "breathe", "float", "drift", "sway", "pulse"] as const;
export const REEL_BLANKS = ["off", "highlights", "last"] as const;
export const REEL_TRANSLATIONS = ["fa", "en", "none"] as const;
export const REEL_CARD_SOURCES = ["highlights", "lines", "manual"] as const;
export const REEL_CARD_MEANINGS = ["fa", "en", "both"] as const;
export const REEL_CARD_STYLES = ["light", "dark", "accent", "glass", "outline", "sticker", "paper"] as const;
export const REEL_CARD_REVEALS = ["together", "flip", "typing"] as const;
export const REEL_CARD_POSITIONS = ["auto", "top", "center", "bottom"] as const;
export const REEL_FRAMES = ["none", "player", "vinyl", "cassette", "polaroid", "notes", "chat", "notify", "window", "paper", "film", "tv", "magazine", "bunny", "ears", "joy"] as const;
/** Per-word card row (1.0.72): one small card per word of the sung line, above or below it. */
export const REEL_WORD_ROW_POSITIONS = ["below", "above"] as const;
export const REEL_WORD_ROW_REVEALS = ["sung", "stagger", "together"] as const;
export const REEL_WORD_ROW_WORDS = ["all", "vocab"] as const;
/** Invite-to-install end card (1.0.72). */
export const REEL_INVITE_ANIMS = ["none", "fade", "rise", "drop", "pop", "zoom", "slide", "bounce", "blur", "typewriter"] as const;
export const REEL_INVITE_BACKGROUNDS = ["dim", "blur", "color", "brand", "cover"] as const;
export const REEL_STORES = ["bazaar", "myket", "google-play", "app-store", "web"] as const;
export const REEL_STORE_STYLES = ["badge", "icon"] as const;
export const REEL_INVITE_ALIGNS = ["center", "top", "bottom"] as const;
export const REEL_PARTICLES = ["none", "dust", "notes", "stars", "hearts", "bubbles"] as const;
export const REEL_VISUALIZERS = ["none", "bars", "wave", "ring", "dots"] as const;
export const REEL_FILTERS = ["none", "mono", "noir", "warm", "cool", "vintage", "vivid", "fade"] as const;
export const REEL_BLENDS = ["normal", "color", "multiply", "screen"] as const;
export const REEL_HOOK_STYLES = ["box", "plain", "sticker", "banner", "outline"] as const;
export const REEL_HOOK_POSITIONS = ["top", "center"] as const;
export const REEL_TITLE_STYLES = ["chip", "plain", "corner"] as const;
export const REEL_CORNERS = ["top-left", "top-right"] as const;
export const REEL_PROGRESS_POSITIONS = ["top", "bottom"] as const;
export const REEL_CTA_STYLES = ["full", "card", "pill"] as const;

export type ReelBackgroundMode = (typeof REEL_BACKGROUND_MODES)[number];
export type ReelTextPosition = (typeof REEL_POSITIONS)[number];
export type ReelTextAlign = (typeof REEL_ALIGNS)[number];
export type ReelTextCase = (typeof REEL_CASES)[number];
export type ReelLayout = (typeof REEL_LAYOUTS)[number];
export type ReelTextBox = (typeof REEL_BOXES)[number];
export type ReelTextEffect = (typeof REEL_EFFECTS)[number];
export type ReelEntrance = (typeof REEL_ENTRANCES)[number];
export type ReelExit = (typeof REEL_EXITS)[number];
export type ReelWordMotion = (typeof REEL_WORD_MOTIONS)[number];
export type ReelBlockMotion = (typeof REEL_BLOCK_MOTIONS)[number];
export type ReelBlanks = (typeof REEL_BLANKS)[number];
export type ReelTranslation = (typeof REEL_TRANSLATIONS)[number];
export type ReelCardSource = (typeof REEL_CARD_SOURCES)[number];
export type ReelCardMeaning = (typeof REEL_CARD_MEANINGS)[number];
export type ReelCardStyle = (typeof REEL_CARD_STYLES)[number];
export type ReelCardReveal = (typeof REEL_CARD_REVEALS)[number];
export type ReelCardPosition = (typeof REEL_CARD_POSITIONS)[number];
export type ReelFrame = (typeof REEL_FRAMES)[number];
export type ReelParticles = (typeof REEL_PARTICLES)[number];
export type ReelVisualizer = (typeof REEL_VISUALIZERS)[number];
export type ReelFilter = (typeof REEL_FILTERS)[number];
export type ReelBlend = (typeof REEL_BLENDS)[number];
export type ReelHookStyle = (typeof REEL_HOOK_STYLES)[number];
export type ReelHookPosition = (typeof REEL_HOOK_POSITIONS)[number];
export type ReelTitleStyle = (typeof REEL_TITLE_STYLES)[number];
export type ReelCorner = (typeof REEL_CORNERS)[number];
export type ReelProgressPosition = (typeof REEL_PROGRESS_POSITIONS)[number];
export type ReelCtaStyle = (typeof REEL_CTA_STYLES)[number];
export type ReelWordRowPosition = (typeof REEL_WORD_ROW_POSITIONS)[number];
export type ReelWordRowReveal = (typeof REEL_WORD_ROW_REVEALS)[number];
export type ReelWordRowWords = (typeof REEL_WORD_ROW_WORDS)[number];
export type ReelInviteAnim = (typeof REEL_INVITE_ANIMS)[number];
export type ReelInviteBackground = (typeof REEL_INVITE_BACKGROUNDS)[number];
export type ReelStoreId = (typeof REEL_STORES)[number];
export type ReelStoreStyle = (typeof REEL_STORE_STYLES)[number];
export type ReelInviteAlign = (typeof REEL_INVITE_ALIGNS)[number];
/** The five parts of the invite card, each with its own entrance. */
export const REEL_INVITE_PARTS = ["mark", "title", "subtitle", "button", "stores"] as const;
export type ReelInvitePart = (typeof REEL_INVITE_PARTS)[number];
export type ReelQuality = "medium" | "high" | "very-high";

export const REEL_TEMPLATE_IDS = [
  "brand-bunny",
  "brand-night",
  "brand-cards",
  "brand-pop",
  "word",
  "flashcard",
  "quiz",
  "gloss",
  "player",
  "vinyl",
  "polaroid",
  "nastaliq",
  "cassette",
  "vhs",
  "typewriter",
  "chat",
  "notify",
  "notes",
  "window",
  "sticker",
  "magazine",
  "visualizer",
] as const;
export type ReelTemplateId = (typeof REEL_TEMPLATE_IDS)[number] | "custom";

/** A file copied into the studio's reels store. */
export interface ReelAssetRef {
  assetId: string;
  name: string;
}

export interface ReelSpec {
  id: string;
  name: string;
  updatedAt: string;
  /** The template the look started from (`custom` = a saved style). */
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
    /** Colour grade of the picture. */
    filter: ReelFilter;
    /** Flat colour wash over the picture (duotone with `color`). */
    tint: string;
    tintAmount: number;
    tintBlend: ReelBlend;
    /** Extra zoom of the picture, 1..2, and where the crop sits (-1..1). */
    zoom: number;
    cropX: number;
    cropY: number;
    mirror: boolean;
  };
  text: {
    /** Face of the sung line. */
    font: ReelFontId;
    /** Face of the meaning (Persian faces make sense here). */
    translationFont: ReelFontId;
    /** Lyric size in % of the frame width. */
    sizePct: number;
    /** Meaning size in % of the frame width. */
    translationSizePct: number;
    showOriginal: boolean;
    translation: ReelTranslation;
    /** Meaning above the sung line. */
    translationFirst: boolean;
    position: ReelTextPosition;
    /** Fine vertical shift in % of the frame height. */
    offsetY: number;
    /** Text width in % of the safe width. */
    widthPct: number;
    align: ReelTextAlign;
    case: ReelTextCase;
    lineHeight: number;
    /** Letter spacing in em. */
    letterSpacing: number;
    color: string;
    accent: string;
    translationColor: string;
    layout: ReelLayout;
    /** Words on screen in the chunks layout. */
    chunkWords: number;
    /** Lines before/after the sung one in the stack layout. */
    stackLines: number;
    box: ReelTextBox;
    boxColor: string;
    boxOpacity: number;
    /** Corner radius as a fraction of the row height (0 = square, 1 = pill). */
    boxRadius: number;
    effect: ReelTextEffect;
    effectColor: string;
    effectStrength: number;
    entrance: ReelEntrance;
    exit: ReelExit;
    /** What the sung word does. */
    wordMotion: ReelWordMotion;
    /** Motion of the whole text block. */
    motion: ReelBlockMotion;
    /** Animation speed factor. */
    speed: number;
    /** Size of highlighted words against the rest (1 = same). */
    emphasis: number;
    /** Colour the words of the line that have a card / are highlighted. */
    highlightWords: boolean;
    /** Tiny meaning under each highlighted word. */
    wordGloss: boolean;
    /** «Finish the lyrics»: hide words until they are sung. */
    blanks: ReelBlanks;
    /** Fill bar under the line that follows the singing. */
    karaokeBar: boolean;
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
    /** flip = the word first, the meaning after a flip (guess the meaning). */
    reveal: ReelCardReveal;
    position: ReelCardPosition;
    scale: number;
    /** Chip over the word ("a word from this song"); empty = no chip. */
    label: string;
  };
  brand: {
    /** Big title over the first seconds (\"This song teaches you 5 words\"). Supports {title} {artist} {words} … */
    hook: string;
    hookMs: number;
    hookStyle: ReelHookStyle;
    hookPosition: ReelHookPosition;
    /** Song title + artist at the top. */
    showSongTitle: boolean;
    titleStyle: ReelTitleStyle;
    /** Small text in a corner for the whole reel (empty = none). */
    watermark: string;
    logo: ReelAssetRef | null;
    /** Corner label ("Part 1", "B1", "#Spanish"); empty = none. */
    badge: string;
    badgeCorner: ReelCorner;
    progressBar: boolean;
    progressPosition: ReelProgressPosition;
    ctaEnabled: boolean;
    ctaStyle: ReelCtaStyle;
    ctaTitle: string;
    ctaSubtitle: string;
    /** Button text on the end card (empty = no button). */
    ctaButton: string;
    /** End card over the last ms of the clip. */
    ctaMs: number;
  };
  /** One card per word of the sung line (the meaning of each part of the sentence). */
  wordRow: {
    enabled: boolean;
    position: ReelWordRowPosition;
    /** sung = each card pops when its word is sung; stagger = one after another as the line appears. */
    reveal: ReelWordRowReveal;
    /** all = every word; vocab = only the words that have a lesson entry. */
    words: ReelWordRowWords;
    meaning: "fa" | "en";
    style: ReelCardStyle;
    scale: number;
  };
  /** The invite-to-install end card. Texts (title, subtitle, button) live in `brand`. */
  invite: {
    align: ReelInviteAlign;
    /** Size factors (1 = default). */
    titleSize: number;
    subtitleSize: number;
    buttonSize: number;
    markSize: number;
    stores: ReelStoreId[];
    storeStyle: ReelStoreStyle;
    storeSize: number;
    anim: Record<ReelInvitePart, ReelInviteAnim>;
    /** Delay between the parts' entrances. */
    staggerMs: number;
    background: ReelInviteBackground;
    bgColor: string;
    bgOpacity: number;
    textColor: string;
  };
  decor: {
    /** A designed scene around the text (music player, vinyl, chat, notes…). */
    frame: ReelFrame;
    /** Panel colour of the frame (card, paper, bubble) and the ink on it. */
    frameColor: string;
    frameInk: string;
    grain: number;
    vignette: number;
    scanlines: boolean;
    /** Cinema bars, fraction of the frame height each. */
    letterbox: number;
    /** Inner border width, fraction of the short side. */
    border: number;
    borderColor: string;
    particles: ReelParticles;
    particleAmount: number;
    particleColor: string;
    /** Audio-reactive shapes driven by the song's loudness. */
    visualizer: ReelVisualizer;
    visualizerColor: string;
    /** The block and the picture bump with the beat, 0..1. */
    beatPulse: number;
  };
  output: {
    fps: 30 | 60;
    quality: ReelQuality;
    resolution: ReelResolution;
  };
}

/** A look saved by the operator ("my styles"): everything but the clip, the media and the typed texts. */
export interface ReelStyle {
  id: string;
  name: string;
  look: ReelLook;
}

export interface ReelsDoc {
  version: 1;
  reels: ReelSpec[];
  /** Saved looks, shared by every reel of the project. */
  styles: ReelStyle[];
}

export const REEL_LIMITS = {
  minClipMs: 2000,
  maxClipMs: 10 * 60 * 1000,
  maxReels: 50,
  maxStyles: 30,
  maxImages: 30,
  maxCards: 12,
  nameLength: 80,
  hookLength: 140,
  ctaLength: 240,
  /** Typed line breaks in the invite title and subtitle. */
  ctaLines: 4,
  watermarkLength: 60,
  badgeLength: 40,
  labelLength: 40,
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
/* Looks                                                               */
/* ------------------------------------------------------------------ */

type CardLookKey = "enabled" | "style" | "reveal" | "position" | "scale" | "showIpa" | "showPart" | "showExample" | "meaning";
type BrandLookKey =
  | "hookMs"
  | "hookStyle"
  | "hookPosition"
  | "showSongTitle"
  | "titleStyle"
  | "badgeCorner"
  | "progressBar"
  | "progressPosition"
  | "ctaEnabled"
  | "ctaStyle";
type BackgroundLookKey = "color" | "dim" | "blur" | "filter" | "tint" | "tintAmount" | "tintBlend" | "kenBurns";

/** The design part of a reel: what templates, palettes and saved styles change. */
export interface ReelLook {
  text: ReelSpec["text"];
  decor: ReelSpec["decor"];
  wordRow: ReelSpec["wordRow"];
  cards: Pick<ReelSpec["cards"], CardLookKey>;
  brand: Pick<ReelSpec["brand"], BrandLookKey>;
  background: Pick<ReelSpec["background"], BackgroundLookKey>;
}

export interface ReelLookPatch {
  text?: Partial<ReelLook["text"]>;
  decor?: Partial<ReelLook["decor"]>;
  wordRow?: Partial<ReelLook["wordRow"]>;
  cards?: Partial<ReelLook["cards"]>;
  brand?: Partial<ReelLook["brand"]>;
  background?: Partial<ReelLook["background"]>;
}

const CARD_LOOK_KEYS: readonly CardLookKey[] = ["enabled", "style", "reveal", "position", "scale", "showIpa", "showPart", "showExample", "meaning"];
const BRAND_LOOK_KEYS: readonly BrandLookKey[] = [
  "hookMs",
  "hookStyle",
  "hookPosition",
  "showSongTitle",
  "titleStyle",
  "badgeCorner",
  "progressBar",
  "progressPosition",
  "ctaEnabled",
  "ctaStyle",
];
const BACKGROUND_LOOK_KEYS: readonly BackgroundLookKey[] = ["color", "dim", "blur", "filter", "tint", "tintAmount", "tintBlend", "kenBurns"];

function pickKeys<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const key of keys) out[key] = value[key];
  return out;
}

/** The neutral look every template starts from (so nothing of the previous template lingers). */
export function baseLook(): ReelLook {
  return {
    text: {
      font: "estedad",
      translationFont: "estedad",
      sizePct: 6.2,
      translationSizePct: 4.4,
      showOriginal: true,
      translation: "fa",
      translationFirst: false,
      position: "center",
      offsetY: 0,
      widthPct: 94,
      align: "center",
      case: "none",
      lineHeight: 1.3,
      letterSpacing: 0,
      color: "#ffffff",
      accent: "#f5c518",
      translationColor: "#ffffff",
      layout: "line",
      chunkWords: 3,
      stackLines: 1,
      box: "none",
      boxColor: "#000000",
      boxOpacity: 0.62,
      boxRadius: 0.3,
      effect: "shadow",
      effectColor: "#000000",
      effectStrength: 0.6,
      entrance: "fade",
      exit: "fade",
      wordMotion: "none",
      motion: "none",
      speed: 1,
      emphasis: 1,
      highlightWords: true,
      wordGloss: false,
      blanks: "off",
      karaokeBar: false,
    },
    decor: {
      frame: "none",
      frameColor: "#ffffff",
      frameInk: "#141414",
      grain: 0,
      vignette: 0,
      scanlines: false,
      letterbox: 0,
      border: 0,
      borderColor: "#ffffff",
      particles: "none",
      particleAmount: 0.4,
      particleColor: "#ffffff",
      visualizer: "none",
      visualizerColor: "#ffffff",
      beatPulse: 0,
    },
    wordRow: { enabled: false, position: "below", reveal: "sung", words: "all", meaning: "fa", style: "light", scale: 1 },
    cards: { enabled: false, style: "accent", reveal: "together", position: "auto", scale: 1, showIpa: true, showPart: false, showExample: false, meaning: "fa" },
    brand: {
      hookMs: 4000,
      hookStyle: "box",
      hookPosition: "top",
      showSongTitle: true,
      titleStyle: "chip",
      badgeCorner: "top-right",
      progressBar: true,
      progressPosition: "top",
      ctaEnabled: true,
      ctaStyle: "full",
    },
    background: { color: "#151515", dim: 0.4, blur: 0, filter: "none", tint: "#000000", tintAmount: 0, tintBlend: "normal", kenBurns: true },
  };
}

export function reelLook(spec: ReelSpec): ReelLook {
  return {
    text: { ...spec.text },
    decor: { ...spec.decor },
    wordRow: { ...spec.wordRow },
    cards: pickKeys(spec.cards, CARD_LOOK_KEYS),
    brand: pickKeys(spec.brand, BRAND_LOOK_KEYS),
    background: pickKeys(spec.background, BACKGROUND_LOOK_KEYS),
  };
}

export function mergeLook(look: ReelLook, patch: ReelLookPatch): ReelLook {
  return {
    text: { ...look.text, ...patch.text },
    decor: { ...look.decor, ...patch.decor },
    wordRow: { ...look.wordRow, ...patch.wordRow },
    cards: { ...look.cards, ...patch.cards },
    brand: { ...look.brand, ...patch.brand },
    background: { ...look.background, ...patch.background },
  };
}

/** Put a look on a reel: the clip, the media, the typed texts and the output stay. */
export function withLook(spec: ReelSpec, look: ReelLook, templateId: ReelTemplateId): ReelSpec {
  return {
    ...spec,
    templateId,
    text: { ...look.text },
    decor: { ...look.decor },
    wordRow: { ...look.wordRow },
    cards: { ...spec.cards, ...pickKeys(look.cards, CARD_LOOK_KEYS) },
    brand: { ...spec.brand, ...pickKeys(look.brand, BRAND_LOOK_KEYS) },
    background: { ...spec.background, ...pickKeys(look.background, BACKGROUND_LOOK_KEYS) },
  };
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export type ReelTemplateCategory = "brand" | "learn" | "aesthetic" | "retro" | "social" | "promo";

export const REEL_TEMPLATE_CATEGORIES: readonly { id: ReelTemplateCategory; fa: string; en: string }[] = [
  { id: "brand", fa: "امضای ری‌دنس", en: "Reedance signature" },
  { id: "learn", fa: "آموزشی", en: "Learning" },
  { id: "aesthetic", fa: "زیبا و آرام", en: "Aesthetic" },
  { id: "retro", fa: "رترو", en: "Retro" },
  { id: "social", fa: "رابط گوشی", en: "Phone UI" },
  { id: "promo", fa: "تبلیغاتی", en: "Promo" },
];

export interface ReelTemplate {
  id: Exclude<ReelTemplateId, "custom">;
  category: ReelTemplateCategory;
  labelFa: string;
  labelEn: string;
  descriptionFa: string;
  descriptionEn: string;
  /** Applied on top of `baseLook()`. */
  patch: ReelLookPatch;
  apply(spec: ReelSpec): ReelSpec;
}

function template(entry: Omit<ReelTemplate, "apply">): ReelTemplate {
  return { ...entry, apply: (spec) => withLook(spec, mergeLook(baseLook(), entry.patch), entry.id) };
}

/** Templates change the look only — never the clip, the media or the texts the operator typed. */
export const REEL_TEMPLATES: readonly ReelTemplate[] = [
  template({
    id: "brand-bunny",
    category: "brand",
    labelFa: "خرگوش ری‌دنس",
    labelEn: "Reedance bunny",
    descriptionFa: "امضای ری‌دنس: کارت سفید با گوش‌های خرگوش که از پشتش سرک می‌کشند، رنگ آبی برند، فونت استداد",
    descriptionEn: "The Reedance signature: a white card with the bunny's ears peeking over it, brand blue, Estedad",
    patch: {
      text: { font: "estedad", translationFont: "estedad", sizePct: 6.4, translationSizePct: 4.4, color: "#102d5c", accent: "#0090ff", translationColor: "#3c5a86", effect: "none", entrance: "pop", exit: "fade", wordMotion: "pill", emphasis: 1.08 },
      decor: { frame: "bunny", frameColor: "#ffffff", frameInk: "#102d5c", particles: "dust", particleAmount: 0.25, particleColor: "#ffffff", beatPulse: 0.25 },
      wordRow: { enabled: false },
      cards: { style: "light" },
      brand: { showSongTitle: true, titleStyle: "chip", progressBar: true, progressPosition: "top", hookStyle: "sticker", ctaStyle: "full" },
      background: { color: "#0090ff", dim: 0.1, blur: 6, tint: "#0090ff", tintAmount: 0.82, tintBlend: "color", kenBurns: true },
    },
  }),
  template({
    id: "brand-night",
    category: "brand",
    labelFa: "شب آبی ری‌دنس",
    labelEn: "Reedance night",
    descriptionFa: "سرمه‌ای عمیق برند، متن سفید درشت، گوش‌های خرگوش در پایین کادر و ستاره‌های ریز",
    descriptionEn: "Deep brand navy, big white lyrics, the bunny's ears rising from the bottom edge, tiny stars",
    patch: {
      text: { font: "estedad", translationFont: "estedad", sizePct: 7, translationSizePct: 4.6, color: "#ffffff", accent: "#9bc4ff", translationColor: "#cfe2ff", effect: "glow", effectColor: "#0090ff", effectStrength: 0.45, entrance: "rise", wordMotion: "fill", position: "center", offsetY: -6 },
      decor: { frame: "ears", frameColor: "#ffffff", frameInk: "#0090ff", particles: "stars", particleAmount: 0.35, particleColor: "#9bc4ff", vignette: 0.35 },
      brand: { showSongTitle: true, titleStyle: "plain", progressBar: true, ctaStyle: "full" },
      background: { color: "#102d5c", dim: 0.35, blur: 18, tint: "#102d5c", tintAmount: 0.85, tintBlend: "color" },
    },
  }),
  template({
    id: "brand-cards",
    category: "brand",
    labelFa: "کلمه‌به‌کلمهٔ ری‌دنس",
    labelEn: "Reedance word by word",
    descriptionFa: "سطر روی کارت خرگوش و زیرش کارت معنی تک‌تک کلمه‌ها، هر کدام وقتی خوانده می‌شود",
    descriptionEn: "The line on the bunny card with a meaning card for every word below it, each as it is sung",
    patch: {
      text: { font: "estedad", translationFont: "estedad", sizePct: 6, translationSizePct: 4, color: "#102d5c", accent: "#0090ff", translationColor: "#3c5a86", effect: "none", entrance: "pop", wordMotion: "underline" },
      decor: { frame: "bunny", frameColor: "#ffffff", frameInk: "#102d5c" },
      wordRow: { enabled: true, position: "below", reveal: "sung", words: "all", meaning: "fa", style: "accent", scale: 1 },
      brand: { showSongTitle: true, titleStyle: "chip", progressBar: true },
      background: { color: "#0090ff", dim: 0.1, blur: 8, tint: "#0090ff", tintAmount: 0.85, tintBlend: "color" },
    },
  }),
  template({
    id: "brand-pop",
    category: "brand",
    labelFa: "پاپ ری‌دنس",
    labelEn: "Reedance pop",
    descriptionFa: "زمینهٔ روشن کاغذی، نوار آبی برند پشت سطر، گوش‌های آبی خرگوش و حرکت شاد",
    descriptionEn: "Light paper ground, a brand-blue band behind the line, blue bunny ears and a cheerful bounce",
    patch: {
      text: { font: "estedad", translationFont: "estedad", sizePct: 6.8, translationSizePct: 4.4, color: "#ffffff", accent: "#ffe14d", translationColor: "#102d5c", box: "rows", boxColor: "#0090ff", boxOpacity: 1, boxRadius: 0.35, effect: "none", entrance: "bounce", wordMotion: "pop", motion: "float" },
      decor: { frame: "ears", frameColor: "#0090ff", frameInk: "#ffffff", particles: "bubbles", particleAmount: 0.3, particleColor: "#0090ff" },
      wordRow: { enabled: false, style: "outline" },
      brand: { showSongTitle: true, titleStyle: "chip", progressBar: true },
      background: { color: "#f7f7fa", dim: 0, blur: 0, tint: "#f7f7fa", tintAmount: 0.9, tintBlend: "normal", kenBurns: false },
    },
  }),
  template({
    id: "word",
    category: "learn",
    labelFa: "واژه‌آموز",
    labelEn: "Word teacher",
    descriptionFa: "کارت واژه بزرگ در میانه، سطر و معنی پایین تصویر",
    descriptionEn: "A large word card in the middle, the line and meaning below",
    patch: {
      text: { position: "bottom", sizePct: 5.6, translationSizePct: 4, box: "rows", effect: "none", entrance: "slide" },
      cards: { enabled: true, style: "light", showIpa: true, showPart: true, position: "center" },
      background: { dim: 0.35, blur: 6 },
    },
  }),
  template({
    id: "flashcard",
    category: "learn",
    labelFa: "فلش‌کارت",
    labelEn: "Flashcard",
    descriptionFa: "اول خود واژه، بعد کارت برمی‌گردد و معنی را نشان می‌دهد (حدس بزن!)",
    descriptionEn: "The word first, then the card flips to its meaning (guess it!)",
    patch: {
      text: { position: "bottom", sizePct: 5, translationSizePct: 3.8, box: "card", boxOpacity: 0.7, effect: "none", entrance: "rise", wordMotion: "underline" },
      cards: { enabled: true, style: "paper", reveal: "flip", showIpa: true, showPart: true, showExample: true, position: "center", scale: 1.15 },
      background: { dim: 0.55, blur: 14, filter: "mono" },
      brand: { hookStyle: "sticker" },
    },
  }),
  template({
    id: "quiz",
    category: "learn",
    labelFa: "جای خالی (کامل کن)",
    labelEn: "Finish the lyrics",
    descriptionFa: "واژه‌های مهم تا لحظهٔ خوانده‌شدن خالی می‌مانند؛ چالش کامنت‌خور",
    descriptionEn: "Key words stay blank until they are sung — a comment magnet",
    patch: {
      text: { sizePct: 7, box: "rows", boxRadius: 0.5, effect: "none", entrance: "pop", wordMotion: "pop", blanks: "highlights", emphasis: 1.15 },
      brand: { hookStyle: "banner", hookMs: 3500 },
      background: { dim: 0.55, blur: 8 },
    },
  }),
  template({
    id: "gloss",
    category: "learn",
    labelFa: "معنی زیر واژه",
    labelEn: "Word glosses",
    descriptionFa: "معنی فارسی کوچک زیر هر واژهٔ مهم، همان لحظه که خوانده می‌شود",
    descriptionEn: "A small Persian meaning under every key word as it is sung",
    patch: {
      text: { sizePct: 6.6, translationSizePct: 3.8, wordGloss: true, wordMotion: "glow", effect: "shadow", entrance: "fade", emphasis: 1.1 },
      background: { dim: 0.55, blur: 4 },
    },
  }),
  template({
    id: "player",
    category: "aesthetic",
    labelFa: "کارت پلیر موسیقی",
    labelEn: "Music player card",
    descriptionFa: "کارت پخش‌کننده با کاور، نوار زمان و دکمه‌ها؛ متن داخل کارت",
    descriptionEn: "A player card with cover, scrubber and buttons; lyrics inside",
    patch: {
      text: { font: "poppins", sizePct: 5.4, translationSizePct: 3.8, align: "left", effect: "none", entrance: "rise", wordMotion: "color" },
      decor: { frame: "player", frameColor: "#121212", frameInk: "#ffffff" },
      background: { dim: 0.35, blur: 30 },
      brand: { showSongTitle: false, progressBar: false },
    },
  }),
  template({
    id: "vinyl",
    category: "aesthetic",
    labelFa: "صفحهٔ گرامافون",
    labelEn: "Vinyl record",
    descriptionFa: "صفحه از جلد آلبوم بیرون می‌آید و می‌چرخد؛ شیارها، برق نور و برچسب با کاور",
    descriptionEn: "The record slides out of its sleeve and spins: grooves, a light sheen and the cover on the label",
    patch: {
      text: { font: "playfair", sizePct: 6, translationSizePct: 4, effect: "shadow", entrance: "fade", wordMotion: "color", accent: "#f2c46d" },
      decor: { frame: "vinyl", frameColor: "#101010", frameInk: "#f4efe6", grain: 0.22, vignette: 0.4 },
      background: { dim: 0.55, blur: 26, tint: "#3b1f5c", tintAmount: 0.35, tintBlend: "color" },
      brand: { showSongTitle: false },
    },
  }),
  template({
    id: "polaroid",
    category: "aesthetic",
    labelFa: "پولاروید",
    labelEn: "Polaroid",
    descriptionFa: "سه عکس پولاروید روی هم، عکس جلو کم‌کم ظاهر می‌شود، چسب کاغذی و دست‌خط",
    descriptionEn: "Three stacked instant photos, the front one develops, washi tape and a handwritten caption",
    patch: {
      text: { font: "marker", sizePct: 6.4, translationSizePct: 4.2, effect: "shadow", effectStrength: 0.5, entrance: "rise", wordMotion: "color", accent: "#ffcf5a" },
      decor: { frame: "polaroid", frameColor: "#fbfaf6", frameInk: "#2b2b2b", grain: 0.25, vignette: 0.3 },
      background: { dim: 0.45, blur: 22, filter: "warm" },
      brand: { showSongTitle: false },
    },
  }),
  template({
    id: "nastaliq",
    category: "aesthetic",
    labelFa: "شعر نستعلیق",
    labelEn: "Nastaliq poem",
    descriptionFa: "معنی فارسی بزرگ با خط نستعلیق، متن اصلی کوچک بالای آن",
    descriptionEn: "The Persian meaning large in Nastaliq, the sung line small above",
    patch: {
      text: {
        translationFont: "nastaliq",
        sizePct: 4.2,
        translationSizePct: 6.8,
        color: "#f3e9d2",
        translationColor: "#ffffff",
        accent: "#e0b354",
        effect: "shadow",
        entrance: "fade",
        exit: "fade",
        speed: 0.7,
        highlightWords: false,
      },
      decor: { vignette: 0.6, grain: 0.15, border: 0.012, borderColor: "#e0b354" },
      background: { dim: 0.6, blur: 12, filter: "warm" },
    },
  }),
  template({
    id: "cassette",
    category: "retro",
    labelFa: "نوار کاست",
    labelEn: "Cassette",
    descriptionFa: "کاست با قرقره‌های چرخان و برچسب دست‌نویس",
    descriptionEn: "A cassette with spinning reels and a hand-written label",
    patch: {
      text: { font: "typewriter", sizePct: 5.6, translationSizePct: 4, effect: "shadow", entrance: "typewriter", wordMotion: "color" },
      decor: { frame: "cassette", frameColor: "#f2e6cf", frameInk: "#2b1d0e", grain: 0.35 },
      background: { dim: 0.55, blur: 16, filter: "vintage", color: "#2b1d0e" },
      brand: { showSongTitle: false },
    },
  }),
  template({
    id: "vhs",
    category: "retro",
    labelFa: "تلویزیون قدیمی (VHS)",
    labelEn: "Old TV (VHS)",
    descriptionFa: "صفحهٔ تلویزیون لامپی، خطوط اسکن و دانه؛ زیرنویس زرد",
    descriptionEn: "A CRT screen with scanlines and grain; yellow subtitles",
    patch: {
      text: { font: "typewriter", position: "bottom", sizePct: 5.2, translationSizePct: 4.2, color: "#fff36b", accent: "#ffffff", effect: "outline", entrance: "none", exit: "cut" },
      decor: { frame: "tv", frameColor: "#1d1b19", scanlines: true, grain: 0.45, vignette: 0.5 },
      background: { dim: 0.2, filter: "vintage" },
    },
  }),
  template({
    id: "typewriter",
    category: "retro",
    labelFa: "ماشین تحریر",
    labelEn: "Typewriter",
    descriptionFa: "کاغذ خط‌دار، حروف ماشین تحریر که تایپ می‌شوند",
    descriptionEn: "Ruled paper with typewriter letters typing themselves",
    patch: {
      text: {
        font: "typewriter",
        translationFont: "vazirmatn",
        sizePct: 5.6,
        translationSizePct: 4.2,
        align: "left",
        effect: "none",
        entrance: "typewriter",
        color: "#1d2a4d",
        accent: "#c0392b",
        translationColor: "#3c3c3c",
      },
      decor: { frame: "paper", frameColor: "#fbf7ec", frameInk: "#1d2a4d", grain: 0.2 },
      brand: { showSongTitle: false },
    },
  }),
  template({
    id: "chat",
    category: "social",
    labelFa: "پیام‌رسان",
    labelEn: "Messenger",
    descriptionFa: "صفحهٔ کامل پیام‌رسان: سرصفحه با «در حال نوشتن…»، حباب با دُم و تیک، نوار پیام پایین",
    descriptionEn: "A full messenger screen: header with “typing…”, bubbles with tails and ticks, a message bar",
    patch: {
      text: { font: "poppins", sizePct: 4.6, translationSizePct: 4, color: "#111111", accent: "#2f7cf6", translationColor: "#ffffff", effect: "none", entrance: "pop", wordMotion: "color" },
      decor: { frame: "chat", frameColor: "#ffffff", frameInk: "#111111" },
      background: { dim: 0.2, blur: 30, tint: "#d9e6f5", tintAmount: 0.6, tintBlend: "normal" },
      brand: { showSongTitle: false, progressBar: false },
    },
  }),
  template({
    id: "notify",
    category: "social",
    labelFa: "اعلان صفحهٔ قفل",
    labelEn: "Lock screen",
    descriptionFa: "صفحهٔ قفل کامل: نوار وضعیت، تاریخ و ساعت درشت، اعلان‌های روی هم و دکمه‌های چراغ‌قوه و دوربین",
    descriptionEn: "A full lock screen: status bar, date and a big clock, stacked notifications, torch and camera buttons",
    patch: {
      text: { font: "poppins", sizePct: 4.2, translationSizePct: 3.8, effect: "none", entrance: "drop" },
      decor: { frame: "notify", frameColor: "#ffffff", frameInk: "#111111" },
      background: { dim: 0.2, blur: 16 },
      brand: { showSongTitle: false, progressBar: false },
    },
  }),
  template({
    id: "notes",
    category: "social",
    labelFa: "یادداشت گوشی",
    labelEn: "Phone notes",
    descriptionFa: "متن آهنگ در برنامهٔ یادداشت تایپ می‌شود",
    descriptionEn: "The lyrics are typed into a notes app",
    patch: {
      text: { font: "system", sizePct: 4.8, translationSizePct: 3.8, align: "left", effect: "none", entrance: "typewriter", accent: "#e8a400", color: "#1c1c1e" },
      decor: { frame: "notes", frameColor: "#fffdf6", frameInk: "#1c1c1e" },
      brand: { showSongTitle: false, progressBar: false },
    },
  }),
  template({
    id: "window",
    category: "social",
    labelFa: "پنجرهٔ رترو",
    labelEn: "Retro window",
    descriptionFa: "پنجرهٔ دسکتاپ قدیمی با نوار عنوان؛ حس اینترنت دههٔ ۲۰۰۰",
    descriptionEn: "An old desktop window with a title bar — 2000s internet",
    patch: {
      text: { font: "typewriter", sizePct: 5.2, translationSizePct: 4, effect: "none", entrance: "typewriter", color: "#111111", accent: "#0050ef" },
      decor: { frame: "window", frameColor: "#c0c0c0", frameInk: "#111111" },
      background: { dim: 0.3, color: "#008080" },
      brand: { showSongTitle: false },
    },
  }),
  template({
    id: "sticker",
    category: "promo",
    labelFa: "استیکر شاد",
    labelEn: "Joy stickers",
    descriptionFa: "استیکرهای برش‌خورده با لبهٔ سفید (شکلک، ستاره، قلب، صاعقه) که یکی‌یکی می‌پرند و می‌رقصند",
    descriptionEn: "Die-cut stickers with white edges (smiley, burst, heart, bolt) popping in one by one and wobbling",
    patch: {
      text: {
        font: "sticker",
        layout: "chunks",
        chunkWords: 3,
        case: "upper",
        sizePct: 8.4,
        box: "sticker",
        boxColor: "#ffffff",
        boxOpacity: 1,
        color: "#111111",
        accent: "#ff3d8b",
        effect: "none",
        entrance: "bounce",
        wordMotion: "bounce",
        translationColor: "#ffffff",
      },
      decor: { frame: "joy", frameColor: "#ffd23f", frameInk: "#111111", particles: "none" },
      cards: { enabled: true, style: "sticker" },
      brand: { hookStyle: "sticker" },
      background: { dim: 0.25 },
    },
  }),
  template({
    id: "magazine",
    category: "promo",
    labelFa: "جلد مجله",
    labelEn: "Magazine cover",
    descriptionFa: "نام برند بزرگ بالای جلد، سطر آهنگ تیتر اصلی",
    descriptionEn: "A big masthead, the lyric as the cover headline",
    patch: {
      text: { font: "playfair", sizePct: 6.6, translationSizePct: 4, position: "bottom", effect: "shadow", entrance: "rise", wordMotion: "color", accent: "#e63946" },
      decor: { frame: "magazine", frameColor: "#e63946", frameInk: "#ffffff" },
      background: { dim: 0.15 },
      brand: { showSongTitle: false, progressBar: false },
    },
  }),
  template({
    id: "visualizer",
    category: "promo",
    labelFa: "اکولایزر صوتی",
    labelEn: "Audio visualiser",
    descriptionFa: "حلقهٔ واکنش‌گر به صدای آهنگ دور کاور و تپش با ضرب",
    descriptionEn: "A sound-reactive ring around the cover, pulsing with the beat",
    patch: {
      text: { font: "montserrat", position: "bottom", sizePct: 6, effect: "glow", effectColor: "#5aa9ff", effectStrength: 0.5, entrance: "zoom", wordMotion: "color", accent: "#5aa9ff" },
      decor: { visualizer: "ring", visualizerColor: "#5aa9ff", beatPulse: 0.6 },
      background: { dim: 0.6, blur: 22 },
    },
  }),
];

export function templateById(id: string): ReelTemplate {
  return REEL_TEMPLATES.find((entry) => entry.id === id) ?? REEL_TEMPLATES[0];
}

/* ------------------------------------------------------------------ */
/* Palettes                                                            */
/* ------------------------------------------------------------------ */

export interface ReelPalette {
  id: string;
  fa: string;
  en: string;
  text: string;
  accent: string;
  translation: string;
  background: string;
  box: string;
  effect: string;
  frame: string;
  frameInk: string;
}

/** Colour sets: one base, one accent (applied to text, boxes, frame, particles and the visualiser). */
export const REEL_PALETTES: readonly ReelPalette[] = [
  { id: "sun", fa: "آفتابی", en: "Sunshine", text: "#ffffff", accent: "#ffd300", translation: "#ffffff", background: "#111111", box: "#000000", effect: "#000000", frame: "#121212", frameInk: "#ffffff" },
  { id: "mint", fa: "نعنایی", en: "Mint", text: "#ffffff", accent: "#7cf5c4", translation: "#e6fff6", background: "#0f1f1a", box: "#06140f", effect: "#000000", frame: "#0f1f1a", frameInk: "#ffffff" },
  { id: "pink", fa: "صورتی تند", en: "Hot pink", text: "#ffffff", accent: "#ff3d8b", translation: "#ffe3ef", background: "#1a0d14", box: "#000000", effect: "#ff3d8b", frame: "#1a0d14", frameInk: "#ffffff" },
  { id: "sky", fa: "آسمانی", en: "Sky", text: "#ffffff", accent: "#5aa9ff", translation: "#dcecff", background: "#0b1626", box: "#000000", effect: "#0b1626", frame: "#ffffff", frameInk: "#0b1626" },
  { id: "sunset", fa: "غروب", en: "Sunset", text: "#fff4e6", accent: "#ff8a3d", translation: "#ffe0c7", background: "#2b1308", box: "#2b1308", effect: "#000000", frame: "#fff4e6", frameInk: "#2b1308" },
  { id: "lilac", fa: "یاسی", en: "Lilac", text: "#ffffff", accent: "#c084fc", translation: "#f1e4ff", background: "#1b1029", box: "#120a1d", effect: "#000000", frame: "#f5edff", frameInk: "#2a1745" },
  { id: "cherry", fa: "آلبالویی", en: "Cherry", text: "#ffffff", accent: "#e63946", translation: "#ffe1e3", background: "#1d0b0d", box: "#000000", effect: "#000000", frame: "#e63946", frameInk: "#ffffff" },
  { id: "neon", fa: "سبز فسفری", en: "Phosphor", text: "#ffffff", accent: "#39ff14", translation: "#d8ffd0", background: "#050510", box: "#000000", effect: "#39ff14", frame: "#0a0a0a", frameInk: "#39ff14" },
  { id: "paper", fa: "کاغذی", en: "Paper", text: "#1d1d1f", accent: "#e4572e", translation: "#3a3a3a", background: "#f4efe6", box: "#fffdf6", effect: "#ffffff", frame: "#fffdf6", frameInk: "#1d1d1f" },
  { id: "gold", fa: "طلایی", en: "Gold", text: "#f3e9d2", accent: "#e0b354", translation: "#ffffff", background: "#14110b", box: "#000000", effect: "#000000", frame: "#14110b", frameInk: "#f3e9d2" },
  { id: "reedance", fa: "آبی ری‌دنس", en: "Reedance blue", text: "#ffffff", accent: "#2e70df", translation: "#ffffff", background: "#0d1b33", box: "#0d1b33", effect: "#000000", frame: "#ffffff", frameInk: "#0d1b33" },
  { id: "mono", fa: "سیاه و سفید", en: "Mono", text: "#ffffff", accent: "#ffffff", translation: "#d9d9d9", background: "#000000", box: "#000000", effect: "#000000", frame: "#ffffff", frameInk: "#000000" },
];

export function applyPalette(spec: ReelSpec, palette: ReelPalette): ReelSpec {
  return {
    ...spec,
    text: { ...spec.text, color: palette.text, accent: palette.accent, translationColor: palette.translation, boxColor: palette.box, effectColor: palette.effect },
    background: { ...spec.background, color: palette.background },
    decor: {
      ...spec.decor,
      frameColor: palette.frame,
      frameInk: palette.frameInk,
      particleColor: palette.accent,
      visualizerColor: palette.accent,
      borderColor: palette.accent,
    },
  };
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
  tokens: { surface: string; lexemeId?: string; meaningFa?: string; meaningEn?: string }[];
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
  const look = baseLook();
  const base: ReelSpec = {
    id: options.id ?? newReelId(now),
    name: options.name ?? "Reel 1",
    updatedAt: new Date(now).toISOString(),
    templateId: "brand-bunny",
    formatId: "9x16",
    clip: { ...clip, fadeInMs: 600, fadeOutMs: 1200, songVolume: 1 },
    background: {
      ...look.background,
      mode: "cover",
      video: null,
      videoOffsetMs: 0,
      videoVolume: 0,
      images: [],
      slideMs: 4000,
      transitionMs: 600,
      zoom: 1,
      cropX: 0,
      cropY: 0,
      mirror: false,
    },
    text: look.text,
    cards: { ...look.cards, source: "highlights", lexemeIds: [], maxCards: 4, minMs: 2200, label: "واژهٔ این آهنگ" },
    brand: {
      ...look.brand,
      hook: song.title ? "با «{title}» زبان یاد بگیر" : "با آهنگ زبان یاد بگیر",
      watermark: "Reedance",
      logo: null,
      badge: "",
      ctaTitle: "Reedance\nزبان رو با آهنگ یاد بگیر",
      ctaSubtitle: "رایگان نصب کن و همین آهنگ رو\nکلمه‌به‌کلمه تمرین کن",
      ctaButton: "دانلود رایگان",
      ctaMs: 3000,
    },
    decor: look.decor,
    wordRow: look.wordRow,
    invite: {
      align: "center",
      titleSize: 1,
      subtitleSize: 1,
      buttonSize: 1,
      markSize: 1,
      stores: ["bazaar", "myket", "google-play"],
      storeStyle: "badge",
      storeSize: 1,
      anim: { mark: "pop", title: "rise", subtitle: "fade", button: "bounce", stores: "rise" },
      staggerMs: 180,
      background: "brand",
      bgColor: "#0090ff",
      bgOpacity: 1,
      textColor: "#ffffff",
    },
    output: { fps: 30, quality: "high", resolution: "full" },
  };
  return templateById("brand-bunny").apply(base);
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const isObj = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function num(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}
function text(value: unknown, fallback: string, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : fallback;
}
/** Multi-line text (invite title/subtitle): at most `ctaLines` lines, each trimmed. */
function lines(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .slice(0, REEL_LIMITS.ctaLines)
    .map((row) => row.replace(/[ \t]+$/g, ""))
    .join("\n")
    .slice(0, REEL_LIMITS.ctaLength);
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
  const dc = isObj(value.decor) ? value.decor : {};
  const wr = isObj(value.wordRow) ? value.wordRow : {};
  const iv = isObj(value.invite) ? value.invite : {};
  const ivAnim = isObj(iv.anim) ? iv.anim : {};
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
  const f = fallback;
  return {
    id: typeof value.id === "string" && /^[a-z0-9-]{3,64}$/.test(value.id) ? value.id : f.id,
    name: text(value.name, f.name, REEL_LIMITS.nameLength).trim() || f.name,
    updatedAt: typeof value.updatedAt === "string" && !Number.isNaN(Date.parse(value.updatedAt)) ? value.updatedAt : f.updatedAt,
    templateId: pick<ReelTemplateId>(value.templateId, [...REEL_TEMPLATE_IDS, "custom"], f.templateId),
    formatId: pick(
      value.formatId,
      REEL_FORMATS.map((format) => format.id),
      f.formatId,
    ),
    clip: {
      startMs,
      endMs,
      fadeInMs: Math.round(num(clipIn.fadeInMs, f.clip.fadeInMs, 0, Math.min(5000, clipMs / 2))),
      fadeOutMs: Math.round(num(clipIn.fadeOutMs, f.clip.fadeOutMs, 0, Math.min(8000, clipMs / 2))),
      songVolume: num(clipIn.songVolume, f.clip.songVolume, 0, 1),
    },
    background: {
      mode: pick(bg.mode, REEL_BACKGROUND_MODES, f.background.mode),
      video: bg.video === null ? null : (asset(bg.video, "video") ?? f.background.video),
      videoOffsetMs: Math.round(num(bg.videoOffsetMs, f.background.videoOffsetMs, 0, 24 * 3600_000)),
      videoVolume: num(bg.videoVolume, f.background.videoVolume, 0, 1),
      images: images.slice(0, REEL_LIMITS.maxImages),
      slideMs: Math.round(num(bg.slideMs, f.background.slideMs, 800, 60_000)),
      kenBurns: bool(bg.kenBurns, f.background.kenBurns),
      transitionMs: Math.round(num(bg.transitionMs, f.background.transitionMs, 0, 3000)),
      color: color(bg.color, f.background.color),
      dim: num(bg.dim, f.background.dim, 0, 0.85),
      blur: num(bg.blur, f.background.blur, 0, 40),
      filter: pick(bg.filter, REEL_FILTERS, f.background.filter),
      tint: color(bg.tint, f.background.tint),
      tintAmount: num(bg.tintAmount, f.background.tintAmount, 0, 0.9),
      tintBlend: pick(bg.tintBlend, REEL_BLENDS, f.background.tintBlend),
      zoom: num(bg.zoom, f.background.zoom, 1, 2),
      cropX: num(bg.cropX, f.background.cropX, -1, 1),
      cropY: num(bg.cropY, f.background.cropY, -1, 1),
      mirror: bool(bg.mirror, f.background.mirror),
    },
    text: {
      font: pick(tx.font, REEL_FONT_IDS, f.text.font),
      translationFont: pick(tx.translationFont, REEL_FONT_IDS, f.text.translationFont),
      sizePct: num(tx.sizePct, f.text.sizePct, 2.5, 14),
      translationSizePct: num(tx.translationSizePct, f.text.translationSizePct, 2, 10),
      showOriginal: bool(tx.showOriginal, f.text.showOriginal),
      translation: pick(tx.translation, REEL_TRANSLATIONS, f.text.translation),
      translationFirst: bool(tx.translationFirst, f.text.translationFirst),
      position: pick(tx.position, REEL_POSITIONS, f.text.position),
      offsetY: num(tx.offsetY, f.text.offsetY, -30, 30),
      widthPct: num(tx.widthPct, f.text.widthPct, 40, 100),
      align: pick(tx.align, REEL_ALIGNS, f.text.align),
      case: pick(tx.case, REEL_CASES, f.text.case),
      lineHeight: num(tx.lineHeight, f.text.lineHeight, 0.9, 2),
      letterSpacing: num(tx.letterSpacing, f.text.letterSpacing, -0.05, 0.4),
      color: color(tx.color, f.text.color),
      accent: color(tx.accent, f.text.accent),
      translationColor: color(tx.translationColor, f.text.translationColor),
      layout: pick(tx.layout, REEL_LAYOUTS, f.text.layout),
      chunkWords: Math.round(num(tx.chunkWords, f.text.chunkWords, 1, 5)),
      stackLines: Math.round(num(tx.stackLines, f.text.stackLines, 1, 3)),
      box: pick(tx.box, REEL_BOXES, f.text.box),
      boxColor: color(tx.boxColor, f.text.boxColor),
      boxOpacity: num(tx.boxOpacity, f.text.boxOpacity, 0, 1),
      boxRadius: num(tx.boxRadius, f.text.boxRadius, 0, 1),
      effect: pick(tx.effect, REEL_EFFECTS, f.text.effect),
      effectColor: color(tx.effectColor, f.text.effectColor),
      effectStrength: num(tx.effectStrength, f.text.effectStrength, 0, 1),
      entrance: pick(tx.entrance, REEL_ENTRANCES, f.text.entrance),
      exit: pick(tx.exit, REEL_EXITS, f.text.exit),
      wordMotion: pick(tx.wordMotion, REEL_WORD_MOTIONS, f.text.wordMotion),
      motion: pick(tx.motion, REEL_BLOCK_MOTIONS, f.text.motion),
      speed: num(tx.speed, f.text.speed, 0.5, 2),
      emphasis: num(tx.emphasis, f.text.emphasis, 1, 1.8),
      highlightWords: bool(tx.highlightWords, f.text.highlightWords),
      wordGloss: bool(tx.wordGloss, f.text.wordGloss),
      blanks: pick(tx.blanks, REEL_BLANKS, f.text.blanks),
      karaokeBar: bool(tx.karaokeBar, f.text.karaokeBar),
    },
    cards: {
      enabled: bool(cd.enabled, f.cards.enabled),
      source: pick(cd.source, REEL_CARD_SOURCES, f.cards.source),
      lexemeIds,
      maxCards: Math.round(num(cd.maxCards, f.cards.maxCards, 1, REEL_LIMITS.maxCards)),
      meaning: pick(cd.meaning, REEL_CARD_MEANINGS, f.cards.meaning),
      showIpa: bool(cd.showIpa, f.cards.showIpa),
      showPart: bool(cd.showPart, f.cards.showPart),
      showExample: bool(cd.showExample, f.cards.showExample),
      style: pick(cd.style, REEL_CARD_STYLES, f.cards.style),
      minMs: Math.round(num(cd.minMs, f.cards.minMs, 800, 10_000)),
      reveal: pick(cd.reveal, REEL_CARD_REVEALS, f.cards.reveal),
      position: pick(cd.position, REEL_CARD_POSITIONS, f.cards.position),
      scale: num(cd.scale, f.cards.scale, 0.7, 1.4),
      label: text(cd.label, f.cards.label, REEL_LIMITS.labelLength),
    },
    brand: {
      hook: text(br.hook, f.brand.hook, REEL_LIMITS.hookLength),
      hookMs: Math.round(num(br.hookMs, f.brand.hookMs, 0, 15_000)),
      hookStyle: pick(br.hookStyle, REEL_HOOK_STYLES, f.brand.hookStyle),
      hookPosition: pick(br.hookPosition, REEL_HOOK_POSITIONS, f.brand.hookPosition),
      showSongTitle: bool(br.showSongTitle, f.brand.showSongTitle),
      titleStyle: pick(br.titleStyle, REEL_TITLE_STYLES, f.brand.titleStyle),
      watermark: text(br.watermark, f.brand.watermark, REEL_LIMITS.watermarkLength),
      logo: br.logo === null ? null : (asset(br.logo, "image") ?? f.brand.logo),
      badge: text(br.badge, f.brand.badge, REEL_LIMITS.badgeLength),
      badgeCorner: pick(br.badgeCorner, REEL_CORNERS, f.brand.badgeCorner),
      progressBar: bool(br.progressBar, f.brand.progressBar),
      progressPosition: pick(br.progressPosition, REEL_PROGRESS_POSITIONS, f.brand.progressPosition),
      ctaEnabled: bool(br.ctaEnabled, f.brand.ctaEnabled),
      ctaStyle: pick(br.ctaStyle, REEL_CTA_STYLES, f.brand.ctaStyle),
      ctaTitle: lines(br.ctaTitle, f.brand.ctaTitle),
      ctaSubtitle: lines(br.ctaSubtitle, f.brand.ctaSubtitle),
      ctaButton: text(br.ctaButton, f.brand.ctaButton, REEL_LIMITS.badgeLength),
      ctaMs: Math.round(num(br.ctaMs, f.brand.ctaMs, 1000, 10_000)),
    },
    decor: {
      frame: pick(dc.frame, REEL_FRAMES, f.decor.frame),
      frameColor: color(dc.frameColor, f.decor.frameColor),
      frameInk: color(dc.frameInk, f.decor.frameInk),
      grain: num(dc.grain, f.decor.grain, 0, 1),
      vignette: num(dc.vignette, f.decor.vignette, 0, 1),
      scanlines: bool(dc.scanlines, f.decor.scanlines),
      letterbox: num(dc.letterbox, f.decor.letterbox, 0, 0.25),
      border: num(dc.border, f.decor.border, 0, 0.06),
      borderColor: color(dc.borderColor, f.decor.borderColor),
      particles: pick(dc.particles, REEL_PARTICLES, f.decor.particles),
      particleAmount: num(dc.particleAmount, f.decor.particleAmount, 0, 1),
      particleColor: color(dc.particleColor, f.decor.particleColor),
      visualizer: pick(dc.visualizer, REEL_VISUALIZERS, f.decor.visualizer),
      visualizerColor: color(dc.visualizerColor, f.decor.visualizerColor),
      beatPulse: num(dc.beatPulse, f.decor.beatPulse, 0, 1),
    },
    wordRow: {
      enabled: bool(wr.enabled, f.wordRow.enabled),
      position: pick(wr.position, REEL_WORD_ROW_POSITIONS, f.wordRow.position),
      reveal: pick(wr.reveal, REEL_WORD_ROW_REVEALS, f.wordRow.reveal),
      words: pick(wr.words, REEL_WORD_ROW_WORDS, f.wordRow.words),
      meaning: pick(wr.meaning, ["fa", "en"] as const, f.wordRow.meaning),
      style: pick(wr.style, REEL_CARD_STYLES, f.wordRow.style),
      scale: num(wr.scale, f.wordRow.scale, 0.6, 1.6),
    },
    invite: {
      align: pick(iv.align, REEL_INVITE_ALIGNS, f.invite.align),
      titleSize: num(iv.titleSize, f.invite.titleSize, 0.5, 2),
      subtitleSize: num(iv.subtitleSize, f.invite.subtitleSize, 0.5, 2),
      buttonSize: num(iv.buttonSize, f.invite.buttonSize, 0.5, 2),
      markSize: num(iv.markSize, f.invite.markSize, 0, 2),
      stores: Array.isArray(iv.stores)
        ? REEL_STORES.filter((store) => (iv.stores as unknown[]).includes(store))
        : f.invite.stores,
      storeStyle: pick(iv.storeStyle, REEL_STORE_STYLES, f.invite.storeStyle),
      storeSize: num(iv.storeSize, f.invite.storeSize, 0.5, 2),
      anim: {
        mark: pick(ivAnim.mark, REEL_INVITE_ANIMS, f.invite.anim.mark),
        title: pick(ivAnim.title, REEL_INVITE_ANIMS, f.invite.anim.title),
        subtitle: pick(ivAnim.subtitle, REEL_INVITE_ANIMS, f.invite.anim.subtitle),
        button: pick(ivAnim.button, REEL_INVITE_ANIMS, f.invite.anim.button),
        stores: pick(ivAnim.stores, REEL_INVITE_ANIMS, f.invite.anim.stores),
      },
      staggerMs: Math.round(num(iv.staggerMs, f.invite.staggerMs, 0, 1000)),
      background: pick(iv.background, REEL_INVITE_BACKGROUNDS, f.invite.background),
      bgColor: color(iv.bgColor, f.invite.bgColor),
      bgOpacity: num(iv.bgOpacity, f.invite.bgOpacity, 0, 1),
      textColor: color(iv.textColor, f.invite.textColor),
    },
    output: {
      fps: out.fps === 60 ? 60 : out.fps === 30 ? 30 : f.output.fps,
      quality: pick(out.quality, ["medium", "high", "very-high"] as const, f.output.quality),
      resolution: pick(out.resolution, ["full", "720"] as const, f.output.resolution),
    },
  };
}

/** A saved style, clamped like a reel (unknown fields dropped). */
export function normalizeReelStyle(raw: unknown): ReelStyle | null {
  if (!isObj(raw) || typeof raw.id !== "string" || !/^[a-z0-9-]{3,64}$/.test(raw.id)) return null;
  const blank = blankReelSpec();
  const look = isObj(raw.look) ? raw.look : {};
  const merged = normalizeReelSpec(
    {
      ...blank,
      text: { ...blank.text, ...(isObj(look.text) ? look.text : {}) },
      decor: { ...blank.decor, ...(isObj(look.decor) ? look.decor : {}) },
      wordRow: { ...blank.wordRow, ...(isObj(look.wordRow) ? look.wordRow : {}) },
      cards: { ...blank.cards, ...(isObj(look.cards) ? look.cards : {}) },
      brand: { ...blank.brand, ...(isObj(look.brand) ? look.brand : {}) },
      background: { ...blank.background, ...(isObj(look.background) ? look.background : {}) },
    },
    blank,
  );
  const name = text(raw.name, "", REEL_LIMITS.nameLength).trim();
  return { id: raw.id, name: name || "Style", look: reelLook(merged) };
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
    // A fresh id never collides with one already kept (two made in the same ms could).
    let freshId = newReelId();
    while (seen.has(freshId)) freshId = newReelId();
    const spec = normalizeReelSpec(entry, { ...fallback, id: freshId });
    if (seen.has(spec.id)) continue;
    seen.add(spec.id);
    reels.push(spec);
  }
  const styles: ReelStyle[] = [];
  const styleIds = new Set<string>();
  for (const entry of Array.isArray(value.styles) ? value.styles.slice(0, REEL_LIMITS.maxStyles) : []) {
    const style = normalizeReelStyle(entry);
    if (!style || styleIds.has(style.id)) continue;
    styleIds.add(style.id);
    styles.push(style);
  }
  return { version: 1, reels, styles };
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
  const inMs = CAPTION_IN_MS / spec.text.speed;
  const outMs = spec.text.exit === "cut" ? 1 : CAPTION_OUT_MS / spec.text.speed;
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
  const enter = line.startMs < spec.clip.startMs ? 1 : clamp((songMs - visibleFrom) / inMs, 0, 1);
  const gapAfter = nextStart - shownEnd;
  // Back-to-back lines swap without an exit fade; a gap (or the clip end) fades out.
  const exit = gapAfter < 60 && Number.isFinite(nextStart) ? 0 : clamp((songMs - (shownEnd - outMs)) / outMs, 0, 1);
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
export interface ReelSpan {
  text: string;
  highlighted: boolean;
  /** The lexeme of a highlighted span. */
  lexemeId?: string;
}

export function segmentLine(line: Pick<ReelLine, "text" | "tokens">, highlight: ReadonlySet<string>): ReelSpan[] {
  const spans: ReelSpan[] = [];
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
    spans.push({ text: line.text.slice(at, at + surface.length), highlighted: true, lexemeId: token.lexemeId });
    cursor = at + surface.length;
  }
  if (cursor < line.text.length) spans.push({ text: line.text.slice(cursor), highlighted: false });
  return mergeSpans(spans);
}

function mergeSpans(spans: ReelSpan[]): ReelSpan[] {
  const merged: ReelSpan[] = [];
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
  lexemeId?: string;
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
export function wrapSpans(spans: readonly ReelSpan[], maxWidth: number, measure: (value: string) => number): WrappedWord[][] {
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
      if (span.lexemeId) word.lexemeId = span.lexemeId;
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
  if (spec.text.blanks === "highlights" && !spec.text.highlightWords)
    issues.push({
      level: "info",
      fa: "جای خالی روی واژه‌های رنگی است؛ «رنگ‌کردن واژه‌های کارت‌دار» را روشن کنید.",
      en: "Blanks hide the coloured words; turn on word colouring.",
    });
  if (["player", "vinyl", "polaroid", "magazine"].includes(spec.decor.frame) && !context.hasCover && spec.background.images.length === 0)
    issues.push({ level: "info", fa: "این قاب جای کاور دارد ولی پروژه کاور ندارد.", en: "This frame shows the cover, but the project has none." });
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

/* ------------------------------------------------------------------ */
/* Word timing (1.0.68)                                                */
/* ------------------------------------------------------------------ */

export interface WordTiming {
  text: string;
  /** Absolute song ms. */
  startMs: number;
  endMs: number;
}

/**
 * Estimated time of each whitespace-separated word of a line. Lines are timed
 * as a whole, so the sung span is shared out by the letters of each word (a
 * word counts at least two letters: short words still get a beat).
 */
export function wordTimings(text: string, startMs: number, endMs: number): WordTiming[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const weights = words.map((word) => Math.max(2, (word.match(/[\p{L}\p{N}]/gu) ?? []).length));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const span = Math.max(1, endMs - startMs);
  const out: WordTiming[] = [];
  let at = startMs;
  words.forEach((word, index) => {
    const length = (span * weights[index]) / total;
    out.push({ text: word, startMs: Math.round(at), endMs: Math.round(index === words.length - 1 ? endMs : at + length) });
    at += length;
  });
  return out;
}

/** Index of the word being sung at `songMs` (-1 before the first, last index after the end). */
export function wordIndexAt(timings: readonly WordTiming[], songMs: number): number {
  if (timings.length === 0 || songMs < timings[0].startMs) return -1;
  for (let index = 0; index < timings.length; index += 1) if (songMs < timings[index].endMs) return index;
  return timings.length - 1;
}

/** Text case for display. */
export function applyCase(value: string, mode: ReelTextCase): string {
  switch (mode) {
    case "upper":
      return value.toLocaleUpperCase();
    case "lower":
      return value.toLocaleLowerCase();
    case "title":
      return value.replace(/(^|[\s"'«(¿¡-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase());
    default:
      return value;
  }
}

/* ------------------------------------------------------------------ */
/* Loudness (visualiser, beat pulse, waveform)                         */
/* ------------------------------------------------------------------ */

export interface ReelLevels {
  /** Values per second. */
  rate: number;
  /** 0..1 loudness per step of the whole song. */
  values: Float32Array;
}

/**
 * Loudness envelope of decoded audio: RMS per 1/`rate` s, mixed over the
 * channels, scaled so the loud parts (98th percentile) reach 1.
 */
export function loudnessEnvelope(channels: readonly Float32Array[], sampleRate: number, rate = 50): ReelLevels {
  const length = channels[0]?.length ?? 0;
  const window = Math.max(1, Math.round(sampleRate / rate));
  const steps = Math.ceil(length / window);
  const values = new Float32Array(steps);
  for (let step = 0; step < steps; step += 1) {
    const from = step * window;
    const to = Math.min(length, from + window);
    let sum = 0;
    for (const channel of channels) for (let index = from; index < to; index += 1) sum += channel[index] * channel[index];
    values[step] = Math.sqrt(sum / Math.max(1, (to - from) * channels.length));
  }
  const sorted = Array.from(values).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.98)] ?? 0;
  if (top > 0) for (let step = 0; step < steps; step += 1) values[step] = Math.min(1, values[step] / top);
  return { rate, values };
}

/** Loudness at song time `songMs` (0 when unknown). */
export function levelAt(levels: ReelLevels | null | undefined, songMs: number): number {
  if (!levels || levels.values.length === 0 || songMs < 0) return 0;
  const index = Math.floor((songMs / 1000) * levels.rate);
  return index < levels.values.length ? levels.values[index] : 0;
}

/** Peaks of `buckets` equal slices of [fromMs, toMs) (the range bar's waveform). */
export function levelPeaks(levels: ReelLevels | null | undefined, fromMs: number, toMs: number, buckets: number): number[] {
  const out = new Array<number>(Math.max(0, buckets)).fill(0);
  if (!levels || levels.values.length === 0 || toMs <= fromMs) return out;
  const span = (toMs - fromMs) / buckets;
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const a = Math.max(0, Math.floor(((fromMs + bucket * span) / 1000) * levels.rate));
    const b = Math.min(levels.values.length, Math.max(a + 1, Math.ceil(((fromMs + (bucket + 1) * span) / 1000) * levels.rate)));
    let peak = 0;
    for (let index = a; index < b; index += 1) peak = Math.max(peak, levels.values[index]);
    out[bucket] = peak;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Range dragging (1.0.68)                                             */
/* ------------------------------------------------------------------ */

export type ClipDragKind = "start" | "end" | "move" | "new";

/** Where a dragged edge may stick: every line start and end. */
export function clipSnapPoints(lines: readonly ReelLine[]): number[] {
  return [...new Set(lines.flatMap((line) => [line.startMs, line.endMs]))].sort((a, b) => a - b);
}

function snapTo(value: number, points: readonly number[], within: number): number {
  let best = value;
  let distance = within;
  for (const point of points) {
    const gap = Math.abs(point - value);
    if (gap <= distance) {
      best = point;
      distance = gap;
    }
  }
  return best;
}

/**
 * The clip after a drag on the range bar. `anchorMs` = song time under the
 * pointer when the drag began, `pointerMs` = now. Edges stick to `snap`
 * points within `snapMs`; the clip keeps the minimum / maximum length and
 * stays inside the song.
 */
export function dragClip(
  origin: { startMs: number; endMs: number },
  kind: ClipDragKind,
  anchorMs: number,
  pointerMs: number,
  durationMs: number,
  options: { snap?: readonly number[]; snapMs?: number } = {},
): { startMs: number; endMs: number } {
  const total = Math.max(REEL_LIMITS.minClipMs, durationMs);
  const minMs = Math.min(REEL_LIMITS.minClipMs, total);
  const maxMs = REEL_LIMITS.maxClipMs;
  const points = options.snap ?? [];
  const within = options.snapMs ?? 0;
  const snap = (value: number): number => (within > 0 ? snapTo(value, points, within) : value);
  const pointer = clamp(pointerMs, 0, total);
  let startMs = origin.startMs;
  let endMs = origin.endMs;
  if (kind === "start") {
    startMs = clamp(snap(pointer), Math.max(0, endMs - maxMs), endMs - minMs);
  } else if (kind === "end") {
    endMs = clamp(snap(pointer), startMs + minMs, Math.min(total, startMs + maxMs));
  } else if (kind === "move") {
    const length = origin.endMs - origin.startMs;
    let next = clamp(origin.startMs + (pointerMs - anchorMs), 0, total - length);
    const snappedStart = snap(next);
    if (snappedStart !== next) next = snappedStart;
    else {
      const snappedEnd = snap(next + length);
      if (snappedEnd !== next + length) next = snappedEnd - length;
    }
    startMs = clamp(next, 0, total - length);
    endMs = startMs + length;
  } else {
    const a = snap(clamp(anchorMs, 0, total));
    const b = snap(pointer);
    startMs = Math.min(a, b);
    endMs = Math.max(a, b);
    if (endMs - startMs < minMs) {
      if (b >= a) endMs = Math.min(total, startMs + minMs);
      else startMs = Math.max(0, endMs - minMs);
      if (endMs - startMs < minMs) {
        if (startMs === 0) endMs = minMs;
        else startMs = endMs - minMs;
      }
    }
    if (endMs - startMs > maxMs) {
      if (b >= a) endMs = startMs + maxMs;
      else startMs = endMs - maxMs;
    }
  }
  return { startMs: Math.round(startMs), endMs: Math.round(endMs) };
}

/* ------------------------------------------------------------------ */
/* Text variables (1.0.68)                                             */
/* ------------------------------------------------------------------ */

export const REEL_LANGUAGE_FA: Readonly<Record<string, string>> = {
  en: "انگلیسی",
  es: "اسپانیایی",
  ko: "کره‌ای",
  tr: "ترکی",
  de: "آلمانی",
  fr: "فرانسوی",
  ru: "روسی",
};

export interface ReelTextVars {
  title: string;
  artist: string;
  level: string;
  language: string;
  /** Word cards in this reel. */
  words: number;
  /** Lines heard in the clip. */
  lines: number;
  seconds: number;
}

/** The variables the operator can type in titles: {title} {artist} {level} {language} {words} {lines} {seconds}. */
export const REEL_TEXT_VARIABLES: readonly { key: keyof ReelTextVars; fa: string; en: string }[] = [
  { key: "title", fa: "نام آهنگ", en: "song title" },
  { key: "artist", fa: "خواننده", en: "artist" },
  { key: "level", fa: "سطح", en: "level" },
  { key: "language", fa: "زبان", en: "language" },
  { key: "words", fa: "تعداد کارت واژه", en: "word cards" },
  { key: "lines", fa: "تعداد سطر", en: "lines" },
  { key: "seconds", fa: "ثانیه", en: "seconds" },
];

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Fill `{title}`-style variables; numbers use Persian digits inside Persian text. Unknown names stay. */
export function fillReelText(value: string, vars: ReelTextVars): string {
  const persian = /[\u0600-\u06ff]/.test(value);
  return value.replace(/\{(\w+)\}/g, (whole, name: string) => {
    if (!(name in vars)) return whole;
    const raw = vars[name as keyof ReelTextVars];
    if (typeof raw === "number") {
      const digits = String(Math.round(raw));
      return persian ? digits.replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]) : digits;
    }
    return raw;
  });
}
