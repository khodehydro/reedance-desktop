import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  compactHighlights,
  followItemEdit,
  highlightCount,
  highlightIds,
  highlightPosition,
  moveHighlight,
  pruneHighlights,
  renameHighlightRef,
  setHighlightReason,
  toggleHighlight,
} from "../src/shared/highlights";
import { assembleLesson } from "../src/main/lesson";
import {
  extendHighlights,
  validateContentSemantics,
  validateDraftStructure,
  validateLessonSemantics,
  validateLessonStructure,
} from "../src/main/validation";
import type { DraftContent, LyricMark, MediaInfo, RightsChecklist } from "../src/shared/types";

const root = path.join(__dirname, "..");
const fixtures = path.join(root, "contracts", "fixtures");
const fixtureFile = path.join(fixtures, "quiet-step.rddraft.json");
const base = (): DraftContent => JSON.parse(fs.readFileSync(fixtureFile, "utf8")) as DraftContent;

const withHighlights = (): DraftContent => {
  const draft = base();
  draft.highlights = {
    vocabulary: [
      { lexemeId: "en:keep", reasonFa: "از پرکاربردترین فعل‌ها", reasonEn: "One of the most common verbs" },
      { lexemeId: "en:step", reasonFa: "در گفت‌وگوی روزمره زیاد می‌آید", reasonEn: "Frequent in everyday talk" },
    ],
    grammar: [{ grammarId: "keep-object", reasonFa: "الگوی پرکاربرد", reasonEn: "A very common pattern" }],
    idioms: [{ idiomId: "one-step" }],
    sentences: [{ sentenceId: "hope-sentence" }],
  };
  return draft;
};

const errors = (draft: DraftContent) => validateContentSemantics(draft).filter((issue) => issue.severity === "error");
const warnings = (draft: DraftContent) => validateContentSemantics(draft).filter((issue) => issue.severity === "warning");

/* ------------------------------ helpers ------------------------------ */

test("toggle, order, reasons, rename and compaction keep one tidy ordered list", () => {
  const draft = base();
  assert.equal(toggleHighlight(draft, "vocabulary", "en:keep"), "added");
  assert.equal(toggleHighlight(draft, "vocabulary", "en:hope"), "added");
  assert.equal(toggleHighlight(draft, "grammar", "keep-object"), "added");
  assert.deepEqual(highlightIds(draft, "vocabulary"), ["en:keep", "en:hope"]);
  assert.equal(highlightPosition(draft, "vocabulary", "en:hope"), 2);
  assert.equal(highlightCount(draft), 3);

  moveHighlight(draft, "vocabulary", "en:hope", -1);
  assert.deepEqual(highlightIds(draft, "vocabulary"), ["en:hope", "en:keep"]);
  moveHighlight(draft, "vocabulary", "en:hope", -1); // already first: no-op
  assert.deepEqual(highlightIds(draft, "vocabulary"), ["en:hope", "en:keep"]);

  setHighlightReason(draft, "vocabulary", "en:keep", { reasonFa: "  مهم  ", reasonEn: "" });
  assert.deepEqual(draft.highlights?.vocabulary?.[1], { lexemeId: "en:keep", reasonFa: "  مهم  " }, "an empty reason removes the key");

  renameHighlightRef(draft, "vocabulary", "en:keep", "en:keep-verb");
  assert.deepEqual(highlightIds(draft, "vocabulary"), ["en:hope", "en:keep-verb"]);

  assert.deepEqual(compactHighlights(draft.highlights), {
    vocabulary: [{ lexemeId: "en:hope" }, { lexemeId: "en:keep-verb", reasonFa: "مهم" }],
    grammar: [{ grammarId: "keep-object" }],
  });

  assert.equal(toggleHighlight(draft, "grammar", "keep-object"), "removed");
  assert.equal(draft.highlights?.grammar, undefined, "an emptied list is dropped");
  toggleHighlight(draft, "vocabulary", "en:hope");
  toggleHighlight(draft, "vocabulary", "en:keep-verb");
  assert.equal(draft.highlights, undefined, "the whole object goes once every list is empty");
  assert.equal(compactHighlights(undefined), undefined);
});

test("the contract limit stops toggling, and edits/removals in the editor are followed", () => {
  const draft = base();
  for (let index = 0; index < 12; index += 1) assert.equal(toggleHighlight(draft, "vocabulary", `en:w-${index}`), "added");
  assert.equal(toggleHighlight(draft, "vocabulary", "en:w-12"), "full");
  assert.equal(highlightIds(draft, "vocabulary").length, 12);

  const edited = base();
  toggleHighlight(edited, "grammar", "keep-object");
  toggleHighlight(edited, "vocabulary", "en:quiet");
  edited.grammar[0].id = "keep-object-adj";
  followItemEdit(edited, "grammar", "keep-object", "keep-object-adj");
  assert.deepEqual(highlightIds(edited, "grammar"), ["keep-object-adj"], "a renamed card keeps its star");

  edited.vocabulary = edited.vocabulary.filter((word) => word.lexemeId !== "en:quiet");
  followItemEdit(edited, "vocabulary", "en:quiet", null);
  assert.deepEqual(highlightIds(edited, "vocabulary"), [], "a deleted word leaves the list");

  const dangling = base();
  dangling.highlights = { vocabulary: [{ lexemeId: "en:gone" }, { lexemeId: "en:hope" }], idioms: [{ idiomId: "nope" }] };
  assert.equal(pruneHighlights(dangling), 2);
  assert.deepEqual(dangling.highlights, { vocabulary: [{ lexemeId: "en:hope" }] });
});

/* ------------------------------ validation ------------------------------ */

test("a draft with highlights passes the schema and the semantic rules", () => {
  const draft = withHighlights();
  assert.deepEqual(validateDraftStructure(draft), []);
  assert.deepEqual(errors(draft), []);
});

test("unknown, duplicate and empty selections are blocking errors; shape is enforced by the schema", () => {
  const unknown = withHighlights();
  unknown.highlights!.vocabulary!.push({ lexemeId: "en:nowhere" });
  unknown.highlights!.grammar!.push({ grammarId: "keep-object" });
  const found = errors(unknown).map((issue) => `${issue.path} ${issue.message}`);
  assert.ok(found.some((line) => line.includes("highlights.vocabulary[2].lexemeId") && line.includes("en:nowhere")), found.join("\n"));
  assert.ok(found.some((line) => line.includes("highlights.grammar[1].grammarId") && line.includes("twice")), found.join("\n"));

  const empty = base();
  empty.highlights = {};
  assert.ok(errors(empty).some((issue) => issue.path === "highlights"));

  const extraKey = withHighlights() as unknown as { highlights: { vocabulary: Record<string, unknown>[] } };
  extraKey.highlights.vocabulary[0].weight = 3;
  assert.ok(validateDraftStructure(extraKey as unknown as DraftContent).length > 0, "entries accept no extra key");

  const tooMany = base();
  tooMany.highlights = { grammar: Array.from({ length: 6 }, (_, index) => ({ grammarId: `g-${index}` })) };
  assert.ok(validateDraftStructure(tooMany).some((issue) => issue.path.includes("highlights")), "maxItems 5 for grammar");

  const emptyList = base();
  emptyList.highlights = { vocabulary: [] };
  assert.ok(validateDraftStructure(emptyList).length > 0, "a list holds at least one entry");
});

test("editorial hints are warnings: half-translated reason, too many words, a word never heard", () => {
  const draft = withHighlights();
  draft.highlights!.idioms = [{ idiomId: "one-step", reasonFa: "فقط فارسی" }];
  draft.highlights!.vocabulary!.push({ lexemeId: "en:quiet" }, { lexemeId: "en:hope" });
  draft.lyrics.forEach((line) =>
    line.tokens.forEach((token) => {
      if (token.lexemeId === "en:hope") delete token.lexemeId;
    }),
  );
  const found = warnings(draft).map((issue) => `${issue.path} ${issue.message}`);
  assert.ok(found.some((line) => line.startsWith("highlights.idioms[0]") && line.includes("reasonEn")), found.join("\n"));
  assert.ok(found.some((line) => line.startsWith("highlights.vocabulary ") && line.includes("4 of 4")), found.join("\n"));
  assert.ok(found.some((line) => line.includes("en:hope") && line.includes("token")), found.join("\n"));
  assert.deepEqual(errors(draft).filter((issue) => issue.path.startsWith("highlights")), []);
});

test("a vendored lesson schema that already defines highlights wins over the fragment", () => {
  const schema = {
    properties: { highlights: { type: "string" } },
    $defs: { highlightWord: { const: "upstream" } },
  } as Record<string, unknown>;
  extendHighlights(schema);
  assert.deepEqual((schema.properties as Record<string, unknown>).highlights, { type: "string" });
  assert.deepEqual((schema.$defs as Record<string, unknown>).highlightWord, { const: "upstream" });

  const plain = { properties: {}, $defs: { id: {} } } as Record<string, unknown>;
  extendHighlights(plain);
  assert.deepEqual((plain.properties as Record<string, unknown>).highlights, { $ref: "#/$defs/highlights" });
  assert.ok((plain.$defs as Record<string, unknown>).highlightSentence);
});

/* ------------------------------ lesson.json ------------------------------ */

const fixtureAudio = fs.readFileSync(path.join(fixtures, "audio.wav"));
const media: MediaInfo = {
  audioPath: path.join(fixtures, "audio.wav"),
  audioFileName: "audio.wav",
  audioSha256: require("node:crypto").createHash("sha256").update(fixtureAudio).digest("hex"),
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

test("lesson.json carries highlights only when publishing is enabled, compacted and valid", () => {
  const draft = withHighlights();
  draft.highlights!.vocabulary![0].reasonFa = "  از پرکاربردترین فعل‌ها  ";

  const off = assembleLesson({ content: draft, marks, media, rights });
  assert.equal("highlights" in off, false, "off by default: older Android builds reject the key");

  const on = assembleLesson({ content: draft, marks, media, rights, includeHighlights: true });
  assert.deepEqual(on.highlights?.vocabulary?.[0], {
    lexemeId: "en:keep",
    reasonFa: "از پرکاربردترین فعل‌ها",
    reasonEn: "One of the most common verbs",
  });
  assert.deepEqual(on.highlights?.idioms, [{ idiomId: "one-step" }]);
  assert.deepEqual(validateLessonStructure(on), []);
  assert.deepEqual(validateLessonSemantics(on, media.durationMs, media.audioSha256).filter((issue) => issue.severity === "error"), []);

  const none = assembleLesson({ content: base(), marks, media, rights, includeHighlights: true });
  assert.equal("highlights" in none, false, "nothing selected = no key");
});

/* ------------------------------ docs stay in sync ------------------------------ */

test("the Android prompt embeds the exact contract fragment", () => {
  const prompt = fs.readFileSync(path.join(root, "docs", "prompts", "ANDROID_SONG_HIGHLIGHTS_PROMPT_FA.md"), "utf8");
  const marker = prompt.indexOf("<!-- highlights-fragment -->");
  assert.ok(marker >= 0, "marker present");
  const block = /```json\r?\n([\s\S]*?)\r?\n```/.exec(prompt.slice(marker));
  assert.ok(block, "json block after the marker");
  const fragment = JSON.parse(fs.readFileSync(path.join(root, "contracts", "lesson-highlights.fragment.json"), "utf8"));
  assert.deepEqual(JSON.parse(block![1]), fragment);
});

/* ------------------------------ validate:draft ------------------------------ */

function runValidator(...args: string[]): { code: number | null; out: string } {
  const result = spawnSync(process.execPath, ["--import", "tsx", path.join(root, "scripts", "validate-draft.ts"), ...args], {
    cwd: root,
    encoding: "utf8",
  });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

test("validate:draft asks for highlights with reasons and rejects weak picks (quality layer)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-highlights-"));
  try {
    const missing = path.join(dir, "missing.rddraft.json");
    fs.writeFileSync(missing, JSON.stringify(base()));
    const weak = withHighlights();
    weak.highlights!.vocabulary!.push({ lexemeId: "en:quiet" });
    const quiet = weak.vocabulary.find((word) => word.lexemeId === "en:quiet")!;
    quiet.partEn = "interjection";
    const weakFile = path.join(dir, "weak.rddraft.json");
    fs.writeFileSync(weakFile, JSON.stringify(weak));
    const good = path.join(dir, "good.rddraft.json");
    const goodDraft = withHighlights();
    goodDraft.highlights!.vocabulary!.push({ lexemeId: "en:quiet", reasonFa: "صفت پرکاربرد", reasonEn: "A common adjective" });
    fs.writeFileSync(good, JSON.stringify(goodDraft));

    const missingRun = runValidator(missing);
    assert.equal(missingRun.code, 0, "quality is not blocking without --strict");
    assert.match(missingRun.out, /highlights is missing/);

    const weakRun = runValidator(weakFile);
    assert.match(weakRun.out, /"en:quiet" needs reasonFa and reasonEn/);
    assert.match(weakRun.out, /"en:quiet" is a interjection/);
    assert.match(weakRun.out, /one-step" needs reasonFa/);

    const goodRun = runValidator(good, "--json");
    const report = JSON.parse(goodRun.out) as { files: { stats: Record<string, string>; quality: { path: string }[] }[] } | { stats: unknown }[];
    const files = Array.isArray(report) ? report : report.files;
    const entry = files[0] as { stats: Record<string, string>; quality: { path: string }[] };
    assert.equal(entry.stats.highlights, "3w/1g/1i/1s");
    assert.ok(
      entry.quality.filter((issue) => issue.path.startsWith("highlights")).every((issue) => /idioms|sentences/.test(issue.path)),
      "only the reason-less idiom/sentence entries are reported",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
