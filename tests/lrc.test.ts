import assert from "node:assert/strict";
import test from "node:test";
import { lineSimilarity, lrcKey, parseLrc, planLrcSync } from "../src/shared/lrc";
import { countReasons } from "../src/shared/lyricsync";

/** 1.0.42: synced lyrics from LRCLIB (LRC) → timings for our own lines. */

test("parse: stamps, several stamps per line, offset, metadata, word tags, gap markers", () => {
  const entries = parseLrc(
    [
      "\uFEFF[ar: Someone]",
      "[ti: Song]",
      "[offset:+200]",
      "[00:12.34] First line",
      "[00:15.5]<00:15.50>Second <00:16.10>line",
      "[01:02.345][02:10.00] Chorus line",
      "[00:20.00]",
      "Credits without a time",
    ].join("\r\n"),
  );
  assert.deepEqual(entries, [
    { startMs: 12_140, text: "First line" },
    { startMs: 15_300, text: "Second line" },
    { startMs: 19_800, text: "" },
    { startMs: 62_145, text: "Chorus line" },
    { startMs: 129_800, text: "Chorus line" },
  ]);
});

test("keys and similarity: punctuation, case, accents and apostrophes do not matter", () => {
  assert.equal(lrcKey("¿Qué pasó, mi amor?"), "que paso mi amor");
  assert.equal(lrcKey("I'm gonna  GO!"), lrcKey("Im gonna go"));
  assert.equal(lineSimilarity(lrcKey("Don't stop me now"), lrcKey("dont stop me now")), 1);
  assert.ok(lineSimilarity(lrcKey("We walk the long road home"), lrcKey("We walk the long way home")) > 0.6);
  assert.ok(lineSimilarity(lrcKey("We walk the long road home"), lrcKey("Hope is a little light")) < 0.4);
  assert.ok(lineSimilarity(lrcKey("사랑해 너를"), lrcKey("사랑해, 너를!")) === 1, "works without Latin letters");
});

const ours = [
  { id: "line-1", text: "One quiet step." },
  { id: "line-2", text: "I keep hope alive." },
  { id: "line-3", text: "We walk the long road home," },
  { id: "line-4", text: "under a silver sky." },
  { id: "line-5", text: "One quiet step." },
  { id: "line-6", text: "Hope is a little light, it never fades away." },
];

test("plan: pairs in order, repeats each once, split lines, extra source lines, gap ends", () => {
  const lrc = parseLrc(
    [
      "[00:01.00] (Intro)",
      "[00:04.00] one quiet step",
      "[00:07.00] I keep hope alive",
      "[00:10.00]",
      "[00:12.00] We walk the long road home under a silver sky",
      "[00:18.00] Yeah, yeah",
      "[00:20.00] One quiet step!",
      "[00:24.00] Hope is a little light",
      "[00:26.50] it never fades away",
      "[00:30.00]",
    ].join("\n"),
  );
  const plan = planLrcSync(lrc, { lines: ours }, { source: "lrclib", durationMs: 60_000 });
  assert.equal(plan.rejected, null);
  assert.deepEqual(
    plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.endMs]),
    [
      ["line-1", 4000, null],
      ["line-2", 7000, 10_000],
      ["line-3", 12_000, null],
      ["line-4", 12_000 + Math.round((6000 * lrcKey(ours[2].text).length) / (lrcKey(ours[2].text).length + lrcKey(ours[3].text).length)), null],
      ["line-5", 20_000, null],
      ["line-6", 24_000, 30_000],
    ],
  );
  const confidence = Object.fromEntries(plan.candidates.map((candidate) => [candidate.lineId, candidate.confidence]));
  assert.equal(confidence["line-1"], 0.95, "an exact pairing");
  assert.ok(confidence["line-4"] < 0.6, "an estimated start (second half of a source line) is always reviewed");
  assert.ok(confidence["line-6"] >= 0.6, "one line the source split in two keeps the first stamp");
  assert.ok(plan.candidates.every((candidate) => candidate.source === "lrclib"));
  assert.equal(plan.unmatched, 0);
});

test("plan: a line missing in the source stays untimed — it is never glued to its neighbour", () => {
  const lrc = parseLrc(["[00:04.00] One quiet step.", "[00:12.00] We walk the long road home,", "[00:15.00] under a silver sky."].join("\n"));
  const plan = planLrcSync(lrc, { lines: ours.slice(0, 4) });
  assert.deepEqual(plan.candidates.map((candidate) => [candidate.lineId, candidate.startMs, candidate.confidence]), [
    ["line-1", 4000, 0.95],
    ["line-3", 12_000, 0.95],
    ["line-4", 15_000, 0.95],
  ]);
  assert.equal(plan.unmatched, 1);
});

test("plan: unrelated lyrics pair nothing; lines past the audio are left out; nothing timed = refused", () => {
  const other = planLrcSync(parseLrc("[00:01.00] Completely different words\n[00:03.00] Nothing in common here"), { lines: ours });
  assert.equal(other.candidates.length, 0);
  assert.match(other.warnings.join(), /only 0 of 6/);
  const short = planLrcSync(parseLrc("[00:04.00] One quiet step\n[01:30.00] I keep hope alive"), { lines: ours }, { durationMs: 60_000 });
  assert.deepEqual(short.candidates.map((candidate) => candidate.lineId), ["line-1"]);
  assert.deepEqual(countReasons(short.skipped), { "after-audio-end": 1 });
  assert.match(planLrcSync(parseLrc("plain text only\nno stamps"), { lines: ours }).rejected ?? "", /no timed lines/);
});
