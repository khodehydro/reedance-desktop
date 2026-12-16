import type {
  LessonRelease,
  DraftContent,
  Lesson,
  LessonStoryGloss,
  LessonStoryLine,
  LyricMark,
  MediaInfo,
  RightsChecklist,
  StoryMark,
  Token,
} from "../shared/types";
import { resolveStoryTimings, storyTimingLines } from "../shared/storyTiming";
import { compactHighlights } from "../shared/highlights";
import { isSongWord, songLexemes } from "../shared/storyWords";
import { publishEcho, publishGapFill, publishQuestions } from "../shared/practice";
import type { ContentAccessTier } from "../shared/access";

/**
 * Pure conversion from the editable project to the published `lesson.json`.
 *
 * No filesystem or database access happens here, which keeps the most
 * important transformation testable and shared by the exporter and the tests:
 * the content-only draft plus the operator's audio/timings becomes the timed
 * lesson that Android reads from inside the pack.
 */
export function assembleLesson(input: {
  content: DraftContent;
  marks: LyricMark[];
  /** Story narration timing; required for every story line once a story audio ships. */
  storyMarks?: StoryMark[];
  media: MediaInfo;
  rights: RightsChecklist;
  /**
   * Pack version written into lesson.json (pack-only song export, 1.0.28).
   * Highlights, `release` and the story song-word links are always published
   * since 1.0.31; the target Android build accepts all three.
   */
  release?: LessonRelease;
  /** Who may open the pack (1.0.59); every published lesson carries it (1.0.62). */
  access: ContentAccessTier;
}): Lesson {
  const { content, marks, media, rights } = input;
  const highlights = compactHighlights(content.highlights);
  const storyTimes = storyLineTimes(content, input.storyMarks ?? [], media);
  // Only song words keep their link: lexemes heard on a song-language lyric line.
  const songWords = songLexemes(content);
  const credits = content.credits ?? {};
  const byLine = new Map(marks.map((mark) => [mark.lineId, mark]));

  const lesson: Omit<Lesson, "access"> = {
    schemaVersion: 1,
    songId: content.songId,
    targetLanguage: content.targetLanguage,
    locale: content.locale,
    title: content.title,
    artist: content.artist ?? "",
    level: (content.level ?? "A1") as Lesson["level"],
    ...(content.disclaimerFa ? { disclaimerFa: content.disclaimerFa } : {}),
    ...(content.disclaimerEn ? { disclaimerEn: content.disclaimerEn } : {}),
    credits: {
      audio: rights.audioCredit.trim() || "Audio supplied by the operator",
      lyrics: credits.lyrics?.trim() || rights.evidenceRef || "Lyrics credited by the operator",
      ...(media.coverPath ? { cover: rights.coverCredit.trim() || "Cover supplied by the operator" } : {}),
      noticeFa: credits.noticeFa?.trim() || "این بستهٔ آموزشی با تأیید انسانی منتشر شده است.",
      noticeEn: credits.noticeEn?.trim() || "This lesson package was released after human review.",
    },
    media: {
      audio: {
        path: `audio.${media.extension}` as Lesson["media"]["audio"]["path"],
        mimeType: media.mimeType as Lesson["media"]["audio"]["mimeType"],
        durationMs: Math.round(media.durationMs),
        sha256: media.audioSha256,
      },
      ...(media.coverPath && media.coverSha256 && media.coverMimeType && media.coverExtension
        ? {
            cover: {
              path: `cover.${media.coverExtension}` as NonNullable<Lesson["media"]["cover"]>["path"],
              mimeType: media.coverMimeType as NonNullable<Lesson["media"]["cover"]>["mimeType"],
              sha256: media.coverSha256,
            },
          }
        : {}),
      ...(media.storyAudioPath && media.storyAudioSha256 && media.storyAudioMimeType && media.storyAudioExtension
        ? {
            storyAudio: {
              path: `story.${media.storyAudioExtension}` as NonNullable<Lesson["media"]["storyAudio"]>["path"],
              mimeType: media.storyAudioMimeType as NonNullable<Lesson["media"]["storyAudio"]>["mimeType"],
              durationMs: Math.round(media.storyAudioDurationMs ?? 0),
              sha256: media.storyAudioSha256,
            },
          }
        : {}),
    },
    lyrics: content.lyrics.map((line, index) => {
      const mark = byLine.get(line.id);
      if (!mark || mark.startMs === null) throw new Error(`line "${line.id}" has no start time`);
      // Recorded ends are kept verbatim so real silence between lines stays
      // representable. A missing end is derived at export time: the next
      // line's start, and the audio duration for the last line — never an
      // estimate, just the fallback the operator's own timeline implies.
      const next = content.lyrics[index + 1];
      const nextStart = next ? byLine.get(next.id)?.startMs ?? null : null;
      const endMs = mark.endMs ?? nextStart ?? Math.round(media.durationMs);
      // Only a real alternate language is published (same-as-song = omitted).
      const language = line.language && line.language !== content.targetLanguage ? line.language : undefined;
      return {
        id: line.id,
        ...(language ? { language } : {}),
        startMs: mark.startMs,
        endMs,
        text: line.text,
        translationFa: line.translationFa,
        translationEn: line.translationEn,
        tokens: line.tokens,
      };
    }),
    ...(content.story && content.story.pages.length > 0
      ? {
          story: {
            title: content.story.title.trim(),
            // lesson v1 allows 12 lines per page while drafts may hold up to
            // 50: long draft pages are split into consecutive ≤12-line pages
            // (Android repaginates by screen size anyway, line order is kept).
            pages: content.story.pages.flatMap((page) =>
              chunk(
                (page.lines ?? [])
                  .filter((line) => line.text.trim().length > 0)
                  .map((line) => storyLineToLessonLine(line, storyTimes?.get(line.id), songWords)),
                STORY_LINES_PER_PAGE,
              ).map((lines) => ({ lines })),
            ),
          },
        }
      : {}),
    // Synonyms/antonyms: empty lists stay in the draft, never in lesson.json.
    vocabulary: content.vocabulary.map(({ synonyms, antonyms, ...word }) => ({
      ...word,
      ...(synonyms?.length ? { synonyms } : {}),
      ...(antonyms?.length ? { antonyms } : {}),
    })),
    // `grammar[].lineIds` (card → song playback) is part of lesson v1 since
    // Android 0.1.1. Empty or emptied lists are dropped; order follows the lyrics.
    grammar: content.grammar.map(({ lineIds, ...item }) => {
      const linked = new Set(lineIds ?? []);
      const ordered = content.lyrics.map((line) => line.id).filter((id) => linked.has(id));
      return ordered.length ? { ...item, lineIds: ordered } : item;
    }),
    idioms: content.idioms,
    sentences: content.sentences,
    vocabularyTables: content.vocabularyTables,
    questions: content.questions,
    ...(content.idAliases?.length ? { idAliases: content.idAliases } : {}),
    ...(highlights ? { highlights } : {}),
    ...(input.release ? { release: { ...input.release } } : {}),
  };
  // Practice v2 (1.0.61): listening clips timed from the published lyrics, the
  // games as authored; they always go into the pack (1.0.62).
  lesson.questions = publishQuestions(content.questions, lesson.lyrics, lesson.media.audio.durationMs, content.locale);
  const gapFill = publishGapFill(content.gapFill);
  const echo = publishEcho(content.echo);
  if (gapFill) lesson.gapFill = gapFill;
  if (echo) lesson.echo = echo;
  // Access tier (1.0.59): the last root field; the exporter keeps it last after the class / voices blocks.
  return { ...lesson, access: { tier: input.access } };
}

/**
 * Published story lines use the Android contract shape: `meaning` translations
 * are named `meaningFa`/`meaningEn` and the word glosses keep their own
 * two translations, mirroring `contracts/v1/lesson.schema.json#/$defs/storyLine`.
 */
function storyGlossToLessonGloss(token: Token, songWords: ReadonlySet<string> | null): LessonStoryGloss {
  return {
    text: token.surface,
    meaningFa: token.translationFa,
    meaningEn: token.translationEn,
    ...(songWords && isSongWord(songWords, token) ? { lexemeId: token.lexemeId } : {}),
  };
}

function storyLineToLessonLine(
  line: {
    text: string;
    translationFa: string;
    translationEn: string;
    tokens?: Token[];
  },
  time?: { startMs: number; endMs: number },
  songWords: ReadonlySet<string> | null = null,
): LessonStoryLine {
  return {
    text: line.text,
    meaningFa: line.translationFa,
    meaningEn: line.translationEn,
    words: (line.tokens ?? []).map((token) => storyGlossToLessonGloss(token, songWords)),
    ...(time ? { startMs: time.startMs, endMs: time.endMs } : {}),
  };
}

const STORY_LINES_PER_PAGE = 12;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

/**
 * Narration time of every published story line, or null when no story audio
 * ships (then no line carries a time — the all-or-nothing contract rule).
 * Same derivation as the lyrics: recorded end, else the next line's start,
 * else the end of the story audio.
 */
function storyLineTimes(
  content: DraftContent,
  storyMarks: StoryMark[],
  media: MediaInfo,
): Map<string, { startMs: number; endMs: number }> | null {
  const hasStoryAudio = !!(media.storyAudioPath && media.storyAudioSha256 && media.storyAudioMimeType && media.storyAudioExtension);
  const lines = storyTimingLines(content);
  if (!hasStoryAudio || lines.length === 0) return null;
  const duration = Math.round(media.storyAudioDurationMs ?? 0);
  const timings = resolveStoryTimings(content, storyMarks, duration);
  const times = new Map<string, { startMs: number; endMs: number }>();
  for (const timing of timings) {
    if (timing.startMs === null || timing.endMs === null) {
      throw new Error(`story line "${timing.id}" has no start time: sync the story to its audio first`);
    }
    times.set(timing.id, { startMs: timing.startMs, endMs: timing.endMs });
  }
  return times;
}
