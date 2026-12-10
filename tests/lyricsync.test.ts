import assert from "node:assert/strict";
import test from "node:test";
import {
  countReasons,
  isLyricSyncFileName,
  lyricSyncNameFor,
  lyricSyncStem,
  mergeTimings,
  parseLyricSync,
  planLyricSync,
  type LyricSyncFile,
} from "../src/shared/lyricsync";

/** 1.0.40: timings that arrive next to a draft in `<stem>.lyricsync.json` (pure part). */

const lines = [
  { id: "line-1", text: "One quiet step." },
  { id: "line-2", text: "I keep hope alive." },
  { id: "line-3", text: "We walk the long road home." },
  { id: "line-4", text: "One quiet step." },
  { id: "line-5", text: "Hope is a little light." },
];
const target = { songId: "demo", targetLanguage: "en", lines };

function file(entries: object[], extra: object = {}): LyricSyncFile {
  return parseLyricSync(JSON.stringify({ syncSchemaVersion: 1, songId: "demo", targetLanguage: "en", draftSha256: "a".repeat(64), lines: entries, ...extra }));
}

test("file names: the sidecar sits next to the draft with the same stem", () => {
  assert.equal(lyricSyncStem("Rare.rddraft.json"), "Rare");
  assert.equal(lyricSyncNameFor("Rare.rddraft.json"), "Rare.lyricsync.json");
  assert.equal(lyricSyncNameFor("rare.json"), "rare.lyricsync.json");
  assert.equal(lyricSyncNameFor("It Ain't Me (with Selena Gomez).rddraft.json"), "It Ain't Me (with Selena Gomez).lyricsync.json");
  assert.ok(isLyricSyncFileName("Rare.LyricSync.json"));
  assert.ok(!isLyricSyncFileName("Rare.rddraft.json"));
});

test("parse: strict structure, readable errors, defaults, unknown keys ignored", () => {
  const parsed = file([{ lineId: "line-1", startMs: 100 }], { alignment: { coverage: 0.2 }, futureKey: true });
  assert.deepEqual(parsed.lines[0], { lineId: "line-1", startMs: 100, endMs: null, confidence: 0.5, source: "provider" });
  assert.equal(parsed.draftSha256, "a".repeat(64));
  assert.throws(() => parseLyricSync("\uFEFF{}"), /BOM/);
  assert.throws(() => parseLyricSync("{"), /not valid JSON/);
  assert.throws(() => parseLyricSync(JSON.stringify({ syncSchemaVersion: 2, songId: "demo", targetLanguage: "en", lines: [] })), /syncSchemaVersion must be 1/);
  assert.throws(() => file([{ lineId: "line-1", startMs: -1 }]), /lines\[0\]\.startMs/);
  assert.throws(() => file([{ lineId: "line-1", startMs: 1.5 }]), /whole number/);
  assert.throws(() => file([{ lineId: "line-1", startMs: 1, confidence: 1.2 }]), /confidence/);
  assert.throws(() => file([{ lineId: "line-1", startMs: 1, source: "Musixmatch API" }]), /source/);
  assert.throws(() => file([{ startMs: 1 }]), /lineId/);
  assert.throws(() => file([], { draftSha256: "xyz" }), /draftSha256/);
});

test("plan: with a matching draft hash a line id is enough", () => {
  const plan = planLyricSync(
    file([
      { lineId: "line-1", startMs: 1000, endMs: 2000, confidence: 0.9 },
      { lineId: "line-2", startMs: 3000 },
      { lineId: "line-9", startMs: 5000 },
    ]),
    target,
    { hashMatches: true },
  );
  assert.equal(plan.rejected, null);
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.endMs]), [
    ["line-1", 1000, 2000],
    ["line-2", 3000, null],
  ]);
  assert.deepEqual(countReasons(plan.skipped), { "unknown-line": 1 });
  assert.equal(plan.lineCount, 5);
  assert.match(plan.warnings.join(), /only 2 of 5/);
});

test("plan: a changed JSON is checked line by line through the text; lines without text are left out", () => {
  const plan = planLyricSync(
    file([
      { lineId: "line-1", text: "one quiet step", startMs: 1000 },
      { lineId: "line-2", text: "I keep hope ALIVE!", startMs: 3000 },
      // the JSON renumbered: the sync's line-3 text is now line-5's
      { lineId: "line-3", text: "Hope is a little light.", startMs: 9000 },
      { lineId: "line-4", startMs: 6000 },
    ]),
    target,
    { hashMatches: false },
  );
  assert.deepEqual(plan.candidates.map((candidate) => candidate.lineId), ["line-1", "line-2", "line-5"]);
  assert.equal(plan.relocated, 1);
  assert.deepEqual(countReasons(plan.skipped), { unverified: 1 });
  assert.match(plan.warnings.join(" | "), /checked by its text/);
});

test("plan: repeated lines pair up by order, each line used once", () => {
  const plan = planLyricSync(
    file([
      { lineId: "a", text: "One quiet step.", startMs: 1000 },
      { lineId: "b", text: "One quiet step.", startMs: 7000 },
      { lineId: "c", text: "One quiet step.", startMs: 9000 },
    ]),
    target,
    { hashMatches: false },
  );
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs]), [
    ["line-1", 1000],
    ["line-4", 7000],
  ]);
  assert.deepEqual(countReasons(plan.skipped), { "unknown-line": 1 });
});

test("plan: a foreign or stale file is refused as a whole, never thrown", () => {
  assert.match(planLyricSync(file([]), { ...target, songId: "other" }, { hashMatches: true }).rejected ?? "", /for "demo"/);
  assert.match(planLyricSync(file([]), { ...target, targetLanguage: "de" }, { hashMatches: true }).rejected ?? "", /language "en"/);
  const stale = planLyricSync(file([{ lineId: "line-1", startMs: 1 }]), target, { hashMatches: false });
  assert.match(stale.rejected ?? "", /draftSha256 does not match/);
  assert.equal(stale.candidates.length, 0);
});

test("plan: bad single lines are skipped; order is kept with the fewest lines dropped; ends never overlap", () => {
  const plan = planLyricSync(
    file([
      { lineId: "line-1", startMs: 1000, endMs: 4000 },
      { lineId: "line-2", startMs: 3000, endMs: 2500 },
      { lineId: "line-3", startMs: 3500, endMs: 5000 },
      { lineId: "line-4", startMs: 2000 },
      { lineId: "line-5", startMs: 99_000 },
      { lineId: "line-1", startMs: 1200 },
    ]),
    target,
    { hashMatches: true, durationMs: 60_000 },
  );
  assert.deepEqual(countReasons(plan.skipped), { "end-before-start": 1, "after-audio-end": 1, duplicate: 1, "out-of-order": 1 });
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.endMs]), [
    ["line-1", 1000, null],
    ["line-4", 2000, null],
  ]);
  assert.deepEqual(plan.skipped.find((entry) => entry.reason === "out-of-order"), { lineId: "line-3", reason: "out-of-order" }, "one of line-3 / line-4 must go; never both");
  assert.equal(plan.endsTrimmed, 1, "line-1 ran into line-4");
});

test("merge: locked timings stay, candidates fill only gaps that keep the order", () => {
  const order = ["l1", "l2", "l3", "l4", "l5"];
  const result = mergeTimings(
    order,
    {
      l1: { startMs: 1000, endMs: null, locked: true },
      l3: { startMs: 5000, endMs: null, locked: true },
      l4: { startMs: 6000, endMs: null, locked: false },
    },
    [
      { lineId: "l1", startMs: 1100, endMs: null },
      { lineId: "l2", startMs: 3000, endMs: 5500 },
      { lineId: "l4", startMs: 4000, endMs: null },
      { lineId: "l5", startMs: 8000, endMs: 9000 },
    ],
  );
  assert.deepEqual(result.applied, [
    { lineId: "l2", startMs: 3000, endMs: null },
    { lineId: "l5", startMs: 8000, endMs: 9000 },
  ]);
  assert.deepEqual(countReasons(result.skipped), { "kept-existing": 1, "conflicts-existing": 1 });
  assert.deepEqual(result.cleared, ["l4"], "an unconfirmed timing whose new value does not fit is cleared");
});

test("merge: a timed line without a candidate stays even when unlocked (replace mode)", () => {
  const result = mergeTimings(
    ["a", "b", "c"],
    { a: { startMs: 100, endMs: null, locked: false }, b: { startMs: 500, endMs: null, locked: false } },
    [
      { lineId: "a", startMs: 200, endMs: null },
      { lineId: "c", startMs: 400, endMs: null },
    ],
  );
  assert.deepEqual(result.applied, [{ lineId: "a", startMs: 200, endMs: null }]);
  assert.deepEqual(countReasons(result.skipped), { "conflicts-existing": 1 });
  assert.deepEqual(result.cleared, []);
});
