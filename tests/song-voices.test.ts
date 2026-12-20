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
import { voicesSpokenText } from "../src/shared/tts";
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
import { voicesReadiness, emptyVoicesStore, normalizeVoicesStore } from "../src/shared/voicesStore";
import { evaluateVoiceAnswer, type VoiceAnswer } from "../src/shared/voiceAnswer";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { getProjectDetail, saveMarks, saveMedia, saveRights } from "../src/main/projects";
import { readVoicesStore, removeVoiceTake, voicesState } from "../src/main/voicesStore";
import { generateVoicesForProject, voicesPlanForProject, type FetchLike, type TtsTransport } from "../src/main/tts";
import { storeVoiceRecording } from "../src/main/voices";
import { runExport } from "../src/main/exporter";
import { decryptPack } from "../src/main/crypto/pack";
import { buildZip, readZipStrict, type ZipEntryInput } from "../src/main/crypto/zip";
import { getAesKey, PACK_KEY_ID } from "../src/main/keys";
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

test("the published voices fixture passes the lesson schema and V1–V12 with the single-take audio rules", () => {
  assert.deepEqual(validateLessonStructure(publishedLesson), []);
  assert.deepEqual(validatePublishedVoices(publishedLesson), []);
  // The schema (pattern / enum / required) refuses a wrong path, a wrong mime and a missing take.
  const broken = structuredClone(publishedLesson);
  broken.voices!.audio!.path = "voice-v-1.mp3";
  assert.ok(validatePublishedVoices(broken).length > 0, "a per-box path is refused");
  const wrongMime = structuredClone(publishedLesson);
  wrongMime.voices!.audio!.mimeType = "audio/wav";
  assert.ok(validatePublishedVoices(wrongMime).length > 0, "a wrong mime is refused");
  const missing = structuredClone(publishedLesson);
  delete missing.voices!.audio;
  assert.ok(validatePublishedVoices(missing).length > 0, "a missing take is refused");
  // The V-rules repeat the take check at the semantic level (lesson validation).
  assert.ok(validateVoicesSemantics(missing.voices!, ruleContext(draft), { published: true }).some((issue) => /V11/.test(issue.message)));
  const replay = structuredClone(publishedLesson);
  (replay.voices!.boxes[1].checks[0] as VoiceCheck).replayFromMs = replay.voices!.audio!.durationMs;
  assert.deepEqual(codes(validatePublishedVoices(replay)), ["V10"]);
  // The V-rules repeat the take check at the semantic level (lesson validation).
  assert.ok(validateVoicesSemantics(broken.voices!, ruleContext(draft), { published: true }).some((issue) => /V11/.test(issue.message)));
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
  // V11 in a draft: the take belongs to the pack only.
  assert.deepEqual(
    run((v) => (v.audio = { path: "voice.mp3", mimeType: "audio/mpeg", durationMs: 1000, sha256: "a".repeat(64) })),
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

test("publishedVoices drops the scripts, keeps the single take at the section and validates against the published shape", () => {
  const take: VoiceAudio = { path: "voice.mp3", mimeType: "audio/mpeg", durationMs: 420_000, sha256: "a".repeat(64) };
  const out = publishedVoices(voices, take);
  assert.equal(out.audio?.path, "voice.mp3");
  assert.ok(out.boxes.every((box) => box.scriptFa === undefined && !("audio" in box)));
  assert.deepEqual(validateVoicesStructure(out, true), []);
  assert.deepEqual(validateVoicesStructure(out, false).length > 0, true, "a published box is no draft box");
  const lesson = { ...publishedLesson, voices: out } as Lesson;
  assert.deepEqual(validatePublishedVoices(lesson), []);
  const draftShape = cleanDraftVoices({ ...voices, audio: take });
  assert.equal(draftShape.audio, undefined, "a draft never carries the take");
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
/* Helpers (PCM for the fake Gemini answers and the Studio recorder)    */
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

test("the store normalizer keeps only a valid take and drops foreign keys", () => {
  const doc = normalizeVoicesStore({
    version: 1,
    take: { assetId: `${"ab".repeat(12)}.mp3`, sha256: "a".repeat(64), durationMs: 1000, bytes: 10, label: "x", createdAt: "", origin: "import" },
    bounds: { "v-1": { startMs: 0, endMs: 100, source: "whisper" } },
    files: { "v-1": { assetId: "zz.mp3", sha256: "x" } },
  });
  assert.ok(doc.take, "the take survives");
  assert.equal(doc.take?.origin, "import");
  assert.ok(!("bounds" in doc) && !("files" in doc), "the old per-box shape is not read");
  const broken = normalizeVoicesStore({ take: { assetId: "zz.mp3", sha256: "x" } });
  assert.equal(broken.take, undefined);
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
    state.readiness.blockersEn.some((line) => /no voice take yet/.test(line)),
    state.readiness.blockersEn.join("; "),
  );
});

test("voices TTS: every script in ONE request, one take for every box", async () => {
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
  assert.equal(result.suspectShort, false);
  const spoken = fake.texts[0];
  assert.ok(spoken.includes("باکس 1 را گفتیم، می‌رویم سراغ باکس 2:"), "the teacher says the bridge from box 1 to box 2");
  assert.ok(spoken.includes("باکس 2 را گفتیم، می‌رویم سراغ باکس 3:"), "…and from box 2 to box 3");
  assert.ok(!spoken.includes("باکس 3 را گفتیم"), "the last box has no bridge after it");
  // The renderer's copy button hands out exactly this text (shared voicesSpokenText).
  const scripts = next.voices!.boxes.map((box) => (box.scriptFa ?? "").trim());
  assert.ok(spoken.includes(voicesSpokenText(scripts)), "the request text contains the shared spoken text verbatim");
  const doc = readVoicesStore(projectId);
  assert.equal(doc.take?.origin, "tts");
  assert.equal(doc.take?.extension, "mp3");
  assert.ok((doc.take?.durationMs ?? 0) > 2000, String(doc.take?.durationMs));
  assert.deepEqual(doc.take?.order, ["v-1", "v-2", "v-3"]);
  const current = getProjectDetail(projectId).content as DraftContent;
  assert.equal(doc.take?.scriptKeys?.["v-2"], scriptKey(current.voices!.boxes[1].scriptFa));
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
    { encryptionKeyId: PACK_KEY_ID, displayVersion: version, access: "free" },
    { archiveRoot },
  );
  const { plaintext } = decryptPack(fs.readFileSync(outcome.packPath), getAesKey(PACK_KEY_ID));
  const zip = readZipStrict(plaintext);
  return { outcome, lesson: JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson, names: zip.entries.map((entry) => entry.name), files: zip.files };
}

test("export: complete voices ship the single take and pass the published rules", () => {
  prepareSongExport();
  const gate = getProjectDetail(projectId).preflight.gates.find((entry) => entry.key === "voices");
  assert.ok(gate?.ok, "the voices gate never blocks");
  const { outcome, lesson, names, files } = exportPack("1.0.1");
  assert.equal(outcome.voicesPublished, true, outcome.voicesSkippedReason);
  assert.ok(lesson.voices);
  assert.deepEqual(names.filter((name) => name.startsWith("voice")), ["voice.mp3"]);
  const doc = readVoicesStore(projectId);
  assert.equal(lesson.voices!.audio?.sha256, doc.take?.sha256);
  assert.equal(files[lesson.voices!.audio!.path].length, doc.take?.bytes);
  for (const box of lesson.voices!.boxes) assert.equal(box.scriptFa, undefined, "scripts never reach the pack");
  assert.equal(lesson.voices!.teacher?.nameFa, "سارا");
  assert.deepEqual(validatePublishedVoices(lesson), []);
});

test("export: incomplete voices never block the song; the reason is reported in Persian too", () => {
  removeVoiceTake(projectId);
  const { outcome, lesson, names } = exportPack("1.0.2");
  assert.equal(outcome.voicesPublished, false);
  assert.match(outcome.voicesSkippedReason ?? "", /no voice take/);
  assert.match(outcome.voicesSkippedReasonFa ?? "", /ویس ضبط\/ساخته نشده/);
  assert.equal(lesson.voices, undefined);
  assert.ok(!names.some((name) => name.startsWith("voice")));
  assert.equal(readVoicesStore(projectId).take, undefined);
  assert.equal(emptyVoicesStore().version, 1);
});

test("the pack ZIP takes one voice file, at most once, and no unknown voice name", () => {
  const bytes = Buffer.alloc(16, 1);
  const json = Buffer.from("{}");
  const base: ZipEntryInput[] = [
    { name: "lesson.json", data: json, compress: true },
    { name: "audio.mp3", data: bytes, compress: true },
    { name: "cover.jpg", data: bytes, compress: true },
  ];
  const take: ZipEntryInput = { name: "voice.mp3", data: bytes, compress: true };
  assert.equal(readZipStrict(buildZip([...base, take])).entries.length, 4);
  assert.throws(
    () => buildZip([...base, take, { name: "class-teacher.mp3" as ZipEntryInput["name"], data: bytes, compress: true }]),
    /unknown ZIP entry class-teacher\.mp3/,
  );
  assert.throws(() => buildZip([...base, take, { ...take, name: "voice.wav" }]), /at most one/);
  assert.throws(() => buildZip([...base, { ...take, name: "voice-v-7.mp3" as ZipEntryInput["name"] }]), /unknown voice entry/);
});

test("recording in the Studio: one take of every box, with the script fingerprints", () => {
  const content = getProjectDetail(projectId).content as DraftContent;
  const voices = content.voices!;
  storeVoiceRecording(projectId, voices, 24_000, tone(4000));
  let doc = readVoicesStore(projectId);
  const take = doc.take!;
  assert.equal(take.origin, "record");
  assert.equal(take.extension, "mp3");
  assert.ok(Math.abs(take.durationMs - 4000) < 100, String(take.durationMs));
  assert.equal(take.scriptKeys?.["v-1"], scriptKey(voices.boxes[0].scriptFa));
  assert.deepEqual(take.order, ["v-1", "v-2", "v-3"]);
  assert.equal(normalizeVoicesStore(JSON.parse(JSON.stringify(doc))).take?.origin, "record", "the origin survives a reload");
  let readiness = voicesState(projectId, content).readiness;
  assert.equal(readiness.boxes.find((box) => box.id === "v-1")?.stale, false);
  // Guards: too short, too long.
  assert.throws(() => storeVoiceRecording(projectId, voices, 24_000, tone(500)), /shorter than one second/);
  assert.throws(() => storeVoiceRecording(projectId, voices, 8000, new Int16Array(8000 * 60 * 41)), /longer than 40 minutes/);
  // A later script edit marks the take stale (notice, not a blocker).
  const edited = structuredClone(content);
  edited.voices!.boxes[0].scriptFa = `${edited.voices!.boxes[0].scriptFa} یک جملهٔ تازه.`;
  readiness = voicesReadiness(edited, doc, []);
  assert.equal(readiness.complete, true);
  assert.ok(readiness.noticesEn.some((line) => /v-1/.test(line)));
  // Re-recording replaces the take.
  storeVoiceRecording(projectId, voices, 24_000, tone(6000));
  doc = readVoicesStore(projectId);
  assert.ok(Math.abs((doc.take?.durationMs ?? 0) - 6000) < 100);
  const final = voicesState(projectId, content).readiness;
  assert.equal(final.complete, true, final.blockersEn.join("; "));
});

test("voicesSpokenText: box scripts in order, spoken bridges, ttsText cleaning", () => {
  const text = voicesSpokenText([" متنِ <اول> ", "متن دوم", "متن سوم"]);
  assert.ok(text.startsWith("متنِ اول"), `strips <> and trims: ${JSON.stringify(text.slice(0, 20))}`);
  assert.ok(text.includes("باکس 1 را گفتیم، می‌رویم سراغ باکس 2:"), "bridge 1→2");
  assert.ok(text.includes("باکس 2 را گفتیم، می‌رویم سراغ باکس 3:"), "bridge 2→3");
  assert.ok(!text.includes("باکس 3 را گفتیم"), "no bridge after the last box");
  assert.ok(text.indexOf("باکس 1 را گفتیم") < text.indexOf("متن دوم"), "scripts stay in box order around the bridge");
  assert.equal(voicesSpokenText([]), "", "no boxes → no text");
});
