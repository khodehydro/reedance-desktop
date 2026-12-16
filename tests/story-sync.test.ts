/**
 * Story narration sync (Studio 1.0.15): every published story line is timed
 * against `media.storyAudio`, exported as `startMs`/`endMs`, gated before
 * export and dropped when the narration or the line goes away.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, LyricMark, MediaInfo, RightsChecklist, StoryMark } from "../src/shared/types";
import { checkStorySync, resolveStoryTimings, storyTimingLines } from "../src/shared/storyTiming";
import { assembleLesson } from "../src/main/lesson";
import { validateLessonSemantics, validateLessonStructure, validateStoryTiming } from "../src/main/validation";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio, importStoryAudio } from "../src/main/media";
import {
  distributeStoryMarks,
  getProjectDetail,
  readStoryMarks,
  saveContent,
  saveMedia,
  saveStoryMarks,
  timelineHash,
} from "../src/main/projects";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const draft = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-story-sync-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "demo-licence-2026-01",
  notes: "",
  audioCredit: "Silent fixture audio",
  coverCredit: "",
};

/** A three-page story: blank lines are not published, page 2 holds 14 lines (> the 12-line lesson page). */
function storyDraft(): DraftContent {
  const copy = JSON.parse(JSON.stringify(draft)) as DraftContent;
  const line = (id: string, text: string) => ({ id, text, translationFa: `ف ${id}`, translationEn: `e ${id}`, tokens: [] });
  copy.story = {
    title: "Night walk",
    pages: [
      { id: "page-1", lines: [line("story-1-1", "One quiet step."), line("story-1-2", "   "), line("story-1-3", "The night begins.")] },
      { id: "page-2", lines: Array.from({ length: 14 }, (_, index) => line(`story-2-${index + 1}`, `Line ${index + 1} of page two.`)) },
      { id: "page-3", lines: [line("story-3-1", "The end.")] },
    ],
  };
  return copy;
}

const lyricMarks = (content: DraftContent): LyricMark[] =>
  content.lyrics.map((line, index) => ({ lineId: line.id, startMs: index * 500, endMs: null, reviewed: false, reviewedAudioSha: null }));

const fakeMedia = (storyDurationMs: number | null): MediaInfo => ({
  audioPath: "/tmp/audio.wav",
  audioFileName: "audio.wav",
  audioSha256: "a".repeat(64),
  mimeType: "audio/wav",
  extension: "wav",
  durationMs: 4000,
  bytes: 100,
  importedAt: "2026-11-25T00:00:00.000Z",
  sourceName: "audio.wav",
  ...(storyDurationMs === null
    ? {}
    : {
        storyAudioPath: "/tmp/story.mp3",
        storyAudioFileName: "story.mp3",
        storyAudioSha256: "b".repeat(64),
        storyAudioMimeType: "audio/mpeg",
        storyAudioExtension: "mp3" as const,
        storyAudioDurationMs: storyDurationMs,
        storyAudioBytes: 100,
      }),
});

const spread = (content: DraftContent, durationMs: number): StoryMark[] => {
  const lines = storyTimingLines(content);
  const step = Math.floor(durationMs / lines.length);
  return lines.map((line, index) => ({ lineId: line.id, startMs: index * step, endMs: null, audioSha: "b".repeat(64) }));
};

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("only non-blank story lines are timed, in page then line order", () => {
  const lines = storyTimingLines(storyDraft());
  assert.equal(lines.length, 17);
  assert.deepEqual(lines.slice(0, 3).map((line) => line.id), ["story-1-1", "story-1-3", "story-2-1"]);
  assert.equal(lines[2].pageIndex, 1);
  assert.equal(lines.at(-1)?.id, "story-3-1");
});

test("the story gate needs every line timed, ascending, inside the narration and without overlaps", () => {
  const content = storyDraft();
  const marks = spread(content, 32_000);
  assert.equal(checkStorySync(content, marks, 32_000).ok, true);
  assert.equal(checkStorySync(content, marks.slice(1), 32_000).ok, false, "a missing line blocks");
  assert.equal(checkStorySync(content, marks, 0).ok, false, "an unknown duration blocks");
  const swapped = marks.map((mark, index) => (index === 1 ? { ...mark, startMs: 0 } : mark));
  assert.equal(checkStorySync(content, swapped, 32_000).ascending, false);
  const overlap = marks.map((mark, index) => (index === 0 ? { ...mark, endMs: (marks[1].startMs as number) + 1 } : mark));
  assert.equal(checkStorySync(content, overlap, 32_000).endsSane, false);
  const outside = marks.map((mark, index) => (index === marks.length - 1 ? { ...mark, startMs: 40_000 } : mark));
  assert.equal(checkStorySync(content, outside, 32_000).withinAudio, false);
  const duplicated = storyDraft();
  duplicated.story!.pages[2].lines[0].id = "story-1-1";
  assert.deepEqual(checkStorySync(duplicated, marks, 32_000).duplicates, ["story-1-1"]);
});

test("assembleLesson writes startMs/endMs on every story line and splits long pages", () => {
  const content = storyDraft();
  const media = fakeMedia(32_000);
  const marks = spread(content, 32_000);
  marks[0] = { ...marks[0], endMs: 1500 }; // a recorded end (silence after the line) is kept
  const lesson = assembleLesson({ access: "free", content, marks: lyricMarks(content), storyMarks: marks, media, rights });
  const pages = lesson.story!.pages;
  assert.deepEqual(pages.map((page) => page.lines.length), [2, 12, 2, 1], "a 14-line draft page becomes 12 + 2");
  const lines = pages.flatMap((page) => page.lines);
  assert.equal(lines.length, 17);
  assert.equal(lines[0].startMs, 0);
  assert.equal(lines[0].endMs, 1500, "recorded end kept");
  assert.equal(lines[1].endMs, lines[2].startMs, "missing end = next line's start");
  assert.equal(lines.at(-1)?.endMs, 32_000, "the last line ends with the narration");
  assert.deepEqual(validateLessonStructure(lesson), [], "lesson.schema.json accepts story timing");
  assert.deepEqual(validateStoryTiming(lesson), []);
  assert.deepEqual(
    validateLessonSemantics(lesson, media.durationMs, media.audioSha256).filter((issue) => issue.severity === "error"),
    [],
  );
});

test("without a story audio no story line carries a time; with one, a missing time fails the export", () => {
  const content = storyDraft();
  const plain = assembleLesson({ access: "free", content, marks: lyricMarks(content), storyMarks: spread(content, 32_000), media: fakeMedia(null), rights });
  assert.ok(plain.story!.pages.flatMap((page) => page.lines).every((line) => line.startMs === undefined && line.endMs === undefined));
  assert.throws(
    () => assembleLesson({ access: "free", content, marks: lyricMarks(content), storyMarks: spread(content, 32_000).slice(2), media: fakeMedia(32_000), rights }),
    /story line "story-1-1" has no start time/,
  );
});

test("lesson validation enforces the all-or-nothing story timing contract", () => {
  const content = storyDraft();
  const lesson = assembleLesson({ access: "free", content, marks: lyricMarks(content), storyMarks: spread(content, 32_000), media: fakeMedia(32_000), rights });
  const withoutAudio = JSON.parse(JSON.stringify(lesson)) as typeof lesson;
  delete withoutAudio.media.storyAudio;
  assert.match(validateStoryTiming(withoutAudio)[0]?.message ?? "", /needs media.storyAudio/);
  const missing = JSON.parse(JSON.stringify(lesson)) as typeof lesson;
  delete missing.story!.pages[1].lines[3].startMs;
  assert.ok(validateStoryTiming(missing).some((issue) => /needs startMs and endMs/.test(issue.message)));
  const overlap = JSON.parse(JSON.stringify(lesson)) as typeof lesson;
  overlap.story!.pages[0].lines[0].endMs = (overlap.story!.pages[0].lines[1].startMs as number) + 5;
  assert.ok(validateStoryTiming(overlap).some((issue) => /overlaps the next story line/.test(issue.message)));
  const past = JSON.parse(JSON.stringify(lesson)) as typeof lesson;
  past.story!.pages[3].lines[0].endMs = 40_000;
  assert.ok(validateStoryTiming(past).some((issue) => /past the 32000 ms story audio/.test(issue.message)));
  const disorder = JSON.parse(JSON.stringify(lesson)) as typeof lesson;
  disorder.story!.pages[1].lines[0].startMs = 0;
  assert.ok(validateStoryTiming(disorder).some((issue) => /strictly increase/.test(issue.message)));
});

test("resolveStoryTimings mirrors the export rule for the simulator", () => {
  const content = storyDraft();
  const timings = resolveStoryTimings(content, spread(content, 32_000), 32_000);
  assert.equal(timings.length, 17);
  assert.equal(timings.at(-1)?.endSource, "duration");
});

test("the timeline hash is unchanged without story timing (old approvals stay valid)", () => {
  const marks = lyricMarks(draft);
  assert.equal(timelineHash(marks), timelineHash(marks, []));
  assert.equal(timelineHash(marks), timelineHash(marks, [{ lineId: "x", startMs: null, endMs: null, audioSha: null }]));
  assert.notEqual(timelineHash(marks), timelineHash(marks, [{ lineId: "x", startMs: 10, endMs: null, audioSha: null }]));
});

test("story marks are stored per story audio, validated, and dropped when the narration or the line goes away", () => {
  const { projectId } = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null).media;
  let media: MediaInfo = imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 };
  saveMedia(projectId, media, true);
  saveContent(projectId, storyDraft());
  const ids = storyTimingLines(storyDraft()).map((line) => line.id);

  assert.throws(() => saveStoryMarks(projectId, [{ lineId: ids[0], startMs: 0, endMs: null }]), /add the story audio/);
  assert.equal(getProjectDetail(projectId).preflight.gates.find((gate) => gate.key === "story-timed")?.ok, true, "no story audio, nothing to sync");

  media = importStoryAudio(projectId, path.join(fixtures, "audio.wav"), media);
  if ((media.storyAudioDurationMs ?? 0) <= 0) media = { ...media, storyAudioDurationMs: 4000 };
  saveMedia(projectId, media, false);
  const duration = media.storyAudioDurationMs as number;
  assert.equal(getProjectDetail(projectId).preflight.gates.find((gate) => gate.key === "story-timed")?.ok, false, "story audio added: sync required");

  assert.throws(() => saveStoryMarks(projectId, [{ lineId: "story-9-9", startMs: 0, endMs: null }]), /unknown story line/);
  assert.throws(() => saveStoryMarks(projectId, [{ lineId: "story-1-2", startMs: 0, endMs: null }]), /unknown story line/, "a blank line is not published, so not timed");
  assert.throws(() => saveStoryMarks(projectId, [{ lineId: ids[0], startMs: duration, endMs: null }]), /outside the story audio/);
  assert.throws(() => saveStoryMarks(projectId, [{ lineId: ids[0], startMs: 10, endMs: 5 }]), /must be after startMs/);

  const detail = distributeStoryMarks(projectId);
  assert.equal(detail.storyMarks.length, ids.length);
  assert.equal(detail.preflight.gates.find((gate) => gate.key === "story-timed")?.ok, true);
  assert.notEqual(detail.preflight.timelineHash, timelineHash(detail.marks), "story timing is part of the approval hash");

  // Re-saving the same narration keeps the marks.
  saveMedia(projectId, media, false);
  assert.equal(readStoryMarks(projectId).length, ids.length);

  // Replacing the song audio keeps the narration and its story sync.
  const song = importAudio(projectId, path.join(fixtures, "audio.wav"), media).media;
  assert.equal(song.storyAudioSha256, media.storyAudioSha256, "the song re-import keeps the story audio");
  saveMedia(projectId, { ...song, durationMs: song.durationMs > 0 ? song.durationMs : 4000 }, true);
  assert.equal(readStoryMarks(projectId).length, ids.length);

  // Removing a story line drops only its mark.
  const shorter = storyDraft();
  shorter.story!.pages[2].lines = [];
  shorter.story!.pages = shorter.story!.pages.filter((page) => page.lines.length > 0);
  saveContent(projectId, shorter);
  assert.equal(readStoryMarks(projectId).length, ids.length - 1);
  assert.ok(!readStoryMarks(projectId).some((mark) => mark.lineId === "story-3-1"));

  // Another narration invalidates every story mark.
  saveMedia(projectId, { ...media, storyAudioSha256: "c".repeat(64) }, false);
  assert.equal(readStoryMarks(projectId).length, 0);
  assert.equal(getProjectDetail(projectId).preflight.gates.find((gate) => gate.key === "story-timed")?.ok, false);
});
