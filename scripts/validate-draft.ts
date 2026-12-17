/**
 * Offline validator for song drafts (`*.rddraft.json`) — for the content agent.
 *
 *   npm run validate:draft -- <file-or-dir> [...more] [--strict] [--json] [--require-voices] [--baseline <file-or-dir>]
 *
 * ReeView film JSONs (`contentType: "reeview"`, `*.reeview.json`, Studio 1.0.50,
 * docs/interop/REEVIEW_CONTENT_AGENT_FA.md) are recognised automatically: the ReeView schema
 * and rules R1–R18 are blocking, W1–W11 are quality issues (blocking with --strict).
 * Song drafts also get W12 (practice v2, 1.0.61): at least MIN_LISTENING listening questions
 * (or one per teachable line) in all three forms, gapFill with all three levels and echo — the app no longer makes any.
 * Since 1.0.67 the question bank is checked as a whole (30+ questions, every type, 2–6 speak, the story /
 * conjugation / synonym skills, no duplicate, every key word practised, listening lineId on its first line,
 * clips ≤ 30 s) and so is the Persian text (ی/ک, never the Arabic letters; a Persian translation on every line).
 *
 * Layer 1 (always blocking) runs the exact checks the studio runs on import:
 * UTF-8 without BOM, strict JSON (no duplicate keys), no media/timing keys
 * (except the suggested line timings in lyrics[].sync, whose order and ends
 * are checked too), the draft JSON schema (with the studio's tr extension,
 * draft-only grammar.lineIds and lyrics[].sync) and every semantic rule (token reconstruction, lexeme
 * references, foreign-language lines that must not be taught, question
 * integrity, tables...).
 *
 * Layer 2 ("quality") encodes the editorial rules of
 * docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md: no section labels in the
 * lyrics, a story of at least 25 lines plus its .story.txt twin, vocabulary
 * examples that are not copied from the song, pronunciation and part of
 * speech on every word, conjugation tables on verbs, noun gender/plural for
 * Spanish, lexeme coverage, and the Android per-line learning sheet
 * (docs/interop/LINE_LEARNING_SHEET_FA.md): every grammar card reachable from
 * its lines (including repeats), every idiom / expression / phrasal verb /
 * slang of `sentences` on its line, and at least 80% of the song-language
 * lines with a grammar card, note or sentence; at least 3 bilingual `notes`
 * (culture, background, pronunciation… — never grammar), and the song's
 * `highlights` (key words/grammar with a bilingual reason, never an article,
 * interjection or proper noun; every lyric occurrence of a key word linked so it
 * is bold; docs/interop/SONG_HIGHLIGHTS_FA.md). These are
 * warnings unless --strict is given.
 *
 * Layer 3 (`--baseline`, for migrations of existing drafts; see
 * docs/prompts/DRAFT_MIGRATION_PROMPT_FA.md) compares every draft with its
 * original, matched by songId: the songId and language must not change, and
 * no existing lyric line id or lexemeId may disappear. The studio keeps
 * timings per line id on "Replace JSON" (it does not follow idAliases) and
 * Android keeps review progress per lexemeId while rejecting any lesson with
 * idAliases (LessonValidation.kt). Lost ids are quality issues (blocking with
 * --strict); changed line texts are notes (the studio asks to re-check them).
 *
 * Layer 4 (teacher voices, studio 1.0.48; docs/interop/SONG_VOICES_FA.md §7): a draft with a `voices` key gets the
 * voices schema and V1–V12 as blocking errors, and W1–W8 as quality issues (blocking with --strict), with the box
 * count and the estimated length (from scriptFa) in the stats. A draft without voices is only noted, unless
 * --require-voices is given (then it is a quality issue).
 *
 * Exit code 0 = every file passes (in --strict mode: quality too), 1 otherwise.
 */
import fs from "node:fs";
import path from "node:path";
import { findForbiddenKeys, normalizeKey, parseStrictJson, validateContentSemantics, validateDraftStructure, validateDraftVoices } from "../src/main/validation";
import { estimateBoxMs, voicesWarnings } from "../src/shared/songVoices";
import type { DraftContent, Issue } from "../src/shared/types";
import { lineKey, lineSheetStats } from "../src/shared/lineLearning";
import { draftSyncIssues } from "../src/shared/lyricsync";
import { HIGHLIGHT_KINDS, HIGHLIGHT_LIMITS, boldGaps, highlightRef, type HighlightEntry } from "../src/shared/highlights";
import { storyWordGaps, storyWordMisses, storyWordProblems, storyWordStats } from "../src/shared/storyWords";
import { GAP_LEVELS, GAP_MIN_DISTRACTORS, suggestEcho, suggestListeningQuestions } from "../src/shared/practice";
import { validateReeviewDraft } from "../src/main/reeviewValidation";
import { formatTimecode, ruleCode, type ReeviewDraft } from "../src/shared/reeview";

process.env.REEDANCE_CONTRACTS_DIR ??= path.join(__dirname, "..", "contracts");

const DRAFT_MAX_BYTES = 4 * 1024 * 1024;
const MIN_STORY_LINES = 25;
/** Question bank (1.0.67, docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md §13): 30+ questions of every type, from this JSON only. */
const MIN_QUESTIONS = 30;
const MIN_LISTENING = 8;
const SPEAK_RANGE = [2, 6] as const;
const QUESTION_TYPES = ["choice", "match", "order", "typing", "speak"] as const;
/** Skill groups the guide names with fixed skillEn labels, and how many questions each needs. */
const SKILL_MINIMUMS: { label: string; pattern: RegExp; min: number }[] = [
  { label: "Story comprehension", pattern: /\bstory\b/i, min: 3 },
  { label: "Conjugation", pattern: /\bconjugat/i, min: 3 },
  { label: "Synonyms & antonyms", pattern: /\b(synonym|antonym)/i, min: 2 },
];
/** Arabic yeh, alef maksura and kaf: Persian text uses ی and ک (U+06CC, U+06A9). */
const ARABIC_LETTERS = /[\u064A\u0649\u0643]/u;
const PERSIAN_LETTER = /[\u0600-\u06FF]/u;
const MIN_LEXEME_COVERAGE = 0.85;
const MIN_RELATED_COVERAGE = 0.7;
/** Share of song-language lines whose Android "Learn this line" sheet has at least one grammar card or note. */
const MIN_LINE_SHEET_COVERAGE = 0.8;
/** Notes that are not grammar (1.0.74): culture, background, colloquial, pronunciation… */
const MIN_NOTES = 3;

/**
 * Notes teach the language only (owner decision after 1.0.74): no story of the
 * song, the artist, an album, a film or its actors, no dates, statistics or
 * other trivia, and nothing the writer is not sure of. Only the mechanical part
 * can be checked; docs/prompts/CONTENT_SENTENCES_NOTES_PROMPT_FA.md has the rule.
 */
const TRIVIA_WORDS =
  /\b(album|albums|billboard|grammy|grammys|oscar|oscars|music video|record label|box office|biography|songwriter|film director|the actor|the actress)\b|آلبوم|تک‌آهنگ|بیلبورد|گرمی|اسکار|کنسرت|تور جهانی|موزیک ویدیو|کارگردان|بازیگر نقش|گیشه|زندگی‌نامه|ترانه‌سرا|تهیه‌کننده|منتشر شد|منتشر کرد/i;
const YEAR = /(?<![\d۰-۹])(?:1[5-9]\d\d|20\d\d|۱[۵-۹][۰-۹][۰-۹]|۲۰[۰-۹][۰-۹]|۱[۳۴][۰-۹][۰-۹])(?![\d۰-۹])/;
const STATISTIC = /\d\s*%|[۰-۹]\s*[٪%]|درصد|percent/i;

export function notePolicyProblems(
  note: { kind?: string; titleFa?: string; titleEn?: string; bodyFa?: string; bodyEn?: string },
  names: string[] = [],
): string[] {
  const problems: string[] = [];
  const text = [note.titleFa, note.titleEn, note.bodyFa, note.bodyEn].filter(Boolean).join("\n");
  if (note.kind === "background") {
    problems.push(`kind "background" is not used — notes teach the language, not the story of the song, the artist or the film; remove the note, or rewrite a real language point as pronunciation / listening / colloquial / usage / mistake / culture / humor`);
  }
  for (const name of names.map((value) => value.trim()).filter((value) => value.length >= 3)) {
    if (text.toLocaleLowerCase().includes(name.toLocaleLowerCase())) problems.push(`mentions "${name}" — notes are about the language, never about the artist`);
  }
  const trivia = TRIVIA_WORDS.exec(text);
  if (trivia) problems.push(`"${trivia[0]}" reads like trivia about the song, artist or film — notes teach the language only`);
  const year = YEAR.exec(text);
  if (year) problems.push(`contains a year ("${year[0]}") — no dates or history in notes; write only what you are sure of and what a learner can use`);
  if (STATISTIC.test(text)) problems.push(`contains a percentage — no statistics in notes`);
  return problems;
}
const MAX_GRAMMAR_LINE_IDS = 50;

/** Structural labels that must never be part of the lyric text (en/es/ko/tr/de/fr/ru). */
const LABEL_WORDS =
  "intro|outro|verse|pre[- ]?chorus|post[- ]?chorus|chorus|hook|bridge|refrain|interlude|break|drop|rap|spoken|instrumental|coro|pre[- ]?coro|estribillo|verso|estrofa|puente|introducci[oó]n|nakarat|giri[sş]|k[oö]pr[uü]|후렴|벌스|브릿지|인트로|아웃트로|랩|훅|코러스|strophe|vorrefrain|zwischenspiel|couplet|pr[ée][- ]?refrain|pont|припев|куплет|бридж|вступление|проигрыш|концовка|аутро|интро";
/** A bare label ("Chorus", "Verse 2", "[Bridge]") or a label introducing text ("Coro: …"). */
const SECTION_LABEL = new RegExp(`^\\s*[\\[(（【{]?\\s*(?:${LABEL_WORDS})(?:\\s*\\d+)?\\s*[\\])）】}]?\\s*(?::.*)?$`, "iu");
const BRACKETED_ONLY = /^\s*[[(（【{][^\])）】}]*[\])）】}]\s*$/u;
const REPEAT_MARK = /(?:^|\s)[x×]\s?\d+\s*$|\(\s*[x×]\s?\d+\s*\)|\brepeat\b|\brepetir\b|\btekrar\b|\(\s*(?:bis|wdh\.?|повтор)\s*\)|반복/iu;
const LETTER = /\p{L}/u;

interface FileReport {
  file: string;
  errors: Issue[];
  warnings: Issue[];
  quality: Issue[];
  /** Informational only, never blocking (e.g. a lyric text that changed under the same id). */
  notes: Issue[];
  stats: Record<string, number | string>;
}

/** What a migration must preserve, read leniently from any earlier format. */
interface Baseline {
  file: string;
  songId: string;
  targetLanguage?: string;
  lines: { id: string; text: string }[];
  lexemeIds: string[];
}

function readBaseline(file: string): Baseline | null {
  try {
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    const data = JSON.parse(raw) as Record<string, unknown>;
    // v1 draft / lesson.json use songId; the legacy web format uses id.
    const songId = typeof data.songId === "string" ? data.songId : typeof data.id === "string" ? data.id : "";
    if (!songId) return null;
    const lyrics = Array.isArray(data.lyrics) ? (data.lyrics as Record<string, unknown>[]) : [];
    const lines = lyrics
      .filter((line) => line && typeof line.id === "string")
      .map((line) => ({ id: line.id as string, text: typeof line.text === "string" ? line.text : "" }));
    const vocabulary = Array.isArray(data.vocabulary) ? (data.vocabulary as Record<string, unknown>[]) : [];
    const lexemeIds = vocabulary.map((word) => word?.lexemeId).filter((id): id is string => typeof id === "string");
    return { file, songId, targetLanguage: typeof data.targetLanguage === "string" ? data.targetLanguage : undefined, lines, lexemeIds };
  } catch {
    return null;
  }
}

function indexBaselines(target: string): Map<string, Baseline> {
  const files: string[] = [];
  const walk = (entry: string): void => {
    const stat = fs.statSync(entry);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(entry).sort()) {
        if (name === "node_modules" || name.startsWith(".")) continue;
        walk(path.join(entry, name));
      }
    } else if (/\.json$/i.test(entry)) files.push(entry);
  };
  walk(target);
  const index = new Map<string, Baseline>();
  for (const file of files) {
    const baseline = readBaseline(file);
    if (baseline && !index.has(baseline.songId)) index.set(baseline.songId, baseline);
  }
  return index;
}

function compareWithBaseline(draft: DraftContent, baseline: Baseline, report: FileReport): void {
  const q = (where: string, message: string): void => void report.quality.push({ path: where, message, severity: "warning" });
  const note = (where: string, message: string): void => void report.notes.push({ path: where, message, severity: "warning" });
  if (baseline.targetLanguage && baseline.targetLanguage !== draft.targetLanguage) {
    report.errors.push({ path: "targetLanguage", message: `was "${baseline.targetLanguage}" in ${path.basename(baseline.file)}; the language of a song never changes`, severity: "error" });
  }
  const lines = new Map(draft.lyrics.map((line) => [line.id, line]));
  const squash = (value: string): string => value.normalize("NFC").replace(/\s+/g, " ").trim();
  let changed = 0;
  for (const old of baseline.lines) {
    const now = lines.get(old.id);
    if (!now) {
      if (SECTION_LABEL.test(old.text) || BRACKETED_ONLY.test(old.text)) {
        note(`lyrics`, `label line "${old.id}" ("${old.text}") was removed — expected`);
      } else {
        q("lyrics", `line "${old.id}" ("${old.text}") disappeared — the studio would lose its timing; keep this id on the line (or on the first part of a split line)`);
      }
    } else if (squash(now.text) !== squash(old.text)) {
      changed += 1;
      note(`lyrics[${draft.lyrics.indexOf(now)}].text`, `text of "${old.id}" changed ("${old.text}" → "${now.text}"); the studio will ask to re-check its timing`);
    }
  }
  const lexemes = new Set(draft.vocabulary.map((word) => word.lexemeId));
  for (const id of baseline.lexemeIds) {
    if (!lexemes.has(id)) {
      q("vocabulary", `lexemeId "${id}" disappeared — Android review progress and bookmarks are keyed by it; keep the card with the same lexemeId (fix its content instead)`);
    }
  }
  report.stats.baseline = path.basename(baseline.file);
  if (baseline.lines.length) report.stats.changedLines = changed;
}

function collect(target: string, out: string[]): void {
  const stat = fs.statSync(target);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(target).sort()) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      collect(path.join(target, name), out);
    }
  } else if (/\.(rddraft|reeview)\.json$/i.test(target) || (out.length === 0 && /\.json$/i.test(target))) {
    out.push(target);
  }
}

const norm = (value: string): string => normalizeKey(value).replace(/[\p{P}\p{S}]+/gu, " ").replace(/\s+/g, " ").trim();

function quality(file: string, draft: DraftContent): { issues: Issue[]; stats: Record<string, number | string> } {
  const issues: Issue[] = [];
  const q = (where: string, message: string): void => void issues.push({ path: where, message, severity: "warning" });
  const lang = draft.targetLanguage;
  const isForeign = (line: { language?: string }): boolean => !!line.language && line.language !== lang;

  // Lyrics: no structure labels / repeat markers; repeats must be written out.
  draft.lyrics.forEach((line, index) => {
    if (SECTION_LABEL.test(line.text) || BRACKETED_ONLY.test(line.text)) {
      q(`lyrics[${index}].text`, `looks like a section label ("${line.text}") — remove labels such as [Chorus]/Verse/Coro/후렴 and write the sung lines instead`);
    } else if (REPEAT_MARK.test(line.text)) {
      q(`lyrics[${index}].text`, `contains a repeat marker ("${line.text}") — write every repetition out as its own line, in sung order`);
    }
  });

  // Lexeme coverage on song-language lines.
  let wordTokens = 0;
  let linked = 0;
  const missing = new Set<string>();
  for (const line of draft.lyrics) {
    if (isForeign(line)) continue;
    for (const token of line.tokens) {
      if (!LETTER.test(token.surface)) continue;
      wordTokens += 1;
      if (token.lexemeId) linked += 1;
      else missing.add(token.surface);
    }
  }
  const coverage = wordTokens ? linked / wordTokens : 1;
  if (coverage < MIN_LEXEME_COVERAGE) {
    q("lyrics", `only ${(coverage * 100).toFixed(0)}% of song-language word tokens have a lexemeId (minimum ${MIN_LEXEME_COVERAGE * 100}%); without lexeme: ${[...missing].slice(0, 30).join(", ")}`);
  }

  // Vocabulary: pronunciation, part of speech, examples outside the song, verb tables, noun data.
  const lyricText = draft.lyrics.map((line) => norm(line.text));
  draft.vocabulary.forEach((word, index) => {
    const at = `vocabulary[${index}]`;
    for (const key of ["ipa", "faReading", "partFa", "partEn"] as const) {
      if (!word[key]?.trim()) q(`${at}.${key}`, `${key} is missing for "${word.lemma}"`);
    }
    const example = norm(word.example.text);
    if (example && lyricText.some((line) => line === example || (example.length > 12 && line.includes(example)))) {
      q(`${at}.example`, `the example of "${word.lemma}" is copied from the song — use a new sentence outside the lyrics`);
    }
    const part = (word.partEn ?? "").toLowerCase();
    if (/\bverb\b/.test(part) && !/auxiliary|modal/.test(part) && !(word.tables?.length)) {
      q(`${at}.tables`, `verb "${word.lemma}" has no conjugation table (all persons, in the tense used in the song)`);
    }
    if (lang === "es" && /\bnoun\b/.test(part) && !/proper/.test(part)) {
      for (const key of ["article", "genderFa", "genderEn", "plural"] as const) {
        if (!word[key]?.trim()) q(`${at}.${key}`, `Spanish noun "${word.lemma}" needs ${key}`);
      }
    }
  });

  // Synonyms / antonyms (docs/interop/SYNONYMS_ANTONYMS_FA.md): most adjectives,
  // adverbs and lexical verbs have at least one; related words that have their
  // own card in this song must link to it.
  const byLemma = new Map(draft.vocabulary.map((word) => [norm(word.lemma), word.lexemeId]));
  let relatedTotal = 0;
  let relatedEligible = 0;
  let relatedCovered = 0;
  const uncovered: string[] = [];
  draft.vocabulary.forEach((word, index) => {
    const part = (word.partEn ?? "").toLowerCase();
    const related = [...(word.synonyms ?? []), ...(word.antonyms ?? [])];
    relatedTotal += related.length;
    if (/\b(adjective|adverb)\b/.test(part) || (/\bverb\b/.test(part) && !/auxiliary|modal/.test(part))) {
      relatedEligible += 1;
      if (related.length) relatedCovered += 1;
      else uncovered.push(word.lemma);
    }
    (["synonyms", "antonyms"] as const).forEach((kind) =>
      (word[kind] ?? []).forEach((item, itemIndex) => {
        const own = byLemma.get(norm(item.text));
        if (own && own !== word.lexemeId && !item.lexemeId) {
          q(`vocabulary[${index}].${kind}[${itemIndex}].lexemeId`, `"${item.text}" has its own card (${own}) in this song — set lexemeId to link it`);
        }
      }),
    );
  });
  const relatedCoverage = relatedEligible ? relatedCovered / relatedEligible : 1;
  if (relatedCoverage < MIN_RELATED_COVERAGE) {
    q(
      "vocabulary",
      `only ${(relatedCoverage * 100).toFixed(0)}% of adjectives/adverbs/verbs have a synonym or antonym (minimum ${MIN_RELATED_COVERAGE * 100}%); without: ${uncovered.slice(0, 20).join(", ")}`,
    );
  }

  // Android "Learn this line" sheet (src/shared/lineLearning.ts mirrors LineLearning.kt).
  const sheetStats = lineSheetStats(draft);
  const mainSheets = sheetStats.filter((stat) => !stat.foreign);
  const emptySheets = mainSheets.filter((stat) => stat.grammar + stat.notes + stat.sentences === 0);
  const sheetCoverage = mainSheets.length ? (mainSheets.length - emptySheets.length) / mainSheets.length : 1;
  if (sheetCoverage < MIN_LINE_SHEET_COVERAGE) {
    q(
      "lyrics",
      `only ${(sheetCoverage * 100).toFixed(0)}% of song-language lines show a grammar card, note or sentence when tapped on Android (minimum ${MIN_LINE_SHEET_COVERAGE * 100}%); empty sheets: ${emptySheets
        .slice(0, 20)
        .map((stat) => stat.lineId)
        .join(", ")} — link grammar[].lineIds / notes[].lineIds / sentences[].lineId to these lines`,
    );
  }
  const mainLines = draft.lyrics.filter((line) => !isForeign(line));
  const keyOf = new Map(mainLines.map((line) => [line.id, lineKey(line.text, draft.locale)]));
  const repeatsOf = new Map<string, string[]>();
  for (const line of mainLines) {
    const key = keyOf.get(line.id) as string;
    if (!key) continue;
    repeatsOf.set(key, [...(repeatsOf.get(key) ?? []), line.id]);
  }
  draft.grammar.forEach((item, index) => {
    const linked = item.lineIds ?? [];
    const example = lineKey(item.example?.text ?? "", draft.locale);
    const viaExample = !!example && mainLines.some((line) => keyOf.get(line.id) === example);
    if (!linked.length && !viaExample) {
      q(`grammar[${index}].lineIds`, `"${item.titleEn || item.id}" is not linked to any line — it never appears in Android's "Learn this line" sheet; list every line where it occurs`);
      return;
    }
    if (linked.length >= MAX_GRAMMAR_LINE_IDS) return; // full: cannot add the repeats
    const missingRepeats = new Set<string>();
    for (const id of linked) {
      for (const other of repeatsOf.get(keyOf.get(id) ?? "") ?? []) if (!linked.includes(other)) missingRepeats.add(other);
    }
    if (missingRepeats.size) {
      q(`grammar[${index}].lineIds`, `"${item.titleEn || item.id}" is linked to a repeated line but not to its repeats ${[...missingRepeats].slice(0, 10).join(", ")} — the same lyric must show the same grammar on every repeat`);
    }
  });
  draft.sentences.forEach((item, index) => {
    if (item.lineId || item.kind === "sentence") return;
    const key = lineKey(item.text, draft.locale);
    if (!mainLines.some((line) => keyOf.get(line.id) === key)) {
      q(`sentences[${index}].lineId`, `${item.kind} "${item.text}" has no lineId — it never appears in Android's "Learn this line" sheet; set the line where it is sung`);
    }
  });

  // Notes (1.0.74): extra points that are not grammar.
  const notes = draft.notes ?? [];
  if (notes.length < MIN_NOTES) {
    q("notes", `${notes.length} note(s); write at least ${MIN_NOTES} learning notes — pronunciation, listening, colloquial speech, usage (incl. regional variants), common mistakes, culture of language use or humor (grammar goes in grammar[], never in notes; nothing about the artist or the song, nothing you are not sure of)`);
  }
  notes.forEach((item, index) => {
    if (!item.titleEn?.trim() || !item.bodyEn?.trim()) q(`notes[${index}]`, `note "${item.titleFa}" needs titleEn and bodyEn`);
    for (const problem of notePolicyProblems(item, [draft.artist ?? ""])) q(`notes[${index}]`, `note "${item.titleFa}": ${problem}`);
  });

  // Android rejects any lesson that carries idAliases ("ID alias migration requires an app update").
  if (draft.idAliases?.length) {
    q("idAliases", "Android rejects packs with idAliases — never rename ids; remove idAliases and keep the original ids");
  }

  // Sentences need context (this is where literal vs. real meaning is explained).
  draft.sentences.forEach((item, index) => {
    if (!item.contextFa?.trim() || !item.contextEn?.trim()) q(`sentences[${index}]`, `"${item.text}" needs contextFa and contextEn`);
  });

  // Highlights (1.0.26): the ordered "most important" selection, chosen by
  // the content repo's own principles (docs/interop/SONG_HIGHLIGHTS_FA.md).
  const highlights = draft.highlights;
  if (!highlights) {
    q("highlights", "highlights is missing — select the key words and grammar by the content repo's highlight principles (docs/interop/SONG_HIGHLIGHTS_FA.md)");
  } else {
    const words = highlights.vocabulary ?? [];
    const roomy = Math.min(draft.vocabulary.length, Math.max(3, Math.ceil(draft.vocabulary.length * 0.4)));
    const wordsMin = Math.min(HIGHLIGHT_LIMITS.vocabulary.recommended[0], roomy);
    if (words.length < wordsMin) q("highlights.vocabulary", `${words.length} key word(s); select at least ${wordsMin}`);
    for (const kind of HIGHLIGHT_KINDS) {
      const list = (highlights[kind] as HighlightEntry[] | undefined) ?? [];
      const [, max] = HIGHLIGHT_LIMITS[kind].recommended;
      if (list.length > max) q(`highlights.${kind}`, `${list.length} ${kind} highlighted (recommended at most ${max}) — keep only the most useful`);
      list.forEach((entry, index) => {
        if (!entry.reasonFa?.trim() || !entry.reasonEn?.trim()) {
          q(`highlights.${kind}[${index}]`, `"${highlightRef(kind, entry)}" needs reasonFa and reasonEn (which principle selected it)`);
        }
      });
    }
    if (draft.grammar.length > 0 && !(highlights.grammar?.length)) q("highlights.grammar", "select at least 1 key grammar card");
    const heard = new Set(
      draft.lyrics.filter((line) => !isForeign(line)).flatMap((line) => line.tokens.map((token) => token.lexemeId).filter(Boolean)),
    );
    words.forEach((entry, index) => {
      const word = draft.vocabulary.find((item) => item.lexemeId === entry.lexemeId);
      if (!word) return; // layer 1 reports unknown ids
      if (!heard.has(entry.lexemeId)) q(`highlights.vocabulary[${index}]`, `"${entry.lexemeId}" is not linked from any lyric token, so it is never bold in the lyrics`);
      if (/\b(article|interjection|proper noun)\b/i.test(word.partEn ?? "")) {
        q(`highlights.vocabulary[${index}]`, `"${entry.lexemeId}" is a ${word.partEn} — not a key word for a learner`);
      }
    });
    // Key words are bold in the lyrics (1.0.29): every occurrence needs the lexemeId.
    for (const gap of boldGaps(draft)) {
      q(
        `lyrics[${gap.lineIndex}].tokens[${gap.tokenIndex}].lexemeId`,
        `"${gap.surface}" (${gap.lineId}) is the key word "${gap.lexemeId}" but has no lexemeId — that occurrence will not be bold`,
      );
    }
  }

  // Questions (1.0.67): the whole quiz bank of the song — 30+, every type, listening ones on their exact lines.
  if (draft.questions.length < MIN_QUESTIONS) q("questions", `only ${draft.questions.length} questions (minimum ${MIN_QUESTIONS})`);
  draft.questions.forEach((question, index) => {
    if (question.type === "typing" && !/_{3,}/.test(question.context)) q(`questions[${index}].context`, "typing context must contain the gap as ____");
  });
  const typeCount = (type: string): number => draft.questions.filter((question) => question.type === type).length;
  const absentTypes = QUESTION_TYPES.filter((type) => typeCount(type) === 0);
  if (absentTypes.length) q("questions", `no ${absentTypes.join(" / ")} question — the bank has every type: choice, match, order, typing and speak`);
  const speaking = typeCount("speak");
  if (speaking && (speaking < SPEAK_RANGE[0] || speaking > SPEAK_RANGE[1])) q("questions", `${speaking} speak question(s); write ${SPEAK_RANGE[0]}–${SPEAK_RANGE[1]}`);
  for (const skill of SKILL_MINIMUMS) {
    const count = draft.questions.filter((question) => skill.pattern.test(question.skillEn)).length;
    if (count < skill.min) q("questions", `${count} "${skill.label}" question(s) (skillEn), at least ${skill.min}`);
  }
  const signature = (question: DraftContent["questions"][number]): string => {
    const own = question as unknown as Record<string, unknown>;
    const parts = [question.type, question.context ?? "", (own.text as string) ?? "", JSON.stringify(question.listen?.lineIds ?? [])];
    if (question.type === "choice") parts.push(question.options.map((option) => option.en).sort().join("|"), question.promptEn);
    if (question.type === "match") parts.push(question.pairs.map((pair) => pair.lexemeId).sort().join("|"));
    if (question.type === "order") parts.push(question.chunks.map((chunk) => chunk.text).join(" "), question.chunksLanguage ?? "target");
    return norm(parts.join(" ¦ "));
  };
  const firstOf = new Map<string, string>();
  draft.questions.forEach((question, index) => {
    const key = signature(question);
    const earlier = firstOf.get(key);
    if (earlier) q(`questions[${index}]`, `"${question.id}" asks the same as "${earlier}" — every question of the bank practises something new`);
    else firstOf.set(key, question.id);
    if (question.listen?.lineIds?.length && question.lineId !== question.listen.lineIds[0]) {
      q(`questions[${index}].lineId`, `a listening question's lineId is the first line it plays ("${question.listen.lineIds[0]}")`);
    }
    if (question.type === "order" && (question.chunksLanguage ?? "target") === "target" && !question.translationFa?.trim()) {
      q(`questions[${index}].translationFa`, "an order question in the song's language needs translationFa (Android shows it after the answer; export refuses it without)");
    }
  });
  // Every key word is practised at least once (relatedLexemeIds or a match pair).
  const practised = new Set(draft.questions.flatMap((question) => [...(question.relatedLexemeIds ?? []), ...(question.type === "match" ? question.pairs.map((pair) => pair.lexemeId) : [])]));
  const unpractised = (draft.highlights?.vocabulary ?? []).map((entry) => entry.lexemeId).filter((id) => !practised.has(id));
  if (unpractised.length) q("questions", `key word(s) ${unpractised.join(", ")} are in no question — put each in relatedLexemeIds (or a match pair) of at least one question`);
  // A listening clip plays at most 30 s (export refuses longer); checked where the suggested timings allow it.
  const timed = draft.lyrics as (DraftContent["lyrics"][number] & { sync?: { startMs: number; endMs?: number } })[];
  draft.questions.forEach((question, index) => {
    const ids = question.listen?.lineIds ?? [];
    const first = timed.findIndex((line) => line.id === ids[0]);
    const last = timed.findIndex((line) => line.id === ids[ids.length - 1]);
    if (first < 0 || last < 0 || !timed[first].sync) return;
    const end = timed[last].sync?.endMs ?? timed[last + 1]?.sync?.startMs;
    if (end !== undefined && end - timed[first].sync!.startMs > 30_000) q(`questions[${index}].listen`, "the clip is longer than 30 s by the suggested timings — use fewer lines");
  });

  // Persian text (1.0.67): ی and ک, never the Arabic letters; every lyric line has a real Persian translation.
  const arabic: string[] = [];
  const walk = (value: unknown, at: string, persian: boolean): void => {
    if (typeof value === "string") {
      if (persian && ARABIC_LETTERS.test(value)) arabic.push(at);
    } else if (Array.isArray(value)) value.forEach((item, index) => walk(item, `${at}[${index}]`, persian));
    else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) walk(item, at ? `${at}.${key}` : key, persian || key === "fa" || key === "faReading" || /Fa$/.test(key));
    }
  };
  walk(draft, "", false);
  if (arabic.length) q(arabic[0], `${arabic.length} Persian text(s) use the Arabic ي / ى / ك — write ی and ک: ${arabic.slice(0, 8).join(", ")}`);
  draft.lyrics.forEach((line, index) => {
    if (!PERSIAN_LETTER.test(line.translationFa)) q(`lyrics[${index}].translationFa`, `"${line.id}" has no Persian translation`);
  });

  // Story: present, long enough, mirrored in <stem>.story.txt.
  const storyLines = draft.story?.pages.flatMap((page) => page.lines) ?? [];
  const storyIds = new Set<string>();
  for (const line of storyLines) {
    if (storyIds.has(line.id)) q("story", `story line id "${line.id}" is used twice — Studio syncs the narration line by line by id, so every story line id must be unique`);
    storyIds.add(line.id);
  }
  if (!draft.story) q("story", "story is missing");
  else if (storyLines.length < MIN_STORY_LINES) q("story", `story has ${storyLines.length} lines (minimum ${MIN_STORY_LINES})`);
  const stem = path.basename(file).replace(/\.rddraft\.json$/i, "").replace(/\.json$/i, "");
  const txt = path.join(path.dirname(file), `${stem}.story.txt`);
  if (draft.story) {
    if (!fs.existsSync(txt)) {
      q("story", `the story text file ${path.basename(txt)} is missing next to the draft`);
    } else {
      const body = fs.readFileSync(txt, "utf8").normalize("NFC");
      const absent = storyLines.filter((line) => !body.includes(line.text.normalize("NFC")));
      if (absent.length) q("story", `${absent.length} story line(s) are not in ${path.basename(txt)}, e.g. "${absent[0].text}"`);
      if (!body.includes(draft.story.title)) q("story.title", `${path.basename(txt)} does not contain the story title`);
    }
  }

  // Song words in the story (1.0.30): a story token that reuses a word heard
  // in the lyrics carries that lyric lexemeId, and is drawn bold.
  const storyWords = storyWordStats(draft);
  if (draft.story && storyLines.length) {
    for (const gap of storyWordGaps(draft)) {
      q(
        `story.pages[${gap.pageIndex}].lines[${gap.lineIndex}].tokens[${gap.tokenIndex}].lexemeId`,
        `"${gap.surface}" (${gap.lineId}) is the song word "${gap.lexemeId}" but has no lexemeId — it will not be bold in the story`,
      );
    }
    for (const problem of storyWordProblems(draft)) {
      if (problem.reason !== "not-in-song") continue; // layer 1 reports unknown ids
      q(
        `story.pages[${problem.pageIndex}].lines[${problem.lineIndex}].tokens[${problem.tokenIndex}].lexemeId`,
        `"${problem.surface}" (${problem.lineId}) links "${problem.lexemeId}", which no song-language lyric token links — it is not a song word, so it is not bold and is dropped from the pack; link the lyric occurrence too, or remove it`,
      );
    }
    for (const miss of storyWordMisses(draft)) {
      q(
        `story.pages[${miss.pageIndex}].lines[${miss.lineIndex}].tokens[${miss.tokenIndex}].surface`,
        `song word "${miss.surface}" (${miss.lineId}) is not found in the line text at its position — the app walks the tokens over the text in order, so it cannot be bold; make the surface match the text exactly`,
      );
    }
    const wanted = Math.min(storyWords.songLexemes, Math.max(3, Math.ceil(storyWords.songLexemes * 0.25)));
    if (storyWords.usedLexemes < wanted) {
      q(
        "story",
        `the story reuses ${storyWords.usedLexemes} of the ${storyWords.songLexemes} words linked in the lyrics (at least ${wanted} expected) — retell the song with its own words and set lexemeId on those story tokens`,
      );
    }
  }

  // W12 (1.0.61): every question and game the app shows comes from this JSON (practice v2).
  const listening = draft.questions.filter((question) => question.listen).length;
  const teachable = suggestListeningQuestions({ ...draft, questions: [] }, MIN_LISTENING).length;
  if (listening < teachable) {
    q("questions", `W12 ${listening} listening question(s), ${teachable} expected — set listen.lineIds (1–4 consecutive song-language lines) on choice / order / typing questions; the app makes none of its own`);
  }
  if (teachable >= 3) {
    const heard = draft.questions.filter((question) => question.listen);
    const forms: [string, boolean][] = [
      ["build the heard sentence (order)", heard.some((question) => question.type === "order" && (question.chunksLanguage ?? "target") === "target")],
      ["build its Persian meaning (order, chunksLanguage fa)", heard.some((question) => question.type === "order" && question.chunksLanguage === "fa")],
      ["dictation (typing)", heard.some((question) => question.type === "typing")],
    ];
    const absent = forms.filter(([, present]) => !present).map(([label]) => label);
    if (absent.length) q("questions", `W12 no listening ${absent.join(" / ")} — the listening part has all three forms`);
  }
  const gapLevels = GAP_LEVELS.filter((level) => (draft.gapFill?.levels?.[level] ?? []).length > 0);
  if (gapLevels.length < GAP_LEVELS.length) {
    q("gapFill", `W12 "listen and fill in" has ${gapLevels.length ? gapLevels.join("/") : "no level"} — write easy, medium and hard (hidden token indices; at least ${GAP_MIN_DISTRACTORS} distractors per easy/medium line)`);
  }
  if (!draft.echo?.lineIds.length && suggestEcho(draft).lineIds.length) {
    q("echo", "W12 no \"listen and say\" lines — list in echo.lineIds the song-language lines worth repeating (3+ different real words)");
  }

  const foreignLines = draft.lyrics.filter(isForeign).length;
  return {
    issues,
    stats: {
      lines: draft.lyrics.length,
      foreignLines,
      vocabulary: draft.vocabulary.length,
      grammar: draft.grammar.length,
      sentences: draft.sentences.length,
      notes: (draft.notes ?? []).length,
      questions: draft.questions.length,
      practice: `${listening}L/${draft.questions.filter((question) => question.type === "speak").length}S/${gapLevels.length}lv/${draft.echo?.lineIds.length ?? 0}e`,
      storyLines: storyLines.length,
      storySongWords: `${storyWords.usedLexemes}/${storyWords.songLexemes} (${storyWords.boldTokens} bold)`,
      lexemeCoverage: `${(coverage * 100).toFixed(0)}%`,
      relatedWords: relatedTotal,
      lineSheets: `${(sheetCoverage * 100).toFixed(0)}%`,
      highlights: highlights
        ? `${highlights.vocabulary?.length ?? 0}w/${highlights.grammar?.length ?? 0}g/${highlights.sentences?.length ?? 0}s`
        : "—",
    },
  };
}

/** Layer 4: the teacher voices rules of the studio (the same functions its voices tab and export use). */
function checkVoices(draft: DraftContent, report: FileReport, requireVoices: boolean): void {
  const voices = draft.voices;
  if (!voices) {
    const message = "W0 the song has no teacher voices yet (docs/interop/SONG_VOICES_FA.md)";
    (requireVoices ? report.quality : report.notes).push({ path: "voices", message, severity: "warning" });
    return;
  }
  const blocking = validateDraftVoices(draft);
  report.errors.push(...blocking);
  if (blocking.length) return; // W assumes valid voices
  report.quality.push(...voicesWarnings(draft));
  const totalMs = voices.boxes.reduce((sum, box) => sum + estimateBoxMs(box), 0);
  report.stats.voices = `${voices.boxes.length} box(es) ~${Math.floor(totalMs / 60000)}:${String(Math.round((totalMs % 60000) / 1000)).padStart(2, "0")}`;
  report.stats.voiceChecks = voices.boxes.reduce((sum, box) => sum + box.checks.length, 0);
}

const REEVIEW_MAX_BYTES = 20 * 1024 * 1024;

/** ReeView film JSON: the same schema and rules the studio applies on import. */
function checkReeview(parsed: unknown, report: FileReport): FileReport {
  // Unlike a song draft, a ReeView JSON carries its times (from the subtitle); its schema is closed, so no key scan.
  for (const issue of validateReeviewDraft(parsed)) {
    if (issue.severity === "error") report.errors.push(issue);
    else report.quality.push(issue);
  }
  const film = parsed as ReeviewDraft;
  if (Array.isArray(film.cards)) {
    const seconds = film.cards.reduce((sum, card) => sum + Math.max(0, (card.endMs ?? 0) - (card.startMs ?? 0)) / 1000, 0);
    report.stats = {
      contentType: "reeview",
      cards: film.cards.length,
      lines: film.cards.reduce((sum, card) => sum + (card.lines?.length ?? 0), 0),
      clipTime: `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`,
      // About 1.6 Mbit/s for a 720p clip with AAC.
      estPack: `~${Math.round((seconds * 1.6) / 8)} MB`,
      span: film.cards.length ? `${formatTimecode(film.cards[0].startMs)}–${formatTimecode(film.cards[film.cards.length - 1].endMs)}` : "—",
      words: film.cards.reduce((sum, card) => sum + (card.vocabulary?.length ?? 0), 0),
      questions: film.cards.reduce((sum, card) => sum + (card.questions?.length ?? 0), 0),
    };
    const warned = new Set(report.quality.map(ruleCode));
    if (warned.size) report.stats.warnings = [...warned].sort().join(",");
    film.cards.forEach((card, cardIndex) => {
      (card.notes ?? []).forEach((item, index) => {
        for (const problem of notePolicyProblems(item)) {
          report.quality.push({ path: `cards[${cardIndex}].notes[${index}]`, message: `note "${item.titleFa}": ${problem}`, severity: "warning" });
        }
      });
    });
  }
  return report;
}

function check(file: string, baselines?: Map<string, Baseline>, requireVoices = false): FileReport {
  const report: FileReport = { file, errors: [], warnings: [], quality: [], notes: [], stats: {} };
  const fail = (message: string): FileReport => {
    report.errors.push({ path: "$", message, severity: "error" });
    return report;
  };
  const bytes = fs.readFileSync(file);
  const isReeview = /"contentType"\s*:\s*"reeview"/.test(bytes.subarray(0, 8192).toString("utf8"));
  if (bytes.length > (isReeview ? REEVIEW_MAX_BYTES : DRAFT_MAX_BYTES)) return fail(`file is ${bytes.length} bytes; the limit is ${isReeview ? "20" : "4"} MiB`);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return fail("starts with a UTF-8 BOM; save as UTF-8 without BOM");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return fail("not valid UTF-8");
  }
  let parsed: unknown;
  try {
    parsed = parseStrictJson(text);
  } catch (error) {
    return fail(`not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if ((parsed as { contentType?: unknown })?.contentType === "reeview") return checkReeview(parsed, report);
  report.errors.push(...findForbiddenKeys(parsed));
  const structural = validateDraftStructure(parsed);
  report.errors.push(...structural);
  if (structural.length) return report; // semantics assume a schema-valid draft
  const draft = parsed as DraftContent;
  for (const issue of validateContentSemantics(draft)) (issue.severity === "error" ? report.errors : report.warnings).push(issue);
  // Suggested line timings (lyrics[].sync, studio 1.0.41).
  const syncIssues = draftSyncIssues(draft.lyrics as (DraftContent["lyrics"][number] & { sync?: unknown })[]);
  for (const issue of syncIssues) (issue.severity === "error" ? report.errors : report.warnings).push(issue);
  const result = quality(file, draft);
  report.quality = result.issues;
  report.stats = result.stats;
  checkVoices(draft, report, requireVoices);
  const synced = (draft.lyrics as { sync?: unknown }[]).filter((line) => line.sync !== undefined).length;
  if (synced) report.stats.synced = `${synced}/${draft.lyrics.length}`;
  if (baselines) {
    const baseline = baselines.get(draft.songId);
    if (baseline) compareWithBaseline(draft, baseline, report);
    else report.quality.push({ path: "songId", message: `no original with songId "${draft.songId}" in --baseline; a migration must keep the songId`, severity: "warning" });
  }
  return report;
}

function main(): void {
  const args = process.argv.slice(2);
  const strict = args.includes("--strict");
  const asJson = args.includes("--json");
  const requireVoices = args.includes("--require-voices");
  let baselinePath: string | undefined;
  const targets: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--baseline") baselinePath = args[++index];
    else if (arg.startsWith("--baseline=")) baselinePath = arg.slice("--baseline=".length);
    else if (!arg.startsWith("--")) targets.push(arg);
  }
  if (targets.length === 0) {
    console.error("usage: npm run validate:draft -- <file-or-dir> [...] [--strict] [--json] [--require-voices] [--baseline <file-or-dir>]");
    process.exit(2);
  }
  if (baselinePath !== undefined && !fs.existsSync(baselinePath)) {
    console.error(`baseline not found: ${baselinePath}`);
    process.exit(2);
  }
  const baselines = baselinePath !== undefined ? indexBaselines(path.resolve(baselinePath)) : undefined;
  const files: string[] = [];
  for (const target of targets) {
    if (!fs.existsSync(target)) {
      console.error(`not found: ${target}`);
      process.exit(2);
    }
    const before = files.length;
    collect(path.resolve(target), files);
    if (files.length === before && fs.statSync(target).isFile()) files.push(path.resolve(target));
  }
  const reports = files.map((file) => check(file, baselines, requireVoices));
  let failed = 0;
  for (const report of reports) {
    const blocking = report.errors.length + (strict ? report.quality.length : 0);
    if (blocking) failed += 1;
    if (asJson) continue;
    const rel = path.relative(process.cwd(), report.file) || report.file;
    console.log(`${blocking ? "✗" : "✓"} ${rel}  ${Object.entries(report.stats).map(([key, value]) => `${key}=${value}`).join(" ")}`);
    for (const issue of report.errors) console.log(`    ERROR    ${issue.path}: ${issue.message}`);
    for (const issue of report.quality) console.log(`    ${strict ? "QUALITY " : "quality "} ${issue.path}: ${issue.message}`);
    for (const issue of report.warnings) console.log(`    warning  ${issue.path}: ${issue.message}`);
    for (const issue of report.notes) console.log(`    note     ${issue.path}: ${issue.message}`);
  }
  if (asJson) console.log(JSON.stringify(reports, null, 2));
  else console.log(`\n${reports.length - failed}/${reports.length} draft(s) pass${strict ? " (strict)" : ""}.`);
  process.exit(failed ? 1 : 0);
}

main();
