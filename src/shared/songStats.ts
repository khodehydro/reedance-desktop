/**
 * Exact numbers of a song project for the overview tab (1.0.68): lyrics,
 * words, grammar, sentences & expressions, notes, story, questions, practice, teacher voices and media.
 * Pure — the renderer formats and copies them.
 */
import { NOTE_KIND_LABELS, NOTE_KINDS, SENTENCE_KIND_LABELS, SENTENCE_KINDS, type DraftContent, type LyricMark, type MediaInfo, type NoteKind, type SentenceKind, type StoryMark, type Token } from "./types";
import { VOICE_CHECK_LABELS, VOICE_FOCUS_LABELS, type VoiceCheckType, type VoiceFocus } from "./songVoices";

export type StatValue = { kind: "count"; value: number; of?: number; target?: number } | { kind: "ms"; value: number } | { kind: "bytes"; value: number } | { kind: "text"; value: string };

export interface StatRow {
  id: string;
  fa: string;
  en: string;
  value: StatValue;
  /** Short breakdown ("choice 12 · match 4 …"), already split by language. */
  detailFa?: string;
  detailEn?: string;
}

export interface StatGroup {
  id: "lyrics" | "vocabulary" | "grammar" | "sentences" | "notes" | "story" | "questions" | "practice" | "voices" | "media";
  fa: string;
  en: string;
  rows: StatRow[];
}

export interface SongStatsInput {
  content: DraftContent;
  marks?: readonly LyricMark[];
  storyMarks?: readonly StoryMark[];
  media?: MediaInfo | null;
  revisionCount?: number;
  /** Recorded teacher voices, per box id (from the voices store). */
  voiceFiles?: Record<string, { durationMs?: number } | undefined>;
}

/** Strict song targets (validator `--strict`), shown as "x / target". */
export const SONG_TARGETS = { questions: 30, listening: 8, storyLines: 25, speakMin: 2 } as const;

const LETTER = /\p{L}/u;

/** Tokens that are words (punctuation-only tokens are not counted). */
export function wordTokens(tokens: readonly Token[]): Token[] {
  return tokens.filter((token) => LETTER.test(token.surface));
}

function uniqueSurfaces(tokens: readonly Token[]): number {
  return new Set(tokens.map((token) => token.surface.toLocaleLowerCase().replace(/[^\p{L}\p{M}'’-]/gu, "")).filter(Boolean)).size;
}

function count(value: number, extra: { of?: number; target?: number } = {}): StatValue {
  return { kind: "count", value, ...extra };
}

function breakdown<K extends string>(entries: readonly [K, number][], labels: Record<K, { fa: string; en: string }>): { detailFa: string; detailEn: string } | undefined {
  const shown = entries.filter(([, value]) => value > 0);
  if (shown.length === 0) return undefined;
  return {
    detailFa: shown.map(([key, value]) => `${labels[key].fa} ${value}`).join(" · "),
    detailEn: shown.map(([key, value]) => `${labels[key].en} ${value}`).join(" · "),
  };
}

function tally<K extends string>(keys: readonly K[], values: Iterable<K>): [K, number][] {
  const map = new Map<K, number>(keys.map((key) => [key, 0]));
  for (const value of values) map.set(value, (map.get(value) ?? 0) + 1);
  return keys.map((key) => [key, map.get(key) ?? 0]);
}

const QUESTION_TYPES = ["choice", "match", "order", "typing", "speak"] as const;
const QUESTION_LABELS: Record<(typeof QUESTION_TYPES)[number], { fa: string; en: string }> = {
  choice: { fa: "چندگزینه‌ای", en: "choice" },
  match: { fa: "وصل‌کردنی", en: "match" },
  order: { fa: "مرتب‌کردنی", en: "order" },
  typing: { fa: "تایپی", en: "typing" },
  speak: { fa: "گفتاری", en: "speak" },
};

function textWords(text: string | undefined): number {
  return text ? text.split(/\s+/).filter((part) => LETTER.test(part)).length : 0;
}

export function songStats(input: SongStatsInput): StatGroup[] {
  const { content } = input;
  const marks = input.marks ?? [];
  const lyrics = content.lyrics;
  const lyricTokens = lyrics.flatMap((line) => wordTokens(line.tokens));
  const lexemeTokens = lyricTokens.filter((token) => token.lexemeId);
  const foreign = lyrics.filter((line) => line.language && line.language !== content.targetLanguage).length;
  const timed = marks.filter((mark) => mark.startMs !== null && lyrics.some((line) => line.id === mark.lineId)).length;
  const reviewed = marks.filter((mark) => mark.reviewed && mark.startMs !== null).length;
  const lyricsGroup: StatGroup = {
    id: "lyrics",
    fa: "متن آهنگ",
    en: "Lyrics",
    rows: [
      { id: "lines", fa: "سطرها", en: "Lines", value: count(lyrics.length), ...(foreign ? { detailFa: `${foreign} سطر به زبان دیگر`, detailEn: `${foreign} in another language` } : {}) },
      { id: "words", fa: "کلمه‌ها (کل)", en: "Words (total)", value: count(lyricTokens.length) },
      { id: "unique", fa: "کلمه‌های یکتا", en: "Unique words", value: count(uniqueSurfaces(lyricTokens)) },
      { id: "linked", fa: "کلمه‌های وصل به کارت واژه", en: "Words linked to a card", value: count(lexemeTokens.length, { of: lyricTokens.length }) },
      { id: "fa", fa: "ترجمهٔ فارسی سطرها", en: "Persian line meanings", value: count(lyrics.filter((line) => line.translationFa.trim()).length, { of: lyrics.length }) },
      { id: "en", fa: "ترجمهٔ انگلیسی سطرها", en: "English line meanings", value: count(lyrics.filter((line) => line.translationEn.trim()).length, { of: lyrics.length }) },
      { id: "timed", fa: "سطرهای زمان‌دار", en: "Timed lines", value: count(timed, { of: lyrics.length }) },
      { id: "reviewed", fa: "زمان‌های بازبینی‌شده", en: "Reviewed timings", value: count(reviewed, { of: lyrics.length }) },
    ],
  };

  const vocab = content.vocabulary;
  const parts = new Map<string, number>();
  for (const word of vocab) {
    const key = (word.partEn || word.partFa || "—").trim();
    parts.set(key, (parts.get(key) ?? 0) + 1);
  }
  const partList = [...parts.entries()].sort((a, b) => b[1] - a[1]);
  const synonyms = vocab.reduce((sum, word) => sum + (word.synonyms?.length ?? 0), 0);
  const antonyms = vocab.reduce((sum, word) => sum + (word.antonyms?.length ?? 0), 0);
  const highlights = content.highlights;
  const vocabularyGroup: StatGroup = {
    id: "vocabulary",
    fa: "واژه‌ها",
    en: "Vocabulary",
    rows: [
      {
        id: "cards",
        fa: "کارت واژه",
        en: "Word cards",
        value: count(vocab.length),
        ...(partList.length ? { detailFa: partList.map(([part, value]) => `${part} ${value}`).join(" · "), detailEn: partList.map(([part, value]) => `${part} ${value}`).join(" · ") } : {}),
      },
      { id: "ipa", fa: "با تلفظ IPA", en: "With IPA", value: count(vocab.filter((word) => word.ipa?.trim()).length, { of: vocab.length }) },
      { id: "reading", fa: "با تلفظ فارسی", en: "With Persian reading", value: count(vocab.filter((word) => word.faReading?.trim()).length, { of: vocab.length }) },
      { id: "example", fa: "با جملهٔ نمونه", en: "With an example", value: count(vocab.filter((word) => word.example?.text.trim()).length, { of: vocab.length }) },
      {
        id: "synonyms",
        fa: "مترادف‌ها",
        en: "Synonyms",
        value: count(synonyms),
        detailFa: `${vocab.filter((word) => word.synonyms?.length).length} واژه`,
        detailEn: `${vocab.filter((word) => word.synonyms?.length).length} words`,
      },
      {
        id: "antonyms",
        fa: "متضادها",
        en: "Antonyms",
        value: count(antonyms),
        detailFa: `${vocab.filter((word) => word.antonyms?.length).length} واژه`,
        detailEn: `${vocab.filter((word) => word.antonyms?.length).length} words`,
      },
      { id: "tables", fa: "جدول صرف / واژه", en: "Word tables", value: count(vocab.reduce((sum, word) => sum + (word.tables?.length ?? 0), 0) + content.vocabularyTables.length) },
      { id: "highlights", fa: "واژه‌های مهم (منتخب)", en: "Highlighted words", value: count(highlights?.vocabulary?.length ?? 0) },
    ],
  };

  const grammar = content.grammar;
  const grammarGroup: StatGroup = {
    id: "grammar",
    fa: "گرامر",
    en: "Grammar",
    rows: [
      { id: "items", fa: "کارت گرامر", en: "Grammar cards", value: count(grammar.length) },
      { id: "tables", fa: "جدول‌های گرامر", en: "Grammar tables", value: count(grammar.reduce((sum, item) => sum + (item.tables?.length ?? 0), 0)) },
      { id: "checks", fa: "پرسش کوتاه گرامر", en: "Grammar checks", value: count(grammar.filter((item) => item.check).length, { of: grammar.length }) },
      { id: "lines", fa: "گرامر وصل به سطر آهنگ", en: "Grammar tied to lyric lines", value: count(grammar.filter((item) => item.lineIds?.length).length, { of: grammar.length }) },
      { id: "highlights", fa: "گرامر منتخب", en: "Highlighted grammar", value: count(highlights?.grammar?.length ?? 0) },
    ],
  };

  const sentences = content.sentences;
  const sentenceKinds = SENTENCE_KINDS.map((kind) => [kind, sentences.filter((item) => item.kind === kind).length] as [SentenceKind, number]);
  const sentencesGroup: StatGroup = {
    id: "sentences",
    fa: "جمله‌ها و اصطلاحات",
    en: "Sentences & expressions",
    rows: [
      { id: "total", fa: "کل جمله‌ها و اصطلاحات", en: "All sentences & expressions", value: count(sentences.length), ...breakdown(sentenceKinds, SENTENCE_KIND_LABELS) },
      ...SENTENCE_KINDS.map((kind) => ({
        id: `kind-${kind}`,
        fa: SENTENCE_KIND_LABELS[kind].fa,
        en: SENTENCE_KIND_LABELS[kind].en,
        value: count(sentenceKinds.find(([key]) => key === kind)?.[1] ?? 0),
      })),
      { id: "lines", fa: "وصل به سطر آهنگ", en: "Tied to a lyric line", value: count(sentences.filter((item) => item.lineId).length, { of: sentences.length }) },
      { id: "highlights", fa: "منتخب", en: "Highlighted", value: count(highlights?.sentences?.length ?? 0) },
    ],
  };

  const notes = content.notes ?? [];
  const noteKinds = NOTE_KINDS.map((kind) => [kind, notes.filter((item) => item.kind === kind).length] as [NoteKind, number]);
  const notesGroup: StatGroup = {
    id: "notes",
    fa: "نکته‌ها",
    en: "Notes",
    rows: [
      { id: "total", fa: "کل نکته‌ها", en: "All notes", value: count(notes.length), ...breakdown(noteKinds, NOTE_KIND_LABELS) },
      ...NOTE_KINDS.map((kind) => ({
        id: `kind-${kind}`,
        fa: NOTE_KIND_LABELS[kind].fa,
        en: NOTE_KIND_LABELS[kind].en,
        value: count(noteKinds.find(([key]) => key === kind)?.[1] ?? 0),
      })),
      { id: "lines", fa: "وصل به سطر آهنگ", en: "Tied to lyric lines", value: count(notes.filter((item) => item.lineIds?.length).length, { of: notes.length }) },
    ],
  };

  const pages = content.story?.pages ?? [];
  const storyLines = pages.flatMap((page) => page.lines);
  const storyTokens = storyLines.flatMap((line) => wordTokens(line.tokens));
  const storyTimed = (input.storyMarks ?? []).filter((mark) => mark.startMs !== null).length;
  const storyGroup: StatGroup = {
    id: "story",
    fa: "داستان",
    en: "Story",
    rows: content.story
      ? [
          { id: "title", fa: "عنوان", en: "Title", value: { kind: "text", value: content.story.title || "—" } },
          { id: "pages", fa: "صفحه‌ها", en: "Pages", value: count(pages.length) },
          { id: "lines", fa: "سطرها", en: "Lines", value: count(storyLines.length, { target: SONG_TARGETS.storyLines }) },
          { id: "words", fa: "کلمه‌ها (کل / یکتا)", en: "Words (total / unique)", value: { kind: "text", value: `${storyTokens.length} / ${uniqueSurfaces(storyTokens)}` } },
          { id: "song-words", fa: "کلمه‌های آهنگ در داستان", en: "Song words in the story", value: count(new Set(storyTokens.map((token) => token.lexemeId).filter(Boolean)).size, { of: vocab.length }) },
          { id: "timed", fa: "سطرهای زمان‌دار روایت", en: "Narration-timed lines", value: count(storyTimed, { of: storyLines.length }) },
        ]
      : [{ id: "none", fa: "داستان", en: "Story", value: { kind: "text", value: "—" } }],
  };

  const questions = content.questions;
  const listening = questions.filter((question) => question.listen?.lineIds.length);
  const types = tally(
    QUESTION_TYPES,
    questions.map((question) => question.type),
  );
  const listeningTypes = tally(
    QUESTION_TYPES,
    listening.map((question) => question.type),
  );
  const questionsGroup: StatGroup = {
    id: "questions",
    fa: "سؤال‌ها",
    en: "Questions",
    rows: [
      { id: "total", fa: "کل سؤال‌ها", en: "All questions", value: count(questions.length, { target: SONG_TARGETS.questions }), ...breakdown(types, QUESTION_LABELS) },
      { id: "listening", fa: "سؤال شنیداری", en: "Listening questions", value: count(listening.length, { target: SONG_TARGETS.listening }), ...breakdown(listeningTypes, QUESTION_LABELS) },
      ...QUESTION_TYPES.map((type) => ({
        id: `type-${type}`,
        fa: `سؤال ${QUESTION_LABELS[type].fa}`,
        en: `${QUESTION_LABELS[type].en[0].toUpperCase()}${QUESTION_LABELS[type].en.slice(1)} questions`,
        value: count(types.find(([key]) => key === type)?.[1] ?? 0),
      })),
      { id: "line", fa: "سؤال وصل به سطر آهنگ", en: "Tied to a lyric line", value: count(questions.filter((question) => question.lineId || question.listen?.lineIds.length).length, { of: questions.length }) },
      { id: "words", fa: "سؤال وصل به کارت واژه", en: "Tied to word cards", value: count(questions.filter((question) => question.relatedLexemeIds?.length).length, { of: questions.length }) },
      { id: "explained", fa: "با توضیح پاسخ", en: "With an explanation", value: count(questions.filter((question) => question.explanationFa.trim()).length, { of: questions.length }) },
    ],
  };

  const gap = content.gapFill?.levels ?? {};
  const practiceGroup: StatGroup = {
    id: "practice",
    fa: "تمرین‌ها",
    en: "Practice",
    rows: [
      {
        id: "gapfill",
        fa: "«گوش بده و پر کن» (آسان / متوسط / سخت)",
        en: "Listen & fill in (easy / medium / hard)",
        value: { kind: "text", value: `${gap.easy?.length ?? 0} / ${gap.medium?.length ?? 0} / ${gap.hard?.length ?? 0}` },
      },
      {
        id: "gaps",
        fa: "جای خالی‌ها (کل)",
        en: "Gaps (total)",
        value: count([...(gap.easy ?? []), ...(gap.medium ?? []), ...(gap.hard ?? [])].reduce((sum, line) => sum + line.tokens.length, 0)),
      },
      { id: "echo", fa: "«گوش بده و بخون» (سطر)", en: "Listen & say (lines)", value: count(content.echo?.lineIds.length ?? 0) },
    ],
  };

  const voices = content.voices;
  const boxes = voices?.boxes ?? [];
  const checks = boxes.flatMap((box) => box.checks);
  const checkTypes = tally(
    Object.keys(VOICE_CHECK_LABELS) as VoiceCheckType[],
    checks.map((check) => check.type),
  );
  const focusTypes = tally(
    Object.keys(VOICE_FOCUS_LABELS) as VoiceFocus[],
    boxes.map((box) => box.focus),
  );
  const files = input.voiceFiles ?? {};
  const recorded = boxes.filter((box) => files[box.id]);
  const voiceMs = recorded.reduce((sum, box) => sum + (files[box.id]?.durationMs ?? 0), 0);
  const gender = voices?.teacher?.gender;
  const voicesGroup: StatGroup = {
    id: "voices",
    fa: "صدای معلم",
    en: "Teacher voices",
    rows: voices
      ? [
          { id: "boxes", fa: "باکس‌ها", en: "Boxes", value: count(boxes.length), ...breakdown(focusTypes, VOICE_FOCUS_LABELS) },
          { id: "checks", fa: "سؤال‌های باکس‌ها", en: "Box questions", value: count(checks.length), ...breakdown(checkTypes, VOICE_CHECK_LABELS) },
          { id: "examples", fa: "مثال‌ها", en: "Examples", value: count(boxes.reduce((sum, box) => sum + (box.examples?.length ?? 0), 0)) },
          { id: "lines", fa: "باکس وصل به سطر آهنگ", en: "Boxes tied to lyric lines", value: count(boxes.filter((box) => box.lineIds?.length).length, { of: boxes.length }) },
          { id: "script", fa: "متن گفتار (کلمه)", en: "Spoken script (words)", value: count(boxes.reduce((sum, box) => sum + textWords(box.scriptFa), 0)) },
          { id: "recorded", fa: "باکس‌های صدادار", en: "Boxes with a voice", value: count(recorded.length, { of: boxes.length }) },
          { id: "duration", fa: "مدت کل صدا", en: "Total voice length", value: { kind: "ms", value: voiceMs } },
          ...(gender || voices.teacher?.nameFa
            ? [
                {
                  id: "teacher",
                  fa: "معلم",
                  en: "Teacher",
                  value: { kind: "text" as const, value: [voices.teacher?.nameFa, gender === "woman" ? "زن" : gender === "man" ? "مرد" : ""].filter(Boolean).join(" · ") || "—" },
                },
              ]
            : []),
        ]
      : [{ id: "none", fa: "صدای معلم", en: "Teacher voices", value: { kind: "text", value: "—" } }],
  };

  const media = input.media ?? null;
  const mediaGroup: StatGroup = {
    id: "media",
    fa: "فایل و پروژه",
    en: "Files & project",
    rows: [
      { id: "song", fa: "شناسهٔ آهنگ", en: "Song id", value: { kind: "text", value: content.songId } },
      { id: "language", fa: "زبان / سطح", en: "Language / level", value: { kind: "text", value: `${content.targetLanguage}${content.level ? ` · ${content.level}` : ""}` } },
      ...(media
        ? [
            { id: "audio", fa: "فایل صوت", en: "Audio file", value: { kind: "text" as const, value: media.audioFileName } },
            { id: "duration", fa: "مدت آهنگ", en: "Song length", value: { kind: "ms" as const, value: media.durationMs } },
            { id: "bytes", fa: "حجم صوت", en: "Audio size", value: { kind: "bytes" as const, value: media.bytes } },
            { id: "cover", fa: "کاور", en: "Cover", value: { kind: "text" as const, value: media.coverPath ? `${media.coverExtension ?? "✓"}` : "—" } },
          ]
        : [{ id: "audio", fa: "فایل صوت", en: "Audio file", value: { kind: "text" as const, value: "—" } }]),
      { id: "revisions", fa: "نسخه‌های ذخیره‌شده", en: "Saved revisions", value: count(input.revisionCount ?? 0) },
    ],
  };

  return [lyricsGroup, vocabularyGroup, grammarGroup, sentencesGroup, notesGroup, storyGroup, questionsGroup, practiceGroup, voicesGroup, mediaGroup];
}

/** "x", "x / of" or "x / target" (plain digits; the renderer may localise). */
export function statNumber(value: StatValue, formatMs: (ms: number) => string, formatBytes: (bytes: number) => string): string {
  switch (value.kind) {
    case "count":
      return value.of !== undefined ? `${value.value} / ${value.of}` : value.target !== undefined ? `${value.value} / ${value.target}` : String(value.value);
    case "ms":
      return formatMs(value.value);
    case "bytes":
      return formatBytes(value.value);
    default:
      return value.value;
  }
}

/** True when a target exists and is not met yet. */
export function statShort(value: StatValue): boolean {
  return value.kind === "count" && value.target !== undefined && value.value < value.target;
}

export function statRowText(row: StatRow, lang: "fa" | "en", formatted: string): string {
  const detail = lang === "fa" ? row.detailFa : row.detailEn;
  return `${lang === "fa" ? row.fa : row.en}: ${formatted}${detail ? ` (${detail})` : ""}`;
}

/** The whole report as plain text (copy all). */
export function statsReport(
  groups: readonly StatGroup[],
  lang: "fa" | "en",
  heading: string,
  format: (value: StatValue) => string,
  only?: StatGroup["id"],
): string {
  const parts = [heading];
  for (const group of groups) {
    if (only && group.id !== only) continue;
    parts.push("", `■ ${lang === "fa" ? group.fa : group.en}`);
    for (const row of group.rows) parts.push(`• ${statRowText(row, lang, format(row.value))}`);
  }
  return parts.join("\n");
}
