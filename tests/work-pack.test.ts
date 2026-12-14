/**
 * Work package (.rdwork, 1.0.55; format 2 sealed + signed from 1.0.57): the
 * operator's hand-off to the studio. Round trip of content, audio, cover,
 * story audio, timings, reviews and teacher voices; update of an existing
 * project; tamper / wrong-file refusal; trust (new, trusted, blocked, name
 * clash, duplicate), the studio's package back to an operator, 1.0.55 packages.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { zipSync } from "fflate";
import type { DraftContent } from "../src/shared/types";
import { checkWorkContent, parseWorkManifest, workFileName, WORK_FORMAT, WORK_SECTION_INFO, WORK_SECTIONS } from "../src/shared/work";
import { importDraftFile } from "../src/main/import";
import { importAudio, importCover, importStoryAudio } from "../src/main/media";
import { getProjectDetail, readMedia, removeProject, saveMarks, saveMedia, saveStoryMarks, setReviewed } from "../src/main/projects";
import { readVoicesStore, setVoiceBoxFile, storeVoiceAsset } from "../src/main/voicesStore";
import { closeDatabase, openDatabase } from "../src/main/db";
import { encodePng } from "../src/main/imageCodec";
import {
  buildWorkPackage,
  importWorkPackage,
  openWork,
  peekWorkContent,
  previewWorkFile,
  readWorkPackage,
  sealWork,
  sealWorkLegacy,
  workOrigin,
  writeWorkPackage,
} from "../src/main/workPack";
import { generateKeyPair } from "../src/main/workSeal";
import { findOperator, listOperators, setOperatorStatus } from "../src/main/workTrust";

/** Two operator apps (their keys); the studio is this process (the studio edition). */
const sara = generateKeyPair("operator");
const mallory = generateKeyPair("operator");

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
  const outcome = writeWorkPackage(projectId, workFile, { operatorName: "  Sara   Ahmadi ", note: "Chorus checked twice", appVersion: "1.0.57", signer: sara });
  const bytes = fs.readFileSync(workFile);
  assert.equal(bytes.subarray(0, 8).toString("latin1"), "RDWORK2\0");
  assert.ok(!bytes.includes(Buffer.from("quiet-step")) && !bytes.includes(Buffer.from("Sara")), "nothing readable without a reader key");
  const manifest = outcome.manifest;
  assert.equal(manifest.format, WORK_FORMAT);
  assert.equal(manifest.formatVersion, 2);
  assert.match(manifest.packageId ?? "", /^[a-f0-9]{32}$/);
  assert.equal(manifest.operator.name, "Sara Ahmadi");
  assert.equal(manifest.operator.fingerprint, sara.fingerprint);
  assert.equal(manifest.note, "Chorus checked twice");
  assert.equal(manifest.app.edition, "operator");
  assert.deepEqual(Object.keys(manifest.media).sort(), ["audio", "cover", "story"]);
  assert.equal(manifest.media.cover?.entry, "media/cover.png");
  assert.equal(manifest.media.cover?.fileName, "cover.png");
  assert.deepEqual(
    { lines: manifest.summary.lines, timed: manifest.summary.timed, reviewed: manifest.summary.reviewed, storyLines: manifest.summary.storyLines, storyTimed: manifest.summary.storyTimed, voiceFiles: manifest.summary.voiceFiles, voiceBoxes: manifest.summary.voiceBoxes },
    { lines: 2, timed: 2, reviewed: 1, storyLines: 2, storyTimed: 2, voiceFiles: 1, voiceBoxes: 3 },
  );
  const opened = readWorkPackage(bytes);
  assert.equal(opened.envelope?.signer.fingerprint, sara.fingerprint);
  assert.equal(readWorkPackage(bytes, [sara]).manifest.packageId, manifest.packageId, "the maker can reopen it");
  assert.throws(() => readWorkPackage(bytes, [mallory]), /not addressed/, "another operator cannot");
  assert.ok(opened.entries.has(`voices/${asset.assetId}`));
  assert.ok(opened.entries.has("voices/store.json"));
  assert.ok(![...opened.entries.keys()].some((name) => /rights|approval|lesson/.test(name)), "no rights checklist, approval or lesson");
});

test("the preview names the operator and the project it will update; a new key must be confirmed", () => {
  const preview = previewWorkFile(workFile);
  assert.equal(preview.manifest.operator.name, "Sara Ahmadi");
  assert.equal(preview.existing?.projectId, projectId);
  assert.match(preview.ticket, /^[a-f0-9]{24}$/);
  assert.equal(preview.security.verdict, "new");
  assert.deepEqual(preview.security.confirm, ["trust-new"]);
  assert.equal(preview.security.signer?.fingerprint, sara.fingerprint);
  assert.equal(preview.security.readers, 2);
  assert.equal(preview.security.duplicate, null);
  assert.throws(() => importWorkPackage(workFile), /fingerprint/);
  assert.equal(listOperators().length, 0, "nothing remembered before the confirmation");
});

test("importing into an existing project restores the package's timings and reviews", () => {
  const media = readMedia(projectId)!.media;
  saveMarks(projectId, [{ lineId: "line-2", startMs: 3000, endMs: null }], media, getProjectDetail(projectId).content);
  setReviewed(projectId, ["line-1"], false);
  const outcome = importWorkPackage(workFile, { trustNew: true });
  assert.equal(outcome.projectId, projectId);
  assert.equal(outcome.created, false);
  const known = findOperator(sara.fingerprint);
  assert.equal(known?.name, "Sara Ahmadi");
  assert.equal(known?.status, "trusted");
  assert.equal(known?.packages, 1);
  const again = previewWorkFile(workFile).security;
  assert.equal(again.verdict, "trusted");
  assert.deepEqual(again.confirm, []);
  assert.equal(again.duplicate?.projectId, projectId, "the same package is recognised");
  assert.equal(outcome.applied.audio, false, "the same audio is not copied again");
  const detail = getProjectDetail(projectId);
  const line2 = detail.marks.find((mark) => mark.lineId === "line-2");
  assert.equal(line2?.startMs, 1800);
  assert.ok(detail.marks.find((mark) => mark.lineId === "line-1")?.reviewed, "the review comes back");
  const origin = workOrigin(projectId);
  assert.equal(origin?.operator, "Sara Ahmadi");
  assert.equal(origin?.note, "Chorus checked twice");
  assert.equal(origin?.fingerprint, sara.fingerprint);
  assert.equal(origin?.verdict, "new");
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
  for (const at of [bytes.length - 40, bytes.length - 100_000, 200]) {
    const flipped = Buffer.from(bytes);
    flipped[at] = (flipped[at] as number) ^ 1;
    assert.throws(() => readWorkPackage(flipped), /changed or damaged|invalid|truncated/);
  }
  assert.throws(() => readWorkPackage(bytes.subarray(0, bytes.length - 3)), /truncated|damaged/);
  const rdpack = fs.readFileSync(path.join(fixtures, fs.readdirSync(fixtures).find((name) => name.endsWith(".rdpack"))!));
  assert.throws(() => readWorkPackage(rdpack), /\.rdpack/);
  assert.throws(() => readWorkPackage(Buffer.from("{\"songId\":\"x\"}")), /not a Reedance work package/);
  assert.throws(() => openWork(bytes, [generateKeyPair("studio")]), /not addressed/);
});

function entriesOf(file: Buffer): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  for (const [name, data] of readWorkPackage(file).entries) files[name] = new Uint8Array(data);
  return files;
}

function withManifest(files: Record<string, Uint8Array>, change: (manifest: Record<string, unknown>) => Record<string, unknown>): Buffer {
  const manifest = JSON.parse(Buffer.from(files["work.json"] as Uint8Array).toString("utf8")) as Record<string, unknown>;
  return Buffer.from(zipSync({ ...files, "work.json": new Uint8Array(Buffer.from(JSON.stringify(change(manifest)))) }));
}

test("an entry outside the list or not matching work.json is refused", () => {
  const plain = openWork(fs.readFileSync(workFile)).plain;
  const { packageId, createdAt } = readWorkPackage(fs.readFileSync(workFile)).manifest;
  const same = { signer: sara, packageId, createdAt };
  const extra = sealWork(Buffer.from(zipSync({ "work.json": new Uint8Array(Buffer.from("{}")), "lesson.json": new Uint8Array(Buffer.from("{}")) })), { signer: sara });
  assert.throws(() => readWorkPackage(extra), /unexpected file "lesson\.json"/);
  const files = entriesOf(sealWork(plain, same));
  files["timing.json"] = new Uint8Array(Buffer.from("{\"lyric\":[],\"story\":[]}"));
  assert.throws(() => readWorkPackage(sealWork(Buffer.from(zipSync(files)), same)), /timing\.json does not match work\.json/);
});

test("work.json must agree with the signed header", () => {
  const files = entriesOf(fs.readFileSync(workFile));
  const original = JSON.parse(Buffer.from(files["work.json"] as Uint8Array).toString("utf8")) as { packageId: string; createdAt: string };
  // Mallory re-seals Sara's content under her own key, keeping Sara's manifest: the key in work.json gives it away.
  assert.throws(() => readWorkPackage(sealWork(withManifest(files, (m) => m), { signer: mallory, createdAt: original.createdAt })), /disagree on the package id|disagree on the maker/);
  const sameId = { signer: mallory, packageId: original.packageId, createdAt: original.createdAt };
  assert.throws(() => readWorkPackage(sealWork(withManifest(files, (m) => m), sameId)), /disagree on the maker's key/);
  const asStudio = withManifest(files, (m) => ({ ...m, operator: { ...(m.operator as object), fingerprint: sara.fingerprint } }));
  assert.throws(() => readWorkPackage(sealWork(asStudio, { signer: sara, packageId: original.packageId, createdAt: "2020-01-01T00:00:00.000Z" })), /disagree on the time/);
});

test("a package that claims the studio but is not signed by it is refused", () => {
  const files = entriesOf(fs.readFileSync(workFile));
  const fake = generateKeyPair("studio");
  assert.throws(() => readWorkPackage(sealWork(Buffer.from(zipSync(files)), { signer: fake })), /not signed by it/);
});

test("a blocked operator is refused; another key with a trusted name is flagged", () => {
  setOperatorStatus(sara.fingerprint, "blocked");
  assert.equal(previewWorkFile(workFile).security.verdict, "blocked");
  assert.throws(() => importWorkPackage(workFile, { trustNew: true }), /blocked/);
  setOperatorStatus(sara.fingerprint, "trusted");

  const imposter = path.join(workspace, "imposter.rdwork");
  writeWorkPackage(projectId, imposter, { operatorName: "Sara Ahmadi", appVersion: "1.0.57", signer: mallory });
  const security = previewWorkFile(imposter).security;
  assert.equal(security.verdict, "new");
  assert.equal(security.nameClash?.fingerprint, sara.fingerprint);
});

test("the studio's package back goes only to the chosen operator, signed by the studio", () => {
  const { bytes, manifest } = buildWorkPackage(projectId, { operatorName: "Owner", appVersion: "1.0.57", readers: [{ boxPub: sara.boxPub, fingerprint: sara.fingerprint }] });
  assert.equal(manifest.app.edition, "studio");
  const atSara = readWorkPackage(bytes, [sara]);
  assert.equal(atSara.envelope?.signer.kind, "studio");
  assert.equal(atSara.manifest.operator.name, "Owner");
  assert.throws(() => readWorkPackage(bytes, [mallory]), /not addressed/);
  assert.equal(readWorkPackage(bytes).envelope?.header.recipients.length, 2, "studio + Sara");
});

test("a 1.0.55 package still opens in the studio after an explicit confirmation", () => {
  const legacyFile = path.join(workspace, "old.rdwork");
  const files = entriesOf(fs.readFileSync(workFile));
  const zip = withManifest(files, (m) => {
    const { packageId: _packageId, content: _content, ...rest } = m;
    return { ...rest, formatVersion: 1, operator: { name: "Sara Ahmadi" } };
  });
  fs.writeFileSync(legacyFile, sealWorkLegacy(zip));
  const preview = previewWorkFile(legacyFile);
  assert.equal(preview.security.verdict, "legacy");
  assert.deepEqual(preview.security.confirm, ["legacy"]);
  assert.throws(() => importWorkPackage(legacyFile), /unsigned/);
  const outcome = importWorkPackage(legacyFile, { acceptLegacy: true });
  assert.equal(workOrigin(outcome.projectId)?.verdict, "legacy");
  // A format-2 manifest inside the old container is a downgrade attempt.
  assert.throws(() => readWorkPackage(sealWorkLegacy(Buffer.from(zipSync(files)))), /unsigned container/);
});

test("the manifest parser rejects a newer format, a non-song and unknown languages", () => {
  const { manifest } = buildWorkPackage(projectId, { operatorName: "Ali", appVersion: "1.0.57", signer: sara });
  assert.throws(() => parseWorkManifest({ ...manifest, formatVersion: 3 }, ["en"]), /newer than this app/);
  assert.throws(() => parseWorkManifest({ ...manifest, packageId: "x" }, ["en"]), /packageId/);
  assert.throws(() => parseWorkManifest({ ...manifest, operator: { name: "Ali" } }, ["en"]), /operator\.fingerprint/);
  assert.throws(() => parseWorkManifest({ ...manifest, project: { ...manifest.project, kind: "reetalk" } }, ["en"]), /does not match the section/);
  assert.throws(() => parseWorkManifest(manifest, ["de"]), /not supported/);
  assert.throws(() => parseWorkManifest({ ...manifest, operator: { name: "   ", fingerprint: sara.fingerprint } }, ["en"]), /operator\.name/);
  assert.throws(() => buildWorkPackage(projectId, { operatorName: " ", appVersion: "1.0.57" }), /Settings/);
  assert.equal(parseWorkManifest(JSON.parse(JSON.stringify(manifest)), ["en"]).operator.name, "Ali");
});

test("every package says it is a song package, in work.json and in the signed header", () => {
  const { bytes, manifest } = buildWorkPackage(projectId, { operatorName: "Ali", appVersion: "1.0.58", signer: sara });
  assert.deepEqual(manifest.content, { section: "song", type: "song-project", schema: 1 });
  const opened = readWorkPackage(bytes);
  assert.deepEqual(opened.manifest.content, manifest.content);
  assert.deepEqual(opened.envelope?.header.content, { section: "song", type: "song-project" });
  assert.deepEqual(peekWorkContent(bytes), { section: "song", type: "song-project", declared: true });
  assert.equal(peekWorkContent(Buffer.from("not a package")), null);
  // Every section has its own payload type; only songs open in this version.
  assert.deepEqual([...WORK_SECTIONS], ["song", "reeview", "reetalk"]);
  assert.equal(new Set(WORK_SECTIONS.map((section) => WORK_SECTION_INFO[section].type)).size, 3);
  assert.deepEqual(
    WORK_SECTIONS.filter((section) => WORK_SECTION_INFO[section].supported),
    ["song"],
  );
});

test("a package made before 1.0.58 (no section anywhere) is a song package", () => {
  const files = entriesOf(fs.readFileSync(workFile));
  const zip = withManifest(files, (m) => {
    const { content: _content, ...rest } = m;
    return rest;
  });
  const { packageId, createdAt } = readWorkPackage(fs.readFileSync(workFile)).manifest;
  const old = sealWork(zip, { signer: sara, packageId, createdAt });
  assert.equal(readWorkPackage(old).envelope?.header.content, undefined);
  assert.deepEqual(readWorkPackage(old).manifest.content, { section: "song", type: "song-project", schema: 1 });
  assert.deepEqual(peekWorkContent(old), { section: "song", type: "song-project", declared: false });
});

test("a ReeView or ReeTalk package names its app before decryption; unknown sections ask for an update", () => {
  const files = entriesOf(fs.readFileSync(workFile));
  const zip = Buffer.from(zipSync(files));
  const film = sealWork(zip, { signer: sara, content: { section: "reeview", type: "reeview-film", schema: 1 } });
  assert.deepEqual(peekWorkContent(film), { section: "reeview", type: "reeview-film", declared: true });
  assert.throws(() => readWorkPackage(film), /belongs to ReeView \(films and animations\); open it with ReeView operator/);
  const talk = sealWork(zip, { signer: sara, content: { section: "reetalk", type: "reetalk-dialogue", schema: 1 } });
  assert.throws(() => readWorkPackage(talk), /belongs to ReeTalk/);
  const future = sealWork(zip, { signer: sara, content: { section: "reecomic" as "song", type: "comic", schema: 1 } });
  assert.throws(() => readWorkPackage(future), /does not know; update the app/);
  const wrongType = sealWork(zip, { signer: sara, content: { section: "song", type: "reeview-film", schema: 1 } });
  assert.throws(() => readWorkPackage(wrongType), /does not belong to the Songs/);
  const broken = sealWork(zip, { signer: sara, content: { section: "Song!" as "song", type: "x", schema: 1 } });
  assert.throws(() => readWorkPackage(broken), /header: content\.section is invalid/);
  assert.equal(peekWorkContent(broken), null);
});

test("work.json says the section too: it must be known, match the project and not be newer", () => {
  const { manifest } = buildWorkPackage(projectId, { operatorName: "Ali", appVersion: "1.0.58", signer: sara });
  assert.throws(() => parseWorkManifest({ ...manifest, content: { section: "reeview", type: "reeview-film", schema: 1 } }, ["en"]), /open it with ReeView operator/);
  assert.throws(() => parseWorkManifest({ ...manifest, content: { ...manifest.content, schema: 2 } }, ["en"]), /content schema 2 is newer/);
  assert.throws(() => parseWorkManifest({ ...manifest, content: "song" }, ["en"]), /content must be an object/);
  assert.throws(() => parseWorkManifest({ ...manifest, content: { section: "song", type: "song project" } }, ["en"]), /content\.type is invalid/);
  assert.deepEqual(checkWorkContent({ section: "song", type: "song-project" }, "x"), { section: "song", type: "song-project", schema: 1 });
});
