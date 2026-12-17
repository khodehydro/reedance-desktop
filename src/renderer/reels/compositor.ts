import {
  REEL_FONTS,
  applyCase,
  captionAt,
  cardAt,
  clipDuration,
  ctaAlpha,
  fillReelText,
  fitFontSize,
  fontById,
  formatById,
  hookAlpha,
  kenBurns,
  linesInClip,
  segmentLine,
  slideAt,
  wordIndexAt,
  wordTimings,
  wrapSpans,
  wrapText,
  type CaptionState,
  type ReelFilter,
  type ReelFont,
  type ReelLevels,
  type ReelLine,
  type ReelSpan,
  type ReelSpec,
  type ReelTextVars,
  type ReelWord,
  type ScheduledCard,
  type WordTiming,
} from "@shared/reels";
import {
  clamp,
  cssFont,
  drawCover,
  easeBack,
  easeBounce,
  easeOut,
  ellipsize,
  fillRound,
  inkOn,
  isRtl,
  luminance,
  measureWith,
  mix,
  noShadow,
  paintText,
  rgba,
  roundRect,
  setSpacing,
  type Ctx,
  type Rect,
  type Sized,
  type TextInk,
} from "./canvasKit";
import {
  drawBorder,
  drawFrame,
  drawGrain,
  drawLetterbox,
  drawParticles,
  drawScanlines,
  drawVignette,
  drawVisualizer,
  frameReserveTop,
  frameSlot,
  loudness,
  ringGeometry,
  visualizerReserve,
  type FrameSlot,
  type Geo,
} from "./decor";
import { bubbleTail, readTicks } from "./scenes";
import { drawInvitePage, drawWordRow, layoutWordRow, type WordRowLayout } from "./invite";

export { inkOn, isRtl, type Sized };

/**
 * Reels compositor (1.0.45, rebuilt 1.0.68): draws one frame of a reel on a
 * 2D canvas.
 *
 * The same function feeds the live preview (scaled down in the tab) and the
 * MP4 export (full size, frame by frame), so what the operator sees is what
 * gets encoded. Lines are timed as a whole; word motions use word times
 * estimated from the letters of each word. Flat colours only (studio design
 * rule).
 */

export interface ReelScene {
  spec: ReelSpec;
  width: number;
  height: number;
  /** All timed lines of the song (reel time is derived from `spec.clip`). */
  lines: ReelLine[];
  cards: ScheduledCard[];
  /** Lexemes coloured in the line (card words + highlights). */
  highlight: ReadonlySet<string>;
  song: { title: string; artist: string };
  media: {
    cover: Sized | null;
    /** Same order as `spec.background.images`; null = could not be loaded. */
    images: (Sized | null)[];
    logo: Sized | null;
    /** The Reedance app icon (the invite card's mark when no logo is chosen). */
    brandLogo?: Sized | null;
  };
  /** Song loudness (visualiser, beat pulse); null until the song is decoded. */
  levels?: ReelLevels | null;
  /** Vocabulary (meanings under words). */
  words?: ReadonlyMap<string, ReelWord>;
  /** Values for {title} {artist} {level} … in the typed texts. */
  vars?: Partial<ReelTextVars>;
  /** Length of the whole song (the player frame's time line). */
  songDurationMs?: number;
}

/** Sung text leads the voice a little (reads better than lagging). */
const WORD_LEAD_MS = 40;

interface F extends Geo {
  face: ReelFont;
  tface: ReelFont;
}

function geoOf(scene: ReelScene): F {
  const W = scene.width;
  const H = scene.height;
  const safe = formatById(scene.spec.formatId).safe;
  return {
    W,
    H,
    u: Math.min(W, H) / 100,
    left: W * safe.left,
    right: W * (1 - safe.right),
    top: H * safe.top,
    bottom: H * (1 - safe.bottom),
    face: fontById(scene.spec.text.font),
    tface: fontById(scene.spec.text.translationFont),
  };
}

function varsOf(scene: ReelScene): ReelTextVars {
  const v = scene.vars ?? {};
  return {
    title: v.title ?? scene.song.title,
    artist: v.artist ?? scene.song.artist,
    level: v.level ?? "",
    language: v.language ?? "",
    words: v.words ?? scene.cards.length,
    lines: v.lines ?? linesInClip(scene.lines, scene.spec).length,
    seconds: v.seconds ?? Math.round(clipDuration(scene.spec) / 1000),
  };
}

/* ------------------------------------------------------------------ */
/* Background                                                          */
/* ------------------------------------------------------------------ */

const FILTERS: Record<ReelFilter, string> = {
  none: "",
  mono: "grayscale(1)",
  noir: "grayscale(1) contrast(1.35) brightness(0.92)",
  warm: "sepia(0.28) saturate(1.25) hue-rotate(-8deg)",
  cool: "saturate(0.9) hue-rotate(14deg) brightness(1.03)",
  vintage: "sepia(0.45) contrast(0.88) saturate(0.85) brightness(1.04)",
  vivid: "saturate(1.5) contrast(1.12)",
  fade: "contrast(0.78) brightness(1.1) saturate(0.82)",
};

const BLENDS: Record<ReelSpec["background"]["tintBlend"], GlobalCompositeOperation> = {
  normal: "source-over",
  color: "color",
  multiply: "multiply",
  screen: "screen",
};

function drawBackground(ctx: Ctx, scene: ReelScene, f: F, tMs: number, video: Sized | null, pulse: number): void {
  const { spec } = scene;
  const bg = spec.background;
  const W = f.W;
  const H = f.H;
  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, W, H);
  const blur = (bg.blur * Math.min(W, H)) / 1080;
  ctx.save();
  const filters = [blur > 0.5 ? `blur(${blur.toFixed(1)}px)` : "", FILTERS[bg.filter]].filter(Boolean).join(" ");
  if (filters) ctx.filter = filters;
  // A blurred edge would show the fill colour; overscan a little.
  const over = blur > 0.5 ? 1 + (blur * 4) / Math.min(W, H) : 1;
  const zoom = bg.zoom * pulse * over;
  const full: Rect = { x: 0, y: 0, w: W, h: H };
  const withKb = (media: Sized, kb: { scale: number; dx: number; dy: number }): void => {
    ctx.save();
    ctx.translate(kb.dx * W, kb.dy * H);
    drawCover(ctx, media, full, kb.scale * zoom, bg.cropX, bg.cropY, bg.mirror);
    ctx.restore();
  };
  if (bg.mode === "video" && video) {
    drawCover(ctx, video, full, zoom, bg.cropX, bg.cropY, bg.mirror);
  } else if (bg.mode === "images") {
    const count = scene.media.images.length;
    const slide = slideAt(count, bg.slideMs, bg.transitionMs, tMs);
    if (slide.index >= 0) {
      const current = scene.media.images[slide.index];
      if (current) withKb(current, bg.kenBurns ? kenBurns(slide.index, slide.localMs, bg.slideMs) : { scale: 1, dx: 0, dy: 0 });
      const next = scene.media.images[slide.next];
      if (slide.mix > 0 && next) {
        const local = slide.localMs - bg.slideMs;
        ctx.globalAlpha = slide.mix;
        withKb(next, bg.kenBurns ? kenBurns(slide.next, Math.max(0, local + Math.min(bg.transitionMs, bg.slideMs / 2)), bg.slideMs) : { scale: 1, dx: 0, dy: 0 });
        ctx.globalAlpha = 1;
      }
    }
  } else if (bg.mode === "cover" && scene.media.cover) {
    const total = Math.max(1, clipDuration(spec));
    withKb(scene.media.cover, bg.kenBurns ? kenBurns(0, tMs, total) : { scale: 1, dx: 0, dy: 0 });
  }
  ctx.restore();
  if (bg.tintAmount > 0) {
    ctx.save();
    ctx.globalCompositeOperation = BLENDS[bg.tintBlend];
    ctx.globalAlpha = bg.tintAmount;
    ctx.fillStyle = bg.tint;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (bg.dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${bg.dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/* ------------------------------------------------------------------ */
/* Caption layout                                                      */
/* ------------------------------------------------------------------ */

interface LaidWord {
  text: string;
  highlighted: boolean;
  lexemeId?: string;
  glue: boolean;
  /** Index in the line's whitespace words (for word timing). */
  index: number;
  width: number;
  size: number;
  /** x from the row's start. */
  x: number;
}

interface LaidRow {
  words: LaidWord[];
  width: number;
  size: number;
  height: number;
  /** Extra room under the row for the meaning of highlighted words. */
  gloss: number;
}

interface MeaningPart {
  rows: string[];
  widths: number[];
  size: number;
  rowH: number;
  rtl: boolean;
}

interface Block {
  rows: LaidRow[];
  meaning: MeaningPart | null;
  mainSize: number;
  mainH: number;
  meaningH: number;
  gap: number;
  barH: number;
  height: number;
  width: number;
  /** Letters drawn (typewriter budget). */
  chars: number;
  space: number;
}

const layoutCache = new Map<string, Block>();

function meaningOf(scene: ReelScene, line: ReelLine): string {
  const mode = scene.spec.text.translation;
  return mode === "fa" ? line.translationFa : mode === "en" ? line.translationEn : "";
}

/** Whitespace words of the line with their spans (highlight, lexeme), cased for display. */
function pieces(ctx: Ctx, scene: ReelScene, line: ReelLine, css: string, spacing: number): LaidWord[] {
  const { text } = scene.spec;
  const spans: ReelSpan[] = text.highlightWords ? segmentLine(line, scene.highlight) : [{ text: line.text, highlighted: false }];
  const cased = spans.map((span) => ({ ...span, text: applyCase(span.text, text.case) }));
  const measure = measureWith(ctx, css, spacing);
  const flat = wrapSpans(cased, Number.POSITIVE_INFINITY, measure).flat();
  let index = -1;
  return flat.map((word) => {
    if (!word.glue) index += 1;
    return {
      text: word.text,
      highlighted: word.highlighted,
      ...(word.lexemeId ? { lexemeId: word.lexemeId } : {}),
      glue: !!word.glue && index >= 0,
      index: Math.max(0, index),
      width: word.width,
      size: 0,
      x: 0,
    };
  });
}

function glossOf(scene: ReelScene, word: LaidWord): string {
  if (!word.highlighted || !word.lexemeId) return "";
  const entry = scene.words?.get(word.lexemeId);
  if (!entry) return "";
  return (scene.spec.text.translation === "en" ? entry.translationEn : entry.translationFa || entry.translationEn).trim();
}

/** Words to show for the current chunk / poster page. */
function pageRange(scene: ReelScene, timings: readonly WordTiming[], songMs: number): { from: number; to: number; startMs: number } {
  const { text } = scene.spec;
  if (text.layout !== "chunks" && text.layout !== "poster") return { from: 0, to: Number.POSITIVE_INFINITY, startMs: timings[0]?.startMs ?? 0 };
  const size = text.layout === "chunks" ? text.chunkWords : clamp(text.chunkWords + 1, 2, 6);
  const current = Math.max(0, wordIndexAt(timings, songMs));
  const page = Math.floor(current / size);
  const from = page * size;
  return { from, to: from + size - 1, startMs: timings[from]?.startMs ?? 0 };
}

function layoutBlock(ctx: Ctx, scene: ReelScene, f: F, line: ReelLine, range: { from: number; to: number }, maxWidth: number, scale: number): Block {
  const { text } = scene.spec;
  const meaning = meaningOf(scene, line).trim();
  const key = [line.id, line.text, meaning, range.from, range.to, maxWidth.toFixed(1), scale.toFixed(3), f.W, f.H, JSON.stringify(text), [...scene.highlight].join(",")].join("|");
  const cached = layoutCache.get(key);
  if (cached) return cached;
  const face = f.face;
  const tface = f.tface;
  const base = text.sizePct * f.u * scale;
  const spacingFor = (px: number): number => text.letterSpacing * px;
  const rows: LaidRow[] = [];
  let mainSize = 0;
  const all = text.showOriginal && line.text.trim() ? pieces(ctx, scene, line, cssFont(face, face.bold, base), spacingFor(base)) : [];
  const words = all.filter((word) => word.index >= range.from && word.index <= range.to);
  const rowFactor = text.lineHeight * face.lineScale;
  if (words.length > 0) {
    if (text.layout === "poster") {
      // One whitespace word per row, each fitted to the width; key words larger.
      const groups: LaidWord[][] = [];
      for (const word of words) {
        if (word.glue && groups.length > 0) groups[groups.length - 1].push(word);
        else groups.push([word]);
      }
      for (const group of groups) {
        const value = group.map((word) => word.text).join("");
        const want = base * (group.some((word) => word.highlighted) ? text.emphasis : 1);
        const size = fitFontSize(value, want, want * 0.3, maxWidth, 1, (px) => measureWith(ctx, cssFont(face, face.bold, px), spacingFor(px)));
        const measure = measureWith(ctx, cssFont(face, face.bold, size), spacingFor(size));
        let x = 0;
        const laid = group.map((word) => {
          const width = measure(word.text);
          const out = { ...word, size, width, x };
          x += width;
          return out;
        });
        rows.push({ words: laid, width: x, size, height: size * rowFactor * 0.92, gloss: 0 });
        mainSize = Math.max(mainSize, size);
      }
    } else {
      const maxRows = text.layout === "chunks" ? 2 : 3;
      const value = words.map((word, index) => (index > 0 && !word.glue ? " " : "") + word.text).join("");
      const emphasisRoom = 1 + (text.emphasis - 1) * 0.5;
      mainSize = fitFontSize(value, base, base * 0.5, maxWidth / emphasisRoom, maxRows, (px) => measureWith(ctx, cssFont(face, face.bold, px), spacingFor(px)));
      const measureBase = measureWith(ctx, cssFont(face, face.bold, mainSize), spacingFor(mainSize));
      const big = mainSize * text.emphasis;
      const measureBig = measureWith(ctx, cssFont(face, face.bold, big), spacingFor(big));
      const space = measureBase(" ");
      let row: LaidWord[] = [];
      let x = 0;
      const flush = (): void => {
        if (row.length === 0) return;
        const size = Math.max(...row.map((word) => word.size));
        const gloss = text.wordGloss && row.some((word) => glossOf(scene, word)) ? mainSize * 0.5 : 0;
        rows.push({ words: row, width: x, size, height: size * rowFactor, gloss });
        row = [];
        x = 0;
      };
      for (const word of words) {
        const size = word.highlighted && text.emphasis !== 1 ? big : mainSize;
        const width = (word.highlighted && text.emphasis !== 1 ? measureBig : measureBase)(word.text);
        const gap = row.length > 0 && !word.glue ? space : 0;
        if (row.length > 0 && !word.glue && x + gap + width > maxWidth) flush();
        const lead = row.length > 0 && !word.glue ? space : 0;
        row.push({ ...word, size, width, x: x + lead });
        x += lead + width;
      }
      flush();
    }
  }
  let meaningPart: MeaningPart | null = null;
  if (meaning) {
    const want = text.translationSizePct * f.u * scale;
    const size = fitFontSize(meaning, want, want * 0.5, maxWidth, 3, (px) => measureWith(ctx, cssFont(tface, tface.regular, px)));
    const measure = measureWith(ctx, cssFont(tface, tface.regular, size));
    const meaningRows = wrapText(meaning, maxWidth, measure);
    meaningPart = { rows: meaningRows, widths: meaningRows.map(measure), size, rowH: size * 1.45 * tface.lineScale, rtl: isRtl(meaning) };
  }
  const mainH = rows.reduce((sum, row) => sum + row.height + row.gloss, 0);
  const meaningH = meaningPart ? meaningPart.rows.length * meaningPart.rowH : 0;
  const barH = text.karaokeBar && rows.length > 0 ? f.u * 2.2 : 0;
  const gap = rows.length > 0 && meaningPart ? f.u * 1.6 : 0;
  const width = Math.max(0, ...rows.map((row) => row.width), ...(meaningPart?.widths ?? []));
  const block: Block = {
    rows,
    meaning: meaningPart,
    mainSize,
    mainH,
    meaningH,
    gap,
    barH,
    height: mainH + barH + gap + meaningH,
    width,
    chars: rows.reduce((sum, row) => sum + row.words.reduce((n, word) => n + word.text.length, 0), 0) + (meaningPart?.rows.join("").length ?? 0),
    space: mainSize > 0 ? measureWith(ctx, cssFont(face, face.bold, mainSize), spacingFor(mainSize))(" ") : 0,
  };
  if (layoutCache.size > 600) layoutCache.clear();
  layoutCache.set(key, block);
  return block;
}

/** Lay out the block, shrinking it until it fits `maxHeight`. */
function fittedBlock(ctx: Ctx, scene: ReelScene, f: F, line: ReelLine, range: { from: number; to: number }, maxWidth: number, maxHeight: number): Block {
  let scale = 1;
  let block = layoutBlock(ctx, scene, f, line, range, maxWidth, scale);
  for (let attempt = 0; attempt < 4 && block.height > maxHeight && maxHeight > 0; attempt += 1) {
    scale *= Math.max(0.55, Math.sqrt(maxHeight / block.height) * 0.97);
    block = layoutBlock(ctx, scene, f, line, range, maxWidth, scale);
  }
  return block;
}

/* ------------------------------------------------------------------ */
/* Caption drawing                                                     */
/* ------------------------------------------------------------------ */

interface Area {
  /** Horizontal extent the rows align in. */
  left: number;
  right: number;
  centerY: number;
}

interface Colours {
  main: string;
  accent: string;
  meaning: string;
  effect: string;
}

function coloursOf(scene: ReelScene, slot: FrameSlot | null): Colours {
  const { text, decor } = scene.spec;
  if (slot?.panel) return { main: decor.frameInk, accent: text.accent, meaning: mix(decor.frameInk, decor.frameColor, 0.28), effect: text.effectColor };
  return { main: text.color, accent: text.accent, meaning: text.translationColor, effect: text.effectColor };
}

function blockTransform(scene: ReelScene, f: F, state: CaptionState, tMs: number, size: number, enterOverride?: number): { alpha: number; dx: number; dy: number; scale: number; rotate: number; blur: number; wipe: number } {
  const { text, decor } = scene.spec;
  const enter = enterOverride ?? state.enter;
  const e = easeOut(enter);
  let alpha = 1;
  let dx = 0;
  let dy = 0;
  let scale = 1;
  let rotate = 0;
  let blur = 0;
  let wipe = 1;
  switch (text.entrance) {
    case "fade":
      alpha = e;
      break;
    case "pop":
      alpha = e;
      scale = 0.86 + 0.14 * easeBack(enter);
      break;
    case "slide":
      alpha = e;
      dx = (1 - e) * f.u * 8;
      break;
    case "rise":
      alpha = e;
      dy = (1 - e) * f.u * 6;
      break;
    case "drop":
      alpha = clamp(enter * 3, 0, 1);
      dy = -(1 - easeBounce(enter)) * f.u * 10;
      break;
    case "zoom":
      alpha = e;
      scale = 1.35 - 0.35 * e;
      break;
    case "blur":
      alpha = e;
      blur = (1 - e) * size * 0.35;
      break;
    case "wipe":
      wipe = e;
      break;
    case "bounce":
      alpha = clamp(enter * 2.5, 0, 1);
      scale = Math.max(0.01, easeBack(enter, 3.2));
      break;
    default:
      break;
  }
  const x = state.exit;
  if (x > 0) {
    switch (text.exit) {
      case "fade":
        alpha *= 1 - x;
        break;
      case "rise":
        alpha *= 1 - x;
        dy -= x * f.u * 6;
        break;
      case "fall":
        alpha *= 1 - x;
        dy += x * f.u * 6;
        break;
      case "zoom":
        alpha *= 1 - x;
        scale *= 1 + 0.25 * x;
        break;
      case "blur":
        alpha *= 1 - x;
        blur = Math.max(blur, x * size * 0.35);
        break;
      default:
        alpha *= x >= 1 ? 0 : 1;
    }
  }
  const t = (tMs / 1000) * text.speed;
  switch (text.motion) {
    case "breathe":
      scale *= 1 + 0.025 * Math.sin((t * Math.PI * 2) / 3.2);
      break;
    case "float":
      dy += Math.sin((t * Math.PI * 2) / 3.2) * f.u * 1.2;
      break;
    case "drift":
      dx += Math.sin((t * Math.PI * 2) / 6) * f.u * 2;
      break;
    case "sway":
      rotate = Math.sin((t * Math.PI * 2) / 4) * 0.025;
      break;
    case "pulse":
      scale *= 1 + 0.06 * loudness(scene, tMs);
      break;
    default:
      break;
  }
  if (decor.beatPulse > 0) scale *= 1 + decor.beatPulse * 0.05 * loudness(scene, tMs);
  return { alpha, dx, dy, scale, rotate, blur, wipe };
}

function rowStart(area: Area, align: ReelSpec["text"]["align"], width: number, blockWidth: number): number {
  const center = (area.left + area.right) / 2;
  if (align === "left") return area.left;
  if (align === "right") return area.right - width;
  void blockWidth;
  return center - width / 2;
}

function drawRowBox(ctx: Ctx, scene: ReelScene, x: number, y: number, w: number, h: number, size: number, index: number, wipe: number): void {
  const { text } = scene.spec;
  const fill = rgba(text.boxColor, text.boxOpacity);
  const padX = size * 0.32;
  ctx.save();
  noShadow(ctx);
  switch (text.box) {
    case "rows": {
      const padY = h * 0.04;
      fillRound(ctx, x - padX, y - padY, w + padX * 2, h + padY * 2, text.boxRadius * (h + padY * 2) * 0.5, fill);
      break;
    }
    case "marker": {
      ctx.translate(x - padX * 0.6, y + h * 0.5);
      ctx.rotate(-0.012 * (index % 2 === 0 ? 1 : -1));
      ctx.fillStyle = fill;
      roundRect(ctx, 0, -h * 0.08, (w + padX * 1.2) * clamp(wipe, 0, 1), h * 0.5, h * 0.1 * text.boxRadius * 2);
      ctx.fill();
      break;
    }
    case "sticker": {
      const padY = h * 0.02;
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((index % 2 === 0 ? -1 : 1) * 0.025);
      const bw = w + padX * 2;
      const bh = h + padY * 2;
      fillRound(ctx, -bw / 2 + size * 0.08, -bh / 2 + size * 0.1, bw, bh, text.boxRadius * bh * 0.5, "rgba(0, 0, 0, 0.85)");
      fillRound(ctx, -bw / 2, -bh / 2, bw, bh, text.boxRadius * bh * 0.5, fill);
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

interface WordClock {
  timings: WordTiming[];
  current: number;
  songMs: number;
  lastIndex: number;
}

function wordPhase(clock: WordClock, index: number): { state: "past" | "current" | "future"; p: number; sinceMs: number } {
  if (clock.current < 0 || index > clock.current) return { state: "future", p: 0, sinceMs: 0 };
  if (index < clock.current) return { state: "past", p: 1, sinceMs: 9999 };
  const timing = clock.timings[index];
  if (!timing) return { state: "past", p: 1, sinceMs: 9999 };
  const span = Math.max(1, timing.endMs - timing.startMs);
  return { state: "current", p: clamp((clock.songMs - timing.startMs) / span, 0, 1), sinceMs: clock.songMs - timing.startMs };
}

/**
 * Draw the block centred at `area.centerY`. Returns its rect (for frames that
 * wrap a panel around the text).
 */
function drawBlock(
  ctx: Ctx,
  scene: ReelScene,
  f: F,
  state: CaptionState,
  block: Block,
  area: Area,
  tMs: number,
  colours: Colours,
  slot: FrameSlot | null,
  pageEnter: number,
  fade: number,
): void {
  const { spec } = scene;
  const { text, decor } = spec;
  const line = state.line;
  const songMs = spec.clip.startMs + tMs;
  const timings = wordTimings(line.text, line.startMs, Math.max(line.endMs, line.startMs + 200));
  const clock: WordClock = { timings, current: wordIndexAt(timings, songMs + WORD_LEAD_MS), songMs: songMs + WORD_LEAD_MS, lastIndex: timings.length - 1 };
  const tr = blockTransform(scene, f, state, tMs, block.mainSize || block.meaning?.size || f.u * 5, text.layout === "chunks" || text.layout === "poster" ? Math.min(state.enter, pageEnter) : undefined);
  const alpha = tr.alpha * fade;
  if (alpha <= 0.001) return;
  const chat = decor.frame === "chat";
  const notify = decor.frame === "notify";
  const align = chat || notify ? "left" : text.align;
  const cx = (area.left + area.right) / 2;
  const top = area.centerY - block.height / 2;

  // Typewriter budget.
  let typed = Number.POSITIVE_INFINITY;
  let typing = false;
  if (text.entrance === "typewriter" && line.startMs >= spec.clip.startMs) {
    const lineMs = Math.max(300, (line.endMs - line.startMs) * 0.6);
    const typeMs = Math.min(lineMs, (block.chars * 55) / text.speed);
    const fraction = clamp((songMs - line.startMs) / Math.max(1, typeMs), 0, 1);
    typed = Math.floor(block.chars * fraction);
    typing = fraction < 1;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx + tr.dx, area.centerY + tr.dy);
  if (tr.rotate) ctx.rotate(tr.rotate);
  ctx.scale(tr.scale, tr.scale);
  ctx.translate(-cx, -area.centerY);
  if (tr.blur > 0.4) ctx.filter = `blur(${tr.blur.toFixed(1)}px)`;
  if (tr.wipe < 1) {
    ctx.beginPath();
    ctx.rect(area.left - f.u * 10, top - f.u * 10, (area.right - area.left + f.u * 20) * tr.wipe, block.height + f.u * 20);
    ctx.clip();
  }

  const mainTop = text.translationFirst && block.meaning ? top + block.meaningH + block.gap : top;
  const meaningTop = text.translationFirst ? top : top + block.mainH + block.barH + block.gap;
  const blockLeft = rowStart(area, align, block.width, block.width);
  const pad = (block.mainSize || block.meaning?.size || f.u * 4) * 0.5;

  // Panels behind the whole block.
  if (notify) {
    const headerH = f.u * 7;
    const panel = { x: area.left - f.u * 4, y: top - headerH - f.u * 4, w: area.right - area.left + f.u * 8, h: block.height + headerH + f.u * 8 };
    ctx.save();
    // Older notifications stacked under the new one.
    for (const depth of [2, 1]) {
      const inset = f.u * 3 * depth;
      fillRound(ctx, panel.x + inset, panel.y + panel.h - f.u * 6 + f.u * 2.4 * depth, panel.w - inset * 2, f.u * 6, f.u * 3.5, rgba(decor.frameColor, 0.75 - depth * 0.2));
    }
    ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
    ctx.shadowBlur = f.u * 3;
    fillRound(ctx, panel.x, panel.y, panel.w, panel.h, f.u * 4.5, rgba(decor.frameColor, 0.94));
    noShadow(ctx);
    const icon = f.u * 5;
    const ix = panel.x + f.u * 4;
    const iy = panel.y + f.u * 3.2;
    if (scene.media.logo) ctx.drawImage(scene.media.logo.source, ix, iy, icon, icon);
    else {
      fillRound(ctx, ix, iy, icon, icon, icon * 0.25, text.accent);
      ctx.fillStyle = inkOn(text.accent);
      ctx.font = cssFont(fontById("montserrat"), 800, icon * 0.6);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText("♪", ix + icon / 2, iy + icon / 2);
    }
    const ui = fontById("system");
    ctx.font = cssFont(ui, 700, f.u * 2.8);
    ctx.fillStyle = rgba(decor.frameInk, 0.7);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    const appName = (spec.brand.watermark.trim() || scene.song.title.trim() || "Reedance").toUpperCase();
    ctx.fillText(ellipsize(ctx, appName, panel.w * 0.6), ix + icon + f.u * 2, iy + icon / 2);
    ctx.textAlign = "right";
    ctx.font = cssFont(ui, 500, f.u * 2.6);
    ctx.fillText("now", panel.x + panel.w - f.u * 4, iy + icon / 2);
    ctx.restore();
  } else if (text.box === "card" && !chat) {
    const r = text.boxRadius * pad * 2;
    fillRound(ctx, blockLeft - pad, top - pad * 0.8, block.width + pad * 2, block.height + pad * 1.6, r, rgba(text.boxColor, text.boxOpacity));
  } else if (text.box === "band" && !chat) {
    ctx.fillStyle = rgba(text.boxColor, text.boxOpacity);
    ctx.fillRect(0, top - pad * 0.8, f.W, block.height + pad * 1.6);
  }

  // Chat: the sung line as a received bubble, the meaning as the sent reply.
  if (chat) {
    const bubblePad = f.u * 3;
    if (block.rows.length > 0) {
      const w = Math.max(...block.rows.map((row) => row.width));
      fillRound(ctx, area.left, mainTop - bubblePad * 0.7, w + bubblePad * 2, block.mainH + bubblePad * 1.4, f.u * 4, decor.frameColor);
      bubbleTail(ctx, area.left + f.u * 1.2, mainTop - bubblePad * 0.7 + block.mainH + bubblePad * 1.4, f.u * 2, "left", decor.frameColor);
    }
    if (block.meaning) {
      const w = Math.max(...block.meaning.widths);
      const meaningAlpha = clamp((songMs - line.startMs - 250) / 250, 0, 1);
      if (meaningAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = alpha * meaningAlpha;
        const bubbleBottom = meaningTop - bubblePad * 0.7 + block.meaningH + bubblePad * 1.4;
        fillRound(ctx, area.right - w - bubblePad * 2, meaningTop - bubblePad * 0.7, w + bubblePad * 2, block.meaningH + bubblePad * 1.4, f.u * 4, text.accent);
        bubbleTail(ctx, area.right - f.u * 1.2, bubbleBottom, f.u * 2, "right", text.accent);
        // Read ticks under the sent bubble.
        ctx.fillStyle = rgba("#ffffff", 0.85);
        ctx.font = cssFont(fontById("poppins"), 500, f.u * 2.3);
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.direction = "ltr";
        ctx.fillText("9:41", area.right - f.u * 4.6, bubbleBottom + f.u * 0.8);
        readTicks(ctx, area.right - f.u * 1, bubbleBottom + f.u * 2, f.u * 2, rgba("#ffffff", 0.9));
        ctx.restore();
      }
    }
  }

  const ink = (fill: string, size: number): TextInk => ({ fill, effect: slot?.panel || chat ? "none" : text.effect, effectColor: colours.effect, strength: text.effectStrength, size });
  let budget = typed;
  let caret: { x: number; y: number; size: number } | null = null;

  // The sung line, word by word.
  if (block.rows.length > 0) {
    let y = mainTop;
    const mainColour = chat ? decor.frameInk : colours.main;
    for (const [rowIndex, row] of block.rows.entries()) {
      const x0 = chat ? area.left + f.u * 3 : rowStart(area, align, row.width, block.width);
      const mid = y + row.height / 2;
      drawRowBox(ctx, scene, x0, y, row.width, row.height, row.size, rowIndex, text.entrance === "wipe" ? tr.wipe : easeOut(state.enter));
      ctx.direction = "ltr";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      // Background motions (marker swipe, pill) go under the words.
      for (const word of row.words) {
        const phase = wordPhase(clock, word.index);
        const wx = x0 + word.x;
        if (text.wordMotion === "marker" && phase.state !== "future") {
          const w = word.width * (phase.state === "past" ? 1 : easeOut(Math.min(1, phase.p * 1.6)));
          fillRound(ctx, wx - word.size * 0.08, mid - row.height * 0.3, w + word.size * 0.16, row.height * 0.62, row.height * 0.12, rgba(colours.accent, 0.9));
        }
        if (text.wordMotion === "pill" && phase.state === "current") {
          const previous = row.words.find((other) => other.index === word.index - 1);
          const k = easeOut(clamp(phase.sinceMs / 140, 0, 1));
          const px = previous ? x0 + previous.x : wx;
          const pw = previous ? previous.width : word.width;
          const bx = px + (wx - px) * k;
          const bw = pw + (word.width - pw) * k;
          fillRound(ctx, bx - word.size * 0.2, mid - row.height * 0.4, bw + word.size * 0.4, row.height * 0.8, row.height * 0.4, colours.accent);
        }
      }
      for (const word of row.words) {
        if (budget <= 0) break;
        const phase = wordPhase(clock, word.index);
        let value = word.text;
        if (budget < value.length) value = value.slice(0, budget);
        budget -= value.length;
        let wx = x0 + word.x;
        let wy = mid;
        let colour = word.highlighted ? colours.accent : mainColour;
        let wordAlpha = 1;
        let scale = 1;
        let glow = false;
        const blank =
          (text.blanks === "highlights" && word.highlighted && phase.state === "future") || (text.blanks === "last" && word.index === clock.lastIndex && phase.state === "future");
        switch (text.wordMotion) {
          case "color":
            if (phase.state === "current") colour = colours.accent;
            else if (phase.state === "future") wordAlpha = 0.6;
            break;
          case "fill":
            if (phase.state === "past") colour = colours.accent;
            else if (phase.state === "future") wordAlpha = 0.6;
            break;
          case "pop":
            if (phase.state === "current") {
              colour = colours.accent;
              scale = 1 + 0.22 * Math.sin(Math.PI * clamp(phase.sinceMs / 200, 0, 1));
            }
            break;
          case "bounce":
            if (phase.state === "current") {
              colour = colours.accent;
              wy -= word.size * 0.22 * Math.sin(Math.PI * clamp(phase.sinceMs / 280, 0, 1));
            }
            break;
          case "glow":
            if (phase.state === "current") glow = true;
            else if (phase.state === "future") wordAlpha = 0.7;
            break;
          case "marker":
            if (phase.state !== "future") colour = inkOn(colours.accent);
            break;
          case "pill":
            if (phase.state === "current") colour = inkOn(colours.accent);
            break;
          case "reveal":
            if (phase.state === "future") wordAlpha = 0;
            else if (phase.state === "current") {
              const k = easeOut(clamp(phase.sinceMs / 170, 0, 1));
              wordAlpha = k;
              scale = 0.85 + 0.15 * k;
            }
            break;
          default:
            break;
        }
        if (wordAlpha <= 0.001) continue;
        ctx.save();
        ctx.globalAlpha = alpha * wordAlpha;
        ctx.font = cssFont(f.face, f.face.bold, word.size);
        setSpacing(ctx, text.letterSpacing * word.size);
        if (scale !== 1) {
          const ox = wx + word.width / 2;
          ctx.translate(ox, wy);
          ctx.scale(scale, scale);
          ctx.translate(-ox, -wy);
        }
        if (blank) {
          ctx.fillStyle = rgba(colour, 0.85);
          const barH = Math.max(2, word.size * 0.08);
          fillRound(ctx, wx, wy + word.size * 0.34, word.width, barH, barH / 2, rgba(colour, 0.85));
        } else {
          if (glow) {
            ctx.shadowColor = colours.accent;
            ctx.shadowBlur = word.size * 0.6;
          }
          paintText(ctx, value, wx, wy, ink(colour, word.size));
          if (text.wordMotion === "fill" && phase.state === "current") {
            ctx.save();
            ctx.beginPath();
            ctx.rect(wx - word.size * 0.1, wy - word.size, (word.width + word.size * 0.2) * phase.p, word.size * 2);
            ctx.clip();
            paintText(ctx, value, wx, wy, { ...ink(colours.accent, word.size), effect: "none" });
            ctx.restore();
          }
          noShadow(ctx);
        }
        if (text.wordMotion === "underline" && phase.state === "current") {
          const w = word.width * easeOut(clamp(phase.sinceMs / 140, 0, 1));
          const barH = Math.max(2, word.size * 0.09);
          fillRound(ctx, wx, wy + word.size * 0.5, w, barH, barH / 2, colours.accent);
        }
        setSpacing(ctx, 0);
        ctx.restore();
        if (budget <= 0 && typing) caret = { x: wx + ctx.measureText(value).width * (word.size / Math.max(1, word.size)), y: wy, size: word.size };
        // Meaning under a highlighted word.
        if (row.gloss > 0 && phase.state !== "future") {
          const gloss = glossOf(scene, word);
          if (gloss) {
            const size = block.mainSize * 0.34;
            ctx.save();
            ctx.globalAlpha = alpha * (phase.state === "current" ? easeOut(clamp(phase.sinceMs / 200, 0, 1)) : 1);
            ctx.font = cssFont(fontById("estedad"), 600, size);
            ctx.textAlign = "center";
            ctx.direction = isRtl(gloss) ? "rtl" : "ltr";
            paintText(ctx, gloss, wx + word.width / 2, y + row.height + row.gloss * 0.45, { ...ink(colours.accent, size), effect: text.effect === "none" ? "none" : "shadow" });
            ctx.restore();
            ctx.direction = "ltr";
            ctx.textAlign = "left";
          }
        }
      }
      y += row.height + row.gloss;
    }
    if (text.karaokeBar) {
      const barW = Math.max(block.width, f.u * 20);
      const barH = Math.max(3, f.u * 0.7);
      const bx = chat ? area.left : rowStart(area, align, barW, barW);
      const by = y + f.u * 0.8;
      fillRound(ctx, bx, by, barW, barH, barH / 2, rgba(colours.main, 0.28));
      fillRound(ctx, bx, by, Math.max(barH, barW * state.progress), barH, barH / 2, colours.accent);
    }
  }

  // The meaning (Persian right-to-left, or English).
  if (block.meaning && (!chat || songMs - line.startMs > 250)) {
    const part = block.meaning;
    let y = meaningTop;
    ctx.save();
    ctx.font = cssFont(f.tface, f.tface.regular, part.size);
    ctx.direction = part.rtl ? "rtl" : "ltr";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    let colour = chat ? inkOn(text.accent) : block.rows.length > 0 ? colours.meaning : colours.main;
    // On its own sticker / row box / marker strip the meaning must stay readable.
    const boxed = !chat && (block.rows.length === 0 || text.box === "rows" || text.box === "sticker") && text.box !== "none" && text.box !== "card" && text.box !== "band";
    if (boxed && text.boxOpacity >= 0.45 && Math.abs(luminance(colour) - luminance(text.boxColor)) < 0.42) colour = inkOn(text.boxColor);
    for (const [index, row] of part.rows.entries()) {
      if (budget <= 0) break;
      let value = row;
      if (budget < value.length) value = part.rtl ? value.slice(0, budget) : value.slice(0, budget);
      budget -= value.length;
      const w = part.widths[index];
      const x0 = chat ? area.right - f.u * 3 - w : rowStart(area, align, w, block.width);
      // The marker strip belongs to the sung line; the meaning gets one only when it stands alone.
      if (block.rows.length === 0 || text.box === "rows" || text.box === "sticker")
        if (!chat) drawRowBox(ctx, scene, x0, y, w, part.rowH, part.size, index + 1, easeOut(state.enter));
      ctx.font = cssFont(f.tface, f.tface.regular, part.size);
      ctx.textAlign = part.rtl ? "right" : "left";
      const mid = y + part.rowH / 2;
      paintText(ctx, value, part.rtl ? x0 + w : x0, mid, ink(colour, part.size));
      y += part.rowH;
    }
    ctx.restore();
  }

  if (caret && Math.floor(tMs / 400) % 2 === 0) {
    const c = caret as { x: number; y: number; size: number };
    ctx.fillStyle = colours.accent;
    ctx.fillRect(c.x + c.size * 0.06, c.y - c.size * 0.42, Math.max(2, c.size * 0.07), c.size * 0.84);
  }
  ctx.restore();
}

/** Lines before / after the sung one (stack layout, Apple-Music-like sheet). */
function drawStack(ctx: Ctx, scene: ReelScene, f: F, state: CaptionState, block: Block, area: Area, colours: Colours, fade: number): void {
  const { spec } = scene;
  const { text } = spec;
  const count = text.stackLines;
  if (count <= 0 || !text.showOriginal) return;
  const size = (block.mainSize || text.sizePct * f.u) * 0.62;
  const rowH = size * 1.5 * f.face.lineScale;
  const scroll = (1 - easeOut(state.enter)) * rowH;
  ctx.save();
  ctx.font = cssFont(f.face, f.face.bold, size);
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  const maxW = area.right - area.left;
  for (let k = 1; k <= count; k += 1) {
    for (const direction of [-1, 1]) {
      const line = scene.lines[state.index + direction * k];
      if (!line) continue;
      if (direction < 0 && line.endMs <= spec.clip.startMs) continue;
      if (direction > 0 && line.startMs >= spec.clip.endMs) continue;
      const value = ellipsize(ctx, applyCase(line.text, text.case), maxW);
      const w = ctx.measureText(value).width;
      const y = direction < 0 ? area.centerY - block.height / 2 - rowH * (k - 0.5) - f.u * 1.5 + scroll : area.centerY + block.height / 2 + rowH * (k - 0.5) + f.u * 1.5 + scroll;
      ctx.globalAlpha = fade * (direction < 0 ? 0.32 : 0.45) * (1 - (k - 1) * 0.3);
      if (text.effect !== "none" && direction < 0) ctx.filter = `blur(${(size * 0.04).toFixed(1)}px)`;
      paintText(ctx, value, rowStart(area, text.align, w, w), y, { fill: colours.main, effect: text.effect === "none" ? "none" : "shadow", effectColor: colours.effect, strength: 0.4, size });
      ctx.filter = "none";
    }
  }
  ctx.restore();
}

/** Older lines as earlier chat messages above the current one. */
function drawChatHistory(ctx: Ctx, scene: ReelScene, f: F, state: CaptionState, topOfBlock: number, area: Area, fade: number): void {
  const { decor, text } = scene.spec;
  const size = text.sizePct * f.u * 0.8;
  ctx.save();
  ctx.font = cssFont(f.face, f.face.regular, size);
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  let y = topOfBlock - f.u * 5;
  for (let k = 1; k <= 3; k += 1) {
    const line = scene.lines[state.index - k];
    if (!line || line.endMs <= scene.spec.clip.startMs) break;
    const value = ellipsize(ctx, line.text, (area.right - area.left) * 0.7);
    const w = ctx.measureText(value).width;
    const h = size * 1.9;
    y -= h;
    if (y < area.centerY - (area.right - area.left) * 2) break;
    ctx.globalAlpha = fade * (0.75 - k * 0.15);
    fillRound(ctx, area.left, y, w + f.u * 5, h, f.u * 3.5, decor.frameColor);
    ctx.fillStyle = decor.frameInk;
    ctx.textAlign = "left";
    ctx.fillText(value, area.left + f.u * 2.5, y + h / 2);
    y -= f.u * 2;
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Word card                                                           */
/* ------------------------------------------------------------------ */

interface CardColours {
  bg: string;
  ink: string;
  lemma: string;
  muted: string;
  chip: string;
  border: string | null;
}

function cardColours(scene: ReelScene): CardColours {
  const accent = scene.spec.text.accent;
  switch (scene.spec.cards.style) {
    case "light":
      return { bg: "rgba(255, 255, 255, 0.96)", ink: "#141414", lemma: "#141414", muted: "#5d5d5d", chip: accent, border: null };
    case "dark":
      return { bg: "rgba(18, 18, 18, 0.9)", ink: "#f4f4f4", lemma: accent, muted: "#b4b4b4", chip: accent, border: null };
    case "glass":
      return { bg: "rgba(255, 255, 255, 0.16)", ink: "#ffffff", lemma: "#ffffff", muted: "rgba(255, 255, 255, 0.78)", chip: accent, border: "rgba(255, 255, 255, 0.5)" };
    case "outline":
      return { bg: "rgba(0, 0, 0, 0.3)", ink: "#ffffff", lemma: accent, muted: "rgba(255, 255, 255, 0.8)", chip: accent, border: accent };
    case "sticker":
      return { bg: "#ffffff", ink: "#111111", lemma: accent === "#ffffff" ? "#111111" : accent, muted: "#555555", chip: "#111111", border: "#111111" };
    case "paper":
      return { bg: "#f6f0e1", ink: "#2b2b2b", lemma: "#1d2a4d", muted: "#6b6255", chip: accent, border: null };
    default: {
      const ink = inkOn(accent);
      return {
        bg: accent,
        ink,
        lemma: ink,
        muted: ink === "#111111" ? "rgba(17, 17, 17, 0.7)" : "rgba(255, 255, 255, 0.78)",
        chip: ink === "#111111" ? "#111111" : "#ffffff",
        border: null,
      };
    }
  }
}

function cardLines(scene: ReelScene, card: ScheduledCard): { ipa: string; part: string; meanings: string[]; example: string } {
  const { cards } = scene.spec;
  const word = card.word;
  const meanings: string[] = [];
  if (cards.meaning !== "en" && word.translationFa.trim()) meanings.push(word.translationFa.trim());
  if (cards.meaning !== "fa" && word.translationEn.trim()) meanings.push(word.translationEn.trim());
  return {
    ipa: cards.showIpa && word.ipa ? `/${word.ipa.replace(/^\/|\/$/g, "")}/` : "",
    part: cards.showPart ? (word.partFa || word.partEn || "").trim() : "",
    meanings,
    example: cards.showExample && word.example ? word.example.trim() : "",
  };
}

function cardMeaningFace(scene: ReelScene): ReelFont {
  const face = fontById(scene.spec.text.translationFont);
  return face.lineScale > 1.15 ? fontById("estedad") : face;
}

function drawCard(ctx: Ctx, scene: ReelScene, f: F, card: ScheduledCard, centerY: number, enter: number, exit: number, tMs: number, measureOnly = false): { width: number; height: number } {
  const { cards } = scene.spec;
  const colours = cardColours(scene);
  const content = cardLines(scene, card);
  const k = cards.scale;
  const maxW = Math.min((f.right - f.left) * 0.92, f.u * 82 * k);
  const pad = f.u * 4 * k;
  const inner = maxW - pad * 2;
  const face = f.face;
  const mface = cardMeaningFace(scene);
  const lemmaSize = fitFontSize(card.word.lemma, f.u * 9 * k, f.u * 5 * k, inner, 1, (px) => measureWith(ctx, cssFont(face, face.bold, px)));
  const ipaSize = f.u * 3.4 * k;
  const meaningSize = f.u * 4.4 * k;
  const exampleSize = f.u * 3.2 * k;
  const meaningRows = content.meanings.flatMap((meaning) => wrapText(meaning, inner, measureWith(ctx, cssFont(mface, mface.bold, meaningSize))).slice(0, 2));
  const exampleRows = content.example ? wrapText(content.example, inner, measureWith(ctx, cssFont(face, face.regular, exampleSize))).slice(0, 2) : [];
  const label = fillReelText(cards.label.trim(), varsOf(scene));
  const labelSize = f.u * 2.6 * k;
  let height = pad + lemmaSize * 1.2 * face.lineScale;
  if (label) height += labelSize * 1.6;
  if (content.ipa || content.part) height += ipaSize * 1.6;
  height += f.u * 1.2 * k + meaningRows.length * meaningSize * 1.45 * Math.max(1, mface.lineScale * 0.9);
  if (exampleRows.length) height += f.u * 1.2 * k + exampleRows.length * exampleSize * 1.45;
  height += pad * 0.8;
  const layout = { width: maxW, height };
  if (measureOnly) return layout;

  const visible = easeOut(enter) * (1 - exit);
  if (visible <= 0.001) return layout;
  const local = tMs - card.startMs;
  const duration = card.endMs - card.startMs;
  // Flip: the word first ("guess it"), the meaning after the turn.
  let back = true;
  let scaleX = 1;
  if (cards.reveal === "flip") {
    const flipAt = clamp(duration * 0.45, 900, Math.max(900, duration - 600));
    const turn = 320;
    back = local >= flipAt;
    const d = Math.abs(local - flipAt);
    if (d < turn / 2) scaleX = Math.max(0.02, d / (turn / 2));
  }
  let typedMeaning = Number.POSITIVE_INFINITY;
  if (cards.reveal === "typing") typedMeaning = Math.floor(clamp((local - 300) / 900, 0, 1) * meaningRows.join("").length);

  const cx = f.W / 2;
  ctx.save();
  ctx.globalAlpha *= visible;
  const scale = 0.9 + 0.1 * easeBack(enter);
  ctx.translate(cx, centerY);
  if (cards.style === "sticker") ctx.rotate(-0.04);
  ctx.scale(scale * scaleX, scale);
  ctx.translate(-cx, -centerY);
  const x = cx - maxW / 2;
  let y = centerY - height / 2;
  const radius = cards.style === "paper" ? f.u * 1.2 : f.u * 3.2 * k;
  if (cards.style === "sticker") fillRound(ctx, x + f.u * 1.2, y + f.u * 1.4, maxW, height, radius, "rgba(0, 0, 0, 0.9)");
  else {
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = f.u * 3;
    ctx.shadowOffsetY = f.u * 0.8;
  }
  fillRound(ctx, x, y, maxW, height, radius, colours.bg);
  noShadow(ctx);
  if (colours.border) {
    ctx.strokeStyle = colours.border;
    ctx.lineWidth = cards.style === "sticker" ? f.u * 0.8 : Math.max(2, f.u * 0.4);
    roundRect(ctx, x, y, maxW, height, radius);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  y += pad;
  if (label) {
    ctx.font = cssFont(fontById("estedad"), 700, labelSize);
    ctx.direction = isRtl(label) ? "rtl" : "ltr";
    const labelW = ctx.measureText(label).width + f.u * 3;
    fillRound(ctx, cx - labelW / 2, y - labelSize * 0.1, labelW, labelSize * 1.5, labelSize * 0.75, colours.chip);
    ctx.fillStyle = inkOn(colours.chip.startsWith("#") ? colours.chip : "#ffffff");
    ctx.fillText(label, cx, y + labelSize * 0.65);
    y += labelSize * 1.6;
  }
  const lemmaH = lemmaSize * 1.2 * face.lineScale;
  ctx.direction = "ltr";
  ctx.font = cssFont(face, face.bold, lemmaSize);
  ctx.fillStyle = colours.lemma;
  ctx.fillText(card.word.lemma, cx, y + lemmaH / 2);
  y += lemmaH;
  if (content.ipa || content.part) {
    const pieces = [content.ipa, content.part].filter(Boolean).join("   ·   ");
    // Display fonts (sticker, pixel, Bebas…) have no IPA letters: the phonetics use the system face.
    const ipaFace = content.ipa ? fontById("system") : face;
    ctx.font = cssFont(ipaFace, ipaFace.regular, ipaSize);
    ctx.direction = isRtl(content.part) && !content.ipa ? "rtl" : "ltr";
    ctx.fillStyle = colours.muted;
    ctx.fillText(pieces, cx, y + ipaSize * 0.8);
    y += ipaSize * 1.6;
  }
  y += f.u * 1.2 * k;
  if (!back) {
    // Front of a flip card: a question mark where the meaning will be.
    const rest = centerY + height / 2 - pad * 0.8 - y;
    ctx.font = cssFont(fontById("montserrat"), 800, Math.min(rest * 0.8, meaningSize * 2));
    ctx.fillStyle = colours.muted;
    ctx.direction = "ltr";
    ctx.fillText("?", cx, y + rest / 2);
  } else {
    ctx.font = cssFont(mface, mface.bold, meaningSize);
    ctx.fillStyle = colours.ink;
    const rowH = meaningSize * 1.45 * Math.max(1, mface.lineScale * 0.9);
    let budget = typedMeaning;
    for (const row of meaningRows) {
      if (budget <= 0) break;
      const value = budget < row.length ? row.slice(0, budget) : row;
      budget -= value.length;
      ctx.direction = isRtl(row) ? "rtl" : "ltr";
      ctx.fillText(value, cx, y + rowH / 2);
      y += rowH;
    }
    if (exampleRows.length) {
      y += f.u * 1.2 * k;
      ctx.font = cssFont(face, face.regular, exampleSize);
      ctx.fillStyle = colours.muted;
      ctx.direction = "ltr";
      for (const row of exampleRows) {
        ctx.fillText(row, cx, y + exampleSize * 0.72);
        y += exampleSize * 1.45;
      }
    }
  }
  ctx.restore();
  return layout;
}

/* ------------------------------------------------------------------ */
/* Branding                                                            */
/* ------------------------------------------------------------------ */

function chip(ctx: Ctx, value: string, x: number, y: number, size: number, bg: string, fg: string, anchor: "left" | "right" | "center"): number {
  ctx.font = cssFont(fontById("estedad"), 700, size);
  ctx.direction = isRtl(value) ? "rtl" : "ltr";
  const w = ctx.measureText(value).width + size * 1.4;
  const h = size * 1.8;
  const left = anchor === "left" ? x : anchor === "right" ? x - w : x - w / 2;
  fillRound(ctx, left, y, w, h, h / 2, bg);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(value, left + w / 2, y + h / 2);
  return w;
}

function drawTopChrome(ctx: Ctx, scene: ReelScene, f: F, tMs: number, fade: number): number {
  const { brand, text } = scene.spec;
  const vars = varsOf(scene);
  let y = f.top;
  const total = clipDuration(scene.spec);
  if (brand.progressBar && total > 0) {
    const h = Math.max(3, f.u * 0.6);
    const by = brand.progressPosition === "bottom" ? Math.min(f.H - f.u * 2, f.bottom + f.u * 2) : Math.max(f.u, f.top - f.u * 2.4);
    fillRound(ctx, f.left, by, f.right - f.left, h, h / 2, "rgba(255, 255, 255, 0.25)");
    fillRound(ctx, f.left, by, Math.max(h, (f.right - f.left) * clamp(tMs / total, 0, 1)), h, h / 2, text.accent);
  }
  const watermark = fillReelText(brand.watermark.trim(), vars);
  const badge = fillReelText(brand.badge.trim(), vars);
  const rowH = f.u * 4.5;
  let used = false;
  ctx.save();
  ctx.globalAlpha = fade;
  if (watermark || scene.media.logo) {
    const size = f.u * 2.8;
    const logoH = size * 1.6;
    ctx.globalAlpha = 0.88 * fade;
    let x = f.left;
    const midY = y + logoH / 2;
    if (scene.media.logo) {
      const logo = scene.media.logo;
      const w = (logo.width / Math.max(1, logo.height)) * logoH;
      ctx.drawImage(logo.source, x, y, w, logoH);
      x += w + f.u;
    }
    if (watermark) {
      ctx.font = cssFont(fontById("estedad"), 700, size);
      ctx.textBaseline = "middle";
      ctx.direction = isRtl(watermark) ? "rtl" : "ltr";
      ctx.textAlign = ctx.direction === "rtl" ? "right" : "left";
      const w = ctx.measureText(watermark).width;
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = size * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(watermark, ctx.direction === "rtl" ? x + w : x, midY);
      noShadow(ctx);
      x += w + f.u * 2;
    }
    if (badge && brand.badgeCorner === "top-left") {
      ctx.globalAlpha = fade;
      chip(ctx, badge, x, y + (logoH - f.u * 4.3) / 2, f.u * 2.4, text.accent, inkOn(text.accent), "left");
    }
    used = true;
  } else if (badge && brand.badgeCorner === "top-left") {
    chip(ctx, badge, f.left, y, f.u * 2.4, text.accent, inkOn(text.accent), "left");
    used = true;
  }
  if (badge && brand.badgeCorner === "top-right") {
    ctx.globalAlpha = fade;
    chip(ctx, badge, f.right, y, f.u * 2.4, text.accent, inkOn(text.accent), "right");
    used = true;
  }
  ctx.restore();
  if (used) y += rowH + f.u * 1.4;
  if (brand.showSongTitle && scene.song.title.trim()) {
    const size = f.u * 3;
    ctx.save();
    ctx.globalAlpha = fade;
    const face = fontById(text.font);
    if (brand.titleStyle === "corner") {
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.font = cssFont(face, face.bold, size * 1.25);
      const maxW = (f.right - f.left) * 0.8;
      fillRound(ctx, f.left, y + size * 0.2, f.u * 0.8, size * 3.4, f.u * 0.4, text.accent);
      ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
      ctx.shadowBlur = size * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ellipsize(ctx, scene.song.title, maxW), f.left + f.u * 2.4, y + size * 1.0);
      if (scene.song.artist.trim()) {
        ctx.font = cssFont(face, face.regular, size * 0.95);
        ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
        ctx.fillText(ellipsize(ctx, scene.song.artist, maxW), f.left + f.u * 2.4, y + size * 2.7);
      }
      ctx.restore();
      y += size * 4 + f.u * 1.4;
    } else {
      const label = scene.song.artist.trim() ? `♪  ${scene.song.title}  ·  ${scene.song.artist}` : `♪  ${scene.song.title}`;
      ctx.font = cssFont(face, 500, size);
      ctx.direction = isRtl(label) ? "rtl" : "ltr";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const maxW = (f.right - f.left) * 0.92;
      const value = ellipsize(ctx, label, maxW - f.u * 4);
      const w = ctx.measureText(value).width + f.u * 4;
      const h = size * 1.9;
      if (brand.titleStyle === "chip") fillRound(ctx, f.W / 2 - w / 2, y, w, h, h / 2, "rgba(0, 0, 0, 0.5)");
      else {
        ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
        ctx.shadowBlur = size * 0.5;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillText(value, f.W / 2, y + h / 2);
      ctx.restore();
      y += h + f.u * 1.6;
    }
  }
  return y;
}

function drawHook(ctx: Ctx, scene: ReelScene, f: F, top: number, alpha: number): number {
  const { brand, text } = scene.spec;
  const hook = fillReelText(brand.hook.trim(), varsOf(scene));
  if (!hook || alpha <= 0) return 0;
  const face = fontById(text.font);
  const style = brand.hookStyle;
  const maxW = (f.right - f.left) * (style === "banner" ? 0.94 : 0.86);
  const big = style === "plain" || style === "outline";
  const size = fitFontSize(hook, f.u * (big ? 8.4 : 7.2), f.u * 4.2, maxW, 3, (px) => measureWith(ctx, cssFont(face, face.bold, px)));
  const rows = wrapText(hook, maxW, measureWith(ctx, cssFont(face, face.bold, size)));
  const rowH = size * 1.32 * face.lineScale;
  const pad = f.u * 2.6;
  ctx.save();
  ctx.font = cssFont(face, face.bold, size);
  const width = Math.max(...rows.map((row) => ctx.measureText(row).width)) + pad * 2;
  const height = rows.length * rowH + pad * 1.4;
  const p = easeOut(clamp(alpha, 0, 1));
  const y0 = brand.hookPosition === "center" ? (f.top + f.bottom) / 2 - height / 2 - f.u * 10 : top;
  ctx.globalAlpha = p;
  const cx = f.W / 2;
  if (style === "sticker") {
    ctx.translate(cx, y0 + height / 2);
    ctx.rotate(-0.05);
    ctx.scale(0.8 + 0.2 * easeBack(clamp(alpha * 1.4, 0, 1)), 0.8 + 0.2 * easeBack(clamp(alpha * 1.4, 0, 1)));
    ctx.translate(-cx, -(y0 + height / 2));
  } else ctx.translate(0, (1 - p) * -f.u * 3);
  let ink = inkOn(text.accent);
  if (style === "box") fillRound(ctx, cx - width / 2, y0, width, height, f.u * 2.4, text.accent);
  else if (style === "banner") {
    ctx.fillStyle = text.accent;
    ctx.fillRect(0, y0, f.W, height);
  } else if (style === "sticker") {
    fillRound(ctx, cx - width / 2 + f.u, y0 + f.u * 1.2, width, height, f.u * 2, "rgba(0, 0, 0, 0.9)");
    fillRound(ctx, cx - width / 2, y0, width, height, f.u * 2, "#ffffff");
    ink = "#111111";
  } else ink = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(hook) ? "rtl" : "ltr";
  rows.forEach((row, index) => {
    const y = y0 + pad * 0.7 + rowH * index + rowH / 2;
    if (style === "outline") paintText(ctx, row, cx, y, { fill: "#ffffff", effect: "outline", effectColor: "#000000", strength: 0.9, size });
    else if (style === "plain") paintText(ctx, row, cx, y, { fill: "#ffffff", effect: "shadow", effectColor: "#000000", strength: 0.8, size });
    else {
      ctx.fillStyle = ink;
      ctx.fillText(row, cx, y);
    }
  });
  ctx.restore();
  return brand.hookPosition === "center" ? 0 : (height + f.u * 2) * p;
}

function drawButton(ctx: Ctx, label: string, cx: number, y: number, f: F, accent: string, anchor: "center" | "right" = "center"): number {
  const size = f.u * 4;
  ctx.font = cssFont(fontById("estedad"), 700, size);
  ctx.direction = isRtl(label) ? "rtl" : "ltr";
  const w = ctx.measureText(label).width + size * 2.4;
  const h = size * 2.3;
  const x = anchor === "center" ? cx - w / 2 : cx - w;
  fillRound(ctx, x, y, w, h, h / 2, accent);
  ctx.fillStyle = inkOn(accent);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2);
  return h;
}

function drawMark(ctx: Ctx, scene: ReelScene, f: F, cx: number, cy: number, size: number): void {
  const { brand, text } = scene.spec;
  if (scene.media.logo) {
    const logo = scene.media.logo;
    const ratio = logo.width / Math.max(1, logo.height);
    const h = size;
    const w = Math.min(h * ratio, (f.right - f.left) * 0.8);
    ctx.drawImage(logo.source, cx - w / 2, cy - (w / ratio || h) / 2, w, w / ratio || h);
    return;
  }
  if (scene.media.brandLogo) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
    ctx.shadowBlur = size * 0.12;
    ctx.shadowOffsetY = size * 0.04;
    fillRound(ctx, cx - size / 2, cy - size / 2, size, size, size * 0.23, "#0090ff");
    noShadow(ctx);
    roundRect(ctx, cx - size / 2, cy - size / 2, size, size, size * 0.23);
    ctx.clip();
    ctx.drawImage(scene.media.brandLogo.source, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
    return;
  }
  ctx.fillStyle = text.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = inkOn(text.accent);
  ctx.font = cssFont(fontById("montserrat"), 800, size * 0.52);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "ltr";
  ctx.fillText((brand.ctaTitle.trim()[0] ?? "R").toUpperCase(), cx, cy + size * 0.03);
}

function drawCta(ctx: Ctx, scene: ReelScene, f: F, alpha: number, tMs: number): void {
  if (alpha <= 0) return;
  const { brand, text } = scene.spec;
  const vars = varsOf(scene);
  if (brand.ctaStyle !== "pill") {
    drawInvitePage(ctx, scene, f, tMs, alpha, { vars, drawMark: (cx, cy, size) => drawMark(ctx, scene, f, cx, cy, size) });
    return;
  }
  const title = fillReelText(brand.ctaTitle.trim(), vars);
  const subtitle = fillReelText(brand.ctaSubtitle.trim(), vars);
  const button = fillReelText(brand.ctaButton.trim(), vars);
  const face = fontById(text.font);
  const cx = f.W / 2;
  const maxW = (f.right - f.left) * 0.9;
  ctx.save();
  ctx.globalAlpha = alpha;
  const p = easeBack(clamp(alpha, 0, 1));
  if (brand.ctaStyle === "pill") {
    const h = f.u * 15;
    const y = f.bottom - h - f.u * 4 + (1 - p) * f.u * 10;
    fillRound(ctx, f.left, y, f.right - f.left, h, h / 2, "rgba(10, 10, 10, 0.86)");
    drawMark(ctx, scene, f, f.left + h / 2, y + h / 2, h * 0.68);
    let bw = 0;
    if (button) {
      ctx.save();
      bw = (() => {
        const size = f.u * 3.4;
        ctx.font = cssFont(fontById("estedad"), 700, size);
        return ctx.measureText(button).width + size * 2.4;
      })();
      ctx.restore();
      drawButton(ctx, button, f.right - f.u * 3, y + h / 2 - f.u * 4.6, f, text.accent, "right");
    }
    const tx = f.left + h + f.u;
    const tw = f.right - tx - bw - f.u * 5;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if (title) {
      ctx.font = cssFont(face, face.bold, f.u * 4);
      ctx.direction = isRtl(title) ? "rtl" : "ltr";
      ctx.textAlign = ctx.direction === "rtl" ? "right" : "left";
      ctx.fillStyle = "#ffffff";
      const value = ellipsize(ctx, title, tw);
      ctx.fillText(value, ctx.direction === "rtl" ? tx + tw : tx, y + h * (subtitle ? 0.36 : 0.5));
    }
    if (subtitle) {
      ctx.font = cssFont(face, face.regular, f.u * 3);
      ctx.direction = isRtl(subtitle) ? "rtl" : "ltr";
      ctx.textAlign = ctx.direction === "rtl" ? "right" : "left";
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.fillText(ellipsize(ctx, subtitle, tw), ctx.direction === "rtl" ? tx + tw : tx, y + h * 0.68);
    }
    ctx.restore();
    return;
  }
  const card = brand.ctaStyle === "card";
  ctx.fillStyle = card ? "rgba(0, 0, 0, 0.45)" : "rgba(0, 0, 0, 0.74)";
  ctx.fillRect(0, 0, f.W, f.H);
  const cy = (f.top + f.bottom) / 2;
  ctx.translate(cx, cy);
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
  ctx.translate(-cx, -cy);
  const markSize = f.u * (card ? 16 : 22);
  const titleSize = title ? fitFontSize(title, f.u * (card ? 7 : 9), f.u * 5, maxW * (card ? 0.86 : 1), 2, (px) => measureWith(ctx, cssFont(face, face.bold, px))) : 0;
  const titleRows = title ? wrapText(title, maxW * (card ? 0.86 : 1), measureWith(ctx, cssFont(face, face.bold, titleSize))) : [];
  const subSize = f.u * (card ? 3.8 : 4.4);
  const subRows = subtitle ? wrapText(subtitle, maxW * 0.86, measureWith(ctx, cssFont(face, face.regular, subSize))).slice(0, 3) : [];
  const contentH = markSize + f.u * 5 + titleRows.length * titleSize * 1.3 + (titleRows.length ? f.u * 1.5 : 0) + subRows.length * subSize * 1.5 + (button ? f.u * 13 : 0);
  let y = cy - contentH / 2;
  const fg = card ? "#141414" : "#ffffff";
  if (card) {
    const pad = f.u * 6;
    ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
    ctx.shadowBlur = f.u * 4;
    fillRound(ctx, f.left, y - pad, f.right - f.left, contentH + pad * 2, f.u * 5, "#ffffff");
    noShadow(ctx);
  }
  drawMark(ctx, scene, f, cx, y + markSize / 2, markSize);
  y += markSize + f.u * 5;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (titleRows.length) {
    ctx.font = cssFont(face, face.bold, titleSize);
    ctx.fillStyle = fg;
    for (const row of titleRows) {
      ctx.direction = isRtl(row) ? "rtl" : "ltr";
      ctx.fillText(row, cx, y + titleSize * 0.6);
      y += titleSize * 1.3;
    }
    y += f.u * 1.5;
  }
  if (subRows.length) {
    ctx.font = cssFont(face, face.regular, subSize);
    ctx.fillStyle = card ? "#555555" : rgba("#ffffff", 0.9);
    for (const row of subRows) {
      ctx.direction = isRtl(row) ? "rtl" : "ltr";
      ctx.fillText(row, cx, y + subSize * 0.7);
      y += subSize * 1.5;
    }
  }
  if (button) drawButton(ctx, button, cx, y + f.u * 3, f, text.accent);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Frame                                                               */
/* ------------------------------------------------------------------ */

/** Draw the reel at reel time `tMs` (0 = clip start). `video` = the background video frame for that time. */
export function drawReelFrame(ctx: Ctx, scene: ReelScene, tMs: number, video: Sized | null = null): void {
  const f = geoOf(scene);
  const { spec } = scene;
  const { text, decor } = spec;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  ctx.globalCompositeOperation = "source-over";
  const level = decor.beatPulse > 0 ? loudness(scene, tMs) : 0;
  drawBackground(ctx, scene, f, tMs, video, 1 + decor.beatPulse * 0.035 * level);
  drawVignette(ctx, f, decor.vignette);
  drawParticles(ctx, scene, f, tMs);

  const cta = ctaAlpha(spec, tMs);
  const fade = 1 - cta;
  const chromeBottom = drawTopChrome(ctx, scene, f, tMs, fade);
  const frameTop = Math.max(f.top, chromeBottom) + frameReserveTop(scene, f);
  drawFrame(ctx, scene, f, tMs, frameTop, scene.songDurationMs ?? 0);
  drawLetterbox(ctx, f, decor.letterbox);
  drawBorder(ctx, f, decor.border, decor.borderColor);
  const reserveBottom = drawVisualizer(ctx, scene, f, tMs, frameTop) || visualizerReserve(scene, f);
  const hookHeight = drawHook(ctx, scene, f, chromeBottom, hookAlpha(spec, tMs) * fade);

  let slot = frameSlot(scene, f, frameTop);
  if (!slot && decor.visualizer === "ring") {
    const ring = ringGeometry(scene, f, frameTop);
    const below = ring.cy + ring.r * 1.55;
    slot = { box: { x: f.left, y: below, w: f.right - f.left, h: Math.max(f.u * 10, f.bottom - reserveBottom - below) }, panel: false };
  }
  const contentTop = slot ? slot.box.y : Math.max(frameTop + hookHeight, f.top);
  const contentBottom = slot ? slot.box.y + slot.box.h : f.bottom - reserveBottom;
  const areaLeft = slot ? slot.box.x : f.left;
  const areaW = slot ? slot.box.w : f.right - f.left;
  const maxWidth = areaW * (text.widthPct / 100);
  const area: Area = { left: areaLeft + (areaW - maxWidth) / 2, right: areaLeft + (areaW + maxWidth) / 2, centerY: 0 };

  const caption = captionAt(scene.lines, spec, tMs);
  const songMs = spec.clip.startMs + tMs;
  let block: Block | null = null;
  let row: WordRowLayout | null = null;
  let pageEnter = 1;
  if (caption) {
    const line = caption.line;
    const timings = wordTimings(line.text, line.startMs, Math.max(line.endMs, line.startMs + 200));
    const range = pageRange(scene, timings, songMs + WORD_LEAD_MS);
    if (range.from > 0) pageEnter = clamp((songMs + WORD_LEAD_MS - range.startMs) / (220 / text.speed), 0, 1);
    const notifyRoom = decor.frame === "notify" ? f.u * 15 : 0;
    row = layoutWordRow(ctx, scene, line, maxWidth, f.u);
    const rowRoom = row ? row.height + f.u * 3 : 0;
    block = fittedBlock(ctx, scene, f, line, range, maxWidth, Math.max(f.u * 8, contentBottom - contentTop - notifyRoom - rowRoom));
  }
  const active = cardAt(scene.cards, tMs);
  const cardsOn = spec.cards.enabled && scene.cards.length > 0;
  const blockH = block?.height ?? 0;
  const anchor = slot?.anchor ?? text.position;
  let captionY: number;
  if (anchor === "top") captionY = contentTop + blockH / 2 + f.u * (decor.frame === "notify" ? 15 : 2);
  else if (anchor === "center") {
    const mid = (contentTop + contentBottom) / 2;
    captionY = !slot && cardsOn && spec.cards.position === "auto" ? Math.max(f.H * 0.6, mid + f.u * 6) : mid;
  } else captionY = contentBottom - blockH / 2 - f.u * 2;
  captionY += (text.offsetY / 100) * f.H;
  // The word row and the line are placed as one unit.
  const rowRoom = row ? row.height + f.u * 3 : 0;
  const below = spec.wordRow.position === "below";
  if (row) captionY += below ? -rowRoom / 2 : rowRoom / 2;
  // Keep the block (and the row) inside its area whatever its height.
  const unitTop = blockH / 2 + (below ? 0 : rowRoom);
  const unitBottom = blockH / 2 + (below ? rowRoom : 0);
  if (contentBottom - contentTop > blockH + rowRoom) captionY = clamp(captionY, contentTop + unitTop, contentBottom - unitBottom);
  area.centerY = captionY;

  if (active && fade > 0) {
    const measure = drawCard(ctx, scene, f, active.card, 0, 1, 0, tMs, true);
    let cardY: number;
    const top = Math.max(frameTop + hookHeight, f.top);
    switch (spec.cards.position) {
      case "top":
        cardY = top + measure.height / 2 + f.u * 2;
        break;
      case "center":
        cardY = (f.top + f.bottom) / 2;
        break;
      case "bottom":
        cardY = f.bottom - reserveBottom - measure.height / 2 - f.u * 2;
        break;
      default:
        if (captionY < (f.top + f.bottom) / 2) cardY = Math.min(f.bottom - measure.height / 2, captionY + blockH / 2 + f.u * 6 + measure.height / 2);
        else {
          const room = captionY - blockH / 2 - f.u * 4;
          cardY = Math.min(room - measure.height / 2, Math.max(top + measure.height / 2 + f.u * 2, f.H * 0.33));
        }
    }
    drawCard(ctx, scene, f, active.card, cardY, active.enter, Math.max(active.exit, cta), tMs);
  }

  if (caption && block && fade > 0) {
    const colours = coloursOf(scene, slot);
    if (text.layout === "stack") drawStack(ctx, scene, f, caption, block, area, colours, fade * (1 - caption.exit));
    if (decor.frame === "chat") drawChatHistory(ctx, scene, f, caption, captionY - blockH / 2, area, fade);
    drawBlock(ctx, scene, f, caption, block, area, tMs, colours, slot, pageEnter, fade);
    if (row) {
      const rowTop = below ? captionY + blockH / 2 + f.u * 3 : captionY - blockH / 2 - f.u * 3 - row.height;
      drawWordRow(ctx, scene, row, caption.line, area.left, rowTop, songMs, fade * (1 - caption.exit), f.u);
    }
  }

  drawCta(ctx, scene, f, cta, tMs);
  if (decor.scanlines) drawScanlines(ctx, f, tMs);
  drawGrain(ctx, f, decor.grain, tMs);
  ctx.restore();
}

/** Platform-UI overlay for the preview only (never encoded). */
export function drawSafeZones(ctx: Ctx, scene: ReelScene): void {
  const f = geoOf(scene);
  ctx.save();
  ctx.fillStyle = "rgba(255, 60, 60, 0.16)";
  ctx.fillRect(0, 0, f.W, f.top);
  ctx.fillRect(0, f.bottom, f.W, f.H - f.bottom);
  ctx.fillRect(0, f.top, f.left, f.bottom - f.top);
  ctx.fillRect(f.right, f.top, f.W - f.right, f.bottom - f.top);
  ctx.strokeStyle = "rgba(255, 90, 90, 0.85)";
  ctx.setLineDash([f.u * 1.2, f.u * 0.8]);
  ctx.lineWidth = Math.max(2, f.u * 0.25);
  ctx.strokeRect(f.left, f.top, f.right - f.left, f.bottom - f.top);
  ctx.restore();
}

/** Wait until the reel fonts can be drawn on canvas (they are bundled, but load lazily). */
export async function loadReelFonts(spec: ReelSpec, sample: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const text = `${sample} واژهٔ این آهنگ Reedance ♪ 0123`;
  const wanted = new Set([spec.text.font, spec.text.translationFont]);
  // Every face once (frames, hooks and cards use several of them).
  const faces = [...REEL_FONTS].sort((a, b) => Number(wanted.has(b.id)) - Number(wanted.has(a.id)));
  await Promise.all(
    faces.flatMap((item) => [...new Set([item.bold, item.regular, 500, 600])].map((weight) => document.fonts.load(`${weight} 40px ${item.family}`, text).catch(() => []))),
  );
}
