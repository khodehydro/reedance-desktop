import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { closeDatabase, openDatabase } from "../src/main/db";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { hashFile, importAudio, importCover, importStoryAudio, keepMediaFile, keptMediaPath, KEEP_PER_SLOT, mediaHistoryDir } from "../src/main/media";
import { mediaFileRef, removeCoverKept, removeStoryAudioKept, restoreMedia } from "../src/main/mediaRestore";
import { distributeMarks, distributeStoryMarks, readMarks, readMedia, readStoryMarks, saveMedia } from "../src/main/projects";
import { packageDirFor } from "../src/main/paths";

/**
 * 1.0.39: undo / redo of media. A file that is replaced or removed is kept in
 * the project's media-history folder; restoreMedia puts it back, and the
 * timings parked under that audio come back with it.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-media-undo-test-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

let projectId = "";
const audioA = path.join(fixtures, "audio.wav");
const audioB = path.join(workspace, "other-take.wav");
const timed = (): { lineId: string; startMs: number | null; endMs: number | null }[] =>
  readMarks(projectId)
    .filter((mark) => mark.startMs !== null)
    .map(({ lineId, startMs, endMs }) => ({ lineId, startMs, endMs }))
    .sort((a, b) => a.lineId.localeCompare(b.lineId));

function png(seed: number): string {
  const pixels = new Uint8Array(32 * 20 * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * seed) & 0xff));
  const file = path.join(workspace, `cover-${seed}.png`);
  fs.writeFileSync(file, encodePng({ width: 32, height: 20, data: pixels }));
  return file;
}

before(async () => {
  await openDatabase();
  // A second valid WAV: same header, one sample changed (another file, another sha).
  const bytes = fs.readFileSync(audioA);
  bytes[bytes.length - 2] ^= 0x11;
  fs.writeFileSync(audioB, bytes);
  projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const { media } = importAudio(projectId, audioA, null);
  saveMedia(projectId, media.durationMs > 0 ? media : { ...media, durationMs: 4000 }, true);
  distributeMarks(projectId);
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("song audio: a replaced file is kept; restoring it brings its timings back; redo works", () => {
  const first = readMedia(projectId)!.media;
  const firstRef = mediaFileRef(first, "audio")!;
  const marksA = timed();
  assert.ok(marksA.length > 0, "the first audio has timings");

  const { media: replaced } = importAudio(projectId, audioB, first);
  saveMedia(projectId, replaced, true);
  const secondRef = mediaFileRef(replaced, "audio")!;
  assert.notEqual(secondRef.sha256, firstRef.sha256);
  assert.equal(timed().length, 0, "other audio: timings are parked");
  const kept = keptMediaPath(projectId, "audio", firstRef.sha256, firstRef.extension);
  assert.ok(fs.existsSync(kept), "the replaced audio is kept in media-history");
  assert.equal(hashFile(fs.readFileSync(kept)), firstRef.sha256, "kept byte for byte");

  // Undo.
  const restored = restoreMedia(projectId, "audio", firstRef, archiveRoot);
  assert.equal(restored.audioSha256, firstRef.sha256);
  assert.equal(restored.sourceName, "audio.wav", "the original source name comes back from the note");
  assert.equal(restored.durationMs, first.durationMs, "and its measured duration");
  assert.equal(hashFile(fs.readFileSync(readMedia(projectId)!.media.audioPath)), firstRef.sha256, "the project copy is the earlier file again");
  assert.deepEqual(timed(), marksA, "every timing of the earlier audio is back");

  // Redo: the file that was undone was kept too.
  const again = restoreMedia(projectId, "audio", secondRef, archiveRoot);
  assert.equal(again.audioSha256, secondRef.sha256);
  assert.equal(timed().length, 0);
  // Undo once more for the next tests.
  restoreMedia(projectId, "audio", firstRef, archiveRoot);
  assert.deepEqual(timed(), marksA);

  assert.throws(() => restoreMedia(projectId, "audio", null, archiveRoot), /not removed/);
  assert.equal(restoreMedia(projectId, "audio", firstRef, archiveRoot).audioSha256, firstRef.sha256, "restoring the current file is a no-op");
});

test("cover: removal and replacement can be undone and redone; the package cover follows", () => {
  const media = readMedia(projectId)!.media;
  const coverA = importCover(projectId, png(7), media);
  saveMedia(projectId, coverA, false);
  const refA = mediaFileRef(coverA, "cover")!;

  const removed = removeCoverKept(projectId);
  assert.equal(removed.coverSha256, undefined);
  assert.ok(!fs.existsSync(coverA.coverPath!), "the project cover file is gone");
  const back = restoreMedia(projectId, "cover", refA, archiveRoot);
  assert.equal(back.coverSha256, refA.sha256, "undo of the removal");
  assert.equal(hashFile(fs.readFileSync(back.coverPath!)), refA.sha256);
  assert.equal(restoreMedia(projectId, "cover", null, archiveRoot).coverSha256, undefined, "redo of the removal");
  restoreMedia(projectId, "cover", refA, archiveRoot);

  // Replace, with a readable cover already next to the packs.
  const packageDir = packageDirFor(archiveRoot, "en", "quiet-step");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.copyFileSync(back.coverPath!, path.join(packageDir, "cover.png"));
  const coverB = importCover(projectId, png(13), readMedia(projectId)!.media);
  saveMedia(projectId, coverB, false);
  const undone = restoreMedia(projectId, "cover", refA, archiveRoot);
  assert.equal(undone.coverSha256, refA.sha256, "undo of a replacement");
  assert.equal(hashFile(fs.readFileSync(path.join(packageDir, "cover.png"))), refA.sha256, "the package folder cover follows");
  assert.equal(restoreMedia(projectId, "cover", mediaFileRef(coverB, "cover"), archiveRoot).coverSha256, coverB.coverSha256, "redo of the replacement");
});

test("story audio: removing it (and its timings) can be undone", () => {
  const story = importStoryAudio(projectId, audioB, readMedia(projectId)!.media);
  saveMedia(projectId, story, false);
  const detail = distributeStoryMarks(projectId);
  const storyTimings = detail.storyMarks.filter((mark) => mark.startMs !== null).map(({ lineId, startMs }) => ({ lineId, startMs }));
  assert.ok(storyTimings.length > 0, "the story is synced");
  const ref = mediaFileRef(story, "story")!;

  const removed = removeStoryAudioKept(projectId);
  assert.equal(removed.storyAudioSha256, undefined);
  assert.equal(readStoryMarks(projectId).length, 0);
  const back = restoreMedia(projectId, "story", ref, archiveRoot);
  assert.equal(back.storyAudioSha256, ref.sha256);
  assert.equal(back.storyAudioDurationMs, story.storyAudioDurationMs);
  assert.deepEqual(
    readStoryMarks(projectId).filter((mark) => mark.startMs !== null).map(({ lineId, startMs }) => ({ lineId, startMs })),
    storyTimings,
    "the story timings are back",
  );
});

test("kept files: unknown or damaged files are refused; only the newest per slot stay", () => {
  assert.throws(() => restoreMedia(projectId, "cover", { sha256: "0".repeat(64), extension: "png" }, archiveRoot), /no longer kept/);
  assert.throws(() => restoreMedia(projectId, "cover", { sha256: "0".repeat(64), extension: "exe" }, archiveRoot), /invalid cover extension/);
  assert.throws(() => restoreMedia(projectId, "cover", { sha256: "../../x", extension: "png" }, archiveRoot), /invalid media sha256/);

  // A kept file that no longer matches its name is not put back.
  const current = mediaFileRef(readMedia(projectId)!.media, "cover")!;
  const replaced = importCover(projectId, png(29), readMedia(projectId)!.media);
  saveMedia(projectId, replaced, false);
  const kept = keptMediaPath(projectId, "cover", current.sha256, current.extension);
  fs.chmodSync(kept, 0o644);
  fs.appendFileSync(kept, "x");
  assert.throws(() => restoreMedia(projectId, "cover", current, archiveRoot), /damaged/);

  for (let seed = 31; seed < 31 + KEEP_PER_SLOT + 4; seed += 1) {
    const file = png(seed);
    keepMediaFile(projectId, "cover", file, hashFile(fs.readFileSync(file)));
  }
  const notes = fs
    .readdirSync(mediaHistoryDir(projectId))
    .filter((name) => name.endsWith(".png.json"));
  assert.equal(notes.length, KEEP_PER_SLOT, "older covers are pruned");
  assert.ok(fs.readdirSync(mediaHistoryDir(projectId)).some((name) => name.endsWith(".wav")), "pruning one slot leaves the others");
});
