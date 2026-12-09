import type { DraftContent, Token } from "./types";
import { surfaceKey } from "./highlights";

/**
 * Song words in the story (1.0.30). The story of a song is written from the
 * song's own words; a story word that is *borrowed from the lyrics* is drawn
 * **bold** so the learner recognises it.
 *
 * Rule (shared by the studio, the content agent and Android):
 *   a story token is "from the song" ⇔ it carries a `lexemeId` AND that lexeme
 *   is linked from at least one lyric token on a song-language line.
 *
 * The draft already allows `lexemeId` on story tokens; the published lesson
 * gains `story.pages[].lines[].words[].lexemeId` (contracts/lesson-story-words.fragment.json),
 * written only for song words and only when Settings → Output → "Song words in
 * the story" is on. Android then simply bolds every story word with a lexemeId.
 */
type LyricSource = Pick<DraftContent, "targetLanguage" | "lyrics">;
type StorySource = LyricSource & Pick<DraftContent, "story">;

/** Lexemes heard in the song: linked from a token on a song-language lyric line. */
export function songLexemes(content: LyricSource): Set<string> {
  const heard = new Set<string>();
  for (const line of content.lyrics) {
    if (line.language && line.language !== content.targetLanguage) continue;
    for (const token of line.tokens) if (token.lexemeId) heard.add(token.lexemeId);
  }
  return heard;
}

export function isSongWord(heard: ReadonlySet<string>, token: { lexemeId?: string }): boolean {
  return !!token.lexemeId && heard.has(token.lexemeId);
}

export interface StorySegment {
  text: string;
  /** Borrowed from the song lyrics: drawn bold. */
  bold: boolean;
  lexemeId?: string;
}

/**
 * Split a story line's text into plain and bold runs by walking the tokens in
 * order (each surface is searched from the end of the previous match, case
 * sensitive first, then case-insensitive). A token that cannot be found is
 * skipped and never bold; the text itself is never altered. Android implements
 * exactly this walk over `words[]` for the text-only reading modes.
 */
export function storySegments(text: string, tokens: readonly { surface: string; lexemeId?: string }[], heard: ReadonlySet<string>): StorySegment[] {
  const segments: StorySegment[] = [];
  let cursor = 0;
  const push = (piece: string, bold: boolean, lexemeId?: string): void => {
    if (!piece) return;
    const last = segments[segments.length - 1];
    if (last && !last.bold && !bold) last.text += piece;
    else segments.push(bold ? { text: piece, bold, lexemeId } : { text: piece, bold });
  };
  for (const token of tokens) {
    const surface = token.surface;
    if (!surface) continue;
    let at = text.indexOf(surface, cursor);
    if (at < 0) at = indexOfIgnoreCase(text, surface, cursor);
    if (at < 0) continue;
    push(text.slice(cursor, at), false);
    const bold = isSongWord(heard, token);
    push(text.slice(at, at + surface.length), bold, bold ? token.lexemeId : undefined);
    cursor = at + surface.length;
  }
  push(text.slice(cursor), false);
  return segments;
}

/**
 * Char-by-char case-insensitive search (like Kotlin's `indexOf(ignoreCase = true)`),
 * so the match always has exactly `surface.length` characters of `text`.
 */
function indexOfIgnoreCase(text: string, surface: string, from: number): number {
  const same = (a: string, b: string): boolean => a === b || a.toUpperCase() === b.toUpperCase() || a.toLowerCase() === b.toLowerCase();
  for (let at = from; at + surface.length <= text.length; at += 1) {
    let index = 0;
    while (index < surface.length && same(text[at + index], surface[index])) index += 1;
    if (index === surface.length) return at;
  }
  return -1;
}

export interface StoryLineRef {
  pageIndex: number;
  lineIndex: number;
  lineId: string;
}

export interface StoryWordGap extends StoryLineRef {
  tokenIndex: number;
  surface: string;
  /** The song word this token most likely is. */
  lexemeId: string;
}

export interface StoryWordProblem extends StoryLineRef {
  tokenIndex: number;
  surface: string;
  lexemeId: string;
  reason: "unknown" | "not-in-song";
}

function eachStoryToken(content: StorySource, visit: (ref: StoryLineRef, token: Token, tokenIndex: number) => void): void {
  (content.story?.pages ?? []).forEach((page, pageIndex) => {
    // Defensive: a published lesson may hold prose pages (strings) or lines with `words` only.
    const lines = page && typeof page === "object" && Array.isArray(page.lines) ? page.lines : [];
    lines.forEach((line, lineIndex) => {
      if (!Array.isArray(line?.tokens)) return;
      (line.tokens ?? []).forEach((token, tokenIndex) => visit({ pageIndex, lineIndex, lineId: line.id }, token, tokenIndex));
    });
  });
}

/**
 * Story tokens that look like a song word but carry no lexemeId: the surface
 * equals a song-language lyric surface that is linked to a lexeme. Only exact
 * forms are found; inflected forms are the content agent's job.
 */
export function storyWordGaps(content: StorySource): StoryWordGap[] {
  const bySurface = new Map<string, string>();
  for (const line of content.lyrics) {
    if (line.language && line.language !== content.targetLanguage) continue;
    for (const token of line.tokens) {
      const key = surfaceKey(token.surface);
      if (token.lexemeId && key && !bySurface.has(key)) bySurface.set(key, token.lexemeId);
    }
  }
  const gaps: StoryWordGap[] = [];
  eachStoryToken(content, (ref, token, tokenIndex) => {
    if (token.lexemeId) return;
    const lexemeId = bySurface.get(surfaceKey(token.surface));
    if (lexemeId) gaps.push({ ...ref, tokenIndex, surface: token.surface, lexemeId });
  });
  return gaps;
}

/** Story links that cannot be published as song words (unknown card, or never heard in the lyrics). */
export function storyWordProblems(content: StorySource & Pick<DraftContent, "vocabulary">): StoryWordProblem[] {
  const known = new Set(content.vocabulary.map((word) => word.lexemeId));
  const heard = songLexemes(content);
  const problems: StoryWordProblem[] = [];
  eachStoryToken(content, (ref, token, tokenIndex) => {
    if (!token.lexemeId) return;
    if (!known.has(token.lexemeId)) problems.push({ ...ref, tokenIndex, surface: token.surface, lexemeId: token.lexemeId, reason: "unknown" });
    else if (!heard.has(token.lexemeId)) problems.push({ ...ref, tokenIndex, surface: token.surface, lexemeId: token.lexemeId, reason: "not-in-song" });
  });
  return problems;
}

export interface StoryWordStats {
  /** Story tokens drawn bold. */
  boldTokens: number;
  /** Distinct song lexemes used in the story. */
  usedLexemes: number;
  /** Distinct lexemes heard in the song. */
  songLexemes: number;
}

export function storyWordStats(content: StorySource): StoryWordStats {
  const heard = songLexemes(content);
  const used = new Set<string>();
  let boldTokens = 0;
  eachStoryToken(content, (_ref, token) => {
    if (isSongWord(heard, token)) {
      boldTokens += 1;
      used.add(token.lexemeId as string);
    }
  });
  return { boldTokens, usedLexemes: used.size, songLexemes: heard.size };
}

/**
 * Song-word tokens the text walk cannot find in their line (surface not in the
 * text, or out of order). They are linked but can never be drawn bold in the
 * text-only reading modes, so the content must fix the surface.
 */
export function storyWordMisses(content: StorySource): (StoryLineRef & { tokenIndex: number; surface: string; lexemeId: string })[] {
  const heard = songLexemes(content);
  const misses: (StoryLineRef & { tokenIndex: number; surface: string; lexemeId: string })[] = [];
  (content.story?.pages ?? []).forEach((page, pageIndex) => {
    const lines = page && typeof page === "object" && Array.isArray(page.lines) ? page.lines : [];
    lines.forEach((line, lineIndex) => {
      if (!Array.isArray(line?.tokens) || typeof line.text !== "string") return;
      let cursor = 0;
      line.tokens.forEach((token, tokenIndex) => {
        if (!token.surface) return;
        let at = line.text.indexOf(token.surface, cursor);
        if (at < 0) at = indexOfIgnoreCase(line.text, token.surface, cursor);
        if (at >= 0) {
          cursor = at + token.surface.length;
          return;
        }
        if (isSongWord(heard, token)) misses.push({ pageIndex, lineIndex, lineId: line.id, tokenIndex, surface: token.surface, lexemeId: token.lexemeId as string });
      });
    });
  });
  return misses;
}
