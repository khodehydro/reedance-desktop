import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, RightsChecklist } from "../src/shared/types";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile, loadLyricSyncFor, replaceDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { getProjectDetail, readMarks, readMedia, saveMarks, saveMedia, setReviewed } from "../src/main/projects";
import { assembleLesson } from "../src/main/lesson";
import { validateLessonStructure } from "../src/main/validation";

/**
 * 1.0.40: a `<stem>.lyricsync.json` next to a draft puts imported, labelled,
 * unconfirmed timings on the song — without changing the draft rules, the
 * lesson or the pack.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const demoDir = path.join(fixtures, "lyricsync");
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

const timing = (projectId: string) =>
  Object.fromEntries(
    readMarks(projectId)
      .filter((mark) => mark.startMs !== null)
      .map((mark) => [mark.lineId, { startMs: mark.startMs, endMs: mark.endMs, source: mark.source ?? null, confidence: mark.confidence ?? null }]),
  );

/**
 * A copy of the demo pair in its own folder. `songId` renames the song in both
 * files (one project per id); `rehash` re-stamps draftSha256 for the copied
 * draft before `draft` edits it (as the content agent would), `crlf` then writes the draft with CRLF.
 */
function demoCopy(
  name: string,
  options: { songId?: string; draft?: (text: string) => string; sync?: (text: string) => string; rehash?: boolean; crlf?: boolean } = {},
): string {
  const dir = path.join(workspace, name);
  fs.mkdirSync(dir, { recursive: true });
  const rename = (text: string) => (options.songId ? text.split('"lyric-sync-demo"').join(`"${options.songId}"`) : text);
  let draft = rename(fs.readFileSync(path.join(demoDir, "lyric-sync-demo.rddraft.json"), "utf8"));
  // The sync is stamped for the draft as it was *before* any later edit.
  const stamped = createHash("sha256").update(draft, "utf8").digest("hex");
  if (options.draft) draft = options.draft(draft);
  let sync = rename(fs.readFileSync(path.join(demoDir, "lyric-sync-demo.lyricsync.json"), "utf8"));
  if (options.rehash) sync = sync.replace(/"draftSha256": "[0-9a-f]{64}"/, `"draftSha256": "${stamped}"`);
  if (options.sync) sync = options.sync(sync);
  fs.writeFileSync(path.join(dir, "lyric-sync-demo.rddraft.json"), options.crlf ? draft.replace(/\n/g, "\r\n") : draft);
  fs.writeFileSync(path.join(dir, "lyric-sync-demo.lyricsync.json"), sync);
  return path.join(dir, "lyric-sync-demo.rddraft.json");
}

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

let projectId = "";

test("import: the sidecar timings land labelled, unconfirmed, with their confidence", () => {
  const outcome = importDraftFile(path.join(demoDir, "lyric-sync-demo.rddraft.json"));
  projectId = outcome.projectId;
  assert.ok(outcome.lyricSync, "the report is part of the import outcome");
  assert.equal(outcome.lyricSync.fileName, "lyric-sync-demo.lyricsync.json");
  assert.equal(outcome.lyricSync.rejected, null);
  assert.equal(outcome.lyricSync.applied, 5, "the hash matches, so line-6 (no text) counts too");
  assert.equal(outcome.lyricSync.lowConfidence, 1);
  assert.equal(outcome.lyricSync.unmatched, 2);
  assert.equal(outcome.lyricSync.lineCount, 7);
  const marks = timing(projectId);
  assert.deepEqual(Object.keys(marks).sort(), ["line-1", "line-2", "line-3", "line-5", "line-6"]);
  assert.deepEqual(marks["line-1"], { startMs: 1480, endMs: 2960, source: "imported", confidence: 0.98 });
  assert.equal(marks["line-3"].endMs, null, "no end = until the next line");
  assert.equal(marks["line-5"].confidence, 0.42);
  const detail = getProjectDetail(projectId);
  assert.ok(detail.marks.every((mark) => !mark.reviewed), "imported timings are never reviewed on arrival");
  assert.equal(detail.summary.timedCount, 5);
});

test("import: a draft without a sidecar is exactly as before", () => {
  const outcome = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  assert.equal(outcome.lyricSync, undefined);
  assert.equal(readMarks(outcome.projectId).filter((mark) => mark.startMs !== null).length, 0);
});

test("import: a broken or foreign sidecar never fails the draft", () => {
  const broken = importDraftFile(demoCopy("broken", { songId: "broken-sync", sync: () => "{ not json" }));
  assert.match(broken.lyricSync?.rejected ?? "", /not valid JSON/);
  assert.equal(readMarks(broken.projectId).filter((mark) => mark.startMs !== null).length, 0);
  const foreign = importDraftFile(demoCopy("foreign", { songId: "foreign-sync", sync: (text) => text.replace('"songId": "foreign-sync"', '"songId": "rare"') }));
  assert.match(foreign.lyricSync?.rejected ?? "", /for "rare"/);
  assert.throws(() => importDraftFile(path.join(demoDir, "lyric-sync-demo.lyricsync.json")), /lyric sync file, not a draft/);
});

test("import: CRLF line ends (git on Windows) still match the draft hash", () => {
  const outcome = importDraftFile(demoCopy("crlf", { songId: "crlf-sync", rehash: true, crlf: true }));
  assert.equal(outcome.lyricSync?.applied, 5);
  assert.equal(outcome.lyricSync?.skippedReasons.unverified, undefined);
});

test("import: an edited draft keeps the lines whose text still matches, drops the unverifiable one", () => {
  const outcome = importDraftFile(demoCopy("edited", { songId: "edited-sync", rehash: true, draft: (text) => text.replace("Hope is a small light.", "Hope: a small light.") }));
  assert.equal(outcome.lyricSync?.applied, 4, "translation edited: the hash differs, line-6 has no text to check");
  assert.equal(outcome.lyricSync?.skippedReasons.unverified, 1);
  assert.ok(outcome.lyricSync?.warnings.some((warning) => /checked by its text/.test(warning)));
});

test("the lesson and the pack get startMs/endMs only — never the label or the confidence", () => {
  const { media } = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  saveMedia(projectId, { ...media, durationMs: Math.max(media.durationMs, 30_000) }, true);
  const detail = getProjectDetail(projectId);
  const content = detail.content as DraftContent;
  // Time the two remaining lines by hand so the lesson can be built.
  saveMarks(projectId, [{ lineId: "line-4", startMs: 12_000, endMs: null }, { lineId: "line-7", startMs: 20_000, endMs: null }], readMedia(projectId)!.media, content);
  const lesson = assembleLesson({ content, marks: readMarks(projectId), media: readMedia(projectId)!.media, rights });
  assert.deepEqual(validateLessonStructure(lesson), []);
  const json = JSON.stringify(lesson);
  assert.ok(!/"source"\s*:\s*"imported"|confidence|provider-a|lyricsync/.test(json), "no sync metadata in lesson.json");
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

test("replace JSON: imported timings follow their text (renumbered ids) and keep label + confidence", () => {
  // The new JSON inserts a spoken intro first: every id shifts by one.
  const replacing = demoCopy("replace", {
    draft: (text) => {
      const draft = JSON.parse(text) as DraftContent;
      const intro = { ...draft.lyrics[0], id: "line-1", text: "Hey.", tokens: [{ surface: "Hey.", translationFa: "هی", translationEn: "hey" }] };
      draft.lyrics = [intro, ...draft.lyrics.map((line, index) => ({ ...line, id: `line-${index + 2}` }))];
      return `${JSON.stringify(draft, null, 2)}\n`;
    },
    sync: () => "{}",
  });
  fs.rmSync(replacing.replace(".rddraft.json", ".lyricsync.json"));
  const before = timing(projectId);
  const outcome = replaceDraftFile(projectId, replacing);
  assert.equal(outcome.lyricSync, undefined, "no sidecar this time");
  const after = timing(projectId);
  assert.deepEqual(after["line-2"], before["line-1"], "old line-1 → new line-2, still imported (0.98)");
  assert.deepEqual(after["line-6"], before["line-5"], "old line-5 → new line-6, still imported and low (0.42)");
  assert.equal(after["line-6"].source, "imported");
  assert.equal(after["line-1"], undefined, "the new intro has no timing");
});

test("replace JSON with a sidecar: fills only what has no timing, never overwrites the operator", () => {
  const replacing = demoCopy("replace-2", {
    draft: (text) => {
      const draft = JSON.parse(text) as DraftContent;
      const intro = { ...draft.lyrics[0], id: "line-1", text: "Hey.", tokens: [{ surface: "Hey.", translationFa: "هی", translationEn: "hey" }] };
      draft.lyrics = [intro, ...draft.lyrics.map((line, index) => ({ ...line, id: `line-${index + 2}` }))];
      return `${JSON.stringify(draft, null, 2)}\n`;
    },
    // Same content agent file, now with an intro timing (text-checked; the hash no longer matches).
    sync: (text) => {
      const sync = JSON.parse(text) as { lines: object[] };
      sync.lines = [{ lineId: "x", text: "Hey.", startMs: 300, endMs: 900, confidence: 0.8, source: "provider-c" }, ...sync.lines];
      return JSON.stringify(sync);
    },
  });
  const before = timing(projectId);
  const outcome = replaceDraftFile(projectId, replacing);
  assert.equal(outcome.lyricSync?.rejected, null);
  const after = timing(projectId);
  assert.deepEqual(after["line-1"], { startMs: 300, endMs: 900, source: "imported", confidence: 0.8 }, "the new intro got the imported timing");
  assert.deepEqual(after["line-3"], before["line-3"], "the hand-made line-2 (now line-3) is untouched");
  assert.equal(after["line-5"].source, "manual", "the hand-made line-4 (now line-5) is untouched");
  assert.ok((outcome.lyricSync?.skippedReasons["kept-existing"] ?? 0) >= 2);
  assert.equal(outcome.detail.marks.find((mark) => mark.lineId === "line-1")?.source, "imported", "the returned detail already shows it");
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

test("timeline import: a picked file is checked, nothing is written", () => {
  const before = timing(projectId);
  const loaded = loadLyricSyncFor(projectId, path.join(demoDir, "lyric-sync-demo.lyricsync.json"));
  assert.equal(loaded.fileName, "lyric-sync-demo.lyricsync.json");
  assert.equal(loaded.plan.rejected, null);
  assert.ok(loaded.plan.relocated >= 4, "the project's ids moved: the timings follow the text");
  assert.deepEqual(timing(projectId), before);
});
