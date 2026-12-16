/**
 * Teacher voices in Studio (1.0.48): rules V1–V12 and W1–W8, the store and
 * its readiness, the single Gemini request cut into one file per box, the
 * pause split of a teacher recording, the renderer cut, the import error, the
 * publish gate of the export and the pack ZIP.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent, Lesson, RightsChecklist } from "../src/shared/types";
import {
  cleanDraftVoices,
  publishedVoices,
  recordingSheet,
  renumberCheck,
  scriptKey,
  validateVoicesSemantics,
  voicesIssues,
  voicesWarnings,
  newVoiceBox,
  newVoiceCheck,
  type SongVoices,
  type VoiceAudio,
  type VoiceCheck,
  ruleContext,
} from "../src/shared/songVoices";
import { boundProblems, padBounds, voiceBoundsFromEnvelope, voicesReadiness, emptyVoicesStore, normalizeVoicesStore } from "../src/shared/voicesStore";
import { ENVELOPE_HOP_MS, energyEnvelope } from "../src/shared/autoSync";
import { evaluateVoiceAnswer, type VoiceAnswer } from "../src/shared/voiceAnswer";
import { splitBySilence } from "../src/shared/silenceSplit";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { getProjectDetail, saveMarks, saveMedia, saveRights } from "../src/main/projects";
import { readVoicesStore, removeVoiceBoxFile, saveVoiceBounds, voicesState } from "../src/main/voicesStore";
import { generateVoicesForProject, voicesPlanForProject, type FetchLike, type TtsTransport } from "../src/main/tts";
import { storeVoiceCuts, storeVoiceRecording } from "../src/main/voices";
import { runExport } from "../src/main/exporter";
import { decryptPack } from "../src/main/crypto/pack";
import { buildZip, readZipStrict, type ZipEntryInput } from "../src/main/crypto/zip";
import { getAesKey, PACK_KEY_ID, SIGNING_KEY_ID } from "../src/main/keys";
import {
  validateDraftStructure,
  validateDraftVoices,
  validateLessonSemantics,
  validateLessonStructure,
  validatePublishedVoices,
  validateVoicesStructure,
} from "../src/main/validation";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const draftFile = path.join(fixtures, "voices-quiet-step.rddraft.json");
const draft = JSON.parse(fs.readFileSync(draftFile, "utf8")) as DraftContent;
const voices = draft.voices as SongVoices;
const publishedLesson = JSON.parse(fs.readFileSync(path.join(fixtures, "voices.lesson.json"), "utf8")) as Lesson;

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-song-voices-test-"));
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

const codes = (issues: { message: string }[]): string[] => [...new Set(issues.map((issue) => issue.message.split(" ")[0]))].sort();
const withVoices = (mutate: (copy: SongVoices) => void): DraftContent => {
  const copy = structuredClone(draft);
  mutate(copy.voices!);
  return copy;
};

/* ------------------------------------------------------------------ */
/* Contract + rules                                                     */
/* ------------------------------------------------------------------ */

test("the voices draft fixture imports cleanly: schema, V1–V12, no errors", () => {
  assert.deepEqual(validateDraftStructure(draft), []);
  assert.deepEqual(validateVoicesStructure(voices, false), []);
  assert.deepEqual(validateDraftVoices(draft), []);
  assert.deepEqual(
    voicesIssues(draft).filter((issue) => issue.severity === "error"),
    [],
  );
});

test("the published voices fixture passes the lesson schema and V1–V12 with the audio rules", () => {
  assert.deepEqual(validateLessonStructure(publishedLesson), []);
  assert.deepEqual(validatePublishedVoices(publishedLesson), []);
  const broken = structuredClone(publishedLesson);
  broken.voices!.boxes[1].audio!.path = "voice-v-1.mp3";
  assert.deepEqual(codes(validatePublishedVoices(broken)), ["V11"]);
  const wrongMime = structuredClone(publishedLesson);
  wrongMime.voices!.boxes[0].audio!.mimeType = "audio/wav";
  assert.deepEqual(codes(validatePublishedVoices(wrongMime)), ["V11"]);
  const replay = structuredClone(publishedLesson);
  (replay.voices!.boxes[1].checks[0] as VoiceCheck).replayFromMs = replay.voices!.boxes[1].audio!.durationMs;
  assert.deepEqual(codes(validatePublishedVoices(replay)), ["V10"]);
  // The lesson-level semantic run includes the voices.
  assert.ok(validateLessonSemantics(broken, 4000, broken.media.audio.sha256).some((issue) => /V11/.test(issue.message)));
});

test("every rule V1–V9 fires on its own mistake", () => {
  const ctx = (content: DraftContent) => ruleContext(content);
  const run = (mutate: (copy: SongVoices) => void): string[] => {
    const content = withVoices(mutate);
    return codes(validateVoicesSemantics(content.voices!, ctx(content)));
  };
  assert.deepEqual(
    run((v) => (v.boxes[1].id = "v-1")),
    ["V1"],
  );
  assert.deepEqual(
    run((v) => (v.boxes[0].lineIds = ["line-9"])),
    ["V2"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[1].checks[0] as { lineId: string }).lineId = "line-9")),
    ["V2"],
  );
  assert.deepEqual(
    run((v) => (v.boxes[0].links = { lexemeIds: ["en:nothing"] })),
    ["V3"],
  );
  assert.deepEqual(
    run((v) => {
      delete v.boxes[2].lineIds;
      delete v.boxes[2].links;
    }),
    ["V4"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[0].checks[0] as { correctId: string }).correctId = "o-4")),
    ["V5"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[0].checks[0] as { options: { id: string; text: string }[] }).options[1].text = "پنجره را بسته نگه دار.")),
    ["V5"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[1].checks[2] as { text: string }).text = "Please be quiet.")),
    ["V6"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[1].checks[2] as { options: string[] }).options = ["quite", "quietly"])),
    ["V6"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[2].checks[0] as { pairs: { id: string }[] }).pairs[2].id = "p-5")),
    ["V7"],
  );
  assert.deepEqual(
    run((v) => ((v.boxes[0].checks[1] as { chunks: { text: string }[] }).chunks[2].text = "Keep")),
    ["V8"],
  );
  assert.deepEqual(
    run((v) => (v.boxes[0].examples![0].text = "در را باز نگه دار.")),
    ["V9"],
  );
  assert.deepEqual(
    run((v) => (v.boxes[0].titleFa = "keep alive")),
    ["V9"],
  );
  // V11 in a draft: audio belongs to the pack only.
  assert.deepEqual(
    run((v) => (v.boxes[0].audio = { path: "voice-v-1.mp3", mimeType: "audio/mpeg", durationMs: 1000, sha256: "a".repeat(64) })),
    ["V11"],
  );
});

test("warnings W1–W8 never block and name what to look at", () => {
  const few = withVoices((v) => {
    v.boxes = v.boxes.slice(0, 1);
    delete v.boxes[0].examples;
    delete v.boxes[0].scriptFa;
    v.teacher = { gender: "woman" };
  });
  // The fixture itself only lacks scripts (W5) and real lengths (W2 from the short script estimate).
  assert.deepEqual(
    codes(voicesWarnings(draft)).filter((code) => !["W2", "W5"].includes(code)),
    [],
  );
  const found = codes(voicesWarnings(few, { "v-1": 20_000 }));
  for (const code of ["W1", "W2", "W4", "W5", "W8"]) assert.ok(found.includes(code), `${code} in ${found.join(",")}`);
  assert.ok(voicesWarnings(few).every((issue) => issue.severity === "warning"));
  // W6: a box question that copies the quiz tab.
  const quiz = draft.questions.find((question) => question.type === "order");
  if (quiz && quiz.type === "order") {
    const copy = withVoices((v) => {
      (v.boxes[0].checks[1] as { chunks: { id: string; text: string }[] }).chunks = quiz.chunks.map((chunk, index) => ({
        id: `c-${index + 1}`,
        text: chunk.text,
      }));
    });
    assert.ok(codes(voicesWarnings(copy)).includes("W6"));
  }
  // W7: the same lines with the same focus.
  const twice = withVoices((v) => {
    v.boxes[1].focus = v.boxes[0].focus;
    v.boxes[1].lineIds = [...(v.boxes[0].lineIds ?? [])];
  });
  assert.ok(codes(voicesWarnings(twice)).includes("W7"));
  // W2/W3 use the real durations when the Studio knows them.
  assert.ok(codes(voicesWarnings(draft, { "v-1": 30_000 })).includes("W2"));
  assert.ok(codes(voicesWarnings(draft, { "v-1": 239_000, "v-2": 239_000, "v-3": 239_000, "v-4": 239_000 })).includes("W3") === false);
});

test("publishedVoices drops the scripts, adds one audio per box and validates against the published shape", () => {
  const audio = new Map<string, VoiceAudio>(
    voices.boxes.map((box, index) => [
      box.id,
      { path: `voice-${box.id}.mp3`, mimeType: "audio/mpeg", durationMs: 90_000 + index, sha256: String(index).repeat(64) },
    ]),
  );
  const out = publishedVoices(voices, audio);
  assert.ok(out.boxes.every((box) => box.scriptFa === undefined && box.audio));
  assert.deepEqual(validateVoicesStructure(out, true), []);
  assert.deepEqual(validateVoicesStructure(out, false).length > 0, true, "a published box is no draft box");
  const lesson = { ...publishedLesson, voices: out } as Lesson;
  assert.deepEqual(validatePublishedVoices(lesson), []);
  const draftShape = cleanDraftVoices({ ...voices, boxes: voices.boxes.map((box) => ({ ...box, audio: audio.get(box.id) })) });
  assert.ok(draftShape.boxes.every((box) => box.audio === undefined));
});

test("evaluateVoiceAnswer works for every voice check type (right, wrong, don't know)", () => {
  const right = (check: VoiceCheck): VoiceAnswer => {
    switch (check.type) {
      case "choice":
      case "listen":
        return { type: check.type, optionId: check.correctId };
      case "truefalse":
        return { type: "truefalse", value: check.answer };
      case "blank":
        return { type: "blank", text: ` ${check.answers[0].toUpperCase()}.` };
      case "match":
        return { type: "match", pairs: Object.fromEntries(check.pairs.map((pair) => [pair.id, pair.id])) };
      case "order":
        return { type: "order", order: check.chunks.map((chunk) => chunk.id) };
    }
  };
  const seen = new Set<string>();
  for (const box of voices.boxes) {
    for (const check of box.checks) {
      seen.add(check.type);
      assert.equal(evaluateVoiceAnswer(check, right(check)).correct, true, `${box.id} ${check.type}`);
      const none = evaluateVoiceAnswer(check, null);
      assert.equal(none.correct, false);
      assert.ok(none.correctText.length > 0);
    }
  }
  assert.deepEqual([...seen].sort(), ["blank", "choice", "listen", "match", "order", "truefalse"]);
});

test("editor helpers: new boxes and checks, renumbering keeps the right answer", () => {
  const box = newVoiceBox("v-4", "line-1");
  assert.equal(box.checks.length, 1);
  for (const type of ["choice", "listen", "truefalse", "blank", "match", "order"] as const) assert.equal(newVoiceCheck(type, "line-1").type, type);
  const check = newVoiceCheck("choice") as Extract<VoiceCheck, { type: "choice" }>;
  check.options = [
    { id: "o-1", text: "a" },
    { id: "o-3", text: "c" },
  ];
  check.correctId = "o-3";
  const renumbered = renumberCheck(check) as typeof check;
  assert.deepEqual(
    renumbered.options.map((option) => option.id),
    ["o-1", "o-2"],
  );
  assert.equal(renumbered.correctId, "o-2");
  assert.notEqual(scriptKey("سلام  دنیا"), scriptKey("سلام دنیا!"));
  assert.equal(scriptKey("سلام  دنیا"), scriptKey(" سلام دنیا "));
  assert.match(recordingSheet(draft), /v-1/);
});

/* ------------------------------------------------------------------ */
/* Boundaries                                                           */
/* ------------------------------------------------------------------ */

function tone(ms: number, rate = 24_000): Int16Array {
  const out = new Int16Array(Math.round((ms / 1000) * rate));
  for (let index = 0; index < out.length; index += 1) out[index] = Math.round(8000 * Math.sin((2 * Math.PI * 440 * index) / rate));
  return out;
}

function join(parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** A teacher speaking: sentences with 0.5 s pauses inside a box, 2 s between boxes. */
function speech(boxes: number[][], rate = 24_000, betweenMs = 2000): Int16Array {
  const parts: Int16Array[] = [new Int16Array(Math.round(0.3 * rate))];
  boxes.forEach((sentences, boxIndex) => {
    if (boxIndex) parts.push(new Int16Array(Math.round((betweenMs / 1000) * rate)));
    sentences.forEach((ms, index) => {
      if (index) parts.push(new Int16Array(Math.round(0.5 * rate)));
      parts.push(tone(ms, rate));
    });
  });
  parts.push(new Int16Array(Math.round(0.3 * rate)));
  return join(parts);
}

test("the pause split finds the two-second pauses between boxes, not the sentence pauses inside them", () => {
  const rate = 16_000;
  const pcm = speech(
    [
      [4000, 3000, 5000],
      [6000, 2000],
      [3000, 3000, 3000, 3000],
    ],
    rate,
  );
  const durationMs = Math.round((pcm.length / rate) * 1000);
  // Expected lengths are deliberately wrong: the long pauses still win.
  const bounds = voiceBoundsFromEnvelope(["v-1", "v-2", "v-3"], energyEnvelope(pcm, rate), [10, 10, 10], durationMs);
  assert.equal(bounds.length, 3);
  const box1End = 300 + 4000 + 500 + 3000 + 500 + 5000;
  const box2Start = box1End + 2000;
  const box2End = box2Start + 6000 + 500 + 2000;
  assert.ok(Math.abs(bounds[0].endMs - box1End) < 600, `v-1 ends at ${bounds[0].endMs}, speech ends at ${box1End}`);
  assert.ok(Math.abs(bounds[1].startMs - box2Start) < 400, `v-2 starts at ${bounds[1].startMs}, speech at ${box2Start}`);
  assert.ok(Math.abs(bounds[1].endMs - box2End) < 600);
  assert.ok(bounds.every((bound) => bound.confidence === 0.8));
  assert.deepEqual(boundProblems(["v-1", "v-2", "v-3"], Object.fromEntries(bounds.map((bound) => [bound.boxId, bound])), durationMs), []);
  // Short pauses everywhere (no clear box pause): low confidence, still ordered.
  const flat = speech([[4000], [4000], [4000]], rate, 600);
  const guessed = voiceBoundsFromEnvelope(["v-1", "v-2", "v-3"], energyEnvelope(flat, rate), [1, 1, 1], Math.round((flat.length / rate) * 1000));
  assert.ok(guessed.every((bound) => bound.confidence === 0.4));
  assert.ok(guessed[0].endMs <= guessed[1].startMs && guessed[1].endMs <= guessed[2].startMs);
});

test("padBounds gives air around Whisper bounds but never crosses the middle of a gap", () => {
  const padded = padBounds(
    [
      { id: "v-2", startMs: 10_000, endMs: 20_000 },
      { id: "v-1", startMs: 1_000, endMs: 9_600 },
    ],
    21_000,
  );
  assert.deepEqual(
    padded.map((entry) => entry.id),
    ["v-1", "v-2"],
  );
  assert.equal(padded[0].startMs, 750);
  assert.equal(padded[0].endMs, 9_800);
  assert.equal(padded[1].startMs, 9_800);
  assert.equal(padded[1].endMs, 20_450);
  assert.match(
    boundProblems(["v-1", "v-2"], { "v-1": { startMs: 0, endMs: 5000, source: "manual" }, "v-2": { startMs: 4000, endMs: 9000, source: "manual" } }, 9000)[0],
    /overlaps/,
  );
});

test("the store normalizer drops foreign keys and broken entries", () => {
  const doc = normalizeVoicesStore({
    version: 1,
    bounds: { "v-1": { startMs: 0, endMs: 100, source: "whisper" }, "v-9": { startMs: 0, endMs: 1 }, "v-2": { startMs: 5, endMs: 1 } },
    files: { "v-1": { assetId: "zz.mp3", sha256: "x" } },
  });
  assert.deepEqual(Object.keys(doc.bounds), ["v-1"]);
  assert.deepEqual(doc.files, {});
});

/* ------------------------------------------------------------------ */
/* Project flow                                                         */
/* ------------------------------------------------------------------ */

/** Gemini answers with 0.5 s pauses between sentences and 2 s between the blank-line sections. */
function fakeTransport(): { transport: TtsTransport; calls: number; texts: string[] } {
  const state = { calls: 0, texts: [] as string[] };
  const fetch: FetchLike = async (_url, init) => {
    state.calls += 1;
    const body = JSON.parse(init.body ?? "{}") as { contents: { parts: { text: string }[] }[] };
    const text = body.contents[0].parts.map((part) => part.text).join("\n");
    state.texts.push(text);
    const sections = text.split(/\n\s*\n/).map((section) => section.split(/[.!؟?]\s+/).filter((sentence) => sentence.trim()));
    const pcm = speech(
      sections.map((sentences) => sentences.map((sentence) => 300 + [...sentence].length * 60)),
      24_000,
    );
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
    get texts() {
      return state.texts;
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

test("importing a draft with broken voices names the voices instead of failing with oneOf noise", () => {
  const broken = structuredClone(draft) as unknown as { voices: { boxes: Record<string, unknown>[] } };
  delete broken.voices.boxes[0].noteFa;
  const file = path.join(workspace, "broken-voices.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(broken));
  assert.throws(() => importDraftFile(file), /voices/i);
});

test("a draft with voices imports; the store starts empty and the readiness lists every box without audio", () => {
  projectId = importDraftFile(draftFile).projectId;
  const content = getProjectDetail(projectId).content as DraftContent;
  assert.equal(content.voices?.boxes.length, 3);
  const state = voicesState(projectId, content);
  assert.equal(state.readiness.hasVoices, true);
  assert.equal(state.readiness.complete, false);
  assert.ok(
    state.readiness.blockersEn.some((line) => /3 box\(es\) have no audio/.test(line)),
    state.readiness.blockersEn.join("; "),
  );
});

test("voices TTS: every script in ONE request, cut into one file per box at the two-second pauses", async () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  // v-2 and v-3 have no script in the fixture: the plan names them and generation refuses.
  const plan = voicesPlanForProject(projectId);
  assert.equal(plan.requests, 1);
  assert.deepEqual(plan.missingScripts, ["v-2", "v-3"]);
  await assert.rejects(
    generateVoicesForProject(projectId, {}, "test-key", fakeTransport().transport, () => undefined, undefined, "gemini-3.8-flash-tts"),
    /scriptFa/,
  );
  // Give every box a script (as the content agent will) and replace the draft content in place.
  const next = structuredClone(content);
  next.voices!.boxes[1].scriptFa = "این دو کلمه خیلی شبیه هم هستند. quiet یعنی آرام. quite یعنی کاملاً یا نسبتاً. با دقت گوش کن.";
  next.voices!.boxes[2].scriptFa = "خواننده از یک قدم آرام حرف می‌زند. منظورش شروع کوچک است. هر تغییر بزرگ با یک قدم شروع می‌شود.";
  const { replaceProjectDraft } = await import("../src/main/projects");
  replaceProjectDraft(projectId, next, { rawPath: draftFile, rawSha256: "0".repeat(64) });
  const fake = fakeTransport();
  const result = await generateVoicesForProject(projectId, {}, "test-key", fake.transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  assert.equal(fake.calls, 1, "one Gemini request for all boxes");
  assert.equal(result.boxes, 3);
  assert.equal(result.lowConfidence, 0);
  assert.equal(result.suspectShort, false);
  assert.equal(fake.texts[0].split(/\n\s*\n/).length, 3, "the boxes are separated by blank lines");
  const doc = readVoicesStore(projectId);
  assert.equal(doc.source?.origin, "tts");
  assert.deepEqual(Object.keys(doc.files).sort(), ["v-1", "v-2", "v-3"]);
  assert.ok(Object.values(doc.files).every((file) => file.origin === "cut" && file.extension === "mp3" && file.durationMs > 2000));
  const fresh = getProjectDetail(projectId).content as DraftContent;
  const readiness = voicesReadiness(fresh, doc, validateDraftVoices(fresh));
  assert.equal(readiness.complete, true, readiness.blockersEn.join("; "));
  assert.deepEqual(readiness.noticesEn, []);
  // Cached: generating again costs no request.
  const again = fakeTransport();
  await generateVoicesForProject(projectId, {}, "test-key", again.transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  assert.equal(again.calls, 0);
  // A later script edit marks the box voice stale (notice, not a blocker).
  const edited = structuredClone(fresh);
  edited.voices!.boxes[0].scriptFa = `${edited.voices!.boxes[0].scriptFa} یک جملهٔ تازه.`;
  const staleness = voicesReadiness(edited, doc, []);
  assert.equal(staleness.complete, true);
  assert.ok(staleness.noticesEn.some((line) => /v-1/.test(line)));
});

test("moving a bound asks for a new cut; the renderer cut stores each slice as the box's own MP3", () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const bound = readVoicesStore(projectId).bounds["v-2"];
  saveVoiceBounds(projectId, [{ boxId: "v-2", startMs: bound.startMs + 100, endMs: bound.endMs, source: "manual", confirmed: true }], false);
  let readiness = voicesState(projectId, content).readiness;
  assert.ok(readiness.boxes.find((box) => box.id === "v-2")?.recut);
  // A later automatic split keeps the manual bound.
  const kept = saveVoiceBounds(projectId, [{ boxId: "v-2", startMs: 0, endMs: 5000, source: "silence" }], false);
  assert.equal(kept.kept, 1);
  storeVoiceCuts(projectId, 24_000, [{ boxId: "v-2", pcm: tone(3000) }]);
  readiness = voicesState(projectId, content).readiness;
  const v2 = readiness.boxes.find((box) => box.id === "v-2")!;
  assert.equal(v2.recut, false);
  assert.ok(Math.abs((v2.file?.durationMs ?? 0) - 3000) < 100);
  assert.throws(() => storeVoiceCuts(projectId, 24_000, [{ boxId: "v-5", pcm: tone(1000) }]), /boundary/);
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
    { encryptionKeyId: PACK_KEY_ID, signatureKeyId: SIGNING_KEY_ID, displayVersion: version, manifestBaseUrl: "", access: "free" },
    { archiveRoot },
  );
  const { plaintext } = decryptPack(fs.readFileSync(outcome.packPath), getAesKey(PACK_KEY_ID));
  const zip = readZipStrict(plaintext);
  return { outcome, lesson: JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson, names: zip.entries.map((entry) => entry.name), files: zip.files };
}

test("export: complete voices always ship one file per box and pass the published rules", () => {
  prepareSongExport();
  const gate = getProjectDetail(projectId).preflight.gates.find((entry) => entry.key === "voices");
  assert.ok(gate?.ok, "the voices gate never blocks");
  const { outcome, lesson, names, files } = exportPack("1.0.1");
  assert.equal(outcome.voicesPublished, true, outcome.voicesSkippedReason);
  assert.ok(lesson.voices);
  assert.deepEqual(names.filter((name) => name.startsWith("voice-")).sort(), ["voice-v-1.mp3", "voice-v-2.mp3", "voice-v-3.mp3"]);
  const doc = readVoicesStore(projectId);
  for (const box of lesson.voices!.boxes) {
    assert.equal(box.scriptFa, undefined, "scripts never reach the pack");
    assert.equal(box.audio?.sha256, doc.files[box.id].sha256);
    assert.equal(files[box.audio!.path].length, doc.files[box.id].bytes);
  }
  assert.equal(lesson.voices!.teacher?.nameFa, "سارا");
  assert.deepEqual(validatePublishedVoices(lesson), []);
});

test("export: incomplete voices never block the song; the reason is reported in Persian too", () => {
  removeVoiceBoxFile(projectId, "v-3");
  const { outcome, lesson, names } = exportPack("1.0.2");
  assert.equal(outcome.voicesPublished, false);
  assert.match(outcome.voicesSkippedReason ?? "", /v-3/);
  assert.match(outcome.voicesSkippedReasonFa ?? "", /باکس صدا ندارد/);
  assert.equal(lesson.voices, undefined);
  assert.ok(!names.some((name) => name.startsWith("voice-")));
  assert.deepEqual(readVoicesStore(projectId).files["v-3"], undefined);
  assert.equal(emptyVoicesStore().version, 1);
});

test("the pack ZIP takes up to six box voices, each at most once, and no unknown voice name", () => {
  const bytes = Buffer.alloc(16, 1);
  const json = Buffer.from("{}");
  const base: ZipEntryInput[] = [
    { name: "lesson.json", data: json, compress: true },
    { name: "audio.mp3", data: bytes, compress: true },
    { name: "cover.jpg", data: bytes, compress: true },
    { name: "story.mp3", data: bytes, compress: true },
  ];
  const all = [1, 2, 3, 4, 5, 6].map((index) => ({ name: `voice-v-${index}.mp3` as ZipEntryInput["name"], data: bytes, compress: true }));
  assert.equal(readZipStrict(buildZip([...base, ...all])).entries.length, 10);
  assert.throws(() => buildZip([...base, ...all, { name: "class-teacher.mp3" as ZipEntryInput["name"], data: bytes, compress: true }]), /2\.\.10 entries/);
  assert.throws(() => buildZip([...base.slice(0, 2), all[0], { ...all[0], name: "voice-v-1.wav" }]), /at most one/);
  assert.throws(() => buildZip([...base.slice(0, 2), { ...all[0], name: "voice-v-7.mp3" as ZipEntryInput["name"] }]), /unknown voice entry/);
});

test("recording in the Studio (1.0.49): a box take becomes that box's MP3; a take of every box becomes the single recording", () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const voices = content.voices!;
  // One box: stored as the box's own file, marked as recorded, with the script fingerprint, and kept out of the cut.
  storeVoiceRecording(projectId, voices, { kind: "box", boxId: "v-1" }, 24_000, tone(4000));
  let doc = readVoicesStore(projectId);
  const v1 = doc.files["v-1"];
  assert.equal(v1.origin, "record");
  assert.equal(v1.extension, "mp3");
  assert.ok(Math.abs(v1.durationMs - 4000) < 100, String(v1.durationMs));
  assert.equal(v1.scriptKey, scriptKey(voices.boxes[0].scriptFa));
  assert.equal(normalizeVoicesStore(JSON.parse(JSON.stringify(doc))).files["v-1"].origin, "record", "the origin survives a reload");
  let readiness = voicesState(projectId, content).readiness;
  const status = readiness.boxes.find((box) => box.id === "v-1")!;
  assert.equal(status.stale, false);
  assert.equal(status.recut, false);
  // Guards: unknown box, too short, too long.
  assert.throws(() => storeVoiceRecording(projectId, voices, { kind: "box", boxId: "v-9" }, 24_000, tone(2000)), /unknown box/);
  assert.throws(() => storeVoiceRecording(projectId, voices, { kind: "box", boxId: "v-1" }, 24_000, tone(500)), /shorter than one second/);
  assert.throws(() => storeVoiceRecording(projectId, voices, { kind: "box", boxId: "v-1" }, 8000, new Int16Array(8000 * 60 * 16)), /longer than 15 minutes/);
  // Every box in one take: the new single recording with the box order and fingerprints; the old bounds go.
  storeVoiceRecording(projectId, voices, { kind: "source" }, 24_000, tone(6000));
  doc = readVoicesStore(projectId);
  assert.equal(doc.source?.origin, "record");
  assert.deepEqual(doc.source?.order, ["v-1", "v-2", "v-3"]);
  assert.equal(doc.source?.scriptKeys?.["v-2"], scriptKey(voices.boxes[1].scriptFa));
  assert.deepEqual(doc.bounds, {});
  assert.equal(normalizeVoicesStore(JSON.parse(JSON.stringify(doc))).source?.origin, "record");
  // Box files cut from the old recording now ask for a new cut (a notice); the recorded box is untouched.
  readiness = voicesState(projectId, content).readiness;
  assert.ok(readiness.boxes.find((box) => box.id === "v-2")?.recut, "v-2 was cut from the old recording");
  assert.equal(readiness.boxes.find((box) => box.id === "v-1")?.recut, false);
  // A cut of the recorded source carries its fingerprints like a Gemini one (v-3 was removed by the export test).
  saveVoiceBounds(projectId, [{ boxId: "v-3", startMs: 3000, endMs: 6000, source: "manual", confirmed: true }], false);
  storeVoiceCuts(projectId, 24_000, [{ boxId: "v-3", pcm: tone(3000) }]);
  doc = readVoicesStore(projectId);
  assert.equal(doc.files["v-3"].scriptKey, scriptKey(voices.boxes[2].scriptFa));
  assert.equal(doc.files["v-3"].cutFrom?.sourceSha, doc.source?.sha256);
  readiness = voicesState(projectId, content).readiness;
  assert.equal(readiness.complete, true, readiness.blockersEn.join("; "));
});

test("splitBySilence finds the box boundaries at the pauses the text lengths predict", () => {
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
    "three clear pauses for three pieces",
  );
  const near = (value: number, expected: number): boolean => Math.abs(value - expected) <= 200;
  assert.ok(near(pieces[0].startMs, 300), `first start ${pieces[0].startMs}`);
  assert.ok(near(pieces[1].startMs, 3000), `second start ${pieces[1].startMs}`);
  assert.ok(near(pieces[2].startMs, 4700), `third start ${pieces[2].startMs}`);
  for (let index = 1; index < pieces.length; index += 1) assert.ok(pieces[index].startMs >= pieces[index - 1].endMs, "no overlap");
  // Too few pauses: still one piece per box, flagged low.
  const flat = splitBySilence(new Float32Array(frames(4000)).fill(-12), [1, 1, 1]);
  assert.equal(flat.length, 3);
  assert.ok(flat.every((piece) => piece.confidence < 0.6));
  assert.ok(flat[2].startMs > 2000, "proportional split over the whole clip");
  const silent = splitBySilence(new Float32Array(frames(3000)).fill(-90), [1, 1]);
  assert.equal(silent.length, 2);
  assert.ok(silent[1].startMs >= 1000 && silent[1].startMs <= 2000, `silent clip split ${JSON.stringify(silent)}`);
});
