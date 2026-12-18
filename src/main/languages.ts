import { all, run, scalar } from "./db";
import { hashJson, nowIso } from "./util";
import type { DraftContent, ProjectLanguage } from "../shared/types";

/**
 * Teaching languages (1.0.75): one translated content file per language,
 * stored beside the project and packed as `lang-XX.json`.
 *
 * The base content stays exactly what it was — Persian in the `*Fa` slots,
 * English in the `*En` slots. A language file is a full copy of that content
 * whose `*Fa` slots hold another language and whose `contentLanguage` says
 * which one. Nothing here touches `content_json`, `content_hash` or the
 * approval flow: a translation is an attachment, not an edit.
 *
 * Only the database and the pure checks live in this module, so `projects`
 * (detail, add, remove) and `exporter` (packing) can both use it without an
 * import cycle.
 */
export const MAX_LANGUAGES = 10;
const LANG_CODE_RE = /^[a-z]{2,3}$/;
/** fa travels in the base `*Fa` slots, en in the base `*En` slots — a separate file for either would duplicate the base. */
const RESERVED_LANGUAGES = new Set(["fa", "en"]);

interface LanguageRow {
  language: string;
  content_json: string;
  content_sha256: string;
  source_name: string | null;
  base_hash_at_add: string;
  added_at: string;
}

/** What a stored (or newly imported) language file looks like against the base content. */
export interface LanguageCheck {
  /** The `contentLanguage` code; valid (and only then) when `errors` has no code complaint. */
  code: string;
  /** Blocking: the file cannot be packed as it is. */
  errors: string[];
  /** The translation is behind the base content; it ships as is. */
  warnings: string[];
  /** Base ids the translation does not carry (notes, sentences, grammar, questions, vocabulary, story lines). */
  missing: number;
  /** Ids the translation carries that the base does not. */
  extra: number;
}

function previewIds(ids: readonly string[]): string {
  const shown = ids.slice(0, 5).join(", ");
  return ids.length > 5 ? `${shown}, …` : shown;
}

function compareIds(label: string, baseIds: readonly string[], langIds: readonly string[], check: LanguageCheck): void {
  const baseSet = new Set(baseIds);
  const langSet = new Set(langIds);
  const missing = baseIds.filter((id) => !langSet.has(id));
  const extra = langIds.filter((id) => !baseSet.has(id));
  check.missing += missing.length;
  check.extra += extra.length;
  if (missing.length) check.warnings.push(`${missing.length} ${label} missing in the translation (${previewIds(missing)})`);
  if (extra.length) check.warnings.push(`${extra.length} ${label} not in the base content (${previewIds(extra)})`);
}

function noteIds(content: DraftContent): string[] {
  return content.notes.map((note) => note.id);
}
function sentenceIds(content: DraftContent): string[] {
  return content.sentences.map((item) => item.id);
}
function grammarIds(content: DraftContent): string[] {
  return content.grammar.map((item) => item.id);
}
function questionIds(content: DraftContent): string[] {
  return content.questions.map((item) => item.id);
}
function lexemeIds(content: DraftContent): string[] {
  return content.vocabulary.map((word) => word.lexemeId);
}
function storyLineIds(content: DraftContent): string[] {
  return (content.story?.pages ?? []).flatMap((page) => (page.lines ?? []).map((line) => line.id));
}

/**
 * The checks that decide whether a language file may enter this project and
 * whether it may still go into a pack:
 *
 * - identity: the file must be a translation of THIS song (same songId,
 *   targetLanguage and locale) — a different song is a different project;
 * - `contentLanguage`: present, 2–3 lowercase letters, not `fa`/`en`;
 * - lyric lines: the same ids in the same order as the base, because the
 *   published timings are the base's marks and Android highlights by line id;
 * - everything else (notes, sentences, grammar, questions, vocabulary,
 *   story lines): id sets are compared and reported as warnings — a
 *   translation that is behind ships as it is, the app simply shows what it
 *   carries.
 */
export function languageProblems(base: DraftContent, language: DraftContent): LanguageCheck {
  const check: LanguageCheck = { code: "", errors: [], warnings: [], missing: 0, extra: 0 };
  const code = typeof language.contentLanguage === "string" ? language.contentLanguage : "";
  if (!code) {
    check.errors.push(`contentLanguage is missing — add "contentLanguage": "<code>" (e.g. "tr") to the file`);
  } else if (!LANG_CODE_RE.test(code)) {
    check.errors.push(`contentLanguage "${code}" must be 2–3 lowercase letters (e.g. "tr", "ja")`);
  } else if (RESERVED_LANGUAGES.has(code)) {
    check.errors.push(`contentLanguage "${code}" already travels in the base file (fa = the *Fa slots, en = the *En slots)`);
  } else {
    check.code = code;
  }
  if (language.songId !== base.songId) {
    check.errors.push(`the file is for song "${language.songId}", not "${base.songId}"`);
  }
  if (language.targetLanguage !== base.targetLanguage) {
    check.errors.push(`the file's targetLanguage is ${language.targetLanguage}, the project is ${base.targetLanguage}`);
  }
  if (language.locale !== base.locale) {
    check.errors.push(`the file's locale is ${language.locale}, the project is ${base.locale}`);
  }
  const baseLines = base.lyrics.map((line) => line.id);
  const langLines = language.lyrics.map((line) => line.id);
  if (baseLines.join("\u0000") !== langLines.join("\u0000")) {
    const at = baseLines.findIndex((id, index) => id !== langLines[index]);
    const where = at < 0 ? `after ${langLines.length} line(s)` : `at line #${at + 1} ("${baseLines[at]}" vs "${langLines[at] ?? "—"}")`;
    check.errors.push(
      `lyric lines differ from the base content (${langLines.length} lines vs ${baseLines.length}) ${where}; ` +
        `the translation must keep the same line ids in the same order`,
    );
  }
  compareIds("note", noteIds(base), noteIds(language), check);
  compareIds("sentence", sentenceIds(base), sentenceIds(language), check);
  compareIds("grammar card", grammarIds(base), grammarIds(language), check);
  compareIds("question", questionIds(base), questionIds(language), check);
  compareIds("vocabulary word", lexemeIds(base), lexemeIds(language), check);
  compareIds("story line", storyLineIds(base), storyLineIds(language), check);
  const baseTables = base.vocabularyTables.length;
  const langTables = language.vocabularyTables.length;
  if (baseTables !== langTables) {
    const diff = baseTables - langTables;
    if (diff > 0) {
      check.missing += diff;
      check.warnings.push(`${diff} vocabulary table(s) missing in the translation`);
    } else {
      check.extra += -diff;
      check.warnings.push(`${-diff} vocabulary table(s) not in the base content`);
    }
  }
  return check;
}

/** All stored language files of a project, parsed; ordered by code so exports are deterministic. */
export function readLanguageContents(projectId: string): { language: string; content: DraftContent }[] {
  return all<LanguageRow>(
    "SELECT language, content_json, content_sha256, source_name, base_hash_at_add, added_at FROM project_languages WHERE project_id = ? ORDER BY language",
    [projectId],
  ).map((row) => ({ language: row.language, content: JSON.parse(row.content_json) as DraftContent }));
}

/** The list shown in Studio; `baseContentChanged` compares the base hash recorded at add time with the current one. */
export function listLanguages(projectId: string): ProjectLanguage[] {
  const rows = all<Pick<LanguageRow, "language" | "content_sha256" | "source_name" | "base_hash_at_add" | "added_at"> & { content_hash: string }>(
    `SELECT l.language, l.content_sha256, l.source_name, l.base_hash_at_add, l.added_at, p.content_hash
       FROM project_languages l JOIN projects p ON p.project_id = l.project_id
      WHERE l.project_id = ? ORDER BY l.language`,
    [projectId],
  );
  return rows.map((row) => ({
    language: row.language,
    addedAt: row.added_at,
    sha256: row.content_sha256,
    sourceName: row.source_name,
    baseContentChanged: row.base_hash_at_add !== row.content_hash,
  }));
}

export function countLanguages(projectId: string): number {
  return Number(scalar<number>("SELECT COUNT(*) FROM project_languages WHERE project_id = ?", [projectId]) ?? 0);
}

/** Store (or replace) the language file. Returns whether it replaced an existing one. */
export function upsertLanguage(
  projectId: string,
  language: string,
  content: DraftContent,
  sourceName: string | null,
): { replaced: boolean; sha256: string } {
  const sha256 = hashJson(content);
  const baseHash = scalar<string>("SELECT content_hash FROM projects WHERE project_id = ?", [projectId]);
  if (!baseHash) throw new Error("project not found");
  const replaced = !!scalar<number>("SELECT COUNT(*) FROM project_languages WHERE project_id = ? AND language = ?", [projectId, language]);
  run(
    `INSERT INTO project_languages(project_id, language, content_json, content_sha256, source_name, base_hash_at_add, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(project_id, language) DO UPDATE SET
       content_json = excluded.content_json,
       content_sha256 = excluded.content_sha256,
       source_name = excluded.source_name,
       base_hash_at_add = excluded.base_hash_at_add,
       added_at = excluded.added_at`,
    [projectId, language, JSON.stringify(content), sha256, sourceName, baseHash, nowIso()],
  );
  return { replaced, sha256 };
}

/** Remove one language file; false when there was none. */
export function deleteLanguage(projectId: string, language: string): boolean {
  const before = countLanguages(projectId);
  run("DELETE FROM project_languages WHERE project_id = ? AND language = ?", [projectId, language]);
  return countLanguages(projectId) < before;
}
