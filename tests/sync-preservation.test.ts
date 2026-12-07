/**
 * Sync preservation (1.0.27): timings belong to the sung/spoken text. Replacing
 * the JSON or editing the learning layer must never drop or scramble song,
 * story or ReeTalk timings — renumbered/inserted lines keep theirs, vanished
 * lines are parked and come back, and a wrong audio pick is reversible.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, MediaInfo, ReetalkDraft } from "../src/shared/types";
import { matchParked, planSyncCarry, syncTextKey } from "../src/shared/syncCarry";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile, replaceDraftFile } from "../src/main/import";
import { importAudio, importStoryAudio } from "../src/main/media";
import { getProjectDetail, parkedCounts, readStoryMarks, saveContent, saveMarks, saveMedia, saveStoryMarks, setReviewed } from "../src/main/projects";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-sync-keep-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
});
after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/* ------------------------------ pure planning ------------------------------ */

test("syncTextKey ignores case, punctuation and spacing", () => {
  assert.equal(syncTextKey("  I keep  hope, ALIVE! "), "i keep hope alive");
  assert.equal(syncTextKey("Don’t stop"), syncTextKey("don't stop"));
  assert.equal(syncTextKey("   "), "");
});

test("planSyncCarry: renumbered ids, an inserted first line and repeated choruses follow their text", () => {
  const previous = [
    { id: "line-1", text: "Hello" },
    { id: "line-2", text: "Oh oh" },
    { id: "line-3", text: "Goodbye" },
    { id: "line-4", text: "Oh oh" },
  ];
  const next = [
    { id: "line-1", text: "Intro words" },
    { id: "line-2", text: "Hello" },
    { id: "line-3", text: "Oh oh" },
    { id: "line-4", text: "Goodbye" },
    { id: "line-5", text: "Oh oh" },
  ];
  const plan = planSyncCarry(previous, next);
  assert.equal(plan.sources.get("line-2"), "line-1");
  assert.equal(plan.sources.get("line-3"), "line-2", "first chorus pairs with the first chorus");
  assert.equal(plan.sources.get("line-4"), "line-3");
  assert.equal(plan.sources.get("line-5"), "line-4", "second chorus pairs with the second chorus");
  assert.equal(plan.sources.has("line-1"), false, "the inserted line does not steal 'Hello''s timing");
  assert.deepEqual(plan.fresh, ["line-1"]);
  assert.deepEqual(plan.orphaned, []);
  assert.equal(plan.moved.length, 4);
  assert.deepEqual(plan.textChanged, []);
});

test("planSyncCarry: a typo fix keeps the timing (review again), a removed line is orphaned", () => {
  const plan = planSyncCarry(
    [
      { id: "a", text: "I keep hope alive" },
      { id: "b", text: "Teh night" },
      { id: "c", text: "Gone line" },
    ],
    [
      { id: "a", text: "I keep hope alive." },
      { id: "b", text: "The night" },
    ],
  );
  assert.equal(plan.sources.get("a"), "a");
  assert.equal(plan.sources.get("b"), "b");
  assert.deepEqual(plan.textChanged, ["a", "b"], "punctuation or typo edits need a new review");
  assert.deepEqual(plan.orphaned, ["c"]);
});

test("matchParked: same id + text first, then text in audio order", () => {
  const restored = matchParked(
    [
      { id: "n1", text: "Oh oh" },
      { id: "n2", text: "Hello" },
      { id: "n3", text: "Oh oh" },
    ],
    [
      { lineId: "old-9", textKey: "oh oh", startMs: 9000, endMs: null },
      { lineId: "old-2", textKey: "oh oh", startMs: 2000, endMs: null },
      { lineId: "n2", textKey: "hello", startMs: 1000, endMs: null },
    ],
  );
  assert.equal(restored.get("n2"), "n2");
  assert.equal(restored.get("n1"), "old-2");
  assert.equal(restored.get("n3"), "old-9");
});

/* --------------------------------- songs ---------------------------------- */

let songId = "";
let media: MediaInfo;
const startsOf = (projectId: string) =>
  Object.fromEntries(getProjectDetail(projectId).marks.filter((mark) => mark.startMs !== null).map((mark) => [mark.lineId, mark.startMs]));

const tokensFor = (text: string) => text.split(/\s+/).filter(Boolean).map((surface) => ({ surface, translationFa: "ف", translationEn: "e" }));

function writeDraft(name: string, content: unknown): string {
  const file = path.join(workspace, name);
  fs.writeFileSync(file, JSON.stringify(content, null, 2));
  return file;
}

test("song: a new JSON with renumbered ids, an inserted line and a new learning layer keeps every timing on its text", () => {
  songId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const imported = importAudio(songId, path.join(fixtures, "audio.wav"), null).media;
  media = imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 };
  saveMedia(songId, media, true);
  const content = getProjectDetail(songId).content as DraftContent;
  saveMarks(songId, [{ lineId: "line-1", startMs: 100, endMs: null }, { lineId: "line-2", startMs: 1500, endMs: 2500 }], media, content);
  setReviewed(songId, ["line-1", "line-2"], true);

  // The content agent regenerated the file: one line inserted at the top, ids renumbered
  // everywhere, translations/tokens and the learning sections rewritten.
  const next = JSON.parse(JSON.stringify(content).split('"line-2"').join('"l-3"').split('"line-1"').join('"l-2"')) as DraftContent;
  next.lyrics[0].translationFa = "یک قدم آرام (تازه)";
  next.lyrics[1].tokens = next.lyrics[1].tokens.map((token) => ({ ...token, translationEn: `${token.translationEn}!` }));
  next.vocabulary[0].translationFa = "معنی تازه";
  next.lyrics.unshift({ id: "l-1", text: "A brand new intro", translationFa: "مقدمه", translationEn: "Intro", tokens: tokensFor("A brand new intro") });
  const outcome = replaceDraftFile(songId, writeDraft("quiet-renumbered.rddraft.json", next));
  assert.deepEqual(startsOf(songId), { "l-2": 100, "l-3": 1500 }, "timings followed their text, the intro got none");
  assert.equal(outcome.timingsMoved, 2);
  assert.equal(outcome.added, 1, "only the really new line needs timing");
  assert.equal(outcome.removed, 0, "no timing was lost");
  assert.equal(outcome.changed, 0, "no sung text changed");
  const marks = getProjectDetail(songId).marks;
  assert.equal(marks.find((mark) => mark.lineId === "l-3")?.endMs, 2500, "end times travel too");
  assert.ok(marks.filter((mark) => mark.lineId !== "l-1").every((mark) => mark.reviewed), "token/translation edits keep the review");
});

test("song: a line missing from one JSON is parked and comes back with the next JSON", () => {
  const content = getProjectDetail(songId).content as DraftContent;
  saveMarks(songId, [{ lineId: "l-1", startMs: 40, endMs: null }], media, content);
  const shorter = structuredClone(content);
  shorter.lyrics = shorter.lyrics.filter((line) => line.id !== "l-1");
  const dropped = replaceDraftFile(songId, writeDraft("quiet-shorter.rddraft.json", shorter));
  assert.equal(dropped.timingsParked, 1);
  assert.deepEqual(startsOf(songId), { "l-2": 100, "l-3": 1500 });
  assert.equal(parkedCounts(songId).lyric, 1);

  // The line returns (even under yet another id): its timing is restored.
  const back = structuredClone(content);
  back.lyrics[0] = { ...back.lyrics[0], id: "intro" };
  const restored = replaceDraftFile(songId, writeDraft("quiet-back.rddraft.json", back));
  assert.equal(restored.timingsRestored, 1);
  assert.deepEqual(startsOf(songId), { intro: 40, "l-2": 100, "l-3": 1500 });
  assert.equal(parkedCounts(songId).lyric, 0);
});

test("song: editing in the studio (delete a line, undo) never loses its timing", () => {
  const content = getProjectDetail(songId).content as DraftContent;
  const without = structuredClone(content);
  without.lyrics = without.lyrics.filter((line) => line.id !== "intro");
  saveContent(songId, without);
  assert.equal(startsOf(songId).intro, undefined);
  saveContent(songId, content);
  assert.equal(startsOf(songId).intro, 40, "undo brings the timing back");
});

test("song: picking a wrong audio and then the right one again restores the timings", () => {
  const before = startsOf(songId);
  saveMedia(songId, { ...media, audioSha256: "f".repeat(64) }, true);
  assert.deepEqual(startsOf(songId), {}, "other audio: timings are not valid there");
  saveMedia(songId, media, true);
  assert.deepEqual(startsOf(songId), before, "the original audio brings every timing back");
});

/* --------------------------------- story ---------------------------------- */

test("story: renumbered story lines keep their narration timing; a dropped story returns with its timing", () => {
  const content = structuredClone(getProjectDetail(songId).content as DraftContent);
  const line = (id: string, text: string) => ({ id, text, translationFa: `ف ${id}`, translationEn: `e ${id}`, tokens: tokensFor(text) });
  content.story = {
    title: "Night walk",
    pages: [{ id: "page-1", lines: [line("s-1", "One quiet step."), line("s-2", "The night begins."), line("s-3", "The end.")] }],
  };
  saveContent(songId, content);
  let withStory = importStoryAudio(songId, path.join(fixtures, "audio.wav"), getProjectDetail(songId).media as MediaInfo);
  if ((withStory.storyAudioDurationMs ?? 0) <= 0) withStory = { ...withStory, storyAudioDurationMs: 4000 };
  saveMedia(songId, withStory, false);
  saveStoryMarks(songId, [
    { lineId: "s-1", startMs: 0, endMs: null },
    { lineId: "s-2", startMs: 1000, endMs: null },
    { lineId: "s-3", startMs: 2000, endMs: null },
  ]);

  const renumbered = structuredClone(content);
  renumbered.story!.pages = [
    { id: "page-1", lines: [line("story-1-1", "One quiet step."), line("story-1-2", "A new sentence."), line("story-1-3", "The night begins.")] },
    { id: "page-2", lines: [line("story-2-1", "The end.")] },
  ];
  const outcome = replaceDraftFile(songId, writeDraft("quiet-story.rddraft.json", renumbered));
  const starts = Object.fromEntries(readStoryMarks(songId).filter((mark) => mark.startMs !== null).map((mark) => [mark.lineId, mark.startMs]));
  assert.deepEqual(starts, { "story-1-1": 0, "story-1-3": 1000, "story-2-1": 2000 });
  assert.equal(outcome.story.moved, 3);
  assert.equal(outcome.story.needTiming, 1);

  // A JSON without the story parks everything; putting it back restores it.
  const noStory = structuredClone(renumbered);
  delete noStory.story;
  const parked = replaceDraftFile(songId, writeDraft("quiet-nostory.rddraft.json", noStory));
  assert.equal(parked.story.parked, 3);
  assert.equal(readStoryMarks(songId).length, 0);
  const back = replaceDraftFile(songId, writeDraft("quiet-story-back.rddraft.json", renumbered));
  assert.equal(back.story.restored, 3);
  assert.equal(readStoryMarks(songId).filter((mark) => mark.startMs !== null).length, 3);

  // Another narration and back: the story timings return too.
  saveMedia(songId, { ...withStory, storyAudioSha256: "c".repeat(64) }, false);
  assert.equal(readStoryMarks(songId).length, 0);
  saveMedia(songId, withStory, false);
  assert.equal(readStoryMarks(songId).filter((mark) => mark.startMs !== null).length, 3);
});

/* -------------------------------- ReeTalk --------------------------------- */

test("ReeTalk: renumbered turns and a rewritten learning layer keep every turn timing", () => {
  const source = path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json");
  const copy = path.join(workspace, "dialogue.json");
  fs.copyFileSync(source, copy);
  const projectId = importDraftFile(copy).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null).media;
  const audio = imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 };
  saveMedia(projectId, audio, true);
  const content = getProjectDetail(projectId).content as ReetalkDraft;
  saveMarks(projectId, content.turns.map((turn, index) => ({ lineId: turn.id, startMs: index * 300, endMs: null })), audio, content);
  const before = content.turns.map((turn, index) => [turn.text, index * 300] as const);

  // Renumber every turn id (and every reference to it) and edit a word card.
  let raw = JSON.stringify(content);
  content.turns.forEach((turn, index) => {
    raw = raw.split(`"${turn.id}"`).join(`"renamed-${index + 1}"`);
  });
  const next = JSON.parse(raw) as ReetalkDraft;
  next.learning.words[0].meaning.fa = "معنی تازه";
  const outcome = replaceDraftFile(projectId, writeDraft("dialogue-renumbered.json", next));
  assert.equal(outcome.timingsMoved, content.turns.length);
  assert.equal(outcome.removed, 0);
  const marks = getProjectDetail(projectId).marks;
  const after = next.turns.map((turn) => [turn.text, marks.find((mark) => mark.lineId === turn.id)?.startMs] as const);
  assert.deepEqual(after, before, "every turn kept the timing of its own text");
});
