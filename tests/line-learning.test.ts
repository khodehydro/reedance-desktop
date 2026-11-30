import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { lineKey, lineSheet, lineSheetStats } from "../src/shared/lineLearning";
import type { DraftContent } from "../src/shared/types";

/**
 * Parity with Android `domain/LineLearning.kt` (reedance-android @
 * arena/f1399a5c): the "Learn this line" bottom sheet must show the same
 * grammar / notes / words in the studio as on the phone.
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

test("notes are idioms then sentences; lineId wins, otherwise the text must equal the line", () => {
  const draft = load();
  const [first, second] = draft.lyrics;
  assert.deepEqual(lineSheet(draft, first).phrases.map(({ kind, phrase }) => `${kind}:${phrase.id}`), ["idioms:one-step"]);
  assert.deepEqual(lineSheet(draft, second).phrases.map(({ kind, phrase }) => `${kind}:${phrase.id}`), ["sentences:hope-sentence"]);
  // A phrase with lineId pointing elsewhere is not matched by text.
  draft.sentences[0].lineId = "line-1";
  assert.deepEqual(lineSheet(draft, second).phrases, []);
  // Without lineId, an identical text matches (case/punctuation-insensitive).
  draft.sentences[0].lineId = undefined;
  draft.sentences[0].text = "i keep HOPE alive";
  assert.deepEqual(lineSheet(draft, second).phrases.map(({ phrase }) => phrase.id), ["hope-sentence"]);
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
  assert.deepEqual([sheet.grammar, sheet.phrases, sheet.words], [[], [], []]);
  const stats = lineSheetStats(draft);
  assert.deepEqual(stats.map((stat) => [stat.lineId, stat.foreign, stat.grammar, stat.notes]), [
    ["line-1", false, 0, 1],
    ["line-2", false, 1, 1],
    ["line-3", true, 0, 0],
  ]);
});

test("the sheet opens on the first non-empty tab: grammar → notes → words", () => {
  const draft = load();
  assert.equal(lineSheet(draft, draft.lyrics[1]).initialTab, "grammar");
  assert.equal(lineSheet(draft, draft.lyrics[0]).initialTab, "notes");
  draft.idioms = [];
  assert.equal(lineSheet(draft, draft.lyrics[0]).initialTab, "words");
});
