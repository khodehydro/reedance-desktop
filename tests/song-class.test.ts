/**
 * Song class in Studio (1.0.46): shared helpers, the class store, class TTS
 * with two recordings, the publish gate of the export, the import error,
 * timing preservation on a JSON replace, and the simulator engine.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, Lesson, RightsChecklist } from "../src/shared/types";
import {
  allSteps,
  classIssues,
  classSegmentKeys,
  estimateClass,
  isCheckStep,
  newClassSkeleton,
  publishedClass,
  segmentKey,
  validateClassTimings,
  type ClassCheck,
  type ClassTiming,
  type SongClass,
} from "../src/shared/songClass";
import { classReadiness, emptyClassStore, mergeClassTimings, resolveClassTimings } from "../src/shared/classStore";
import { splitBySilence } from "../src/shared/classSplit";
import { classVoiceForGender, voiceGender } from "../src/shared/tts";
import { ENVELOPE_HOP_MS } from "../src/shared/autoSync";
import { evaluateClassAnswer, type ClassAnswer } from "../src/shared/classAnswer";
import { ClassRunner, type ClassRunnerView } from "../src/shared/classRunner";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { EXPORT_GATES, getProjectDetail, replaceProjectDraft, saveMarks, saveMedia, saveRights } from "../src/main/projects";
import { classState, readClassStore, removeClassTrack, saveClassTimings } from "../src/main/classStore";
import { classModelRequest, classPlanForProject, DEFAULT_REQUEST_OPTIONS, generateClassForProject, type FetchLike, type TtsTransport } from "../src/main/tts";
import { updateSettings } from "../src/main/settings";
import { runExport } from "../src/main/exporter";
import { decryptPack } from "../src/main/crypto/pack";
import { buildZip, readZipStrict } from "../src/main/crypto/zip";
import { getAesKey, PACK_KEY_ID, SIGNING_KEY_ID } from "../src/main/keys";
import { validateClassStructure, validateDraftStructure } from "../src/main/validation";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const draftFile = path.join(fixtures, "class-quiet-step.rddraft.json");
const draft = JSON.parse(fs.readFileSync(draftFile, "utf8")) as DraftContent;
const cls = draft.class as SongClass;

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-song-class-test-"));
const archiveRoot = path.join(workspace, "archive");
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

/** Back-to-back timings in recording order (1 s per segment, 200 ms gap). */
function fakeTimings(target: SongClass): Map<string, ClassTiming> {
  const out = new Map<string, ClassTiming>();
  const clock = { teacher: 0, model: 0 };
  for (const segment of target.segments) {
    const start = clock[segment.track];
    out.set(segment.id, { startMs: start, endMs: start + 1000 });
    clock[segment.track] = start + 1200;
  }
  return out;
}

function correctAnswer(check: ClassCheck): ClassAnswer {
  switch (check.type) {
    case "choice":
    case "listen":
      return { type: check.type, optionId: check.correctId };
    case "truefalse":
      return { type: "truefalse", value: check.answer };
    case "blank":
      return { type: "blank", text: `  ${check.answers[0].toUpperCase()} ` };
    case "match":
      return { type: "match", pairs: Object.fromEntries(check.pairs.map((pair) => [pair.id, pair.id])) };
    case "order":
      return { type: "order", order: check.chunks.map((chunk) => chunk.id) };
  }
}

function wrongAnswer(check: ClassCheck): ClassAnswer {
  switch (check.type) {
    case "choice":
    case "listen":
      return { type: check.type, optionId: check.options.find((option) => option.id !== check.correctId)!.id };
    case "truefalse":
      return { type: "truefalse", value: !check.answer };
    case "blank":
      return { type: "blank", text: "zzz" };
    case "match": {
      const ids = check.pairs.map((pair) => pair.id);
      return { type: "match", pairs: Object.fromEntries(ids.map((id, index) => [id, ids[(index + 1) % ids.length]])) };
    }
    case "order":
      return { type: "order", order: [...check.chunks].reverse().map((chunk) => chunk.id) };
  }
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                       */
/* ------------------------------------------------------------------ */

test("the class fixture has no S/U errors and estimates inside the target window", () => {
  const errors = classIssues(draft).filter((issue) => issue.severity === "error");
  assert.deepEqual(errors, [], errors.map((issue) => `${issue.path} ${issue.message}`).join("; "));
  const estimate = estimateClass(cls, draft.lyrics);
  assert.ok(estimate.fullMs > 0 && estimate.quickMs > 0 && estimate.quickMs <= estimate.fullMs);
  assert.equal(allSteps(cls).length, 19);
  assert.equal(allSteps(cls).filter((ref) => isCheckStep(ref.step)).length, 6);
});

test("publishedClass writes the timings into the segments and passes L1/L2", () => {
  const timings = fakeTimings(cls);
  const published = publishedClass(cls, timings);
  assert.equal(published.segments.length, cls.segments.length);
  for (const segment of published.segments) {
    assert.equal(typeof segment.startMs, "number");
    assert.equal(typeof segment.endMs, "number");
  }
  assert.deepEqual(validateClassTimings(published, { teacher: 600_000, model: 600_000 }), []);
  // The draft class itself never carries timings.
  assert.ok(cls.segments.every((segment) => segment.startMs === undefined));
  // A too short recording fails L2.
  assert.ok(validateClassTimings(published, { teacher: 2000, model: 2000 }).length > 0);
});

test("newClassSkeleton builds a schema-valid class for a draft without one", () => {
  const plain = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;
  assert.equal(plain.class, undefined);
  const skeleton = newClassSkeleton(plain);
  assert.ok(skeleton.chapters.length >= 3, "at least three chapters");
  assert.ok(skeleton.segments.length >= 1);
  assert.deepEqual(validateClassStructure(skeleton, false), []);
  assert.deepEqual(validateDraftStructure({ ...plain, class: skeleton }), []);
});

test("segmentKey ignores ids, so a renumbered segment keeps its timing; a changed text loses it", () => {
  const segment = cls.segments[0];
  assert.equal(segmentKey(segment), segmentKey({ ...segment, id: "t-999" } as typeof segment));
  assert.notEqual(segmentKey(segment), segmentKey({ ...segment, text: `${segment.text} !` }));
  let doc = emptyClassStore();
  const teacher = cls.segments.filter((item) => item.track === "teacher");
  doc = mergeClassTimings(doc, cls, "teacher", [{ segmentId: teacher[0].id, startMs: 0, endMs: 900, source: "manual", confirmed: true }]).doc;
  const whisper = mergeClassTimings(doc, cls, "teacher", [
    { segmentId: teacher[0].id, startMs: 50, endMs: 950, source: "whisper", confidence: 0.9 },
    { segmentId: teacher[1].id, startMs: 1000, endMs: 1800, source: "whisper", confidence: 0.9 },
  ]);
  assert.equal(whisper.applied, 1);
  assert.equal(whisper.kept, 1, "a confirmed timing is never replaced by Whisper");
  const resolved = resolveClassTimings(cls, whisper.doc);
  assert.equal(resolved.get(teacher[0].id)?.startMs, 0);
  assert.equal(resolved.get(teacher[1].id)?.startMs, 1000);
  // Two segments with the same text are two recordings with their own timings.
  const twin = { ...teacher[1], id: "t-998" };
  const doubled = { ...cls, segments: [...cls.segments, twin] } as SongClass;
  const keys = classSegmentKeys(doubled);
  assert.notEqual(keys.get(teacher[1].id), keys.get("t-998"));
  assert.equal(keys.get("t-998"), `${segmentKey(twin)}#2`);
  const both = mergeClassTimings(emptyClassStore(), doubled, "teacher", [
    { segmentId: teacher[1].id, startMs: 1000, endMs: 1800, source: "tts" },
    { segmentId: "t-998", startMs: 90_000, endMs: 90_800, source: "tts" },
  ]).doc;
  const twins = resolveClassTimings(doubled, both);
  assert.equal(twins.get(teacher[1].id)?.startMs, 1000);
  assert.equal(twins.get("t-998")?.startMs, 90_000);
  // A model segment id never lands in the teacher map.
  const model = cls.segments.find((item) => item.track === "model")!;
  assert.equal(mergeClassTimings(doc, cls, "teacher", [{ segmentId: model.id, startMs: 0, endMs: 10, source: "whisper" }]).applied, 0);
});

test("splitBySilence finds the segment boundaries at the pauses the text lengths predict", () => {
  const hop = ENVELOPE_HOP_MS;
  const frames = (ms: number): number => Math.round(ms / hop);
  const parts: number[] = [];
  const push = (ms: number, value: number): void => {
    for (let index = 0; index < frames(ms); index += 1) parts.push(value);
  };
  // The envelope is in dB (energyEnvelope): speech about -12, pauses about -80.
  push(300, -80);
  push(2000, -12);
  push(700, -80);
  push(1000, -12);
  push(700, -80);
  push(3000, -12);
  push(300, -80);
  const pieces = splitBySilence(Float32Array.from(parts), [20, 10, 30]);
  assert.equal(pieces.length, 3);
  assert.ok(
    pieces.every((piece) => piece.confidence >= 0.75),
    "three clear pauses for three segments",
  );
  const near = (value: number, expected: number): boolean => Math.abs(value - expected) <= 200;
  assert.ok(near(pieces[0].startMs, 300), `first start ${pieces[0].startMs}`);
  assert.ok(near(pieces[1].startMs, 3000), `second start ${pieces[1].startMs}`);
  assert.ok(near(pieces[2].startMs, 4700), `third start ${pieces[2].startMs}`);
  for (let index = 1; index < pieces.length; index += 1) assert.ok(pieces[index].startMs >= pieces[index - 1].endMs, "no overlap");
  // Too few pauses: still one piece per segment, flagged low.
  const flat = splitBySilence(new Float32Array(frames(4000)).fill(-12), [1, 1, 1]);
  assert.equal(flat.length, 3);
  assert.ok(flat.every((piece) => piece.confidence < 0.6));
  assert.ok(flat[2].startMs > 2000, "proportional split over the whole clip");
  const silent = splitBySilence(new Float32Array(frames(3000)).fill(-90), [1, 1]);
  assert.equal(silent.length, 2);
  assert.ok(silent[1].startMs >= 1000 && silent[1].startMs <= 2000, `silent clip split ${JSON.stringify(silent)}`);
});

test("evaluateClassAnswer: right, wrong and don't-know for every check in the fixture", () => {
  for (const ref of allSteps(cls)) {
    if (!isCheckStep(ref.step)) continue;
    const check = ref.step.check;
    assert.equal(evaluateClassAnswer(check, correctAnswer(check)).correct, true, `${ref.step.id} right answer`);
    assert.equal(evaluateClassAnswer(check, wrongAnswer(check)).correct, false, `${ref.step.id} wrong answer`);
    const none = evaluateClassAnswer(check, null);
    assert.equal(none.correct, false);
    assert.ok(none.correctText.length > 0, `${ref.step.id} shows the right answer`);
    if (check.type === "match") {
      assert.equal(evaluateClassAnswer(check, wrongAnswer(check)).wrongPairIds.length, check.pairs.length);
    }
  }
});

/* ------------------------------------------------------------------ */
/* Engine                                                               */
/* ------------------------------------------------------------------ */

interface RunLog {
  view: ClassRunnerView;
  played: string[];
  songs: string[];
  asked: Record<string, number>;
  replays: number;
}

function runClass(
  answerFor: (check: ClassCheck, stepId: string) => ClassAnswer | null,
  options: { previewOnly?: boolean; quick?: boolean } = {},
): Promise<RunLog> {
  const played: string[] = [];
  const songs: string[] = [];
  const asked: Record<string, number> = {};
  let replays = 0;
  let wasReplaying = false;
  const runner = new ClassRunner(
    cls,
    draft.lyrics,
    {
      playSegment: async (segment) => {
        played.push(segment.id);
        return true;
      },
      playSong: async (from) => {
        songs.push(from);
        return true;
      },
      stopAudio: () => undefined,
      pauseAudio: () => undefined,
      resumeAudio: () => undefined,
    },
    { quick: !!options.quick, speed: 1, timings: new Map(), timeScale: 0.0005, tickMs: 1, previewOnly: options.previewOnly, random: () => 0.42 },
  );
  return new Promise<RunLog>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the class run did not finish")), 20_000);
    let pendingCheck = "";
    runner.subscribe((view) => {
      if (view.replaying && !wasReplaying) replays += 1;
      wasReplaying = view.replaying;
      if (view.waitingTap) setTimeout(() => runner.tapContinue(), 0);
      if (view.check && !view.check.result && !view.check.review && pendingCheck !== view.check.step.id) {
        const step = view.check.step;
        pendingCheck = step.id;
        asked[step.id] = (asked[step.id] ?? 0) + 1;
        setTimeout(() => runner.answer(answerFor(step.check, step.id)), 0);
      }
      if (!view.check) pendingCheck = "";
      if (view.status === "done") {
        clearTimeout(timer);
        resolve({ view, played, songs, asked, replays });
      }
    });
    runner.start();
  });
}

test("ClassRunner: every right answer gets praise and the class runs to the end", async () => {
  const log = await runClass((check) => correctAnswer(check));
  assert.equal(log.view.status, "done");
  assert.equal(log.view.previewEnded, false);
  const checks = allSteps(cls).filter((ref) => isCheckStep(ref.step));
  assert.deepEqual(Object.keys(log.view.results).sort(), checks.map((ref) => ref.step.id).sort());
  assert.ok(Object.values(log.view.results).every((result) => result === "correct"));
  assert.ok(log.view.lastBank.praise, "praise was said");
  assert.ok(log.view.lastBank.streak, "the third right answer in a row gets the streak phrase");
  assert.equal(log.replays, 0);
  assert.ok(log.songs.length > 0, "song lines were played");
});

test("ClassRunner: a wrong answer says 'be careful', replays the related part once and never asks again", async () => {
  const log = await runClass((check) => wrongAnswer(check));
  const checks = allSteps(cls).filter((ref) => isCheckStep(ref.step));
  assert.ok(Object.values(log.view.results).every((result) => result === "wrong"));
  for (const ref of checks) assert.equal(log.asked[ref.step.id], 1, `${ref.step.id} is asked exactly once`);
  assert.ok(log.replays >= checks.length, "each wrong answer replays its part");
  assert.ok(log.view.lastBank.wrong && log.view.lastBank.listenAgain && log.view.lastBank.continue);
  // "Don't know" uses its own phrase.
  const dontKnow = await runClass(() => null);
  assert.ok(dontKnow.view.lastBank.dontKnow);
});

test("ClassRunner: preview plays chapter 1 only", async () => {
  const log = await runClass((check) => correctAnswer(check), { previewOnly: true });
  assert.equal(log.view.previewEnded, true);
  const firstChapter = new Set((cls.chapters[0].steps ?? []).map((step) => step.id));
  assert.ok(log.view.completedSteps.every((id) => firstChapter.has(id)));
});

/* ------------------------------------------------------------------ */
/* Studio main process                                                  */
/* ------------------------------------------------------------------ */

function tone(ms: number, rate = 24_000): Int16Array {
  const out = new Int16Array(Math.round((ms * rate) / 1000));
  for (let index = 0; index < out.length; index += 1) out[index] = Math.round(8000 * Math.sin((2 * Math.PI * 440 * index) / rate));
  return out;
}

/** Gemini answers with ~0.7 s pauses between the lines of the prompt transcript. */
function fakeTransport(): { transport: TtsTransport; calls: number } {
  const state = { calls: 0 };
  const fetch: FetchLike = async (_url, init) => {
    state.calls += 1;
    const body = JSON.parse(init.body ?? "{}") as { contents: { parts: { text: string }[] }[] };
    const text = body.contents[0].parts.map((part) => part.text).join("\n");
    const lines = text.split("\n").filter((line) => line.trim().length > 0);
    const rate = 24_000;
    const chunks: Int16Array[] = [];
    const silence = new Int16Array(Math.round(0.7 * rate));
    for (const [index, line] of lines.entries()) {
      if (index) chunks.push(silence);
      chunks.push(tone(300 + line.length * 60)); // ~16 chars/s, like real speech
    }
    const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const pcm = new Int16Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    const data = Buffer.from(pcm.buffer).toString("base64");
    const answer = JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data } }] }, finishReason: "STOP" }],
    });
    return { status: 200, ok: true, text: async () => answer };
  };
  return {
    transport: { fetch, sleep: async () => undefined },
    get calls() {
      return state.calls;
    },
  };
}

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "demo-licence-2026-01",
  notes: "Silent fixture audio, cleared for internal testing.",
  audioCredit: "Silent fixture audio",
  coverCredit: "",
};

let projectId = "";

test("importing a draft with a broken class names the class instead of failing with oneOf noise", () => {
  const broken = structuredClone(draft) as unknown as Record<string, unknown>;
  const brokenClass = broken.class as Record<string, unknown>;
  delete brokenClass.bank;
  const file = path.join(workspace, "broken-class.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(broken));
  assert.throws(() => importDraftFile(file), /class/i);
});

test("a draft with a class imports; the class store starts empty and the readiness lists what is missing", () => {
  projectId = importDraftFile(draftFile).projectId;
  const detail = getProjectDetail(projectId);
  const content = detail.content as DraftContent;
  assert.equal(content.class?.segments.length, cls.segments.length);
  const state = classState(projectId, content, false);
  assert.equal(state.readiness.hasClass, true);
  assert.equal(state.readiness.complete, false);
  assert.ok(state.readiness.blockersEn.some((line) => /teacher audio is missing/.test(line)));
  assert.ok(state.readiness.blockersEn.some((line) => /model audio is missing/.test(line)));
});

test("class TTS makes one teacher and one model recording and times every segment", async () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const plan = classPlanForProject(projectId, "teacher");
  assert.equal(plan.requests, 1, "the whole teacher text is one Gemini request");
  assert.equal(classPlanForProject(projectId, "model").requests, 1, "the whole model text is one Gemini request");
  const teacherFake = fakeTransport();
  const teacher = await generateClassForProject(
    projectId,
    { track: "teacher", voices: {} },
    "test-key",
    teacherFake.transport,
    () => undefined,
    undefined,
    "gemini-3.8-flash-tts",
  );
  assert.equal(teacher.track, "teacher");
  assert.equal(teacher.timed, cls.segments.filter((segment) => segment.track === "teacher").length);
  assert.ok(teacher.durationMs > 0);
  assert.equal(teacherFake.calls, 1);
  assert.equal(teacher.requests, 1);
  assert.equal(teacher.suspectShort, false);
  const modelFake = fakeTransport();
  const model = await generateClassForProject(
    projectId,
    { track: "model", voices: {} },
    "test-key",
    modelFake.transport,
    () => undefined,
    undefined,
    "gemini-3.8-flash-tts",
  );
  assert.equal(model.timed, cls.segments.filter((segment) => segment.track === "model").length);
  assert.equal(modelFake.calls, 1);
  const doc = readClassStore(projectId);
  assert.ok(doc.tracks.teacher && doc.tracks.model, "two recordings, not one per step");
  assert.notEqual(doc.tracks.teacher.sha256, doc.tracks.model.sha256);
  const readiness = classReadiness(content, doc, true);
  assert.equal(readiness.teacher.timed, readiness.teacher.segments);
  assert.equal(readiness.model.timed, readiness.model.segments);
  assert.deepEqual(readiness.timingIssues, []);
  assert.equal(readiness.complete, true, readiness.blockersEn.join("; "));
  // Cached: generating again costs no new request.
  const again = fakeTransport();
  await generateClassForProject(projectId, { track: "teacher", voices: {} }, "test-key", again.transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  assert.equal(again.calls, 0);
});

test("the model request keeps writing order and gives slow repeat items the slow style per part", () => {
  const model = cls.segments.filter((segment) => segment.track === "model");
  const segments = [
    { ...model[0], slow: true },
    { ...model[0], id: `${model[0].id}-x`, slow: false },
  ];
  const voices = { teacher: "Kore", modelA: "Puck", modelB: "Charon" } as const;
  const body = classModelRequest(segments, voices, false) as { contents: { parts: { text: string; speech_metadata?: unknown }[] }[] };
  const parts = body.contents[0].parts;
  assert.equal(parts.length, 2);
  assert.match(JSON.stringify(parts[0].speech_metadata), /slow/i);
  assert.doesNotMatch(JSON.stringify(parts[1].speech_metadata), /slow/i);
  const fallback = classModelRequest(segments, voices, false, { ...DEFAULT_REQUEST_OPTIONS, turnForm: "transcript" }) as {
    contents: { parts: { text: string }[] }[];
  };
  const text = fallback.contents[0].parts[0].text;
  assert.match(text, /never say the tag \[slow\]/);
  assert.equal(text.split("\n").filter((line) => line.startsWith("[slow] ")).length, 1, "only the slow line is tagged");
});

test("choosing a gender in the TTS dialog picks a voice of that gender, never one another slot uses", () => {
  assert.equal(classVoiceForGender("woman", "teacher", { teacher: "Puck" }), "Kore");
  assert.equal(classVoiceForGender("woman", "teacher", { teacher: "Aoede" }), "Aoede", "a fitting voice is kept");
  assert.equal(voiceGender(classVoiceForGender("man", "modelB", { modelA: "Puck", modelB: "Kore" })), "man");
  assert.notEqual(classVoiceForGender("man", "modelB", { modelA: "Puck", modelB: "Kore" }), "Puck");
});

test("a manual nudge is kept over a later Whisper result", () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const segment = cls.segments.find((item) => item.track === "teacher")!;
  const before = resolveClassTimings(content.class, readClassStore(projectId)).get(segment.id)!;
  saveClassTimings(
    projectId,
    content,
    "teacher",
    [{ segmentId: segment.id, startMs: before.startMs + 100, endMs: before.endMs, source: "manual", confirmed: true }],
    false,
  );
  const whisper = saveClassTimings(
    projectId,
    content,
    "teacher",
    [{ segmentId: segment.id, startMs: 5, endMs: 10, source: "whisper", confidence: 0.99 }],
    false,
  );
  assert.equal(whisper.kept, 1);
  const after = resolveClassTimings(content.class, readClassStore(projectId)).get(segment.id)!;
  assert.equal(after.startMs, before.startMs + 100);
  assert.equal(after.confirmed, true);
});

function prepareSongExport(): void {
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null).media;
  const media = imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 };
  saveMedia(projectId, media, true);
  const content = getProjectDetail(projectId).content as DraftContent;
  const step = Math.floor(media.durationMs / (content.lyrics.length + 1));
  saveMarks(
    projectId,
    content.lyrics.map((line, index) => ({ lineId: line.id, startMs: index * step, endMs: null })),
    media,
    content,
  );
  saveRights(projectId, rights);
}

function exportPack(version: string): { outcome: ReturnType<typeof runExport>; lesson: Lesson; names: string[]; files: Record<string, Buffer> } {
  const outcome = runExport(
    projectId,
    { encryptionKeyId: PACK_KEY_ID, signatureKeyId: SIGNING_KEY_ID, displayVersion: version, manifestBaseUrl: "" },
    { archiveRoot },
  );
  const { plaintext } = decryptPack(fs.readFileSync(outcome.packPath), getAesKey(PACK_KEY_ID));
  const zip = readZipStrict(plaintext);
  return { outcome, lesson: JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson, names: zip.entries.map((entry) => entry.name), files: zip.files };
}

test("export: the publish switch is off by default, so the class stays out and the song still exports", () => {
  prepareSongExport();
  const gates = getProjectDetail(projectId).preflight.gates.filter(
    (gate) => !gate.ok && (EXPORT_GATES as readonly string[]).includes(gate.key) && gate.key !== "story-timed",
  );
  assert.deepEqual(gates, [], gates.map((gate) => gate.key).join(", "));
  const { outcome, lesson, names } = exportPack("1.0.0");
  assert.equal(outcome.classPublished, false);
  assert.equal(outcome.classSkippedReason, undefined);
  assert.equal(lesson.class, undefined);
  assert.equal(lesson.media.classTeacher, undefined);
  assert.ok(!names.some((name) => name.startsWith("class-")));
});

test("export: with the switch on, a complete class ships with both recordings and timed segments", () => {
  updateSettings({ publishClass: true });
  const { outcome, lesson, names, files } = exportPack("1.0.1");
  assert.equal(outcome.classPublished, true, outcome.classSkippedReason);
  assert.ok(lesson.class, "lesson.class is present");
  assert.ok(names.includes("class-teacher.mp3") && names.includes("class-model.mp3"), names.join(", "));
  const doc = readClassStore(projectId);
  assert.equal(lesson.media.classTeacher?.sha256, doc.tracks.teacher?.sha256);
  assert.equal(lesson.media.classModel?.durationMs, doc.tracks.model?.durationMs);
  assert.equal(files["class-teacher.mp3"].length, doc.tracks.teacher?.bytes);
  const published = lesson.class as SongClass;
  assert.ok(published.segments.every((segment) => typeof segment.startMs === "number" && typeof segment.endMs === "number"));
  assert.deepEqual(validateClassTimings(published, { teacher: doc.tracks.teacher!.durationMs, model: doc.tracks.model!.durationMs }), []);
});

test("JSON replace keeps the timings of unchanged segments, also when the segment list is reordered", () => {
  const next = structuredClone(getProjectDetail(projectId).content as DraftContent);
  const target = next.class!;
  const changed = target.segments.find((segment) => segment.track === "teacher" && segment.text.length > 20)!;
  changed.text = `${changed.text} (ویرایش)`;
  // Move the last segment to the front: timings follow the text, not the position.
  target.segments.unshift(target.segments.pop()!);
  const file = path.join(workspace, "replaced.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(next));
  const outcome = replaceProjectDraft(projectId, next, { rawPath: file, rawSha256: "0".repeat(64) });
  assert.ok(outcome.classSync, "the replace outcome reports the class timings");
  assert.equal(outcome.classSync.segments, target.segments.length);
  assert.equal(outcome.classSync.needTiming, 1, "only the edited segment needs a new timing");
  assert.equal(outcome.classSync.kept, target.segments.length - 1);
});

test("export: an incomplete class never blocks the song; the reason is reported", () => {
  // After the edit above one segment has no timing; also drop the model recording.
  removeClassTrack(projectId, "model");
  const { outcome, lesson, names } = exportPack("1.0.2");
  assert.equal(outcome.classPublished, false);
  assert.match(outcome.classSkippedReason ?? "", /model audio is missing/);
  assert.match(outcome.classSkippedReasonFa ?? "", /صدای گویندهٔ نمونه ساخته نشده/, "the export tab shows the reason in Persian");
  assert.equal(lesson.class, undefined);
  assert.ok(!names.some((name) => name.startsWith("class-")));
  updateSettings({ publishClass: false });
});

test("the pack ZIP accepts the two class recordings only together", () => {
  const bytes = Buffer.alloc(16, 1);
  const json = Buffer.from("{}");
  const zipped = buildZip([
    { name: "lesson.json", data: json, compress: true },
    { name: "audio.mp3", data: bytes, compress: true },
    { name: "cover.jpg", data: bytes, compress: true },
    { name: "story.mp3", data: bytes, compress: true },
    { name: "class-teacher.mp3", data: bytes, compress: true },
    { name: "class-model.mp3", data: bytes, compress: true },
  ]);
  assert.equal(readZipStrict(zipped).entries.length, 6);
  assert.throws(
    () =>
      buildZip([
        { name: "lesson.json", data: json, compress: true },
        { name: "audio.mp3", data: bytes, compress: true },
        { name: "class-teacher.mp3", data: bytes, compress: true },
      ]),
    /together/,
  );
});
