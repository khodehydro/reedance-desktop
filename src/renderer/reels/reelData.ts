import { boldLexemes, surfaceKey } from "@shared/highlights";
import { resolveTimings } from "@shared/timing";
import type { ReelLine, ReelWord } from "@shared/reels";
import type { DraftContent, ProjectContent, ProjectDetail, ReetalkDraft } from "@shared/types";

/**
 * What a reel needs from a project (1.0.45): its timed lines with meanings
 * and tokens, the vocabulary for word cards and the highlighted words. Reads
 * the content and marks; never changes them.
 */
export interface ReelSource {
  title: string;
  artist: string;
  durationMs: number;
  lines: ReelLine[];
  /** Every line of the content, timed or not (counts in the UI). */
  totalLines: number;
  words: Map<string, ReelWord>;
  /** Highlighted (bold) words in the lesson — the default card set. */
  highlightIds: string[];
  targetLanguage: string;
  /** CEFR level of the lesson ({level} in reel texts). */
  level?: string;
}

function timedLines(detail: ProjectDetail, ids: string[]): Map<string, { startMs: number; endMs: number }> {
  const marks = Object.fromEntries(detail.marks.map((mark) => [mark.lineId, mark]));
  const timings = resolveTimings(ids, marks, detail.media?.durationMs ?? 0);
  const result = new Map<string, { startMs: number; endMs: number }>();
  for (const timing of timings) {
    if (timing.startMs === null || timing.endMs === null || timing.endMs <= timing.startMs) continue;
    result.set(timing.id, { startMs: timing.startMs, endMs: timing.endMs });
  }
  return result;
}

export function reelSource(detail: ProjectDetail, content: ProjectContent): ReelSource {
  const durationMs = detail.media?.durationMs ?? 0;
  if ("contentType" in content && content.contentType === "reetalk") return reetalkSource(detail, content as ReetalkDraft, durationMs);
  const draft = content as DraftContent;
  const times = timedLines(
    detail,
    draft.lyrics.map((line) => line.id),
  );
  const lines: ReelLine[] = [];
  for (const line of draft.lyrics) {
    const time = times.get(line.id);
    if (!time) continue;
    // Lines sung in another language than the song carry no lesson words.
    const foreign = !!line.language && line.language !== draft.targetLanguage;
    lines.push({
      id: line.id,
      text: line.text,
      translationFa: line.translationFa,
      translationEn: line.translationEn,
      tokens: line.tokens.map((token) => ({
        surface: token.surface,
        lexemeId: foreign ? undefined : token.lexemeId,
        meaningFa: token.translationFa || undefined,
        meaningEn: token.translationEn || undefined,
      })),
      startMs: time.startMs,
      endMs: time.endMs,
    });
  }
  const words = new Map<string, ReelWord>();
  for (const word of draft.vocabulary) {
    words.set(word.lexemeId, {
      lexemeId: word.lexemeId,
      lemma: word.article ? `${word.article} ${word.lemma}` : word.lemma,
      translationFa: word.translationFa,
      translationEn: word.translationEn,
      ipa: word.ipa,
      partFa: word.partFa,
      partEn: word.partEn,
      example: word.example?.text,
    });
  }
  return {
    title: draft.title || detail.summary.title,
    artist: draft.artist ?? detail.summary.artist ?? "",
    durationMs,
    lines,
    totalLines: draft.lyrics.length,
    words,
    highlightIds: [...boldLexemes(draft)],
    targetLanguage: draft.targetLanguage,
    ...(draft.level ? { level: draft.level } : {}),
  };
}

/** ReeTalk dialogues: turns are the lines; learning words match the tokens they are heard in. */
function reetalkSource(detail: ProjectDetail, draft: ReetalkDraft, durationMs: number): ReelSource {
  const times = timedLines(
    detail,
    draft.turns.map((turn) => turn.id),
  );
  const byKey = new Map<string, string>();
  const words = new Map<string, ReelWord>();
  for (const word of draft.learning.words) {
    words.set(word.id, {
      lexemeId: word.id,
      lemma: word.text,
      translationFa: word.meaning.fa,
      translationEn: word.meaning.en,
      ipa: word.pronunciation.ipa || undefined,
      example: word.example.text,
    });
    byKey.set(surfaceKey(word.text), word.id);
  }
  const lines: ReelLine[] = [];
  for (const turn of draft.turns) {
    const time = times.get(turn.id);
    if (!time) continue;
    lines.push({
      id: turn.id,
      text: turn.text,
      translationFa: turn.translation.fa,
      translationEn: turn.translation.en,
      tokens: turn.tokens.map((token) => ({
        surface: token.surface,
        lexemeId: byKey.get(surfaceKey(token.surface)),
        meaningFa: token.gloss.fa || undefined,
        meaningEn: token.gloss.en || undefined,
      })),
      startMs: time.startMs,
      endMs: time.endMs,
    });
  }
  return {
    title: draft.title.fa || draft.title.en || detail.summary.title,
    artist: "",
    durationMs,
    lines,
    totalLines: draft.turns.length,
    words,
    highlightIds: [],
    targetLanguage: draft.targetLanguage,
    ...(draft.level ? { level: draft.level } : {}),
  };
}
