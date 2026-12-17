import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const root = path.join(__dirname, "..");
const fixture = path.join(root, "contracts", "fixtures", "quiet-step.rddraft.json");

function run(...args: string[]): { code: number | null; out: string } {
  const result = spawnSync(process.execPath, ["--import", "tsx", path.join(root, "scripts", "validate-draft.ts"), ...args], { cwd: root, encoding: "utf8" });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

test("validate:draft accepts a contract-valid draft and flags editorial gaps only in --strict mode", () => {
  const normal = run(fixture);
  assert.equal(normal.code, 0, normal.out);
  assert.match(normal.out, /✓ .*quiet-step/);
  assert.match(normal.out, /story has 2 lines \(minimum 25\)/);
  const strict = run(fixture, "--strict");
  assert.equal(strict.code, 1, "quality rules block in strict mode");
});

test("validate:draft blocks what the studio import would reject", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-validate-"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  draft.lyrics[1].language = "es"; // foreign line that still teaches words
  draft.lyrics[0].startMs = 10; // timings belong to the studio
  const file = path.join(dir, "bad.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(draft));
  fs.writeFileSync(path.join(dir, "bom.rddraft.json"), "\ufeff{}");
  const result = run(dir);
  assert.equal(result.code, 1);
  assert.match(result.out, /startMs/);
  assert.match(result.out, /UTF-8 BOM/);
  assert.match(result.out, /0\/2 draft\(s\) pass/);
});

test("validate:draft --baseline guards the ids a migration must keep", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-migrate-"));
  const before = path.join(dir, "before");
  const after = path.join(dir, "after");
  fs.mkdirSync(before);
  fs.mkdirSync(after);
  fs.copyFileSync(fixture, path.join(before, "quiet-step.rddraft.json"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  draft.lyrics[0].text = "One quiet step!";
  draft.lyrics[0].tokens[draft.lyrics[0].tokens.length - 1].surface = "step!";
  fs.writeFileSync(path.join(after, "quiet-step.rddraft.json"), JSON.stringify(draft));

  const intact = run(after, "--baseline", before);
  assert.equal(intact.code, 0, intact.out);
  assert.match(intact.out, /baseline=quiet-step\.rddraft\.json changedLines=1/);
  assert.match(intact.out, /note .*text of "line-1" changed/);

  const renamed = structuredClone(draft);
  renamed.vocabulary[0].lexemeId = "en:quiet-adj";
  for (const line of renamed.lyrics) for (const token of line.tokens) if (token.lexemeId === "en:quiet") token.lexemeId = "en:quiet-adj";
  for (const question of renamed.questions) {
    if (question.relatedLexemeIds) question.relatedLexemeIds = question.relatedLexemeIds.map((id: string) => (id === "en:quiet" ? "en:quiet-adj" : id));
    for (const pair of question.pairs ?? []) if (pair.lexemeId === "en:quiet") pair.lexemeId = "en:quiet-adj";
  }
  for (const word of renamed.vocabulary) for (const kind of ["synonyms", "antonyms"]) for (const item of word[kind] ?? []) if (item.lexemeId === "en:quiet") item.lexemeId = "en:quiet-adj";
  fs.writeFileSync(path.join(after, "quiet-step.rddraft.json"), JSON.stringify(renamed));
  const lost = run(after, "--baseline", before, "--strict");
  assert.equal(lost.code, 1);
  assert.match(lost.out, /lexemeId "en:quiet" disappeared/);

  fs.mkdirSync(path.join(dir, "empty"));
  const noOriginal = run(after, "--baseline", path.join(dir, "empty"));
  assert.match(noOriginal.out, /no original with songId "quiet-step"/);
});

test("validate:draft --strict checks the Android per-line learning sheet", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-sheet-"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  // Line 3 repeats line 2; the grammar card is linked only to line 2.
  draft.lyrics.push({ ...structuredClone(draft.lyrics[1]), id: "line-3" });
  draft.grammar[0].lineIds = ["line-2"];
  const idiom = draft.sentences.find((item: { kind: string }) => item.kind === "idiom");
  idiom.lineId = undefined; // "one step at a time" is not a whole line
  draft.sentences = [{ ...draft.sentences[0], lineId: undefined, text: "We keep going." }, idiom];
  for (const note of draft.notes) if (note.lineIds?.includes("line-1")) note.lineIds = undefined;
  const file = path.join(dir, "sheet.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(draft));
  const out = run(file).out;
  assert.match(out, /lineSheets=67%/, "two of three lines show grammar, notes or sentences");
  assert.match(out, /only 67% of song-language lines show a grammar card, note or sentence .* empty sheets: line-1/);
  assert.match(out, /linked to a repeated line but not to its repeats line-3/);
  assert.match(out, /idiom "one step at a time" has no lineId/);

  draft.grammar[0].lineIds = undefined;
  draft.grammar[0].example.text = "Hope keeps us alive.";
  fs.writeFileSync(file, JSON.stringify(draft));
  assert.match(run(file).out, /is not linked to any line — it never appears in Android's "Learn this line" sheet/);
});

test("1.0.67: the song class is gone; voices replace it (a draft with `class` is refused, nothing asks for one)", () => {
  const plain = run(fixture);
  assert.doesNotMatch(plain.out, /class/i, plain.out);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-noclass-"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  draft.class = { version: 1 };
  const withClass = path.join(dir, "with-class.rddraft.json");
  fs.writeFileSync(withClass, JSON.stringify(draft));
  const refused = run(withClass);
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /ERROR +\$\.class: class is not part of a song any more \(removed in Studio 1\.0\.67\): delete the whole key/);
  assert.match(refused.out, /کلید class دیگر وجود ندارد/, "the agent is told in Persian too");
});

test("1.0.50: validate:draft recognises a ReeView film JSON (R rules block, W rules are quality)", () => {
  const film = path.join(root, "contracts", "fixtures", "reeview-lighthouse.reeview.json");
  const ok = run(film);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /contentType=reeview cards=5 lines=15/);
  assert.match(ok.out, /quality\s+cards: W1/);
  assert.doesNotMatch(ok.out, /not allowed in a content-only draft/, "a ReeView JSON carries its times");
  assert.equal(run(film, "--strict").code, 1, "W1 blocks with --strict");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-cli-"));
  const broken = JSON.parse(fs.readFileSync(film, "utf8"));
  broken.cards[0].lines[1].startMs = broken.cards[0].endMs + 1000; // R9 (and R10)
  broken.cards[0].lines[1].endMs = broken.cards[0].endMs + 3000;
  const file = path.join(dir, "en-broken.reeview.json");
  fs.writeFileSync(file, JSON.stringify(broken));
  const bad = run(file);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /ERROR\s+cards\.c-1\.lines\.c-1-l-2: R9/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("1.0.67: validate:draft --strict checks the whole question bank and the Persian letters", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-bank-"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  draft.lyrics[0].translationFa = "یک گام آرام"; // fine
  draft.lyrics[1].translationFa = "اميد را زنده نگه مي‌دارم"; // Arabic yeh
  draft.highlights = { vocabulary: [{ lexemeId: "en:step", reasonFa: "پرکاربرد", reasonEn: "frequent" }] };
  const order = draft.questions.find((question: { type: string }) => question.type === "order");
  delete order.translationFa;
  draft.questions.push({ ...structuredClone(order), id: "line-order-again" }); // same question twice
  const typing = draft.questions.find((question: { type: string }) => question.type === "typing");
  draft.questions.push({ ...structuredClone(typing), id: "hope-listen", lineId: "line-1", listen: { lineIds: ["line-2"] } });
  const file = path.join(dir, "bank.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(draft));
  const out = run(file, "--strict").out;
  assert.match(out, /only 6 questions \(minimum 30\)/);
  assert.match(out, /no speak question — the bank has every type/);
  assert.match(out, /0 "Story comprehension" question\(s\) \(skillEn\), at least 3/);
  assert.match(out, /0 "Conjugation" question\(s\)/);
  assert.match(out, /"line-order-again" asks the same as "line-order"/);
  assert.match(out, /a listening question's lineId is the first line it plays \("line-2"\)/);
  assert.match(out, /an order question in the song's language needs translationFa/);
  assert.match(out, /key word\(s\) en:step are in no question/);
  assert.match(out, /Persian text\(s\) use the Arabic ي \/ ى \/ ك — write ی and ک: lyrics\[1\]\.translationFa/);
});

test("validate:draft --strict keeps notes educational: no background, artist, trivia, dates or statistics", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-notes-"));
  const draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  const base = { titleEn: "Note", bodyEn: "A learning note." };
  draft.notes = [
    { id: "note-story", kind: "background", titleFa: "داستان آهنگ", bodyFa: "این آهنگ دربارهٔ یک جدایی است.", ...base },
    { id: "note-artist", kind: "culture", titleFa: "خواننده", bodyFa: "Reedance Contract Tests این را دوست دارد.", ...base },
    { id: "note-album", kind: "usage", titleFa: "آلبوم", bodyFa: "این آهنگ در آلبوم دوم آمد.", ...base },
    { id: "note-year", kind: "culture", titleFa: "تاریخ", bodyFa: "این عبارت از سال ۱۹۸۰ رایج شد.", ...base },
    { id: "note-stat", kind: "usage", titleFa: "آمار", bodyFa: "۷۰٪ مردم این را می‌گویند.", ...base },
    { id: "note-ok", kind: "usage", titleFa: "cheers در بریتانیا", bodyFa: "در بریتانیا cheers در محاوره به معنی «مرسی» هم به کار می‌رود.", ...base },
  ];
  const file = path.join(dir, "notes.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(draft));
  const out = run(file, "--strict").out;
  assert.match(out, /notes\[0\]: note "داستان آهنگ": kind "background" is not used/);
  assert.match(out, /notes\[1\]: note "خواننده": mentions "Reedance Contract Tests"/);
  assert.match(out, /notes\[2\]: note "آلبوم": "آلبوم" reads like trivia/);
  assert.match(out, /notes\[3\]: note "تاریخ": contains a year \("۱۹۸۰"\)/);
  assert.match(out, /notes\[4\]: note "آمار": contains a percentage/);
  assert.doesNotMatch(out, /notes\[5\]/, "a regional usage note is exactly what notes are for");
});
