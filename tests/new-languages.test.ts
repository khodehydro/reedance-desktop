import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import initSqlJs from "sql.js";
import { ANDROID_PENDING_LANGUAGES, LANGUAGE_META, SUPPORTED_LANGUAGES, type DraftContent, type RightsChecklist } from "../src/shared/types";
import { decryptPack, sha256Hex } from "../src/main/crypto/pack";
import { readZipStrict } from "../src/main/crypto/zip";
import { closeDatabase, openDatabase } from "../src/main/db";
import { runQuickExport } from "../src/main/exporter";
import { importDraftFile } from "../src/main/import";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";
import { importAudio } from "../src/main/media";
import { dbFile } from "../src/main/paths";
import {
  approveProject,
  getProjectDetail,
  preflight,
  saveContent,
  saveMarks,
  saveMedia,
  saveRights,
  setReviewed,
} from "../src/main/projects";
import { validateContentSemantics, validateDraftStructure, validateLessonStructure } from "../src/main/validation";

/**
 * German, French and Russian (Studio 1.0.17): drafts validate against the
 * seven-language contract, a database created by an older studio is migrated
 * (the songs CHECK constraint), and a Russian project with Cyrillic text goes
 * all the way to a valid `.rdpack`, flagged until Android ships the update.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-new-lang-test-"));

process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

type NewLanguage = "de" | "fr" | "ru";

const LYRICS: Record<NewLanguage, { songId: string; title: string; lines: [string, string[]][] }> = {
  de: {
    songId: "leiser-schritt",
    title: "Leiser Schritt",
    lines: [
      ["Ein leiser Schritt.", ["Ein", "leiser", "Schritt."]],
      ["Ich halte Hoffnung wach.", ["Ich", "halte", "Hoffnung", "wach."]],
    ],
  },
  fr: {
    songId: "pas-discret",
    title: "Pas discret",
    lines: [
      ["Un pas discret.", ["Un", "pas", "discret."]],
      ["Je garde l'espoir vivant.", ["Je", "garde", "l'espoir", "vivant."]],
    ],
  },
  ru: {
    songId: "tikhiy-shag",
    title: "Тихий шаг",
    lines: [
      ["Один тихий шаг.", ["Один", "тихий", "шаг."]],
      ["Я храню надежду живой.", ["Я", "храню", "надежду", "живой."]],
    ],
  },
};

function draftFor(language: NewLanguage): DraftContent {
  const base = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;
  const rewrite = (value: unknown): unknown => {
    if (typeof value === "string") return value.startsWith("en:") ? `${language}:${value.slice(3)}` : value;
    if (Array.isArray(value)) return value.map(rewrite);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, rewrite(inner)]));
    }
    return value;
  };
  const draft = rewrite(base) as DraftContent;
  const spec = LYRICS[language];
  draft.songId = spec.songId;
  draft.targetLanguage = language;
  draft.locale = LANGUAGE_META[language].locale;
  draft.title = spec.title;
  draft.artist = "Reedance Originals";
  draft.lyrics.forEach((line, index) => {
    const [text, surfaces] = spec.lines[index];
    assert.equal(surfaces.length, line.tokens.length, "fixture token count");
    line.text = text;
    line.tokens.forEach((token, tokenIndex) => {
      token.surface = surfaces[tokenIndex];
    });
  });
  return draft;
}

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "demo-licence-2026-01",
  notes: "",
  audioCredit: "Silent fixture audio",
  coverCredit: "",
};

before(async () => {
  // Simulate a database written by Studio ≤1.0.16: schema v4 with the
  // en/es/ko/tr CHECK on songs. Opening it must run the v5 migration.
  await openDatabase();
  closeDatabase();
  const SQL = await initSqlJs({ locateFile: (file) => path.join(process.env.REEDANCE_SQL_WASM_DIR as string, file) });
  const old = new SQL.Database(fs.readFileSync(dbFile()));
  old.exec(`
    PRAGMA foreign_keys = OFF;
    DROP TABLE songs;
    CREATE TABLE songs(
      song_id TEXT PRIMARY KEY,
      target_language TEXT NOT NULL CHECK(target_language IN ('en','es','ko','tr')),
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    PRAGMA user_version = 4;
  `);
  assert.throws(() => old.run("INSERT INTO songs VALUES ('x', 'ru', 't', 'a', 'now')"), /CHECK/);
  fs.writeFileSync(dbFile(), Buffer.from(old.export()));
  old.close();
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("the studio offers seven languages; de/fr/ru are flagged until Android ships them", () => {
  assert.deepEqual([...SUPPORTED_LANGUAGES], ["en", "es", "ko", "tr", "de", "fr", "ru"]);
  assert.deepEqual([...ANDROID_PENDING_LANGUAGES], ["de", "fr", "ru"]);
  assert.equal(LANGUAGE_META.de.locale, "de-DE");
  assert.equal(LANGUAGE_META.fr.locale, "fr-FR");
  assert.equal(LANGUAGE_META.ru.locale, "ru-RU");
});

for (const language of ["de", "fr", "ru"] as const) {
  test(`a ${language} draft passes the contract and the semantic rules`, () => {
    const draft = draftFor(language);
    assert.deepEqual(validateDraftStructure(draft), []);
    const issues = validateContentSemantics(draft);
    assert.deepEqual(issues.filter((issue) => issue.severity === "error"), []);
    assert.ok(
      !issues.some((issue) => issue.message.includes("reconstruct")),
      "tokens rebuild the localized line text (Cyrillic, elisions, umlauts)",
    );
  });
}

test("a lexemeId must still be an ASCII slug with the song's own prefix", () => {
  const draft = draftFor("ru");
  draft.vocabulary[0].lexemeId = "ru:тихий";
  draft.lyrics[0].tokens[1].lexemeId = "ru:тихий";
  assert.ok(validateDraftStructure(draft).length > 0, "Cyrillic slugs are rejected by the schema");

  const wrongPrefix = draftFor("de");
  wrongPrefix.vocabulary[0].lexemeId = "fr:quiet";
  assert.ok(
    validateContentSemantics(wrongPrefix).some((issue) => issue.severity === "error" && issue.path.startsWith("vocabulary[0]")),
    "a de song cannot carry fr: lexemes",
  );
});

let projectId = "";

test("a Russian draft imports into a migrated database and is flagged for Android", () => {
  const file = path.join(workspace, "tikhiy-shag.rddraft.json");
  fs.writeFileSync(file, JSON.stringify(draftFor("ru"), null, 2));
  const outcome = importDraftFile(file);
  projectId = outcome.projectId;
  const detail = getProjectDetail(projectId);
  assert.equal(detail.summary.targetLanguage, "ru");
  assert.equal(detail.summary.title, "Тихий шаг");
  const warning = detail.warnings.find((issue) => issue.path === "targetLanguage");
  assert.ok(warning, "ru is flagged until Android accepts it");
  assert.match(warning.message, /ANDROID_DE_FR_RU_PROMPT_FA\.md/);
});

test("a Russian project exports a pack whose lesson.json validates", () => {
  const detail = getProjectDetail(projectId);
  saveContent(projectId, detail.content as DraftContent);
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  saveMedia(projectId, imported.media, true);
  saveMarks(
    projectId,
    [
      { lineId: "line-1", startMs: 0, endMs: null },
      { lineId: "line-2", startMs: 2000, endMs: null },
    ],
    imported.media,
    detail.content,
  );
  saveRights(projectId, rights);
  setReviewed(projectId, ["line-1", "line-2"], true);
  approveProject(projectId, "QA operator", "Russian smoke test");
  assert.equal(preflight(projectId).canExport, true, "the Android warning does not block the export");

  const { encryptionKeyId } = ensureStudioKeys();
  const exported = runQuickExport(projectId, { access: "free" }, { archiveRoot: path.join(workspace, "archive") });
  const pack = fs.readFileSync(exported.packPath);
  assert.equal(sha256Hex(pack), exported.packSha256);
  const { plaintext } = decryptPack(pack, getAesKey(encryptionKeyId));
  const lesson = JSON.parse(readZipStrict(plaintext).files["lesson.json"].toString("utf8"));
  assert.equal(lesson.targetLanguage, "ru");
  assert.equal(lesson.locale, "ru-RU");
  assert.equal(lesson.title, "Тихий шаг");
  assert.equal(lesson.lyrics[1].text, "Я храню надежду живой.");
  assert.ok(lesson.vocabulary.every((word: { lexemeId: string }) => word.lexemeId.startsWith("ru:")));
  assert.deepEqual(validateLessonStructure(lesson), []);
});
