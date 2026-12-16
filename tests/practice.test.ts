import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { assembleLesson } from "../src/main/lesson";
import { validateContentSemantics, validateLessonSemantics, validateLessonStructure, validateDraftStructure } from "../src/main/validation";
import {
  echoWords,
  hasPracticeV2,
  lineEnd,
  listenClip,
  practiceIssues,
  publishedPracticeIssues,
  suggestEcho,
  suggestGapFill,
  suggestListeningQuestions,
  withoutPracticeV2,
} from "../src/shared/practice";
import type { DraftContent, LyricLine, LyricMark, MediaInfo, OrderQuestion, Question, RightsChecklist, SpeakQuestion } from "../src/shared/types";

const root = path.join(__dirname, "..");
const fixtures = path.join(root, "contracts", "fixtures");
const fixtureAudio = fs.readFileSync(path.join(fixtures, "audio.wav"));

const media: MediaInfo = {
  audioPath: path.join(fixtures, "audio.wav"),
  audioFileName: "audio.wav",
  audioSha256: crypto.createHash("sha256").update(fixtureAudio).digest("hex"),
  mimeType: "audio/wav",
  extension: "wav",
  durationMs: 12_000,
  bytes: fixtureAudio.length,
  importedAt: new Date().toISOString(),
  sourceName: "audio.wav",
};
const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "test-licence",
  notes: "",
  audioCredit: "Silent test audio",
  coverCredit: "",
};

function line(id: string, text: string, fa: string, language?: string): LyricLine {
  return {
    id,
    text,
    translationFa: fa,
    translationEn: text,
    tokens: text.split(" ").map((surface) => ({ surface, translationFa: surface, translationEn: surface })),
    ...(language ? { language } : {}),
  } as LyricLine;
}

/** quiet-step plus four more lines: one of them Spanish (not taught). */
function draft(): DraftContent {
  const content = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;
  content.lyrics.push(
    line("line-3", "We walk under the silver moon", "ما زیر ماه نقره‌ای راه می‌رویم"),
    line("line-4", "Hola amigo mío", "سلام دوست من", "es"),
    line("line-5", "The night is long and bright", "شب طولانی و روشن است"),
    line("line-6", "Oh oh yeah yeah", "اوه اوه آره آره"),
  );
  return content;
}

const marks: LyricMark[] = [
  { lineId: "line-1", startMs: 0, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-2", startMs: 2000, endMs: 3600, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-3", startMs: 4000, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-4", startMs: 6000, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-5", startMs: 8000, endMs: 9500, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-6", startMs: 10_000, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
];

const errors = (issues: { severity: string; path: string; message: string }[]) => issues.filter((issue) => issue.severity === "error");

/** A draft with every practice v2 part authored (what the Studio buttons produce). */
function authored(): DraftContent {
  const content = draft();
  content.questions.push(...suggestListeningQuestions(content, 3));
  const speak: SpeakQuestion = {
    id: "say-line-3",
    type: "speak",
    skillFa: "تلفظ",
    skillEn: "Speaking",
    promptFa: "این خط رو بلند بگو.",
    promptEn: "Say this line out loud.",
    explanationFa: "ما زیر ماه نقره‌ای راه می‌رویم",
    explanationEn: "We walk under the silver moon",
    lineId: "line-3",
    text: "We walk under the silver moon",
    minScore: 60,
  };
  content.questions.push(speak);
  content.gapFill = suggestGapFill(content);
  content.echo = suggestEcho(content);
  return content;
}

test("clip times follow the app's lyricEnd rule", () => {
  const lyrics = [
    { id: "a", startMs: 0, endMs: 2500 },
    { id: "b", startMs: 2000 },
    { id: "c", startMs: 5000, endMs: 5100 },
    { id: "d", startMs: 9000 },
  ];
  assert.equal(lineEnd(lyrics, 0, 12_000), 2000, "own end capped at the next start");
  assert.equal(lineEnd(lyrics, 1, 12_000), 5000, "no end: the next start");
  assert.equal(lineEnd(lyrics, 2, 12_000), 5300, "at least 300 ms");
  assert.equal(lineEnd(lyrics, 3, 12_000), 12_000, "last line: the audio's end");
  assert.equal(lineEnd(lyrics, 3, 0), 15_000, "no duration: start + 6 s");
  assert.deepEqual(listenClip(lyrics, ["b", "c"], 12_000), { startMs: 2000, endMs: 5300 });
  assert.equal(listenClip(lyrics, ["a", "c"], 12_000), null, "not consecutive");
  assert.equal(listenClip(lyrics, ["c", "b"], 12_000), null, "not in order");
  assert.equal(listenClip(lyrics, ["zz"], 12_000), null);
});

test("suggestions are valid, deterministic and never use a foreign line", () => {
  const content = authored();
  assert.deepEqual(authored(), content, "same draft → same suggestions");
  const listening = content.questions.filter((question) => question.listen);
  assert.equal(listening.length, 3);
  assert.deepEqual(
    listening.map((question) => question.type + (question.type === "order" && question.chunksLanguage === "fa" ? ":fa" : "")),
    ["order", "order:fa", "typing"],
    "the three kinds alternate",
  );
  const used = [...listening.flatMap((question) => question.listen!.lineIds), ...content.echo!.lineIds, ...Object.values(content.gapFill!.levels).flatMap((rows) => rows!.map((row) => row.lineId))];
  assert.ok(!used.includes("line-4"), "the Spanish line is never taught");
  assert.ok(!used.includes("line-6"), "a line of singing sounds teaches nothing (no question, gap or echo)");
  assert.deepEqual(echoWords("Oh oh yeah, la la love you", "en"), ["love", "you"]);
  for (const rows of Object.entries(content.gapFill!.levels)) {
    for (const row of rows[1]!) if (rows[0] !== "hard") assert.ok((row.distractors ?? []).length >= 3, `${rows[0]} ${row.lineId} has three wrong choices`);
  }
  assert.deepEqual(errors(practiceIssues(content)), []);
  assert.deepEqual(validateDraftStructure(content), []);
  assert.deepEqual(errors(validateContentSemantics(content)), []);
});

test("the draft rules name the field of every mistake", () => {
  const content = authored();
  const listening = content.questions.find((question) => question.type === "order" && question.listen) as OrderQuestion;
  listening.listen = { lineIds: ["line-1", "line-3"] };
  listening.context = "I keep hope alive.";
  listening.extraChunks = [{ id: listening.chunks[0].id, text: listening.chunks[0].text }];
  const index = content.questions.indexOf(listening);
  const match = content.questions.find((question) => question.type === "match")!;
  match.listen = { lineIds: ["line-4"] };
  const matchIndex = content.questions.indexOf(match);
  content.gapFill!.levels.easy![0].distractors = ["One", "x", "y"]; // "One" is hidden in line-1
  content.gapFill!.levels.easy![0].tokens = [0];
  content.echo = { version: 1, lineIds: ["line-3", "line-2"] };
  const paths = errors(practiceIssues(content)).map((issue) => issue.path);
  for (const expected of [
    `questions[${index}].listen.lineIds`,
    `questions[${index}].context`,
    `questions[${index}].extraChunks[0].id`,
    `questions[${index}].extraChunks[0].text`,
    `questions[${matchIndex}].listen`,
    `questions[${matchIndex}].listen.lineIds[0]`,
    "gapFill.levels.easy[0].distractors[0]",
    "echo.lineIds[1]",
  ]) {
    assert.ok(paths.includes(expected), `${expected} in ${JSON.stringify(paths)}`);
  }
});

test("a draft without practice v2 only gets warnings", () => {
  const content = draft();
  const issues = practiceIssues(content);
  assert.deepEqual(errors(issues), []);
  assert.deepEqual(
    issues.map((issue) => issue.path),
    ["questions[2].translationFa", "questions", "gapFill", "echo"],
  );
});

test("lesson.json carries the clip times, gapFill and echo, and passes both validators", () => {
  const content = authored();
  const lesson = assembleLesson({ content, marks, media, rights });
  const listening = lesson.questions.filter((question) => question.listen);
  assert.equal(listening.length, 3);
  for (const question of listening) {
    const expected = listenClip(lesson.lyrics, question.listen!.lineIds, media.durationMs);
    assert.deepEqual({ startMs: question.listen!.startMs, endMs: question.listen!.endMs }, expected);
  }
  const order = lesson.questions.find((question) => question.id === "line-order") as OrderQuestion;
  assert.equal(order.translationFa, "من امید را زنده نگه می‌دارم.", "copied from the linked line on an exact match");
  assert.deepEqual(lesson.gapFill, content.gapFill);
  assert.deepEqual(lesson.echo, content.echo);
  assert.ok(hasPracticeV2(lesson));
  assert.deepEqual(validateLessonStructure(lesson), []);
  assert.deepEqual(errors(validateLessonSemantics(lesson, media.durationMs, media.audioSha256)), []);
});

test("the published rules refuse a moved clip and an order question with no meaning", () => {
  const lesson = assembleLesson({ content: authored(), marks, media, rights });
  const question = lesson.questions.find((item) => item.listen)!;
  question.listen!.startMs = (question.listen!.startMs ?? 0) + 100;
  const index = lesson.questions.indexOf(question);
  const order = lesson.questions.find((item) => item.id === "line-order") as OrderQuestion;
  delete order.translationFa;
  const orderIndex = lesson.questions.indexOf(order);
  assert.deepEqual(
    errors(publishedPracticeIssues(lesson)).map((issue) => issue.path),
    [`questions[${orderIndex}].translationFa`, `questions[${index}].listen`],
  );
  delete question.listen!.endMs;
  assert.match(publishedPracticeIssues(lesson).find((issue) => issue.path === `questions[${index}].listen`)!.message, /required/);
});

test("publishPractice off: lesson.json as before 1.0.61", () => {
  const lesson = withoutPracticeV2(assembleLesson({ content: authored(), marks, media, rights }));
  assert.equal(hasPracticeV2(lesson), false);
  assert.equal(lesson.gapFill, undefined);
  assert.equal(lesson.echo, undefined);
  assert.deepEqual(
    lesson.questions.map((question: Question) => question.id),
    ["quiet-choice", "word-match", "line-order", "hope-type"],
  );
  assert.deepEqual(validateLessonStructure(lesson), []);
  assert.deepEqual(errors(validateLessonSemantics(lesson, media.durationMs, media.audioSha256)), []);
  // An order question with wrong pieces keeps its sentence but loses the pieces.
  const withExtras = assembleLesson({ content: authored(), marks, media, rights });
  (withExtras.questions.find((question) => question.id === "line-order") as OrderQuestion).extraChunks = [{ id: "x", text: "never" }];
  delete (withExtras.questions.find((question) => question.id === "line-order") as OrderQuestion).presentationOrder;
  assert.equal((withoutPracticeV2(withExtras).questions.find((question) => question.id === "line-order") as OrderQuestion).extraChunks, undefined);

  const onlyListening = assembleLesson({ content: authored(), marks, media, rights });
  onlyListening.questions = onlyListening.questions.filter((question) => question.listen || question.type === "speak");
  assert.throws(() => withoutPracticeV2(onlyListening), /publishPractice/);
});

/**
 * The Android golden sample of practice v2 (guide ANDROID_PACKS_HANDOFF_FA.md, part B):
 * listening / speaking questions, wrong and Persian order pieces, gapFill and echo,
 * exactly as the exporter writes them. Regenerate with
 * `UPDATE_SAMPLES=1 npx tsx --test tests/practice.test.ts`.
 */
test("the practice v2 golden sample is exactly what the exporter writes", () => {
  const content = authored();
  content.songId = "quiet-step-practice";
  const lesson = assembleLesson({
    content,
    marks,
    media: { ...media, importedAt: "2026-11-25T10:00:00.000Z" },
    rights,
    release: { contentVersionCode: 1, displayVersion: "1.0.0", releasedAt: "2026-11-25T10:00:00Z" },
  });
  assert.deepEqual(validateLessonStructure(lesson), []);
  assert.deepEqual(errors(validateLessonSemantics(lesson, media.durationMs, media.audioSha256)), []);
  const file = path.join(fixtures, "practice-v2.lesson.json");
  const text = `${JSON.stringify(lesson, null, 2)}\n`;
  if (process.env.UPDATE_SAMPLES === "1") fs.writeFileSync(file, text);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), JSON.parse(text), "run with UPDATE_SAMPLES=1 to regenerate");
});
