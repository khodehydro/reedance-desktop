/**
 * ReeView (1.0.50): the contract and rules R1–R18 / W1–W11, the timing model
 * (offset, frame-rate drift, anchors), id renumbering, the publish builder,
 * and the main-process store: import / re-import, video link, clip storage,
 * the pack export and its inspection.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import {
  anchorsOf,
  applyTimeMap,
  buildPublishedReeview,
  clipStatus,
  fitCardToLines,
  fitTimeMap,
  formatTimecode,
  KNOWN_RATES,
  originalTimesOf,
  parseTimecode,
  rekeyIds,
  reeviewReadiness,
  reeviewRules,
  remapDraft,
  renumberDraft,
  ruleCode,
  shiftCard,
  tokensFollowText,
  reeviewCardTarget,
  sentenceCount,
  type ReeviewClip,
  type ReeviewDraft,
} from "../src/shared/reeview";
import { validatePublishedReeview, validateReeviewDraft, validateReeviewStructure } from "../src/main/reeviewValidation";
import * as store from "../src/main/reeview";
import { buildZip, readZipStrict } from "../src/main/crypto/zip";
import { inspectPack } from "../src/main/packCheck";
import { getAesKey, PACK_KEY_ID } from "../src/main/keys";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-reeview-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const fixtureFile = path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json");
const fixture = JSON.parse(fs.readFileSync(fixtureFile, "utf8")) as ReeviewDraft;
const draft = (): ReeviewDraft => structuredClone(fixture);
const codes = (draftValue: ReeviewDraft, video?: number): string[] => [...new Set(reeviewRules(draftValue, video).map(ruleCode))].sort();

after(() => fs.rmSync(workspace, { recursive: true, force: true }));

/* ------------------------------------------------------------------ */
/* Contract and rules                                                  */
/* ------------------------------------------------------------------ */

test("the fixture passes the schema and has only the card-count warning", () => {
  assert.deepEqual(validateReeviewStructure(fixture), []);
  const issues = validateReeviewDraft(fixture);
  assert.deepEqual(
    issues.map((item) => ruleCode(item)),
    ["W1"],
  );
});

test("schema errors are readable paths", () => {
  const bad = draft() as unknown as Record<string, unknown>;
  (bad.cards as Record<string, unknown>[])[0].extra = 1;
  delete (bad.title as Record<string, unknown>).en;
  const issues = validateReeviewStructure(bad);
  assert.ok(issues.length >= 2);
  assert.ok(issues.some((item) => item.path.startsWith("cards.c-1")));
});

test("timing rules: line outside card, order, too long card, tokens", () => {
  const value = draft();
  const card = value.cards[0];
  card.lines[0].startMs = card.startMs - 1000;
  assert.ok(codes(value).includes("R9"));

  const swapped = draft();
  const [a, b] = swapped.cards[0].lines;
  [a.startMs, b.startMs] = [b.startMs, a.startMs];
  [a.endMs, b.endMs] = [b.endMs, a.endMs];
  assert.ok(codes(swapped).includes("R10"));

  const long = draft();
  long.cards[0].endMs = long.cards[0].startMs + 130_000;
  assert.ok(codes(long).includes("R4"));

  const tokens = draft();
  tokens.cards[0].lines[0].tokens = [{ surface: "zzzz", translationFa: "x", translationEn: "x" }];
  assert.ok(codes(tokens).includes("R11"));
  assert.equal(
    tokensFollowText("I’m fine, thanks", [
      { surface: "I'm", translationFa: "", translationEn: "" },
      { surface: "thanks", translationFa: "", translationEn: "" },
    ]),
    true,
  );
});

test("film-level rules: movieId prefix, card order, video end, unknown speaker", () => {
  const prefix = draft();
  prefix.movieId = "de-lighthouse";
  assert.ok(codes(prefix).includes("R1"));

  const order = draft();
  order.cards.reverse();
  assert.ok(codes(order).some((code) => code === "R3" || code === "R16"));

  assert.ok(codes(draft(), 60_000).includes("R5"));

  const speaker = draft();
  speaker.cards[0].lines[0].speakerId = "nobody";
  assert.ok(codes(speaker).includes("R7"));
});

test("5–35 cards (R17), 2–5 sentences per card (R18), one sentence per line (W3), count follows the film length (W1)", () => {
  assert.equal(reeviewCardTarget(12 * 60_000), 5);
  assert.equal(reeviewCardTarget(22 * 60_000), 9);
  assert.equal(reeviewCardTarget(3_654_642), 24, "Iyanu: The War of the Twin Princes, 61 min");
  assert.equal(reeviewCardTarget(150 * 60_000), 35);

  const few = draft();
  few.cards = few.cards.slice(0, 4);
  assert.ok(codes(few).includes("R17"));

  const many = draft();
  many.cards[0].lines = [...many.cards[0].lines, { ...many.cards[0].lines[3], id: "c-1-l-5", startMs: 329_000, endMs: 329_400 }];
  assert.ok(!codes(many).includes("R18"), "5 sentences are fine");
  many.cards[0].lines.push({ ...many.cards[0].lines[3], id: "c-1-l-6", startMs: 329_500, endMs: 330_000 });
  assert.ok(codes(many).includes("R18"), "6 sentences are not");
  const one = draft();
  one.cards[1].lines = one.cards[1].lines.slice(0, 1);
  assert.ok(codes(one).includes("R18"), "1 sentence is not a card");

  assert.equal(sentenceCount("Wrong. The Deep does."), 2);
  assert.equal(sentenceCount("What... What's this?"), 2);
  assert.equal(sentenceCount("Um, perhaps we're not quite there yet."), 1);
  assert.equal(sentenceCount("Mr. Smith is here."), 1);
  const long = draft();
  long.cards[0].lines[0].text = "Well, look who finally made it! You are late. We waited.";
  assert.ok(codes(long).includes("W3"));

  const near = draft();
  near.subtitle.lastCueEndMs = 13 * 60_000; // target 5
  assert.ok(!codes(near).includes("W1"));
  near.subtitle.lastCueEndMs = 61 * 60_000; // target 24, 5 cards are far too few
  assert.ok(codes(near).includes("W1"));
});

/* ------------------------------------------------------------------ */
/* Timing model                                                        */
/* ------------------------------------------------------------------ */

test("timecodes format and parse (SRT comma, hours, seconds)", () => {
  assert.equal(formatTimecode(3_723_450), "1:02:03.450");
  assert.equal(formatTimecode(65_000), "1:05.000");
  assert.equal(parseTimecode("01:02:03,450"), 3_723_450);
  assert.equal(parseTimecode("2:03.5"), 123_500);
  assert.equal(parseTimecode("12.25"), 12_250);
  assert.equal(parseTimecode("-0.5"), -500);
  assert.equal(parseTimecode("abc"), null);
});

test("one anchor is an offset; spread anchors find and snap the PAL rate", () => {
  assert.deepEqual(fitTimeMap([{ sourceMs: 100_000, targetMs: 102_300 }]), { rate: 1, offsetMs: 2300 });
  const pal = 23.976 / 25;
  const pairs = [600_000, 2_400_000, 5_400_000].map((sourceMs) => ({ sourceMs, targetMs: Math.round(sourceMs * pal + 1200 + (sourceMs % 7)) }));
  const map = fitTimeMap(pairs);
  assert.equal(map.rate, KNOWN_RATES[2].rate);
  assert.ok(Math.abs(map.offsetMs - 1200) < 20);
  // Anchors under a minute apart cannot tell drift from noise: offset only.
  assert.equal(
    fitTimeMap([
      { sourceMs: 10_000, targetMs: 11_000 },
      { sourceMs: 40_000, targetMs: 41_500 },
    ]).rate,
    1,
  );
  assert.equal(applyTimeMap(-5000, { rate: 1, offsetMs: 0 }), 0);
});

test("remap moves every unconfirmed card from the subtitle clock; anchors use the first line", () => {
  const value = draft();
  const original = originalTimesOf(value);
  const moved = shiftCard(value.cards[0], 1500);
  value.cards[0] = moved;
  const confirmed = new Set(["c-1"]);
  const anchors = anchorsOf(value, original, confirmed);
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].targetMs - anchors[0].sourceMs, 1500);
  const map = fitTimeMap(anchors);
  const next = remapDraft(value, original, map, confirmed);
  assert.equal(next.cards[0].startMs, moved.startMs);
  assert.equal(next.cards[1].startMs, original.cards["c-2"][0] + 1500);
  assert.equal(next.cards[1].lines[0].startMs, original.lines["c-2-l-1"][0] + 1500);
});

test("fit card to lines and renumbering rewrite every reference", () => {
  const value = draft();
  const fitted = fitCardToLines(value.cards[0], 500);
  assert.equal(fitted.startMs, value.cards[0].lines[0].startMs - 500);
  value.cards.splice(0, 1);
  const { draft: renumbered, renamed } = renumberDraft(value);
  assert.equal(renumbered.cards[0].id, "c-1");
  assert.equal(renamed["c-2"], "c-1");
  const refs = JSON.stringify([renumbered.cards[0].grammar, renumbered.cards[0].notes, renumbered.cards[0].idioms, renumbered.cards[0].questions]);
  assert.ok(!refs.includes("c-2-l-"), "old line ids remain");
});

/* ------------------------------------------------------------------ */
/* Publishing                                                          */
/* ------------------------------------------------------------------ */

const fakeClip = (startMs: number, endMs: number, key = "k".repeat(64)): ReeviewClip => ({
  assetId: `${"a".repeat(24)}.mp4`,
  sha256: "a".repeat(64),
  bytes: 4096,
  durationMs: endMs - startMs,
  width: 1280,
  height: 720,
  startMs,
  endMs,
  videoKey: key,
  cutAt: "2026-11-25T00:00:00Z",
});

test("published reeview.json has clip-relative line times and passes its schema", () => {
  const value = draft();
  const clips = Object.fromEntries(value.cards.map((card) => [card.id, fakeClip(card.startMs, card.endMs)]));
  const published = buildPublishedReeview(value, clips, 3);
  assert.equal(published.contentVersionCode, 3);
  assert.equal(published.cards[0].clip.path, "clip-c-1.mp4");
  assert.equal(published.cards[0].lines[0].startMs, value.cards[0].lines[0].startMs - value.cards[0].startMs);
  assert.ok(!("subtitle" in published));
  assert.deepEqual(validatePublishedReeview(published), []);
  assert.throws(() => buildPublishedReeview(value, {}, 1), /has no clip/);
});

test("a clip goes stale when its card moves or the video changes", () => {
  const card = draft().cards[0];
  const clip = fakeClip(card.startMs, card.endMs);
  assert.equal(clipStatus(card, clip, clip.videoKey), "ok");
  assert.equal(clipStatus({ ...card, endMs: card.endMs + 10 }, clip, clip.videoKey), "stale");
  assert.equal(clipStatus(card, clip, "other"), "stale");
  assert.equal(clipStatus(card, undefined, clip.videoKey), "none");
});

test("the ReeView ZIP profile accepts only reeview.json and clips", () => {
  const data = Buffer.from("x");
  assert.throws(() => buildZip([{ name: "reeview.json", data, compress: true }], "reeview"), /1\.\.35 clips/);
  assert.throws(
    () =>
      buildZip(
        [
          { name: "reeview.json", data, compress: true },
          { name: "audio.mp3", data, compress: false },
        ],
        "reeview",
      ),
    /unexpected/,
  );
  assert.throws(
    () =>
      buildZip([
        { name: "lesson.json", data, compress: true },
        { name: "audio.mp3", data, compress: false },
        { name: "clip-c-1.mp4", data, compress: false },
      ]),
    /only in a ReeView ZIP/,
  );
  const zip = buildZip(
    [
      { name: "reeview.json", data, compress: true },
      { name: "clip-c-1.mp4", data, compress: false },
    ],
    "reeview",
  );
  assert.equal(readZipStrict(zip, undefined, "reeview").entries.length, 2);
});

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

const videoFile = path.join(workspace, "film.mp4");
const mp4 = (seed: number): Buffer => {
  const bytes = Buffer.alloc(8192, seed);
  bytes.writeUInt32BE(32, 0);
  bytes.write("ftyp", 4, "ascii");
  return bytes;
};

test("store: import, link video, cut clips, re-import keeps untouched cards, export and inspect", () => {
  const imported = store.importReeviewDraft(fixtureFile);
  assert.equal(imported.projectId, fixture.movieId);
  assert.equal(imported.replaced, false);
  assert.equal(store.listReeviewProjects().length, 1);

  // Not a ReeView JSON / broken JSON / errors are refused with the reason.
  assert.throws(() => store.importReeviewBytes(Buffer.from("{"), "x.json"), /cannot be read/);
  const broken = draft();
  broken.cards[0].lines[0].speakerId = "nobody";
  assert.throws(() => store.importReeviewBytes(Buffer.from(JSON.stringify(broken)), "x.json"), /R7/);

  fs.writeFileSync(videoFile, Buffer.alloc(9 * 1024 * 1024, 7));
  const linked = store.linkReeviewVideo(imported.projectId, videoFile);
  assert.equal(linked.video?.bytes, 9 * 1024 * 1024);
  assert.equal(linked.video?.key, store.videoKeyOf(videoFile).key);
  assert.equal(store.reeviewVideoPath(imported.projectId), path.resolve(videoFile));
  const key = linked.video!.key;
  assert.throws(() => store.linkReeviewVideo(imported.projectId, path.join(workspace, "film.xyz")), /video must be/);

  let readiness = reeviewReadiness(linked, [], false);
  assert.equal(readiness.ready, false);

  // A clip must come from this video, for these times, and look like an MP4.
  const card = linked.draft.cards[0];
  const meta = { startMs: card.startMs, endMs: card.endMs, videoKey: key, durationMs: card.endMs - card.startMs, width: 1280, height: 720 };
  assert.throws(() => store.storeReeviewClip(imported.projectId, card.id, Buffer.alloc(4096), meta), /not an MP4/);
  assert.throws(() => store.storeReeviewClip(imported.projectId, card.id, mp4(1), { ...meta, videoKey: "x" }), /another video/);
  assert.throws(() => store.storeReeviewClip(imported.projectId, card.id, mp4(1), { ...meta, endMs: meta.endMs + 1 }), /times changed/);
  assert.throws(() => store.storeReeviewClip(imported.projectId, card.id, mp4(1), { ...meta, durationMs: 1000 }), /the clip is/);

  let doc = linked;
  doc.draft.cards.forEach((item, index) => {
    doc = store.storeReeviewClip(imported.projectId, item.id, mp4(index + 1), {
      startMs: item.startMs,
      endMs: item.endMs,
      videoKey: key,
      durationMs: item.endMs - item.startMs,
      width: 1280,
      height: 720,
    });
  });
  assert.equal(Object.keys(doc.clips).length, doc.draft.cards.length);
  const state = store.reeviewState(imported.projectId);
  assert.ok(state.urls.video?.startsWith(`rdmedia://media/reeview-video/${imported.projectId}`));
  assert.equal(Object.keys(state.urls.clips).length, doc.draft.cards.length);
  readiness = reeviewReadiness(doc, state.issues, state.videoMissing);
  assert.deepEqual(readiness.blockersEn, []);

  // Editing a card's time in the studio makes its clip stale.
  const edited = structuredClone(doc.draft);
  edited.cards[1] = shiftCard(edited.cards[1], 400);
  doc = store.saveReeviewDraft(imported.projectId, edited);
  assert.deepEqual(store.staleClips(doc), ["c-2"]);
  assert.throws(() => store.saveReeviewDraft(imported.projectId, { ...edited, movieId: "en-other" }), /movieId cannot change/);

  // Re-import of the same JSON: every other card keeps its clip; c-2 keeps the operator's time (its subtitle times did not change).
  doc = store.setReeviewTiming(imported.projectId, { confirmed: ["c-1"], map: { rate: 1, offsetMs: 0 } });
  const again = store.importReeviewDraft(fixtureFile);
  assert.equal(again.replaced, true);
  assert.deepEqual(again.kept, ["c-1", "c-2", "c-3", "c-4", "c-5"]);
  doc = store.readReeviewDoc(imported.projectId);
  assert.equal(doc.draft.cards[1].startMs, edited.cards[1].startMs);
  assert.deepEqual(doc.confirmed, ["c-1"]);
  assert.equal(doc.video?.key, key);

  // Export blocks on the stale clip, then succeeds after recutting it.
  const archive = path.join(workspace, "archive");
  assert.throws(() => store.exportReeviewPack(imported.projectId, archive), /c-2/);
  const c2 = doc.draft.cards[1];
  store.storeReeviewClip(imported.projectId, "c-2", mp4(9), {
    startMs: c2.startMs,
    endMs: c2.endMs,
    videoKey: key,
    durationMs: c2.endMs - c2.startMs,
    width: 1280,
    height: 720,
  });
  const outcome = store.exportReeviewPack(imported.projectId, archive);
  assert.equal(outcome.versionCode, 1);
  assert.equal(outcome.clips, 5);
  assert.ok(outcome.packPath.startsWith(path.join(archive, "en", fixture.movieId)));
  const inspection = inspectPack(fs.readFileSync(outcome.packPath), getAesKey(PACK_KEY_ID), { fileName: outcome.fileName });
  assert.deepEqual(inspection.problems, []);
  assert.equal(inspection.kind, "reeview");
  assert.equal(inspection.version, 1);
  assert.deepEqual(inspection.entries.sort(), ["clip-c-1.mp4", "clip-c-2.mp4", "clip-c-3.mp4", "clip-c-4.mp4", "clip-c-5.mp4", "reeview.json"]);
  assert.equal(store.exportReeviewPack(imported.projectId, archive).versionCode, 2);

  // A moved film: the clips still export, the timeline needs the file linked again.
  fs.renameSync(videoFile, `${videoFile}.moved`);
  const missing = store.reeviewState(imported.projectId);
  assert.equal(missing.videoMissing, true);
  assert.equal(missing.urls.video, null);
  assert.equal(store.exportReeviewPack(imported.projectId, archive).versionCode, 3);

  store.deleteReeviewProject(imported.projectId);
  assert.equal(store.listReeviewProjects().length, 0);
});

test("rekeyIds: removing a card moves the stored times of the cards after it", () => {
  const original = { "c-1": [1, 2], "c-2": [3, 4], "c-3": [5, 6] } as Record<string, number[]>;
  // c-2 deleted: c-3 → c-2.
  assert.deepEqual(rekeyIds(original, { "c-3": "c-2" }, ["c-1", "c-2"]), { "c-1": [1, 2], "c-2": [5, 6] });
  // A card inserted at c-2: old c-2 → c-3, old c-3 → c-4, the new c-2 has nothing.
  assert.deepEqual(rekeyIds(original, { "c-2": "c-3", "c-3": "c-4" }, ["c-1", "c-2", "c-3", "c-4"]), { "c-1": [1, 2], "c-3": [3, 4], "c-4": [5, 6] });
});
