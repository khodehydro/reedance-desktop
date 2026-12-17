import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { songStats, statNumber, statRowText, statShort, statsReport, wordTokens, SONG_TARGETS, type StatGroup, type StatValue } from "../src/shared/songStats";
import type { DraftContent, LyricMark } from "../src/shared/types";

const root = path.resolve(import.meta.dirname, "..");
const base = JSON.parse(fs.readFileSync(path.join(root, "contracts", "fixtures", "quiet-step.rddraft.json"), "utf8")) as DraftContent;

function row(groups: StatGroup[], group: StatGroup["id"], id: string): StatValue {
  const found = groups.find((entry) => entry.id === group)?.rows.find((entry) => entry.id === id);
  assert.ok(found, `${group}.${id} exists`);
  return found.value;
}

const plain = (value: StatValue): string =>
  statNumber(
    value,
    (ms) => `${ms}ms`,
    (bytes) => `${bytes}B`,
  );

test("song stats: lyrics, words, grammar, story and questions are counted exactly", () => {
  const content: DraftContent = structuredClone(base);
  content.questions[0] = { ...content.questions[0], listen: { lineIds: [content.lyrics[0].id] } } as DraftContent["questions"][number];
  const marks: LyricMark[] = [{ lineId: content.lyrics[0].id, startMs: 1000, endMs: 2000, reviewed: true, reviewedAudioSha: "x" }];
  const groups = songStats({ content, marks, revisionCount: 3 });
  assert.deepEqual(
    groups.map((group) => group.id),
    ["lyrics", "vocabulary", "grammar", "sentences", "notes", "story", "questions", "practice", "voices", "media"],
  );
  const tokens = content.lyrics.flatMap((line) => wordTokens(line.tokens));
  assert.deepEqual(row(groups, "lyrics", "lines"), { kind: "count", value: content.lyrics.length });
  assert.deepEqual(row(groups, "lyrics", "words"), { kind: "count", value: tokens.length });
  assert.deepEqual(row(groups, "lyrics", "timed"), { kind: "count", value: 1, of: content.lyrics.length });
  assert.deepEqual(row(groups, "lyrics", "reviewed"), { kind: "count", value: 1, of: content.lyrics.length });
  assert.deepEqual(row(groups, "vocabulary", "cards"), { kind: "count", value: content.vocabulary.length });
  assert.deepEqual(row(groups, "vocabulary", "synonyms"), {
    kind: "count",
    value: content.vocabulary.reduce((sum, word) => sum + (word.synonyms?.length ?? 0), 0),
  });
  assert.deepEqual(row(groups, "grammar", "items"), { kind: "count", value: content.grammar.length });
  assert.deepEqual(row(groups, "sentences", "total").value, content.sentences.length);
  assert.deepEqual(row(groups, "sentences", "kind-idiom"), { kind: "count", value: content.sentences.filter((item) => item.kind === "idiom").length });
  assert.deepEqual(row(groups, "notes", "total").value, content.notes.length);
  assert.deepEqual(row(groups, "notes", "kind-culture"), { kind: "count", value: content.notes.filter((item) => item.kind === "culture").length });
  assert.deepEqual(row(groups, "story", "pages"), { kind: "count", value: content.story?.pages.length ?? 0 });
  assert.deepEqual(row(groups, "questions", "total"), { kind: "count", value: content.questions.length, target: SONG_TARGETS.questions });
  assert.deepEqual(row(groups, "questions", "listening"), { kind: "count", value: 1, target: SONG_TARGETS.listening });
  assert.deepEqual(row(groups, "questions", "type-choice"), { kind: "count", value: content.questions.filter((question) => question.type === "choice").length });
  assert.ok(statShort(row(groups, "questions", "total")), "fewer than 30 questions is flagged");
  assert.deepEqual(row(groups, "media", "revisions"), { kind: "count", value: 3 });
  assert.deepEqual(row(groups, "voices", "none"), { kind: "text", value: "—" });
});

test("song stats: voices count boxes, checks and recorded length", () => {
  const content: DraftContent = structuredClone(base);
  content.voices = {
    version: 1,
    teacher: { nameFa: "سارا", gender: "woman" },
    boxes: [
      {
        id: "v-1",
        titleFa: "یک",
        focus: "sound",
        noteFa: "n",
        lineIds: [content.lyrics[0].id],
        scriptFa: "سلام به همه خوش آمدید",
        checks: [{ type: "truefalse" } as never, { type: "choice" } as never],
      },
      { id: "v-2", titleFa: "دو", focus: "usage", noteFa: "n", checks: [{ type: "choice" } as never], examples: [{ text: "a" } as never] },
    ],
  };
  const groups = songStats({ content, voiceFiles: { "v-1": { durationMs: 95_000 } } });
  assert.deepEqual(row(groups, "voices", "boxes"), { kind: "count", value: 2 });
  assert.deepEqual(row(groups, "voices", "checks"), { kind: "count", value: 3 });
  assert.deepEqual(row(groups, "voices", "recorded"), { kind: "count", value: 1, of: 2 });
  assert.deepEqual(row(groups, "voices", "duration"), { kind: "ms", value: 95_000 });
  assert.deepEqual(row(groups, "voices", "script"), { kind: "count", value: 5 });
  assert.deepEqual(row(groups, "voices", "lines"), { kind: "count", value: 1, of: 2 });
  const checks = groups.find((group) => group.id === "voices")?.rows.find((entry) => entry.id === "checks");
  assert.match(checks?.detailFa ?? "", /چندگزینه‌ای 2/);
});

test("song stats: rows, groups and the whole report copy as text", () => {
  const groups = songStats({ content: base });
  const total = groups.find((group) => group.id === "questions")?.rows[0];
  assert.ok(total);
  assert.equal(plain(total.value), `${base.questions.length} / 30`);
  assert.match(statRowText(total, "en", plain(total.value)), /^All questions: \d+ \/ 30 \(choice \d+/);
  const all = statsReport(groups, "fa", "Quiet Step", plain);
  assert.ok(all.startsWith("Quiet Step\n"));
  for (const group of groups) assert.ok(all.includes(`■ ${group.fa}`), `${group.id} is in the report`);
  const one = statsReport(groups, "en", "Quiet Step", plain, "grammar");
  assert.ok(one.includes("■ Grammar"));
  assert.ok(!one.includes("■ Lyrics"), "a group copy holds only that group");
  assert.equal(plain({ kind: "ms", value: 5 }), "5ms");
  assert.equal(plain({ kind: "bytes", value: 7 }), "7B");
});
