import type { GrammarItem, Note, Question, Sentence, Word } from "./types";
import type { ReeviewCard, ReeviewCensor, ReeviewCensorLogEntry, ReeviewCensorMode, ReeviewDraft, ReeviewLine } from "./reeview";

/**
 * ReeView censorship (Studio 1.0.56, docs/interop/REEVIEW_FA.md § سانسور).
 *
 * Some scenes break Iranian rules (clothing, alcohol, romance, …), so the
 * studio can take out a whole card, single sentences, or a part of the scene:
 *
 * - **card**: the card goes, with its clip, its timing marks and its reels.
 * - **sentence**: the line goes AND its sound and picture are cut out of the
 *   card's clip (a deleted sentence must never still play in the video).
 * - **scene**: a time range of the card is either cut out of the clip
 *   (`cut`; the sentences inside go with it) or its picture is covered
 *   (`blur` / `black`; the sound and the sentences stay).
 *
 * Everything that belonged to what was removed goes with it, so no dangling
 * reference or orphan content is left: the line's tokens, vocabulary only that
 * line had, grammar / notes / sentences & expressions / questions about it, examples quoting it
 * (replaced by a kept line of the same word where possible) and speakers no
 * line uses any more. Each step is logged in `draft.censorLog` (studio only;
 * never published) so later checks can find text that still quotes a removed
 * sentence (W11).
 *
 * Cut ranges are stored on the card in film time (`card.censor`); the clip is
 * cut without them, and published line times are clip times after the cuts
 * (`toClipMs`). Android needs no change: it plays a shorter clip.
 *
 * Pure (no Node, no DOM): shared by the main process, the renderer and tests.
 */

export interface Span {
  startMs: number;
  endMs: number;
}

export type CoverMode = Exclude<ReeviewCensorMode, "cut">;
export interface CoverSpan extends Span {
  mode: CoverMode;
}

export const CENSOR_LIMITS = {
  /** Shortest range worth storing. */
  minMs: 100,
  /** Ranges per card (schema maxItems). */
  perCard: 30,
  /** Log entries per film (schema maxItems). */
  log: 300,
  /** Room left between a cut and the kept sentence next to it. */
  marginMs: 200,
  /** Cut ranges closer than this are merged. */
  mergeGapMs: 80,
  /** A kept sentence may overlap a cut by this much (subtitle slop) before it is an error. */
  overlapSlackMs: 120,
} as const;

export const CENSOR_MODE_LABELS: Record<ReeviewCensorMode, { fa: string; en: string }> = {
  cut: { fa: "حذف از کلیپ", en: "Cut out of the clip" },
  blur: { fa: "تار کردن تصویر (صدا می‌ماند)", en: "Blur the picture (sound stays)" },
  black: { fa: "سیاه کردن تصویر (صدا می‌ماند)", en: "Black out the picture (sound stays)" },
};

/* ------------------------------------------------------------------------ */
/* Time                                                                      */
/* ------------------------------------------------------------------------ */

function clipToCard(card: Pick<ReeviewCard, "startMs" | "endMs">, span: Span): Span | null {
  const startMs = Math.max(card.startMs, Math.round(span.startMs));
  const endMs = Math.min(card.endMs, Math.round(span.endMs));
  return endMs - startMs >= 1 ? { startMs, endMs } : null;
}

function mergeSpans(spans: readonly Span[], gapMs = 0): Span[] {
  const sorted = spans.slice().sort((a, b) => a.startMs - b.startMs);
  const out: Span[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.startMs <= last.endMs + gapMs) last.endMs = Math.max(last.endMs, span.endMs);
    else out.push({ startMs: span.startMs, endMs: span.endMs });
  }
  return out;
}

/** The parts of the card cut out of its clip, in film time: merged, sorted, inside the card. */
export function censorCuts(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): Span[] {
  const spans = (card.censor ?? [])
    .filter((item) => item.mode === "cut")
    .map((item) => clipToCard(card, item))
    .filter((span): span is Span => !!span);
  return mergeSpans(spans);
}

/** The parts whose picture is covered, in film time, inside the card. */
export function censorCovers(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): CoverSpan[] {
  const out: CoverSpan[] = [];
  for (const item of card.censor ?? []) {
    if (item.mode === "cut") continue;
    const span = clipToCard(card, item);
    if (span) out.push({ ...span, mode: item.mode });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** True when the card has any censor range that reaches inside it. */
export function isCensored(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): boolean {
  return censorCuts(card).length > 0 || censorCovers(card).length > 0;
}

/** How long the clip is once the cuts are out. */
export function keptDurationMs(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): number {
  const removed = censorCuts(card).reduce((sum, span) => sum + (span.endMs - span.startMs), 0);
  return Math.max(0, card.endMs - card.startMs - removed);
}

/** Film time → time in the censored clip (a time inside a cut lands where the cut was). */
export function toClipMs(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">, filmMs: number): number {
  let removed = 0;
  for (const span of censorCuts(card)) {
    if (filmMs <= span.startMs) break;
    removed += Math.min(filmMs, span.endMs) - span.startMs;
  }
  return Math.max(0, Math.round(filmMs - card.startMs - removed));
}

/** Clip time (after the cuts) → film time. */
export function fromClipMs(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">, clipMs: number): number {
  let film = card.startMs + Math.max(0, clipMs);
  for (const span of censorCuts(card)) {
    if (film < span.startMs) break;
    film += span.endMs - span.startMs;
  }
  return Math.round(Math.min(film, card.endMs));
}

/**
 * What the cutters need, relative to the card start (the clip time before the
 * cuts): the kept segments, the covered parts, and the key a stored clip must
 * carry (a changed key makes the clip stale).
 */
export interface ClipCensorPlan {
  keep: Span[];
  covers: CoverSpan[];
  key: string;
}

export function clipCensorPlan(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): ClipCensorPlan {
  const length = card.endMs - card.startMs;
  const keep: Span[] = [];
  let at = 0;
  for (const span of censorCuts(card)) {
    const a = span.startMs - card.startMs;
    const b = span.endMs - card.startMs;
    if (a > at) keep.push({ startMs: at, endMs: a });
    at = Math.max(at, b);
  }
  if (length > at) keep.push({ startMs: at, endMs: length });
  const covers = censorCovers(card).map((span) => ({ mode: span.mode, startMs: span.startMs - card.startMs, endMs: span.endMs - card.startMs }));
  return { keep, covers, key: censorKey(card) };
}

/** "" for an uncensored card; else a stable signature of its effective ranges. */
export function censorKey(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">): string {
  const parts = [
    ...censorCuts(card).map((span) => `cut:${span.startMs}-${span.endMs}`),
    ...censorCovers(card).map((span) => `${span.mode}:${span.startMs}-${span.endMs}`),
  ];
  return parts.join("|");
}

/** True when the clip has nothing to do for this plan (one segment, the whole card, nothing covered). */
export function planIsPlain(plan: ClipCensorPlan, lengthMs: number): boolean {
  return plan.covers.length === 0 && plan.keep.length === 1 && plan.keep[0].startMs === 0 && plan.keep[0].endMs === lengthMs;
}

/** Pre-cut clip time (ms) → its time after the cuts, or null when it falls in a cut. */
export function planTime(plan: Pick<ClipCensorPlan, "keep">, ms: number): number | null {
  let before = 0;
  for (const span of plan.keep) {
    if (ms < span.startMs) return null;
    if (ms < span.endMs) return before + (ms - span.startMs);
    before += span.endMs - span.startMs;
  }
  return null;
}

/** The kept pieces of [startMs, endMs) (pre-cut clip time) with their time after the cuts. */
export function planPieces(plan: Pick<ClipCensorPlan, "keep">, startMs: number, endMs: number): { fromMs: number; toMs: number; outMs: number }[] {
  const out: { fromMs: number; toMs: number; outMs: number }[] = [];
  let before = 0;
  for (const span of plan.keep) {
    const from = Math.max(startMs, span.startMs);
    const to = Math.min(endMs, span.endMs);
    if (to > from) out.push({ fromMs: from, toMs: to, outMs: before + (from - span.startMs) });
    before += span.endMs - span.startMs;
  }
  return out;
}

/** The cover mode at a pre-cut clip time, if any. */
export function planCoverAt(plan: Pick<ClipCensorPlan, "covers">, ms: number): CoverMode | null {
  for (const span of plan.covers) if (ms >= span.startMs && ms < span.endMs) return span.mode;
  return null;
}

/**
 * The card as the app sees it: times in the censored clip (start 0, end = kept
 * length, lines moved by the cuts before them), no censor ranges. The
 * simulator and the reels use it with the cut clip.
 */
export function clipViewCard(card: ReeviewCard): ReeviewCard {
  const { censor: _censor, ...rest } = card;
  void _censor;
  const end = keptDurationMs(card);
  return {
    ...rest,
    startMs: 0,
    endMs: end,
    lines: card.lines.map((line) => {
      const startMs = Math.min(end, toClipMs(card, line.startMs));
      return { ...line, startMs, endMs: Math.max(startMs + 1, Math.min(end, toClipMs(card, line.endMs))) };
    }),
  };
}

/** Kept sentences that run into a cut (they would be heard half): [line id, overlap ms]. */
export function linesInCuts(card: ReeviewCard): { lineId: string; overlapMs: number }[] {
  const cuts = censorCuts(card);
  const out: { lineId: string; overlapMs: number }[] = [];
  for (const line of card.lines) {
    let overlap = 0;
    for (const span of cuts) overlap += Math.max(0, Math.min(line.endMs, span.endMs) - Math.max(line.startMs, span.startMs));
    if (overlap > CENSOR_LIMITS.overlapSlackMs) out.push({ lineId: line.id, overlapMs: overlap });
  }
  return out;
}

/* ------------------------------------------------------------------------ */
/* Text                                                                      */
/* ------------------------------------------------------------------------ */

/** Lower case, NFKC, punctuation out, single spaces: for "does this quote that sentence". */
export function plainText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")
    .trim();
}

function wordCount(plain: string): number {
  return plain ? plain.split(" ").length : 0;
}

/**
 * True when `text` quotes the removed sentence `removed` (or a stretch of at
 * least 3 words of it is the whole text): either contains the other.
 */
export function quotesSentence(text: string | undefined, removed: string): boolean {
  if (!text) return false;
  const a = plainText(text);
  const b = plainText(removed);
  if (!a || !b) return false;
  const shorter = a.length <= b.length ? a : b;
  if (wordCount(shorter) < 3) return a === b && wordCount(a) >= 2;
  return ` ${b} `.includes(` ${a} `) || ` ${a} `.includes(` ${b} `);
}

function containsWord(haystackPlain: string, word: string): boolean {
  const needle = plainText(word);
  if (!needle) return false;
  return ` ${haystackPlain} `.includes(` ${needle} `);
}

/* ------------------------------------------------------------------------ */
/* Cascade                                                                   */
/* ------------------------------------------------------------------------ */

export interface CensorRemoved {
  lines: number;
  vocabulary: number;
  grammar: number;
  sentences: number;
  notes: number;
  questions: number;
  speakers: number;
}

export const NO_REMOVED: CensorRemoved = { lines: 0, vocabulary: 0, grammar: 0, sentences: 0, notes: 0, questions: 0, speakers: 0 };

/** What one censor step did, for the confirm dialog and the log. */
export interface CensorReport {
  kind: "card" | "line" | "scene";
  mode?: ReeviewCensorMode;
  cardId: string;
  cardTitleFa: string;
  /** True when every sentence went, so the whole card was removed. */
  cardRemoved: boolean;
  removedLines: { id: string; text: string; translationFa: string }[];
  removed: CensorRemoved;
  /** Human labels of everything removed besides the sentences (vocabulary «lemma», grammar «title», …). */
  items: { fa: string; en: string }[];
  /** Examples that quoted a removed sentence and now quote a kept one. */
  examplesReplaced: number;
  /** Things the operator should read again (the card context may describe the removed scene, …). */
  reviewFa: string[];
  reviewEn: string[];
  /** Kept sentences that still overlap the cut (subtitles of two speakers over each other). */
  overlapping: string[];
  /** Range added to the card (film time), if any. */
  range?: Span;
}

interface PruneOutcome {
  card: ReeviewCard;
  removed: CensorRemoved;
  items: { fa: string; en: string }[];
  examplesReplaced: number;
}

function lineLexemes(lines: readonly ReeviewLine[]): Set<string> {
  const out = new Set<string>();
  for (const line of lines) for (const token of line.tokens ?? []) if (token.lexemeId) out.add(token.lexemeId);
  return out;
}

function questionTexts(question: Question): string[] {
  const out = [question.context, question.speech, question.promptFa, question.promptEn];
  if (question.type === "typing") out.push(...question.accepted);
  if (question.type === "order") out.push(question.chunks.map((chunk) => chunk.text).join(" "));
  if (question.type === "match") out.push(...question.pairs.map((pair) => pair.text));
  return out.filter((text): text is string => typeof text === "string");
}

/**
 * Removes `lineIds` from the card and everything that only existed for them.
 * References to kept lines are left as they are; renumbering is the caller's
 * job (renumberDraft rewrites them).
 */
export function pruneCardLines(card: ReeviewCard, lineIds: ReadonlySet<string>): PruneOutcome {
  const removedLines = card.lines.filter((line) => lineIds.has(line.id));
  const keptLines = card.lines.filter((line) => !lineIds.has(line.id));
  const removed: CensorRemoved = { ...NO_REMOVED, lines: removedLines.length };
  const items: { fa: string; en: string }[] = [];
  let examplesReplaced = 0;
  if (removedLines.length === 0) return { card, removed, items, examplesReplaced };

  const removedTexts = removedLines.map((line) => line.text);
  const quotesRemoved = (text: string | undefined): boolean => removedTexts.some((sentence) => quotesSentence(text, sentence));
  const keptLex = lineLexemes(keptLines);
  const removedLex = lineLexemes(removedLines);
  const keptPlain = plainText(keptLines.map((line) => line.text).join(" \n "));
  const removedPlain = plainText(removedLines.map((line) => line.text).join(" \n "));
  const isKeptLine = (id: string): boolean => keptLines.some((line) => line.id === id);
  const lineWith = (word: Word): ReeviewLine | undefined =>
    keptLines.find((line) => line.tokens?.some((token) => token.lexemeId === word.lexemeId)) ??
    keptLines.find((line) => containsWord(plainText(line.text), word.lemma));

  // Vocabulary: a word only the removed sentences had goes; a kept word whose example quotes one gets a kept line.
  const goneLexemes = new Set<string>();
  const vocabulary: Word[] = [];
  for (const word of card.vocabulary ?? []) {
    const inKept = keptLex.has(word.lexemeId) || containsWord(keptPlain, word.lemma);
    const inRemoved = removedLex.has(word.lexemeId) || containsWord(removedPlain, word.lemma);
    if (inRemoved && !inKept) {
      goneLexemes.add(word.lexemeId);
      removed.vocabulary += 1;
      items.push({ fa: `واژهٔ «${word.lemma}»`, en: `word "${word.lemma}"` });
      continue;
    }
    if (word.example && quotesRemoved(word.example.text)) {
      const line = lineWith(word);
      if (!line) {
        goneLexemes.add(word.lexemeId);
        removed.vocabulary += 1;
        items.push({ fa: `واژهٔ «${word.lemma}» (مثالش همان جمله بود)`, en: `word "${word.lemma}" (its example was that sentence)` });
        continue;
      }
      vocabulary.push({ ...word, example: { text: line.text, translationFa: line.translationFa, translationEn: line.translationEn } });
      examplesReplaced += 1;
      continue;
    }
    vocabulary.push(word);
  }

  // Grammar: about removed sentences only → goes; still about kept ones → keeps those (its example follows them).
  const grammar: GrammarItem[] = [];
  for (const item of card.grammar ?? []) {
    const had = item.lineIds ?? [];
    const kept = had.filter(isKeptLine);
    const lostAll = had.length > 0 && kept.length === 0;
    if (lostAll || (had.length === 0 && quotesRemoved(item.example?.text))) {
      removed.grammar += 1;
      items.push({ fa: `گرامر «${item.titleFa}»`, en: `grammar "${item.titleEn || item.titleFa}"` });
      continue;
    }
    let next: GrammarItem = had.length ? { ...item, lineIds: kept } : item;
    if (item.example && quotesRemoved(item.example.text)) {
      const line = keptLines.find((candidate) => kept.includes(candidate.id));
      if (line) {
        next = { ...next, example: { text: line.text, translationFa: line.translationFa, translationEn: line.translationEn } };
        examplesReplaced += 1;
      }
    }
    grammar.push(next);
  }

  const sentences: Sentence[] = [];
  for (const item of card.sentences ?? []) {
    const gone = item.lineId
      ? !isKeptLine(item.lineId)
      : removedTexts.some((sentence) => quotesSentence(item.text, sentence) || containsWord(plainText(sentence), item.text)) &&
        !containsWord(keptPlain, item.text);
    if (gone) {
      removed.sentences += 1;
      items.push({ fa: `جمله/اصطلاح «${item.text}»`, en: `sentence/expression "${item.text}"` });
    } else sentences.push(item);
  }

  const notes: Note[] = [];
  for (const note of card.notes ?? []) {
    // A note about lines goes with its last line; a note about the whole scene
    // (no lineIds) goes only when it quotes a removed sentence.
    const kept = note.lineIds ? note.lineIds.filter(isKeptLine) : null;
    const gone = kept ? kept.length === 0 : quotesRemoved(note.bodyEn) || quotesRemoved(note.bodyFa);
    if (gone) {
      removed.notes += 1;
      items.push({ fa: `نکتهٔ «${note.titleFa}»`, en: `note "${note.titleFa}"` });
    } else notes.push(kept && kept.length !== note.lineIds!.length ? { ...note, lineIds: kept } : note);
  }

  const questions: Question[] = [];
  for (const question of card.questions ?? []) {
    const aboutRemoved = question.lineId ? !isKeptLine(question.lineId) : false;
    const quoting = questionTexts(question).some(quotesRemoved);
    const lostWord = question.type === "match" && question.pairs.some((pair) => goneLexemes.has(pair.lexemeId));
    if (aboutRemoved || quoting || lostWord) {
      removed.questions += 1;
      items.push({ fa: `تمرین «${question.promptFa}»`, en: `question "${question.promptEn || question.promptFa}"` });
      continue;
    }
    if (question.relatedLexemeIds?.some((id) => goneLexemes.has(id))) {
      const related = question.relatedLexemeIds.filter((id) => !goneLexemes.has(id));
      const next = { ...question } as Question;
      if (related.length) next.relatedLexemeIds = related;
      else delete next.relatedLexemeIds;
      questions.push(next);
    } else questions.push(question);
  }

  return {
    card: { ...card, lines: keptLines, vocabulary, grammar, sentences, notes, questions },
    removed,
    items,
    examplesReplaced,
  };
}

/** Drops speakers no line of any card uses any more. */
export function pruneSpeakers(draft: ReeviewDraft): { draft: ReeviewDraft; removed: string[] } {
  const used = new Set(draft.cards.flatMap((card) => card.lines.map((line) => line.speakerId)));
  const removed = draft.speakers.filter((speaker) => !used.has(speaker.id)).map((speaker) => speaker.name);
  if (removed.length === 0 || used.size === 0) return { draft, removed: [] };
  return { draft: { ...draft, speakers: draft.speakers.filter((speaker) => used.has(speaker.id)) }, removed };
}

/* ------------------------------------------------------------------------ */
/* Steps                                                                     */
/* ------------------------------------------------------------------------ */

export interface CensorOptions {
  /** ISO time of the step (the log). */
  at: string;
  reasonFa?: string;
}

export interface CensorOutcome {
  /** The new draft, not yet renumbered (pass it to renumberDraft). */
  draft: ReeviewDraft;
  report: CensorReport;
}

function nextCensorId(card: ReeviewCard): string {
  const used = new Set((card.censor ?? []).map((item) => item.id));
  for (let n = 1; ; n += 1) if (!used.has(`z-${n}`)) return `z-${n}`;
}

function sanitizeReason(reason: string | undefined): string | undefined {
  const text = (reason ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  return text || undefined;
}

/** The part of the clip to cut for a removed sentence: the sentence and the pause around it, never into a kept one. */
export function cutRangeForLine(card: ReeviewCard, line: ReeviewLine, kept: readonly ReeviewLine[]): Span {
  const before = kept.filter((item) => item.endMs <= line.endMs && item.startMs < line.startMs).sort((a, b) => b.endMs - a.endMs)[0];
  const after = kept.filter((item) => item.startMs >= line.startMs && item.endMs > line.endMs).sort((a, b) => a.startMs - b.startMs)[0];
  const margin = (gap: number): number => Math.min(CENSOR_LIMITS.marginMs, Math.max(0, gap) / 2);
  let startMs = before ? Math.max(Math.min(line.startMs, before.endMs + margin(line.startMs - before.endMs)), before.endMs) : card.startMs;
  let endMs = after ? Math.min(Math.max(line.endMs, after.startMs - margin(after.startMs - line.endMs)), after.startMs) : card.endMs;
  startMs = Math.max(card.startMs, startMs);
  endMs = Math.min(card.endMs, endMs);
  if (endMs <= startMs) return { startMs: line.startMs, endMs: line.endMs };
  return { startMs, endMs };
}

function addRanges(card: ReeviewCard, ranges: readonly Span[], mode: ReeviewCensorMode, reasonFa?: string): ReeviewCard {
  const censor: ReeviewCensor[] = [...(card.censor ?? [])];
  for (const range of ranges) {
    const span = clipToCard(card, range);
    if (!span || span.endMs - span.startMs < CENSOR_LIMITS.minMs) continue;
    censor.push({ id: nextCensorId({ ...card, censor }), mode, startMs: span.startMs, endMs: span.endMs, ...(reasonFa ? { reasonFa } : {}) });
  }
  // Cut ranges that touch become one (fewer joins in the clip); covers stay as the operator drew them.
  const cuts = mergeSpans(
    censor.filter((item) => item.mode === "cut"),
    CENSOR_LIMITS.mergeGapMs,
  );
  const merged: ReeviewCensor[] = [];
  for (const span of cuts) {
    const parts = censor.filter((item) => item.mode === "cut" && item.startMs >= span.startMs && item.endMs <= span.endMs);
    const first = parts[0];
    const reasons = [...new Set(parts.map((item) => item.reasonFa).filter((text): text is string => !!text))].join("؛ ").slice(0, 200);
    merged.push({
      id: first?.id ?? nextCensorId({ ...card, censor }),
      mode: "cut",
      startMs: span.startMs,
      endMs: span.endMs,
      ...(reasons ? { reasonFa: reasons } : {}),
    });
  }
  const all = [...merged, ...censor.filter((item) => item.mode !== "cut")].sort((a, b) => a.startMs - b.startMs);
  if (all.length > CENSOR_LIMITS.perCard) throw new Error(`a card can have at most ${CENSOR_LIMITS.perCard} censored parts`);
  return { ...card, censor: all };
}

function logEntry(draft: ReeviewDraft, entry: ReeviewCensorLogEntry): ReeviewDraft {
  const log = [...(draft.censorLog ?? []), entry];
  return { ...draft, censorLog: log.slice(-CENSOR_LIMITS.log) };
}

function reviewNotes(card: ReeviewCard, removedTexts: readonly string[], kind: CensorReport["kind"]): { fa: string[]; en: string[] } {
  const fa: string[] = [];
  const en: string[] = [];
  if (kind !== "card") {
    fa.push("«زمینهٔ صحنه» و عنوان کارت را دوباره بخوانید؛ شاید هنوز صحنهٔ حذف‌شده را توصیف کنند.");
    en.push("Read the card's context and title again; they may still describe the removed part.");
  }
  if (removedTexts.some((text) => quotesSentence(card.contextEn, text))) {
    fa.push("متن انگلیسی زمینهٔ صحنه یک جملهٔ حذف‌شده را نقل می‌کند.");
    en.push("The English context quotes a removed sentence.");
  }
  return { fa, en };
}

function removedCount(a: CensorRemoved, b: Partial<CensorRemoved>): CensorRemoved {
  const out = { ...a };
  for (const key of Object.keys(b) as (keyof CensorRemoved)[]) out[key] += b[key] ?? 0;
  return out;
}

/** Removes a whole card (and its now unused speakers). */
export function censorCard(draft: ReeviewDraft, cardId: string, options: CensorOptions): CensorOutcome {
  const card = draft.cards.find((item) => item.id === cardId);
  if (!card) throw new Error(`unknown card ${cardId}`);
  if (draft.cards.length <= 1) throw new Error("the last card of a film cannot be removed / آخرین کارت فیلم حذف نمی‌شود");
  const reasonFa = sanitizeReason(options.reasonFa);
  const without = { ...draft, cards: draft.cards.filter((item) => item.id !== cardId) };
  const { draft: pruned, removed: speakers } = pruneSpeakers(without);
  const removed: CensorRemoved = {
    lines: card.lines.length,
    vocabulary: card.vocabulary.length,
    grammar: card.grammar.length,
    sentences: card.sentences.length,
    notes: card.notes.length,
    questions: card.questions.length,
    speakers: speakers.length,
  };
  const items = speakers.map((name) => ({ fa: `گوینده «${name}» (دیگر جمله‌ای ندارد)`, en: `speaker "${name}" (no sentence left)` }));
  const report: CensorReport = {
    kind: "card",
    cardId,
    cardTitleFa: card.titleFa,
    cardRemoved: true,
    removedLines: card.lines.map((line) => ({ id: line.id, text: line.text, translationFa: line.translationFa })),
    removed,
    items,
    examplesReplaced: 0,
    reviewFa: ["اگر خلاصهٔ فیلم به این صحنه اشاره می‌کند، آن را اصلاح کنید."],
    reviewEn: ["If the film summary mentions this scene, edit it."],
    overlapping: [],
  };
  const next = logEntry(pruned, {
    at: options.at,
    kind: "card",
    cardTitleFa: card.titleFa.slice(0, 256),
    startMs: card.startMs,
    endMs: card.endMs,
    texts: card.lines.map((line) => line.text.slice(0, 1000)).slice(0, 40),
    ...(reasonFa ? { reasonFa } : {}),
    removed,
  });
  return { draft: next, report };
}

/**
 * Removes sentences of a card: the text and everything about it, and (unless
 * `cutVideo` is false) their sound and picture from the clip. When no sentence
 * would be left, the whole card is removed instead.
 */
export function censorLines(draft: ReeviewDraft, cardId: string, lineIds: readonly string[], options: CensorOptions & { cutVideo?: boolean }): CensorOutcome {
  const card = draft.cards.find((item) => item.id === cardId);
  if (!card) throw new Error(`unknown card ${cardId}`);
  const ids = new Set(lineIds.filter((id) => card.lines.some((line) => line.id === id)));
  if (ids.size === 0) throw new Error("no sentence chosen");
  if (ids.size === card.lines.length) {
    const outcome = censorCard(draft, cardId, options);
    return { ...outcome, report: { ...outcome.report, kind: "line" } };
  }
  return removeLinesWithRange(draft, card, ids, null, "line", options.cutVideo !== false, options);
}

/**
 * Censors a part of the scene. `cut`: the range (widened to whole sentences)
 * leaves the clip and the sentences in it are removed. `blur` / `black`: the
 * picture of the range is covered in the clip; sound and sentences stay.
 */
export function censorScene(draft: ReeviewDraft, cardId: string, range: Span, mode: ReeviewCensorMode, options: CensorOptions): CensorOutcome {
  const card = draft.cards.find((item) => item.id === cardId);
  if (!card) throw new Error(`unknown card ${cardId}`);
  const span = clipToCard(card, { startMs: Math.min(range.startMs, range.endMs), endMs: Math.max(range.startMs, range.endMs) });
  if (!span || span.endMs - span.startMs < CENSOR_LIMITS.minMs)
    throw new Error("the part is outside the card or too short / بازه بیرون از کارت یا خیلی کوتاه است");
  const reasonFa = sanitizeReason(options.reasonFa);
  if (mode !== "cut") {
    const nextCard = addRanges(card, [span], mode, reasonFa);
    const report: CensorReport = {
      kind: "scene",
      mode,
      cardId,
      cardTitleFa: card.titleFa,
      cardRemoved: false,
      removedLines: [],
      removed: { ...NO_REMOVED },
      items: [],
      examplesReplaced: 0,
      reviewFa: [],
      reviewEn: [],
      overlapping: [],
      range: span,
    };
    const next = logEntry(
      { ...draft, cards: draft.cards.map((item) => (item.id === cardId ? nextCard : item)) },
      {
        at: options.at,
        kind: "scene",
        mode,
        cardTitleFa: card.titleFa.slice(0, 256),
        startMs: span.startMs,
        endMs: span.endMs,
        texts: [],
        ...(reasonFa ? { reasonFa } : {}),
        removed: { ...NO_REMOVED },
      },
    );
    return { draft: next, report };
  }
  const inside = new Set(
    card.lines
      .filter((line) => line.endMs > span.startMs + CENSOR_LIMITS.overlapSlackMs / 2 && line.startMs < span.endMs - CENSOR_LIMITS.overlapSlackMs / 2)
      .map((line) => line.id),
  );
  if (inside.size === card.lines.length) {
    const outcome = censorCard(draft, cardId, options);
    return { ...outcome, report: { ...outcome.report, kind: "scene", mode } };
  }
  return removeLinesWithRange(draft, card, inside, span, "scene", true, options);
}

function removeLinesWithRange(
  draft: ReeviewDraft,
  card: ReeviewCard,
  ids: ReadonlySet<string>,
  scene: Span | null,
  kind: "line" | "scene",
  cutVideo: boolean,
  options: CensorOptions,
): CensorOutcome {
  const reasonFa = sanitizeReason(options.reasonFa);
  const keptLines = card.lines.filter((line) => !ids.has(line.id));
  const removedLines = card.lines.filter((line) => ids.has(line.id));
  const ranges: Span[] = [];
  if (cutVideo) {
    for (const line of removedLines) ranges.push(cutRangeForLine(card, line, keptLines));
    if (scene) ranges.push(scene);
  }
  const pruned = pruneCardLines(card, ids);
  let nextCard = pruned.card;
  if (ranges.length) nextCard = addRanges(nextCard, ranges, "cut", reasonFa);
  const withCard = { ...draft, cards: draft.cards.map((item) => (item.id === card.id ? nextCard : item)) };
  const { draft: cleaned, removed: speakers } = pruneSpeakers(withCard);
  const removed = removedCount(pruned.removed, { speakers: speakers.length });
  const items = [...pruned.items, ...speakers.map((name) => ({ fa: `گوینده «${name}» (دیگر جمله‌ای ندارد)`, en: `speaker "${name}" (no sentence left)` }))];
  const review = reviewNotes(
    nextCard,
    removedLines.map((line) => line.text),
    kind,
  );
  const range = ranges.length ? mergeSpans(ranges.map((span) => clipToCard(card, span)).filter((span): span is Span => !!span)) : [];
  const overlapping = linesInCuts(nextCard).map((item) => item.lineId);
  if (overlapping.length) {
    review.fa.push(`جملهٔ ${overlapping.join("، ")} با بخش حذف‌شده هم‌پوشانی دارد؛ زمانش را در تایم‌لاین درست کنید یا آن را هم حذف کنید.`);
    review.en.push(`Sentence ${overlapping.join(", ")} overlaps the removed part; fix its time on the timeline or remove it too.`);
  }
  if (!cutVideo) {
    review.fa.push("صدا و تصویر این جمله در کلیپ می‌ماند (فقط متن حذف شد).");
    review.en.push("The sentence's sound and picture stay in the clip (only the text was removed).");
  }
  const report: CensorReport = {
    kind,
    ...(kind === "scene" ? { mode: "cut" as const } : {}),
    cardId: card.id,
    cardTitleFa: card.titleFa,
    cardRemoved: false,
    removedLines: removedLines.map((line) => ({ id: line.id, text: line.text, translationFa: line.translationFa })),
    removed,
    items,
    examplesReplaced: pruned.examplesReplaced,
    reviewFa: review.fa,
    reviewEn: review.en,
    overlapping,
    ...(range.length ? { range: { startMs: range[0].startMs, endMs: range[range.length - 1].endMs } } : {}),
  };
  const logged = logEntry(cleaned, {
    at: options.at,
    kind,
    ...(kind === "scene" ? { mode: "cut" as const } : {}),
    cardTitleFa: card.titleFa.slice(0, 256),
    startMs: scene?.startMs ?? Math.min(...removedLines.map((line) => line.startMs)),
    endMs: scene?.endMs ?? Math.max(...removedLines.map((line) => line.endMs)),
    texts: removedLines.map((line) => line.text.slice(0, 1000)).slice(0, 40),
    ...(reasonFa ? { reasonFa } : {}),
    removed,
  });
  return { draft: logged, report };
}

/** Content-only removal (the editor's «حذف جمله»): the same cascade, no cut, no log. */
export function pruneLines(draft: ReeviewDraft, cardId: string, lineIds: readonly string[]): ReeviewDraft {
  const card = draft.cards.find((item) => item.id === cardId);
  if (!card) return draft;
  const pruned = pruneCardLines(card, new Set(lineIds));
  return pruneSpeakers({ ...draft, cards: draft.cards.map((item) => (item.id === cardId ? pruned.card : item)) }).draft;
}

/** Takes a censored part off the card again (its removed sentences do not come back; use undo for that). */
export function uncensor(draft: ReeviewDraft, cardId: string, censorId: string): ReeviewDraft {
  return {
    ...draft,
    cards: draft.cards.map((card) => {
      if (card.id !== cardId || !card.censor) return card;
      const censor = card.censor.filter((item) => item.id !== censorId);
      if (censor.length === card.censor.length) return card;
      if (censor.length) return { ...card, censor };
      const { censor: _gone, ...rest } = card;
      void _gone;
      return rest;
    }),
  };
}

/** Removed sentence texts of the film (for the W11 check). */
export function censoredTexts(draft: Pick<ReeviewDraft, "censorLog">): string[] {
  return (draft.censorLog ?? []).flatMap((entry) => entry.texts ?? []);
}

/** Moves a card's censor ranges with a card moved by `deltaMs` (timeline nudge / drag). */
export function shiftCensor(censor: readonly ReeviewCensor[] | undefined, deltaMs: number): ReeviewCensor[] | undefined {
  if (!censor) return undefined;
  return censor.map((item) => ({ ...item, startMs: Math.max(0, Math.round(item.startMs + deltaMs)), endMs: Math.max(0, Math.round(item.endMs + deltaMs)) }));
}

/** Censor ranges of a card re-timed from `before` to `after` (offset / speed fit): proportional inside the card. */
export function remapCensor(censor: readonly ReeviewCensor[] | undefined, before: Span, after: Span): ReeviewCensor[] | undefined {
  if (!censor) return undefined;
  const scale = before.endMs > before.startMs ? (after.endMs - after.startMs) / (before.endMs - before.startMs) : 1;
  const map = (ms: number): number => Math.max(0, Math.round(after.startMs + (ms - before.startMs) * scale));
  return censor.map((item) => ({ ...item, startMs: map(item.startMs), endMs: map(item.endMs) }));
}
