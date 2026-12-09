import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { boldCounts, boldGaps, boldLexemes, isBoldToken, surfaceKey } from "../src/shared/highlights";
import { validateContentSemantics } from "../src/main/validation";
import type { DraftContent } from "../src/shared/types";

const root = path.join(__dirname, "..");
const base = (): DraftContent =>
  JSON.parse(fs.readFileSync(path.join(root, "contracts", "fixtures", "quiet-step.rddraft.json"), "utf8")) as DraftContent;

/** quiet-step plus a chorus line that repeats "step" and "Keep" without lexemeIds. */
const withChorus = (): DraftContent => {
  const draft = base();
  draft.highlights = { vocabulary: [{ lexemeId: "en:step" }, { lexemeId: "en:keep" }] };
  draft.lyrics.push({
    id: "line-3",
    text: "Keep the step!",
    translationFa: "قدم را نگه دار!",
    translationEn: "Keep the step!",
    tokens: [
      { surface: "Keep", translationFa: "نگه دار", translationEn: "keep" },
      { surface: "the", translationFa: "—", translationEn: "the" },
      { surface: "step!", translationFa: "قدم", translationEn: "step" },
    ],
  });
  return draft;
};

test("bold words are exactly the highlighted vocabulary, in song-language lines only", () => {
  const draft = withChorus();
  const bold = boldLexemes(draft);
  assert.deepEqual([...bold].sort(), ["en:keep", "en:step"]);
  const [line1, line2] = draft.lyrics;
  assert.equal(isBoldToken(bold, "en", line1, line1.tokens[2]), true, "step. is bold");
  assert.equal(isBoldToken(bold, "en", line1, line1.tokens[1]), false, "quiet is not a highlight");
  assert.equal(isBoldToken(bold, "en", line2, line2.tokens[1]), true, "keep is bold");
  assert.equal(isBoldToken(bold, "en", { language: "es" }, { lexemeId: "en:keep" }), false, "never inside a foreign line");
  assert.equal(isBoldToken(bold, "en", { language: "en" }, { lexemeId: "en:keep" }), true, "explicit song language is fine");
  assert.equal(boldLexemes(base()).size, 0, "no highlights, nothing bold");
});

test("an unlinked repeat of a key word is reported and counted apart", () => {
  const draft = withChorus();
  assert.equal(surfaceKey("Step!"), "step");
  assert.equal(surfaceKey("«Keep»"), "keep");
  const gaps = boldGaps(draft);
  assert.deepEqual(
    gaps.map((gap) => [gap.lineId, gap.tokenIndex, gap.lexemeId]),
    [
      ["line-3", 0, "en:keep"],
      ["line-3", 2, "en:step"],
    ],
  );
  assert.deepEqual(Object.fromEntries(boldCounts(draft)), { "en:step": 1, "en:keep": 1 });

  const issues = validateContentSemantics(draft).filter((issue) => /not bold/.test(issue.message));
  assert.equal(issues.length, 2);
  assert.ok(issues.every((issue) => issue.severity === "warning"), "a gap never blocks the export");
  assert.equal(issues[0].path, "lyrics[2].tokens[0].lexemeId");

  // Linking them (what "Link them all" does) makes every occurrence bold.
  for (const gap of gaps) draft.lyrics[gap.lineIndex].tokens[gap.tokenIndex].lexemeId = gap.lexemeId;
  assert.deepEqual(boldGaps(draft), []);
  assert.deepEqual(Object.fromEntries(boldCounts(draft)), { "en:step": 2, "en:keep": 2 });
  assert.equal(validateContentSemantics(draft).filter((issue) => /not bold/.test(issue.message)).length, 0);
});

test("a token deliberately linked to another lexeme, or in a foreign line, is not a gap", () => {
  const draft = withChorus();
  draft.lyrics[2].tokens[0].lexemeId = "en:hope"; // a homograph the author linked on purpose
  draft.lyrics[2].tokens[2].surface = "steps";
  assert.deepEqual(boldGaps(draft), []);
  const foreign = withChorus();
  foreign.lyrics[2].language = "es";
  assert.deepEqual(boldGaps(foreign), []);
});

test("a key word never linked from the lyrics says it can never be bold", () => {
  const draft = base();
  draft.lyrics[0].tokens[2].lexemeId = undefined;
  draft.highlights = { vocabulary: [{ lexemeId: "en:step" }] };
  const issue = validateContentSemantics(draft).find((item) => item.path === "highlights.vocabulary[0].lexemeId");
  assert.ok(issue && /never bold/.test(issue.message), JSON.stringify(issue));
});

test("both agent guides exist and describe the derived bold rule", () => {
  const content = fs.readFileSync(path.join(root, "docs", "prompts", "CONTENT_LYRIC_BOLD_PROMPT_FA.md"), "utf8");
  const android = fs.readFileSync(path.join(root, "docs", "prompts", "ANDROID_LYRIC_BOLD_PROMPT_FA.md"), "utf8");
  for (const doc of [content, android]) {
    assert.match(doc, /highlights\.vocabulary/);
    assert.match(doc, /lexemeId/);
  }
  assert.match(android, /FontWeight\.Bold/);
});
