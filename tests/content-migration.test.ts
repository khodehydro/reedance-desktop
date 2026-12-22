import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

/**
 * 1.0.74: sentences and idioms are one list ("sentences & expressions", every
 * item has a `kind`), grammar is only grammar, and `notes` is the new list of
 * learner notes. Stored projects move once (database migration v11 and
 * src/main/contentMigration.ts); nothing else in the Studio reads the old shape.
 */
const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-content-migration-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

import { migrateReetalkContent, migrateReeviewDoc, migrateReeviewDraft, migrateSongContent } from "../src/main/contentMigration";
import { all, closeDatabase, flushNow, get, openDatabase, run } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { getProjectDetail } from "../src/main/projects";
import { validateContentSemantics, validateDraftStructure } from "../src/main/validation";
import type { DraftContent } from "../src/shared/types";

type Json = Record<string, any>;

before(async () => {
  await openDatabase();
});
after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/** A song in the shape every Studio before 1.0.74 stored. */
function oldSong(): Json {
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "voices-quiet-step.rddraft.json"), "utf8")) as Json;
  const idiom = draft.sentences.find((item: Json) => item.id === "one-step");
  const hope = draft.sentences.find((item: Json) => item.id === "hope-sentence");
  const { kind: _a, ...oldIdiom } = idiom;
  const { kind: _b, ...oldHope } = hope;
  const ordered: Json = {};
  for (const [key, value] of Object.entries(draft)) {
    if (key === "sentences") {
      ordered.idioms = [oldIdiom, { ...oldIdiom, id: "hope-sentence", text: "keep hope alive" }];
      ordered.sentences = [oldHope];
    } else if (key === "notes" || key === "authorNotes") continue;
    else ordered[key] = value;
  }
  ordered.notes = "Operator note: line 2 had a typo.";
  ordered.highlights = { vocabulary: [{ lexemeId: "en:keep" }], idioms: [{ idiomId: "one-step", reasonFa: "پرکاربرد", reasonEn: "Common" }, { idiomId: "hope-sentence" }] };
  ordered.idAliases = [{ kind: "idiom", from: "step-by-step", to: "one-step" }];
  for (const box of ordered.voices.boxes) {
    if (box.links?.sentenceIds) {
      box.links = { ...box.links, idiomIds: ["one-step"], sentenceIds: box.links.sentenceIds.filter((id: string) => id !== "one-step") };
    }
  }
  return ordered;
}

test("a stored song: idioms join sentences with a kind, the notes string becomes authorNotes", () => {
  const song = oldSong();
  assert.equal(migrateSongContent(song), true);
  assert.equal("idioms" in song, false);
  assert.deepEqual(
    song.sentences.map((item: Json) => [item.id, item.kind]),
    [
      ["hope-sentence", "sentence"],
      ["one-step", "idiom"],
      ["hope-sentence-idiom", "idiom"],
    ],
    "sentences first, then the idioms; a colliding id gets a suffix",
  );
  assert.equal(Object.keys(song.sentences[1])[1], "kind", "kind sits right after id");
  assert.equal(song.authorNotes, "Operator note: line 2 had a typo.");
  assert.deepEqual(song.notes, [], "learner notes start empty: the content agent writes them");
  assert.deepEqual(song.highlights, {
    vocabulary: [{ lexemeId: "en:keep" }],
    sentences: [{ sentenceId: "one-step", reasonFa: "پرکاربرد", reasonEn: "Common" }, { sentenceId: "hope-sentence-idiom" }],
  });
  assert.deepEqual(song.idAliases, [{ kind: "sentence", from: "step-by-step", to: "one-step" }]);
  const linked = song.voices.boxes.filter((box: Json) => box.links);
  assert.ok(linked.length > 0);
  for (const box of linked) {
    assert.equal("idiomIds" in box.links, false, "voice links point at sentences");
    if (box.links.sentenceIds) assert.ok(box.links.sentenceIds.length <= 4);
  }
  assert.ok(linked.some((box: Json) => box.links.sentenceIds?.includes("one-step")));
  assert.equal(migrateSongContent(song), false, "running it again changes nothing");
});

test("a stored ReeTalk dialogue: phrases become sentences (expression), notes start empty", () => {
  const dialogue = JSON.parse(fs.readFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), "utf8")) as Json;
  const { sentences, notes: _notes, ...rest } = dialogue.learning;
  dialogue.learning = { ...rest, phrases: sentences.map(({ kind: _kind, ...item }: Json) => item) };
  // `questions` moves behind the new lists, like the contract order.
  assert.equal(migrateSongContent(dialogue), true, "the song entry point hands a dialogue over");
  assert.deepEqual(Object.keys(dialogue.learning), ["words", "grammar", "sentences", "notes", "questions"]);
  assert.ok(dialogue.learning.sentences.every((item: Json) => item.kind === "expression"));
  assert.deepEqual(dialogue.learning.notes, []);
  assert.equal(migrateReetalkContent(dialogue), false);
});

test("a ReeView film: card idioms join the card sentences and the censor log counts sentences", () => {
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as Json;
  for (const card of draft.cards) {
    const ordered: Json = {};
    for (const [key, value] of Object.entries(card)) ordered[key === "sentences" ? "idioms" : key] = key === "sentences" ? (value as Json[]).map(({ kind: _k, ...item }) => item) : value;
    for (const key of Object.keys(card)) delete card[key];
    Object.assign(card, ordered);
  }
  draft.censorLog = [{ at: "2026-01-01T00:00:00Z", kind: "card", cardId: "c-9", removed: { lines: 2, vocabulary: 1, grammar: 0, idioms: 1, notes: 1, questions: 1, speakers: 0 } }];
  const doc = { schemaVersion: 1, draft };
  assert.equal(migrateReeviewDoc(doc), true);
  assert.equal(draft.cards[0].sentences[0].kind, "idiom");
  assert.ok(draft.cards.every((card: Json) => !("idioms" in card) && Object.keys(card).indexOf("sentences") === Object.keys(card).indexOf("grammar") + 1));
  assert.deepEqual(Object.keys(draft.censorLog[0].removed), ["lines", "vocabulary", "grammar", "sentences", "notes", "questions", "speakers"]);
  assert.equal(migrateReeviewDraft(draft), false);
});

test("database v12 moves stored projects, export counts and ReeView film files once", async () => {
  const projectId = importDraftFile(path.join(repo, "contracts", "fixtures", "voices-quiet-step.rddraft.json")).projectId;
  const song = oldSong();
  run("UPDATE projects SET draft_json = ?, content_json = ? WHERE project_id = ?", [JSON.stringify(song), JSON.stringify(song), projectId]);
  const before = get<{ content_hash: string }>("SELECT content_hash FROM projects WHERE project_id = ?", [projectId])!;
  run("ALTER TABLE export_counts RENAME COLUMN note_count TO idiom_count;");
  const filmDir = path.join(workspace, "reeview", "projects");
  fs.mkdirSync(filmDir, { recursive: true });
  const film = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as Json;
  for (const card of film.cards) {
    card.idioms = card.sentences.map(({ kind: _k, ...item }: Json) => item);
    delete card.sentences;
  }
  fs.writeFileSync(path.join(filmDir, "film.json"), JSON.stringify({ schemaVersion: 1, draft: film }));
  fs.writeFileSync(path.join(filmDir, "broken.json"), "{ not json");
  run("PRAGMA user_version = 10;");
  flushNow();
  closeDatabase();

  await openDatabase();
  // v11 moved the old shapes; v12 added project_languages (teaching languages, 1.0.75);
  // v13 wipes the stale lexeme registry cache (1.0.79).
  assert.equal(get<{ user_version: number }>("PRAGMA user_version;")?.user_version, 13);
  const detail = getProjectDetail(projectId);
  const content = detail.content as DraftContent;
  assert.equal("idioms" in content, false);
  assert.ok(content.sentences.every((item) => typeof item.kind === "string"));
  assert.equal(content.authorNotes, "Operator note: line 2 had a typo.");
  assert.deepEqual(content.notes, []);
  assert.deepEqual(validateDraftStructure(content), [], "the moved project follows the new draft schema");
  assert.deepEqual(validateContentSemantics(content).filter((issue) => issue.severity === "error"), []);
  const after = get<{ content_hash: string }>("SELECT content_hash FROM projects WHERE project_id = ?", [projectId])!;
  assert.notEqual(after.content_hash, before.content_hash, "the content hash follows the new content (approvals are asked again)");
  const columns = all<{ name: string }>("PRAGMA table_info(export_counts);").map((row) => row.name);
  assert.ok(columns.includes("note_count") && !columns.includes("idiom_count"));
  const moved = JSON.parse(fs.readFileSync(path.join(filmDir, "film.json"), "utf8")) as Json;
  assert.ok(moved.draft.cards.every((card: Json) => Array.isArray(card.sentences) && !("idioms" in card)));
  assert.equal(fs.readFileSync(path.join(filmDir, "broken.json"), "utf8"), "{ not json", "a damaged film file is left alone");
});

test("importing an old draft (idioms, a notes string) moves it to the new shape with a warning", async () => {
  const { parseDraftBytes } = await import("../src/main/import");
  const song = oldSong();
  delete song.voices; // keep the old draft minimal
  delete song.highlights;
  const parsed = parseDraftBytes(Buffer.from(JSON.stringify(song, null, 2)), "old-song.rddraft.json");
  assert.equal(parsed.kind, "song");
  const draft = parsed.draft as DraftContent;
  assert.equal("idioms" in draft, false);
  assert.ok(draft.sentences.some((item) => item.kind === "idiom"));
  assert.equal(draft.authorNotes, "Operator note: line 2 had a typo.");
  assert.ok(parsed.warnings.some((issue) => /1\.0\.74/.test(issue.message)), "the import says the draft was moved");

  const fresh = parseDraftBytes(fs.readFileSync(path.join(repo, "contracts", "fixtures", "voices-quiet-step.rddraft.json")), "voices-quiet-step.rddraft.json");
  assert.ok(!fresh.warnings.some((issue) => /1\.0\.74/.test(issue.message)), "a current draft is not touched");

  const { importReeviewBytes } = await import("../src/main/reeview");
  const film = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as Json;
  for (const card of film.cards) {
    card.idioms = card.sentences.map(({ kind: _k, ...item }: Json) => item);
    delete card.sentences;
  }
  const outcome = importReeviewBytes(Buffer.from(JSON.stringify(film)), "old-film.reeview.json");
  assert.equal(outcome.cards, film.cards.length, "an old ReeView film imports");
});

test("the validator names the old shape plainly (idioms, a notes string) for the content agent", () => {
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "quiet-step.rddraft.json"), "utf8")) as Json;
  draft.idioms = draft.sentences.filter((item: Json) => item.kind === "idiom");
  draft.notes = "Operator note";
  const issues = validateDraftStructure(draft);
  assert.ok(issues.some((issue) => issue.path === "$.idioms" && /1\.0\.74/.test(issue.message) && /CONTENT_SENTENCES_NOTES_PROMPT_FA/.test(issue.message)));
  assert.ok(issues.some((issue) => issue.path === "$.notes" && /authorNotes/.test(issue.message)));
});
