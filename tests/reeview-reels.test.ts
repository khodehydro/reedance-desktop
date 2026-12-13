import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  blankRvReel,
  defaultRvReel,
  faDigits,
  isChipToken,
  normalizeRvReel,
  normalizeRvReelsDoc,
  rvBuildSrt,
  rvChipTimes,
  rvGainAt,
  rvHookAlpha,
  rvLineAt,
  rvLinesInRange,
  rvOutroAlpha,
  rvReelFileName,
  rvReelIssues,
  rvSentenceSpans,
  rvTemplateById,
  rvTimeline,
  rvVisibleChips,
  RV_PALETTES,
  RV_TEMPLATES,
  withPalette,
} from "../src/shared/reeviewReels";
import type { ReeviewCard, ReeviewDraft } from "../src/shared/reeview";
import { readRvReelsDoc, removeRvReelsDoc, writeRvReelsDoc } from "../src/main/reels";

const fixture = JSON.parse(fs.readFileSync(path.join("contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as ReeviewDraft;
const film = { title: fixture.title.fa, cards: fixture.cards };
const card = fixture.cards[1] as ReeviewCard; // c-2: 905.2 s – 916.4 s, three sentences
const vocab = new Set(card.vocabulary.map((word) => word.lexemeId).filter((id): id is string => !!id));

test("ReeView reels: defaults follow the share card and every template only restyles", () => {
  const spec = defaultRvReel(film, { cardId: "c-2", now: 0, id: "rvreel-test" });
  assert.equal(spec.cardId, "c-2");
  assert.equal(spec.templateId, "poster");
  assert.equal(spec.formatId, "9x16");
  assert.equal(spec.palette.id, "blue");
  assert.equal(spec.palette.background, "#b3c8ff", "the Android poster's blue");
  assert.equal(spec.brand.ctaText, "ری‌دنس را از بازار دانلود کنید");
  assert.match(spec.brand.hook, /نگهبان فانوس دریایی/, "the hook names the film");
  assert.equal(spec.tokens.mode, "sequence", "words appear one by one by default");
  assert.equal(RV_TEMPLATES.length, 5);
  assert.equal(RV_PALETTES.length, 7);
  for (const template of RV_TEMPLATES) {
    const styled = template.apply({ ...spec, name: "Mine", brand: { ...spec.brand, hook: "Hook", ctaText: "CTA" } });
    assert.equal(styled.templateId, template.id);
    assert.equal(styled.cardId, "c-2", `${template.id} keeps the scene`);
    assert.equal(styled.name, "Mine");
    assert.equal(styled.brand.hook, "Hook", `${template.id} keeps typed texts`);
    assert.equal(styled.brand.ctaText, "CTA");
    assert.deepEqual(normalizeRvReel(styled, spec), styled, `${template.id} is a valid spec`);
  }
  assert.equal(rvTemplateById("focus").apply(spec).tokens.keep, "single", "word focus shows one big word at a time");
  assert.equal(rvTemplateById("minimal").apply(spec).brand.cta, false);
  assert.equal(rvTemplateById("nope").id, "poster");

  const mint = withPalette(spec, "mint");
  assert.deepEqual(mint.palette, { id: "mint", background: "#b6dbc8", accent: "#1b5341", card: "#f6fcf8", badge: "#1f8a5e" });
  assert.equal(withPalette(mint, "custom").palette.background, "#b6dbc8", "custom keeps the colours");
});

test("ReeView reels: normalising clamps, drops junk and keeps a valid part", () => {
  const fallback = blankRvReel();
  const spec = normalizeRvReel(
    {
      id: "BAD ID!",
      name: "x".repeat(300),
      templateId: "space",
      formatId: "4x5",
      cardId: "c-9",
      lines: { from: "c-9-l-1", to: "c-9-l-3" },
      palette: { id: "custom", background: "#ABCDEF", accent: "red", card: "#fff", badge: "#123456" },
      video: { zoom: 9, radius: -4, volume: 4, dim: 2, shape: "3x2" },
      text: { font: "comic", sentenceSize: 400, maxRows: 9 },
      tokens: { mode: "random", spread: 0.01, size: 5, maxRows: 0 },
      brand: { outroMs: 99_999, safeArea: true, watermark: 7 },
      output: { fps: 24, quality: "very-high" },
      extra: "dropped",
    },
    fallback,
  );
  assert.equal(spec.id, fallback.id);
  assert.equal(spec.name.length, 80);
  assert.equal(spec.templateId, "poster");
  assert.equal(spec.formatId, "4x5");
  assert.equal(spec.cardId, "c-9");
  assert.deepEqual(spec.lines, { from: "c-9-l-1", to: "c-9-l-3" });
  assert.deepEqual(spec.palette, { id: "custom", background: "#abcdef", accent: fallback.palette.accent, card: fallback.palette.card, badge: "#123456" });
  assert.equal(spec.video.zoom, 2.5);
  assert.equal(spec.video.radius, 0);
  assert.equal(spec.video.volume, 1.5);
  assert.equal(spec.video.dim, 0.8);
  assert.equal(spec.video.shape, fallback.video.shape);
  assert.equal(spec.text.font, fallback.text.font);
  assert.equal(spec.text.sentenceSize, 110);
  assert.equal(spec.text.maxRows, 3);
  assert.equal(spec.tokens.mode, fallback.tokens.mode);
  assert.equal(spec.tokens.spread, 0.3);
  assert.equal(spec.tokens.size, 20);
  assert.equal(spec.tokens.maxRows, 1);
  assert.equal(spec.brand.outroMs, 8000);
  assert.equal(spec.brand.safeArea, true);
  assert.equal(spec.brand.watermark, "");
  assert.equal(spec.output.fps, 30);
  assert.equal(spec.output.quality, "very-high");
  assert.equal("extra" in spec, false);
  assert.equal(normalizeRvReel({ lines: null }, { ...fallback, lines: { from: "c-1-l-1", to: "c-1-l-2" } }).lines, null, "null = the whole card");

  const doc = normalizeRvReelsDoc({ reels: [{ ...fallback, id: "rvreel-a" }, { ...fallback, id: "rvreel-a" }, "junk", { ...fallback, id: "rvreel-b" }] });
  assert.equal(doc.version, 1);
  assert.deepEqual(
    doc.reels.map((reel) => reel.id).filter((id) => id.startsWith("rvreel-a") || id === "rvreel-b"),
    ["rvreel-a", "rvreel-b"],
    "duplicate ids are dropped",
  );
  assert.equal(normalizeRvReelsDoc(null).reels.length, 0);
  assert.equal(normalizeRvReelsDoc({ reels: Array.from({ length: 90 }, () => ({})) }).reels.length, 60);
});

test("ReeView reels: the part of the card, its sound and the end card", () => {
  const spec = defaultRvReel(film, { cardId: "c-2", now: 0 });
  const whole = rvTimeline(spec, card);
  assert.deepEqual([whole.startMs, whole.endMs, whole.sceneMs, whole.outroMs, whole.totalMs], [905_200, 916_400, 11_200, 2500, 13_700]);
  assert.equal(rvLinesInRange(card, whole).length, 3);

  const part = rvTimeline({ ...spec, lines: { from: "c-2-l-2", to: "c-2-l-2" }, leadMs: 400, tailMs: 600, brand: { ...spec.brand, outro: false } }, card);
  assert.deepEqual([part.startMs, part.endMs, part.outroMs], [908_700, 912_200, 0]);
  assert.deepEqual(
    rvLinesInRange(card, part).map((line) => line.id),
    ["c-2-l-1", "c-2-l-2"].slice(1),
    "only the chosen sentence (the first ended before)",
  );
  const reversed = rvTimeline({ ...spec, lines: { from: "c-2-l-3", to: "c-2-l-1" } }, card);
  assert.deepEqual([reversed.startMs, reversed.endMs], [905_500, 916_300], "from/to in any order");
  const clamped = rvTimeline({ ...spec, lines: { from: "c-2-l-1", to: "c-2-l-3" }, leadMs: 3000, tailMs: 3000 }, card);
  assert.deepEqual([clamped.startMs, clamped.endMs], [card.startMs, card.endMs], "never outside the card (its clip)");
  const missing = rvTimeline({ ...spec, lines: { from: "c-9-l-1", to: "c-9-l-2" } }, card);
  assert.equal(missing.startMs, card.startMs, "unknown sentences fall back to the whole card");

  assert.equal(rvGainAt(spec, whole, -1), 0);
  assert.equal(rvGainAt(spec, whole, 0), 0, "fade in");
  assert.equal(rvGainAt(spec, whole, 150), 0.5);
  assert.equal(rvGainAt(spec, whole, 5000), 1);
  assert.ok(rvGainAt(spec, whole, whole.sceneMs - 350) < 0.6, "fade out");
  assert.equal(rvGainAt(spec, whole, whole.sceneMs + 100), 0, "silent under the end card");
  assert.equal(rvGainAt({ ...spec, video: { ...spec.video, volume: 0.5 } }, whole, 5000), 0.5);

  assert.equal(rvHookAlpha(spec, 1200), 1);
  assert.equal(rvHookAlpha(spec, 3000), 0);
  assert.equal(rvHookAlpha({ ...spec, brand: { ...spec.brand, hook: "  " } }, 1000), 0);
  assert.equal(rvOutroAlpha(whole, whole.sceneMs - 1), 0);
  assert.equal(rvOutroAlpha(whole, whole.sceneMs + 190), 0.5);
  assert.equal(rvOutroAlpha(whole, whole.totalMs - 1), 1);
});

test("ReeView reels: each element of the sentence appears in turn, timed over its sentence", () => {
  const spec = defaultRvReel(film, { cardId: "c-2", now: 0 });
  const [first, , third] = card.lines;
  // "Go on" / "give it a try": proportional to their length after the lead.
  const times = rvChipTimes(first, spec, vocab);
  assert.deepEqual(
    times.map((item) => item.index),
    [0, 1],
  );
  assert.equal(times[0].atMs, first.startMs + spec.tokens.leadMs);
  const span = (first.endMs - first.startMs - spec.tokens.leadMs) * spec.tokens.spread;
  assert.equal(times[1].atMs, Math.round(first.startMs + spec.tokens.leadMs + (span * 5) / (5 + 13)));
  const fourth = rvChipTimes(third, spec, vocab);
  assert.equal(fourth.length, 4);
  assert.ok(
    fourth.every((item, index) => index === 0 || item.atMs > fourth[index - 1].atMs),
    "in spoken order",
  );
  assert.ok(fourth[3].atMs < third.endMs, "all before the sentence ends");

  assert.deepEqual(
    rvChipTimes(first, { tokens: { ...spec.tokens, mode: "vocab" } }, vocab).map((item) => item.index),
    [1],
    "vocabulary only: give it a try",
  );
  assert.deepEqual(rvChipTimes(first, { tokens: { ...spec.tokens, mode: "off" } }, vocab), []);
  const together = rvChipTimes(third, { tokens: { ...spec.tokens, mode: "all" } }, vocab);
  assert.deepEqual(
    together.map((item) => item.atMs - third.startMs),
    [0, 70, 140, 210],
    "all together, a short stagger",
  );
  assert.equal(isChipToken("—"), false);
  assert.equal(isChipToken("it's"), true);
  assert.deepEqual(
    rvChipTimes(
      {
        startMs: 0,
        endMs: 1000,
        tokens: [
          { surface: "Hi", translationFa: "سلام", translationEn: "hi" },
          { surface: "!", translationFa: "", translationEn: "" },
        ],
      },
      spec,
      vocab,
    ).map((item) => item.index),
    [0],
    "bare punctuation gets no chip",
  );

  const visible = rvVisibleChips(fourth, fourth[2].atMs + 140, "stack");
  assert.deepEqual(
    visible.map((item) => item.index),
    [0, 1, 2],
  );
  assert.equal(visible[2].enter, 0.5);
  assert.equal(visible[0].enter, 1);
  assert.deepEqual(
    rvVisibleChips(fourth, fourth[2].atMs + 140, "single").map((item) => item.index),
    [2],
    "one at a time",
  );
  assert.deepEqual(rvVisibleChips(fourth, third.startMs - 1, "stack"), []);

  assert.equal(rvLineAt(card.lines, first.startMs - 1), null);
  const on = rvLineAt(card.lines, first.startMs + 140);
  assert.equal(on?.line.id, "c-2-l-1");
  assert.equal(on?.enter, 0.5);
  assert.equal(rvLineAt(card.lines, first.endMs + 500)?.line.id, "c-2-l-1", "held after it ends so the words can be read");
  assert.equal(rvLineAt(card.lines, card.lines[1].startMs)?.line.id, "c-2-l-2", "until the next starts");
  assert.ok((rvLineAt(card.lines, third.endMs + 1300)?.exit ?? 0) > 0, "the last one fades out after its hold");

  assert.deepEqual(rvSentenceSpans(first), [
    { text: "Go on", token: 0 },
    { text: ", ", token: null },
    { text: "give it a try", token: 1 },
    { text: ".", token: null },
  ]);
});

test("ReeView reels: checks, subtitles and file names", () => {
  const spec = defaultRvReel(film, { cardId: "c-2", now: 0 });
  assert.equal(rvReelIssues(spec, undefined, { clipOk: true, filmUrl: true })[0].level, "bad");
  assert.equal(rvReelIssues(spec, card, { clipOk: false, filmUrl: false })[0].level, "bad", "nothing to read the picture from");
  assert.equal(rvReelIssues(spec, card, { clipOk: false, filmUrl: true })[0].level, "warn", "falls back to the film");
  assert.equal(rvReelIssues({ ...spec, source: "film" }, card, { clipOk: true, filmUrl: false })[0].level, "warn", "falls back to the clip");
  assert.deepEqual(rvReelIssues(spec, card, { clipOk: true, filmUrl: true }), []);
  const silent = rvReelIssues({ ...spec, text: { ...spec.text, showMeaning: false }, tokens: { ...spec.tokens, mode: "off" } }, card, {
    clipOk: true,
    filmUrl: true,
  });
  assert.match(silent[0].en, /teaches nothing/);
  const untranslated: ReeviewCard = {
    ...card,
    lines: card.lines.map((line, index) => (index ? line : { ...line, tokens: line.tokens.map((token) => ({ ...token, translationFa: "" })) })),
  };
  assert.match(rvReelIssues(spec, untranslated, { clipOk: true, filmUrl: true })[0].fa, /۲ کلمه معنی فارسی ندارد/);

  const srt = rvBuildSrt(spec, card);
  const blocks = srt.trim().split("\n\n");
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0], `1\n00:00:00,700 --> 00:00:03,100\nGo on, give it a try.\n${card.lines[0].translationFa}`);
  assert.match(blocks[2], /^3\n00:00:07,100 --> 00:00:10,500\nTold you/);
  assert.equal(rvBuildSrt({ ...spec, text: { ...spec.text, showMeaning: false } }, card).includes(card.lines[0].translationFa), false);

  assert.equal(rvReelFileName("lighthouse-keeper", { ...spec, name: "Reel 1 — Éte" }, "mp4"), "lighthouse-keeper-c-2-reel-1-ete-9x16.mp4");
  assert.equal(rvReelFileName("", { ...spec, name: "ریلز" }, "png"), "reeview-c-2-9x16.png");
  assert.equal(faDigits("12 از 35"), "۱۲ از ۳۵");
});

test("ReeView reels store: one normalised file per project, beside the song reels", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rv-reels-"));
  const previous = process.env.REEDANCE_STUDIO_ROOT;
  process.env.REEDANCE_STUDIO_ROOT = root;
  try {
    assert.deepEqual(readRvReelsDoc("en-lighthouse"), { version: 1, reels: [] });
    const spec = defaultRvReel(film, { cardId: "c-2", now: 0, id: "rvreel-one" });
    const saved = writeRvReelsDoc("en-lighthouse", { version: 1, reels: [{ ...spec, video: { ...spec.video, zoom: 40 } }] });
    assert.equal(saved.reels[0].video.zoom, 2.5, "normalised on write");
    const file = path.join(root, "reels", "reeview", "en-lighthouse.json");
    assert.ok(fs.existsSync(file));
    assert.deepEqual(readRvReelsDoc("en-lighthouse"), saved);
    assert.throws(() => readRvReelsDoc("../escape"), /invalid project id/);
    fs.writeFileSync(file, "{ not json");
    assert.deepEqual(readRvReelsDoc("en-lighthouse"), { version: 1, reels: [] }, "a damaged file is set aside");
    assert.ok(fs.readdirSync(path.dirname(file)).some((name) => name.startsWith("en-lighthouse.json.damaged-")));
    writeRvReelsDoc("en-lighthouse", saved);
    removeRvReelsDoc("en-lighthouse");
    assert.equal(fs.existsSync(file), false);
  } finally {
    if (previous === undefined) delete process.env.REEDANCE_STUDIO_ROOT;
    else process.env.REEDANCE_STUDIO_ROOT = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
