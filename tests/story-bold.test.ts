import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { isSongWord, songLexemes, storySegments, storyWordGaps, storyWordMisses, storyWordProblems, storyWordStats } from "../src/shared/storyWords";
import { assembleLesson } from "../src/main/lesson";
import { extendStoryWords, validateContentSemantics, validateLessonSemantics, validateLessonStructure } from "../src/main/validation";
import type { DraftContent, Lesson, LyricMark, MediaInfo, RightsChecklist } from "../src/shared/types";

const root = path.join(__dirname, "..");
const fixtures = path.join(root, "contracts", "fixtures");
const base = (): DraftContent => JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;

/* quiet-step: lyrics link en:quiet, en:step (line-1) and en:keep, en:hope (line-2).
 * Story line 1 "One quiet step starts the night." links quiet + step,
 * story line 2 "Hope stays alive in the dark." links Hope. */

test("song words are the lexemes linked on song-language lyric lines", () => {
  const draft = base();
  assert.deepEqual([...songLexemes(draft)].sort(), ["en:hope", "en:keep", "en:quiet", "en:step"]);
  draft.lyrics[1].language = "es"; // a foreign line does not count
  assert.deepEqual([...songLexemes(draft)].sort(), ["en:quiet", "en:step"]);
  draft.lyrics[1].language = "en"; // an explicit song language does
  assert.equal(songLexemes(draft).size, 4);
  const heard = songLexemes(base());
  assert.equal(isSongWord(heard, { lexemeId: "en:keep" }), true);
  assert.equal(isSongWord(heard, { lexemeId: "en:other" }), false);
  assert.equal(isSongWord(heard, {}), false);
});

test("storySegments walks the tokens over the text without altering it", () => {
  const heard = new Set(["en:quiet", "en:step", "en:hope"]);
  const draft = base();
  const line = draft.story!.pages[0].lines[0];
  const segments = storySegments(line.text, line.tokens, heard);
  assert.equal(segments.map((segment) => segment.text).join(""), line.text, "text is never altered");
  assert.deepEqual(
    segments.filter((segment) => segment.bold).map((segment) => [segment.text, segment.lexemeId]),
    [
      ["quiet", "en:quiet"],
      ["step", "en:step"],
    ],
  );

  // Case-insensitive fallback, punctuation kept outside, missing token skipped.
  const tricky = storySegments(
    "HOPE, then quiet... and hope.",
    [
      { surface: "Hope", lexemeId: "en:hope" },
      { surface: "missing", lexemeId: "en:step" },
      { surface: "quiet", lexemeId: "en:quiet" },
      { surface: "hope.", lexemeId: "en:hope" },
    ],
    heard,
  );
  assert.deepEqual(tricky, [
    { text: "HOPE", bold: true, lexemeId: "en:hope" },
    { text: ", then ", bold: false },
    { text: "quiet", bold: true, lexemeId: "en:quiet" },
    { text: "... and ", bold: false },
    { text: "hope.", bold: true, lexemeId: "en:hope" },
  ]);

  // Repeated words: the cursor moves on, so the second "the" is matched second.
  const repeats = storySegments("the step and the step", [
    { surface: "the" },
    { surface: "step", lexemeId: "en:step" },
    { surface: "and" },
    { surface: "the" },
    { surface: "step" },
  ], heard);
  assert.deepEqual(repeats.filter((segment) => segment.bold).map((segment) => segment.text), ["step"]);
  assert.equal(repeats[1].text, "step");
  assert.deepEqual(storySegments("plain", [], heard), [{ text: "plain", bold: false }]);
});

test("gaps, problems and stats", () => {
  const draft = base();
  // A story word repeating a song surface without a link is a gap.
  draft.story!.pages[0].lines[1].tokens.push({ surface: "Keep", translationFa: "نگه دار", translationEn: "keep" });
  draft.story!.pages[0].lines[1].text += " Keep";
  // A link to a card that is not heard in the song, and to an unknown card.
  draft.vocabulary.push({ ...draft.vocabulary[0], lexemeId: "en:night", lemma: "night" });
  draft.story!.pages[0].lines[0].tokens[5].lexemeId = "en:night";
  draft.story!.pages[0].lines[1].tokens[1].lexemeId = "en:ghost";

  assert.deepEqual(
    storyWordGaps(draft).map((gap) => [gap.lineId, gap.tokenIndex, gap.lexemeId]),
    [["story-line-2", 6, "en:keep"]],
  );
  assert.deepEqual(
    storyWordProblems(draft).map((problem) => [problem.lexemeId, problem.reason]),
    [
      ["en:night", "not-in-song"],
      ["en:ghost", "unknown"],
    ],
  );
  assert.deepEqual(storyWordStats(draft), { boldTokens: 3, usedLexemes: 3, songLexemes: 4 });

  const warnings = validateContentSemantics(draft).filter((issue) => issue.path.startsWith("story.") && /lexemeId|song/.test(issue.path + issue.message));
  assert.ok(warnings.length >= 3, JSON.stringify(warnings));
  assert.ok(warnings.every((issue) => issue.severity === "warning"), "story-word issues never block a draft");

  // "Link them all" sets the lexemeId and the gap becomes bold.
  for (const gap of storyWordGaps(draft)) draft.story!.pages[gap.pageIndex].lines[gap.lineIndex].tokens[gap.tokenIndex].lexemeId = gap.lexemeId;
  assert.deepEqual(storyWordGaps(draft), []);
  assert.equal(storyWordStats(draft).usedLexemes, 4);

  // A linked song word whose surface is not in the text can never be bold.
  assert.deepEqual(storyWordMisses(draft), []);
  draft.story!.pages[0].lines[0].tokens[1].surface = "quietly";
  assert.deepEqual(storyWordMisses(draft).map((miss) => [miss.lineId, miss.tokenIndex]), [["story-line-1", 1]]);

  // A foreign lyric line is not a source of gaps.
  const foreign = base();
  foreign.lyrics[1].language = "es";
  foreign.story!.pages[0].lines[1].tokens[0].lexemeId = undefined; // "Hope"
  assert.deepEqual(storyWordGaps(foreign), []);
});

/* ------------------------------ lesson.json ------------------------------ */

const fixtureAudio = fs.readFileSync(path.join(fixtures, "audio.wav"));
const media: MediaInfo = {
  audioPath: path.join(fixtures, "audio.wav"),
  audioFileName: "audio.wav",
  audioSha256: crypto.createHash("sha256").update(fixtureAudio).digest("hex"),
  mimeType: "audio/wav",
  extension: "wav",
  durationMs: 4000,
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
const marks: LyricMark[] = [
  { lineId: "line-1", startMs: 0, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
  { lineId: "line-2", startMs: 2000, endMs: null, reviewed: true, reviewedAudioSha: media.audioSha256 },
];

const storyWords = (lesson: Lesson) =>
  (lesson.story?.pages ?? []).flatMap((page) => (typeof page === "string" ? [] : page.lines.flatMap((line) => line.words ?? [])));

test("lesson.json carries story-word links only when enabled, and only for song words", () => {
  const draft = base();
  draft.vocabulary.push({ ...draft.vocabulary[0], lexemeId: "en:night", lemma: "night" });
  draft.story!.pages[0].lines[0].tokens[5].lexemeId = "en:night"; // not heard in the song

  const off = assembleLesson({ content: draft, marks, media, rights });
  assert.equal(storyWords(off).some((word) => "lexemeId" in word), false, "off by default: older Android builds reject the key");

  const on = assembleLesson({ content: draft, marks, media, rights, includeStoryWordLinks: true });
  assert.deepEqual(
    storyWords(on).filter((word) => word.lexemeId).map((word) => [word.text, word.lexemeId]),
    [
      ["quiet", "en:quiet"],
      ["step", "en:step"],
      ["Hope", "en:hope"],
    ],
    "the not-in-song link is dropped",
  );
  assert.deepEqual(validateLessonStructure(on), []);
  assert.deepEqual(validateLessonSemantics(on, media.durationMs, media.audioSha256).filter((issue) => issue.severity === "error"), []);
});

test("the published validator refuses a story link that is not a song word", () => {
  const lesson = assembleLesson({ content: base(), marks, media, rights, includeStoryWordLinks: true });
  const words = storyWords(lesson);
  words[0].lexemeId = "en:ghost"; // "One": unknown card
  words[5].lexemeId = "en:quiet"; // fine
  const errors = validateLessonSemantics(lesson, media.durationMs, media.audioSha256).filter((issue) => issue.severity === "error");
  assert.deepEqual(errors.map((issue) => issue.path), ["story.pages[0].lines[0].words[0].lexemeId"]);

  const foreign = assembleLesson({ content: base(), marks, media, rights, includeStoryWordLinks: true });
  foreign.lyrics[1].language = "es"; // keep and hope are no longer heard in the song language
  const notHeard = validateLessonSemantics(foreign, media.durationMs, media.audioSha256).filter(
    (issue) => issue.severity === "error" && issue.path.startsWith("story."),
  );
  assert.equal(notHeard.length, 1, JSON.stringify(notHeard));
  assert.match(notHeard[0].message, /not heard/);
});

test("the schema extension adds lexemeId to storyGloss without overriding a vendored one", () => {
  const schema = { $defs: { storyGloss: { properties: { text: {} } } } } as Record<string, unknown>;
  extendStoryWords(schema);
  assert.deepEqual(
    ((schema.$defs as Record<string, { properties: Record<string, unknown> }>).storyGloss.properties).lexemeId,
    { $ref: "#/$defs/lexemeId" },
  );
  const vendored = { $defs: { storyGloss: { properties: { lexemeId: { const: "upstream" } } } } } as Record<string, unknown>;
  extendStoryWords(vendored);
  assert.deepEqual(((vendored.$defs as Record<string, { properties: Record<string, unknown> }>).storyGloss.properties).lexemeId, { const: "upstream" });

  // An unknown extra key on a story word is still refused (additionalProperties stays false).
  const lesson = assembleLesson({ content: base(), marks, media, rights });
  (storyWords(lesson)[0] as unknown as Record<string, unknown>).bold = true;
  assert.ok(validateLessonStructure(lesson).length > 0);
});

test("both story-bold agent guides exist and describe the rule", () => {
  const content = fs.readFileSync(path.join(root, "docs", "prompts", "CONTENT_STORY_BOLD_PROMPT_FA.md"), "utf8");
  const android = fs.readFileSync(path.join(root, "docs", "prompts", "ANDROID_STORY_BOLD_PROMPT_FA.md"), "utf8");
  for (const doc of [content, android]) {
    assert.match(doc, /lexemeId/);
    assert.match(doc, /story/);
  }
  assert.match(android, /FontWeight\.Bold/);
  assert.match(android, /storyGloss/);
  const fragment = fs.readFileSync(path.join(root, "contracts", "lesson-story-words.fragment.json"), "utf8").trim();
  assert.ok(android.includes(JSON.stringify(JSON.parse(fragment).defs.storyGloss.properties.lexemeId)), "android guide embeds the schema change");
});
