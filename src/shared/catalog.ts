import type { CatalogAccess, ContentAccessTier } from "./access";
import { catalogAccessOf } from "./access";
import type { PublishedReeview } from "./reeview";
import type { VoiceFocus, VoiceGender } from "./songVoices";
import { NOTE_KINDS, SENTENCE_KINDS, type Lesson, type Level, type NoteKind, type ReetalkDialogue, type SentenceKind, type TargetLanguage } from "./types";

/**
 * `catalog.json` (Studio 1.0.73): the catalog record of a pack, written by the
 * Studio next to every `.rdpack` it builds (`<archive>/<lang>/<id>/catalog.json`),
 * so the content panel on the server never has to be filled in by hand.
 *
 * Everything in it is read back from the pack itself (the content JSON and the
 * ZIP entries after decrypting the written file), never from the project, so
 * the record always describes exactly the bytes on disk. It is deterministic:
 * the same pack gives the same `catalog.json`, byte for byte, on every
 * computer (fixed key order, no dates, no machine paths, no Studio version).
 *
 * The record carries no download link: the panel adds `packageUrl` when the
 * owner uploads the pack. Contract: contracts/catalog.schema.json; guide:
 * docs/interop/CATALOG_JSON_FA.md.
 */
export const CATALOG_FILE_NAME = "catalog.json";
export const CATALOG_SCHEMA_VERSION = 1;

export type CatalogKind = "song" | "reetalk" | "reeview";

/** The pack file this record describes. */
export interface CatalogPackage {
  /** The versioned archive name, e.g. `v000003.rdpack`. */
  fileName: string;
  sizeBytes: number;
  /** sha256 of the whole `.rdpack` (packs are deterministic, so this is stable). */
  sha256: string;
  encryptionKeyId: string;
  /** ZIP entries inside the pack, in pack order. */
  entries: { name: string; sizeBytes: number }[];
  /** Installed size on the phone: what always stays and what the user can remove (media offload). */
  storage: { keptBytes: number; removableBytes: number };
}

/** The readable cover written next to the pack (the same bytes as `cover.*` inside it). */
export interface CatalogCover {
  fileName: "cover.jpg" | "cover.png" | "cover.webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  sha256: string;
}

interface CatalogBase {
  catalogSchemaVersion: 1;
  kind: CatalogKind;
  /** songId / dialogueId / movieId. */
  id: string;
  language: TargetLanguage;
  locale: string;
  level: Level;
  /** The site catalog value: `premium` in the pack is `paid` here. */
  access: CatalogAccess;
  /** The tier written inside the pack. */
  accessTier: ContentAccessTier;
  /** The version inside the pack; Android compares it with the installed version. */
  packageVersion: number;
  packageSizeBytes: number;
  package: CatalogPackage;
  cover: CatalogCover | null;
}

export interface CatalogWord {
  lexemeId: string;
  lemma: string;
  translationFa: string;
  translationEn: string;
  partFa?: string;
  partEn?: string;
  ipa?: string;
}

export interface CatalogGrammar {
  id: string;
  tagFa: string;
  tagEn: string;
  titleFa: string;
  titleEn: string;
}

/** One item of "sentences & expressions" (1.0.74: sentences and idioms are one list). */
export interface CatalogSentence {
  id: string;
  kind: SentenceKind;
  text: string;
  translationFa: string;
  translationEn: string;
}

/** A note that is not grammar (1.0.74). */
export interface CatalogNote {
  id: string;
  kind: NoteKind;
  titleFa: string;
  titleEn?: string;
}

export interface CatalogKindCounts<K extends string> {
  total: number;
  byKind: Record<K, number>;
}

export interface CatalogQuestionCounts {
  total: number;
  listening: number;
  speaking: number;
  byType: { choice: number; match: number; order: number; typing: number; speak: number };
}

export interface SongCatalog extends CatalogBase {
  kind: "song";
  songId: string;
  title: string;
  artist: string;
  displayVersion: string;
  durationMs: number;
  credits: { audio: string; lyrics: string; cover?: string };
  has: { story: boolean; storyAudio: boolean; voices: boolean; gapFill: boolean; echo: boolean; highlights: boolean; cover: boolean };
  counts: {
    lyricLines: number;
    vocabulary: number;
    grammar: number;
    sentences: CatalogKindCounts<SentenceKind>;
    notes: CatalogKindCounts<NoteKind>;
    vocabularyTables: number;
    questions: CatalogQuestionCounts;
    storyPages: number;
    storyLines: number;
    voiceBoxes: number;
    voiceChecks: number;
    gapFill: { easy: number; medium: number; hard: number };
    echoLines: number;
  };
  vocabulary: CatalogWord[];
  grammar: CatalogGrammar[];
  sentences: CatalogSentence[];
  notes: CatalogNote[];
  story: { title: string; pages: number; lines: number; audioDurationMs: number | null } | null;
  voices: {
    teacher: { nameFa: string | null; gender: VoiceGender | null };
    totalDurationMs: number;
    boxes: { id: string; titleFa: string; focus: VoiceFocus; durationMs: number; checks: number }[];
  } | null;
  highlights: { vocabulary: string[]; grammar: string[]; sentences: string[] } | null;
}

export interface ReetalkCatalog extends CatalogBase {
  kind: "reetalk";
  dialogueId: string;
  categoryId: string;
  titleFa: string;
  titleEn: string;
  objectiveFa: string;
  objectiveEn: string;
  durationMs: number;
  speakers: { id: string; name: string; gender: "woman" | "man" }[];
  counts: {
    turns: number;
    words: number;
    grammar: number;
    sentences: CatalogKindCounts<SentenceKind>;
    notes: CatalogKindCounts<NoteKind>;
    questions: { total: number; gist: number; detail: number; review: number };
  };
  words: { id: string; text: string; meaningFa: string; meaningEn: string }[];
  grammar: { id: string; titleFa: string; titleEn: string }[];
  sentences: { id: string; kind: SentenceKind; text: string; meaningFa: string; meaningEn: string }[];
  notes: { id: string; kind: NoteKind; titleFa: string; titleEn: string }[];
}

export interface ReeviewCatalog extends CatalogBase {
  kind: "reeview";
  movieId: string;
  titleFa: string;
  titleEn: string;
  work: { kind: "movie" | "animation" | "series"; originalTitle: string; year?: number; season?: number; episode?: number; studio?: string };
  summaryFa: string;
  summaryEn?: string;
  cardCount: number;
  /** Sum of the clip lengths (what the learner watches). */
  durationMs: number;
  speakers: { id: string; name: string; nameFa?: string }[];
  counts: {
    cards: number;
    lines: number;
    vocabulary: number;
    grammar: number;
    sentences: CatalogKindCounts<SentenceKind>;
    notes: CatalogKindCounts<NoteKind>;
    questions: CatalogQuestionCounts;
  };
  cards: {
    id: string;
    titleFa: string;
    titleEn: string;
    durationMs: number;
    lines: number;
    vocabulary: number;
    grammar: number;
    sentences: number;
    notes: number;
    questions: number;
  }[];
  /** Every word of the film once (first card wins), in card order. */
  vocabulary: CatalogWord[];
  grammar: CatalogGrammar[];
  /** Every sentence/expression of the film once (first card wins by id), in card order. */
  sentences: CatalogSentence[];
  /** Every note of the film with the card it belongs to, in card order. */
  notes: (CatalogNote & { cardId: string })[];
}

export type PackCatalog = SongCatalog | ReetalkCatalog | ReeviewCatalog;

/** What only the pack file can say (filled in by src/main/packCatalog.ts after decrypting it). */
export interface PackFacts {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  encryptionKeyId: string;
  entries: { name: string; sizeBytes: number }[];
  storage: { keptBytes: number; removableBytes: number };
  cover: CatalogCover | null;
}

type AnyQuestion = { type: string; listen?: unknown };

function questionCounts(questions: readonly AnyQuestion[]): CatalogQuestionCounts {
  const of = (type: string): number => questions.filter((question) => question.type === type).length;
  return {
    total: questions.length,
    listening: questions.filter((question) => !!question.listen).length,
    speaking: of("speak"),
    byType: { choice: of("choice"), match: of("match"), order: of("order"), typing: of("typing"), speak: of("speak") },
  };
}

function word(item: Lesson["vocabulary"][number]): CatalogWord {
  return {
    lexemeId: item.lexemeId,
    lemma: item.lemma,
    translationFa: item.translationFa,
    translationEn: item.translationEn,
    ...(item.partFa ? { partFa: item.partFa } : {}),
    ...(item.partEn ? { partEn: item.partEn } : {}),
    ...(item.ipa ? { ipa: item.ipa } : {}),
  };
}

function grammar(item: Lesson["grammar"][number]): CatalogGrammar {
  return { id: item.id, tagFa: item.tagFa, tagEn: item.tagEn, titleFa: item.titleFa, titleEn: item.titleEn };
}

function sentence(item: Lesson["sentences"][number]): CatalogSentence {
  return { id: item.id, kind: item.kind, text: item.text, translationFa: item.translationFa, translationEn: item.translationEn };
}

function note(item: Lesson["notes"][number]): CatalogNote {
  return { id: item.id, kind: item.kind, titleFa: item.titleFa, ...(item.titleEn ? { titleEn: item.titleEn } : {}) };
}

/** Totals per kind, every kind present (0 when absent) in the contract order. */
function kindCounts<K extends string>(kinds: readonly K[], items: readonly { kind: K }[]): CatalogKindCounts<K> {
  const byKind = {} as Record<K, number>;
  for (const kind of kinds) byKind[kind] = items.filter((item) => item.kind === kind).length;
  return { total: items.length, byKind };
}

function base<K extends CatalogKind>(kind: K, id: string, content: { targetLanguage: TargetLanguage; locale: string; level: Level; access: { tier: ContentAccessTier } }, version: number, facts: PackFacts) {
  return {
    catalogSchemaVersion: CATALOG_SCHEMA_VERSION as 1,
    kind,
    id,
    language: content.targetLanguage,
    locale: content.locale,
    level: content.level,
    access: catalogAccessOf(content.access.tier),
    accessTier: content.access.tier,
    packageVersion: version,
    packageSizeBytes: facts.sizeBytes,
  };
}

function packagePart(facts: PackFacts): { package: CatalogPackage; cover: CatalogCover | null } {
  return {
    package: {
      fileName: facts.fileName,
      sizeBytes: facts.sizeBytes,
      sha256: facts.sha256,
      encryptionKeyId: facts.encryptionKeyId,
      entries: facts.entries.map((entry) => ({ name: entry.name, sizeBytes: entry.sizeBytes })),
      storage: { keptBytes: facts.storage.keptBytes, removableBytes: facts.storage.removableBytes },
    },
    cover: facts.cover ? { ...facts.cover } : null,
  };
}

export function songCatalog(lesson: Lesson, facts: PackFacts): SongCatalog {
  if (!lesson.release) throw new Error("lesson.json has no release block");
  const storyLines = lesson.story?.pages.reduce((sum, page) => sum + page.lines.length, 0) ?? 0;
  const gapLevel = (level: "easy" | "medium" | "hard"): number => lesson.gapFill?.levels?.[level]?.filter((row) => row.tokens.length > 0).length ?? 0;
  const boxes = lesson.voices?.boxes ?? [];
  return {
    ...base("song", lesson.songId, lesson, lesson.release.contentVersionCode, facts),
    songId: lesson.songId,
    title: lesson.title,
    artist: lesson.artist,
    displayVersion: lesson.release.displayVersion,
    durationMs: lesson.media.audio.durationMs,
    credits: { audio: lesson.credits.audio, lyrics: lesson.credits.lyrics, ...(lesson.credits.cover ? { cover: lesson.credits.cover } : {}) },
    has: {
      story: !!lesson.story,
      storyAudio: !!lesson.media.storyAudio,
      voices: boxes.length > 0,
      gapFill: !!lesson.gapFill,
      echo: (lesson.echo?.lineIds.length ?? 0) > 0,
      highlights: !!lesson.highlights,
      cover: !!lesson.media.cover,
    },
    counts: {
      lyricLines: lesson.lyrics.length,
      vocabulary: lesson.vocabulary.length,
      grammar: lesson.grammar.length,
      sentences: kindCounts(SENTENCE_KINDS, lesson.sentences),
      notes: kindCounts(NOTE_KINDS, lesson.notes),
      vocabularyTables: lesson.vocabularyTables.length,
      questions: questionCounts(lesson.questions),
      storyPages: lesson.story?.pages.length ?? 0,
      storyLines,
      voiceBoxes: boxes.length,
      voiceChecks: boxes.reduce((sum, box) => sum + box.checks.length, 0),
      gapFill: { easy: gapLevel("easy"), medium: gapLevel("medium"), hard: gapLevel("hard") },
      echoLines: lesson.echo?.lineIds.length ?? 0,
    },
    vocabulary: lesson.vocabulary.map(word),
    grammar: lesson.grammar.map(grammar),
    sentences: lesson.sentences.map(sentence),
    notes: lesson.notes.map(note),
    story: lesson.story
      ? { title: lesson.story.title, pages: lesson.story.pages.length, lines: storyLines, audioDurationMs: lesson.media.storyAudio?.durationMs ?? null }
      : null,
    voices: boxes.length
      ? {
          teacher: { nameFa: lesson.voices?.teacher?.nameFa ?? null, gender: lesson.voices?.teacher?.gender ?? null },
          totalDurationMs: boxes.reduce((sum, box) => sum + (box.audio?.durationMs ?? 0), 0),
          boxes: boxes.map((box) => ({ id: box.id, titleFa: box.titleFa, focus: box.focus, durationMs: box.audio?.durationMs ?? 0, checks: box.checks.length })),
        }
      : null,
    highlights: lesson.highlights
      ? {
          vocabulary: (lesson.highlights.vocabulary ?? []).map((item) => item.lexemeId),
          grammar: (lesson.highlights.grammar ?? []).map((item) => item.grammarId),
          sentences: (lesson.highlights.sentences ?? []).map((item) => item.sentenceId),
        }
      : null,
    ...packagePart(facts),
  };
}

export function reetalkCatalog(dialogue: ReetalkDialogue, facts: PackFacts): ReetalkCatalog {
  const stage = (value: string): number => dialogue.learning.questions.filter((question) => question.stage === value).length;
  return {
    ...base("reetalk", dialogue.dialogueId, dialogue, dialogue.contentVersionCode, facts),
    dialogueId: dialogue.dialogueId,
    categoryId: dialogue.categoryId,
    titleFa: dialogue.title.fa,
    titleEn: dialogue.title.en,
    objectiveFa: dialogue.objective.fa,
    objectiveEn: dialogue.objective.en,
    durationMs: dialogue.media.audio.durationMs,
    speakers: dialogue.speakers.map((speaker) => ({ id: speaker.id, name: speaker.name, gender: speaker.gender })),
    counts: {
      turns: dialogue.turns.length,
      words: dialogue.learning.words.length,
      grammar: dialogue.learning.grammar.length,
      sentences: kindCounts(SENTENCE_KINDS, dialogue.learning.sentences),
      notes: kindCounts(NOTE_KINDS, dialogue.learning.notes),
      questions: { total: dialogue.learning.questions.length, gist: stage("gist"), detail: stage("detail"), review: stage("review") },
    },
    words: dialogue.learning.words.map((item) => ({ id: item.id, text: item.text, meaningFa: item.meaning.fa, meaningEn: item.meaning.en })),
    grammar: dialogue.learning.grammar.map((item) => ({ id: item.id, titleFa: item.title.fa, titleEn: item.title.en })),
    sentences: dialogue.learning.sentences.map((item) => ({ id: item.id, kind: item.kind, text: item.text, meaningFa: item.meaning.fa, meaningEn: item.meaning.en })),
    notes: dialogue.learning.notes.map((item) => ({ id: item.id, kind: item.kind, titleFa: item.title.fa, titleEn: item.title.en })),
    ...packagePart(facts),
  };
}

export function reeviewCatalog(film: PublishedReeview, facts: PackFacts): ReeviewCatalog {
  const cards = film.cards;
  const allQuestions = cards.flatMap((card) => card.questions);
  const seenWords = new Set<string>();
  const seenGrammar = new Set<string>();
  const seenSentences = new Set<string>();
  const vocabulary: CatalogWord[] = [];
  const grammarList: CatalogGrammar[] = [];
  const sentences: CatalogSentence[] = [];
  const notes: (CatalogNote & { cardId: string })[] = [];
  for (const card of cards) {
    for (const item of card.vocabulary) if (!seenWords.has(item.lexemeId) && seenWords.add(item.lexemeId)) vocabulary.push(word(item));
    for (const item of card.grammar) if (!seenGrammar.has(item.id) && seenGrammar.add(item.id)) grammarList.push(grammar(item));
    for (const item of card.sentences) if (!seenSentences.has(item.id) && seenSentences.add(item.id)) sentences.push(sentence(item));
    for (const item of card.notes) notes.push({ cardId: card.id, ...note(item) });
  }
  const work = film.work;
  return {
    ...base("reeview", film.movieId, film, film.contentVersionCode, facts),
    movieId: film.movieId,
    titleFa: film.title.fa,
    titleEn: film.title.en,
    work: {
      kind: work.kind,
      originalTitle: work.originalTitle,
      ...(work.year !== undefined ? { year: work.year } : {}),
      ...(work.season !== undefined ? { season: work.season } : {}),
      ...(work.episode !== undefined ? { episode: work.episode } : {}),
      ...(work.studio ? { studio: work.studio } : {}),
    },
    summaryFa: film.summaryFa,
    ...(film.summaryEn ? { summaryEn: film.summaryEn } : {}),
    cardCount: cards.length,
    durationMs: cards.reduce((sum, card) => sum + card.clip.durationMs, 0),
    speakers: film.speakers.map((speaker) => ({ id: speaker.id, name: speaker.name, ...(speaker.nameFa ? { nameFa: speaker.nameFa } : {}) })),
    counts: {
      cards: cards.length,
      lines: cards.reduce((sum, card) => sum + card.lines.length, 0),
      vocabulary: vocabulary.length,
      grammar: grammarList.length,
      sentences: kindCounts(SENTENCE_KINDS, sentences),
      notes: kindCounts(NOTE_KINDS, notes),
      questions: questionCounts(allQuestions),
    },
    cards: cards.map((card) => ({
      id: card.id,
      titleFa: card.titleFa,
      titleEn: card.titleEn,
      durationMs: card.clip.durationMs,
      lines: card.lines.length,
      vocabulary: card.vocabulary.length,
      grammar: card.grammar.length,
      sentences: card.sentences.length,
      notes: card.notes.length,
      questions: card.questions.length,
    })),
    vocabulary,
    grammar: grammarList,
    sentences,
    notes,
    ...packagePart(facts),
  };
}

/** The exact bytes of `catalog.json`: two-space JSON and a final newline (the key order is fixed by the builders). */
export function catalogBytes(catalog: PackCatalog): string {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}
