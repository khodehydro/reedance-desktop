import type { DraftContent, HighlightReason, LessonHighlights } from "./types";

/**
 * `highlights` (1.0.26): the ordered "most important" selection of a song —
 * what a learner with little energy should read first. Pure helpers shared by
 * the editor (renderer), the exporter and the offline draft validator.
 *
 * Contract: contracts/lesson-highlights.fragment.json. Every entry points at
 * an item that already exists in the same song; nothing is duplicated.
 */
export type HighlightKind = "vocabulary" | "grammar" | "idioms" | "sentences";

export const HIGHLIGHT_KINDS: readonly HighlightKind[] = ["vocabulary", "grammar", "idioms", "sentences"];

/** Name of the reference field inside an entry of each list. */
export const HIGHLIGHT_REF = {
  vocabulary: "lexemeId",
  grammar: "grammarId",
  idioms: "idiomId",
  sentences: "sentenceId",
} as const satisfies Record<HighlightKind, string>;

/**
 * `max` is the hard contract limit (maxItems in the fragment); `recommended`
 * is the editorial range the studio and the content agent aim for.
 */
export const HIGHLIGHT_LIMITS: Record<HighlightKind, { max: number; recommended: readonly [number, number] }> = {
  vocabulary: { max: 12, recommended: [5, 10] },
  grammar: { max: 5, recommended: [1, 3] },
  idioms: { max: 5, recommended: [0, 3] },
  sentences: { max: 5, recommended: [0, 3] },
};

export type HighlightEntry = HighlightReason & Partial<Record<(typeof HIGHLIGHT_REF)[HighlightKind], string>>;

type WithHighlights = { highlights?: LessonHighlights };
type ItemSource = Pick<DraftContent, "vocabulary" | "grammar" | "idioms" | "sentences">;

function entries(target: WithHighlights, kind: HighlightKind): HighlightEntry[] {
  return ((target.highlights?.[kind] as HighlightEntry[] | undefined) ?? []);
}

export function highlightRef(kind: HighlightKind, entry: HighlightEntry): string {
  return entry[HIGHLIGHT_REF[kind]] ?? "";
}

/** Referenced ids of one list, in the recommended learning order. */
export function highlightIds(target: WithHighlights, kind: HighlightKind): string[] {
  return entries(target, kind).map((entry) => highlightRef(kind, entry));
}

/** 1-based position of an item in its list, 0 when it is not highlighted. */
export function highlightPosition(target: WithHighlights, kind: HighlightKind, id: string): number {
  return highlightIds(target, kind).indexOf(id) + 1;
}

/** Ids of the items a list may point at (vocabulary → lexemeId, others → id). */
export function itemIds(content: ItemSource, kind: HighlightKind): string[] {
  if (kind === "vocabulary") return content.vocabulary.map((word) => word.lexemeId);
  return content[kind].map((item) => item.id);
}

export function highlightCount(target: WithHighlights): number {
  return HIGHLIGHT_KINDS.reduce((sum, kind) => sum + entries(target, kind).length, 0);
}

/** Write a list back, dropping it (and the whole object) once empty. */
function store(target: WithHighlights, kind: HighlightKind, list: HighlightEntry[]): void {
  const next: LessonHighlights = { ...(target.highlights ?? {}) };
  if (list.length) (next as Record<HighlightKind, HighlightEntry[]>)[kind] = list;
  else delete next[kind];
  if (HIGHLIGHT_KINDS.some((key) => (next[key]?.length ?? 0) > 0)) target.highlights = next;
  else delete target.highlights;
}

/**
 * Add the item at the end of its list, or remove it when already there.
 * "full" means the contract limit is reached and nothing changed.
 */
export function toggleHighlight(target: WithHighlights, kind: HighlightKind, id: string): "added" | "removed" | "full" {
  const list = entries(target, kind);
  if (list.some((entry) => highlightRef(kind, entry) === id)) {
    store(target, kind, list.filter((entry) => highlightRef(kind, entry) !== id));
    return "removed";
  }
  if (list.length >= HIGHLIGHT_LIMITS[kind].max) return "full";
  store(target, kind, [...list, { [HIGHLIGHT_REF[kind]]: id }]);
  return "added";
}

export function removeHighlightRef(target: WithHighlights, kind: HighlightKind, id: string): void {
  const list = entries(target, kind);
  if (list.some((entry) => highlightRef(kind, entry) === id)) {
    store(target, kind, list.filter((entry) => highlightRef(kind, entry) !== id));
  }
}

/** Move an entry up (-1) or down (+1) in its list. */
export function moveHighlight(target: WithHighlights, kind: HighlightKind, id: string, delta: -1 | 1): void {
  const list = [...entries(target, kind)];
  const index = list.findIndex((entry) => highlightRef(kind, entry) === id);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return;
  [list[index], list[to]] = [list[to], list[index]];
  store(target, kind, list);
}

/** Keep the reference when the item's id is edited (word lexemeId, card id…). */
export function renameHighlightRef(target: WithHighlights, kind: HighlightKind, from: string, to: string): void {
  if (from === to) return;
  const list = entries(target, kind);
  if (!list.some((entry) => highlightRef(kind, entry) === from)) return;
  store(
    target,
    kind,
    list.map((entry) => (highlightRef(kind, entry) === from ? { ...entry, [HIGHLIGHT_REF[kind]]: to } : entry)),
  );
}

/** Set or clear a reason; an empty (whitespace-only) value removes the key. */
export function setHighlightReason(target: WithHighlights, kind: HighlightKind, id: string, patch: HighlightReason): void {
  const list = entries(target, kind).map((entry) => {
    if (highlightRef(kind, entry) !== id) return entry;
    const next: HighlightEntry = { ...entry };
    for (const key of ["reasonFa", "reasonEn"] as const) {
      if (!(key in patch)) continue;
      const value = patch[key];
      if (value && value.trim()) next[key] = value;
      else delete next[key];
    }
    return next;
  });
  store(target, kind, list);
}

/** Drop entries whose item no longer exists (e.g. after a draft replacement). */
export function pruneHighlights(content: ItemSource & WithHighlights): number {
  let removed = 0;
  for (const kind of HIGHLIGHT_KINDS) {
    const known = new Set(itemIds(content, kind));
    const list = entries(content, kind);
    const kept = list.filter((entry) => known.has(highlightRef(kind, entry)));
    removed += list.length - kept.length;
    if (kept.length !== list.length) store(content, kind, kept);
  }
  return removed;
}

/**
 * Published form: lists in order, reasons trimmed, empty lists and empty
 * reasons dropped; `undefined` when nothing is left.
 */
export function compactHighlights(highlights: LessonHighlights | undefined): LessonHighlights | undefined {
  if (!highlights) return undefined;
  const out: LessonHighlights = {};
  for (const kind of HIGHLIGHT_KINDS) {
    const list = ((highlights[kind] as HighlightEntry[] | undefined) ?? []).map((entry) => {
      const ref = HIGHLIGHT_REF[kind];
      const next: HighlightEntry = { [ref]: entry[ref] };
      const fa = entry.reasonFa?.trim();
      const en = entry.reasonEn?.trim();
      if (fa) next.reasonFa = fa;
      if (en) next.reasonEn = en;
      return next;
    });
    if (list.length) (out as Record<HighlightKind, HighlightEntry[]>)[kind] = list;
  }
  return HIGHLIGHT_KINDS.some((kind) => (out[kind]?.length ?? 0) > 0) ? out : undefined;
}

/**
 * Keep the selection consistent after an item edit in the editor: a changed
 * id is followed (`after` = new id), a removed item (`after` = null) leaves
 * the list — unless another item still carries the same id.
 */
export function followItemEdit(
  content: ItemSource & WithHighlights,
  kind: HighlightKind,
  before: string,
  after: string | null,
): void {
  if (after === before) return;
  const stillThere = itemIds(content, kind).includes(before);
  if (after === null) {
    if (!stillThere) removeHighlightRef(content, kind, before);
    return;
  }
  if (!stillThere) renameHighlightRef(content, kind, before, after);
}

/* ------------------------- bold key words in the lyrics ------------------------- */

/**
 * Bold key words in the lyrics (1.0.29). No new field: a lyric token is shown
 * **bold** when its `lexemeId` is in `highlights.vocabulary` and its line is in
 * the song language. Every occurrence is bold (choruses included), inflected
 * forms too, as long as the token carries the lexemeId. Derived, so packs that
 * already carry highlights render bold on Android without a re-export.
 */
type LyricSource = Pick<DraftContent, "targetLanguage" | "lyrics"> & WithHighlights;

export function boldLexemes(content: WithHighlights): Set<string> {
  return new Set(highlightIds(content, "vocabulary").filter(Boolean));
}

/** True when this token of this line is drawn bold. */
export function isBoldToken(
  bold: ReadonlySet<string>,
  targetLanguage: string,
  line: { language?: string },
  token: { lexemeId?: string },
): boolean {
  if (!token.lexemeId || !bold.has(token.lexemeId)) return false;
  return !line.language || line.language === targetLanguage;
}

/** Comparable form of a token surface: case-folded, without surrounding punctuation. */
export function surfaceKey(surface: string): string {
  return surface
    .normalize("NFC")
    .toLocaleLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

export interface BoldGap {
  lineId: string;
  lineIndex: number;
  tokenIndex: number;
  surface: string;
  /** The key word this occurrence most likely is. */
  lexemeId: string;
}

/**
 * Occurrences of a key word that will NOT be bold: a song-language token with
 * no lexemeId whose surface equals a surface already linked to a highlighted
 * word elsewhere in the lyrics (typically the second chorus).
 */
export function boldGaps(content: LyricSource): BoldGap[] {
  const bold = boldLexemes(content);
  if (!bold.size) return [];
  const linked = new Map<string, string>();
  for (const line of content.lyrics) {
    for (const token of line.tokens) {
      if (isBoldToken(bold, content.targetLanguage, line, token)) {
        const key = surfaceKey(token.surface);
        if (key && !linked.has(key)) linked.set(key, token.lexemeId as string);
      }
    }
  }
  const gaps: BoldGap[] = [];
  content.lyrics.forEach((line, lineIndex) => {
    if (line.language && line.language !== content.targetLanguage) return;
    line.tokens.forEach((token, tokenIndex) => {
      if (token.lexemeId) return;
      const lexemeId = linked.get(surfaceKey(token.surface));
      if (lexemeId) gaps.push({ lineId: line.id, lineIndex, tokenIndex, surface: token.surface, lexemeId });
    });
  });
  return gaps;
}

/** How many lyric tokens are drawn bold for each highlighted word. */
export function boldCounts(content: LyricSource): Map<string, number> {
  const bold = boldLexemes(content);
  const counts = new Map<string, number>();
  for (const line of content.lyrics) {
    for (const token of line.tokens) {
      if (isBoldToken(bold, content.targetLanguage, line, token)) {
        counts.set(token.lexemeId as string, (counts.get(token.lexemeId as string) ?? 0) + 1);
      }
    }
  }
  return counts;
}
