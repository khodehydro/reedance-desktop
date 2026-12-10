import assert from "node:assert/strict";
import test from "node:test";
import { countReasons, draftSyncIssues, mergeTimings, planLyricSync, splitDraftSync, type LyricSyncSet } from "../src/shared/lyricsync";

/** 1.0.41: suggested timings travel inside the draft, on each line (`lyrics[].sync`) — pure part. */

const lines = [
  { id: "line-1", text: "One quiet step." },
  { id: "line-2", text: "I keep hope alive." },
  { id: "line-3", text: "We walk the long road home." },
  { id: "line-4", text: "One quiet step." },
  { id: "line-5", text: "Hope is a little light." },
];
const target = { songId: "demo", targetLanguage: "en", lines };

/** Timings as a draft of `target` would carry them: by default each entry's text is that id's text. */
function set(entries: { lineId: string; startMs: number; endMs?: number; text?: string; confidence?: number }[], extra: Partial<LyricSyncSet> = {}): LyricSyncSet {
  return {
    songId: "demo",
    targetLanguage: "en",
    untimed: 0,
    lines: entries.map((entry) => ({
      lineId: entry.lineId,
      text: entry.text ?? lines.find((line) => line.id === entry.lineId)?.text ?? "?",
      startMs: entry.startMs,
      endMs: entry.endMs ?? null,
      confidence: entry.confidence ?? 0.5,
      source: "provider-a",
    })),
    ...extra,
  };
}

test("split: timings leave the draft, the rest stays untouched; no sync = same object", () => {
  const plain = { songId: "demo", targetLanguage: "en", title: "t", lyrics: lines.map((line) => ({ ...line })) };
  const same = splitDraftSync(plain);
  assert.equal(same.draft, plain, "a draft without timings is passed through");
  assert.equal(same.sync, null);

  const synced = {
    ...plain,
    lyrics: [
      { ...lines[0], sync: { startMs: 100, endMs: 900, confidence: 0.9, source: "provider-b" } },
      { ...lines[1], sync: { startMs: 1200 } },
      { ...lines[2] },
    ],
  };
  const split = splitDraftSync(synced);
  assert.ok(split.draft.lyrics.every((line) => !("sync" in line)), "the content never keeps sync");
  assert.equal(split.draft.lyrics[2], synced.lyrics[2], "untimed lines are not copied");
  assert.equal(split.draft.title, "t");
  assert.ok("sync" in synced.lyrics[0], "the input is not mutated");
  assert.deepEqual(split.sync, {
    songId: "demo",
    targetLanguage: "en",
    untimed: 1,
    lines: [
      { lineId: "line-1", text: "One quiet step.", startMs: 100, endMs: 900, confidence: 0.9, source: "provider-b" },
      { lineId: "line-2", text: "I keep hope alive.", startMs: 1200, endMs: null, confidence: 0.5, source: "provider" },
    ],
  });
});

test("plan: same id + same text is used; a line that is not in the project is skipped", () => {
  const plan = planLyricSync(
    set([
      { lineId: "line-1", startMs: 1000, endMs: 2000, confidence: 0.9 },
      { lineId: "line-2", startMs: 3000 },
      { lineId: "line-9", text: "A brand new line.", startMs: 5000 },
    ], { untimed: 2 }),
    target,
  );
  assert.equal(plan.rejected, null);
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.endMs, candidate.confidence]), [
    ["line-1", 1000, 2000, 0.9],
    ["line-2", 3000, null, 0.5],
  ]);
  assert.deepEqual(countReasons(plan.skipped), { "unknown-line": 1 });
  assert.equal(plan.lineCount, 5);
  assert.equal(plan.unmatched, 2, "lines the draft delivered without a timing");
  assert.match(plan.warnings.join(), /only 2 of 5/);
});

test("plan: a newer synced JSON for an older project — timings follow their words, changed lines drop out", () => {
  const plan = planLyricSync(
    set([
      { lineId: "line-1", text: "one quiet step", startMs: 1000 },
      { lineId: "line-2", text: "I keep hope ALIVE!", startMs: 3000 },
      // that JSON numbers lines differently: its line-3 is the project's line-5
      { lineId: "line-3", text: "Hope is a little light.", startMs: 9000 },
      { lineId: "line-4", text: "A line the project does not have.", startMs: 6000 },
    ]),
    target,
  );
  assert.deepEqual(plan.candidates.map((candidate) => candidate.lineId), ["line-1", "line-2", "line-5"]);
  assert.equal(plan.relocated, 1);
  assert.deepEqual(countReasons(plan.skipped), { "text-changed": 1 });
});

test("plan: repeated lines pair up by order, each line used once", () => {
  const plan = planLyricSync(
    set([
      { lineId: "a", text: "One quiet step.", startMs: 1000 },
      { lineId: "b", text: "One quiet step.", startMs: 7000 },
      { lineId: "c", text: "One quiet step.", startMs: 9000 },
    ]),
    target,
  );
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs]), [
    ["line-1", 1000],
    ["line-4", 7000],
  ]);
  assert.deepEqual(countReasons(plan.skipped), { "unknown-line": 1 });
});

test("plan: timings of another song or language are refused as a whole, never thrown", () => {
  assert.match(planLyricSync(set([]), { ...target, songId: "other" }).rejected ?? "", /for "demo"/);
  assert.match(planLyricSync(set([]), { ...target, targetLanguage: "de" }).rejected ?? "", /language "en"/);
});

test("plan: bad single lines are skipped; order is kept with the fewest lines dropped; ends never overlap", () => {
  const plan = planLyricSync(
    set([
      { lineId: "line-1", startMs: 1000, endMs: 4000 },
      { lineId: "line-2", startMs: 3000, endMs: 2500 },
      { lineId: "line-3", startMs: 3500, endMs: 5000 },
      { lineId: "line-4", startMs: 2000 },
      { lineId: "line-5", startMs: 99_000 },
    ]),
    target,
    { durationMs: 60_000 },
  );
  assert.deepEqual(countReasons(plan.skipped), { "end-before-start": 1, "after-audio-end": 1, "out-of-order": 1 });
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.endMs]), [
    ["line-1", 1000, null],
    ["line-4", 2000, null],
  ]);
  assert.deepEqual(plan.skipped.find((entry) => entry.reason === "out-of-order"), { lineId: "line-3", reason: "out-of-order" }, "one of line-3 / line-4 must go; never both");
  assert.equal(plan.endsTrimmed, 1, "line-1 ran into line-4");
});

test("validator: order and ends are errors, overlaps and low confidence are warnings; untimed lines are fine", () => {
  const issues = draftSyncIssues([
    { ...lines[0], sync: { startMs: 1000, endMs: 4000 } },
    { ...lines[1] },
    { ...lines[2], sync: { startMs: 3000, endMs: 3000 } },
    { ...lines[3], sync: { startMs: 2000, confidence: 0.3 } },
    { ...lines[4], sync: { startMs: 5000 } },
  ]);
  assert.deepEqual(
    issues.map((issue) => [issue.severity, issue.path]),
    [
      ["error", "lyrics[2].sync.endMs"],
      ["warning", "lyrics[0].sync.endMs"],
      ["error", "lyrics[3].sync.startMs"],
      ["warning", "lyrics[3].sync.confidence"],
    ],
  );
  assert.deepEqual(draftSyncIssues(lines), []);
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
