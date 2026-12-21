import assert from "node:assert/strict";
import test from "node:test";
import { autoEnd, clearLine, effectiveEnd, moveBoundary, moveLine, nextOf, nudge, previousTimed, rippleShift, scopeWindow, SCOPE_TAIL_SPAN_MS, setEnd, setStart, unconfirmedIds, type EditMap } from "../src/renderer/syncEdit";

/** 1.0.43: the simulator's line-by-line sync edits keep the lesson order. */

const ids = ["l1", "l2", "l3", "l4"];
const base = (): EditMap => ({
  l1: { startMs: 1000, endMs: 2500 },
  l2: { startMs: 3000, endMs: null, source: "imported", confidence: 0.5 },
  l3: { startMs: 5000, endMs: 6000, source: "whisper", confidence: 0.9 },
  l4: { startMs: null, endMs: null },
});
const D = 10_000;

test("start: inside the neighbours; overlap with the previous end is cut back; the edit is the operator's own", () => {
  const moved = setStart(ids, base(), "l2", 2000, D);
  assert.ok(moved.ok);
  assert.deepEqual(moved.marks.l2, { startMs: 2000, endMs: null }, "label gone after a hand edit");
  assert.deepEqual(moved.marks.l1, { startMs: 1000, endMs: null }, "previous end cut back: it now ends where l2 starts");
  assert.equal(moved.trimmedPrevious, "l1");
  assert.deepEqual(setStart(ids, base(), "l2", 1050, D), { ok: false, error: "before-previous", limitMs: 1080 });
  assert.deepEqual(setStart(ids, base(), "l2", 4950, D), { ok: false, error: "after-next", limitMs: 4920 });
  assert.deepEqual(setStart(ids, base(), "l4", 10_000, D), { ok: false, error: "past-audio", limitMs: 9999 });
  const late = setStart(ids, base(), "l3", 6200, D);
  assert.ok(late.ok);
  assert.deepEqual(late.marks.l3, { startMs: 6200, endMs: null }, "an end no longer after the start goes (automatic end)");
  const untimedLast = setStart(ids, base(), "l4", 7000, D);
  assert.ok(untimedLast.ok, "an untimed line can be started (tap sync)");
});

test("end: needs a start, clamped to the next start and the audio end, never before the start", () => {
  assert.deepEqual(setEnd(ids, base(), "l4", 9000, D), { ok: false, error: "no-start" });
  const clamped = setEnd(ids, base(), "l2", 5600, D);
  assert.ok(clamped.ok && clamped.clamped);
  assert.deepEqual(clamped.marks.l2, { startMs: 3000, endMs: 5000 });
  assert.deepEqual(setEnd(ids, base(), "l2", 3010, D), { ok: false, error: "end-before-start", limitMs: 3080 });
});

test("nudge and move keep the length and the order", () => {
  const start = nudge(ids, base(), "l3", "start", -100, D);
  assert.ok(start.ok);
  assert.deepEqual(start.marks.l3, { startMs: 4900, endMs: 6000 });
  const autoEndNudge = nudge(ids, base(), "l2", "end", -200, D);
  assert.ok(autoEndNudge.ok);
  assert.deepEqual(autoEndNudge.marks.l2, { startMs: 3000, endMs: 4800 }, "an automatic end starts from the next start");
  assert.equal(effectiveEnd(ids, base(), "l2", D), 5000);
  assert.equal(effectiveEnd(ids, base(), "l1", D), 2500);
  const moved = moveLine(ids, base(), "l1", 300, D);
  assert.ok(moved.ok);
  assert.deepEqual(moved.marks.l1, { startMs: 1300, endMs: 2800 });
  assert.deepEqual(moveLine(ids, base(), "l1", 600, D), { ok: false, error: "after-next", limitMs: 3000 });
  assert.deepEqual(nudge(ids, base(), "l4", "start", 10, D), { ok: false, error: "no-start" });
});

test("ripple shift moves this and every later line, labels stay; limits are reported", () => {
  const later = rippleShift(ids, base(), "l2", 400, D);
  assert.ok(later.ok);
  assert.deepEqual(later.marks.l1, base().l1);
  assert.deepEqual(later.marks.l2, { startMs: 3400, endMs: null, source: "imported", confidence: 0.5 });
  assert.deepEqual(later.marks.l3, { startMs: 5400, endMs: 6400, source: "whisper", confidence: 0.9 });
  const earlier = rippleShift(ids, base(), "l2", -800, D);
  assert.ok(earlier.ok);
  assert.equal(earlier.trimmedPrevious, "l1", "the previous end that would overlap is cut back");
  assert.deepEqual(rippleShift(ids, base(), "l2", -2000, D), { ok: false, error: "before-previous", limitMs: -1920 });
  assert.deepEqual(rippleShift(ids, base(), "l2", 5000, D), { ok: false, error: "past-audio", limitMs: 4999 });
  assert.deepEqual(rippleShift(ids, base(), "l4", 100, D), { ok: false, error: "nothing-timed" });
});

test("auto end, clear, the review queue and navigation", () => {
  const auto = autoEnd(base(), "l1");
  assert.ok(auto.ok);
  assert.deepEqual(auto.marks.l1, { startMs: 1000, endMs: null });
  const cleared = clearLine(base(), "l3");
  assert.ok(cleared.ok);
  assert.deepEqual(cleared.marks.l3, { startMs: null, endMs: null });
  assert.deepEqual(unconfirmedIds(ids, base(), new Set()), ["l2", "l3"]);
  assert.deepEqual(unconfirmedIds(ids, base(), new Set(["l3"])), ["l2"]);
  assert.equal(nextOf(ids, ["l2", "l3"], "l2"), "l3");
  assert.equal(nextOf(ids, ["l2", "l3"], "l3"), "l2", "wraps around");
  assert.equal(nextOf(ids, ["l2", "l3"], "l2", -1), "l3");
  assert.equal(nextOf(ids, [], "l1"), null);
});

test("boundary: moving where one line ends and the next starts keeps the two together", () => {
  const touching: EditMap = { ...base(), l1: { startMs: 1000, endMs: 3000 } };
  const later = moveBoundary(ids, touching, "l2", 3200, D);
  assert.ok(later.ok);
  assert.deepEqual(later.marks.l1, { startMs: 1000, endMs: 3200 }, "a touching recorded end follows the boundary");
  assert.deepEqual(later.marks.l2, { startMs: 3200, endMs: null }, "the right line is hand-made now");
  const gap = moveBoundary(ids, base(), "l2", 3100, D);
  assert.ok(gap.ok);
  assert.deepEqual(gap.marks.l1, base().l1, "a recorded gap stays");
  const overlap = moveBoundary(ids, base(), "l2", 2000, D);
  assert.ok(overlap.ok);
  assert.deepEqual(overlap.marks.l1, { startMs: 1000, endMs: 2000 }, "an end that would overlap is cut to the boundary (not dropped)");
  const auto = moveBoundary(ids, base(), "l3", 4500, D);
  assert.ok(auto.ok);
  assert.deepEqual(auto.marks.l2, base().l2, "an automatic end follows by itself, the label stays");
  assert.deepEqual(auto.marks.l3, { startMs: 4500, endMs: 6000 });
  assert.deepEqual(moveBoundary(ids, base(), "l3", 5950, D), { ok: false, error: "after-next", limitMs: 5920 }, "never at / after the right line's own end");
  assert.deepEqual(moveBoundary(ids, base(), "l2", 1050, D), { ok: false, error: "before-previous", limitMs: 1080 });
  assert.equal(previousTimed(ids, base(), "l3"), "l2");
  assert.equal(previousTimed(ids, base(), "l1"), null);
});

test("the scope window stays a close-up: an automatic end at the audio tail is capped, never the whole rest", () => {
  const long = 60_000;
  const marks: EditMap = {
    l1: { startMs: 1000, endMs: 2500 },
    l2: { startMs: 3000, endMs: null },
    l3: { startMs: 5000, endMs: null },
    l4: { startMs: null, endMs: null },
  };
  // Recorded next end: previous start → next end ± pad (the designed window).
  const recorded: EditMap = { ...marks, l3: { startMs: 5000, endMs: 6000 } };
  assert.deepEqual(scopeWindow(ids, recorded, "l2", 0, D, 500), { fromMs: 500, toMs: 6500 });
  // The last timed line's automatic end would run to the audio tail (60 s):
  // the window caps it to a slice after the line instead of swallowing the rest.
  const tail = scopeWindow(ids, marks, "l3", 0, long, 500);
  assert.equal(tail.toMs, 5000 + SCOPE_TAIL_SPAN_MS + 500);
  assert.ok(tail.toMs < long, "the tail of the song stays out of the window");
  assert.equal(tail.fromMs, 2500, "the previous line's start still anchors the left edge");
  // Same cap through the next line (it is the last placed one, end automatic).
  const viaNext = scopeWindow(ids, marks, "l2", 0, long, 500);
  assert.equal(viaNext.toMs, 5000 + SCOPE_TAIL_SPAN_MS + 500);
  assert.ok(viaNext.toMs < long);
  // A recorded end at the real tail is content, not the fallthrough: no cap.
  const toEnd: EditMap = { ...marks, l3: { startMs: 5000, endMs: 59_000 } };
  assert.equal(scopeWindow(ids, toEnd, "l3", 0, long, 500).toMs, 59_500);
  // Nothing timed: the window hangs around the playhead.
  const empty: EditMap = { l1: { startMs: null, endMs: null }, l2: { startMs: null, endMs: null }, l3: { startMs: null, endMs: null }, l4: { startMs: null, endMs: null } };
  assert.deepEqual(scopeWindow(ids, empty, "l1", 2000, D, 500), { fromMs: 1500, toMs: 6500 });
});
