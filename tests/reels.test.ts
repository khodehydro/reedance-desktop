import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  blankReelSpec,
  buildSrt,
  captionAt,
  cardAt,
  clipFromLines,
  ctaAlpha,
  defaultReelSpec,
  fitFontSize,
  hookAlpha,
  kenBurns,
  linesInClip,
  normalizeReelSpec,
  normalizeReelsDoc,
  outputSize,
  reelAssetIds,
  reelAssetKind,
  reelFileName,
  reelIssues,
  REEL_TEMPLATES,
  scheduleCards,
  segmentLine,
  slideAt,
  songGainAt,
  suggestClip,
  templateById,
  videoTimeAt,
  rowWidth,
  wrapSpans,
  wrapText,
  type ReelLine,
  type ReelSpec,
  type ReelWord,
} from "../src/shared/reels";

const LINES: ReelLine[] = [
  { id: "l1", text: "Intro oh oh", translationFa: "مقدمه", translationEn: "Intro", tokens: [{ surface: "Intro" }], startMs: 1000, endMs: 4000 },
  {
    id: "l2",
    text: "I keep the light on",
    translationFa: "چراغ را روشن نگه می‌دارم",
    translationEn: "I keep the light on",
    tokens: [{ surface: "I" }, { surface: "keep", lexemeId: "keep" }, { surface: "the" }, { surface: "light", lexemeId: "light" }, { surface: "on" }],
    startMs: 4000,
    endMs: 8000,
  },
  {
    id: "l3",
    text: "Light, light, shine!",
    translationFa: "نور، نور، بتاب!",
    translationEn: "Light, light, shine!",
    tokens: [
      { surface: "Light", lexemeId: "light" },
      { surface: "light", lexemeId: "light" },
      { surface: "shine", lexemeId: "shine" },
    ],
    startMs: 8000,
    endMs: 12_000,
  },
  { id: "l4", text: "Hey", translationFa: "هی", translationEn: "Hey", tokens: [{ surface: "Hey" }], startMs: 12_500, endMs: 12_700 },
  {
    id: "l5",
    text: "We shine together now",
    translationFa: "اکنون با هم می‌درخشیم",
    translationEn: "We shine together now",
    tokens: [
      { surface: "shine", lexemeId: "shine" },
      { surface: "together", lexemeId: "together" },
    ],
    startMs: 14_000,
    endMs: 19_000,
  },
  { id: "l6", text: "Outro", translationFa: "پایان", translationEn: "Outro", tokens: [], startMs: 30_000, endMs: 34_000 },
];

const WORDS = new Map<string, ReelWord>(
  ["keep", "light", "shine", "together"].map((id) => [id, { lexemeId: id, lemma: id, translationFa: `fa-${id}`, translationEn: id, ipa: id }]),
);

function spec(patch: Partial<ReelSpec> = {}): ReelSpec {
  const base = defaultReelSpec({ title: "Song", artist: "Artist", durationMs: 60_000, lines: LINES }, { now: 1_700_000_000_000, id: "reel-test" });
  return { ...base, ...patch };
}

test("reels: default spec, suggested clip and output sizes", () => {
  const value = spec();
  assert.equal(value.formatId, "9x16");
  assert.equal(value.templateId, "hook");
  // Starts near the second line (intros are often instrumental) and fills 15–30 s.
  assert.equal(value.clip.startMs, 3700);
  assert.ok(value.clip.endMs - value.clip.startMs >= 15_000 && value.clip.endMs - value.clip.startMs <= 30_000);
  assert.deepEqual(suggestClip([], 8000), { startMs: 0, endMs: 8000 });
  assert.deepEqual(outputSize("9x16", "full"), { width: 1080, height: 1920 });
  assert.deepEqual(outputSize("9x16", "720"), { width: 720, height: 1280 });
  assert.deepEqual(outputSize("16x9", "720"), { width: 1280, height: 720 });
  assert.deepEqual(outputSize("4x5", "720"), { width: 720, height: 900 });
  assert.deepEqual(outputSize("nope", "full"), { width: 1080, height: 1920 }, "unknown format falls back to 9:16");
});

test("reels: normalisation clamps values, drops unknown fields and foreign asset ids", () => {
  const fallback = spec();
  const raw = {
    ...fallback,
    hacker: true,
    name: "x".repeat(500),
    clip: { startMs: 50_000, endMs: 50_500, fadeInMs: 99_999, fadeOutMs: -5, songVolume: 4 },
    background: {
      ...fallback.background,
      mode: "video",
      video: { assetId: "../../etc/passwd", name: "p" },
      images: [
        { assetId: "0123456789abcdef01234567.png", name: "ok" },
        { assetId: "0123456789abcdef01234567.exe", name: "bad" },
      ],
      dim: 3,
    },
    text: { ...fallback.text, font: "comic-sans", color: "red", sizePct: 99 },
    output: { fps: 24, quality: "ultra", resolution: "4k" },
  };
  const value = normalizeReelSpec(raw, fallback, 60_000);
  assert.equal((value as unknown as Record<string, unknown>).hacker, undefined);
  assert.equal(value.name.length, 80);
  assert.equal(value.clip.endMs - value.clip.startMs, 2000, "a too short clip is widened to the minimum");
  assert.equal(value.clip.songVolume, 1);
  assert.equal(value.clip.fadeOutMs, 0);
  assert.ok(value.clip.fadeInMs <= 1000, "fade-in is at most half the clip");
  assert.equal(value.background.video, fallback.background.video, "an id outside the store pattern is refused");
  assert.deepEqual(value.background.images, [{ assetId: "0123456789abcdef01234567.png", name: "ok" }]);
  assert.equal(value.background.dim, 0.85);
  assert.equal(value.text.font, fallback.text.font);
  assert.equal(value.text.color, fallback.text.color);
  assert.equal(value.text.sizePct, 12);
  assert.deepEqual(value.output, fallback.output);
  // Clip beyond the song end.
  const late = normalizeReelSpec({ ...fallback, clip: { ...fallback.clip, startMs: 59_500, endMs: 90_000 } }, fallback, 60_000);
  assert.equal(late.clip.endMs, 60_000);
  assert.equal(late.clip.startMs, 58_000);
});

test("reels: documents dedupe ids and list the assets in use", () => {
  const a = spec();
  const withMedia: ReelSpec = {
    ...a,
    id: "reel-two",
    background: {
      ...a.background,
      video: { assetId: "aaaaaaaaaaaaaaaaaaaaaaaa.mp4", name: "v.mp4" },
      images: [{ assetId: "bbbbbbbbbbbbbbbbbbbbbbbb.jpg", name: "b.jpg" }],
    },
    brand: { ...a.brand, logo: { assetId: "cccccccccccccccccccccccc.png", name: "logo.png" } },
  };
  const doc = normalizeReelsDoc({ version: 1, reels: [a, a, withMedia, "junk"] });
  assert.equal(doc.reels.length, 3, "the duplicate id is dropped; junk becomes a blank reel");
  assert.deepEqual(reelAssetIds(doc).sort(), ["aaaaaaaaaaaaaaaaaaaaaaaa.mp4", "bbbbbbbbbbbbbbbbbbbbbbbb.jpg", "cccccccccccccccccccccccc.png"]);
  assert.equal(reelAssetKind("aaaaaaaaaaaaaaaaaaaaaaaa.mov"), "video");
  assert.equal(reelAssetKind("aaaaaaaaaaaaaaaaaaaaaaaa.webp"), "image");
  assert.equal(reelAssetKind("aaaa.webp"), null);
  assert.deepEqual(normalizeReelsDoc(null), { version: 1, reels: [] });
  assert.equal(blankReelSpec().id, "reel-blank");
});

test("reels: templates restyle but never touch the clip, media or typed texts", () => {
  const base = spec({ clip: { startMs: 1234, endMs: 9999, fadeInMs: 100, fadeOutMs: 200, songVolume: 0.7 } });
  const typed: ReelSpec = {
    ...base,
    brand: { ...base.brand, hook: "My hook", ctaTitle: "Mine" },
    background: { ...base.background, images: [{ assetId: "bbbbbbbbbbbbbbbbbbbbbbbb.jpg", name: "b" }] },
  };
  for (const template of REEL_TEMPLATES) {
    const value = template.apply(typed);
    assert.equal(value.templateId, template.id);
    assert.deepEqual(value.clip, typed.clip);
    assert.deepEqual(value.background.images, typed.background.images);
    assert.equal(value.brand.hook, "My hook");
    assert.equal(value.brand.ctaTitle, "Mine");
  }
  assert.equal(templateById("minimal").apply(typed).text.showOriginal, false);
  assert.equal(templateById("nope").id, "karaoke");
});

test("reels: clip from lines, lines in clip and the song gain envelope", () => {
  assert.deepEqual(clipFromLines(LINES, "l3", "l2", 60_000), { startMs: 3700, endMs: 12_500 }, "order of the picks does not matter");
  assert.equal(clipFromLines(LINES, "nope", "l2", 60_000), null);
  const value = spec({ clip: { startMs: 5000, endMs: 15_000, fadeInMs: 1000, fadeOutMs: 2000, songVolume: 0.8 } });
  assert.deepEqual(
    linesInClip(LINES, value).map((line) => line.id),
    ["l2", "l3", "l4", "l5"],
  );
  assert.equal(songGainAt(value, 0), 0);
  assert.equal(songGainAt(value, 500), 0.4);
  assert.equal(songGainAt(value, 5000), 0.8);
  assert.equal(songGainAt(value, 9000), 0.4);
  assert.equal(songGainAt(value, 10_000), 0);
  assert.equal(songGainAt(value, 12_000), 0, "outside the clip is silent");
});

test("reels: background video loops from its offset, slideshow and Ken Burns", () => {
  const value = spec({ background: { ...spec().background, videoOffsetMs: 2000 } });
  assert.equal(videoTimeAt(value, 0, 10_000), 2000);
  assert.equal(videoTimeAt(value, 7999, 10_000), 9999);
  assert.equal(videoTimeAt(value, 8000, 10_000), 2000, "loops back to the offset");
  assert.equal(videoTimeAt(value, 500, 1000), 900, "an offset past the end is pulled in (last 100 ms loop)");
  assert.deepEqual(slideAt(3, 4000, 1000, 0), { index: 0, next: 1, mix: 0, localMs: 0 });
  assert.equal(slideAt(3, 4000, 1000, 3500).mix, 0.5);
  assert.equal(slideAt(3, 4000, 1000, 9000).index, 2);
  assert.equal(slideAt(3, 4000, 1000, 12_000).index, 0, "the slideshow loops");
  assert.equal(slideAt(1, 4000, 1000, 3900).mix, 0, "a single image never fades");
  assert.equal(slideAt(0, 4000, 1000, 0).index, -1);
  const start = kenBurns(0, 0, 4000);
  const end = kenBurns(0, 4000, 4000);
  assert.ok(end.scale > start.scale, "even images zoom in");
  assert.ok(kenBurns(1, 4000, 4000).scale < kenBurns(1, 0, 4000).scale, "odd images zoom out");
});

test("reels: captions follow the timed lines with entrance / exit phases", () => {
  const value = spec({ clip: { startMs: 5000, endMs: 20_000, fadeInMs: 0, fadeOutMs: 0, songVolume: 1 } });
  const first = captionAt(LINES, value, 0);
  assert.equal(first?.line.id, "l2");
  assert.equal(first?.enter, 1, "a line already running at the clip start has no entrance");
  const l3 = captionAt(LINES, value, 3000 + 110);
  assert.equal(l3?.line.id, "l3");
  assert.equal(l3?.enter, 0.5);
  assert.equal(l3?.exit, 0, "back-to-back lines swap without an exit fade");
  assert.equal(l3?.previous?.id, "l2");
  assert.equal(l3?.next?.id, "l4");
  // l4 is 200 ms long but stays readable (CAPTION_MIN_MS), then fades before the gap.
  assert.equal(captionAt(LINES, value, 12_500 + 800 - 5000)?.line.id, "l4");
  assert.ok((captionAt(LINES, value, 12_500 + 880 - 5000)?.exit ?? 0) > 0);
  assert.equal(captionAt(LINES, value, 13_600 - 5000), null, "nothing in the gap");
  assert.ok(Math.abs((captionAt(LINES, value, 16_500 - 5000)?.progress ?? 0) - 0.5) < 1e-9);
  assert.equal(captionAt(LINES, value, -1), null);
  assert.equal(captionAt(LINES, value, 15_001), null);
});

test("reels: highlighted words are segmented and wrapped", () => {
  const spans = segmentLine(LINES[1], new Set(["light"]));
  assert.deepEqual(spans, [
    { text: "I keep the ", highlighted: false },
    { text: "light", highlighted: true },
    { text: " on", highlighted: false },
  ]);
  assert.deepEqual(
    segmentLine(LINES[2], new Set(["light"]))
      .filter((span) => span.highlighted)
      .map((span) => span.text),
    ["Light", "light"],
    "repeated words are found in order, case kept",
  );
  const measure = (value: string): number => value.length * 10;
  const rows = wrapSpans(spans, 100, measure);
  assert.deepEqual(
    rows.map((row) => row.map((word) => word.text).join(" ")),
    ["I keep the", "light on"],
  );
  assert.equal(rows[1][0].highlighted, true);
  // Punctuation after a coloured word stays glued to it (no "shine ," on screen).
  const glued = wrapSpans(
    [
      { text: "Shine", highlighted: true },
      { text: ", ", highlighted: false },
      { text: "shine", highlighted: true },
      { text: ", night", highlighted: false },
    ],
    1000,
    measure,
  );
  assert.deepEqual(
    glued[0].map((word) => [word.text, word.glue === true]),
    [
      ["Shine", false],
      [",", true],
      ["shine", false],
      [",", true],
      ["night", false],
    ],
  );
  assert.equal(rowWidth(glued[0], 10), 170 + 20, "spaces only before words that are not glued");
  assert.deepEqual(
    wrapSpans(
      [
        { text: "Shine", highlighted: true },
        { text: ", shine", highlighted: false },
      ],
      60,
      measure,
    ).map((row) => row.map((word) => word.text)),
    [["Shine", ","], ["shine"]],
    "a word and its comma never wrap apart",
  );
  assert.deepEqual(wrapText("supercalifragilistic word", 50, measure), ["supercalifragilistic", "word"], "a long word keeps its own row");
  const size = fitFontSize("one two three four five six", 100, 20, 300, 2, (px) => (value: string) => value.length * px * 0.5);
  assert.ok(size < 100 && size >= 20);
  assert.ok(wrapText("one two three four five six", 300, (value) => value.length * size * 0.5).length <= 2);
});

test("reels: word cards appear with the first line that sings them, no overlap, not over the end card", () => {
  const value = spec({ clip: { startMs: 3500, endMs: 20_000, fadeInMs: 0, fadeOutMs: 0, songVolume: 1 } });
  const withSource = (source: ReelSpec["cards"]["source"], extra: Partial<ReelSpec["cards"]> = {}): ReelSpec => ({
    ...value,
    cards: { ...value.cards, enabled: true, source, minMs: 2000, maxCards: 6, ...extra },
    brand: { ...value.brand, ctaEnabled: true, ctaMs: 3000, hook: "" },
  });
  const lines = scheduleCards(withSource("lines"), LINES, [], WORDS);
  assert.deepEqual(
    lines.map((card) => [card.word.lexemeId, card.lineId]),
    [
      ["keep", "l2"],
      ["light", "l3"],
      ["shine", "l5"],
    ],
  );
  for (let index = 1; index < lines.length; index += 1) assert.ok(lines[index - 1].endMs <= lines[index].startMs, "cards never overlap");
  assert.ok(
    lines.every((card) => card.endMs <= 17_000 - 500 + 500),
    "cards end before the end card",
  );
  assert.equal(lines[2].endMs, 13_500, "the last card is cut where the end card starts");
  // Highlights first; falls back to every word when there are none.
  assert.deepEqual(
    scheduleCards(withSource("highlights"), LINES, ["shine"], WORDS).map((card) => card.word.lexemeId),
    ["shine"],
  );
  assert.equal(scheduleCards(withSource("highlights"), LINES, [], WORDS).length, 3);
  assert.deepEqual(
    scheduleCards(withSource("manual", { lexemeIds: ["together", "ghost"] }), LINES, [], WORDS).map((card) => card.word.lexemeId),
    ["together"],
  );
  assert.equal(scheduleCards(withSource("lines", { maxCards: 1 }), LINES, [], WORDS).length, 1);
  assert.equal(scheduleCards({ ...withSource("lines"), cards: { ...withSource("lines").cards, enabled: false } }, LINES, [], WORDS).length, 0);
  // Cards wait for the opening hook headline.
  const hooked = scheduleCards({ ...withSource("lines"), brand: { ...withSource("lines").brand, hook: "Learn 5 words", hookMs: 2500 } }, LINES, [], WORDS);
  assert.ok(hooked[0].startMs >= 2500, "the first card starts after the hook");
  const lateHook = scheduleCards({ ...withSource("lines"), brand: { ...withSource("lines").brand, hook: "Learn 5 words", hookMs: 4500 } }, LINES, [], WORDS);
  assert.ok(
    lateHook.every((card) => {
      const line = LINES.find((item) => item.id === card.lineId)!;
      return line.endMs - 3500 - card.startMs >= 700;
    }),
    "a card never starts in the last moment of its line because of the hook",
  );
  const unhooked = scheduleCards({ ...withSource("lines"), brand: { ...withSource("lines").brand, hook: "", hookMs: 2500 } }, LINES, [], WORDS);
  assert.equal(unhooked[0].startMs, 500, "without a hook the first card starts with its line (l2 at 4000 in a clip from 3500)");
  const active = cardAt(lines, lines[0].startMs + 130);
  assert.equal(active?.card.word.lexemeId, "keep");
  assert.equal(active?.enter, 0.5);
  assert.equal(cardAt(lines, 19_999), null);
});

test("reels: hook and end card timing, issues, subtitles and file names", () => {
  const value = spec({ clip: { startMs: 3500, endMs: 20_000, fadeInMs: 0, fadeOutMs: 0, songVolume: 1 } });
  const withBrand: ReelSpec = { ...value, brand: { ...value.brand, hook: "Learn!", hookMs: 4000, ctaEnabled: true, ctaMs: 3000 } };
  assert.equal(hookAlpha(withBrand, 0), 0);
  assert.equal(hookAlpha(withBrand, 2000), 1);
  assert.equal(hookAlpha(withBrand, 4100), 0);
  assert.equal(hookAlpha({ ...withBrand, brand: { ...withBrand.brand, hook: "  " } }, 2000), 0);
  assert.equal(ctaAlpha(withBrand, 13_000), 0);
  assert.equal(ctaAlpha(withBrand, 16_500), 1);
  assert.equal(ctaAlpha({ ...withBrand, brand: { ...withBrand.brand, ctaEnabled: false } }, 16_500), 0);

  const issues = reelIssues({ ...value, background: { ...value.background, mode: "video", video: null } }, LINES, { hasCover: false, cards: 0 });
  assert.ok(issues.some((issue) => /background video/.test(issue.en)));
  assert.ok(reelIssues(value, [], { hasCover: true, cards: 1 }).some((issue) => /No line is timed/.test(issue.en)));
  assert.ok(
    reelIssues({ ...value, clip: { ...value.clip, startMs: 0, endMs: 120_000 } }, LINES, { hasCover: true, cards: 1 }).some((issue) => /90 s/.test(issue.en)),
  );

  const srt = buildSrt(LINES, { ...value, text: { ...value.text, translation: "fa", showOriginal: true } });
  const blocks = srt.trim().split("\n\n");
  assert.equal(blocks.length, 5);
  assert.equal(blocks[0], "1\n00:00:00,000 --> 00:00:00,500\nIntro oh oh\nمقدمه", "a line running at the clip start begins at 0");
  assert.equal(blocks[1], "2\n00:00:00,500 --> 00:00:04,500\nI keep the light on\nچراغ را روشن نگه می‌دارم");
  assert.match(blocks[3], /00:00:09,000 --> 00:00:09,900\nHey/, "short lines are kept readable");
  assert.match(blocks[4], /--> 00:00:15,500\n/, "the last line ends at the clip end");
  assert.equal(buildSrt(LINES, { ...value, clip: { ...value.clip, startMs: 40_000, endMs: 50_000 } }), "");

  assert.equal(reelFileName("Hello World_01", { ...value, name: "Reel  1 — Éte" }, "mp4"), "hello-world-01-reel-1-ete-9x16.mp4");
  assert.equal(reelFileName("", { ...value, name: "ریلز" }, "png"), "reel-9x16.png");
});

test("reels store: assets are sniffed, copied once by content and served only by id", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "reels-store-"));
  const previous = process.env.REEDANCE_STUDIO_ROOT;
  process.env.REEDANCE_STUDIO_ROOT = root;
  try {
    const store = await import("../src/main/reels");
    const src = fs.mkdtempSync(path.join(os.tmpdir(), "reels-src-"));
    const png = path.join(src, "photo.png");
    fs.writeFileSync(png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]));
    const asset = store.importReelAsset(png, "image");
    assert.match(asset.assetId, /^[a-f0-9]{24}\.png$/);
    assert.equal(asset.url, `rdmedia://media/reels/${asset.assetId}`);
    assert.equal(asset.name, "photo.png");
    const again = store.importReelAsset(png, "image");
    assert.equal(again.assetId, asset.assetId, "the same content is stored once");
    assert.equal(fs.readdirSync(path.join(root, "reels", "assets")).length, 1);
    assert.ok(store.reelAssetPath(asset.assetId));
    assert.equal(store.reelAssetPath("../../secret.png"), null);
    assert.equal(store.reelAssetMime(asset.assetId), "image/png");

    const mp4 = path.join(src, "clip.mp4");
    fs.writeFileSync(mp4, Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64)]));
    assert.match(store.importReelAsset(mp4, "video").assetId, /\.mp4$/);
    const mov = path.join(src, "clip.mov");
    fs.writeFileSync(mov, Buffer.concat([Buffer.from([0, 0, 0, 0x14]), Buffer.from("ftypqt  "), Buffer.alloc(64, 2)]));
    assert.match(store.importReelAsset(mov, "video").assetId, /\.mov$/);

    const fake = path.join(src, "fake.jpg");
    fs.writeFileSync(fake, Buffer.from("<html>not an image at all</html>"));
    assert.throws(() => store.importReelAsset(fake, "image"), /not an image/);
    assert.throws(() => store.importReelAsset(png, "video"), /unsupported video type/);
    const exe = path.join(src, "tool.exe");
    fs.writeFileSync(exe, Buffer.alloc(64));
    assert.throws(() => store.importReelAsset(exe, "image"), /unsupported image type/);

    // Specs: normalised on write, damaged files are set aside.
    const written = store.writeReelsDoc("p1", { version: 1, reels: [spec(), { junk: true }] });
    assert.equal(written.reels.length, 2);
    assert.equal(store.readReelsDoc("p1").reels[0].id, "reel-test");
    assert.deepEqual(store.readReelsDoc("p2"), { version: 1, reels: [] });
    fs.writeFileSync(path.join(root, "reels", "projects", "p3.json"), "{broken");
    assert.deepEqual(store.readReelsDoc("p3"), { version: 1, reels: [] });
    assert.ok(fs.readdirSync(path.join(root, "reels", "projects")).some((name) => name.startsWith("p3.json.damaged-")));
    assert.throws(() => store.writeReelsDoc("../evil", { reels: [] }), /invalid project id/);
    store.removeReelsDoc("p1");
    assert.deepEqual(store.readReelsDoc("p1"), { version: 1, reels: [] });
    assert.equal(store.describeReelAsset(asset.assetId, "x.png")?.bytes, 72);
    assert.equal(store.describeReelAsset("ffffffffffffffffffffffff.png"), null);
  } finally {
    if (previous === undefined) delete process.env.REEDANCE_STUDIO_ROOT;
    else process.env.REEDANCE_STUDIO_ROOT = previous;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
