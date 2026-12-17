import type { GrammarItem, Issue, Level, Phrase, Question, TargetLanguage, Token, Word } from "./types";
import type { ReeviewEngine } from "./reeviewMedia";
import type { ContentAccess, ContentAccessTier } from "./access";
import { censorKey, censoredTexts, isCensored, keptDurationMs, linesInCuts, quotesSentence, remapCensor, shiftCensor, toClipMs } from "./reeviewCensor";

/**
 * ReeView: language learning with films and animations (Studio 1.0.50,
 * docs/interop/REEVIEW_FA.md, contracts/reeview.schema.json).
 *
 * One JSON per film or episode. The content agent reads the original-language
 * subtitle, picks 5–35 self-contained scenes (cards, the count follows the
 * film length: reeviewCardTarget) of 2–5 sentences each and writes every card
 * and line time from the subtitle into the JSON. The studio imports that JSON
 * and the video, lets the operator fix the times on a timeline (the subtitle
 * may belong to another release), cuts one MP4 per card and publishes
 * reeview.json with clip-relative line times.
 *
 * Everything here is pure (no Node, no DOM) so the rules and the timing math
 * are shared by the main process, the renderer, the validator CLI and tests.
 */

export type ReeviewWorkKind = "movie" | "animation" | "series";
export type ReeviewNoteKind = "colloquial" | "pronunciation" | "listening" | "culture" | "humor" | "usage" | "mistake";

export const REEVIEW_NOTE_KINDS: readonly ReeviewNoteKind[] = ["colloquial", "pronunciation", "listening", "culture", "humor", "usage", "mistake"];

export const REEVIEW_NOTE_LABELS: Record<ReeviewNoteKind, { fa: string; en: string }> = {
  colloquial: { fa: "محاوره و شکسته", en: "Colloquial" },
  pronunciation: { fa: "تلفظ", en: "Pronunciation" },
  listening: { fa: "شنیدن (وصل‌گویی، حذف)", en: "Listening" },
  culture: { fa: "نکتهٔ فرهنگی", en: "Culture" },
  humor: { fa: "شوخی و طعنه", en: "Humor" },
  usage: { fa: "کاربرد واقعی", en: "Usage" },
  mistake: { fa: "اشتباه رایج فارسی‌زبان‌ها", en: "Common mistake" },
};

export interface ReeviewSpeaker {
  id: string;
  name: string;
  nameFa?: string;
  gender?: "male" | "female" | "unknown";
}

export interface ReeviewLine {
  id: string;
  speakerId: string;
  startMs: number;
  endMs: number;
  text: string;
  subtitleText?: string;
  translationFa: string;
  translationEn: string;
  tokens: Token[];
  noteFa?: string;
}

export interface ReeviewNote {
  id: string;
  kind: ReeviewNoteKind;
  titleFa: string;
  bodyFa: string;
  bodyEn?: string;
  lineIds: string[];
}

/**
 * A censored part of a card (Studio 1.0.56, src/shared/reeviewCensor.ts), in
 * film time. `cut` leaves the clip; `blur` / `black` cover the picture while
 * the sound stays. Studio only: never published (the clip is cut with it).
 */
export type ReeviewCensorMode = "cut" | "blur" | "black";

export interface ReeviewCensor {
  id: string;
  mode: ReeviewCensorMode;
  startMs: number;
  endMs: number;
  reasonFa?: string;
}

/** One censor step (card, sentence or scene), kept in the draft so later checks find text quoting what went. */
export interface ReeviewCensorLogEntry {
  at: string;
  kind: "card" | "line" | "scene";
  mode?: ReeviewCensorMode;
  cardTitleFa: string;
  startMs: number;
  endMs: number;
  /** The removed sentences (target language). */
  texts: string[];
  reasonFa?: string;
  removed: { lines: number; vocabulary: number; grammar: number; idioms: number; notes: number; questions: number; speakers: number };
}

export interface ReeviewCard {
  id: string;
  titleFa: string;
  titleEn: string;
  contextFa: string;
  contextEn?: string;
  startMs: number;
  endMs: number;
  lines: ReeviewLine[];
  vocabulary: Word[];
  grammar: GrammarItem[];
  idioms: Phrase[];
  notes: ReeviewNote[];
  questions: Question[];
  /** Censored parts (studio only, 1.0.56). */
  censor?: ReeviewCensor[];
}

export interface ReeviewSubtitle {
  fileName: string;
  cueCount: number;
  firstCueStartMs?: number;
  lastCueEndMs: number;
  frameRate?: number;
  kind?: "regular" | "sdh" | "transcript";
}

export interface ReeviewWork {
  kind: ReeviewWorkKind;
  originalTitle: string;
  year?: number;
  season?: number;
  episode?: number;
  studio?: string;
}

interface ReeviewCommon {
  movieId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  level: Level;
  title: { fa: string; en: string };
  work: ReeviewWork;
  summaryFa: string;
  summaryEn?: string;
  speakers: ReeviewSpeaker[];
}

/** The content agent's JSON (`*.reeview.json`); the studio edits the same shape. */
export interface ReeviewDraft extends ReeviewCommon {
  draftSchemaVersion: 1;
  contentType: "reeview";
  subtitle: ReeviewSubtitle;
  createdAt?: string;
  generator?: string;
  cards: ReeviewCard[];
  /** What was censored, step by step (studio only, 1.0.56). */
  censorLog?: ReeviewCensorLogEntry[];
}

export interface ReeviewClipMeta {
  path: string;
  mimeType: "video/mp4";
  durationMs: number;
  sha256: string;
  width: number;
  height: number;
  sourceStartMs: number;
  sourceEndMs: number;
}

export type PublishedReeviewCard = Omit<ReeviewCard, "censor"> & { clip: ReeviewClipMeta };

/** `reeview.json` in the pack. Line times are relative to the start of the card's clip. */
export interface PublishedReeview extends ReeviewCommon {
  contentType: "reeview";
  schemaVersion: 1;
  contentVersionCode: number;
  /** Free / premium (1.0.59), same block as lesson.json; every pack carries it (1.0.62). */
  access: ContentAccess;
  cards: PublishedReeviewCard[];
}

export function isReeviewDraft(value: unknown): value is ReeviewDraft {
  return !!value && typeof value === "object" && (value as { contentType?: unknown }).contentType === "reeview";
}

/* ------------------------------------------------------------------------ */
/* Targets                                                                   */
/* ------------------------------------------------------------------------ */

export const REEVIEW_TARGET = {
  /** 5–35 cards per film (R17); the expected count follows the film length (reeviewCardTarget, W1). */
  cardsMin: 5,
  cardsMax: 35,
  /** One card per this much film, e.g. 61 min → 24 cards. */
  msPerCard: 150_000,
  /** A card is a short exchange of 6–35 s (hard limits 3–60 s). */
  cardLowMs: 6_000,
  cardHighMs: 35_000,
  cardMinMs: 3_000,
  cardMaxMs: 60_000,
  /** Every card has 2–5 sentences (R18). */
  linesMin: 2,
  linesMax: 5,
  /** One line is one sentence; two short ones of the same speaker at most (W3). */
  lineSentencesMax: 2,
  lineMinMs: 300,
  lineMaxMs: 20_000,
  /** Room left in the clip before the first and after the last line. */
  padLowMs: 200,
  padHighMs: 3_000,
  /** A pause inside a card longer than this is flagged. */
  gapHighMs: 5_000,
} as const;

/**
 * The card count the content agent aims for: one card per 2.5 minutes of film,
 * never below 5 or above 35 (12 min → 5, 22 min → 9, 61 min → 24, 90 min → 35).
 */
export function reeviewCardTarget(filmMs: number): number {
  if (!(filmMs > 0)) return REEVIEW_TARGET.cardsMin;
  return Math.min(REEVIEW_TARGET.cardsMax, Math.max(REEVIEW_TARGET.cardsMin, Math.round(filmMs / REEVIEW_TARGET.msPerCard)));
}

/** Sentences in a line: runs of text closed by . ! ? or … (a trailing fragment counts as one). */
export function sentenceCount(text: string): number {
  const parts = text
    .replace(/\b(?:Mr|Mrs|Ms|Dr|St|Sr|Jr|vs|etc)\./gi, (match) => match.slice(0, -1))
    .split(/(?<=[.!?…])\s+(?=["“'‘(¿¡]?[\p{Lu}\p{Lo}])/u)
    .map((part) => part.trim())
    .filter((part) => /[\p{L}\p{N}]/u.test(part));
  return Math.max(1, parts.length);
}

/* ------------------------------------------------------------------------ */
/* Time                                                                      */
/* ------------------------------------------------------------------------ */

/** `1:02:03.450` (hours only when needed). */
export function formatTimecode(ms: number): string {
  const sign = ms < 0 ? "-" : "";
  const total = Math.abs(Math.round(ms));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  const mmss = `${String(minutes).padStart(hours ? 2 : 1, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  return `${sign}${hours ? `${hours}:` : ""}${mmss}`;
}

/** Parses `1:02:03.450`, `02:03,450` (SRT), `123.45` (seconds) or `-0.5`. Null when unreadable. */
export function parseTimecode(text: string): number | null {
  const value = text.trim().replace(",", ".");
  if (!value) return null;
  const sign = value.startsWith("-") ? -1 : 1;
  const body = value.replace(/^[-+]/, "");
  const parts = body.split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return null;
  let seconds = 0;
  for (const part of parts) seconds = seconds * 60 + Number(part);
  if (!Number.isFinite(seconds)) return null;
  return sign * Math.round(seconds * 1000);
}

export interface TimeMap {
  /** video = rate × subtitle + offset. */
  rate: number;
  offsetMs: number;
  /**
   * 1.0.58: a drift that is not one straight line (a subtitle that slips a
   * little more after every scene, a cut, a different edit). Subtitle → video
   * points sorted by subtitle time; between two points the map is a straight
   * line, before the first and after the last it goes on with `rate`.
   * Absent = `rate × t + offset` as before.
   */
  points?: [number, number][];
}

/** Most points a map keeps (one per minute of a three-hour film, with room for cards). */
export const TIME_MAP_MAX_POINTS = 400;
/** Nearest two points of a map may be (subtitle clock). */
export const TIME_MAP_MIN_GAP_MS = 50;
/** Steepness allowed between two points (video ms per subtitle ms). */
export const TIME_MAP_SLOPE: readonly [number, number] = [0.05, 20];

export const IDENTITY_MAP: TimeMap = { rate: 1, offsetMs: 0 };

/** Common frame-rate conversions between releases (PAL speed-up and back). */
export const KNOWN_RATES = [
  { rate: 1, fa: "بدون تغییر سرعت", en: "same speed" },
  { rate: 25 / 23.976, fa: "۲۳٫۹۷۶ ← ۲۵ (زیرنویس نسخهٔ سینمایی، ویدیو PAL)", en: "23.976 → 25 (subtitle film, video PAL)" },
  { rate: 23.976 / 25, fa: "۲۵ ← ۲۳٫۹۷۶ (زیرنویس PAL، ویدیو سینمایی)", en: "25 → 23.976 (subtitle PAL, video film)" },
  { rate: 24 / 23.976, fa: "۲۳٫۹۷۶ ← ۲۴", en: "23.976 → 24" },
  { rate: 23.976 / 24, fa: "۲۴ ← ۲۳٫۹۷۶", en: "24 → 23.976" },
] as const;

export function applyTimeMap(ms: number, map: TimeMap): number {
  const points = map.points;
  if (!points || points.length < 2) return Math.max(0, Math.round(ms * map.rate + map.offsetMs));
  const first = points[0];
  const last = points[points.length - 1];
  let value: number;
  if (ms <= first[0]) value = first[1] + (ms - first[0]) * map.rate;
  else if (ms >= last[0]) value = last[1] + (ms - last[0]) * map.rate;
  else {
    let low = 0;
    let high = points.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (points[middle][0] <= ms) low = middle;
      else high = middle;
    }
    const [x0, y0] = points[low];
    const [x1, y1] = points[high];
    value = y0 + ((ms - x0) * (y1 - y0)) / (x1 - x0);
  }
  return Math.max(0, Math.round(value));
}

/** How far the map moves the subtitle at `ms` (video − subtitle). */
export function timeMapDrift(ms: number, map: TimeMap): number {
  return applyTimeMap(ms, map) - ms;
}

export function isPiecewise(map: TimeMap): boolean {
  return !!map.points && map.points.length >= 2;
}

/**
 * A checked copy of a stored or received map, or null when it is not one:
 * rate 0.9–1.1, offset within an hour, points (when present) sorted, at least
 * `TIME_MAP_MIN_GAP_MS` apart, never going back in time and within an hour
 * of the subtitle.
 */
export function cleanTimeMap(value: unknown): TimeMap | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const rate = raw.rate;
  const offsetMs = raw.offsetMs;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0.9 || rate > 1.1) return null;
  if (typeof offsetMs !== "number" || !Number.isFinite(offsetMs) || Math.abs(offsetMs) > 3_600_000) return null;
  const map: TimeMap = { rate, offsetMs: Math.round(offsetMs) };
  if (raw.points === undefined || raw.points === null) return map;
  if (!Array.isArray(raw.points) || raw.points.length > TIME_MAP_MAX_POINTS) return null;
  if (raw.points.length < 2) return map;
  const points: [number, number][] = [];
  for (const item of raw.points as unknown[]) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const [source, target] = item as unknown[];
    if (typeof source !== "number" || typeof target !== "number" || !Number.isFinite(source) || !Number.isFinite(target)) return null;
    const point: [number, number] = [Math.round(source), Math.round(target)];
    if (point[0] < 0 || point[0] > 86_400_000 || Math.abs(point[1] - point[0]) > 3_600_000) return null;
    const previous = points[points.length - 1];
    if (previous) {
      const gap = point[0] - previous[0];
      if (gap < TIME_MAP_MIN_GAP_MS) return null;
      const slope = (point[1] - previous[1]) / gap;
      if (slope < TIME_MAP_SLOPE[0] || slope > TIME_MAP_SLOPE[1]) return null;
    }
    points.push(point);
  }
  return { ...map, points };
}

/**
 * A map through every anchor (1.0.58, «چندتکه»): each stretch between two
 * hand-placed cards gets its own offset and speed, so a drift that changes
 * along the film (or a cut) follows the anchors exactly. Outside the first
 * and last anchor the overall fit's rate goes on. Anchors that would make
 * the film run backwards (a card placed on the wrong scene) are dropped and
 * returned so the operator can look at them.
 */
export function warpFromAnchors(pairs: readonly { sourceMs: number; targetMs: number }[]): { map: TimeMap; dropped: { sourceMs: number; targetMs: number }[] } {
  const sorted = [...pairs].sort((a, b) => a.sourceMs - b.sourceMs);
  const dropped: { sourceMs: number; targetMs: number }[] = [];
  const kept: { sourceMs: number; targetMs: number }[] = [];
  for (const pair of sorted) {
    const previous = kept[kept.length - 1];
    if (previous && pair.sourceMs - previous.sourceMs < TIME_MAP_MIN_GAP_MS) {
      dropped.push(pair);
      continue;
    }
    if (previous) {
      const slope = (pair.targetMs - previous.targetMs) / (pair.sourceMs - previous.sourceMs);
      if (slope < TIME_MAP_SLOPE[0] || slope > TIME_MAP_SLOPE[1]) {
        dropped.push(pair);
        continue;
      }
    }
    kept.push(pair);
  }
  const line = fitTimeMap(kept);
  if (kept.length < 2) return { map: line, dropped };
  const points = kept.slice(0, TIME_MAP_MAX_POINTS).map((pair): [number, number] => [Math.round(pair.sourceMs), Math.round(pair.targetMs)]);
  return { map: cleanTimeMap({ ...line, points }) ?? line, dropped };
}

/**
 * The map from confirmed anchors (subtitle time → corrected video time). One
 * anchor gives an offset; two or more give offset and rate by least squares.
 * A fitted rate within 0.3 % of a known release conversion snaps to it.
 */
export function fitTimeMap(pairs: readonly { sourceMs: number; targetMs: number }[]): TimeMap {
  if (pairs.length === 0) return IDENTITY_MAP;
  const meanSource = pairs.reduce((sum, pair) => sum + pair.sourceMs, 0) / pairs.length;
  const meanTarget = pairs.reduce((sum, pair) => sum + pair.targetMs, 0) / pairs.length;
  let rate = 1;
  const spread = pairs.reduce((sum, pair) => sum + (pair.sourceMs - meanSource) ** 2, 0);
  // Anchors closer than 60 s together cannot tell a speed change from noise.
  const span = Math.max(...pairs.map((pair) => pair.sourceMs)) - Math.min(...pairs.map((pair) => pair.sourceMs));
  if (pairs.length >= 2 && spread > 0 && span >= 60_000) {
    rate = pairs.reduce((sum, pair) => sum + (pair.sourceMs - meanSource) * (pair.targetMs - meanTarget), 0) / spread;
    const known = KNOWN_RATES.find((candidate) => Math.abs(candidate.rate - rate) / candidate.rate < 0.003);
    if (known) rate = known.rate;
    if (!Number.isFinite(rate) || rate < 0.9 || rate > 1.1) rate = 1;
  }
  return { rate, offsetMs: Math.round(meanTarget - rate * meanSource) };
}

/** The times the JSON came with, kept so later fits always start from the subtitle clock. */
export interface ReeviewOriginalTimes {
  cards: Record<string, [number, number]>;
  lines: Record<string, [number, number]>;
}

export function originalTimesOf(draft: ReeviewDraft): ReeviewOriginalTimes {
  const out: ReeviewOriginalTimes = { cards: {}, lines: {} };
  for (const card of draft.cards) {
    out.cards[card.id] = [card.startMs, card.endMs];
    for (const line of card.lines) out.lines[line.id] = [line.startMs, line.endMs];
  }
  return out;
}

/**
 * Applies `map` to the original (subtitle) times of every card not in `keep`
 * and its lines. Cards the operator placed by hand (pinned) are left alone.
 */
export function remapDraft(draft: ReeviewDraft, original: ReeviewOriginalTimes, map: TimeMap, keep: ReadonlySet<string> = new Set()): ReeviewDraft {
  const next = structuredClone(draft);
  for (const card of next.cards) {
    if (keep.has(card.id)) continue;
    const source = original.cards[card.id];
    if (source) {
      const before = { startMs: card.startMs, endMs: card.endMs };
      card.startMs = applyTimeMap(source[0], map);
      card.endMs = applyTimeMap(source[1], map);
      if (card.censor) card.censor = remapCensor(card.censor, before, { startMs: card.startMs, endMs: card.endMs });
    }
    for (const line of card.lines) {
      const times = original.lines[line.id];
      if (!times) continue;
      line.startMs = applyTimeMap(times[0], map);
      line.endMs = applyTimeMap(times[1], map);
    }
  }
  return next;
}

/** Anchors for `fitTimeMap`: the start of each pinned (hand-placed) card, original → current. */
export function anchorsOf(draft: ReeviewDraft, original: ReeviewOriginalTimes, pinned: ReadonlySet<string>): { sourceMs: number; targetMs: number }[] {
  return draft.cards
    .filter((card) => pinned.has(card.id) && original.cards[card.id])
    .map((card) => {
      // The first line is the most precise anchor (a voice onset); the card start is padding.
      const line = card.lines[0];
      const source = line && original.lines[line.id];
      return source ? { sourceMs: source[0], targetMs: line.startMs } : { sourceMs: original.cards[card.id][0], targetMs: card.startMs };
    });
}

/** Moves a card and all its lines by `deltaMs` (never below 0). */
export function shiftCard(card: ReeviewCard, deltaMs: number): ReeviewCard {
  const shift = (ms: number): number => Math.max(0, Math.round(ms + deltaMs));
  return {
    ...card,
    startMs: shift(card.startMs),
    endMs: shift(card.endMs),
    lines: card.lines.map((line) => ({ ...line, startMs: shift(line.startMs), endMs: shift(line.endMs) })),
    ...(card.censor ? { censor: shiftCensor(card.censor, deltaMs) } : {}),
  };
}

/** Fits the card range around its lines with `padMs` of room (the usual fix after moving lines). */
export function fitCardToLines(card: ReeviewCard, padMs = 600): ReeviewCard {
  if (card.lines.length === 0) return card;
  const first = Math.min(...card.lines.map((line) => line.startMs));
  const last = Math.max(...card.lines.map((line) => line.endMs));
  return { ...card, startMs: Math.max(0, first - padMs), endMs: last + padMs };
}

/** The sync state a timeline edit changes besides the draft (1.0.53). */
export interface ReeviewTiming {
  pinned: string[];
  needsFix: string[];
  map: TimeMap;
}

/** What undo / redo sends back to the main process (1.0.53). */
export interface ReeviewRestoreRequest extends ReeviewTiming {
  draft: ReeviewDraft;
  original: ReeviewOriginalTimes;
  clips: Record<string, ReeviewClip>;
  renamed: Record<string, string>;
}

/** Rule codes about times: a card breaking one of them needs a hand fix on the timeline. */
export const TIMING_RULES: ReadonlySet<string> = new Set(["R4", "R5", "R8", "R9", "R10", "R16", "R19"]);

/**
 * Cards that are not confirmed (1.0.53), in film order: the ones the operator
 * marked «نیاز به اصلاح» and the ones whose times break a timing rule. Every
 * other card counts as confirmed — the JSON's subtitle times are trusted by
 * default.
 */
export function cardsNeedingFix(draft: Pick<ReeviewDraft, "cards">, needsFix: readonly string[], issues: readonly Issue[]): string[] {
  const marked = new Set(needsFix);
  const broken = new Set<string>();
  for (const item of issues) {
    if (item.severity !== "error" || !TIMING_RULES.has(ruleCode(item))) continue;
    const match = /^cards\.(c-\d+)(?:\.|$)/.exec(item.path);
    if (match) broken.add(match[1]);
  }
  return draft.cards.filter((card) => marked.has(card.id) || broken.has(card.id)).map((card) => card.id);
}

/** Timing ids after `renumberDraft`: each list follows its cards; removed cards drop out. */
export function rekeyTiming(timing: ReeviewTiming, renamed: Readonly<Record<string, string>>, cardIds: readonly string[]): ReeviewTiming {
  const rekey = (ids: readonly string[]): string[] => Object.keys(rekeyIds(Object.fromEntries(ids.map((id) => [id, true])), renamed, cardIds));
  return { ...timing, pinned: rekey(timing.pinned), needsFix: rekey(timing.needsFix) };
}

/** The reverse of a `renumberDraft` id map (undo of an added or removed card). */
export function invertRenamed(renamed: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(renamed).map(([from, to]) => [to, from]));
}

/** Shortest card a drag or a typed time can make. */
export const CARD_MIN_EDIT_MS = 1_000;

/**
 * New card bounds from the timeline (a drag, a typed time, «= جای پخش»): the
 * card never cuts through its sentences (R9), never gets shorter than 1 s and
 * never starts before 0. Returns the card unchanged when nothing moves.
 */
export function setCardBounds(card: ReeviewCard, startMs: number, endMs: number): ReeviewCard {
  const first = card.lines.length ? Math.min(...card.lines.map((line) => line.startMs)) : Number.POSITIVE_INFINITY;
  const last = card.lines.length ? Math.max(...card.lines.map((line) => line.endMs)) : Number.NEGATIVE_INFINITY;
  let start = Math.max(0, Math.round(Math.min(startMs, first)));
  let end = Math.round(Math.max(endMs, last));
  if (end - start < CARD_MIN_EDIT_MS) {
    if (endMs !== card.endMs) end = start + CARD_MIN_EDIT_MS;
    else start = Math.max(0, end - CARD_MIN_EDIT_MS);
  }
  return start === card.startMs && end === card.endMs ? card : { ...card, startMs: start, endMs: end };
}

/**
 * New sentence times from the timeline: at least 0.3 s long (R8), never
 * before 0; a sentence moved past its card's edge takes the card with it
 * (with `padMs` of room) instead of breaking R9.
 */
export function setLineTimes(card: ReeviewCard, lineId: string, startMs: number, endMs: number, padMs = 500): ReeviewCard {
  const line = card.lines.find((item) => item.id === lineId);
  if (!line) return card;
  let start = Math.max(0, Math.round(startMs));
  let end = Math.round(endMs);
  if (end - start < REEVIEW_TARGET.lineMinMs) {
    if (endMs !== line.endMs) end = start + REEVIEW_TARGET.lineMinMs;
    else start = Math.max(0, end - REEVIEW_TARGET.lineMinMs);
    end = Math.max(end, start + REEVIEW_TARGET.lineMinMs);
  }
  if (start === line.startMs && end === line.endMs) return card;
  const lines = card.lines.map((item) => (item.id === lineId ? { ...item, startMs: start, endMs: end } : item));
  return {
    ...card,
    startMs: start < card.startMs ? Math.max(0, start - padMs) : card.startMs,
    endMs: end > card.endMs ? end + padMs : card.endMs,
    lines,
  };
}

/* ------------------------------------------------------------------------ */
/* Ids                                                                       */
/* ------------------------------------------------------------------------ */

/**
 * Renumbers cards `c-1…` in order and their lines `c-N-l-1…`, rewriting every
 * reference inside the card (grammar.lineIds, idioms.lineId, notes.lineIds,
 * questions.lineId). Returns the renamed draft and the id changes.
 */
export function renumberDraft(draft: ReeviewDraft): { draft: ReeviewDraft; renamed: Record<string, string> } {
  const next = structuredClone(draft);
  const renamed: Record<string, string> = {};
  next.cards.forEach((card, cardIndex) => {
    const cardId = `c-${cardIndex + 1}`;
    if (card.id !== cardId) renamed[card.id] = cardId;
    card.id = cardId;
    const lineMap = new Map<string, string>();
    card.lines.forEach((line, lineIndex) => {
      const lineId = `${cardId}-l-${lineIndex + 1}`;
      lineMap.set(line.id, lineId);
      if (line.id !== lineId) renamed[line.id] = lineId;
      line.id = lineId;
    });
    const map = (id: string): string => lineMap.get(id) ?? id;
    for (const item of card.grammar) if (item.lineIds) item.lineIds = item.lineIds.map(map);
    for (const item of card.idioms) if (item.lineId) item.lineId = map(item.lineId);
    for (const note of card.notes) note.lineIds = note.lineIds.map(map);
    for (const question of card.questions) if (question.lineId) question.lineId = map(question.lineId);
  });
  return { draft: next, renamed };
}

/**
 * Re-keys a per-id record after `renumberDraft`: each new id takes the value
 * of the old id renamed to it; an id that was renamed away (and not reused)
 * or that no longer exists is dropped. Ids added in the studio get nothing.
 */
export function rekeyIds<T>(record: Readonly<Record<string, T>>, renamed: Readonly<Record<string, string>>, newIds: Iterable<string>): Record<string, T> {
  const inverse = new Map<string, string>();
  for (const [from, to] of Object.entries(renamed)) inverse.set(to, from);
  const out: Record<string, T> = {};
  for (const id of newIds) {
    const source = inverse.get(id) ?? (id in renamed ? undefined : id);
    if (source !== undefined && Object.prototype.hasOwnProperty.call(record, source)) out[id] = record[source];
  }
  return out;
}

export function emptyLine(card: ReeviewCard, speakerId: string, startMs: number): ReeviewLine {
  return {
    id: `${card.id}-l-${card.lines.length + 1}`,
    speakerId,
    startMs,
    endMs: startMs + 1500,
    text: "…",
    translationFa: "…",
    translationEn: "…",
    tokens: [{ surface: "…", translationFa: "…", translationEn: "…" }],
  };
}

/** Splits a line's text into tokens (surface only; meanings to be written). Keeps existing meanings for the same surface. */
export function tokensFromText(text: string, previous: readonly Token[] = []): Token[] {
  const known = new Map(previous.map((token) => [token.surface.toLowerCase(), token]));
  const words = text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
  return words.map((surface) => {
    const old = known.get(surface.toLowerCase());
    return old ? { ...old, surface } : { surface, translationFa: "…", translationEn: "…" };
  });
}

/* ------------------------------------------------------------------------ */
/* Rules                                                                     */
/* ------------------------------------------------------------------------ */

function issue(path: string, code: string, message: string, severity: "error" | "warning"): Issue {
  return { path, message: `${code}: ${message}`, severity };
}

function fold(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[’‘`]/g, "'");
}

/** True when every token surface is found in the text, in order. */
export function tokensFollowText(text: string, tokens: readonly Token[]): boolean {
  const haystack = fold(text);
  let from = 0;
  for (const token of tokens) {
    const needle = fold(token.surface).trim();
    if (!needle || needle === "…") continue;
    const at = haystack.indexOf(needle, from);
    if (at < 0) return false;
    from = at + needle.length;
  }
  return true;
}

/**
 * Semantic rules on top of the schema. R* are errors (they block cutting the
 * card or publishing); W* are quality warnings (the validator's --strict
 * makes them errors for the content agent).
 */
export function reeviewRules(draft: ReeviewDraft, videoDurationMs?: number): Issue[] {
  const out: Issue[] = [];
  if (!draft || !Array.isArray(draft.cards)) return out;
  const language = draft.targetLanguage;
  if (typeof draft.movieId === "string" && !draft.movieId.startsWith(`${language}-`))
    out.push(issue("movieId", "R1", `movieId must start with "${language}-"`, "error"));
  const speakerIds = new Set((draft.speakers ?? []).map((speaker) => speaker.id));
  if (speakerIds.size !== (draft.speakers ?? []).length) out.push(issue("speakers", "R2", "duplicate speaker id", "error"));
  const usedSpeakers = new Set<string>();
  const removedTexts = censoredTexts(draft);

  draft.cards.forEach((card, cardIndex) => {
    const where = `cards.${card.id ?? cardIndex}`;
    const expected = `c-${cardIndex + 1}`;
    if (card.id !== expected) out.push(issue(where, "R3", `card ${cardIndex + 1} must have id ${expected} (cards are numbered in order)`, "error"));
    if (!(card.endMs > card.startMs)) out.push(issue(where, "R4", "card endMs must be after startMs", "error"));
    // 1.0.56: a censored card is judged by its clip (the cut parts are not in it).
    const censored = Array.isArray(card.lines) && card.endMs > card.startMs && isCensored(card);
    const cardMs = censored ? keptDurationMs(card) : card.endMs - card.startMs;
    if (card.endMs > card.startMs && (cardMs < REEVIEW_TARGET.cardMinMs || cardMs > REEVIEW_TARGET.cardMaxMs))
      out.push(issue(where, "R4", `${censored ? "clip length after censorship" : "card length"} ${Math.round(cardMs / 1000)} s is outside 3–60 s`, "error"));
    if (Array.isArray(card.lines) && card.lines.length > REEVIEW_TARGET.linesMax)
      out.push(issue(where, "R18", `${card.lines.length} sentence(s); a card has 2–5`, "error"));
    else if (Array.isArray(card.lines) && card.lines.length < REEVIEW_TARGET.linesMin) {
      if (censored && card.lines.length >= 1)
        out.push(issue(where, "W12", `${card.lines.length} sentence left after censorship (a card usually has 2–5)`, "warning"));
      else out.push(issue(where, "R18", `${card.lines.length} sentence(s); a card has 2–5`, "error"));
    }
    if (Array.isArray(card.censor) && Array.isArray(card.lines)) {
      for (const part of card.censor) {
        const at = `${where}.censor.${part.id}`;
        if (!(part.endMs > part.startMs)) out.push(issue(at, "R19", "censored part: endMs must be after startMs", "error"));
        else if (part.endMs <= card.startMs || part.startMs >= card.endMs)
          out.push(issue(at, "W14", "censored part is outside the card and does nothing", "warning"));
        else if (part.startMs < card.startMs || part.endMs > card.endMs)
          out.push(issue(at, "W14", "censored part reaches outside the card; only the part inside counts", "warning"));
      }
      for (const item of linesInCuts(card))
        out.push(
          issue(
            `${where}.lines.${item.lineId}`,
            "R19",
            `sentence runs ${(item.overlapMs / 1000).toFixed(1)} s into a part cut out of the clip; move it out or remove it too`,
            "error",
          ),
        );
    }
    if (videoDurationMs && card.endMs > videoDurationMs)
      out.push(issue(where, "R5", `card ends at ${formatTimecode(card.endMs)}, after the video (${formatTimecode(videoDurationMs)})`, "error"));
    const lineIds = new Set<string>();
    let previousStart = -1;
    card.lines.forEach((line, lineIndex) => {
      const at = `${where}.lines.${line.id ?? lineIndex}`;
      const lineExpected = `${card.id}-l-${lineIndex + 1}`;
      if (line.id !== lineExpected) out.push(issue(at, "R6", `line ${lineIndex + 1} of ${card.id} must have id ${lineExpected}`, "error"));
      lineIds.add(line.id);
      if (!speakerIds.has(line.speakerId)) out.push(issue(at, "R7", `unknown speaker "${line.speakerId}"`, "error"));
      usedSpeakers.add(line.speakerId);
      if (!(line.endMs > line.startMs)) out.push(issue(at, "R8", "line endMs must be after startMs", "error"));
      else if (line.endMs - line.startMs < REEVIEW_TARGET.lineMinMs || line.endMs - line.startMs > REEVIEW_TARGET.lineMaxMs)
        out.push(issue(at, "R8", `line length ${((line.endMs - line.startMs) / 1000).toFixed(1)} s is outside 0.3–20 s`, "error"));
      if (line.startMs < card.startMs || line.endMs > card.endMs)
        out.push(
          issue(
            at,
            "R9",
            `line ${formatTimecode(line.startMs)}–${formatTimecode(line.endMs)} is outside its card ${formatTimecode(card.startMs)}–${formatTimecode(card.endMs)}`,
            "error",
          ),
        );
      if (line.startMs < previousStart) out.push(issue(at, "R10", "lines must be in time order", "error"));
      previousStart = line.startMs;
      if (Array.isArray(line.tokens) && typeof line.text === "string" && !tokensFollowText(line.text, line.tokens))
        out.push(issue(at, "R11", "every token must appear in the line text, in order", "error"));
      for (const token of line.tokens ?? [])
        if (token.lexemeId && !token.lexemeId.startsWith(`${language}:`))
          out.push(issue(at, "R12", `token lexemeId ${token.lexemeId} is not ${language}:`, "error"));
      if (typeof line.text === "string" && sentenceCount(line.text) > REEVIEW_TARGET.lineSentencesMax)
        out.push(issue(at, "W3", `${sentenceCount(line.text)} sentences in one line; one line is one sentence (two short ones at most)`, "warning"));
      if (line.subtitleText && fold(line.subtitleText).trim() === fold(line.text).trim())
        out.push(issue(at, "W9", "subtitleText equals text; leave it out", "warning"));
    });
    const refs = (ids: readonly string[] | undefined, at: string): void => {
      for (const id of ids ?? []) if (!lineIds.has(id)) out.push(issue(at, "R13", `unknown line ${id} (must be a line of ${card.id})`, "error"));
    };
    for (const item of card.grammar ?? []) refs(item.lineIds, `${where}.grammar.${item.id}`);
    for (const item of card.idioms ?? []) refs(item.lineId ? [item.lineId] : [], `${where}.idioms.${item.id}`);
    for (const note of card.notes ?? []) refs(note.lineIds, `${where}.notes.${note.id}`);
    for (const question of card.questions ?? []) refs(question.lineId ? [question.lineId] : [], `${where}.questions.${question.id}`);
    for (const word of card.vocabulary ?? [])
      if (word.lexemeId && !word.lexemeId.startsWith(`${language}:`))
        out.push(issue(`${where}.vocabulary.${word.lexemeId}`, "R12", `lexemeId is not ${language}:`, "error"));
    const ids = [
      ...(card.grammar ?? []).map((item) => item.id),
      ...(card.idioms ?? []).map((item) => item.id),
      ...(card.notes ?? []).map((item) => item.id),
      ...(card.questions ?? []).map((item) => item.id),
    ];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) out.push(issue(where, "R14", `duplicate id "${id}" inside ${card.id}`, "error"));
      seen.add(id);
    }
    for (const question of card.questions ?? []) {
      if (question.type === "choice" && !question.options.some((option) => option.id === question.correctId))
        out.push(issue(`${where}.questions.${question.id}`, "R15", "correctId is not one of the options", "error"));
    }

    // Quality.
    if (cardMs >= REEVIEW_TARGET.cardMinMs && (cardMs < REEVIEW_TARGET.cardLowMs || cardMs > REEVIEW_TARGET.cardHighMs))
      out.push(issue(where, "W2", `card is ${Math.round(cardMs / 1000)} s (target 6–35 s)`, "warning"));
    if (card.lines.length) {
      // Clip time: a censored card is measured without its cut parts.
      const clipAt = (ms: number): number => (censored ? toClipMs(card, ms) : ms - card.startMs);
      const lead = clipAt(card.lines[0].startMs);
      const tail = cardMs - clipAt(Math.max(...card.lines.map((line) => line.endMs)));
      if (lead > REEVIEW_TARGET.padHighMs || tail > REEVIEW_TARGET.padHighMs)
        out.push(issue(where, "W6", "more than 3 s of clip before the first or after the last line", "warning"));
      if (lead < REEVIEW_TARGET.padLowMs && lead >= 0) out.push(issue(where, "W6", "the clip starts right on the first word (leave about 0.5 s)", "warning"));
      for (let index = 1; index < card.lines.length; index += 1) {
        const gap = clipAt(card.lines[index].startMs) - clipAt(card.lines[index - 1].endMs);
        if (gap > REEVIEW_TARGET.gapHighMs) {
          out.push(issue(`${where}.lines.${card.lines[index].id}`, "W6", `${Math.round(gap / 1000)} s of silence before this line`, "warning"));
          break;
        }
      }
    }
    if ((card.vocabulary ?? []).length === 0) out.push(issue(where, "W4", "card has no vocabulary", "warning"));
    if ((card.grammar ?? []).length + (card.idioms ?? []).length + (card.notes ?? []).length === 0)
      out.push(issue(where, "W4", "card has no grammar, idiom or note", "warning"));
    if ((card.questions ?? []).length === 0) out.push(issue(where, "W8", "card has no questions", "warning"));
    if (removedTexts.length) {
      const quoting = (text: string | undefined): boolean => removedTexts.some((sentence) => quotesSentence(text, sentence));
      const found: string[] = [];
      if (quoting(card.contextEn) || quoting(card.titleEn)) found.push("context");
      for (const word of card.vocabulary ?? []) if (quoting(word.example?.text)) found.push(`vocabulary ${word.lemma}`);
      for (const item of card.grammar ?? []) if (quoting(item.example?.text)) found.push(`grammar ${item.id}`);
      for (const item of card.idioms ?? []) if (quoting(item.text) || quoting(item.contextEn)) found.push(`idiom ${item.id}`);
      for (const note of card.notes ?? []) if (quoting(note.bodyEn) || quoting(note.bodyFa)) found.push(`note ${note.id}`);
      for (const question of card.questions ?? [])
        if ([question.context, question.speech, question.promptEn, ...(question.type === "typing" ? question.accepted : [])].some(quoting))
          found.push(`question ${question.id}`);
      if (found.length) out.push(issue(where, "W13", `still quotes a censored sentence: ${found.join(", ")}`, "warning"));
    }
  });

  const count = draft.cards.length;
  const lengthMs = videoDurationMs ?? draft.subtitle?.lastCueEndMs ?? 0;
  const cardsCensored = (draft.censorLog ?? []).some((entry) => entry.kind === "card" || entry.removed?.lines > 0);
  if (count < REEVIEW_TARGET.cardsMin && count >= 1 && cardsCensored)
    out.push(issue("cards", "W12", `${count} card(s) left after censorship (a film usually has at least 5)`, "warning"));
  else if (count < REEVIEW_TARGET.cardsMin || count > REEVIEW_TARGET.cardsMax) out.push(issue("cards", "R17", `${count} cards; a film has 5–35`, "error"));
  else if (lengthMs > 0 && !cardsCensored) {
    const target = reeviewCardTarget(lengthMs);
    const slack = Math.max(2, Math.round(target * 0.2));
    if (Math.abs(count - target) > slack)
      out.push(
        issue(
          "cards",
          "W1",
          `${count} cards for ${Math.round(lengthMs / 60000)} min of film (target ${target}, ${Math.max(5, target - slack)}–${Math.min(35, target + slack)})`,
          "warning",
        ),
      );
  }
  for (let index = 1; index < count; index += 1) {
    const previous = draft.cards[index - 1];
    const card = draft.cards[index];
    if (card.startMs < previous.startMs) out.push(issue(`cards.${card.id}`, "R16", "cards must be in film order", "error"));
    else if (card.startMs < previous.endMs) out.push(issue(`cards.${card.id}`, "W7", `overlaps ${previous.id}`, "warning"));
  }
  const filmMs = videoDurationMs ?? draft.subtitle?.lastCueEndMs ?? 0;
  if (filmMs > 0 && count >= 8) {
    const quarters = [0, 0, 0, 0];
    for (const card of draft.cards) quarters[Math.min(3, Math.floor((card.startMs / filmMs) * 4))] += 1;
    if (Math.max(...quarters) > count * 0.45) out.push(issue("cards", "W5", `cards are bunched: ${quarters.join(" / ")} per quarter of the film`, "warning"));
  }
  if (draft.subtitle?.lastCueEndMs && draft.cards.some((card) => card.endMs > draft.subtitle.lastCueEndMs + 60_000))
    out.push(issue("cards", "W10", "a card ends more than a minute after the last subtitle cue", "warning"));
  for (const speaker of draft.speakers ?? [])
    if (!usedSpeakers.has(speaker.id)) out.push(issue(`speakers.${speaker.id}`, "W11", "speaker has no line", "warning"));
  return out;
}

/** `"R9"` from an issue made by `reeviewRules`. */
export function ruleCode(item: Issue): string {
  return /^([RW]\d+):/.exec(item.message)?.[1] ?? "";
}

/** Issues of one card (path `cards.<id>…`). */
export function cardIssues(issues: readonly Issue[], cardId: string): Issue[] {
  return issues.filter((item) => item.path === `cards.${cardId}` || item.path.startsWith(`cards.${cardId}.`));
}

/* ------------------------------------------------------------------------ */
/* Clips and publishing                                                      */
/* ------------------------------------------------------------------------ */

/** A cut clip as the studio stores it. */
export interface ReeviewClip {
  assetId: string;
  sha256: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
  /** The card range it was cut from, in video time, and the video it came from. */
  startMs: number;
  endMs: number;
  videoKey: string;
  videoCodec?: string;
  audioCodec?: string;
  cutAt: string;
  /** The card's censor key when it was cut (1.0.56); absent = cut uncensored. */
  censorKey?: string;
}

export type ClipStatus = "none" | "ok" | "stale";

/** A clip is stale when the card range or the video changed after the cut. */
export function clipStatus(card: Pick<ReeviewCard, "startMs" | "endMs" | "censor">, clip: ReeviewClip | undefined, videoKey: string | undefined): ClipStatus {
  if (!clip) return "none";
  if (clip.startMs !== card.startMs || clip.endMs !== card.endMs) return "stale";
  // A clip cut before a censor change still shows (or hides) the wrong parts.
  if ((clip.censorKey ?? "") !== censorKey(card)) return "stale";
  if (videoKey && clip.videoKey !== videoKey) return "stale";
  return "ok";
}

export function clipFileName(cardId: string): string {
  return `clip-${cardId}.mp4`;
}

/**
 * `reeview.json`: the draft without its authoring fields, each card with its
 * clip and line times relative to the clip start (clamped inside the clip).
 */
export function buildPublishedReeview(
  draft: ReeviewDraft,
  clips: Record<string, ReeviewClip>,
  contentVersionCode: number,
  access: ContentAccessTier,
): PublishedReeview {
  const {
    draftSchemaVersion: _version,
    contentType: _type,
    subtitle: _subtitle,
    createdAt: _created,
    generator: _generator,
    censorLog: _censorLog,
    cards,
    ...common
  } = structuredClone(draft);
  void _version;
  void _type;
  void _subtitle;
  void _created;
  void _generator;
  void _censorLog;
  return {
    contentType: "reeview",
    schemaVersion: 1,
    contentVersionCode,
    ...common,
    // Every pack carries its tier (1.0.59, required 1.0.62).
    access: { tier: access },
    cards: cards.map((full) => {
      const clip = clips[full.id];
      if (!clip) throw new Error(`${full.id} has no clip`);
      // Line times are clip times: the censored parts cut out of the clip are not counted (1.0.56).
      const relative = (ms: number): number => Math.max(0, Math.min(clip.durationMs, toClipMs(full, ms)));
      const { censor: _censor, ...card } = full;
      void _censor;
      return {
        ...card,
        lines: card.lines.map((line) => ({ ...line, startMs: relative(line.startMs), endMs: Math.max(relative(line.startMs) + 1, relative(line.endMs)) })),
        clip: {
          path: clipFileName(card.id),
          mimeType: "video/mp4" as const,
          durationMs: clip.durationMs,
          sha256: clip.sha256,
          width: clip.width,
          height: clip.height,
          sourceStartMs: card.startMs,
          sourceEndMs: card.endMs,
        },
      };
    }),
  };
}

/* ------------------------------------------------------------------------ */
/* Studio store (per project)                                                */
/* ------------------------------------------------------------------------ */

export interface ReeviewVideo {
  /** Absolute path of the operator's film; it is referenced, not copied. */
  path: string;
  fileName: string;
  bytes: number;
  mtimeMs: number;
  /** sha256 of size + first and last 4 MiB: identifies the file cheaply. */
  key: string;
  durationMs?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  /** What the renderer found when it opened the file (decodable tracks). */
  canDecodeVideo?: boolean;
  canDecodeAudio?: boolean;
  /** Audio tracks of the file (films often carry dubs); the clips keep `audioTrackId`. */
  audioTracks?: ReeviewAudioTrack[];
  audioTrackId?: number;
  linkedAt: string;
  /**
   * Who reads the film (1.0.52): "browser" (mediabunny/WebCodecs, the 1.0.50
   * path) or "ffmpeg" (any other format: the bundled ffmpeg cuts from the
   * original and a preview MP4 feeds the timeline). Absent = browser.
   * With "ffmpeg", audio track ids are ffmpeg stream indexes.
   */
  engine?: ReeviewEngine;
  /** ffmpeg demuxer name, when ffmpeg inspected the file. */
  container?: string;
  /** Why the film needs ffmpeg ("audio ac3", "container avi", …). */
  engineReasons?: string[];
  /** The timeline preview made by ffmpeg (studio cache, never packed). */
  preview?: ReeviewPreview;
}

export interface ReeviewPreview {
  fileName: string;
  /** Audio stream the preview carries; a different choice needs a new preview. */
  audioTrackId: number;
  bytes: number;
  copiedVideo: boolean;
  builtAt: string;
}

/** What the studio can do with the linked film right now. */
export interface ReeviewMediaState {
  engine: ReeviewEngine;
  /** ffmpeg is installed with the studio. */
  ffmpeg: boolean;
  /** The film needs a preview for the timeline (engine "ffmpeg"). */
  previewNeeded: boolean;
  previewReady: boolean;
}

export interface ReeviewAudioTrack {
  id: number;
  /** ISO 639-2 code from the container ("eng", "und"). */
  language: string;
  name?: string;
  codec?: string;
  channels?: number;
  decodable: boolean;
}

/** ISO 639-2 codes (both forms) of each target language, to find the original audio track. */
export const REEVIEW_TRACK_LANGUAGES: Record<TargetLanguage, readonly string[]> = {
  en: ["eng", "en"],
  es: ["spa", "es"],
  ko: ["kor", "ko"],
  tr: ["tur", "tr"],
  de: ["deu", "ger", "de"],
  fr: ["fra", "fre", "fr"],
  ru: ["rus", "ru"],
};

/** The track to cut from: the operator's choice, else the first decodable track in the film's language, else the first decodable one. */
export function pickAudioTrack(tracks: readonly ReeviewAudioTrack[], language: TargetLanguage, chosen?: number): ReeviewAudioTrack | null {
  const usable = tracks.filter((track) => track.decodable);
  const byChoice = chosen === undefined ? undefined : usable.find((track) => track.id === chosen);
  if (byChoice) return byChoice;
  const codes = REEVIEW_TRACK_LANGUAGES[language] ?? [];
  return usable.find((track) => codes.includes(track.language.toLowerCase())) ?? usable[0] ?? null;
}

export interface ReeviewExportRecord {
  at: string;
  fileName: string;
  path: string;
  bytes: number;
  sha256: string;
  contentVersionCode: number;
  /** Tier written into this pack's reeview.json (1.0.59). */
  access: ContentAccessTier;
}

export interface ReeviewProjectDoc {
  version: 1;
  id: string;
  createdAt: string;
  updatedAt: string;
  sourceName: string;
  sourceSha256: string;
  draft: ReeviewDraft;
  original: ReeviewOriginalTimes;
  /**
   * Cards the operator placed by hand on the timeline (1.0.53: a drag, a nudge
   * or a typed time pins the card). They are the anchors of the offset/speed
   * fit and a later "apply" never moves them. Stored as `confirmed` before 1.0.53.
   */
  pinned: string[];
  /**
   * Cards the operator marked «نیاز به اصلاح» (1.0.53). Every card counts as
   * confirmed by default; a card is unconfirmed only while it is marked here
   * or its times break a timing rule (`cardsNeedingFix`). Moving it by hand
   * clears the mark.
   */
  needsFix: string[];
  map: TimeMap;
  video?: ReeviewVideo;
  clips: Record<string, ReeviewClip>;
  contentVersionCode: number;
  exports: ReeviewExportRecord[];
  /**
   * The whole subtitle file the JSON was made from (1.0.58), kept for the
   * automatic sync: only the cue times, never the text. Absent = the sync
   * uses the card sentences.
   */
  syncSubtitle?: ReeviewSyncSubtitle;
  /** Free / premium chosen for this film (1.0.59); absent = not chosen yet. */
  access?: ContentAccessTier;
}

export interface ReeviewSyncSubtitle {
  fileName: string;
  sha256: string;
  /** [start, end] of every cue on the subtitle clock. */
  cues: [number, number][];
  /** Share of the JSON's sentences that start on a cue of this file (1 = the same subtitle). */
  match: number;
  addedAt: string;
}

export interface ReeviewSummary {
  id: string;
  movieId: string;
  title: string;
  titleEn: string;
  targetLanguage: TargetLanguage;
  level: Level;
  kind: ReeviewWorkKind;
  cards: number;
  clipsOk: number;
  /** Cards whose times count as right (all but `needsFix`). */
  confirmed: number;
  /** Cards that still need a hand fix on the timeline. */
  needsFix: number;
  errors: number;
  hasVideo: boolean;
  updatedAt: string;
  exported: boolean;
  /** Packs built for this film (1.0.73: the delete dialog says what goes). */
  exportCount: number;
}

export interface ReeviewState {
  doc: ReeviewProjectDoc;
  issues: Issue[];
  /** rdmedia URLs: the film (when linked and present) and each clip. */
  urls: { video: string | null; clips: Record<string, string> };
  videoMissing: boolean;
  media: ReeviewMediaState;
}

export function summaryOf(doc: ReeviewProjectDoc, issues: readonly Issue[]): ReeviewSummary {
  const videoKey = doc.video?.key;
  return {
    id: doc.id,
    movieId: doc.draft.movieId,
    title: doc.draft.title?.fa ?? doc.draft.movieId,
    titleEn: doc.draft.title?.en ?? "",
    targetLanguage: doc.draft.targetLanguage,
    level: doc.draft.level,
    kind: doc.draft.work?.kind ?? "movie",
    cards: doc.draft.cards.length,
    clipsOk: doc.draft.cards.filter((card) => clipStatus(card, doc.clips[card.id], videoKey) === "ok").length,
    ...(() => {
      const open = cardsNeedingFix(doc.draft, doc.needsFix, issues).length;
      return { confirmed: doc.draft.cards.length - open, needsFix: open };
    })(),
    errors: issues.filter((item) => item.severity === "error").length,
    hasVideo: !!doc.video,
    updatedAt: doc.updatedAt,
    exported: doc.exports.length > 0,
    exportCount: doc.exports.length,
  };
}

/** What still stands between this project and a pack. */
export function reeviewReadiness(
  doc: ReeviewProjectDoc,
  issues: readonly Issue[],
  videoMissing: boolean,
): { ready: boolean; blockersFa: string[]; blockersEn: string[] } {
  const fa: string[] = [];
  const en: string[] = [];
  const errors = issues.filter((item) => item.severity === "error");
  if (errors.length) {
    fa.push(`${errors.length} خطا در محتوا یا زمان‌ها`);
    en.push(`${errors.length} error(s) in the content or times`);
  }
  if (!doc.video) {
    fa.push("ویدیوی فیلم انتخاب نشده");
    en.push("no film video linked");
  } else if (videoMissing) {
    fa.push("فایل ویدیو سر جایش نیست؛ دوباره انتخابش کنید");
    en.push("the video file is gone; link it again");
  }
  const marked = doc.draft.cards.filter((card) => doc.needsFix.includes(card.id)).map((card) => card.id);
  if (marked.length) {
    fa.push(`کارت ${marked.join("، ")} هنوز «نیاز به اصلاح زمان» دارد`);
    en.push(`card ${marked.join(", ")} is still marked as needing a timing fix`);
  }
  const missing = doc.draft.cards.filter((card) => clipStatus(card, doc.clips[card.id], doc.video?.key) !== "ok").map((card) => card.id);
  if (missing.length) {
    fa.push(`کلیپ ${missing.join("، ")} بریده نشده یا بعد از برش زمانش عوض شده`);
    en.push(`clip of ${missing.join(", ")} is missing or out of date`);
  }
  return { ready: fa.length === 0, blockersFa: fa, blockersEn: en };
}
