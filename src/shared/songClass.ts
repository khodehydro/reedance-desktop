/**
 * Song class (Studio 1.0.46) — the interactive lesson of a song.
 *
 * Contract: docs/interop/SONG_CLASS_FA.md and contracts/lesson-class.fragment.json.
 * This module is process independent: types, the semantic rules S1–S16, the
 * quality rules Q1–Q10, the uniqueness rules U1–U6, time estimates, the board
 * state, bank rotation, the replay plan and the TTS chunk plan. The Studio
 * editor, the simulator, the exporter and `validate:draft` all use it.
 */
import type { DraftContent, Issue, LyricLine } from "./types";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

export type ClassTrack = "teacher" | "model";
export type ClassGender = "woman" | "man";

export interface ClassSegment {
  id: string;
  track: ClassTrack;
  text: string;
  speaker?: "a" | "b";
  slow?: boolean;
  /** Published lesson only. */
  startMs?: number;
  endMs?: number;
}

export interface ClassAbout {
  lineIds?: string[];
  lexemeIds?: string[];
  grammarIds?: string[];
  idiomIds?: string[];
  sentenceIds?: string[];
}

export const BOARD_OPS = ["show", "hide", "clear", "highlight", "morph", "focus", "unfocus"] as const;
export type ClassBoardOpKind = (typeof BOARD_OPS)[number];

export interface ClassBoardOp {
  op: ClassBoardOpKind;
  el?: string;
  text?: string;
}

export interface ClassCue {
  say?: string;
  song?: string;
  songTo?: string;
  pauseMs?: number;
  pauseFor?: string;
  wait?: "tap";
  board?: ClassBoardOp[];
}

export interface ClassRewriteChunk {
  id: string;
  text: string;
  mark?: "added" | "removed" | "changed";
}

export interface ClassLyricElement {
  id: string;
  type: "lyric";
  lineId: string;
  tap?: "song";
}
export type ClassTextStyle = "title" | "body" | "note" | "rule" | "tip" | "warning";
export interface ClassTextElement {
  id: string;
  type: "text";
  text: string;
  lang: "fa" | "target";
  style: ClassTextStyle;
}
export interface ClassWordElement {
  id: string;
  type: "word";
  text: string;
  meaningFa: string;
  lexemeId?: string;
  ipa?: string;
  partFa?: string;
  noteFa?: string;
  segment?: string;
}
export interface ClassExampleElement {
  id: string;
  type: "example";
  text: string;
  meaningFa: string;
  segment?: string;
}
export interface ClassRewriteElement {
  id: string;
  type: "rewrite";
  from: ClassRewriteChunk[];
  to: ClassRewriteChunk[];
  noteFa?: string;
}
export interface ClassTableElement {
  id: string;
  type: "table";
  titleFa?: string;
  columns: string[];
  rows: string[][];
}
export interface ClassCompareItem {
  text: string;
  correct: boolean;
  noteFa?: string;
}
export interface ClassCompareElement {
  id: string;
  type: "compare";
  items: ClassCompareItem[];
}
export interface ClassDialogueLine {
  speaker: "a" | "b";
  text: string;
  meaningFa: string;
  segment?: string;
}
export interface ClassDialogueElement {
  id: string;
  type: "dialogue";
  lines: ClassDialogueLine[];
}
export interface ClassSoundElement {
  id: string;
  type: "sound";
  written: string;
  spoken: string;
  ipa?: string;
  noteFa?: string;
}
export type ClassElement =
  | ClassLyricElement
  | ClassTextElement
  | ClassWordElement
  | ClassExampleElement
  | ClassRewriteElement
  | ClassTableElement
  | ClassCompareElement
  | ClassDialogueElement
  | ClassSoundElement;
export type ClassElementType = ClassElement["type"];

export interface ClassOption {
  id: string;
  text: string;
}
interface ClassCheckBase {
  questionFa: string;
  prompt: string;
  explainFa: string;
}
export interface ClassChoiceCheck extends ClassCheckBase {
  type: "choice";
  options: ClassOption[];
  correctId: string;
}
export interface ClassListenCheck extends ClassCheckBase {
  type: "listen";
  listen: string;
  options: ClassOption[];
  correctId: string;
}
export interface ClassTrueFalseCheck extends ClassCheckBase {
  type: "truefalse";
  statement: string;
  answer: boolean;
}
export interface ClassBlankCheck extends ClassCheckBase {
  type: "blank";
  text: string;
  answers: string[];
  options?: string[];
}
export interface ClassMatchPair {
  id: string;
  left: string;
  right: string;
  replay?: ClassReplay[];
}
export interface ClassMatchCheck extends ClassCheckBase {
  type: "match";
  pairs: ClassMatchPair[];
}
export interface ClassOrderCheck extends ClassCheckBase {
  type: "order";
  chunks: ClassOption[];
}
export type ClassCheck = ClassChoiceCheck | ClassListenCheck | ClassTrueFalseCheck | ClassBlankCheck | ClassMatchCheck | ClassOrderCheck;
export type ClassCheckType = ClassCheck["type"];

export interface ClassReplay {
  step: string;
  fromCue?: number;
  toCue?: number;
}

export const TEACH_KINDS = [
  "intro",
  "warmup",
  "line",
  "word",
  "phrase",
  "grammar",
  "rewrite",
  "pronunciation",
  "culture",
  "examples",
  "practice",
  "recall",
  "recap",
  "outro",
] as const;
export type ClassTeachKind = (typeof TEACH_KINDS)[number];

export interface ClassTeachStep {
  id: string;
  kind: ClassTeachKind;
  about?: ClassAbout;
  optional?: boolean;
  keepBoard?: boolean;
  board?: ClassElement[];
  cues: ClassCue[];
}
export interface ClassCheckStep {
  id: string;
  kind: "check";
  about?: ClassAbout;
  optional?: boolean;
  check: ClassCheck;
  replay: ClassReplay[];
  feedback?: { correct?: string; wrong?: string };
}
export type ClassStep = ClassTeachStep | ClassCheckStep;

export const CHAPTER_KINDS = ["intro", "section", "grammar", "review", "outro"] as const;
export type ClassChapterKind = (typeof CHAPTER_KINDS)[number];

export interface ClassChapter {
  id: string;
  kind: ClassChapterKind;
  titleFa: string;
  steps: ClassStep[];
}

export const BANK_KEYS = ["praise", "streak", "wrong", "dontKnow", "listenAgain", "continue", "waiting", "resume"] as const;
export type ClassBankKey = (typeof BANK_KEYS)[number];
export type ClassBank = Record<ClassBankKey, string[]>;
export const BANK_MIN: Record<ClassBankKey, number> = { praise: 4, streak: 2, wrong: 3, dontKnow: 2, listenAgain: 2, continue: 3, waiting: 1, resume: 1 };

export const LINE_ROLES = ["teach", "quick", "recall", "skip"] as const;
export type ClassLineRoleKind = (typeof LINE_ROLES)[number];
export interface ClassLineRole {
  lineId: string;
  role: ClassLineRoleKind;
  sameAs?: string;
}

export interface SongClass {
  version: 1;
  titleFa: string;
  summaryFa: string;
  goalsFa: string[];
  voices: { teacher: ClassGender; model: ClassGender };
  segments: ClassSegment[];
  bank: ClassBank;
  lineRoles: ClassLineRole[];
  chapters: ClassChapter[];
}

export const CHECK_TYPES = ["choice", "listen", "truefalse", "blank", "match", "order"] as const;
export const ELEMENT_TYPES = ["lyric", "text", "word", "example", "rewrite", "table", "compare", "dialogue", "sound"] as const;

/* ------------------------------------------------------------------ */
/* Labels (Persian / English) for the editor and the simulator          */
/* ------------------------------------------------------------------ */

export const TEACH_KIND_LABELS: Record<ClassTeachKind | "check", { fa: string; en: string }> = {
  intro: { fa: "معرفی", en: "Intro" },
  warmup: { fa: "گرم کردن", en: "Warm-up" },
  line: { fa: "آموزش خط", en: "Line" },
  word: { fa: "لغت", en: "Word" },
  phrase: { fa: "عبارت", en: "Phrase" },
  grammar: { fa: "گرامر", en: "Grammar" },
  rewrite: { fa: "بازنویسی", en: "Rewrite" },
  pronunciation: { fa: "تلفظ", en: "Pronunciation" },
  culture: { fa: "نکتهٔ فرهنگی", en: "Culture" },
  examples: { fa: "مثال‌ها", en: "Examples" },
  practice: { fa: "حالا تو بگو", en: "Practice" },
  recall: { fa: "یادآوری", en: "Recall" },
  recap: { fa: "مرور", en: "Recap" },
  outro: { fa: "پایان", en: "Outro" },
  check: { fa: "سؤال", en: "Check" },
};

export const CHAPTER_KIND_LABELS: Record<ClassChapterKind, { fa: string; en: string }> = {
  intro: { fa: "شروع", en: "Intro" },
  section: { fa: "بخش آهنگ", en: "Song section" },
  grammar: { fa: "گرامر", en: "Grammar" },
  review: { fa: "مرور", en: "Review" },
  outro: { fa: "پایان", en: "Outro" },
};

export const CHECK_TYPE_LABELS: Record<ClassCheckType, { fa: string; en: string }> = {
  choice: { fa: "تستی", en: "Multiple choice" },
  listen: { fa: "بشنو و انتخاب کن", en: "Listen and choose" },
  truefalse: { fa: "درست / غلط", en: "True / false" },
  blank: { fa: "جای خالی", en: "Fill the gap" },
  match: { fa: "وصل کردن", en: "Match" },
  order: { fa: "مرتب‌کردن", en: "Put in order" },
};

export const ELEMENT_TYPE_LABELS: Record<ClassElementType, { fa: string; en: string }> = {
  lyric: { fa: "خط آهنگ", en: "Song line" },
  text: { fa: "متن", en: "Text" },
  word: { fa: "کارت لغت", en: "Word card" },
  example: { fa: "مثال", en: "Example" },
  rewrite: { fa: "بازنویسی", en: "Rewrite" },
  table: { fa: "جدول", en: "Table" },
  compare: { fa: "مقایسه", en: "Compare" },
  dialogue: { fa: "گفت‌وگو", en: "Dialogue" },
  sound: { fa: "تلفظ", en: "Sound" },
};

export const BANK_LABELS: Record<ClassBankKey, { fa: string; en: string }> = {
  praise: { fa: "تشویق (جواب درست)", en: "Praise (correct)" },
  streak: { fa: "سه درست پشت سر هم", en: "Streak (3 in a row)" },
  wrong: { fa: "جواب غلط", en: "Wrong answer" },
  dontKnow: { fa: "«نمی‌دونم»", en: '"I don\'t know"' },
  listenAgain: { fa: "پیش از بازپخش", en: "Before the replay" },
  continue: { fa: "بعد از بازپخش", en: "After the replay" },
  waiting: { fa: "انتظار ۲۰ ثانیه", en: "Waiting (20 s)" },
  resume: { fa: "ادامهٔ کلاس", en: "Resume" },
};

export const LINE_ROLE_LABELS: Record<ClassLineRoleKind, { fa: string; en: string }> = {
  teach: { fa: "آموزش کامل", en: "Teach" },
  quick: { fa: "مرور سریع", en: "Quick" },
  recall: { fa: "یادآوری (تکراری)", en: "Recall (repeat)" },
  skip: { fa: "بدون آموزش", en: "Skip" },
};

/* ------------------------------------------------------------------ */
/* Patterns, numbers                                                    */
/* ------------------------------------------------------------------ */

export const SEGMENT_ID = /^[tm]-[0-9]{3,4}$/;
export const STEP_ID = /^s-[0-9]{3}$/;
export const CHAPTER_ID = /^ch-[0-9]{1,2}$/;
export const ELEMENT_ID = /^b-[0-9]{1,2}$/;

/** Gap between two consecutive audio cues (say / song). */
export const CUE_GAP_MS = 250;
/** One waiting phrase after this long without an answer. */
export const WAIT_PHRASE_AFTER_MS = 20_000;
/** A streak phrase replaces the praise on this many correct answers in a row. */
export const STREAK_EVERY = 3;
/** Song clips: fades. */
export const SONG_FADE_IN_MS = 150;
export const SONG_FADE_OUT_MS = 300;
export const SONG_MAX_LINES = 8;
export const SONG_MAX_MS = 30_000;
/** Chapter card. */
export const CHAPTER_CARD_MS = 1200;

/** Duration of the learner's turn after a model segment (guide §5.2). */
export function pauseForMs(segmentMs: number): number {
  return Math.max(2000, Math.min(12000, Math.round(1.5 * segmentMs + 1000)));
}

/** Estimated length of a segment before its audio exists (guide §7.5). */
export function estimateSegmentMs(segment: Pick<ClassSegment, "track" | "text" | "slow">): number {
  const chars = [...segment.text.trim()].length;
  if (segment.track === "teacher") return Math.round((chars / 13) * 1000);
  if (segment.slow) return Math.round(Math.max(0.8, chars / 8) * 1000);
  return Math.round((chars / 12) * 1000);
}

/** Timing source of one segment in the Studio class store. */
export interface ClassTiming {
  startMs: number;
  endMs: number;
}

export function segmentMs(segment: ClassSegment, timings?: ReadonlyMap<string, ClassTiming> | null): number {
  const timed = timings?.get(segment.id);
  if (timed && timed.endMs > timed.startMs) return timed.endMs - timed.startMs;
  if (typeof segment.startMs === "number" && typeof segment.endMs === "number" && segment.endMs > segment.startMs) return segment.endMs - segment.startMs;
  return estimateSegmentMs(segment);
}

/** The identity of a segment's recording: a different key means the audio no longer matches the text. */
export function segmentKey(segment: Pick<ClassSegment, "track" | "text" | "speaker" | "slow">): string {
  return `${segment.track}|${segment.track === "model" ? (segment.speaker ?? "a") : "-"}|${segment.slow ? 1 : 0}|${segment.text.normalize("NFC").replace(/\s+/g, " ").trim()}`;
}

/**
 * Store key of every segment (by id). Two segments with the same recording
 * identity are two separate recordings, so the 2nd, 3rd… occurrence (in array
 * order) gets `#2`, `#3`… and keeps its own timing.
 */
export function classSegmentKeys(cls: Pick<SongClass, "segments">): Map<string, string> {
  const out = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const segment of cls.segments ?? []) {
    const base = segmentKey(segment);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    out.set(segment.id, count === 1 ? base : `${base}#${count}`);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Walking the class                                                    */
/* ------------------------------------------------------------------ */

export interface StepRef {
  step: ClassStep;
  chapter: ClassChapter;
  chapterIndex: number;
  stepIndex: number;
  /** Index in the whole class. */
  order: number;
}

export function allSteps(cls: SongClass): StepRef[] {
  const out: StepRef[] = [];
  cls.chapters.forEach((chapter, chapterIndex) =>
    (chapter.steps ?? []).forEach((step, stepIndex) => out.push({ step, chapter, chapterIndex, stepIndex, order: out.length })),
  );
  return out;
}

export function isCheckStep(step: ClassStep): step is ClassCheckStep {
  return step.kind === "check";
}

export function segmentMap(cls: SongClass): Map<string, ClassSegment> {
  return new Map((cls.segments ?? []).map((segment) => [segment.id, segment]));
}

/** Every place a segment is used (for the editor and rule S4). */
export interface SegmentUse {
  where: "say" | "pauseFor" | "prompt" | "listen" | "feedback" | "element" | "bank";
  stepId?: string;
  bank?: ClassBankKey;
  cue?: number;
}

export function segmentUses(cls: SongClass): Map<string, SegmentUse[]> {
  const out = new Map<string, SegmentUse[]>();
  const add = (id: string | undefined, use: SegmentUse): void => {
    if (!id) return;
    const list = out.get(id) ?? [];
    list.push(use);
    out.set(id, list);
  };
  for (const { step } of allSteps(cls)) {
    if (isCheckStep(step)) {
      add(step.check?.prompt, { where: "prompt", stepId: step.id });
      if (step.check?.type === "listen") add(step.check.listen, { where: "listen", stepId: step.id });
      add(step.feedback?.correct, { where: "feedback", stepId: step.id });
      add(step.feedback?.wrong, { where: "feedback", stepId: step.id });
      continue;
    }
    (step.cues ?? []).forEach((cue, index) => {
      add(cue.say, { where: "say", stepId: step.id, cue: index });
      add(cue.pauseFor, { where: "pauseFor", stepId: step.id, cue: index });
    });
    for (const element of step.board ?? []) {
      if (element.type === "word" || element.type === "example") add(element.segment, { where: "element", stepId: step.id });
      if (element.type === "dialogue") for (const line of element.lines ?? []) add(line.segment, { where: "element", stepId: step.id });
    }
  }
  for (const key of BANK_KEYS) for (const id of cls.bank?.[key] ?? []) add(id, { where: "bank", bank: key });
  return out;
}

/** Texts a `highlight` can mark on an element (guide §4.10). */
export function elementDisplayTexts(element: ClassElement, lyrics: readonly Pick<LyricLine, "id" | "text">[]): string[] {
  switch (element.type) {
    case "lyric":
      return [lyrics.find((line) => line.id === element.lineId)?.text ?? ""];
    case "text":
    case "word":
    case "example":
      return [element.text];
    case "sound":
      return [element.written, element.spoken];
    case "dialogue":
      return (element.lines ?? []).map((line) => line.text);
    case "table":
      return (element.rows ?? []).flat();
    default:
      return [];
  }
}

/** Next free id like `t-012` / `s-004` / `ch-3` / `b-2` (never reuses an existing one). */
export function nextId(prefix: string, existing: Iterable<string>, width: number): string {
  let max = 0;
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of existing) {
    const match = re.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}-${String(max + 1).padStart(width, "0")}`;
}

export function nextSegmentId(cls: SongClass, track: ClassTrack): string {
  return nextId(
    track === "teacher" ? "t" : "m",
    (cls.segments ?? []).map((segment) => segment.id),
    3,
  );
}

export function nextStepId(cls: SongClass): string {
  return nextId(
    "s",
    allSteps(cls).map((ref) => ref.step.id),
    3,
  );
}

export function nextChapterId(cls: SongClass): string {
  return nextId(
    "ch",
    cls.chapters.map((chapter) => chapter.id),
    1,
  );
}

export function nextElementId(step: ClassTeachStep): string {
  return nextId(
    "b",
    (step.board ?? []).map((element) => element.id),
    1,
  );
}

/* ------------------------------------------------------------------ */
/* Board state (simulator + editor preview + rule S7)                   */
/* ------------------------------------------------------------------ */

export interface BoardState {
  /** Visible element ids of the current step, in show order. */
  visible: string[];
  /** Elements kept from the previous step (keepBoard): drawn, never addressed. */
  kept: ClassElement[];
  highlights: Record<string, string[]>;
  focus: string | null;
  morphed: string[];
}

export function emptyBoard(): BoardState {
  return { visible: [], kept: [], highlights: {}, focus: null, morphed: [] };
}

export function applyBoardOps(state: BoardState, ops: readonly ClassBoardOp[] | undefined): BoardState {
  let next: BoardState = { ...state, visible: [...state.visible], highlights: { ...state.highlights }, morphed: [...state.morphed] };
  for (const op of ops ?? []) {
    switch (op.op) {
      case "show":
        if (op.el && !next.visible.includes(op.el)) next.visible.push(op.el);
        break;
      case "hide":
        if (op.el) {
          next.visible = next.visible.filter((id) => id !== op.el);
          delete next.highlights[op.el];
          if (next.focus === op.el) next.focus = null;
        }
        break;
      case "clear":
        next = { ...emptyBoard() };
        break;
      case "highlight":
        if (op.el && op.text) next.highlights[op.el] = [...(next.highlights[op.el] ?? []), op.text];
        break;
      case "morph":
        if (op.el && !next.morphed.includes(op.el)) next.morphed.push(op.el);
        break;
      case "focus":
        if (op.el) next.focus = op.el;
        break;
      case "unfocus":
        next.focus = null;
        break;
    }
  }
  return next;
}

/** The board of a step right before cue `cueIndex` (replay rebuilds it silently). */
export function boardBeforeCue(step: ClassTeachStep, cueIndex: number, kept: ClassElement[] = []): BoardState {
  let state: BoardState = { ...emptyBoard(), kept };
  for (const cue of (step.cues ?? []).slice(0, Math.max(0, cueIndex))) state = applyBoardOps(state, cue.board);
  return state;
}

/** Board at the start of a step: wiped unless `keepBoard`, then the previous step's visible elements stay (not addressable). */
export function boardAtStepStart(previous: { step: ClassTeachStep; state: BoardState } | null, step: ClassTeachStep): BoardState {
  if (!step.keepBoard || !previous) return emptyBoard();
  const byId = new Map((previous.step.board ?? []).map((element) => [element.id, element]));
  const kept = [...previous.state.kept, ...previous.state.visible.map((id) => byId.get(id)).filter((element): element is ClassElement => !!element)];
  return { ...emptyBoard(), kept };
}

/* ------------------------------------------------------------------ */
/* Bank rotation, replay plan, answers                                  */
/* ------------------------------------------------------------------ */

/** Random without repetition until every phrase was played once; never the same phrase twice in a row. */
export class BankRotator {
  private queues = new Map<ClassBankKey, string[]>();
  private last = new Map<ClassBankKey, string>();
  constructor(
    private readonly bank: ClassBank,
    private readonly random: () => number = Math.random,
  ) {}

  next(key: ClassBankKey): string | null {
    const all = this.bank[key] ?? [];
    if (all.length === 0) return null;
    let queue = this.queues.get(key) ?? [];
    if (queue.length === 0) {
      queue = [...all];
      for (let index = queue.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(this.random() * (index + 1));
        [queue[index], queue[swap]] = [queue[swap], queue[index]];
      }
      const previous = this.last.get(key);
      if (queue.length > 1 && queue[0] === previous) [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
    }
    const pick = queue.shift()!;
    this.queues.set(key, queue);
    this.last.set(key, pick);
    return pick;
  }
}

/** Replays after a wrong answer: the wrong match pairs' own replays (deduplicated), else the step's (guide §5.5). */
export function replayPlan(step: ClassCheckStep, wrongPairIds: readonly string[] = []): ClassReplay[] {
  if (step.check.type === "match" && wrongPairIds.length) {
    const seen = new Set<string>();
    const out: ClassReplay[] = [];
    for (const pair of step.check.pairs) {
      if (!wrongPairIds.includes(pair.id)) continue;
      for (const replay of pair.replay ?? []) {
        const key = `${replay.step}:${replay.fromCue ?? ""}:${replay.toCue ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(replay);
      }
    }
    if (out.length) return out;
  }
  return step.replay ?? [];
}

/** Typed `blank` answers (guide §5.6): the app's normalizeAnswer plus quotes and spaces. */
export function normalizeClassAnswer(value: string, locale = "en-GB"): string {
  let text = value.normalize("NFC").replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  try {
    text = text.toLocaleLowerCase(locale);
  } catch {
    text = text.toLowerCase();
  }
  return text.replace(/[.!?,…]+$/u, "").trimEnd();
}

/** A shuffle that never equals the original order (order checks). */
export function shuffleNotIdentity<T>(items: readonly T[], random: () => number = Math.random): T[] {
  if (items.length < 2) return [...items];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    if (copy.some((item, index) => item !== items[index])) return copy;
  }
  return [...items.slice(1), items[0]];
}

/* ------------------------------------------------------------------ */
/* Estimates                                                            */
/* ------------------------------------------------------------------ */

export interface SongClock {
  /** Lyric line start/end in the song (ms); missing = 4 s per line. */
  lineTimes?: ReadonlyMap<string, { startMs: number; endMs: number | null }>;
}

export function songClipMs(lyrics: readonly Pick<LyricLine, "id">[], from: string, to: string | undefined, clock?: SongClock): number {
  const ids = lyrics.map((line) => line.id);
  const a = ids.indexOf(from);
  const b = to ? ids.indexOf(to) : a;
  if (a < 0 || b < a) return 4000;
  const times = clock?.lineTimes;
  const start = times?.get(ids[a])?.startMs;
  const endLine = times?.get(ids[b]);
  const end = endLine?.endMs ?? (b + 1 < ids.length ? times?.get(ids[b + 1])?.startMs : undefined);
  if (typeof start === "number" && typeof end === "number" && end > start) return Math.min(SONG_MAX_MS, end - start);
  return (b - a + 1) * 4000;
}

export interface ClassEstimate {
  fullMs: number;
  quickMs: number;
  /** Start of each step in the full class (ms from the start). */
  stepStartMs: Map<string, number>;
  stepMs: Map<string, number>;
  checks: number;
  quickChecks: number;
  pauseFor: number;
  checkTypes: Record<ClassCheckType, number>;
  teacherChars: number;
  modelChars: number;
}

export function teachStepMs(
  step: ClassTeachStep,
  segments: ReadonlyMap<string, ClassSegment>,
  lyrics: readonly Pick<LyricLine, "id">[],
  timings?: ReadonlyMap<string, ClassTiming> | null,
  clock?: SongClock,
): number {
  let total = 0;
  let previousAudio = false;
  for (const cue of step.cues ?? []) {
    const audio = !!cue.say || !!cue.song;
    if (audio && previousAudio) total += CUE_GAP_MS;
    if (cue.say) {
      const segment = segments.get(cue.say);
      total += segment ? segmentMs(segment, timings) : 0;
    } else if (cue.song) total += songClipMs(lyrics, cue.song, cue.songTo, clock);
    else if (typeof cue.pauseMs === "number") total += cue.pauseMs;
    else if (cue.pauseFor) {
      const segment = segments.get(cue.pauseFor);
      total += pauseForMs(segment ? segmentMs(segment, timings) : 1000);
    }
    previousAudio = audio;
  }
  return total;
}

export function checkStepMs(step: ClassCheckStep, segments: ReadonlyMap<string, ClassSegment>, timings?: ReadonlyMap<string, ClassTiming> | null): number {
  const prompt = segments.get(step.check?.prompt);
  return (prompt ? segmentMs(prompt, timings) : 0) + 11_000;
}

export function estimateClass(
  cls: SongClass,
  lyrics: readonly Pick<LyricLine, "id">[],
  timings?: ReadonlyMap<string, ClassTiming> | null,
  clock?: SongClock,
): ClassEstimate {
  const segments = segmentMap(cls);
  const stepStartMs = new Map<string, number>();
  const stepMs = new Map<string, number>();
  const checkTypes = Object.fromEntries(CHECK_TYPES.map((type) => [type, 0])) as Record<ClassCheckType, number>;
  let full = 0;
  let quick = 0;
  let checks = 0;
  let quickChecks = 0;
  let pauseFor = 0;
  cls.chapters.forEach((chapter) => {
    full += CHAPTER_CARD_MS;
    quick += CHAPTER_CARD_MS;
    for (const step of chapter.steps ?? []) {
      stepStartMs.set(step.id, full);
      const ms = isCheckStep(step) ? checkStepMs(step, segments, timings) : teachStepMs(step, segments, lyrics, timings, clock);
      stepMs.set(step.id, ms);
      full += ms;
      if (!step.optional) quick += ms;
      if (isCheckStep(step)) {
        checks += 1;
        if (step.check?.type in checkTypes) checkTypes[step.check.type] += 1;
        if (!step.optional) quickChecks += 1;
      } else pauseFor += (step.cues ?? []).filter((cue) => cue.pauseFor).length;
    }
  });
  let teacherChars = 0;
  let modelChars = 0;
  for (const segment of cls.segments ?? []) {
    const chars = [...(segment.text ?? "")].length;
    if (segment.track === "teacher") teacherChars += chars;
    else modelChars += chars;
  }
  return { fullMs: full, quickMs: quick, stepStartMs, stepMs, checks, quickChecks, pauseFor, checkTypes, teacherChars, modelChars };
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Semantic rules S1–S16 (errors)                                       */
/* ------------------------------------------------------------------ */

const PERSIAN = /[\u0600-\u06FF]/;
const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function issue(path: string, message: string, severity: Issue["severity"] = "error"): Issue {
  return { path, message, severity };
}

export function stepPath(stepId: string): string {
  return `class.steps.${stepId}`;
}

/** Step id named in an issue path (for the editor's "go to" link). */
export function issueStepId(path: string): string | null {
  return /class\.steps\.(s-[0-9]{3})/.exec(path)?.[1] ?? null;
}

export function issueSegmentId(path: string): string | null {
  return /class\.segments\.([tm]-[0-9]{3,4})/.exec(path)?.[1] ?? null;
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) out.add(value);
    seen.add(value);
  }
  return [...out];
}

/** Kinds' requirements (guide §4.6). */
function kindProblems(step: ClassTeachStep): string | null {
  const board = step.board ?? [];
  const cues = step.cues ?? [];
  const has = (type: ClassElementType): boolean => board.some((element) => element.type === type);
  switch (step.kind) {
    case "line": {
      const lines = step.about?.lineIds ?? [];
      if (!lines.length) return "a line step needs about.lineIds";
      if (!board.some((element) => element.type === "lyric" && lines.includes(element.lineId))) return "a line step needs a lyric element of its lines";
      if (!cues.some((cue) => cue.song)) return "a line step needs a song cue";
      return null;
    }
    case "word":
      return has("word") ? null : "a word step needs a word element";
    case "phrase":
      return has("word") || has("example") ? null : "a phrase step needs a word or example element";
    case "grammar":
      return board.some((element) => (element.type === "text" && element.style === "rule") || element.type === "table" || element.type === "compare")
        ? null
        : "a grammar step needs a rule text, a table or a compare element";
    case "rewrite": {
      const rewrites = board.filter((element) => element.type === "rewrite").map((element) => element.id);
      if (!rewrites.length) return "a rewrite step needs a rewrite element";
      const morphed = cues.some((cue) => (cue.board ?? []).some((op) => op.op === "morph" && op.el && rewrites.includes(op.el)));
      return morphed ? null : "a rewrite step needs a morph op on its rewrite";
    }
    case "pronunciation":
      return has("sound") || cues.some((cue) => cue.pauseFor) ? null : "a pronunciation step needs a sound element or a repeat (pauseFor)";
    case "examples":
      return has("example") || has("dialogue") ? null : "an examples step needs an example or dialogue element";
    case "practice":
      return cues.some((cue) => cue.wait === "tap") ? null : "a practice step needs a wait cue";
    default:
      return null;
  }
}

export interface ClassRuleContext {
  lyrics: readonly LyricLine[];
  targetLanguage: string;
  lexemeIds: ReadonlySet<string>;
  grammarIds: ReadonlySet<string>;
  idiomIds: ReadonlySet<string>;
  sentenceIds: ReadonlySet<string>;
}

export function ruleContext(content: DraftContent): ClassRuleContext {
  return {
    lyrics: content.lyrics ?? [],
    targetLanguage: content.targetLanguage,
    lexemeIds: new Set((content.vocabulary ?? []).map((word) => word.lexemeId)),
    grammarIds: new Set((content.grammar ?? []).map((item) => item.id)),
    idiomIds: new Set((content.idioms ?? []).map((item) => item.id)),
    sentenceIds: new Set((content.sentences ?? []).map((item) => item.id)),
  };
}

/** S1–S16. Never throws on a malformed class (the schema reports the shape). */
export function validateClassSemantics(cls: SongClass, ctx: ClassRuleContext): Issue[] {
  const out: Issue[] = [];
  const segments = cls.segments ?? [];
  const byId = new Map<string, ClassSegment>();
  const lineIds = ctx.lyrics.map((line) => line.id);
  const lineSet = new Set(lineIds);

  // S1 + S2 + S3 segments
  for (const id of duplicates(segments.map((segment) => segment.id))) out.push(issue(`class.segments.${id}`, `S1 duplicate segment id ${id}`));
  for (const segment of segments) {
    byId.set(segment.id, segment);
    const path = `class.segments.${segment.id}`;
    if (segment.id?.[0] !== segment.track?.[0])
      out.push(issue(path, `S2 segment ${segment.id}: the id prefix (t-/m-) must match the track (${segment.track})`));
    if (segment.track === "teacher" && (segment.speaker !== undefined || segment.slow !== undefined))
      out.push(issue(path, `S2 segment ${segment.id}: speaker/slow are for the model track only`));
    if (segment.track === "teacher" && !PERSIAN.test(segment.text ?? "")) out.push(issue(path, `S3 teacher segment ${segment.id} has no Persian letter`));
    if (segment.track === "model" && ARABIC_SCRIPT.test(segment.text ?? ""))
      out.push(issue(path, `S3 model segment ${segment.id} contains Persian/Arabic letters`));
  }
  const isTrack = (id: string | undefined, track: ClassTrack): boolean => !!id && byId.get(id)?.track === track;
  const exists = (id: string | undefined): boolean => !!id && byId.has(id);

  // S5 bank
  const bankOwner = new Map<string, ClassBankKey>();
  for (const key of BANK_KEYS) {
    for (const id of cls.bank?.[key] ?? []) {
      if (!exists(id)) out.push(issue(`class.bank.${key}`, `S5 bank ${key}: unknown segment ${id}`));
      else if (!isTrack(id, "teacher")) out.push(issue(`class.bank.${key}`, `S5 bank ${key}: ${id} is not a teacher segment`));
      const owner = bankOwner.get(id);
      if (owner && owner !== key) out.push(issue(`class.bank.${key}`, `S5 segment ${id} is in two bank keys (${owner}, ${key})`));
      bankOwner.set(id, key);
    }
  }

  // S1 chapters / steps, S12
  const chapters = cls.chapters ?? [];
  for (const id of duplicates(chapters.map((chapter) => chapter.id))) out.push(issue("class.chapters", `S1 duplicate chapter id ${id}`));
  chapters.forEach((chapter, index) => {
    const first = index === 0;
    const last = index === chapters.length - 1;
    if (first && chapter.kind !== "intro") out.push(issue(`class.chapters.${chapter.id}`, "S12 the first chapter must be intro"));
    if (last && chapter.kind !== "outro") out.push(issue(`class.chapters.${chapter.id}`, "S12 the last chapter must be outro"));
    if (!first && chapter.kind === "intro") out.push(issue(`class.chapters.${chapter.id}`, "S12 intro is only the first chapter"));
    if (!last && chapter.kind === "outro") out.push(issue(`class.chapters.${chapter.id}`, "S12 outro is only the last chapter"));
    const firstStep = chapter.steps?.[0];
    if (firstStep && !isCheckStep(firstStep) && firstStep.keepBoard)
      out.push(issue(stepPath(firstStep.id), `S12 keepBoard is not allowed on the first step of a chapter (${firstStep.id})`));
  });
  const refs = allSteps(cls);
  for (const id of duplicates(refs.map((ref) => ref.step.id))) out.push(issue(stepPath(id), `S1 duplicate step id ${id}`));
  const order = new Map(refs.map((ref) => [ref.step.id, ref.order]));
  const stepById = new Map(refs.map((ref) => [ref.step.id, ref.step]));

  // S10 about
  const checkAbout = (about: ClassAbout | undefined, path: string): void => {
    if (!about) return;
    for (const id of about.lineIds ?? []) if (!lineSet.has(id)) out.push(issue(path, `S10 about.lineIds: unknown line ${id}`));
    for (const id of about.lexemeIds ?? []) if (!ctx.lexemeIds.has(id)) out.push(issue(path, `S10 about.lexemeIds: unknown lexeme ${id}`));
    for (const id of about.grammarIds ?? []) if (!ctx.grammarIds.has(id)) out.push(issue(path, `S10 about.grammarIds: unknown grammar ${id}`));
    for (const id of about.idiomIds ?? []) if (!ctx.idiomIds.has(id)) out.push(issue(path, `S10 about.idiomIds: unknown idiom ${id}`));
    for (const id of about.sentenceIds ?? []) if (!ctx.sentenceIds.has(id)) out.push(issue(path, `S10 about.sentenceIds: unknown sentence ${id}`));
  };

  const checkReplay = (replay: ClassReplay, checkStep: ClassCheckStep, path: string): void => {
    const target = stepById.get(replay.step);
    if (!target) {
      out.push(issue(path, `S14 replay: unknown step ${replay.step}`));
      return;
    }
    if (isCheckStep(target)) {
      out.push(issue(path, `S14 replay: ${replay.step} is a check, not a teaching step`));
      return;
    }
    if ((order.get(replay.step) ?? 0) >= (order.get(checkStep.id) ?? 0))
      out.push(issue(path, `S14 replay: ${replay.step} does not come before ${checkStep.id}`));
    const cues = target.cues ?? [];
    const from = replay.fromCue ?? 0;
    const to = replay.toCue ?? cues.length - 1;
    if (!(from >= 0 && from <= to && to < cues.length)) {
      out.push(issue(path, `S14 replay ${replay.step}: cue range ${from}–${to} is outside 0–${cues.length - 1}`));
      return;
    }
    if (!cues.slice(from, to + 1).some((cue) => cue.say || cue.song))
      out.push(issue(path, `S14 replay ${replay.step} ${from}–${to}: the range has no say or song cue`));
    if (target.optional && !checkStep.optional) out.push(issue(path, `S14 replay: a non-optional check cannot replay the optional step ${replay.step}`));
  };

  refs.forEach(({ step, order: index }) => {
    const path = stepPath(step.id);
    checkAbout(step.about, path);
    if (step.kind === "intro" && index !== 0) out.push(issue(path, "S11 intro is only the first step of the class"));
    if (step.kind === "outro" && index !== refs.length - 1) out.push(issue(path, "S11 outro is only the last step of the class"));

    if (isCheckStep(step)) {
      const check = step.check;
      if (!check) return;
      if (!isTrack(check.prompt, "teacher")) out.push(issue(path, `S13 prompt ${check.prompt} must be a teacher segment`));
      for (const key of ["correct", "wrong"] as const) {
        const id = step.feedback?.[key];
        if (id !== undefined && !isTrack(id, "teacher")) out.push(issue(path, `S13 feedback.${key} ${id} must be a teacher segment`));
      }
      if (check.type === "listen" && !isTrack(check.listen, "model")) out.push(issue(path, `S13 listen ${check.listen} must be a model segment`));
      if (check.type === "choice" || check.type === "listen") {
        const ids = (check.options ?? []).map((option) => option.id);
        for (const id of duplicates(ids)) out.push(issue(path, `S1 duplicate option id ${id}`));
        if (!ids.includes(check.correctId)) out.push(issue(path, `S13 correctId ${check.correctId} is not an option`));
        if (duplicates((check.options ?? []).map((option) => option.text.trim())).length) out.push(issue(path, "S13 option texts must be distinct"));
      }
      if (check.type === "blank") {
        const count = (check.text ?? "").split("___").length - 1;
        if (count !== 1 || /_{4,}/.test(check.text ?? "")) out.push(issue(path, "S13 blank text needs exactly one ___ (three underscores)"));
        if (duplicates(check.answers ?? []).length) out.push(issue(path, "S13 blank answers must be distinct"));
        if (check.options) {
          if (duplicates(check.options).length) out.push(issue(path, "S13 blank options must be distinct"));
          if (!check.options.includes(check.answers?.[0])) out.push(issue(path, "S13 blank options must contain answers[0]"));
          if ((check.answers ?? []).slice(1).some((answer) => check.options!.includes(answer)))
            out.push(issue(path, "S13 blank options may contain only one accepted answer"));
        }
      }
      if (check.type === "match") {
        const pairs = check.pairs ?? [];
        for (const id of duplicates(pairs.map((pair) => pair.id))) out.push(issue(path, `S1 duplicate pair id ${id}`));
        if (duplicates(pairs.map((pair) => pair.left.trim())).length) out.push(issue(path, "S13 match: left items must be distinct"));
        if (duplicates(pairs.map((pair) => pair.right.trim())).length) out.push(issue(path, "S13 match: right items must be distinct"));
        pairs.forEach((pair) => (pair.replay ?? []).forEach((replay) => checkReplay(replay, step, `${path}.pairs.${pair.id}`)));
      }
      if (check.type === "order") {
        const chunks = check.chunks ?? [];
        for (const id of duplicates(chunks.map((chunk) => chunk.id))) out.push(issue(path, `S1 duplicate chunk id ${id}`));
        if (duplicates(chunks.map((chunk) => chunk.text.trim())).length) out.push(issue(path, "S13 order chunk texts must be distinct"));
      }
      (step.replay ?? []).forEach((replay) => checkReplay(replay, step, path));
      return;
    }

    // Teaching step
    const board = step.board ?? [];
    const elements = new Map(board.map((element) => [element.id, element]));
    for (const id of duplicates(board.map((element) => element.id))) out.push(issue(path, `S1 duplicate board element id ${id}`));
    for (const element of board) {
      if (element.type === "lyric" && !lineSet.has(element.lineId)) out.push(issue(path, `S10 lyric element ${element.id}: unknown line ${element.lineId}`));
      if (element.type === "word" && element.lexemeId && !ctx.lexemeIds.has(element.lexemeId))
        out.push(issue(path, `S10 word ${element.id}: unknown lexeme ${element.lexemeId}`));
      if ((element.type === "word" || element.type === "example") && element.segment && !isTrack(element.segment, "model"))
        out.push(issue(path, `S6 element ${element.id}: segment ${element.segment} must be a model segment`));
      if (element.type === "dialogue")
        for (const line of element.lines ?? [])
          if (line.segment && !isTrack(line.segment, "model"))
            out.push(issue(path, `S6 dialogue ${element.id}: segment ${line.segment} must be a model segment`));
      if (element.type === "rewrite") {
        for (const side of ["from", "to"] as const)
          for (const id of duplicates((element[side] ?? []).map((chunk) => chunk.id)))
            out.push(issue(path, `S1 rewrite ${element.id}: duplicate chunk ${id} in ${side}`));
        const from = new Map((element.from ?? []).map((chunk) => [chunk.id, chunk]));
        for (const chunk of element.to ?? []) {
          const before = from.get(chunk.id);
          if (before && before.text !== chunk.text && chunk.mark !== "changed" && before.mark !== "changed")
            out.push(issue(path, `S16 rewrite ${element.id}: chunk ${chunk.id} changes its text, so it needs mark "changed"`));
        }
        if ((element.from ?? []).some((chunk) => chunk.mark === "added")) out.push(issue(path, `S16 rewrite ${element.id}: "added" belongs in to`));
        if ((element.to ?? []).some((chunk) => chunk.mark === "removed")) out.push(issue(path, `S16 rewrite ${element.id}: "removed" belongs in from`));
      }
      if (element.type === "table" && (element.rows ?? []).some((row) => row.length !== (element.columns ?? []).length))
        out.push(issue(path, `S6 table ${element.id}: every row needs as many cells as columns`));
    }
    const shown = new Set<string>();
    const said = new Set<string>();
    let audio = false;
    (step.cues ?? []).forEach((cue, cueIndex) => {
      const cuePath = `${path}.cues[${cueIndex}]`;
      const actions = (["say", "song", "pauseMs", "pauseFor", "wait"] as const).filter((key) => cue[key] !== undefined);
      if (actions.length > 1) out.push(issue(cuePath, `S6 cue ${cueIndex} has more than one action (${actions.join(", ")})`));
      if (cue.songTo !== undefined && cue.song === undefined) out.push(issue(cuePath, `S6 cue ${cueIndex}: songTo needs song`));
      if (!actions.length && !(cue.board ?? []).length) out.push(issue(cuePath, `S6 cue ${cueIndex} does nothing (no action, no board op)`));
      for (const op of cue.board ?? []) {
        const element = op.el ? elements.get(op.el) : undefined;
        if (op.op === "clear" || op.op === "unfocus") {
          if (op.el !== undefined || op.text !== undefined) out.push(issue(cuePath, `S7 ${op.op} takes no el/text`));
          if (op.op === "clear") shown.clear();
          continue;
        }
        if (!op.el || !element) {
          out.push(issue(cuePath, `S7 ${op.op}: unknown element ${op.el ?? "(none)"} in this step`));
          continue;
        }
        if (op.op === "show") {
          shown.add(op.el);
          if (op.text !== undefined) out.push(issue(cuePath, "S7 show takes no text"));
          continue;
        }
        if (!shown.has(op.el)) out.push(issue(cuePath, `S7 ${op.op} on ${op.el} before it is shown`));
        if (op.op === "highlight") {
          if (element.type === "rewrite" || element.type === "compare") out.push(issue(cuePath, `S7 highlight is not allowed on a ${element.type}`));
          else if (!op.text || !elementDisplayTexts(element, ctx.lyrics).some((text) => text.includes(op.text!)))
            out.push(issue(cuePath, `S7 highlight "${op.text ?? ""}" is not part of ${op.el}`));
        } else if (op.text !== undefined) out.push(issue(cuePath, `S7 ${op.op} takes no text`));
        if (op.op === "morph" && element.type !== "rewrite") out.push(issue(cuePath, `S7 morph only works on a rewrite (${op.el} is ${element.type})`));
        if (op.op === "hide") shown.delete(op.el);
      }
      if (cue.say !== undefined) {
        audio = true;
        if (!exists(cue.say)) out.push(issue(cuePath, `S6 say: unknown segment ${cue.say}`));
        said.add(cue.say);
      }
      if (cue.song !== undefined) {
        audio = true;
        const a = lineIds.indexOf(cue.song);
        const b = cue.songTo !== undefined ? lineIds.indexOf(cue.songTo) : a;
        if (a < 0) out.push(issue(cuePath, `S6 song: unknown line ${cue.song}`));
        else if (b < 0) out.push(issue(cuePath, `S6 songTo: unknown line ${cue.songTo}`));
        else if (b < a) out.push(issue(cuePath, "S6 songTo comes before song"));
        else if (b - a + 1 > SONG_MAX_LINES) out.push(issue(cuePath, `S6 a song clip is at most ${SONG_MAX_LINES} lines`));
      }
      if (cue.pauseFor !== undefined) {
        if (!isTrack(cue.pauseFor, "model")) out.push(issue(cuePath, `S6 pauseFor ${cue.pauseFor} must be a model segment`));
        else if (!said.has(cue.pauseFor)) out.push(issue(cuePath, `S6 pauseFor ${cue.pauseFor} must be said earlier in this step`));
      }
    });
    for (const element of board) {
      const everShown = (step.cues ?? []).some((cue) => (cue.board ?? []).some((op) => op.op === "show" && op.el === element.id));
      if (!everShown) out.push(issue(path, `S8 element ${element.id} is never shown`));
    }
    if (!audio) out.push(issue(path, "S9 a teaching step needs at least one say or song cue"));
    const problem = kindProblems(step);
    if (problem) out.push(issue(path, `S11 ${problem}`));
  });

  // S4 unused segments
  const uses = segmentUses(cls);
  for (const segment of segments) if (!uses.has(segment.id)) out.push(issue(`class.segments.${segment.id}`, `S4 segment ${segment.id} is never used`));

  // S15 line roles
  const roles = cls.lineRoles ?? [];
  for (const id of duplicates(roles.map((role) => role.lineId))) out.push(issue("class.lineRoles", `S15 line ${id} has two roles`));
  const roleOf = new Map(roles.map((role) => [role.lineId, role]));
  for (const id of lineIds) if (!roleOf.has(id)) out.push(issue("class.lineRoles", `S15 line ${id} has no role`));
  const taught = new Set(refs.flatMap((ref) => (isCheckStep(ref.step) ? [] : (ref.step.about?.lineIds ?? []))));
  for (const role of roles) {
    if (!lineSet.has(role.lineId)) {
      out.push(issue("class.lineRoles", `S15 unknown line ${role.lineId}`));
      continue;
    }
    if (role.role === "recall") {
      const target = role.sameAs ? roleOf.get(role.sameAs) : undefined;
      if (!role.sameAs) out.push(issue("class.lineRoles", `S15 recall line ${role.lineId} needs sameAs`));
      else if (lineIds.indexOf(role.sameAs) < 0 || lineIds.indexOf(role.sameAs) >= lineIds.indexOf(role.lineId))
        out.push(issue("class.lineRoles", `S15 ${role.lineId}: sameAs ${role.sameAs} must be an earlier line`));
      else if (!target || (target.role !== "teach" && target.role !== "quick"))
        out.push(issue("class.lineRoles", `S15 ${role.lineId}: sameAs ${role.sameAs} must be a teach or quick line`));
    } else if (role.sameAs !== undefined) out.push(issue("class.lineRoles", `S15 ${role.lineId}: sameAs is only for recall`));
    const line = ctx.lyrics.find((item) => item.id === role.lineId);
    if (line?.language && line.language !== ctx.targetLanguage && role.role !== "skip" && role.role !== "quick")
      out.push(issue("class.lineRoles", `S15 ${role.lineId} is in another language: only skip or quick`));
    if ((role.role === "teach" || role.role === "quick") && !taught.has(role.lineId))
      out.push(issue("class.lineRoles", `S15 ${role.role} line ${role.lineId} is not in about.lineIds of any teaching step`));
  }
  return out;
}

/** L2: published timings inside each track, ascending in array order. */
export function validateClassTimings(cls: SongClass, durations: { teacher: number; model: number }): Issue[] {
  const out: Issue[] = [];
  for (const track of ["teacher", "model"] as const) {
    let previous: ClassSegment | null = null;
    for (const segment of (cls.segments ?? []).filter((item) => item.track === track)) {
      const { startMs, endMs } = segment;
      if (typeof startMs !== "number" || typeof endMs !== "number") {
        out.push(issue(`class.segments.${segment.id}`, `L2 segment ${segment.id} has no timing`));
        continue;
      }
      if (!(startMs >= 0 && startMs < endMs && endMs <= durations[track]))
        out.push(issue(`class.segments.${segment.id}`, `L2 segment ${segment.id} ${startMs}–${endMs} is outside the ${track} audio (${durations[track]} ms)`));
      if (previous && typeof previous.startMs === "number" && typeof previous.endMs === "number") {
        if (startMs <= previous.startMs) out.push(issue(`class.segments.${segment.id}`, `L2 segment ${segment.id} does not start after ${previous.id}`));
        else if (previous.endMs > startMs) out.push(issue(`class.segments.${segment.id}`, `L2 segment ${previous.id} overlaps ${segment.id}`));
      }
      previous = segment;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Uniqueness U1–U6                                                     */
/* ------------------------------------------------------------------ */

/** Comparable text (guide §9.3). */
export function uniqueNorm(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/\u200c/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text: string): string[] {
  const norm = uniqueNorm(text);
  return norm ? norm.split(" ") : [];
}

function trigrams(list: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (let index = 0; index + 2 < list.length; index += 1) out.add(`${list[index]} ${list[index + 1]} ${list[index + 2]}`);
  return out;
}

interface SourceText {
  where: string;
  text: string;
}

/** Texts of the other sections a class must not copy. */
export function uniquenessSources(content: DraftContent): SourceText[] {
  const out: SourceText[] = [];
  const add = (where: string, text: string | undefined): void => {
    if (text && text.trim()) out.push({ where, text });
  };
  const cell = (value: unknown): string =>
    typeof value === "string"
      ? value
      : value && typeof value === "object"
        ? `${(value as { fa?: string }).fa ?? ""} ${(value as { en?: string }).en ?? ""}`
        : "";
  for (const word of content.vocabulary ?? []) {
    add(`vocabulary ${word.lexemeId}`, word.example?.text);
    add(`vocabulary ${word.lexemeId}`, word.example?.translationFa);
    for (const related of [...(word.synonyms ?? []), ...(word.antonyms ?? [])]) add(`vocabulary ${word.lexemeId}`, related.noteFa);
  }
  for (const item of content.grammar ?? []) {
    for (const text of [
      item.titleFa,
      item.bodyFa,
      item.takeawayFa,
      item.example?.text,
      item.example?.translationFa,
      item.check?.promptFa,
      item.check?.answerFa,
    ])
      add(`grammar ${item.id}`, text);
    for (const table of item.tables ?? []) for (const row of table.rows ?? []) for (const value of row) add(`grammar ${item.id} table`, cell(value));
  }
  for (const item of content.idioms ?? []) add(`idiom ${item.id}`, item.contextFa);
  for (const item of content.sentences ?? []) add(`sentence ${item.id}`, item.contextFa);
  for (const question of content.questions ?? []) {
    add(`question ${question.id}`, question.promptFa);
    add(`question ${question.id}`, question.explanationFa);
    add(`question ${question.id}`, question.context);
    if (question.type === "choice") for (const option of question.options) add(`question ${question.id}`, option.fa);
    if (question.type === "typing") for (const accepted of question.accepted) add(`question ${question.id}`, accepted);
    if (question.type === "order") add(`question ${question.id}`, question.chunks.map((chunk) => chunk.text).join(" "));
  }
  for (const table of content.vocabularyTables ?? [])
    for (const row of table.rows ?? []) for (const value of row) if (words(cell(value)).length > 3) add("vocabulary table", cell(value));
  for (const page of content.story?.pages ?? [])
    for (const line of page.lines) {
      add("story", line.text);
      add("story", line.translationFa);
    }
  const highlights = content.highlights as Record<string, { reasonFa?: string }[] | undefined> | undefined;
  if (highlights) for (const list of Object.values(highlights)) for (const entry of list ?? []) add("highlights", entry?.reasonFa);
  for (const line of content.lyrics ?? []) {
    add(`lyrics ${line.id} translation`, line.translationFa);
    add(`lyrics ${line.id} translation`, line.translationEn);
  }
  return out;
}

/** Displayed / spoken texts of the class (bank excluded), with where they live. */
export function classTexts(cls: SongClass): SourceText[] {
  const out: SourceText[] = [];
  const bank = new Set(BANK_KEYS.flatMap((key) => cls.bank?.[key] ?? []));
  for (const segment of cls.segments ?? []) if (!bank.has(segment.id)) out.push({ where: `class.segments.${segment.id}`, text: segment.text });
  for (const { step } of allSteps(cls)) {
    const path = stepPath(step.id);
    if (isCheckStep(step)) {
      const check = step.check;
      if (!check) continue;
      out.push({ where: path, text: check.questionFa }, { where: path, text: check.explainFa });
      if (check.type === "choice" || check.type === "listen") for (const option of check.options ?? []) out.push({ where: path, text: option.text });
      if (check.type === "truefalse") out.push({ where: path, text: check.statement });
      if (check.type === "blank") {
        out.push({ where: path, text: check.text.replace("___", (check.answers ?? [])[0] ?? "") });
        for (const answer of check.answers ?? []) out.push({ where: path, text: answer });
      }
      if (check.type === "match") for (const pair of check.pairs ?? []) out.push({ where: path, text: pair.left }, { where: path, text: pair.right });
      if (check.type === "order") out.push({ where: path, text: (check.chunks ?? []).map((chunk) => chunk.text).join(" ") });
      continue;
    }
    for (const element of step.board ?? []) {
      switch (element.type) {
        case "text":
          out.push({ where: path, text: element.text });
          break;
        case "word":
          out.push({ where: path, text: element.meaningFa }, { where: path, text: element.noteFa ?? "" });
          break;
        case "example":
          out.push({ where: path, text: element.text }, { where: path, text: element.meaningFa });
          break;
        case "rewrite":
          out.push({ where: path, text: (element.to ?? []).map((chunk) => chunk.text).join(" ") }, { where: path, text: element.noteFa ?? "" });
          break;
        case "table":
          for (const row of element.rows ?? []) out.push({ where: path, text: row.join(" ") });
          break;
        case "compare":
          for (const item of element.items ?? []) out.push({ where: path, text: item.text }, { where: path, text: item.noteFa ?? "" });
          break;
        case "dialogue":
          for (const line of element.lines ?? []) out.push({ where: path, text: line.text }, { where: path, text: line.meaningFa });
          break;
        case "sound":
          out.push({ where: path, text: element.noteFa ?? "" });
          break;
      }
    }
  }
  return out.filter((entry) => entry.text && entry.text.trim());
}

function isLyricQuote(norm: string, lyrics: readonly string[]): boolean {
  return lyrics.some((line) => line === norm || (norm.length > 0 && line.includes(norm)));
}

/** U1–U6. U1, U4, U6 are errors; U2, U3, U5 warnings (errors in strict mode). */
export function validateClassUniqueness(cls: SongClass, content: DraftContent, strict = false): Issue[] {
  const out: Issue[] = [];
  const soft: Issue["severity"] = strict ? "error" : "warning";
  const lyrics = (content.lyrics ?? []).map((line) => uniqueNorm(line.text));
  const sources = uniquenessSources(content).map((source) => ({ ...source, norm: uniqueNorm(source.text), grams: trigrams(words(source.text)) }));
  const exact = new Map<string, string>();
  for (const source of sources) if (!source.where.includes("translation") && !exact.has(source.norm)) exact.set(source.norm, source.where);
  const translations = sources.filter((source) => source.where.includes("translation"));
  const reported = new Set<string>();
  for (const entry of classTexts(cls)) {
    const norm = uniqueNorm(entry.text);
    const list = words(entry.text);
    if (list.length <= 3 || isLyricQuote(norm, lyrics)) continue;
    const key = `${entry.where}|${norm}`;
    if (reported.has(key)) continue;
    const copied = exact.get(norm);
    if (copied) {
      reported.add(key);
      out.push(issue(entry.where, `U1 copied from ${copied}: «${entry.text.slice(0, 80)}»`));
      continue;
    }
    for (const translation of translations) {
      if (entry.where.startsWith("class.segments.t-") && norm.includes(translation.norm) && words(translation.text).length >= 4) {
        reported.add(key);
        out.push(issue(entry.where, `U5 the teacher reads the ${translation.where} word for word`, "warning"));
        break;
      }
    }
    if (reported.has(key)) continue;
    const grams = trigrams(list);
    if (!grams.size) continue;
    const persian = PERSIAN.test(entry.text);
    for (const source of sources) {
      if (source.where.includes("translation") || !source.grams.size) continue;
      let shared = 0;
      for (const gram of grams) if (source.grams.has(gram)) shared += 1;
      if (!persian && list.length >= 5) {
        const jaccard = shared / (grams.size + source.grams.size - shared);
        if (jaccard >= 0.6) {
          reported.add(key);
          out.push(issue(entry.where, `U2 very close to ${source.where}: «${entry.text.slice(0, 80)}»`, soft));
          break;
        }
      } else if (persian && list.length >= 8 && shared / grams.size >= 0.5) {
        reported.add(key);
        out.push(issue(entry.where, `U3 half of this Persian text is in ${source.where}: «${entry.text.slice(0, 80)}»`, soft));
        break;
      }
    }
  }
  // U4 the same text in two segments (reuse by id instead)
  const seen = new Map<string, string>();
  for (const segment of cls.segments ?? []) {
    const key = `${segment.track}|${segment.speaker ?? "a"}|${segment.slow ? 1 : 0}|${uniqueNorm(segment.text)}`;
    const first = seen.get(key);
    if (first) out.push(issue(`class.segments.${segment.id}`, `U4 segment ${segment.id} repeats ${first}: reuse ${first} by its id`));
    else seen.set(key, segment.id);
  }
  // U6 a check with the same option set as a quiz question
  const quizSets = (content.questions ?? []).flatMap((question) =>
    question.type === "choice"
      ? [
          {
            id: question.id,
            set: question.options
              .map((option) => uniqueNorm(option.fa))
              .sort()
              .join("|"),
          },
        ]
      : [],
  );
  for (const { step } of allSteps(cls)) {
    if (!isCheckStep(step) || (step.check?.type !== "choice" && step.check?.type !== "listen")) continue;
    const set = (step.check.options ?? [])
      .map((option) => uniqueNorm(option.text))
      .sort()
      .join("|");
    const same = quizSets.find((quiz) => quiz.set === set);
    if (same) out.push(issue(stepPath(step.id), `U6 the options are the same as quiz question ${same.id}`));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Quality Q1–Q10 (warnings; errors in strict mode)                     */
/* ------------------------------------------------------------------ */

export function validateClassQuality(cls: SongClass | undefined, content: DraftContent, strict = false): Issue[] {
  const severity: Issue["severity"] = strict ? "error" : "warning";
  const warn = (path: string, message: string): Issue => issue(path, message, severity);
  if (!cls) return [warn("class", "Q1 the song has no class yet (docs/interop/SONG_CLASS_FA.md)")];
  const out: Issue[] = [];
  const estimate = estimateClass(cls, content.lyrics ?? []);
  const minutes = (ms: number): string => (ms / 60000).toFixed(1);
  if (estimate.fullMs < 13 * 60000 || estimate.fullMs > 23 * 60000)
    out.push(warn("class", `Q2 the full class is about ${minutes(estimate.fullMs)} min (aim 15–20, allowed 13–23)`));
  if (estimate.quickMs < 7 * 60000 || estimate.quickMs > 13 * 60000)
    out.push(warn("class", `Q2 the quick class is about ${minutes(estimate.quickMs)} min (aim 8–12, allowed 7–13)`));
  if (estimate.checks < 8 || estimate.checks > 14) out.push(warn("class", `Q3 ${estimate.checks} checks (8–14)`));
  const missing = CHECK_TYPES.filter((type) => estimate.checkTypes[type] === 0);
  if (missing.length) out.push(warn("class", `Q3 check types missing: ${missing.join(", ")}`));
  for (const type of CHECK_TYPES)
    if (estimate.checks > 0 && estimate.checkTypes[type] / estimate.checks > 0.4) out.push(warn("class", `Q3 more than 40% of the checks are ${type}`));
  if (estimate.quickChecks < 5) out.push(warn("class", `Q3 the quick class asks only ${estimate.quickChecks} checks (≥ 5)`));
  const refs = allSteps(cls);
  let lastCheckEnd: number | null = null;
  let firstCheck = true;
  refs.forEach((ref, index) => {
    if (!isCheckStep(ref.step)) return;
    const start = estimate.stepStartMs.get(ref.step.id) ?? 0;
    if (index > 0 && isCheckStep(refs[index - 1].step)) out.push(warn(stepPath(ref.step.id), "Q4 two checks in a row"));
    if (firstCheck && start < 120_000) out.push(warn(stepPath(ref.step.id), `Q4 the first check comes at ${formatClock(start)} (≥ 2:00)`));
    if (lastCheckEnd !== null && start - lastCheckEnd < 60_000)
      out.push(warn(stepPath(ref.step.id), `Q4 only ${Math.round((start - lastCheckEnd) / 1000)} s of teaching since the previous check (≥ 60 s)`));
    firstCheck = false;
    lastCheckEnd = start + (estimate.stepMs.get(ref.step.id) ?? 0);
  });
  if (estimate.pauseFor < 15 || estimate.pauseFor > 40) out.push(warn("class", `Q5 ${estimate.pauseFor} repeat-after-me pauses (15–40)`));
  for (const segment of cls.segments ?? []) {
    if (segment.track === "teacher" && [...segment.text].length > 160)
      out.push(warn(`class.segments.${segment.id}`, `Q7 teacher segment ${segment.id} is longer than 160 characters`));
    if (segment.track === "model" && segment.slow && words(segment.text).length > 8)
      out.push(warn(`class.segments.${segment.id}`, `Q7 slow model segment ${segment.id} has more than 8 words`));
  }
  const kinds = new Set(refs.map((ref) => ref.step.kind));
  const needed: [string, boolean][] = [
    ["grammar", kinds.has("grammar")],
    ["rewrite or pronunciation", kinds.has("rewrite") || kinds.has("pronunciation")],
    ["practice", kinds.has("practice")],
    ["recap", kinds.has("recap")],
  ];
  for (const [label, ok] of needed) if (!ok) out.push(warn("class", `Q8 no ${label} step`));
  const totalChars = estimate.teacherChars + estimate.modelChars;
  if (totalChars > 0) {
    const share = estimate.modelChars / totalChars;
    if (share < 0.15 || share > 0.35) out.push(warn("class", `Q9 the model voice is ${Math.round(share * 100)}% of the text (15–35%)`));
  }
  const sung = new Set<string>();
  const ids = (content.lyrics ?? []).map((line) => line.id);
  for (const { step } of refs) {
    if (isCheckStep(step)) continue;
    for (const cue of step.cues ?? []) {
      if (!cue.song) continue;
      const a = ids.indexOf(cue.song);
      const b = cue.songTo ? ids.indexOf(cue.songTo) : a;
      for (let index = a; index >= 0 && index <= b; index += 1) sung.add(ids[index]);
    }
  }
  for (const role of cls.lineRoles ?? [])
    if (role.role === "teach" && !sung.has(role.lineId)) out.push(warn("class.lineRoles", `Q10 teach line ${role.lineId} is never played from the song`));
  return out;
}

/** Everything the editor shows: S + U errors and U/Q warnings. */
export function classIssues(content: DraftContent, strict = false): Issue[] {
  const cls = content.class;
  if (!cls) return [];
  return [
    ...validateClassSemantics(cls, ruleContext(content)),
    ...validateClassUniqueness(cls, content, strict),
    ...validateClassQuality(cls, content, strict),
  ];
}

/* ------------------------------------------------------------------ */
/* TTS plan: one file per track, chunked per chapter                    */
/* ------------------------------------------------------------------ */

export const CLASS_CHUNK_CHARS = 2400;

export interface ClassChunk {
  track: ClassTrack;
  /** Chapter id of the first use ("bank" for bank-only phrases). */
  group: string;
  slow: boolean;
  /** Needs the two-speaker request (a speaker "b" segment inside). */
  twoSpeakers: boolean;
  ids: string[];
  chars: number;
}

/** Chapter of the first use of every segment (writing order); bank-only → "bank". */
export function segmentGroups(cls: SongClass): Map<string, string> {
  const out = new Map<string, string>();
  for (const { step, chapter } of allSteps(cls)) {
    const mark = (id: string | undefined): void => {
      if (id && !out.has(id)) out.set(id, chapter.id);
    };
    if (isCheckStep(step)) {
      mark(step.check?.prompt);
      if (step.check?.type === "listen") mark(step.check.listen);
      mark(step.feedback?.correct);
      mark(step.feedback?.wrong);
      continue;
    }
    for (const element of step.board ?? []) {
      if (element.type === "word" || element.type === "example") mark(element.segment);
      if (element.type === "dialogue") for (const line of element.lines ?? []) mark(line.segment);
    }
    for (const cue of step.cues ?? []) {
      mark(cue.say);
      mark(cue.pauseFor);
    }
  }
  for (const segment of cls.segments ?? []) if (!out.has(segment.id)) out.set(segment.id, "bank");
  return out;
}

/**
 * Requests of one track. Teacher: consecutive segments of one chapter, at
 * most `maxChars` each. Model: per chapter first the slow repeat items, then
 * the rest (each pass in writing order), so one style fits a whole request.
 * A text change only changes the requests of its own chapter.
 */
export function classChunks(cls: SongClass, track: ClassTrack, maxChars = CLASS_CHUNK_CHARS): ClassChunk[] {
  const groups = segmentGroups(cls);
  const list = (cls.segments ?? []).filter((segment) => segment.track === track && segment.text.trim());
  const groupOrder: string[] = [];
  for (const segment of list) {
    const group = groups.get(segment.id) ?? "bank";
    if (!groupOrder.includes(group)) groupOrder.push(group);
  }
  groupOrder.sort((a, b) => (a === "bank" ? 1 : b === "bank" ? -1 : 0));
  const out: ClassChunk[] = [];
  for (const group of groupOrder) {
    const inGroup = list.filter((segment) => (groups.get(segment.id) ?? "bank") === group);
    const passes = track === "model" ? [inGroup.filter((segment) => segment.slow), inGroup.filter((segment) => !segment.slow)] : [inGroup];
    passes.forEach((pass, passIndex) => {
      let current: ClassChunk | null = null;
      for (const segment of pass) {
        const length = [...segment.text.trim()].length + 1;
        if (!current || current.chars + length > maxChars) {
          current = { track, group, slow: track === "model" && passIndex === 0, twoSpeakers: false, ids: [], chars: 0 };
          out.push(current);
        }
        current.ids.push(segment.id);
        current.chars += length;
        if (segment.speaker === "b") current.twoSpeakers = true;
      }
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Published shape                                                      */
/* ------------------------------------------------------------------ */

function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item === undefined || item === null) continue;
      if (typeof item === "string" && item.trim() === "" && key !== "text") continue;
      if (Array.isArray(item) && item.length === 0) continue;
      if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(clean(item) as object).length === 0) continue;
      out[key] = clean(item);
    }
    return out as T;
  }
  return value;
}

/** Draft class without empty optional fields and without timings (what a draft / export from Studio holds). */
export function cleanDraftClass(cls: SongClass): SongClass {
  const copy = clean(structuredClone(cls));
  copy.segments = (copy.segments ?? []).map((segment) => {
    const { startMs: _s, endMs: _e, ...rest } = segment;
    void _s;
    void _e;
    return rest;
  });
  return copy;
}

/**
 * The class written into lesson.json: every segment carries its timing; the
 * array is ordered teacher track first, then model track, each by start, so
 * rule L2 holds whatever the writing order was.
 */
export function publishedClass(cls: SongClass, timings: ReadonlyMap<string, ClassTiming>): SongClass {
  const copy = cleanDraftClass(cls);
  const timed = copy.segments.map((segment) => {
    const time = timings.get(segment.id);
    if (!time) throw new Error(`class segment ${segment.id} has no timing`);
    return { ...segment, startMs: Math.round(time.startMs), endMs: Math.round(time.endMs) };
  });
  copy.segments = [...timed.filter((segment) => segment.track === "teacher"), ...timed.filter((segment) => segment.track === "model")].sort((a, b) =>
    a.track === b.track ? a.startMs - b.startMs : a.track === "teacher" ? -1 : 1,
  );
  return copy;
}

/* ------------------------------------------------------------------ */
/* New class skeleton                                                   */
/* ------------------------------------------------------------------ */

export const DEFAULT_BANK_TEXTS: Record<ClassBankKey, string[]> = {
  praise: ["آفرین، کاملاً درسته!", "عالیه، دقیقاً همینه.", "درست گفتی، خیلی خوب بود.", "ایول، جواب درسته!"],
  streak: ["سه تا پشت سر هم درست! داری می‌ترکونی.", "پشت سر هم درست جواب می‌دی، معلومه حواست جمعه."],
  wrong: ["نه، این یکی نبود. بیشتر دقت کن.", "اشکالی نداره، ولی جواب این نبود. یه کم بیشتر دقت کن.", "نزدیک بودی، ولی درستش یه چیز دیگه‌ست."],
  dontKnow: ["عیبی نداره که نمی‌دونی، با هم می‌بینیمش.", "مهم نیست، الان یادش می‌گیریم."],
  listenAgain: ["بیا یه بار دیگه با هم گوش کنیم.", "یه بار دیگه این قسمت رو با هم مرور کنیم."],
  continue: ["خب، بریم سراغ بعدی.", "حالا بریم جلو.", "خب، ادامه بدیم."],
  waiting: ["منتظرتم! هر وقت آماده بودی جواب بده."],
  resume: ["خوش برگشتی! از همین‌جا ادامه می‌دیم."],
};

/** A small but valid class to start editing from (intro, one section of line steps, outro). */
export function newClassSkeleton(content: DraftContent): SongClass {
  const segments: ClassSegment[] = [];
  const say = (text: string): string => {
    const id = `t-${String(segments.filter((segment) => segment.track === "teacher").length + 1).padStart(3, "0")}`;
    segments.push({ id, track: "teacher", text });
    return id;
  };
  const title = content.title || content.songId;
  const intro: ClassTeachStep = {
    id: "s-001",
    kind: "intro",
    board: [{ id: "b-1", type: "text", text: title, lang: "target", style: "title" }],
    cues: [{ say: say(`سلام! خوش اومدی به کلاس آهنگ ${title}.`), board: [{ op: "show", el: "b-1" }] }],
  };
  const target = (content.lyrics ?? []).filter((line) => !line.language || line.language === content.targetLanguage);
  const seen = new Map<string, string>();
  const lineRoles: ClassLineRole[] = (content.lyrics ?? []).map((line) => {
    const foreign = line.language && line.language !== content.targetLanguage;
    if (foreign) return { lineId: line.id, role: "skip" };
    const key = uniqueNorm(line.text);
    const same = seen.get(key);
    if (same) return { lineId: line.id, role: "recall", sameAs: same };
    seen.set(key, line.id);
    return { lineId: line.id, role: "quick" };
  });
  const steps: ClassStep[] = [];
  let stepNumber = 2;
  for (const line of target) {
    if (lineRoles.find((role) => role.lineId === line.id)?.role !== "quick") continue;
    steps.push({
      id: `s-${String(stepNumber).padStart(3, "0")}`,
      kind: "line",
      about: { lineIds: [line.id] },
      board: [{ id: "b-1", type: "lyric", lineId: line.id, tap: "song" }],
      cues: [{ song: line.id, board: [{ op: "show", el: "b-1" }] }],
    });
    stepNumber += 1;
  }
  const outroStep: ClassTeachStep = {
    id: `s-${String(stepNumber).padStart(3, "0")}`,
    kind: "outro",
    cues: [{ say: say("کلاس امروز تموم شد. آفرین که تا آخر موندی!") }],
  };
  const bank = Object.fromEntries(BANK_KEYS.map((key) => [key, DEFAULT_BANK_TEXTS[key].map((text) => say(text))])) as ClassBank;
  const sectionSteps: ClassStep[] = steps.length
    ? steps
    : [{ id: `s-${String(stepNumber + 1).padStart(3, "0")}`, kind: "warmup", cues: [{ say: say("بیا اول یه بار آهنگ رو با هم گوش کنیم.") }] }];
  // A chapter holds at most 40 steps; long songs get several "آهنگ" chapters (at most 10).
  const sections: ClassStep[][] = [];
  for (let index = 0; index < sectionSteps.length && sections.length < 10; index += 30) sections.push(sectionSteps.slice(index, index + 30));
  const chapters: ClassChapter[] = [
    { id: "ch-1", kind: "intro", titleFa: "شروع", steps: [intro] },
    ...sections.map((part, index): ClassChapter => ({
      id: `ch-${index + 2}`,
      kind: "section",
      titleFa: sections.length > 1 ? `آهنگ، بخش ${index + 1}` : "آهنگ",
      steps: part,
    })),
    { id: `ch-${sections.length + 2}`, kind: "outro", titleFa: "پایان", steps: [outroStep] },
  ];
  return {
    version: 1,
    titleFa: `کلاس آهنگ ${title}`.slice(0, 80),
    summaryFa: "توی این کلاس آهنگ رو خط به خط با هم یاد می‌گیریم.",
    goalsFa: ["معنی خط‌های آهنگ رو بفهمی", "لغت‌های مهمش رو درست بگی"],
    voices: { teacher: "woman", model: "man" },
    segments,
    bank,
    lineRoles,
    chapters,
  };
}
