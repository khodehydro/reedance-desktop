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
  rekeyTiming,
  invertRenamed,
  cardsNeedingFix,
  setCardBounds,
  setLineTimes,
  CARD_MIN_EDIT_MS,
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
import { newAjv } from "../src/main/validation";
import type { ReeviewCatalog } from "../src/shared/catalog";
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

test("remap moves every card not placed by hand from the subtitle clock; anchors use the first line", () => {
  const value = draft();
  const original = originalTimesOf(value);
  const moved = shiftCard(value.cards[0], 1500);
  value.cards[0] = moved;
  const pinned = new Set(["c-1"]);
  const anchors = anchorsOf(value, original, pinned);
  assert.equal(anchors.length, 1);
  assert.equal(anchors[0].targetMs - anchors[0].sourceMs, 1500);
  const map = fitTimeMap(anchors);
  const next = remapDraft(value, original, map, pinned);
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
  const refs = JSON.stringify([renumbered.cards[0].grammar, renumbered.cards[0].notes, renumbered.cards[0].sentences, renumbered.cards[0].questions]);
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
  const published = buildPublishedReeview(value, clips, 3, "free");
  assert.equal(published.contentVersionCode, 3);
  assert.equal(published.cards[0].clip.path, "clip-c-1.mp4");
  assert.equal(published.cards[0].lines[0].startMs, value.cards[0].lines[0].startMs - value.cards[0].startMs);
  assert.ok(!("subtitle" in published));
  assert.deepEqual(validatePublishedReeview(published), []);
  assert.throws(() => buildPublishedReeview(value, {}, 1, "free"), /has no clip/);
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
  doc = store.setReeviewTiming(imported.projectId, { pinned: ["c-1"], needsFix: ["c-3"], map: { rate: 1, offsetMs: 0 } });
  const again = store.importReeviewDraft(fixtureFile);
  assert.equal(again.replaced, true);
  assert.deepEqual(again.kept, ["c-1", "c-2", "c-3", "c-4", "c-5"]);
  doc = store.readReeviewDoc(imported.projectId);
  assert.equal(doc.draft.cards[1].startMs, edited.cards[1].startMs);
  assert.deepEqual(doc.pinned, ["c-1"]);
  assert.deepEqual(doc.needsFix, ["c-3"], "the «needs a fix» mark survives a re-import");
  assert.match(reeviewReadiness(doc, [], false).blockersEn.join(" "), /c-3 is still marked/);
  doc = store.setReeviewTiming(imported.projectId, { needsFix: [] });
  assert.equal(doc.video?.key, key);

  // Export blocks on the stale clip, then succeeds after recutting it.
  const archive = path.join(workspace, "archive");
  assert.throws(() => store.exportReeviewPack(imported.projectId, archive, { access: "free" }), /c-2/);
  const c2 = doc.draft.cards[1];
  store.storeReeviewClip(imported.projectId, "c-2", mp4(9), {
    startMs: c2.startMs,
    endMs: c2.endMs,
    videoKey: key,
    durationMs: c2.endMs - c2.startMs,
    width: 1280,
    height: 720,
  });
  // 1.0.62: every pack carries its tier (chosen with the attempt above and remembered).
  const outcome = store.exportReeviewPack(imported.projectId, archive, { access: "free" });
  assert.equal(outcome.versionCode, 1);
  assert.deepEqual(outcome.access, { tier: "free" });
  assert.equal(outcome.clips, 5);
  // 1.0.60: reeview.json stays on the phone, the clips are what the user can remove.
  assert.deepEqual(outcome.storage?.groups.map((item) => item.group), ["clips"]);
  assert.equal(outcome.storage?.removableBytes, outcome.clipBytes);
  assert.ok(outcome.packPath.startsWith(path.join(archive, "en", fixture.movieId)));
  const inspection = inspectPack(fs.readFileSync(outcome.packPath), getAesKey(PACK_KEY_ID), { fileName: outcome.fileName });
  assert.deepEqual(inspection.problems, []);
  assert.equal(inspection.kind, "reeview");
  assert.equal(inspection.version, 1);
  assert.deepEqual(inspection.entries.sort(), ["clip-c-1.mp4", "clip-c-2.mp4", "clip-c-3.mp4", "clip-c-4.mp4", "clip-c-5.mp4", "reeview.json"]);
  // 1.0.73: catalog.json next to the pack, read back from it, valid against the contract.
  const catalogFile = path.join(path.dirname(outcome.packPath), "catalog.json");
  assert.equal(outcome.catalogPath, catalogFile);
  const catalog = JSON.parse(fs.readFileSync(catalogFile, "utf8")) as ReeviewCatalog;
  const validateCatalog = newAjv().compile(JSON.parse(fs.readFileSync(path.join(repo, "contracts", "catalog.schema.json"), "utf8")));
  assert.ok(validateCatalog(catalog), JSON.stringify(validateCatalog.errors));
  assert.equal(catalog.kind, "reeview");
  assert.equal(catalog.movieId, fixture.movieId);
  assert.equal(catalog.access, "free");
  assert.equal(catalog.packageVersion, 1);
  assert.equal(catalog.package.sha256, outcome.sha256);
  assert.equal(catalog.package.sizeBytes, outcome.bytes);
  assert.equal(catalog.cardCount, 5);
  assert.equal(catalog.cards.length, 5);
  assert.equal(catalog.package.storage.removableBytes, outcome.clipBytes);
  assert.equal(new Set(catalog.vocabulary.map((item) => item.lexemeId)).size, catalog.vocabulary.length, "each word once");
  assert.equal(catalog.counts.vocabulary, catalog.vocabulary.length);
  // 1.0.72 deterministic: the same film, cards and version again = byte for byte the same file.
  const firstBytes = fs.readFileSync(outcome.packPath);
  const firstCatalog = fs.readFileSync(catalogFile);
  assert.equal(outcome.placement, "new");
  assert.equal(outcome.fileName, "v000001.rdpack");
  const rebuilt = store.exportReeviewPack(imported.projectId, archive);
  assert.equal(rebuilt.versionCode, 1, "without a chosen version the newest one is rebuilt");
  assert.equal(rebuilt.placement, "same");
  assert.deepEqual(fs.readFileSync(rebuilt.packPath), firstBytes);
  assert.deepEqual(fs.readFileSync(catalogFile), firstCatalog, "the same pack gives the same catalog.json");
  assert.equal(store.readReeviewDoc(imported.projectId).exports.length, 1, "one record per version");
  assert.deepEqual(store.reeviewPackVersionInfo(imported.projectId, archive), { highest: 1, suggested: 1 });
  assert.equal(store.exportReeviewPack(imported.projectId, archive, { versionCode: 2 }).versionCode, 2);
  assert.throws(() => store.exportReeviewPack(imported.projectId, archive, { versionCode: 1 }), /VERSION_LOWER/);

  // A moved film: the clips still export, the timeline needs the file linked again.
  fs.renameSync(videoFile, `${videoFile}.moved`);
  const missing = store.reeviewState(imported.projectId);
  assert.equal(missing.videoMissing, true);
  assert.equal(missing.urls.video, null);
  assert.equal(store.exportReeviewPack(imported.projectId, archive, { versionCode: 3 }).versionCode, 3);
  assert.equal(inspection.access, "free");

  // 1.0.59: free / premium inside reeview.json. Other content under a built version is refused (1.0.72).
  assert.throws(() => store.exportReeviewPack(imported.projectId, archive, { access: "premium", versionCode: 3 }), /VERSION_TAKEN/);
  // Without a chosen version, changed content becomes the next version by itself.
  const premium = store.exportReeviewPack(imported.projectId, archive, { access: "premium" });
  assert.equal(premium.versionCode, 4);
  assert.deepEqual(premium.access, { tier: "premium" });
  const premiumInspection = inspectPack(fs.readFileSync(premium.packPath), getAesKey(PACK_KEY_ID), { fileName: premium.fileName });
  assert.deepEqual(premiumInspection.problems, []);
  assert.equal(premiumInspection.access, "premium");
  assert.equal(store.readReeviewDoc(imported.projectId).access, "premium", "the choice is remembered");
  assert.equal(store.readReeviewDoc(imported.projectId).exports.at(-1)?.access, "premium");
  const remembered = store.exportReeviewPack(imported.projectId, archive);
  assert.deepEqual(remembered.access, { tier: "premium" });
  assert.equal(store.setReeviewAccess(imported.projectId, null).access, undefined);
  assert.throws(() => store.exportReeviewPack(imported.projectId, archive), /free or premium/, "never a silent free");

  // 1.0.73 delete: the project, its clips and previews go; the packs stay unless asked.
  const clipsBefore = fs.readdirSync(path.join(store.reeviewRoot(), "clips")).length;
  assert.ok(clipsBefore >= 5);
  const removed = store.deleteReeviewProject(imported.projectId, { archiveRoot: archive });
  assert.equal(removed.packagesDeleted, false);
  assert.equal(removed.packageDir, path.join(archive, "en", fixture.movieId));
  assert.ok(removed.exportsRemoved >= 4);
  assert.equal(store.listReeviewProjects().length, 0);
  assert.deepEqual(fs.readdirSync(path.join(store.reeviewRoot(), "clips")), [], "no film uses the clips any more");
  assert.ok(fs.existsSync(path.join(archive, "en", fixture.movieId, "catalog.json")), "the package folder stays");
});

test("rekeyIds: removing a card moves the stored times of the cards after it", () => {
  const original = { "c-1": [1, 2], "c-2": [3, 4], "c-3": [5, 6] } as Record<string, number[]>;
  // c-2 deleted: c-3 → c-2.
  assert.deepEqual(rekeyIds(original, { "c-3": "c-2" }, ["c-1", "c-2"]), { "c-1": [1, 2], "c-2": [5, 6] });
  // A card inserted at c-2: old c-2 → c-3, old c-3 → c-4, the new c-2 has nothing.
  assert.deepEqual(rekeyIds(original, { "c-2": "c-3", "c-3": "c-4" }, ["c-1", "c-2", "c-3", "c-4"]), { "c-1": [1, 2], "c-3": [3, 4], "c-4": [5, 6] });
});

/* ------------------------------------------------------------------ */
/* 1.0.53: confirmed by default, hand-placed cards, undo / redo         */
/* ------------------------------------------------------------------ */

test("cards are confirmed by default: only marked cards and broken times need a fix", () => {
  const value = draft();
  assert.deepEqual(cardsNeedingFix(value, [], reeviewRules(value)), [], "a clean JSON needs nothing");
  assert.deepEqual(cardsNeedingFix(value, ["c-4", "c-2", "c-9"], []), ["c-2", "c-4"], "marks in film order, unknown ids dropped");
  value.cards[2].lines[0].startMs = value.cards[2].startMs - 4000;
  assert.deepEqual(cardsNeedingFix(value, [], reeviewRules(value)), ["c-3"], "a sentence outside its card (R9) needs a fix");
  // Content errors are not timing problems.
  const content = draft();
  content.cards[0].lines[0].speakerId = "nobody";
  assert.deepEqual(cardsNeedingFix(content, [], reeviewRules(content)), []);
});

test("timeline edits keep the card around its sentences and the sentences valid", () => {
  const card = draft().cards[0];
  const first = Math.min(...card.lines.map((line) => line.startMs));
  const last = Math.max(...card.lines.map((line) => line.endMs));
  // The start cannot cut through the first sentence, the end not through the last.
  const tight = setCardBounds(card, first + 5000, last - 5000);
  assert.equal(tight.startMs, first);
  assert.equal(tight.endMs, last);
  assert.equal(setCardBounds(card, card.startMs, card.endMs), card, "no move, same object");
  assert.equal(setCardBounds(card, -5000, card.endMs).startMs, 0);
  const empty = { ...card, lines: [] };
  const short = setCardBounds(empty, card.startMs, card.startMs + 100);
  assert.equal(short.endMs - short.startMs, CARD_MIN_EDIT_MS);

  // A sentence is at least 0.3 s; moved past the card edge it takes the card along.
  const line = card.lines[0];
  const squeezed = setLineTimes(card, line.id, line.startMs, line.startMs + 50);
  const squeezedLine = squeezed.lines.find((item) => item.id === line.id)!;
  assert.equal(squeezedLine.endMs - squeezedLine.startMs, 300);
  const early = setLineTimes(card, line.id, card.startMs - 2000, line.endMs);
  assert.equal(early.startMs, card.startMs - 2500);
  const late = card.lines[card.lines.length - 1];
  const after = setLineTimes(card, late.id, late.startMs, card.endMs + 1000);
  assert.equal(after.endMs, card.endMs + 1500);
  assert.equal(setLineTimes(card, "nope", 0, 1), card);
  assert.deepEqual(
    reeviewRules({ ...draft(), cards: [early, ...draft().cards.slice(1)] }).filter((item) => ruleCode(item) === "R9"),
    [],
  );
});

test("marks follow renumbered cards, and the inverted id map undoes an add or a remove", () => {
  const timing = { pinned: ["c-1", "c-3"], needsFix: ["c-2", "c-3"], map: { rate: 1, offsetMs: 0 } };
  // c-2 removed: c-3 → c-2.
  const removed = { "c-3": "c-2" };
  const after = rekeyTiming(timing, removed, ["c-1", "c-2"]);
  assert.deepEqual(after.pinned, ["c-1", "c-2"]);
  assert.deepEqual(after.needsFix, ["c-2"]);
  assert.deepEqual(invertRenamed(removed), { "c-2": "c-3" });
  const back = rekeyIds({ "c-1": 1, "c-2": 3 }, invertRenamed(removed), ["c-1", "c-2", "c-3"]);
  assert.deepEqual(back, { "c-1": 1, "c-3": 3 }, "the restored c-2 gets its data from the snapshot, not from a neighbour");
  // A card inserted at c-2, then undone.
  const inserted = { "c-2": "c-3", "c-3": "c-4" };
  const forward = rekeyIds({ "c-1": 1, "c-2": 2, "c-3": 3 }, inserted, ["c-1", "c-2", "c-3", "c-4"]);
  assert.deepEqual(forward, { "c-1": 1, "c-3": 2, "c-4": 3 });
  assert.deepEqual(rekeyIds(forward, invertRenamed(inserted), ["c-1", "c-2", "c-3"]), { "c-1": 1, "c-2": 2, "c-3": 3 });
});

test("store: legacy «confirmed» becomes pinned, restore puts back draft, marks, original times and clips", () => {
  const imported = store.importReeviewDraft(fixtureFile);
  const id = imported.projectId;
  const file = (function find(dir: string): string {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const hit = find(full);
        if (hit) return hit;
      } else if (entry.name === `${id}.json` && full.includes("projects")) return full;
    }
    return "";
  })(workspace);
  assert.ok(file, "the project file is on disk");
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  delete raw.pinned;
  delete raw.needsFix;
  raw.confirmed = ["c-2", "c-9"];
  fs.writeFileSync(file, JSON.stringify(raw));
  let doc = store.readReeviewDoc(id);
  assert.deepEqual(doc.pinned, ["c-2"], "a pre-1.0.53 confirmed card is a hand-placed anchor");
  assert.deepEqual(doc.needsFix, []);

  // An edit with marks, saved together.
  const before = structuredClone(doc);
  const edited = structuredClone(doc.draft);
  edited.cards[0] = shiftCard(edited.cards[0], 700);
  doc = store.saveReeviewDraft(id, edited, {}, { pinned: ["c-1", "c-2"], needsFix: ["c-4"] });
  assert.deepEqual(doc.pinned, ["c-1", "c-2"]);
  assert.deepEqual(doc.needsFix, ["c-4"]);
  assert.equal(doc.draft.cards[0].startMs, before.draft.cards[0].startMs + 700);

  // Undo: the earlier state comes back in one call.
  doc = store.restoreReeview(id, {
    draft: before.draft,
    original: before.original,
    clips: {},
    renamed: {},
    pinned: before.pinned,
    needsFix: before.needsFix,
    map: before.map,
  });
  assert.deepEqual(doc.draft, before.draft);
  assert.deepEqual(doc.pinned, ["c-2"]);
  assert.deepEqual(doc.needsFix, []);
  assert.deepEqual(doc.original, before.original);

  // A removed card coming back: the other ids move back and the original times return.
  const fewer = structuredClone(before.draft);
  fewer.cards.splice(1, 1);
  const renamed: Record<string, string> = {};
  fewer.cards.forEach((card, index) => {
    const next = `c-${index + 1}`;
    if (card.id !== next) {
      renamed[card.id] = next;
      card.lines.forEach((line) => (line.id = line.id.replace(card.id, next)));
      card.id = next;
    }
  });
  doc = store.saveReeviewDraft(id, fewer, renamed);
  assert.equal(doc.draft.cards.length, before.draft.cards.length - 1);
  assert.deepEqual(doc.pinned, [], "the pinned c-2 was removed");
  doc = store.restoreReeview(id, { ...before, clips: {}, renamed: invertRenamed(renamed) });
  assert.equal(doc.draft.cards.length, before.draft.cards.length);
  assert.deepEqual(doc.pinned, ["c-2"]);
  assert.deepEqual(doc.original, before.original);

  // Garbage is refused like any draft.
  assert.throws(
    () => store.restoreReeview(id, { ...before, draft: { ...before.draft, movieId: "en-other" }, clips: {}, renamed: {} }),
    /movieId cannot change/,
  );

  // Re-import after the film's offset is known: changed cards land on the film's clock.
  doc = store.setReeviewTiming(id, { map: { rate: 1, offsetMs: 2000 } });
  const changed = draft();
  changed.cards[4] = shiftCard(changed.cards[4], 300);
  const source = path.join(workspace, "changed.reeview.json");
  fs.writeFileSync(source, JSON.stringify(changed));
  store.importReeviewDraft(source);
  doc = store.readReeviewDoc(id);
  assert.equal(doc.draft.cards[4].startMs, changed.cards[4].startMs + 2000, "the found offset applies to the new subtitle times");
  assert.equal(doc.draft.cards[4].lines[0].startMs, changed.cards[4].lines[0].startMs + 2000);
  assert.equal(doc.draft.cards[0].startMs, fixture.cards[0].startMs, "an untouched card keeps its time");
  store.deleteReeviewProject(id);
});
