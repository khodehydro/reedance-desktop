/**
 * ReeView censorship (1.0.56): the owner removes a whole card, sentences of a
 * card or a part of a scene. Everything that depended on the removed parts
 * goes with them, so the draft stays valid (schema + rules), the published
 * JSON has clip times and no studio-only fields, clips cut before a censor
 * change are stale, reels follow renumbered cards, and — with an ffmpeg
 * binary (REEDANCE_FFMPEG) — the real clip leaves the cut part out.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import {
  buildPublishedReeview,
  clipStatus,
  renumberDraft,
  reeviewRules,
  ruleCode,
  shiftCard,
  type ReeviewClip,
  type ReeviewDraft,
} from "../src/shared/reeview";
import {
  censorCard,
  censorKey,
  censorLines,
  censorScene,
  clipCensorPlan,
  clipViewCard,
  cutRangeForLine,
  fromClipMs,
  isCensored,
  keptDurationMs,
  linesInCuts,
  planIsPlain,
  planPieces,
  pruneLines,
  toClipMs,
  uncensor,
} from "../src/shared/reeviewCensor";
import { clipArgs, type FfMedia } from "../src/shared/reeviewMedia";
import { defaultRvReel, rekeyRvReels, type RvReelsDoc } from "../src/shared/reeviewReels";
import { validatePublishedReeview, validateReeviewDraft, validateReeviewStructure } from "../src/main/reeviewValidation";
import { ffmpegBinary, inspectMedia } from "../src/main/ffmpeg";
import * as store from "../src/main/reeview";
import { readZipStrict, ZIP_MAX_TOTAL } from "../src/main/crypto/zip";
import { decryptPack } from "../src/main/crypto/pack";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-reeview-censor-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");
after(() => fs.rmSync(workspace, { recursive: true, force: true }));

const fixture = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as ReeviewDraft;
const draft = (): ReeviewDraft => structuredClone(fixture);
const AT = "2026-11-25T10:00:00.000Z";
const codes = (value: ReeviewDraft, video?: number): string[] => [...new Set(reeviewRules(value, video).map(ruleCode))].sort();
const errors = (value: ReeviewDraft): string[] =>
  reeviewRules(value)
    .filter((item) => item.severity === "error")
    .map((item) => `${ruleCode(item)} ${item.path} ${item.message}`);

/** A clip as the studio stores it, for `card` as it is now. */
function clipFor(card: ReeviewDraft["cards"][number], videoKey = "vk"): ReeviewClip {
  return {
    assetId: `${"a".repeat(24)}.mp4`,
    sha256: "a".repeat(64),
    bytes: 1000,
    durationMs: keptDurationMs(card),
    width: 1280,
    height: 720,
    startMs: card.startMs,
    endMs: card.endMs,
    videoKey,
    videoCodec: "avc",
    audioCodec: "aac",
    cutAt: AT,
    ...(censorKey(card) ? { censorKey: censorKey(card) } : {}),
  };
}

/* ------------------------------------------------------------------------ */
/* Time helpers                                                              */
/* ------------------------------------------------------------------------ */

test("film time ↔ clip time around cuts; the plan keeps the rest and the covers", () => {
  const card = {
    startMs: 10_000,
    endMs: 22_000,
    censor: [
      { id: "z-1", mode: "cut" as const, startMs: 14_000, endMs: 17_000 },
      { id: "z-2", mode: "blur" as const, startMs: 18_000, endMs: 19_000 },
    ],
  };
  assert.equal(keptDurationMs(card), 9000);
  assert.equal(toClipMs(card, 12_000), 2000);
  assert.equal(toClipMs(card, 15_000), 4000, "inside a cut lands where the cut was");
  assert.equal(toClipMs(card, 20_000), 7000);
  assert.equal(fromClipMs(card, 7000), 20_000);
  assert.equal(fromClipMs(card, 2000), 12_000);
  const plan = clipCensorPlan(card);
  assert.deepEqual(plan.keep, [
    { startMs: 0, endMs: 4000 },
    { startMs: 7000, endMs: 12_000 },
  ]);
  assert.deepEqual(
    plan.covers.map((item) => [item.mode, item.startMs, item.endMs]),
    [["blur", 8000, 9000]],
    "covers are relative to the card start, before the cut (ffmpeg draws them before trimming)",
  );
  assert.equal(censorKey(card), "cut:14000-17000|blur:18000-19000");
  assert.equal(planIsPlain(plan, 12_000), false);
  assert.equal(planIsPlain(clipCensorPlan({ startMs: 0, endMs: 5000 }), 5000), true);
  assert.equal(censorKey({ startMs: 0, endMs: 5000 }), "");
  assert.deepEqual(planPieces(plan, 3000, 8000), [
    { fromMs: 3000, toMs: 4000, outMs: 3000 },
    { fromMs: 7000, toMs: 8000, outMs: 4000 },
  ]);
});

/* ------------------------------------------------------------------------ */
/* Removing sentences                                                        */
/* ------------------------------------------------------------------------ */

test("removing a sentence takes its vocabulary, notes and the clip part with it; the draft stays valid", () => {
  const before = draft();
  const card = before.cards[0];
  const { draft: next, report } = censorLines(before, "c-1", ["c-1-l-1"], { at: AT, reasonFa: "پوشش" });
  const after = next.cards[0];
  assert.equal(report.kind, "line");
  assert.equal(report.cardRemoved, false);
  assert.deepEqual(
    after.lines.map((line) => line.id),
    ["c-1-l-2", "c-1-l-3", "c-1-l-4"],
  );
  // «make it» was only in the removed sentence; the note about it goes too.
  assert.ok(!after.vocabulary.some((word) => word.lexemeId === "en:make-it"));
  assert.ok(after.vocabulary.some((word) => word.lexemeId === "en:get-used-to"));
  assert.ok(after.notes.every((note) => !note.lineIds?.includes("c-1-l-1")));
  assert.equal(report.removed.lines, 1);
  assert.ok(report.removed.vocabulary >= 1);
  assert.ok(report.removed.notes >= 1);
  // The first sentence: the cut runs from the card start to just before the next sentence (never into it).
  assert.equal(after.censor?.length, 1);
  assert.equal(after.censor?.[0].mode, "cut");
  assert.equal(after.censor?.[0].startMs, card.startMs);
  assert.ok(after.censor![0].endMs >= card.lines[0].endMs && after.censor![0].endMs <= card.lines[1].startMs);
  assert.equal(after.censor?.[0].reasonFa, "پوشش");
  assert.deepEqual(linesInCuts(after), []);
  assert.equal(next.censorLog?.length, 1);
  assert.deepEqual(next.censorLog?.[0].texts, [card.lines[0].text]);

  // Renumbered like the studio does: references follow the new line ids, schema + rules stay clean.
  const { draft: renumbered, renamed } = renumberDraft(next);
  assert.equal(renamed["c-1-l-2"], "c-1-l-1");
  assert.deepEqual(renumbered.cards[0].grammar[0].lineIds, ["c-1-l-1"], "grammar of the old 2nd sentence follows it");
  assert.deepEqual(validateReeviewStructure(renumbered), []);
  assert.deepEqual(errors(renumbered), []);
  assert.ok(!codes(renumbered).includes("W13"), "nothing quotes the removed sentence");
});

test("text-only removal keeps the sound and picture; removing every sentence removes the card", () => {
  const { draft: textOnly, report } = censorLines(draft(), "c-1", ["c-1-l-4"], { at: AT, cutVideo: false });
  assert.equal(textOnly.cards[0].censor, undefined);
  assert.ok(report.reviewEn.some((text) => text.includes("only the text")));

  const all = fixture.cards[1].lines.map((line) => line.id);
  const { draft: next, report: whole } = censorLines(draft(), "c-2", all, { at: AT });
  assert.equal(whole.cardRemoved, true);
  assert.equal(next.cards.length, fixture.cards.length - 1);
  assert.ok(!next.cards.some((card) => card.id === "c-2"));
});

test("a sentence in the middle: the cut stays between its neighbours", () => {
  const card = fixture.cards[0];
  const kept = card.lines.filter((line) => line.id !== "c-1-l-2");
  const span = cutRangeForLine(card, card.lines[1], kept);
  assert.ok(span.startMs >= card.lines[0].endMs && span.startMs <= card.lines[1].startMs);
  assert.ok(span.endMs >= card.lines[1].endMs && span.endMs <= card.lines[2].startMs);
});

test("the editor's delete uses the same cascade without cutting or logging", () => {
  const next = pruneLines(draft(), "c-1", ["c-1-l-3"]);
  const after = next.cards[0];
  assert.ok(!after.lines.some((line) => line.id === "c-1-l-3"));
  assert.ok(!after.sentences.some((item) => item.lineId === "c-1-l-3"), "the idiom of the sentence goes");
  assert.ok(!after.questions.some((item) => item.lineId === "c-1-l-3"), "the question about the sentence goes");
  assert.equal(after.censor, undefined);
  assert.equal(next.censorLog, undefined);
  const { draft: renumbered } = renumberDraft(next);
  assert.deepEqual(validateReeviewStructure(renumbered), []);
  assert.deepEqual(errors(renumbered), []);
});

/* ------------------------------------------------------------------------ */
/* Cards and scenes                                                          */
/* ------------------------------------------------------------------------ */

test("removing a card renumbers the rest; fewer than 5 cards after censorship is a warning, not R17", () => {
  const { draft: next, report } = censorCard(draft(), "c-2", { at: AT, reasonFa: "خلاف قانون" });
  assert.equal(report.cardRemoved, true);
  assert.equal(report.removed.lines, fixture.cards[1].lines.length);
  const { draft: renumbered, renamed } = renumberDraft(next);
  assert.equal(renamed["c-3"], "c-2");
  assert.equal(renumbered.cards[1].titleFa, fixture.cards[2].titleFa);
  assert.deepEqual(validateReeviewStructure(renumbered), []);
  assert.deepEqual(errors(renumbered), []);
  const found = codes(renumbered);
  assert.ok(found.includes("W12") && !found.includes("R17"), found.join(","));
  assert.throws(() => {
    let value = draft();
    while (value.cards.length > 1) value = renumberDraft(censorCard(value, value.cards[0].id, { at: AT }).draft).draft;
    censorCard(value, value.cards[0].id, { at: AT });
  }, /last card/);
});

test("blur / black cover the picture only; a cut scene removes the sentences inside it", () => {
  const card = fixture.cards[0];
  const blur = censorScene(draft(), "c-1", { startMs: card.lines[1].startMs, endMs: card.lines[1].endMs }, "blur", { at: AT });
  const blurred = blur.draft.cards[0];
  assert.equal(blurred.lines.length, card.lines.length);
  assert.equal(keptDurationMs(blurred), card.endMs - card.startMs);
  assert.ok(isCensored(blurred));
  assert.deepEqual(errors(blur.draft), []);

  const cut = censorScene(draft(), "c-1", { startMs: card.lines[2].startMs + 200, endMs: card.lines[3].endMs - 200 }, "cut", { at: AT });
  assert.deepEqual(
    cut.report.removedLines.map((line) => line.id),
    ["c-1-l-3", "c-1-l-4"],
  );
  const renumbered = renumberDraft(cut.draft).draft;
  // Two sentences left: still within R18 (2–5).
  assert.equal(renumbered.cards[0].lines.length, 2);
  assert.deepEqual(errors(renumbered), []);

  assert.throws(() => censorScene(draft(), "c-1", { startMs: 1, endMs: 50 }, "blur", { at: AT }), /outside the card/);
});

test("one sentence left after censorship is W12, a kept sentence running into a cut is R19", () => {
  const value = draft();
  const card = value.cards[1];
  const one = renumberDraft(censorLines(value, card.id, [card.lines[1].id, card.lines[2].id], { at: AT }).draft).draft;
  assert.equal(one.cards[1].lines.length, 1);
  const found = codes(one);
  assert.ok(found.includes("W12") && !found.includes("R18"), found.join(","));

  const broken = draft();
  const target = broken.cards[0];
  target.censor = [{ id: "z-1", mode: "cut", startMs: target.lines[1].startMs, endMs: target.lines[1].endMs }];
  assert.ok(codes(broken).includes("R19"));
  // (Also proves the `errors` helper sees errors, so the "no errors" checks above are real.)
  assert.ok(errors(broken).some((text) => text.startsWith("R19 ")), errors(broken).join("\n"));
  target.censor = [{ id: "z-1", mode: "cut", startMs: target.endMs + 1000, endMs: target.endMs + 2000 }];
  assert.ok(codes(broken).includes("W14"));
});

test("uncensor takes the part off; moving the card moves its censored parts", () => {
  const card = fixture.cards[0];
  const blurred = censorScene(draft(), "c-1", { startMs: card.lines[1].startMs, endMs: card.lines[1].endMs }, "black", { at: AT }).draft;
  const id = blurred.cards[0].censor![0].id;
  const clean = uncensor(blurred, "c-1", id);
  assert.equal(clean.cards[0].censor, undefined);
  const moved = shiftCard(blurred.cards[0], 5000);
  assert.equal(moved.censor![0].startMs, blurred.cards[0].censor![0].startMs + 5000);
  assert.equal(censorKey(moved).startsWith("black:"), true);
});

/* ------------------------------------------------------------------------ */
/* Clips, publishing, reels                                                  */
/* ------------------------------------------------------------------------ */

test("a clip cut before a censor change is stale; the matching clip is ok", () => {
  const value = draft();
  const before = value.cards[0];
  const oldClip = clipFor(before);
  assert.equal(clipStatus(before, oldClip, "vk"), "ok");
  const after = censorLines(value, "c-1", ["c-1-l-1"], { at: AT }).draft.cards[0];
  assert.equal(clipStatus(after, oldClip, "vk"), "stale");
  assert.equal(clipStatus(after, clipFor(after), "vk"), "ok");
  // Uncensored again: the censored clip is stale too.
  assert.equal(clipStatus(before, clipFor(after), "vk"), "stale");
});

test("the published JSON has clip times and no censor fields, and passes the published schema", () => {
  const censored = renumberDraft(censorLines(draft(), "c-1", ["c-1-l-2"], { at: AT, reasonFa: "x" }).draft).draft;
  const clips = Object.fromEntries(censored.cards.map((card) => [card.id, clipFor(card)]));
  const published = buildPublishedReeview(censored, clips, 3, "free");
  const text = JSON.stringify(published);
  assert.ok(!text.includes("censor"), "no censor / censorLog in the app's JSON");
  assert.deepEqual(validatePublishedReeview(published), []);
  const card = censored.cards[0];
  const out = published.cards[0];
  assert.equal(out.clip.durationMs, keptDurationMs(card));
  out.lines.forEach((line, index) => {
    assert.equal(line.startMs, toClipMs(card, card.lines[index].startMs));
    assert.ok(line.endMs <= out.clip.durationMs);
  });
  const view = clipViewCard(card);
  assert.deepEqual(
    view.lines.map((line) => line.startMs),
    out.lines.map((line) => line.startMs),
    "the simulator / reels view uses the same clip times",
  );
  // The studio draft with its censor fields is valid against the draft schema.
  assert.deepEqual(validateReeviewStructure(censored), []);
  assert.deepEqual(
    validateReeviewDraft(censored).filter((item) => item.severity === "error"),
    [],
  );
});

test("reels follow renumbered cards and sentences; a removed card's reels go", () => {
  const film = { title: "t", cards: fixture.cards };
  const doc: RvReelsDoc = {
    version: 1,
    reels: [
      defaultRvReel(film, { cardId: "c-2", id: "rv-1", now: 1 }),
      { ...defaultRvReel(film, { cardId: "c-3", id: "rv-2", now: 2 }), lines: { from: "c-3-l-2", to: "c-3-l-3" } },
      defaultRvReel(film, { cardId: "c-5", id: "rv-3", now: 3 }),
    ],
  };
  const { draft: next, renamed } = renumberDraft(censorCard(draft(), "c-2", { at: AT }).draft);
  const out = rekeyRvReels(doc, renamed, next.cards);
  assert.equal(out.removed, 1);
  assert.deepEqual(
    out.doc.reels.map((reel) => [reel.id, reel.cardId, reel.lines]),
    [
      ["rv-2", "c-2", { from: "c-2-l-2", to: "c-2-l-3" }],
      ["rv-3", "c-4", null],
    ],
  );

  // The last card removed renames nothing, yet its reel must go.
  const last = censorCard(draft(), "c-5", { at: AT }).draft;
  const { renamed: none } = renumberDraft(last);
  assert.deepEqual(none, {});
  assert.deepEqual(
    rekeyRvReels(doc, none, last.cards).doc.reels.map((reel) => reel.id),
    ["rv-1", "rv-2"],
  );

  // A removed sentence at the edge of a reel's range: the reel becomes the whole card.
  const lines = censorLines(draft(), "c-3", ["c-3-l-3"], { at: AT }).draft;
  const kept = rekeyRvReels(doc, renumberDraft(lines).renamed, renumberDraft(lines).draft.cards);
  assert.equal(kept.doc.reels.find((reel) => reel.id === "rv-2")?.lines, null);
});

test("ffmpeg command: one filter graph covers, trims the kept parts and concats; no censor = old command", () => {
  const media: FfMedia = {
    container: "mov,mp4",
    durationMs: 60_000,
    video: { index: 0, codec: "h264", width: 1280, height: 720, fps: 25 },
    audio: [{ index: 1, codec: "aac", channels: 2, sampleRate: 48000 }],
  } as unknown as FfMedia;
  const plain = clipArgs({ input: "in.mkv", media, audioIndex: 0, startMs: 10_000, endMs: 22_000, size: "720", output: "out.mp4" });
  assert.ok(!plain.args.includes("-filter_complex"));
  const card = {
    startMs: 10_000,
    endMs: 22_000,
    censor: [
      { id: "z-1", mode: "cut" as const, startMs: 14_000, endMs: 17_000 },
      { id: "z-2", mode: "black" as const, startMs: 18_000, endMs: 19_000 },
    ],
  };
  const censored = clipArgs({
    input: "in.mkv",
    media,
    audioIndex: 0,
    startMs: 10_000,
    endMs: 22_000,
    size: "720",
    output: "out.mp4",
    censor: clipCensorPlan(card),
  });
  const graph = censored.args[censored.args.indexOf("-filter_complex") + 1];
  assert.ok(graph, censored.args.join(" "));
  assert.match(graph, /trim=start=0(\.0+)?:end=4/);
  assert.match(graph, /trim=start=7(\.0+)?:end=12/);
  assert.match(graph, /atrim=/);
  assert.match(graph, /concat=n=2:v=1:a=1/);
  // Drawn before the trims, so in card time: 18–19 s of the film = 8–9 s of the card.
  assert.match(graph, /drawbox=.*enable='between\(t,8(\.0+)?,9(\.0+)?\)'/);
  assert.ok(graph.indexOf("drawbox") < graph.indexOf("trim="));
  assert.ok(!graph.includes("undefined"), graph);
  assert.equal(censored.args.at(-1), "out.mp4");
});

/* ------------------------------------------------------------------------ */
/* Real ffmpeg                                                               */
/* ------------------------------------------------------------------------ */

const binary = ffmpegBinary();

test(
  "real ffmpeg: the censored clip leaves the cut out, the clip is ok and the pack's times are clip times",
  { skip: binary ? false : "no ffmpeg binary (set REEDANCE_FFMPEG)", timeout: 300_000 },
  async () => {
    const value = draft();
    value.movieId = "en-censor-test";
    let at = 1000;
    value.cards = value.cards.map((card) => {
      const moved = shiftCard(card, at - card.startMs);
      at = moved.endMs + 1000;
      return moved;
    });
    const filmMs = at + 1000;
    const film = path.join(workspace, "film.mkv");
    const made = spawnSync(
      binary!,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        `testsrc2=size=320x240:rate=25:duration=${(filmMs / 1000).toFixed(1)}`,
        "-f",
        "lavfi",
        "-i",
        `sine=f=1000:sample_rate=48000:duration=${(filmMs / 1000).toFixed(1)}`,
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        film,
      ],
      { encoding: "utf8" },
    );
    assert.equal(made.status, 0, made.stderr);

    const imported = store.importReeviewBytes(Buffer.from(JSON.stringify(value)), "en-censor-test.reeview.json");
    store.linkReeviewVideo(imported.projectId, film);
    await store.inspectReeviewVideo(imported.projectId, true);

    // Remove the first sentence of card 1 (cut) and black out a part of card 2.
    const card2 = value.cards[1];
    let next = censorLines(value, "c-1", ["c-1-l-1"], { at: AT }).draft;
    next = censorScene(next, "c-2", { startMs: card2.lines[0].startMs, endMs: card2.lines[0].endMs }, "black", { at: AT }).draft;
    const { draft: renumbered, renamed } = renumberDraft(next);
    store.saveReeviewDraft(imported.projectId, renumbered, renamed);

    const outcome = await store.cutReeviewClipsWithFfmpeg(
      imported.projectId,
      renumbered.cards.map((card) => card.id),
      "540",
      () => undefined,
    );
    assert.deepEqual(outcome.errors, []);
    const doc = outcome.doc;
    for (const cardId of ["c-1", "c-2"]) {
      const card = doc.draft.cards.find((item) => item.id === cardId)!;
      const clip = doc.clips[cardId];
      assert.equal(clip.censorKey, censorKey(card));
      assert.equal(clipStatus(card, clip, doc.video?.key), "ok");
      const info = await inspectMedia(store.reeviewClipPath(clip.assetId)!);
      assert.ok(Math.abs((info.durationMs ?? 0) - keptDurationMs(card)) < 250, `${cardId}: ${info.durationMs} vs ${keptDurationMs(card)}`);
      assert.deepEqual(
        info.audio.map((item) => item.codec),
        ["aac"],
      );
    }
    const c1 = doc.draft.cards[0];
    assert.ok(keptDurationMs(c1) < c1.endMs - c1.startMs - 1000, "the first sentence is out of the clip");

    // The pack: clip times, no censor fields, and the censored sentence is nowhere in it.
    const exported = store.exportReeviewPack(imported.projectId, path.join(workspace, "archive"), { access: "free" });
    const { encryptionKeyId } = ensureStudioKeys();
    const zip = readZipStrict(decryptPack(fs.readFileSync(exported.packPath), getAesKey(encryptionKeyId)).plaintext, ZIP_MAX_TOTAL, "reeview");
    const json = zip.files["reeview.json"].toString("utf8");
    // (The movie id of this test contains the word, so look for the keys.)
    assert.ok(!/"censor(Log)?"\s*:/.test(json), "no censor / censorLog keys in the pack");
    assert.ok(!json.includes(value.cards[0].lines[0].text), "the removed sentence is not in the pack");
    const published = JSON.parse(json) as ReturnType<typeof buildPublishedReeview>;
    assert.deepEqual(validatePublishedReeview(published), []);
    for (const card of published.cards)
      for (const line of card.lines) assert.ok(line.endMs <= card.clip.durationMs, `${line.id} ${line.endMs} > ${card.clip.durationMs}`);
    assert.equal(published.cards[0].lines[0].startMs, toClipMs(c1, c1.lines[0].startMs));
  },
);
