import assert from "node:assert/strict";
import test from "node:test";
import { changedMediaSlots, claimTimelineUndo, contentHistoryTakes, mediaFilesOf, restorableMediaStep, timelineOwnsUndo, undoKeyOf, UndoHistory } from "../src/renderer/undoHistory";
import type { MediaInfo } from "../src/shared/types";

test("undo history: steps, grouping of quick edits, redo cleared by a new edit, tab memory", () => {
  const history = new UndoHistory<string, string>(150, 1000);
  assert.equal(history.undo("a"), null, "nothing to undo at first");

  // Typing "a" → "ab" → "abc" quickly in one tab is one step.
  history.record("", "lyrics", 0);
  history.record("a", "lyrics", 300);
  history.record("ab", "lyrics", 600);
  assert.equal(history.undoCount, 1);
  // A pause starts a new step.
  history.record("abc", "lyrics", 2000);
  assert.equal(history.undoCount, 2);
  // So does another tab, even right away.
  history.record("abcd", "quiz", 2100);
  assert.equal(history.undoCount, 3);
  assert.equal(history.nextUndoMeta, "quiz");

  let entry = history.undo("abcde");
  assert.deepEqual(entry, { state: "abcd", meta: "quiz" });
  assert.equal(history.redoCount, 1);
  assert.equal(history.nextRedoMeta, "quiz", "redo returns to the tab of the change");
  entry = history.undo("abcd");
  assert.deepEqual(entry, { state: "abc", meta: "lyrics" });
  entry = history.redo("abc");
  assert.deepEqual(entry, { state: "abcd", meta: "lyrics" });
  assert.equal(history.redoCount, 1);

  // A new edit after undo drops the redo branch.
  history.record("abcd", "lyrics", 9000);
  assert.equal(history.redoCount, 0);
  assert.equal(history.redo("x"), null);
});

test("undo history: a focus change splits typing; undo/redo never merge with the next edit; limit", () => {
  const history = new UndoHistory<number, string>(3, 1000);
  history.record(0, "t", 0);
  history.breakMerge();
  history.record(1, "t", 100);
  assert.equal(history.undoCount, 2, "focus moved: a second step");
  history.undo(2);
  history.record(1, "t", 150);
  assert.equal(history.undoCount, 2, "the edit after an undo is its own step");
  for (let index = 0; index < 10; index += 1) {
    history.breakMerge();
    history.record(index, "t", 200 + index);
  }
  assert.equal(history.undoCount, 3, "only the last `limit` steps are kept");
  history.clear();
  assert.equal(history.undoCount + history.redoCount, 0);
});

test("undo keys: Ctrl/⌘+Z undo, Ctrl+Shift+Z and Ctrl+Y redo, any layout", () => {
  const key = (init: Partial<KeyboardEvent>) => undoKeyOf({ key: "", code: "", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init });
  assert.equal(key({ key: "z", code: "KeyZ", ctrlKey: true }), "undo");
  assert.equal(key({ key: "Z", code: "KeyZ", ctrlKey: true, shiftKey: true }), "redo");
  assert.equal(key({ key: "y", code: "KeyY", ctrlKey: true }), "redo");
  assert.equal(key({ key: "z", code: "KeyZ", metaKey: true }), "undo");
  assert.equal(key({ key: "ظ", code: "KeyZ", ctrlKey: true }), "undo", "Persian keyboard layout");
  assert.equal(key({ key: "z", code: "KeyZ" }), null);
  assert.equal(key({ key: "z", code: "KeyZ", ctrlKey: true, altKey: true }), null);
  assert.equal(key({ key: "s", code: "KeyS", ctrlKey: true }), null);
});

test("Ctrl+Z routing: content fields, dialogs, timeline areas", () => {
  const element = (tagName: string, inside: string | null = null) => ({
    tagName,
    isContentEditable: false,
    closest: (selector: string) => (inside && selector.split(",").map((part) => part.trim()).includes(inside) ? {} : null),
  });
  assert.ok(contentHistoryTakes(element("TEXTAREA")), "a content text field");
  assert.ok(contentHistoryTakes(element("BODY")), "the page, no timeline on screen");
  assert.ok(!contentHistoryTakes(element("INPUT", ".modal-backdrop")), "dialog fields keep their own undo");
  assert.ok(!contentHistoryTakes(element("INPUT", "[data-native-undo]")), "timeline time fields / export settings keep their own undo");
  const release = claimTimelineUndo();
  assert.ok(timelineOwnsUndo());
  assert.ok(!contentHistoryTakes(element("BODY")), "with a timeline on screen, Ctrl+Z on the page undoes timings");
  assert.ok(contentHistoryTakes(element("TEXTAREA")), "but inside a story text field it still undoes the text");
  release();
  release();
  assert.ok(!timelineOwnsUndo(), "releasing twice is harmless");
});

test("media steps: never merged, peek before an async restore, discard when the file is gone", () => {
  const history = new UndoHistory<string, string>(150, 1000);
  history.record("a", "overview", 0);
  history.record("b", "overview", 10, false);
  history.record("c", "overview", 20);
  assert.equal(history.undoCount, 3, "a media step stays apart from the edits around it");
  assert.deepEqual(history.peekUndo(), { state: "c", meta: "overview" });
  assert.equal(history.undoCount, 3, "peeking takes nothing");
  history.discardUndo();
  assert.deepEqual(history.peekUndo(), { state: "b", meta: "overview" });
  history.undo("now");
  assert.deepEqual(history.peekRedo(), { state: "now", meta: "overview" });
  history.discardRedo();
  assert.equal(history.redoCount, 0);
});

test("media files: which slots changed, and which steps can be restored", () => {
  const base = { audioSha256: "a".repeat(64), extension: "mp3" } as MediaInfo;
  const withCover = { ...base, coverSha256: "c".repeat(64), coverExtension: "png" } as MediaInfo;
  const withStory = { ...withCover, storyAudioSha256: "d".repeat(64), storyAudioExtension: "wav" } as MediaInfo;
  const otherAudio = { ...withStory, audioSha256: "b".repeat(64), extension: "wav", durationMs: 5 } as MediaInfo;
  assert.deepEqual(changedMediaSlots(mediaFilesOf(base), mediaFilesOf(withCover)), ["cover"]);
  assert.deepEqual(changedMediaSlots(mediaFilesOf(withCover), mediaFilesOf(withStory)), ["story"]);
  assert.deepEqual(changedMediaSlots(mediaFilesOf(otherAudio), mediaFilesOf(base)), ["audio", "cover", "story"], "audio first: the others need it");
  assert.deepEqual(changedMediaSlots(mediaFilesOf(withStory), mediaFilesOf({ ...withStory, durationMs: 999 })), [], "a re-measured duration is no change");
  assert.ok(restorableMediaStep(mediaFilesOf(base), mediaFilesOf(withCover)));
  assert.ok(!restorableMediaStep(mediaFilesOf(null), mediaFilesOf(base)), "the very first audio has nothing to go back to");
  assert.ok(!restorableMediaStep(mediaFilesOf(base), mediaFilesOf(base)));
});
