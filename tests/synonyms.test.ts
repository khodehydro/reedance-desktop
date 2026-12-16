import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { assembleLesson } from "../src/main/lesson";
import { validateContentSemantics, validateDraftStructure, validateLessonStructure } from "../src/main/validation";
import type { DraftContent, LyricMark, MediaInfo, RelatedWord, RightsChecklist } from "../src/shared/types";

process.env.REEDANCE_CONTRACTS_DIR = path.join(__dirname, "..", "contracts");
const fixture = path.join(__dirname, "..", "contracts", "fixtures", "quiet-step.rddraft.json");
const draft = (): DraftContent => JSON.parse(fs.readFileSync(fixture, "utf8")) as DraftContent;
const errors = (content: DraftContent) => validateContentSemantics(content).filter((issue) => issue.severity === "error");
const word = (content: DraftContent, lexemeId: string) => content.vocabulary.find((item) => item.lexemeId === lexemeId)!;
const related = (text: string, extra: Partial<RelatedWord> = {}): RelatedWord => ({ text, translationFa: "معنی", translationEn: "meaning", ...extra });

function lessonOf(content: DraftContent) {
  const marks: LyricMark[] = content.lyrics.map((line, index) => ({
    lineId: line.id,
    startMs: index * 2000,
    endMs: null,
    reviewed: true,
    reviewedAudioSha: null,
  }));
  const media: MediaInfo = {
    audioPath: "audio.wav", audioFileName: "audio.wav", audioSha256: "a".repeat(64), mimeType: "audio/wav", extension: "wav",
    durationMs: content.lyrics.length * 2000 + 1000, bytes: 10, importedAt: new Date().toISOString(), sourceName: "audio.wav",
  };
  const rights = { audioCredit: "me", coverCredit: "", evidenceRef: "x" } as RightsChecklist;
  return assembleLesson({ access: "free", content, marks, media, rights });
}

test("the fixture's synonyms and antonyms are valid in the draft and published in lesson.json", () => {
  const content = draft();
  assert.deepEqual(validateDraftStructure(content), []);
  assert.deepEqual(errors(content), []);
  const lesson = lessonOf(content);
  assert.deepEqual(validateLessonStructure(lesson), [], "lesson.json satisfies the contract");
  const quiet = lesson.vocabulary.find((item) => item.lexemeId === "en:quiet")!;
  assert.deepEqual(quiet.synonyms?.map((item) => item.text), ["calm", "silent"], "order is kept");
  assert.deepEqual(quiet.antonyms?.map((item) => item.text), ["loud", "noisy"]);
  assert.equal(quiet.synonyms?.[0].noteFa, "بیشتر برای حال و هوا و آدم‌ها");
  const step = lesson.vocabulary.find((item) => item.lexemeId === "en:step")!;
  assert.equal("synonyms" in step || "antonyms" in step, false, "words without related words are unchanged");
});

test("empty lists are tolerated while editing but never published", () => {
  const content = draft();
  word(content, "en:step").synonyms = [];
  word(content, "en:step").antonyms = [];
  assert.deepEqual(validateDraftStructure(content), []);
  const lesson = lessonOf(content);
  const step = lesson.vocabulary.find((item) => item.lexemeId === "en:step")!;
  assert.equal("synonyms" in step, false);
  assert.equal("antonyms" in step, false);
  assert.deepEqual(validateLessonStructure(lesson), []);

  const broken = structuredClone(lesson) as unknown as { vocabulary: { synonyms?: RelatedWord[] }[] };
  broken.vocabulary[1].synonyms = [];
  assert.ok(validateLessonStructure(broken).length > 0, "the published contract needs 1–8 items");
});

test("the schema caps each list at 8 and rejects unknown keys or missing meanings", () => {
  const tooMany = draft();
  word(tooMany, "en:step").synonyms = Array.from({ length: 9 }, (_, index) => related(`pace${index}`));
  assert.ok(validateDraftStructure(tooMany).length > 0, "9 synonyms are rejected");

  const extraKey = draft();
  word(extraKey, "en:step").synonyms = [{ ...related("pace"), example: "x" } as unknown as RelatedWord];
  assert.ok(validateDraftStructure(extraKey).length > 0, "relatedWord is strict");

  const noMeaning = draft();
  word(noMeaning, "en:step").antonyms = [{ text: "stop", translationFa: "", translationEn: "halt" }];
  assert.ok(validateDraftStructure(noMeaning).length > 0, "both meanings are required and non-empty");
});

test("semantic rules: not itself, no duplicates, not both, links only to other cards of the song", () => {
  const self = draft();
  word(self, "en:quiet").synonyms = [related("Quiet")];
  assert.ok(errors(self).some((issue) => issue.path === "vocabulary[0].synonyms[0].text" && /word itself/.test(issue.message)));

  const duplicate = draft();
  word(duplicate, "en:quiet").synonyms = [related("calm"), related(" Calm ")];
  assert.ok(errors(duplicate).some((issue) => issue.path === "vocabulary[0].synonyms[1].text" && /twice/.test(issue.message)));

  const both = draft();
  word(both, "en:quiet").antonyms = [related("calm")];
  assert.ok(errors(both).some((issue) => /both a synonym and an antonym/.test(issue.message)));

  const unknown = draft();
  word(unknown, "en:quiet").synonyms = [related("calm", { lexemeId: "en:calm" })];
  assert.ok(errors(unknown).some((issue) => issue.path === "vocabulary[0].synonyms[0].lexemeId" && /not in vocabulary/.test(issue.message)));

  const toSelf = draft();
  word(toSelf, "en:quiet").synonyms = [related("calm", { lexemeId: "en:quiet" })];
  assert.ok(errors(toSelf).some((issue) => /link to the card itself/.test(issue.message)));

  const linked = draft();
  word(linked, "en:keep").antonyms = [related("hope", { lexemeId: "en:hope" })];
  assert.deepEqual(errors(linked), [], "linking another card of the song is fine");
  assert.deepEqual(validateLessonStructure(lessonOf(linked)), []);
});
