import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { lineKey, lineSheet, lineSheetStats } from "../src/shared/lineLearning";
import type { DraftContent } from "../src/shared/types";

/**
 * Parity with Android `domain/LineLearning.kt` (reedance-android @
 * arena/f1399a5c): the "Learn this line" bottom sheet must show the same
 * grammar / notes / sentences / words in the studio as on the phone
 * (1.0.74: notes and "sentences & expressions" are two separate tabs).
 */
const fixture = path.join(__dirname, "..", "contracts", "fixtures", "quiet-step.rddraft.json");
const load = (): DraftContent => JSON.parse(fs.readFileSync(fixture, "utf8"));

test("lineKey lower-cases with the locale and collapses punctuation like Android", () => {
  assert.equal(lineKey("  I keep  hope, alive!! "), "i keep hope alive");
  assert.equal(lineKey("¿Dónde estás?", "es-ES"), "dónde estás");
  assert.equal(lineKey("İSTANBUL", "tr-TR"), "istanbul");
  assert.equal(lineKey("...", "en-GB"), "");
});

test("grammar comes from lineIds or from an example equal to the line", () => {
  const draft = load();
  const [first, second] = draft.lyrics;
  // keep-object has no lineIds but its example is exactly line-2.
  assert.deepEqual(lineSheet(draft, second).grammar.map((item) => item.id), ["keep-object"]);
  assert.deepEqual(lineSheet(draft, first).grammar, []);
  draft.grammar[0].lineIds = ["line-1"];
  assert.deepEqual(lineSheet(draft, first).grammar.map((item) => item.id), ["keep-object"]);
  draft.grammar[0].example.text = "Something else.";
  assert.deepEqual(lineSheet(draft, second).grammar, [], "without lineIds or a matching example it is not on the line");
});

test("sentences & expressions: lineId wins, otherwise the text must equal the line", () => {
  const draft = load();
  const [first, second] = draft.lyrics;
  assert.deepEqual(lineSheet(draft, first).sentences.map((item) => `${item.kind}:${item.id}`), ["idiom:one-step"]);
  assert.deepEqual(lineSheet(draft, second).sentences.map((item) => `${item.kind}:${item.id}`), ["sentence:hope-sentence"]);
  // An item with lineId pointing elsewhere is not matched by text.
  const hope = draft.sentences.find((item) => item.id === "hope-sentence")!;
  hope.lineId = "line-1";
  assert.deepEqual(lineSheet(draft, second).sentences, []);
  // Without lineId, an identical text matches (case/punctuation-insensitive).
  hope.lineId = undefined;
  hope.text = "i keep HOPE alive";
  assert.deepEqual(lineSheet(draft, second).sentences.map((item) => item.id), ["hope-sentence"]);
});

test("notes come only from lineIds; a note without lines is about the whole song", () => {
  const draft = load();
  const [first, second] = draft.lyrics;
  assert.deepEqual(lineSheet(draft, first).notes.map((note) => note.id), ["note-one-step-stress"]);
  assert.deepEqual(lineSheet(draft, second).notes.map((note) => note.id), ["note-keep-alive"]);
  const general = draft.notes.find((note) => note.id === "note-quiet-background")!;
  assert.equal(general.lineIds, undefined);
  assert.ok(draft.lyrics.every((line) => !lineSheet(draft, line).notes.includes(general)), "a general note never shows on a line");
  // A note never matches by text.
  draft.notes[1].lineIds = undefined;
  assert.deepEqual(lineSheet(draft, second).notes, []);
});

test("words follow the tokens: card when the lexeme has one, else the token gloss, without duplicates", () => {
  const draft = load();
  const second = draft.lyrics[1];
  const words = lineSheet(draft, second).words;
  assert.deepEqual(words.map((word) => [word.lemma, !!word.card]), [["I", false], ["keep", true], ["hope", true], ["alive.", false]]);
  second.tokens.push({ surface: "hope", translationFa: "امید", translationEn: "hope", lexemeId: "en:hope" });
  assert.equal(lineSheet(draft, second).words.length, 4, "a repeated lexeme appears once");
});

test("a foreign line has an empty sheet and foreign-only cards are not taught", () => {
  const draft = load();
  draft.lyrics.push({
    id: "line-3",
    language: "es",
    text: "Paso a paso.",
    translationFa: "قدم به قدم.",
    translationEn: "Step by step.",
    tokens: [{ surface: "Paso a paso.", translationFa: "قدم به قدم", translationEn: "step by step" }],
  });
  const sheet = lineSheet(draft, draft.lyrics[2]);
  assert.equal(sheet.foreign, true);
  assert.deepEqual([sheet.grammar, sheet.notes, sheet.sentences, sheet.words], [[], [], [], []]);
  const stats = lineSheetStats(draft);
  assert.deepEqual(stats.map((stat) => [stat.lineId, stat.foreign, stat.grammar, stat.notes, stat.sentences]), [
    ["line-1", false, 0, 1, 1],
    ["line-2", false, 1, 1, 1],
    ["line-3", true, 0, 0, 0],
  ]);
});

test("the sheet opens on the first non-empty tab: grammar → notes → sentences → words", () => {
  const draft = load();
  assert.equal(lineSheet(draft, draft.lyrics[1]).initialTab, "grammar");
  assert.equal(lineSheet(draft, draft.lyrics[0]).initialTab, "notes");
  draft.notes = draft.notes.filter((note) => !note.lineIds?.includes("line-1"));
  assert.equal(lineSheet(draft, draft.lyrics[0]).initialTab, "sentences");
  draft.sentences = draft.sentences.filter((item) => item.lineId !== "line-1");
  assert.equal(lineSheet(draft, draft.lyrics[0]).initialTab, "words");
});
