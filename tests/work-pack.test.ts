/**
 * Work package (.rdwork, 1.0.55): the operator's hand-off to the studio.
 * Round trip of content, audio, cover, story audio, timings, reviews and
 * teacher voices; update of an existing project; tamper / wrong-file refusal.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { zipSync } from "fflate";
import type { DraftContent } from "../src/shared/types";
import { parseWorkManifest, workFileName, WORK_FORMAT } from "../src/shared/work";
import { importDraftFile } from "../src/main/import";
import { importAudio, importCover, importStoryAudio } from "../src/main/media";
import { getProjectDetail, readMedia, removeProject, saveMarks, saveMedia, saveStoryMarks, setReviewed } from "../src/main/projects";
import { readVoicesStore, setVoiceBoxFile, storeVoiceAsset } from "../src/main/voicesStore";
import { closeDatabase, openDatabase } from "../src/main/db";
import { encodePng } from "../src/main/imageCodec";
import { buildWorkPackage, importWorkPackage, openWork, previewWorkFile, readWorkPackage, sealWork, workOrigin, writeWorkPackage } from "../src/main/workPack";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const draftFile = path.join(fixtures, "voices-quiet-step.rddraft.json");
const draft = JSON.parse(fs.readFileSync(draftFile, "utf8")) as DraftContent;
const audioFile = path.join(fixtures, "audio.wav");

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-work-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

let projectId = "";
let workFile = "";

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

function coverPng(): string {
  const width = 32;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let index = 0; index < data.length; index += 4) data.set([index % 251, 90, 160, 255], index);
  const file = path.join(workspace, "my cover.png");
  fs.writeFileSync(file, encodePng({ width, height, data }));
  return file;
}

test("an operator project with everything goes into one encrypted .rdwork", () => {
  projectId = importDraftFile(draftFile).projectId;
  const imported = importAudio(projectId, audioFile, null).media;
  let media = imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 };
  saveMedia(projectId, media, true);
  media = importCover(projectId, coverPng(), media);
  saveMedia(projectId, media, false);
  media = importStoryAudio(projectId, audioFile, media);
  media = { ...media, storyAudioDurationMs: media.storyAudioDurationMs || 4000 };
  saveMedia(projectId, media, false);
  saveMarks(
    projectId,
    [
      { lineId: "line-1", startMs: 0, endMs: 1500, source: "whisper", confidence: 0.9 },
      { lineId: "line-2", startMs: 1800, endMs: null },
    ],
    media,
    getProjectDetail(projectId).content,
  );
  setReviewed(projectId, ["line-1"], true);
  saveStoryMarks(projectId, [
    { lineId: "story-line-1", startMs: 0, endMs: null },
    { lineId: "story-line-2", startMs: 1200, endMs: 2500 },
  ]);
  const asset = storeVoiceAsset(fs.readFileSync(audioFile), "teacher box 1.wav", 1000);
  setVoiceBoxFile(projectId, "v-1", { ...asset, origin: "record" });

  workFile = path.join(workspace, workFileName(draft.songId, draft.targetLanguage, new Date(2026, 11, 14, 9, 30)));
  assert.equal(path.basename(workFile), "quiet-step-en-2026-12-14-0930.rdwork");
  const outcome = writeWorkPackage(projectId, workFile, { operatorName: "  Sara   Ahmadi ", note: "Chorus checked twice", appVersion: "1.0.55" });
  const bytes = fs.readFileSync(workFile);
  assert.equal(bytes.subarray(0, 8).toString("latin1"), "RDWORK1\0");
  assert.ok(!bytes.includes(Buffer.from("quiet-step")), "nothing readable without the work key");
  const manifest = outcome.manifest;
  assert.equal(manifest.format, WORK_FORMAT);
  assert.equal(manifest.operator.name, "Sara Ahmadi");
  assert.equal(manifest.note, "Chorus checked twice");
  assert.equal(manifest.app.edition, "studio");
  assert.deepEqual(Object.keys(manifest.media).sort(), ["audio", "cover", "story"]);
  assert.equal(manifest.media.cover?.entry, "media/cover.png");
  assert.equal(manifest.media.cover?.fileName, "cover.png");
  assert.deepEqual(
    { lines: manifest.summary.lines, timed: manifest.summary.timed, reviewed: manifest.summary.reviewed, storyLines: manifest.summary.storyLines, storyTimed: manifest.summary.storyTimed, voiceFiles: manifest.summary.voiceFiles, voiceBoxes: manifest.summary.voiceBoxes },
    { lines: 2, timed: 2, reviewed: 1, storyLines: 2, storyTimed: 2, voiceFiles: 1, voiceBoxes: 3 },
  );
  const opened = readWorkPackage(bytes);
  assert.ok(opened.entries.has(`voices/${asset.assetId}`));
  assert.ok(opened.entries.has("voices/store.json"));
  assert.ok(![...opened.entries.keys()].some((name) => /rights|approval|lesson/.test(name)), "no rights checklist, approval or lesson");
});

test("the preview names the operator and the project it will update", () => {
  const preview = previewWorkFile(workFile);
  assert.equal(preview.manifest.operator.name, "Sara Ahmadi");
  assert.equal(preview.existing?.projectId, projectId);
  assert.match(preview.ticket, /^[a-f0-9]{24}$/);
});

test("importing into an existing project restores the package's timings and reviews", () => {
  const media = readMedia(projectId)!.media;
  saveMarks(projectId, [{ lineId: "line-2", startMs: 3000, endMs: null }], media, getProjectDetail(projectId).content);
  setReviewed(projectId, ["line-1"], false);
  const outcome = importWorkPackage(workFile);
  assert.equal(outcome.projectId, projectId);
  assert.equal(outcome.created, false);
  assert.equal(outcome.applied.audio, false, "the same audio is not copied again");
  const detail = getProjectDetail(projectId);
  const line2 = detail.marks.find((mark) => mark.lineId === "line-2");
  assert.equal(line2?.startMs, 1800);
  assert.ok(detail.marks.find((mark) => mark.lineId === "line-1")?.reviewed, "the review comes back");
  const origin = workOrigin(projectId);
  assert.equal(origin?.operator, "Sara Ahmadi");
  assert.equal(origin?.note, "Chorus checked twice");
});

test("on a studio without the song the package creates the full project", () => {
  const before = getProjectDetail(projectId);
  removeProject(projectId);
  const outcome = importWorkPackage(workFile);
  assert.equal(outcome.created, true);
  assert.notEqual(outcome.projectId, projectId);
  assert.deepEqual(outcome.applied, { audio: true, cover: true, story: true, voices: 1, lyricTimings: 2, storyTimings: 2, reviewed: 1 });
  const detail = getProjectDetail(outcome.projectId);
  assert.deepEqual(detail.content, before.content);
  assert.equal(detail.media?.audioSha256, before.media?.audioSha256);
  assert.equal(detail.media?.coverSha256, before.media?.coverSha256);
  assert.equal(detail.media?.storyAudioSha256, before.media?.storyAudioSha256);
  assert.equal(detail.media?.sourceName, "audio.wav", "the original file name travels");
  const strip = (marks: typeof before.marks) =>
    marks.map(({ lineId, startMs, endMs, reviewed, source }) => ({ lineId, startMs, endMs, reviewed, source })).sort((a, b) => a.lineId.localeCompare(b.lineId));
  assert.deepEqual(strip(detail.marks), strip(before.marks));
  assert.deepEqual(
    detail.storyMarks.map(({ lineId, startMs, endMs }) => ({ lineId, startMs, endMs })).sort((a, b) => a.lineId.localeCompare(b.lineId)),
    before.storyMarks.map(({ lineId, startMs, endMs }) => ({ lineId, startMs, endMs })).sort((a, b) => a.lineId.localeCompare(b.lineId)),
  );
  assert.equal(readVoicesStore(outcome.projectId).files["v-1"]?.origin, "record");
  projectId = outcome.projectId;
});

test("a changed byte, a .rdpack or a foreign file is refused", () => {
  const bytes = fs.readFileSync(workFile);
  const flipped = Buffer.from(bytes);
  flipped[flipped.length - 40] ^= 1;
  assert.throws(() => readWorkPackage(flipped), /changed or damaged/);
  assert.throws(() => readWorkPackage(bytes.subarray(0, bytes.length - 3)), /truncated|damaged/);
  const rdpack = fs.readFileSync(path.join(fixtures, fs.readdirSync(fixtures).find((name) => name.endsWith(".rdpack"))!));
  assert.throws(() => readWorkPackage(rdpack), /\.rdpack/);
  assert.throws(() => readWorkPackage(Buffer.from("{\"songId\":\"x\"}")), /not a Reedance work package/);
  assert.throws(() => openWork(bytes, Buffer.alloc(32, 7)), /changed or damaged/);
});

test("an entry outside the list or not matching work.json is refused", () => {
  const plain = openWork(fs.readFileSync(workFile));
  const extra = sealWork(Buffer.from(zipSync({ "work.json": new Uint8Array(Buffer.from("{}")), "lesson.json": new Uint8Array(Buffer.from("{}")) })));
  assert.throws(() => readWorkPackage(extra), /unexpected file "lesson\.json"/);
  const opened = readWorkPackage(sealWork(plain));
  const files: Record<string, Uint8Array> = {};
  for (const [name, data] of opened.entries) files[name] = new Uint8Array(data);
  files["timing.json"] = new Uint8Array(Buffer.from("{\"lyric\":[],\"story\":[]}"));
  assert.throws(() => readWorkPackage(sealWork(Buffer.from(zipSync(files)))), /timing\.json does not match work\.json/);
});

test("the manifest parser rejects a newer format, a non-song and unknown languages", () => {
  const { manifest } = buildWorkPackage(projectId, { operatorName: "Ali", appVersion: "1.0.55" });
  assert.throws(() => parseWorkManifest({ ...manifest, formatVersion: 2 }, ["en"]), /newer than this app/);
  assert.throws(() => parseWorkManifest({ ...manifest, project: { ...manifest.project, kind: "reetalk" } }, ["en"]), /only songs/);
  assert.throws(() => parseWorkManifest(manifest, ["de"]), /not supported/);
  assert.throws(() => parseWorkManifest({ ...manifest, operator: { name: "   " } }, ["en"]), /operator\.name/);
  assert.throws(() => buildWorkPackage(projectId, { operatorName: " ", appVersion: "1.0.55" }), /Settings/);
  assert.equal(parseWorkManifest(JSON.parse(JSON.stringify(manifest)), ["en"]).operator.name, "Ali");
});
