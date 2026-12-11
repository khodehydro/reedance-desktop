import {
  captionAt,
  cardAt,
  clipDuration,
  ctaAlpha,
  fitFontSize,
  fontById,
  formatById,
  hookAlpha,
  kenBurns,
  segmentLine,
  slideAt,
  wrapSpans,
  wrapText,
  type CaptionState,
  type ReelFont,
  type ReelLine,
  type ReelSpec,
  type ScheduledCard,
  type WrappedWord,
} from "@shared/reels";

/**
 * Reels compositor (1.0.45): draws one frame of a reel on a 2D canvas.
 *
 * The same function feeds the live preview (scaled down in the tab) and the
 * MP4 export (full size, frame by frame), so what the operator sees is what
 * gets encoded. Flat colours only (studio design rule).
 */

export interface Sized {
  source: CanvasImageSource;
  width: number;
  height: number;
}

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
  };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
export function isRtl(value: string): boolean {
  return RTL.test(value);
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const easeOut = (p: number): number => 1 - (1 - p) ** 3;
const easeBack = (p: number): number => {
  const c = 1.5;
  return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2;
};

function font(face: ReelFont, weight: number, px: number): string {
  return `${weight} ${Math.round(px)}px ${face.family}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "ffffff";
  const n = parseInt(value, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Relative luminance → a readable ink on that colour. */
export function inkOn(hex: string): string {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "ffffff";
  const n = parseInt(value, 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return lum > 0.6 ? "#111111" : "#ffffff";
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draw `media` to cover the frame, zoomed by `scale` and shifted by fractions of the frame. */
function drawCoverFit(ctx: Ctx, media: Sized, W: number, H: number, scale = 1, dx = 0, dy = 0): void {
  if (media.width <= 0 || media.height <= 0) return;
  const ratio = Math.max(W / media.width, H / media.height) * scale;
  const w = media.width * ratio;
  const h = media.height * ratio;
  ctx.drawImage(media.source, (W - w) / 2 + dx * W, (H - h) / 2 + dy * H, w, h);
}

function drawBackground(ctx: Ctx, scene: ReelScene, tMs: number, video: Sized | null): void {
  const { spec, width: W, height: H } = scene;
  const bg = spec.background;
  ctx.fillStyle = bg.color;
  ctx.fillRect(0, 0, W, H);
  const blur = (bg.blur * Math.min(W, H)) / 1080;
  ctx.save();
  if (blur > 0.5) ctx.filter = `blur(${blur.toFixed(1)}px)`;
  // A blurred edge would show the fill colour; overscan a little.
  const over = blur > 0.5 ? 1 + (blur * 4) / Math.min(W, H) : 1;
  if (bg.mode === "video" && video) {
    drawCoverFit(ctx, video, W, H, over);
  } else if (bg.mode === "images") {
    const count = scene.media.images.length;
    const slide = slideAt(count, bg.slideMs, bg.transitionMs, tMs);
    if (slide.index >= 0) {
      const current = scene.media.images[slide.index];
      if (current) {
        const kb = bg.kenBurns ? kenBurns(slide.index, slide.localMs, bg.slideMs) : { scale: 1, dx: 0, dy: 0 };
        drawCoverFit(ctx, current, W, H, kb.scale * over, kb.dx, kb.dy);
      }
      const next = scene.media.images[slide.next];
      if (slide.mix > 0 && next) {
        const local = slide.localMs - bg.slideMs;
        const kb = bg.kenBurns ? kenBurns(slide.next, Math.max(0, local + Math.min(bg.transitionMs, bg.slideMs / 2)), bg.slideMs) : { scale: 1, dx: 0, dy: 0 };
        ctx.globalAlpha = slide.mix;
        drawCoverFit(ctx, next, W, H, kb.scale * over, kb.dx, kb.dy);
        ctx.globalAlpha = 1;
      }
    }
  } else if (bg.mode === "cover" && scene.media.cover) {
    const total = Math.max(1, clipDuration(spec));
    const kb = bg.kenBurns ? kenBurns(0, tMs, total) : { scale: 1, dx: 0, dy: 0 };
    drawCoverFit(ctx, scene.media.cover, W, H, kb.scale * over, kb.dx, kb.dy);
  }
  ctx.restore();
  if (bg.dim > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${bg.dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}

interface Frame {
  W: number;
  H: number;
  u: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  face: ReelFont;
}

function frameOf(scene: ReelScene): Frame {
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
  };
}

/* ------------------------------------------------------------------ */
/* Captions                                                            */
/* ------------------------------------------------------------------ */

interface CaptionLayout {
  rows: WrappedWord[][];
  size: number;
  meaningRows: string[];
  meaningSize: number;
  meaningRtl: boolean;
  height: number;
  rowHeight: number;
  meaningRowHeight: number;
  gap: number;
  maxRowWidth: number;
}

const layoutCache = new Map<string, CaptionLayout>();

function measureWith(ctx: Ctx, css: string): (value: string) => number {
  return (value: string) => {
    ctx.font = css;
    return ctx.measureText(value).width;
  };
}

function captionLayout(ctx: Ctx, scene: ReelScene, f: Frame, line: ReelLine, maxWidth: number): CaptionLayout {
  const { text } = scene.spec;
  const meaning = text.translation === "fa" ? line.translationFa : text.translation === "en" ? line.translationEn : "";
  const key = [
    line.id,
    line.text,
    meaning,
    f.W,
    f.H,
    maxWidth,
    text.font,
    text.sizePct,
    text.translationSizePct,
    text.showOriginal,
    text.highlightWords,
    [...scene.highlight].join(","),
  ].join("|");
  const cached = layoutCache.get(key);
  if (cached) return cached;
  ctx.save();
  let rows: WrappedWord[][] = [];
  let size = 0;
  if (text.showOriginal && line.text.trim()) {
    size = fitFontSize(line.text, text.sizePct * f.u, text.sizePct * f.u * 0.55, maxWidth, 3, (px) => measureWith(ctx, font(f.face, f.face.bold, px)));
    const spans = text.highlightWords ? segmentLine(line, scene.highlight) : [{ text: line.text, highlighted: false }];
    rows = wrapSpans(spans, maxWidth, measureWith(ctx, font(f.face, f.face.bold, size)));
  }
  let meaningRows: string[] = [];
  let meaningSize = 0;
  if (meaning.trim()) {
    meaningSize = fitFontSize(meaning, text.translationSizePct * f.u, text.translationSizePct * f.u * 0.55, maxWidth, 3, (px) =>
      measureWith(ctx, font(f.face, f.face.regular, px)),
    );
    meaningRows = wrapText(meaning, maxWidth, measureWith(ctx, font(f.face, f.face.regular, meaningSize)));
  }
  ctx.restore();
  const rowHeight = size * 1.32;
  const meaningRowHeight = meaningSize * 1.45;
  const gap = rows.length > 0 && meaningRows.length > 0 ? f.u * 1.6 : 0;
  const space = measureWith(ctx, font(f.face, f.face.bold, size))(" ");
  const maxRowWidth = Math.max(0, ...rows.map((row) => row.reduce((sum, word) => sum + word.width, 0) + space * (row.length - 1)));
  const layout: CaptionLayout = {
    rows,
    size,
    meaningRows,
    meaningSize,
    meaningRtl: isRtl(meaning),
    height: rows.length * rowHeight + gap + meaningRows.length * meaningRowHeight,
    rowHeight,
    meaningRowHeight,
    gap,
    maxRowWidth,
  };
  if (layoutCache.size > 400) layoutCache.clear();
  layoutCache.set(key, layout);
  return layout;
}

function textEffects(ctx: Ctx, scene: ReelScene, size: number): void {
  const box = scene.spec.text.box;
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  if (box === "shadow") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = size * 0.35;
    ctx.shadowOffsetY = size * 0.05;
  }
}

function drawRowBox(ctx: Ctx, scene: ReelScene, cx: number, y: number, rowWidth: number, rowHeight: number, u: number): void {
  if (scene.spec.text.box !== "box") return;
  const padX = u * 2.2;
  const padY = rowHeight * 0.08;
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
  roundRect(ctx, cx - rowWidth / 2 - padX, y - padY, rowWidth + padX * 2, rowHeight + padY * 2, u * 1.6);
  ctx.fill();
  ctx.restore();
}

function drawCaption(ctx: Ctx, scene: ReelScene, f: Frame, state: CaptionState, centerY: number, alpha: number, layout: CaptionLayout): void {
  const { text } = scene.spec;
  const cx = f.W / 2;
  const enter = easeOut(state.enter);
  let scale = 1;
  let shift = 0;
  if (text.animation === "pop") scale = 0.86 + 0.14 * easeBack(state.enter);
  if (text.animation === "slide") shift = (1 - enter) * f.u * 5;
  const visibility = (text.animation === "none" ? 1 : enter) * (1 - state.exit) * alpha;
  if (visibility <= 0.001) return;

  ctx.save();
  ctx.globalAlpha = visibility;
  ctx.translate(cx, centerY + shift);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -centerY);
  let y = centerY - layout.height / 2;

  // The sung line (target language, left-to-right) word by word so highlights can be coloured.
  if (layout.rows.length > 0) {
    const css = font(f.face, f.face.bold, layout.size);
    ctx.font = css;
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const space = ctx.measureText(" ").width;
    for (const row of layout.rows) {
      const rowWidth = row.reduce((sum, word) => sum + word.width, 0) + space * (row.length - 1);
      drawRowBox(ctx, scene, cx, y, rowWidth, layout.rowHeight, f.u);
      textEffects(ctx, scene, layout.size);
      let x = cx - rowWidth / 2;
      const mid = y + layout.rowHeight / 2;
      for (const word of row) {
        if (text.box === "outline") {
          ctx.lineJoin = "round";
          ctx.lineWidth = layout.size * 0.16;
          ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
          ctx.strokeText(word.text, x, mid);
        }
        ctx.fillStyle = word.highlighted ? text.accent : text.color;
        ctx.fillText(word.text, x, mid);
        x += word.width + space;
      }
      y += layout.rowHeight;
    }
    if (text.karaokeBar) {
      const barW = Math.max(layout.maxRowWidth, f.u * 20);
      const barH = Math.max(3, f.u * 0.7);
      const bx = cx - barW / 2;
      const by = y + f.u * 0.4;
      ctx.shadowColor = "transparent";
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      roundRect(ctx, bx, by, barW, barH, barH / 2);
      ctx.fill();
      ctx.fillStyle = text.accent;
      roundRect(ctx, bx, by, Math.max(barH, barW * state.progress), barH, barH / 2);
      ctx.fill();
    }
  }
  y += layout.gap;

  // The meaning (Persian right-to-left, or English).
  if (layout.meaningRows.length > 0) {
    ctx.font = font(f.face, f.face.regular, layout.meaningSize);
    ctx.direction = layout.meaningRtl ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const row of layout.meaningRows) {
      const rowWidth = ctx.measureText(row).width;
      drawRowBox(ctx, scene, cx, y, rowWidth, layout.meaningRowHeight, f.u);
      textEffects(ctx, scene, layout.meaningSize);
      const mid = y + layout.meaningRowHeight / 2;
      if (text.box === "outline") {
        ctx.lineJoin = "round";
        ctx.lineWidth = layout.meaningSize * 0.16;
        ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
        ctx.strokeText(row, cx, mid);
      }
      ctx.fillStyle = layout.rows.length > 0 ? hexToRgba(text.color, 0.92) : text.color;
      ctx.fillText(row, cx, mid);
      y += layout.meaningRowHeight;
    }
  }
  ctx.restore();
}

function drawNeighbour(ctx: Ctx, scene: ReelScene, f: Frame, line: ReelLine, y: number, alpha: number): void {
  const size = scene.spec.text.sizePct * f.u * 0.55;
  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.font = font(f.face, f.face.regular, size);
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxWidth = (f.right - f.left) * 0.9;
  let value = line.text;
  while (value.length > 4 && ctx.measureText(value).width > maxWidth) value = `${value.slice(0, -2).trimEnd()}…`.replace(/……$/, "…");
  textEffects(ctx, scene, size);
  ctx.fillStyle = scene.spec.text.color;
  ctx.fillText(value, f.W / 2, y);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Word card                                                           */
/* ------------------------------------------------------------------ */

interface CardLayout {
  width: number;
  height: number;
}

function cardColours(scene: ReelScene): { bg: string; ink: string; lemma: string; muted: string; chip: string } {
  const accent = scene.spec.text.accent;
  switch (scene.spec.cards.style) {
    case "light":
      return { bg: "rgba(255, 255, 255, 0.96)", ink: "#141414", lemma: "#141414", muted: "#5d5d5d", chip: accent };
    case "dark":
      return { bg: "rgba(18, 18, 18, 0.9)", ink: "#f4f4f4", lemma: accent, muted: "#b4b4b4", chip: accent };
    default: {
      const ink = inkOn(accent);
      return {
        bg: accent,
        ink,
        lemma: ink,
        muted: ink === "#111111" ? "rgba(17, 17, 17, 0.7)" : "rgba(255, 255, 255, 0.78)",
        chip: ink === "#111111" ? "#111111" : "#ffffff",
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

function drawCard(ctx: Ctx, scene: ReelScene, f: Frame, card: ScheduledCard, centerY: number, enter: number, exit: number, measureOnly = false): CardLayout {
  const colours = cardColours(scene);
  const content = cardLines(scene, card);
  const maxW = Math.min((f.right - f.left) * 0.9, f.u * 82);
  const pad = f.u * 4;
  const inner = maxW - pad * 2;
  const lemmaSize = fitFontSize(card.word.lemma, f.u * 9, f.u * 5, inner, 1, (px) => measureWith(ctx, font(f.face, f.face.bold, px)));
  const ipaSize = f.u * 3.4;
  const meaningSize = f.u * 4.4;
  const exampleSize = f.u * 3.2;
  const meaningRows = content.meanings.flatMap((meaning) => wrapText(meaning, inner, measureWith(ctx, font(f.face, f.face.regular, meaningSize))).slice(0, 2));
  const exampleRows = content.example ? wrapText(content.example, inner, measureWith(ctx, font(f.face, f.face.regular, exampleSize))).slice(0, 2) : [];
  const labelSize = f.u * 2.6;
  let height = pad + labelSize * 1.6 + lemmaSize * 1.2;
  if (content.ipa || content.part) height += ipaSize * 1.6;
  height += f.u * 1.2 + meaningRows.length * meaningSize * 1.45;
  if (exampleRows.length) height += f.u * 1.2 + exampleRows.length * exampleSize * 1.45;
  height += pad * 0.8;
  const layout = { width: maxW, height };
  if (measureOnly) return layout;

  const visible = easeOut(enter) * (1 - exit);
  if (visible <= 0.001) return layout;
  const cx = f.W / 2;
  ctx.save();
  ctx.globalAlpha = visible;
  const scale = 0.9 + 0.1 * easeBack(enter);
  ctx.translate(cx, centerY);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -centerY);
  const x = cx - maxW / 2;
  let y = centerY - height / 2;
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = f.u * 3;
  ctx.shadowOffsetY = f.u * 0.8;
  ctx.fillStyle = colours.bg;
  roundRect(ctx, x, y, maxW, height, f.u * 3.2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  y += pad;
  // Small label ("a word from the song") in a chip.
  ctx.font = font(f.face, f.face.bold, labelSize);
  ctx.direction = "rtl";
  const label = "واژهٔ این آهنگ";
  const labelW = ctx.measureText(label).width + f.u * 3;
  ctx.fillStyle = colours.chip;
  roundRect(ctx, cx - labelW / 2, y - labelSize * 0.1, labelW, labelSize * 1.5, labelSize * 0.75);
  ctx.fill();
  ctx.fillStyle = inkOn(colours.chip.startsWith("#") ? colours.chip : "#ffffff");
  ctx.fillText(label, cx, y + labelSize * 0.65);
  y += labelSize * 1.6;

  ctx.direction = "ltr";
  ctx.font = font(f.face, f.face.bold, lemmaSize);
  ctx.fillStyle = colours.lemma;
  ctx.fillText(card.word.lemma, cx, y + lemmaSize * 0.6);
  y += lemmaSize * 1.2;

  if (content.ipa || content.part) {
    const pieces = [content.ipa, content.part].filter(Boolean).join("   ·   ");
    ctx.font = font(f.face, f.face.regular, ipaSize);
    ctx.direction = isRtl(content.part) && !content.ipa ? "rtl" : "ltr";
    ctx.fillStyle = colours.muted;
    ctx.fillText(pieces, cx, y + ipaSize * 0.8);
    y += ipaSize * 1.6;
  }
  y += f.u * 1.2;
  ctx.font = font(f.face, f.face.bold, meaningSize);
  ctx.fillStyle = colours.ink;
  for (const row of meaningRows) {
    ctx.direction = isRtl(row) ? "rtl" : "ltr";
    ctx.fillText(row, cx, y + meaningSize * 0.72);
    y += meaningSize * 1.45;
  }
  if (exampleRows.length) {
    y += f.u * 1.2;
    ctx.font = font(f.face, f.face.regular, exampleSize);
    ctx.fillStyle = colours.muted;
    ctx.direction = "ltr";
    for (const row of exampleRows) {
      ctx.fillText(row, cx, y + exampleSize * 0.72);
      y += exampleSize * 1.45;
    }
  }
  ctx.restore();
  return layout;
}

/* ------------------------------------------------------------------ */
/* Branding                                                            */
/* ------------------------------------------------------------------ */

function drawTopChrome(ctx: Ctx, scene: ReelScene, f: Frame, tMs: number, fade: number): number {
  const { brand } = scene.spec;
  let y = f.top;
  const total = clipDuration(scene.spec);
  if (brand.progressBar && total > 0) {
    const h = Math.max(3, f.u * 0.6);
    const by = Math.max(f.u, f.top - f.u * 2.4);
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    roundRect(ctx, f.left, by, f.right - f.left, h, h / 2);
    ctx.fill();
    ctx.fillStyle = scene.spec.text.accent;
    roundRect(ctx, f.left, by, Math.max(h, (f.right - f.left) * clamp(tMs / total, 0, 1)), h, h / 2);
    ctx.fill();
  }
  if (brand.watermark.trim() || scene.media.logo) {
    const size = f.u * 2.8;
    const logoH = size * 1.6;
    ctx.save();
    ctx.globalAlpha = 0.85 * fade;
    let x = f.left;
    const midY = y + logoH / 2;
    if (scene.media.logo) {
      const logo = scene.media.logo;
      const w = (logo.width / Math.max(1, logo.height)) * logoH;
      ctx.drawImage(logo.source, x, y, w, logoH);
      x += w + f.u;
    }
    if (brand.watermark.trim()) {
      ctx.font = font(fontById("estedad"), 700, size);
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.direction = isRtl(brand.watermark) ? "rtl" : "ltr";
      if (ctx.direction === "rtl") ctx.textAlign = "right";
      const w = ctx.measureText(brand.watermark).width;
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = size * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(brand.watermark, ctx.direction === "rtl" ? x + w : x, midY);
    }
    ctx.restore();
    y += logoH + f.u * 1.6;
  }
  if (brand.showSongTitle && scene.song.title.trim()) {
    const size = f.u * 3;
    const label = scene.song.artist.trim() ? `♪  ${scene.song.title}  ·  ${scene.song.artist}` : `♪  ${scene.song.title}`;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = font(fontById(scene.spec.text.font), 500, size);
    ctx.direction = isRtl(label) ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let value = label;
    const maxW = (f.right - f.left) * 0.92;
    while (value.length > 6 && ctx.measureText(value).width > maxW - f.u * 4) value = `${value.slice(0, -2)}…`.replace(/……$/, "…");
    const w = ctx.measureText(value).width + f.u * 4;
    const h = size * 1.9;
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    roundRect(ctx, f.W / 2 - w / 2, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(value, f.W / 2, y + h / 2);
    ctx.restore();
    y += h + f.u * 1.6;
  }
  return y;
}

function drawHook(ctx: Ctx, scene: ReelScene, f: Frame, top: number, alpha: number): number {
  const hook = scene.spec.brand.hook.trim();
  if (!hook || alpha <= 0) return 0;
  const face = fontById(scene.spec.text.font);
  const maxW = (f.right - f.left) * 0.88;
  const size = fitFontSize(hook, f.u * 7.2, f.u * 4.2, maxW, 3, (px) => measureWith(ctx, font(face, face.bold, px)));
  const rows = wrapText(hook, maxW, measureWith(ctx, font(face, face.bold, size)));
  const rowH = size * 1.35;
  const pad = f.u * 2.6;
  ctx.save();
  ctx.font = font(face, face.bold, size);
  const width = Math.max(...rows.map((row) => ctx.measureText(row).width)) + pad * 2;
  const height = rows.length * rowH + pad * 1.4;
  const p = easeOut(clamp(alpha, 0, 1));
  ctx.globalAlpha = p;
  ctx.translate(0, (1 - p) * -f.u * 3);
  const accent = scene.spec.text.accent;
  ctx.fillStyle = accent;
  roundRect(ctx, f.W / 2 - width / 2, top, width, height, f.u * 2.4);
  ctx.fill();
  ctx.fillStyle = inkOn(accent);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = isRtl(hook) ? "rtl" : "ltr";
  rows.forEach((row, index) => ctx.fillText(row, f.W / 2, top + pad * 0.7 + rowH * index + rowH / 2));
  ctx.restore();
  return (height + f.u * 2) * p;
}

function drawCta(ctx: Ctx, scene: ReelScene, f: Frame, alpha: number): void {
  if (alpha <= 0) return;
  const { brand, text } = scene.spec;
  const face = fontById(text.font);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(0, 0, 0, 0.74)";
  ctx.fillRect(0, 0, f.W, f.H);
  const p = easeBack(clamp(alpha, 0, 1));
  const cx = f.W / 2;
  const cy = (f.top + f.bottom) / 2;
  ctx.translate(cx, cy);
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
  ctx.translate(-cx, -cy);
  const markSize = f.u * 22;
  let y = cy - markSize * 0.9;
  if (scene.media.logo) {
    const logo = scene.media.logo;
    const ratio = logo.width / Math.max(1, logo.height);
    const h = markSize;
    const w = Math.min(h * ratio, (f.right - f.left) * 0.8);
    ctx.drawImage(logo.source, cx - w / 2, y - h / 2, w, w / ratio || h);
  } else {
    ctx.fillStyle = text.accent;
    ctx.beginPath();
    ctx.arc(cx, y, markSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = inkOn(text.accent);
    ctx.font = font(fontById("montserrat"), 800, markSize * 0.52);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText((brand.ctaTitle.trim()[0] ?? "R").toUpperCase(), cx, y + markSize * 0.03);
  }
  y += markSize / 2 + f.u * 5;
  const maxW = (f.right - f.left) * 0.9;
  if (brand.ctaTitle.trim()) {
    const size = fitFontSize(brand.ctaTitle, f.u * 9, f.u * 5, maxW, 2, (px) => measureWith(ctx, font(face, face.bold, px)));
    ctx.font = font(face, face.bold, size);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const row of wrapText(brand.ctaTitle, maxW, measureWith(ctx, font(face, face.bold, size)))) {
      ctx.direction = isRtl(row) ? "rtl" : "ltr";
      ctx.fillText(row, cx, y + size * 0.6);
      y += size * 1.3;
    }
    y += f.u * 1.5;
  }
  if (brand.ctaSubtitle.trim()) {
    const size = f.u * 4.4;
    ctx.font = font(face, face.regular, size);
    const rows = wrapText(brand.ctaSubtitle, maxW * 0.9, measureWith(ctx, font(face, face.regular, size))).slice(0, 3);
    ctx.fillStyle = hexToRgba("#ffffff", 0.9);
    ctx.textAlign = "center";
    for (const row of rows) {
      ctx.direction = isRtl(row) ? "rtl" : "ltr";
      ctx.fillText(row, cx, y + size * 0.7);
      y += size * 1.5;
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Frame                                                               */
/* ------------------------------------------------------------------ */

/** Draw the reel at reel time `tMs` (0 = clip start). `video` = the background video frame for that time. */
export function drawReelFrame(ctx: Ctx, scene: ReelScene, tMs: number, video: Sized | null = null): void {
  const f = frameOf(scene);
  const { spec } = scene;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  drawBackground(ctx, scene, tMs, video);

  const cta = ctaAlpha(spec, tMs);
  const fade = 1 - cta;
  const chromeBottom = drawTopChrome(ctx, scene, f, tMs, fade);
  const hookHeight = drawHook(ctx, scene, f, chromeBottom, hookAlpha(spec, tMs) * fade);

  const caption = captionAt(scene.lines, spec, tMs);
  const active = cardAt(scene.cards, tMs);
  const maxWidth = (f.right - f.left) * 0.94;
  const layout = caption ? captionLayout(ctx, scene, f, caption.line, maxWidth) : null;
  const cardsOn = spec.cards.enabled && scene.cards.length > 0;
  const blockH = layout?.height ?? 0;
  let captionY: number;
  if (spec.text.position === "top") captionY = Math.max(chromeBottom + hookHeight, f.top) + blockH / 2 + f.u * 2;
  else if (spec.text.position === "center") captionY = cardsOn ? Math.max(f.H * 0.6, (f.top + f.bottom) / 2 + f.u * 6) : (f.top + f.bottom) / 2;
  else captionY = f.bottom - blockH / 2 - f.u * 2;
  // Keep the block inside the safe area whatever its height.
  captionY = clamp(captionY, f.top + blockH / 2, f.bottom - blockH / 2);

  if (active && fade > 0) {
    const measure = drawCard(ctx, scene, f, active.card, 0, 1, 0, true);
    let cardY: number;
    if (spec.text.position === "top") cardY = Math.min(f.bottom - measure.height / 2, captionY + blockH / 2 + f.u * 6 + measure.height / 2);
    else {
      const room = captionY - blockH / 2 - f.u * 4;
      cardY = Math.min(room - measure.height / 2, Math.max(chromeBottom + hookHeight + measure.height / 2 + f.u * 2, f.H * 0.33));
    }
    drawCard(ctx, scene, f, active.card, cardY, active.enter, Math.max(active.exit, cta));
  }

  if (caption && layout && fade > 0) {
    if (spec.text.showNeighbours && spec.text.showOriginal) {
      if (caption.previous && caption.previous.endMs > spec.clip.startMs) drawNeighbour(ctx, scene, f, caption.previous, captionY - blockH / 2 - f.u * 4, fade);
      if (caption.next && caption.next.startMs < spec.clip.endMs)
        drawNeighbour(ctx, scene, f, caption.next, captionY + blockH / 2 + f.u * (spec.text.karaokeBar ? 6 : 4), fade);
    }
    drawCaption(ctx, scene, f, caption, captionY, fade, layout);
  }

  drawCta(ctx, scene, f, cta);
  ctx.restore();
}

/** Platform-UI overlay for the preview only (never encoded). */
export function drawSafeZones(ctx: Ctx, scene: ReelScene): void {
  const f = frameOf(scene);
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
  const face = fontById(spec.text.font);
  const families = [face, fontById("estedad"), fontById("montserrat")];
  const text = `${sample} واژهٔ این آهنگ Reedance ♪`;
  await Promise.all(
    families.flatMap((item) => [item.bold, item.regular].map((weight) => document.fonts.load(`${weight} 40px ${item.family}`, text).catch(() => []))),
  );
}
