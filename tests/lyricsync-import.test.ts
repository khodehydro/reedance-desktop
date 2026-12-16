import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, RightsChecklist } from "../src/shared/types";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile, loadLyricSyncFor, parseDraftFile, replaceDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { getProjectDetail, loadProject, readMarks, readMedia, readProjectContent, saveMarks, saveMedia, setReviewed } from "../src/main/projects";
import { assembleLesson } from "../src/main/lesson";
import { validateDraftStructure, validateLessonStructure } from "../src/main/validation";

/**
 * 1.0.41: the content agent puts suggested timings on the lines of the song
 * draft itself (`lyrics[].sync`). The studio takes them out on import, puts
 * them on the timeline labelled "imported" and unconfirmed, and never lets
 * them reach the project content, lesson.json or the pack.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const demo = path.join(fixtures, "lyricsync", "lyric-sync-demo.rddraft.json");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-lyricsync-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "fixture",
  notes: "",
  audioCredit: "fixture",
  coverCredit: "",
};

type Line = DraftContent["lyrics"][number] & { sync?: Record<string, unknown> };
type Synced = Omit<DraftContent, "lyrics"> & { lyrics: Line[] };

const timing = (projectId: string) =>
  Object.fromEntries(
    readMarks(projectId)
      .filter((mark) => mark.startMs !== null)
      .map((mark) => [mark.lineId, { startMs: mark.startMs, endMs: mark.endMs, source: mark.source ?? null, confidence: mark.confidence ?? null }]),
  );

const demoDraft = (): Synced => JSON.parse(fs.readFileSync(demo, "utf8")) as Synced;

/** Write a (changed) copy of the synced demo draft; `songId` gives it its own project. */
function draftCopy(name: string, change: (draft: Synced) => void = () => undefined, songId?: string): string {
  const draft = demoDraft();
  if (songId) draft.songId = songId;
  change(draft);
  const file = path.join(workspace, name, `${draft.songId}.rddraft.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(draft, null, 2)}\n`);
  return file;
}

/** The demo with a spoken intro first: every line id shifts by one. */
function withIntro(draft: Synced, introSync?: Record<string, unknown>): void {
  const intro: Line = { ...draft.lyrics[0], id: "line-1", text: "Hey.", tokens: [{ surface: "Hey.", translationFa: "هی", translationEn: "hey" }] };
  delete intro.sync;
  if (introSync) intro.sync = introSync;
  draft.lyrics = [intro, ...draft.lyrics.map((line, index) => ({ ...line, id: `line-${index + 2}` }))];
}

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

let projectId = "";

test("the synced fixture passes the draft schema; the timings never enter the project content", () => {
  assert.deepEqual(validateDraftStructure(demoDraft()), [], "lyrics[].sync is part of the draft contract");
  const parsed = parseDraftFile(demo);
  assert.equal(parsed.kind, "song");
  if (parsed.kind !== "song") return;
  assert.equal(parsed.sync?.lines.length, 5);
  assert.equal(parsed.sync?.untimed, 2);
  assert.ok(parsed.draft.lyrics.every((line) => !("sync" in line)), "parse hands out the content without sync");
});

test("import: the timings on the lines land labelled, unconfirmed, with their confidence", () => {
  const outcome = importDraftFile(demo);
  projectId = outcome.projectId;
  assert.ok(outcome.lyricSync, "the report is part of the import outcome");
  assert.equal(outcome.lyricSync.fileName, "lyric-sync-demo.rddraft.json");
  assert.equal(outcome.lyricSync.rejected, null);
  assert.equal(outcome.lyricSync.applied, 5);
  assert.equal(outcome.lyricSync.lowConfidence, 1);
  assert.equal(outcome.lyricSync.unmatched, 2, "line-4 and line-7 came without a timing");
  assert.equal(outcome.lyricSync.lineCount, 7);
  const marks = timing(projectId);
  assert.deepEqual(Object.keys(marks).sort(), ["line-1", "line-2", "line-3", "line-5", "line-6"]);
  assert.deepEqual(marks["line-1"], { startMs: 1480, endMs: 2960, source: "imported", confidence: 0.98 });
  assert.equal(marks["line-3"].endMs, null, "no end = until the next line");
  assert.equal(marks["line-5"].confidence, 0.42);
  const detail = getProjectDetail(projectId);
  assert.ok(detail.marks.every((mark) => !mark.reviewed), "imported timings are never reviewed on arrival");
  assert.equal(detail.summary.timedCount, 5);
  const stored = readProjectContent(loadProject(projectId)) as Synced;
  assert.ok(stored.lyrics.every((line) => !("sync" in line)), "the project content holds no sync");
  assert.match(fs.readFileSync(loadProject(projectId).raw_json_path!, "utf8"), /"sync"/, "the raw snapshot keeps the delivered bytes");
});

test("import: a draft without timings is exactly as before", () => {
  const outcome = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  assert.equal(outcome.lyricSync, undefined);
  assert.equal(readMarks(outcome.projectId).filter((mark) => mark.startMs !== null).length, 0);
});

test("the draft rules stay strict: sync only on lyric lines, only its own keys, no flat startMs", () => {
  const refused = (name: string, change: (draft: Synced) => void, pattern: RegExp) =>
    assert.throws(() => importDraftFile(draftCopy(name, change, `refused-${name}`)), pattern, name);
  refused("negative", (draft) => (draft.lyrics[0].sync = { startMs: -5 }), /schema validation/);
  refused("decimal", (draft) => (draft.lyrics[0].sync = { startMs: 1.5 }), /schema validation/);
  refused("text-ms", (draft) => (draft.lyrics[0].sync = { startMs: "1480" }), /schema validation/);
  refused("extra-key", (draft) => (draft.lyrics[0].sync = { startMs: 1, provider: "x" }), /schema validation/);
  refused("brand", (draft) => (draft.lyrics[0].sync = { startMs: 1, source: "Musixmatch API" }), /schema validation/);
  refused("confidence", (draft) => (draft.lyrics[0].sync = { startMs: 1, confidence: 1.5 }), /schema validation/);
  refused("flat", (draft) => Object.assign(draft.lyrics[0], { startMs: 1480 }), /only Windows may add/);
  refused("elsewhere", (draft) => Object.assign(draft, { sync: { startMs: 1 } }), /only Windows may add|schema validation/);
  refused("in-sync-media", (draft) => (draft.lyrics[0].sync = { startMs: 1, media: {} }), /schema validation/);
  assert.throws(() => importDraftFile(path.join(workspace, "Rare.lyricsync.json")), /lyrics\[\]\.sync/);
});

test("import: impossible single timings are left out and reported, the rest still lands", () => {
  const outcome = importDraftFile(
    draftCopy(
      "bad-lines",
      (draft) => {
        draft.lyrics[1].sync = { startMs: 3850, endMs: 3000 }; // end before start
        draft.lyrics[2].sync = { startMs: 500 }; // before line-1: out of order
      },
      "bad-lines-sync",
    ),
  );
  assert.equal(outcome.lyricSync?.applied, 3);
  assert.deepEqual(outcome.lyricSync?.skippedReasons, { "end-before-start": 1, "out-of-order": 1 });
});

test("the lesson and the pack get startMs/endMs only — never the label, the confidence or sync", () => {
  const { media } = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  saveMedia(projectId, { ...media, durationMs: Math.max(media.durationMs, 30_000) }, true);
  const content = getProjectDetail(projectId).content as DraftContent;
  // Time the two remaining lines by hand so the lesson can be built.
  saveMarks(projectId, [{ lineId: "line-4", startMs: 12_000, endMs: null }, { lineId: "line-7", startMs: 20_000, endMs: null }], readMedia(projectId)!.media, content);
  const lesson = assembleLesson({ access: "free", content, marks: readMarks(projectId), media: readMedia(projectId)!.media, rights });
  assert.deepEqual(validateLessonStructure(lesson), []);
  const json = JSON.stringify(lesson);
  assert.ok(!/"sync"|"source"\s*:\s*"imported"|confidence|provider-a/.test(json), "no sync metadata in lesson.json");
  assert.equal(lesson.lyrics[0].startMs, 1480);
  assert.equal(timing(projectId)["line-4"].source, "manual", "a timing made by hand is labelled manual");
});

test("editing an imported line by hand makes it manual; the same times with another label keep the review", () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const media = readMedia(projectId)!.media;
  saveMarks(projectId, [{ lineId: "line-2", startMs: 3900, endMs: 7430 }], media, content);
  assert.deepEqual(timing(projectId)["line-2"], { startMs: 3900, endMs: 7430, source: "manual", confidence: null });

  setReviewed(projectId, ["line-1"], true);
  saveMarks(projectId, [{ lineId: "line-1", startMs: 1480, endMs: 2960, source: "whisper", confidence: 0.7 }], media, content);
  const line1 = getProjectDetail(projectId).marks.find((mark) => mark.lineId === "line-1")!;
  assert.equal(line1.source, "whisper");
  assert.ok(line1.reviewed, "only the label changed: the review stays");
  saveMarks(projectId, [{ lineId: "line-1", startMs: 1480, endMs: 2960, source: "imported", confidence: 0.98 }], media, content);
});

test("replace JSON without timings: imported timings follow their text (renumbered ids) and keep label + confidence", () => {
  const replacing = draftCopy("replace", (draft) => {
    withIntro(draft);
    for (const line of draft.lyrics) delete line.sync;
  });
  const before = timing(projectId);
  const outcome = replaceDraftFile(projectId, replacing);
  assert.equal(outcome.lyricSync, undefined, "no timings in this JSON");
  const after = timing(projectId);
  assert.deepEqual(after["line-2"], before["line-1"], "old line-1 → new line-2, still imported (0.98)");
  assert.deepEqual(after["line-6"], before["line-5"], "old line-5 → new line-6, still imported and low (0.42)");
  assert.equal(after["line-1"], undefined, "the new intro has no timing");
});

test("replace JSON with timings: fills only what has no timing, never overwrites the operator", () => {
  const replacing = draftCopy("replace-2", (draft) => withIntro(draft, { startMs: 300, endMs: 900, confidence: 0.8, source: "provider-c" }));
  const before = timing(projectId);
  const outcome = replaceDraftFile(projectId, replacing);
  assert.equal(outcome.lyricSync?.rejected, null);
  const after = timing(projectId);
  assert.deepEqual(after["line-1"], { startMs: 300, endMs: 900, source: "imported", confidence: 0.8 }, "the new intro got its timing");
  assert.deepEqual(after["line-3"], before["line-3"], "the hand-made line (now line-3) is untouched");
  assert.equal(after["line-5"].source, "manual", "the other hand-made line (now line-5) is untouched");
  assert.ok((outcome.lyricSync?.skippedReasons["kept-existing"] ?? 0) >= 2);
  assert.equal(outcome.detail.marks.find((mark) => mark.lineId === "line-1")?.source, "imported", "the returned detail already shows it");
  assert.ok((readProjectContent(loadProject(projectId)) as Synced).lyrics.every((line) => !("sync" in line)));
});

test("a new audio parks the imported timings with their label; the old audio brings them back", () => {
  const before = timing(projectId);
  const other = path.join(workspace, "other.wav");
  const bytes = fs.readFileSync(path.join(fixtures, "audio.wav"));
  bytes[bytes.length - 2] ^= 0x33;
  fs.writeFileSync(other, bytes);
  const first = readMedia(projectId)!.media;
  const { media: second } = importAudio(projectId, other, first);
  saveMedia(projectId, { ...second, durationMs: 30_000 }, true);
  assert.deepEqual(timing(projectId), {});
  const { media: back } = importAudio(projectId, path.join(fixtures, "audio.wav"), readMedia(projectId)!.media);
  saveMedia(projectId, { ...back, durationMs: first.durationMs }, true);
  assert.deepEqual(timing(projectId), before);
});

test("timeline button: a synced JSON is checked against the song (by text), nothing is written, the content stays", () => {
  const before = timing(projectId);
  const contentBefore = JSON.stringify(readProjectContent(loadProject(projectId)));
  const loaded = loadLyricSyncFor(projectId, demo);
  assert.equal(loaded.fileName, "lyric-sync-demo.rddraft.json");
  assert.equal(loaded.plan.rejected, null);
  assert.ok(loaded.plan.relocated >= 4, "the project's ids moved: the timings follow the text");
  assert.deepEqual(timing(projectId), before);
  assert.equal(JSON.stringify(readProjectContent(loadProject(projectId))), contentBefore, "picking a JSON here never replaces the content");
  assert.throws(() => loadLyricSyncFor(projectId, path.join(fixtures, "quiet-step.rddraft.json")), /no timings/);
  const other = loadLyricSyncFor(projectId, draftCopy("other-song", () => undefined, "another-song"));
  assert.match(other.plan.rejected ?? "", /for "another-song"/);
});
