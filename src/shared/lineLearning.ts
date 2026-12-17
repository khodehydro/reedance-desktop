import { alternateLineLanguage, type DraftContent, type GrammarItem, type LyricLine, type Note, type Sentence, type Word } from "./types";

/**
 * What Android shows in the "Learn this line" bottom sheet when a lyric line
 * is tapped (`domain/LineLearning.kt` + `ui/LineLearningSheet.kt`,
 * reedance-android @ arena/f1399a5c). This is a byte-for-byte port of the
 * selection rules so the studio simulator, the editor's "by line" view and
 * the offline validator all agree with the phone:
 *
 * - A line in another language (badge) has an empty sheet.
 * - Grammar: every card whose `lineIds` contains the line id, OR whose
 *   `example.text` equals the line text (case/punctuation-insensitive).
 * - Notes ("نکته‌ها", 1.0.74): every note whose `lineIds` contains the line id
 *   (a note without lineIds is about the whole song and only shows in the
 *   song's Notes tab).
 * - Sentences ("جمله‌ها و اصطلاحات", 1.0.74): one list of sentences, idioms,
 *   expressions, phrasal verbs and slang. An item WITH `lineId` belongs to
 *   exactly that line; an item WITHOUT `lineId` belongs to every line whose
 *   text equals the item text.
 * - Words: one entry per token in line order — the vocabulary card of the
 *   token's `lexemeId` (cards that only occur in foreign lines are excluded),
 *   otherwise a bare gloss built from the token (surface + translations).
 *   Duplicates are collapsed by lexemeId, or by surface + translationFa.
 * - The sheet opens on the first non-empty tab: Grammar → Notes → Sentences → Words.
 */

export type LineSheetTab = "grammar" | "notes" | "sentences" | "words";

export const LINE_SHEET_TABS: readonly LineSheetTab[] = ["grammar", "notes", "sentences", "words"];

export interface LineSheetWord {
  /** The vocabulary card, when the token's lexemeId has one. */
  card?: Word;
  /** Token gloss shown when there is no card (Android builds a bare word). */
  lemma: string;
  translationFa: string;
  translationEn: string;
  lexemeId?: string;
}

export interface LineSheet {
  foreign: boolean;
  grammar: GrammarItem[];
  notes: Note[];
  sentences: Sentence[];
  words: LineSheetWord[];
  /** Tab the sheet opens on (first non-empty: grammar → notes → sentences → words). */
  initialTab: LineSheetTab;
}

const PUNCTUATION = /[^\p{L}\p{M}\p{N}]+/gu;

/** Android `lineKey`: lower-case with the lesson locale, non-letters → one space, trimmed. */
export function lineKey(text: string, locale?: string): string {
  let lower: string;
  try {
    lower = locale ? text.toLocaleLowerCase(locale) : text.toLowerCase();
  } catch {
    lower = text.toLowerCase();
  }
  return lower.replace(PUNCTUATION, " ").trim();
}

/** Lexemes that only occur in foreign-language lines (Android `foreignOnlyLexemes`). */
export function foreignOnlyLexemes(draft: Pick<DraftContent, "targetLanguage" | "lyrics">): Set<string> {
  const foreign = new Set<string>();
  const native = new Set<string>();
  for (const line of draft.lyrics) {
    const bucket = alternateLineLanguage(draft.targetLanguage, line) ? foreign : native;
    for (const token of line.tokens) if (token.lexemeId) bucket.add(token.lexemeId);
  }
  for (const id of native) foreign.delete(id);
  return foreign;
}

type SheetSource = Pick<DraftContent, "targetLanguage" | "locale" | "lyrics" | "vocabulary" | "grammar" | "sentences" | "notes">;

/** Prepared lookups so computing the sheet of every line stays linear. */
export interface LineSheetIndex {
  draft: SheetSource;
  vocabulary: Map<string, Word>;
}

export function lineSheetIndex(draft: SheetSource): LineSheetIndex {
  const foreignOnly = foreignOnlyLexemes(draft);
  const vocabulary = new Map<string, Word>();
  for (const word of draft.vocabulary) {
    if (foreignOnly.has(word.lexemeId)) continue;
    if (!vocabulary.has(word.lexemeId)) vocabulary.set(word.lexemeId, word);
  }
  return { draft, vocabulary };
}

export function lineSheet(source: SheetSource | LineSheetIndex, line: LyricLine): LineSheet {
  const index = "vocabulary" in source && source.vocabulary instanceof Map ? (source as LineSheetIndex) : lineSheetIndex(source as SheetSource);
  const { draft, vocabulary } = index;
  if (alternateLineLanguage(draft.targetLanguage, line)) {
    return { foreign: true, grammar: [], notes: [], sentences: [], words: [], initialTab: "words" };
  }
  const locale = draft.locale;
  const text = lineKey(line.text, locale);
  const matchesLine = (example: string | undefined): boolean => text.length > 0 && lineKey(example ?? "", locale) === text;

  const grammar = draft.grammar.filter((item) => (item.lineIds ?? []).includes(line.id) || matchesLine(item.example?.text));
  const notes = (draft.notes ?? []).filter((note) => (note.lineIds ?? []).includes(line.id));
  const sentences = draft.sentences.filter((item) => (item.lineId ? item.lineId === line.id : matchesLine(item.text)));

  const seen = new Set<string>();
  const words: LineSheetWord[] = [];
  for (const token of line.tokens) {
    const card = token.lexemeId ? vocabulary.get(token.lexemeId) : undefined;
    const word: LineSheetWord = card
      ? { card, lemma: card.lemma, translationFa: card.translationFa, translationEn: card.translationEn, lexemeId: card.lexemeId }
      : { lemma: token.surface, translationFa: token.translationFa, translationEn: token.translationEn };
    const key = word.lexemeId ? word.lexemeId : `${lineKey(word.lemma, locale)}:${word.translationFa}`;
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }

  const initialTab: LineSheetTab =
    grammar.length > 0 ? "grammar" : notes.length > 0 ? "notes" : sentences.length > 0 ? "sentences" : "words";
  return { foreign: false, grammar, notes, sentences, words, initialTab };
}

/** Per-line summary used by the editor list and the validator. */
export interface LineSheetStat {
  lineId: string;
  foreign: boolean;
  grammar: number;
  notes: number;
  sentences: number;
  words: number;
  /** Words shown as a bare token gloss (no vocabulary card) — punctuation-only tokens excluded. */
  glossOnly: number;
}

export function lineSheetStats(draft: SheetSource): LineSheetStat[] {
  const index = lineSheetIndex(draft);
  return draft.lyrics.map((line) => {
    const sheet = lineSheet(index, line);
    return {
      lineId: line.id,
      foreign: sheet.foreign,
      grammar: sheet.grammar.length,
      notes: sheet.notes.length,
      sentences: sheet.sentences.length,
      words: sheet.words.length,
      glossOnly: sheet.words.filter((word) => !word.card && lineKey(word.lemma).length > 0).length,
    };
  });
}
