import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ReetalkDraft, ReetalkDialogue } from "../src/shared/types";
import { decryptPack } from "../src/main/crypto/pack";
import { readZipStrict, ZIP_MAX_TOTAL } from "../src/main/crypto/zip";
import { closeDatabase, openDatabase } from "../src/main/db";
import { setContentAccess } from "../src/main/contentAccess";
import { runQuickExport, verifyExport } from "../src/main/exporter";
import { importDraftFile, replaceDraftFile } from "../src/main/import";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";
import { COVER_LIMITS, coverDimensions, importAudio, importCover, withMeasuredDuration } from "../src/main/media";
import {
  distributeMarks,
  getProjectDetail,
  preflight,
  readPayload,
  saveContent,
  saveMarks,
  saveMedia,
  projectPackageDir,
} from "../src/main/projects";
import {
  REETALK_MIN_TURNS,
  REETALK_MIN_TURNS_PER_SPEAKER,
  validateReeTalkDraft,
  validateReeTalkDialogue,
} from "../src/main/reetalk";
import { computeStats } from "../src/main/stats";
import { updateSettings } from "../src/main/settings";
import { newAjv } from "../src/main/validation";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-reetalk-test-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

/** A contract-valid two-speaker dialogue: 12 turns, 6 per speaker. */
function makeDraft(): ReetalkDraft {
  const words = [
    {
      id: "word-hello",
      text: "hello",
      pronunciation: { faReading: "هِلو", ipa: "həˈloʊ" },
      meaning: { fa: "سلام", en: "hello" },
      example: { text: "Hello there, my friend", translation: { fa: "سلام دوست من", en: "Hello there, my friend" } },
    },
  ];
  const turns = Array.from({ length: 12 }, (_, index) => {
    const speakerId = index % 2 === 0 ? "sp-ana" : "sp-ben";
    const text = `turn number ${index + 1} my friend`;
    return {
      id: `turn-${String(index + 1).padStart(2, "0")}`,
      speakerId,
      text,
      translation: { fa: `نوبت ${index + 1}`, en: `turn ${index + 1}` },
      tokens: ["turn", "number", String(index + 1), "my", "friend"].map((surface) => ({
        surface,
        gloss: { fa: surface, en: surface },
      })),
    };
  });
  const question = (id: string, stage: "gist" | "detail" | "review") => ({
    id,
    stage,
    type: "multiple_choice" as const,
    prompt: { fa: "سؤال فارسی", en: "The English question" },
    options: [
      { id: `${id}-a`, text: { fa: "گزینه یک", en: "first option" } },
      { id: `${id}-b`, text: { fa: "گزینه دو", en: "second option" } },
    ],
    correctOptionId: `${id}-a`,
    explanation: { fa: "توضیح", en: "because" },
    evidenceTurnIds: ["turn-01"],
  });
  return {
    draftSchemaVersion: 1,
    contentType: "reetalk",
    dialogueId: "en-t02-s01",
    categoryId: "daily-life",
    targetLanguage: "en",
    locale: "en-US",
    level: "A2",
    title: { fa: "سلام و احوالپرسی", en: "Greetings" },
    objective: { fa: "یادگیری احوالپرسی", en: "Learn how to greet" },
    speakers: [
      { id: "sp-ana", name: "Ana", gender: "woman" },
      { id: "sp-ben", name: "Ben", gender: "man" },
    ],
    turns,
    learning: {
      words,
      grammar: [
        {
          id: "gram-present",
          title: { fa: "زمان حال ساده", en: "Present simple" },
          explanation: { fa: "توضیح دستوری", en: "grammar explanation" },
          example: { text: "I am Ana", translation: { fa: "من آنا هستم", en: "I am Ana" } },
          takeaway: { fa: "نکته", en: "takeaway" },
          tables: [
            {
              title: { fa: "جدول ضمایر", en: "Pronoun table" },
              columns: [{ fa: "ضمیر", en: "pronoun" }],
              rows: [[{ text: "I" }]],
            },
          ],
        },
      ],
      sentences: [
        {
          id: "phrase-how",
          kind: "expression",
          text: "how are you",
          pronunciation: { faReading: "هاو آر یو", ipa: "haʊ ɑːr juː" },
          meaning: { fa: "حال تو چطور است", en: "how are you" },
          context: { fa: "در سلام", en: "when greeting" },
          example: { text: "How are you today", translation: { fa: "امروز حال تو چطور است", en: "How are you today" } },
        },
      ],
      notes: [],
      questions: [question("q-gist", "gist"), question("q-detail", "detail")],
    },
  };
}

/** A PNG signature + IHDR claiming width × height, padded with `pad` bytes. */
function pngHeader(width: number, height: number, pad: number): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "ascii");
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(pad, 7)]);
}

test("cover pixel size is read from the header without decoding", () => {
  assert.deepEqual(coverDimensions(pngHeader(1600, 900, 8)), { width: 1600, height: 900 });
  // Baseline JPEG: SOI, APP0 (16 bytes), SOF0 with 1080 × 1920.
  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x07, 0x80, 0x04, 0x38, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
  assert.deepEqual(coverDimensions(jpeg), { width: 1080, height: 1920 });
  // WebP VP8X canvas 2048 × 1024.
  const webp = Buffer.alloc(30);
  webp.write("RIFF", 0, "ascii");
  webp.write("WEBP", 8, "ascii");
  webp.write("VP8X", 12, "ascii");
  webp.writeUIntLE(2047, 24, 3);
  webp.writeUIntLE(1023, 27, 3);
  assert.deepEqual(coverDimensions(webp), { width: 2048, height: 1024 });
  assert.equal(coverDimensions(Buffer.from("not an image")), null);
});

let projectId = "";
let draftBytes = Buffer.alloc(0);

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("a contract-valid ReeTalk draft passes validation; broken ones do not", () => {
  const draft = makeDraft();
  assert.deepEqual(validateReeTalkDraft(draft).filter((issue) => issue.severity === "error"), []);

  const badTokens = makeDraft();
  badTokens.turns[0].text = "something else entirely";
  assert.ok(validateReeTalkDraft(badTokens).some((issue) => issue.message.includes("do not reconstruct")));

  const oneSpeaker = makeDraft();
  oneSpeaker.speakers = [oneSpeaker.speakers[0]];
  assert.ok(validateReeTalkDraft(oneSpeaker).some((issue) => issue.message.includes("exactly two speakers")));

  const noGist = makeDraft();
  noGist.learning.questions = noGist.learning.questions.filter((question) => question.stage !== "gist");
  assert.ok(validateReeTalkDraft(noGist).some((issue) => issue.message.includes("gist question")));

  const tooFewTurns = makeDraft();
  tooFewTurns.turns = tooFewTurns.turns.slice(0, REETALK_MIN_TURNS - 1);
  assert.ok(validateReeTalkDraft(tooFewTurns).some((issue) => issue.message.includes("8–120 turns")));
});

test("turn limits: 8 turns with 4 per speaker is the accepted minimum", () => {
  assert.equal(REETALK_MIN_TURNS, 8);
  assert.equal(REETALK_MIN_TURNS_PER_SPEAKER, 4);

  // Alternating speakers → exactly 4 + 4.
  const eight = makeDraft();
  eight.turns = eight.turns.slice(0, 8);
  assert.deepEqual(validateReeTalkDraft(eight).filter((issue) => issue.severity === "error"), []);

  // Eight turns but split 5 + 3: the per-speaker floor still applies.
  const lopsided = makeDraft();
  lopsided.turns = lopsided.turns.slice(0, 8).map((turn, index) => ({
    ...turn,
    speakerId: index < 5 ? "sp-ana" : "sp-ben",
  }));
  const lopsidedIssues = validateReeTalkDraft(lopsided);
  assert.ok(lopsidedIssues.some((issue) => issue.message.includes('"sp-ben" has 3 turns; at least 4')));
  assert.ok(!lopsidedIssues.some((issue) => issue.message.includes("8–120 turns")));

  const tooMany = makeDraft();
  const template = tooMany.turns[0];
  tooMany.turns = Array.from({ length: 121 }, (_, index) => ({
    ...template,
    id: `turn-${index + 1}`,
    speakerId: index % 2 === 0 ? "sp-ana" : "sp-ben",
  }));
  assert.ok(validateReeTalkDraft(tooMany).some((issue) => issue.message.includes("found 121")));
});

test("the authored reetalk-docs scenario en-t01-s01 (8 turns) validates and imports", () => {
  // Byte-for-byte copy of reetalk-docs `سناریو/انگلیسی/01 - معرفی و آشنایی/01 - اولین سلام سارا و امیر.json`;
  // it used to fail with "a dialogue needs 10–120 turns, found 8".
  const source = path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json");
  const draft = JSON.parse(fs.readFileSync(source, "utf8")) as ReetalkDraft;
  assert.equal(draft.turns.length, 8);
  assert.deepEqual(validateReeTalkDraft(draft), []);

  // Import exactly as the operator does: the file keeps its plain `.json` name.
  const target = path.join(workspace, "01 - اولین سلام سارا و امیر.json");
  fs.copyFileSync(source, target);
  const result = importDraftFile(target);
  assert.equal(result.songId, "en-t01-s01");
  const detail = getProjectDetail(result.projectId);
  assert.equal(detail.summary.kind, "reetalk");
  assert.equal(detail.summary.lineCount, 8);
  assert.equal(detail.summary.state, "raw-imported");
});

test("importing the draft creates a separate ReeTalk project", () => {
  const draft = makeDraft();
  draftBytes = Buffer.from(JSON.stringify(draft, null, 2), "utf8");
  const filePath = path.join(workspace, "greeting.reetalkdraft.json");
  fs.writeFileSync(filePath, draftBytes);

  const result = importDraftFile(filePath);
  projectId = result.projectId;
  assert.equal(result.songId, "en-t02-s01");
  const detail = getProjectDetail(projectId);
  assert.equal(detail.summary.kind, "reetalk");
  assert.equal(detail.summary.songId, "en-t02-s01");
  assert.equal(detail.summary.state, "raw-imported");
  assert.equal(detail.summary.lineCount, 12);
  assert.equal(detail.summary.title, "سلام و احوالپرسی");
  assert.equal((detail.content as ReetalkDraft).contentType, "reetalk");
  assert.ok(fs.existsSync(detail.rawJsonPath), "the original draft bytes are snapshotted");
});

test("ReeTalk content is editable in the studio, identity stays fixed", () => {
  // A song payload (or junk) can never overwrite a dialogue.
  assert.throws(() => saveContent(projectId, {} as never), /ReeTalk dialogue/);
  const original = getProjectDetail(projectId).content as ReetalkDraft;
  const renamed = structuredClone(original);
  renamed.dialogueId = "en-t02-s02";
  assert.throws(() => saveContent(projectId, renamed), /dialogueId is immutable/);

  // Edit a card and link it to the turns it comes from.
  const edited = structuredClone(original);
  edited.learning.words[0].meaning.fa = "سلام (ویرایش‌شده)";
  edited.learning.words[0].evidenceTurnIds = [edited.turns[0].id];
  edited.learning.grammar[0].evidenceTurnIds = [edited.turns[1].id, edited.turns[2].id];
  const saved = saveContent(projectId, edited).content as ReetalkDraft;
  assert.equal(saved.learning.words[0].meaning.fa, "سلام (ویرایش‌شده)");
  assert.deepEqual(saved.learning.grammar[0].evidenceTurnIds, [edited.turns[1].id, edited.turns[2].id]);
  assert.deepEqual(validateReeTalkDraft(saved).filter((issue) => issue.severity === "error"), []);

  // A link to a turn that does not exist is a content error (export gate).
  const broken = structuredClone(saved);
  broken.learning.sentences[0].evidenceTurnIds = ["no-such-turn"];
  assert.ok(validateReeTalkDraft(broken).some((issue) => issue.path === "$.learning.sentences[0].evidenceTurnIds[0]"));
  const brokenNote = structuredClone(saved);
  brokenNote.learning.notes = [
    { id: "note-greet", kind: "culture", title: { fa: "سلام", en: "Greeting" }, body: { fa: "سلام کوتاه رایج است.", en: "A short hello is common." }, evidenceTurnIds: ["no-such-turn"] },
  ];
  assert.ok(validateReeTalkDraft(brokenNote).some((issue) => issue.path === "$.learning.notes[0].evidenceTurnIds[0]"));
});

test("marks only accept dialogue turn ids", () => {
  const detail = getProjectDetail(projectId);
  const audio = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  const media = audio.media.durationMs > 0 ? audio.media : withMeasuredDuration(audio.media, 4000);
  saveMedia(projectId, media, true);

  assert.throws(
    () => saveMarks(projectId, [{ lineId: "line-1", startMs: 0, endMs: null }], media, detail.content),
    /unknown dialogue turn/,
  );
});

test("state machine: timed turns flip sync-incomplete → review-ready", () => {
  let detail = getProjectDetail(projectId);
  assert.equal(detail.summary.state, "audio-selected");

  const turnIds = (detail.content as ReetalkDraft).turns.map((turn) => turn.id);
  saveMarks(
    projectId,
    turnIds.map((lineId, index) => ({ lineId, startMs: index < 6 ? index * 100 : null, endMs: null })),
    detail.media,
    detail.content,
  );
  detail = getProjectDetail(projectId);
  assert.equal(detail.summary.state, "sync-incomplete");

  detail = distributeMarks(projectId);
  assert.equal(detail.summary.state, "review-ready");
  assert.equal(detail.summary.timedCount, 12);
  assert.ok(detail.marks.every((mark) => mark.startMs !== null));
});

test("the cover is optional: a ReeTalk pack without one is dialogue.json + audio (1.0.24)", () => {
  const before = preflight(projectId);
  const coverGate = before.gates.find((gate) => gate.key === "cover");
  assert.equal(coverGate?.ok, true, "the cover gate is informational only");
  assert.equal(coverGate?.labelEn, "Cover (optional)");
  assert.equal(before.canExport, true, before.gates.filter((gate) => !gate.ok).map((gate) => gate.key).join(","));

  const bare = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.equal(bare.versionCode, 1);
  const bareCheck = verifyExport(bare.exportId);
  assert.ok(bareCheck.verified, bareCheck.detail.join(" | "));
  assert.ok(bareCheck.detail.some((line) => line.includes("no cover in the pack")), bareCheck.detail.join(" | "));
  const { encryptionKeyId } = ensureStudioKeys();
  const bareZip = readZipStrict(decryptPack(fs.readFileSync(bare.packPath), getAesKey(encryptionKeyId)).plaintext, ZIP_MAX_TOTAL, "reetalk");
  assert.deepEqual(bareZip.entries.map((entry) => entry.name), ["dialogue.json", "audio.wav"]);
  const bareDialogue = JSON.parse(bareZip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
  assert.equal("cover" in bareDialogue.media, false, "dialogue.json declares no cover");
  const packageFolder = path.dirname(bare.packPath);
  assert.deepEqual(
    fs.readdirSync(packageFolder).filter((name) => name.startsWith("cover.")),
    [],
    "no cover file appears in the package folder either",
  );

  const coverSource = path.join(workspace, "cover.png");
  fs.writeFileSync(coverSource, pngHeader(1600, 1600, 4096));
  const detail = getProjectDetail(projectId);
  // Too large for the Android ReeTalk installer (4096 px max side): refused up front.
  const hugeSource = path.join(workspace, "huge.png");
  fs.writeFileSync(hugeSource, pngHeader(5000, 3000, 64));
  assert.throws(() => importCover(projectId, hugeSource, detail.media!, COVER_LIMITS.reetalk), /5000×3000/);
  const withCover = importCover(projectId, coverSource, detail.media!, COVER_LIMITS.reetalk);
  saveMedia(projectId, withCover, false);

  const after = preflight(projectId);
  assert.equal(after.gates.find((gate) => gate.key === "cover")?.ok, true);
  assert.match(after.gates.find((gate) => gate.key === "cover")?.detail ?? "", /^png · /);
  assert.equal(after.canExport, true, after.gates.filter((gate) => !gate.ok).map((gate) => gate.key).join(","));
});

test("with a cover selected the ReeTalk pack holds dialogue.json + audio + cover", () => {
  // Record one explicit end (a silence gap) and leave the rest to the fallback.
  const detail = getProjectDetail(projectId);
  const media = detail.media!;
  const first = detail.marks[0];
  const second = detail.marks[1];
  saveMarks(
    projectId,
    [
      { lineId: first.lineId, startMs: first.startMs, endMs: (first.startMs ?? 0) + 100 },
      { lineId: second.lineId, startMs: second.startMs, endMs: null },
    ],
    media,
    detail.content,
  );

  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.equal(outcome.versionCode, 2, "v1 was the cover-less pack");
  assert.equal(path.resolve(projectPackageDir(projectId, archiveRoot)), path.resolve(path.dirname(outcome.packPath)), "the card's folder button opens the dialogue's package folder");
  const check = verifyExport(outcome.exportId);
  assert.ok(check.verified, check.detail.join(" | "));

  const { encryptionKeyId } = ensureStudioKeys();
  const packBytes = fs.readFileSync(outcome.packPath);
  const { plaintext } = decryptPack(packBytes, getAesKey(encryptionKeyId));
  const zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, "reetalk");
  assert.deepEqual(
    zip.entries.map((entry) => entry.name),
    ["dialogue.json", "audio.wav", "cover.png"],
    "the pack ships exactly dialogue.json + audio + cover, dialogue first",
  );

  assert.ok(
    zip.files["cover.png"].equals(fs.readFileSync(path.join(workspace, "cover.png"))),
    "the cover ships byte-for-byte: no resize, no recompression",
  );
  assert.ok(
    fs.readFileSync(path.join(path.dirname(outcome.packPath), "cover.png")).equals(zip.files["cover.png"]),
    "a readable copy of the cover sits in the package folder next to the pack (1.0.23)",
  );

  const dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
  assert.deepEqual(
    dialogue.learning.grammar[0].evidenceTurnIds,
    [dialogue.turns[1].id, dialogue.turns[2].id],
    "card → turn links travel in dialogue.json (Android ignores unknown keys until it plays them)",
  );
  for (const card of [...dialogue.learning.words, ...dialogue.learning.grammar, ...dialogue.learning.sentences, ...dialogue.learning.notes]) {
    assert.ok(card.evidenceTurnIds === undefined || card.evidenceTurnIds.length > 0, "an empty card evidence list is never published");
  }
  assert.equal(dialogue.schemaVersion, 1);
  assert.equal(dialogue.dialogueId, "en-t02-s01");
  assert.equal(dialogue.contentVersionCode, 2);

  // Recorded end is kept (the gap stays), missing ends fall back to the next
  // turn's start, and the last turn closes at the audio duration.
  const durationMs = media.durationMs;
  assert.equal(dialogue.turns[0].endMs, dialogue.turns[0].startMs + 100, "recorded end preserved");
  assert.ok(dialogue.turns[0].endMs <= dialogue.turns[1].startMs, "no overlap after the recorded end");
  for (let index = 1; index < dialogue.turns.length - 1; index += 1) {
    assert.equal(
      dialogue.turns[index].endMs,
      dialogue.turns[index + 1].startMs,
      `turn ${index + 1} end falls back to the next start`,
    );
  }
  assert.equal(dialogue.turns[dialogue.turns.length - 1].endMs, durationMs, "last turn closes at the audio end");
  assert.deepEqual(
    validateReeTalkDialogue(dialogue, durationMs, media.audioSha256).filter((issue) => issue.severity === "error"),
    [],
  );

  // 1.0.73: the export's record is the catalog record of catalog.json next to the pack.
  const payload = readPayload(outcome.exportId) as Record<string, unknown>;
  assert.equal(payload.kind, "reetalk");
  assert.equal(payload.dialogueId, "en-t02-s01");
  assert.equal(payload.categoryId, "daily-life");
  assert.equal(payload.packageVersion, 2);
  assert.equal(payload.package && (payload.package as { sha256?: string }).sha256, outcome.packSha256);
  const folder = path.dirname(outcome.packPath);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, "catalog.json"), "utf8")), payload, "catalog.json is the recorded record");
  assert.deepEqual(outcome.catalog, payload);
  const validateCatalog = newAjv().compile(JSON.parse(fs.readFileSync(path.join(repo, "contracts", "catalog.schema.json"), "utf8")));
  assert.ok(validateCatalog(structuredClone(payload)), JSON.stringify(validateCatalog.errors));
  assert.deepEqual((payload.cover as { fileName: string }).fileName, "cover.png", "the catalog names the readable cover");
  assert.deepEqual(fs.readdirSync(folder).filter((name) => !name.endsWith(".rdpack")).sort(), ["catalog.json", "cover.png"], "no latest.json, no manifests/");
  assert.equal(path.basename(outcome.packPath), "v000002.rdpack");
});

test("dialogue.json always carries the chosen access tier; an export without one is refused", () => {
  {
    setContentAccess(getProjectDetail(projectId).summary.songId, null);
    assert.throws(() => runQuickExport(projectId, {}, { archiveRoot }), /free or premium/, "a choice is required");
    const outcome = runQuickExport(projectId, { access: "premium" }, { archiveRoot });
    assert.deepEqual(outcome.access, { tier: "premium" });
    const { plaintext } = decryptPack(fs.readFileSync(outcome.packPath), getAesKey(ensureStudioKeys().encryptionKeyId));
    const dialogue = JSON.parse(readZipStrict(plaintext, ZIP_MAX_TOTAL, "reetalk").files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
    assert.deepEqual(dialogue.access, { tier: "premium" });
    assert.ok(verifyExport(outcome.exportId).verified);
    assert.equal(getProjectDetail(projectId).accessTier, "premium");
    const history = getProjectDetail(projectId).exports.find((item) => item.exportId === outcome.exportId);
    assert.equal(history?.accessTier, "premium");
    const media = getProjectDetail(projectId).media!;
    const broken = { ...dialogue, access: { tier: "gold" } } as unknown as ReetalkDialogue;
    assert.match(
      validateReeTalkDialogue(broken, media.durationMs, media.audioSha256)
        .map((issue) => issue.path)
        .join(" "),
      /\$\.access/,
    );
  }
});

test("a recorded end that overlaps the next turn locks the export", () => {
  const detail = getProjectDetail(projectId);
  const [first, second] = detail.marks;
  saveMarks(
    projectId,
    [
      { lineId: first.lineId, startMs: first.startMs, endMs: (second.startMs ?? 0) + 500 },
      { lineId: second.lineId, startMs: second.startMs, endMs: second.endMs },
    ],
    detail.media,
    detail.content,
  );
  const report = preflight(projectId);
  assert.equal(report.gates.find((gate) => gate.key === "timing")?.ok, false);
  assert.equal(report.canExport, false);
  assert.throws(() => runQuickExport(projectId, { access: "free" }, { archiveRoot }), /export is locked/);

  // Clear the bad ends again so later suites start from a clean slate.
  saveMarks(
    projectId,
    detail.marks.map((mark) => ({ lineId: mark.lineId, startMs: mark.startMs, endMs: null })),
    detail.media,
    detail.content,
  );
  assert.equal(preflight(projectId).canExport, true);
});

test("replacing the JSON keeps audio, cover and timings; the next export gets a new version", () => {
  const before = getProjectDetail(projectId);
  const timedBefore = before.marks.filter((mark) => mark.startMs !== null).length;
  const latest = before.exports.reduce((max, item) => Math.max(max, item.versionCode), 0);
  const next = structuredClone(before.content as ReetalkDraft);
  next.turns[1].translation.fa = "ترجمهٔ تازه";
  next.objective.en = "Updated objective";
  const file = path.join(workspace, "updated.reetalkdraft.json");
  fs.writeFileSync(file, JSON.stringify(next, null, 2));

  const outcome = replaceDraftFile(projectId, file);
  assert.equal(outcome.total, next.turns.length);
  assert.equal(outcome.changed, 0, "a translation edit does not touch the timed text");
  assert.equal(outcome.added, 0);
  assert.equal(outcome.removed, 0);
  assert.equal(outcome.timingsKept, timedBefore, "every surviving turn keeps its timing");
  assert.equal(outcome.nextVersionCode, latest + 1);
  assert.equal(outcome.detail.media?.audioSha256, before.media?.audioSha256, "audio untouched");
  assert.equal(outcome.detail.media?.coverSha256, before.media?.coverSha256, "cover untouched");
  assert.equal((outcome.detail.content as ReetalkDraft).objective.en, "Updated objective");
  assert.notEqual(outcome.detail.rawSha256, before.rawSha256, "the new file becomes the project's raw snapshot");
  assert.equal(preflight(projectId).canExport, true);

  // Same profile and id only.
  const renamed = structuredClone(next);
  renamed.dialogueId = "en-t02-s03";
  fs.writeFileSync(file, JSON.stringify(renamed));
  assert.throws(() => replaceDraftFile(projectId, file), /dialogueId is immutable/);
  assert.throws(() => replaceDraftFile(projectId, path.join(fixtures, "quiet-step.rddraft.json")), /song draft cannot replace/);
});

test("statistics count a ReeTalk project without crashing on missing song fields", () => {
  const report = computeStats({ scope: "drafts", targetLanguage: "en" });
  assert.equal(report.songs >= 1, true);
  const english = report.languages.find((entry) => entry.targetLanguage === "en");
  assert.ok(english, "the en language row exists");
  assert.equal(english.lyricLines >= 12, true, "dialogue turns are counted as lines");
  assert.ok(english.sentences >= 1, "phrases map onto the sentences column");
  assert.equal(english.uniqueLexemes, 0, "ReeTalk ships no lexeme entries");
});
