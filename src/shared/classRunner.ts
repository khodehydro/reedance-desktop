import { evaluateClassAnswer, type ClassAnswer, type ClassAnswerResult } from "./classAnswer";
import {
  BankRotator,
  CHAPTER_CARD_MS,
  CUE_GAP_MS,
  STREAK_EVERY,
  WAIT_PHRASE_AFTER_MS,
  applyBoardOps,
  boardAtStepStart,
  boardBeforeCue,
  emptyBoard,
  isCheckStep,
  pauseForMs,
  replayPlan,
  segmentMap,
  segmentMs,
  songClipMs,
  type BoardState,
  type ClassBankKey,
  type ClassCheckStep,
  type ClassCue,
  type ClassSegment,
  type ClassStep,
  type ClassTeachStep,
  type ClassTiming,
  type SongClass,
  type SongClock,
} from "./songClass";
import type { LyricLine } from "./types";

/**
 * The class engine of guide §5, shared by the Studio simulator (and its
 * tests). Audio goes through `ClassRunnerIO`; when a recording or a timing is
 * missing the engine waits the estimated duration instead, so a class can be
 * watched before any audio exists.
 */

export type ClassResult = "correct" | "wrong" | "skipped";

export interface ClassRunnerIO {
  /** Play one segment of its own recording; resolves when it ended (or was stopped). False = cannot play (use the estimate). */
  playSegment(segment: ClassSegment, timing: ClassTiming | null, rate: number): Promise<boolean>;
  /** Play lyric lines `from..to` of the song; false = cannot play. */
  playSong(fromLine: string, toLine: string): Promise<boolean>;
  stopAudio(): void;
  pauseAudio(): void;
  resumeAudio(): void;
}

export interface ClassCheckView {
  step: ClassCheckStep;
  /** Answer given (locked): the result card. */
  result: (ClassAnswerResult & { dontKnow: boolean }) | null;
  /** The result was already given before (repeat of an answered check). */
  review: boolean;
}

export interface ClassRunnerView {
  status: "idle" | "running" | "paused" | "done";
  chapterIndex: number;
  stepIndex: number;
  cueIndex: number;
  /** Chapter card on screen (1.2 s at each chapter start). */
  chapterCard: { number: number; title: string } | null;
  /** The teach step whose board is drawn (the replayed one during a replay). */
  boardStep: ClassTeachStep | null;
  board: BoardState;
  replaying: boolean;
  subtitle: { track: "teacher" | "model"; text: string } | null;
  pause: { kind: "pauseFor" | "pauseMs"; totalMs: number; leftMs: number } | null;
  waitingTap: boolean;
  check: ClassCheckView | null;
  playingLyric: string | null;
  results: Record<string, ClassResult>;
  completedSteps: string[];
  /** Wall-clock class time (paused time excluded). */
  elapsedMs: number;
  /** Preview (non-subscriber): stopped after chapter 1. */
  previewEnded: boolean;
  /** Last bank phrase per key (for the test panel). */
  lastBank: Partial<Record<ClassBankKey, string>>;
}

export interface ClassRunnerOptions {
  quick: boolean;
  speed: number;
  timings: ReadonlyMap<string, ClassTiming>;
  clock?: SongClock;
  /** Preview mode plays chapter 1 only (guide §12, premium preview). */
  previewOnly?: boolean;
  locale?: string;
  random?: () => number;
  /** Tick of the pausable timers (ms). */
  tickMs?: number;
  /** Tests: every wait is multiplied by this (default 1). */
  timeScale?: number;
}

class Cancelled extends Error {
  constructor() {
    super("cancelled");
  }
}

export class ClassRunner {
  private gen = 0;
  private paused = false;
  private resumeWaiters: (() => void)[] = [];
  private tapResolver: (() => void) | null = null;
  private answerResolver: ((answer: ClassAnswer | null) => void) | null = null;
  private skipPause: (() => void) | null = null;
  private readonly segments: Map<string, ClassSegment>;
  private bank: BankRotator;
  private streak = 0;
  private view: ClassRunnerView;
  private startedAt = 0;
  private elapsedBase = 0;
  private listeners = new Set<(view: ClassRunnerView) => void>();

  constructor(
    private readonly cls: SongClass,
    private readonly lyrics: readonly Pick<LyricLine, "id" | "text">[],
    private readonly io: ClassRunnerIO,
    private options: ClassRunnerOptions,
  ) {
    this.segments = segmentMap(cls);
    this.bank = new BankRotator(cls.bank, options.random);
    this.view = this.initialView();
  }

  private initialView(): ClassRunnerView {
    return {
      status: "idle",
      chapterIndex: 0,
      stepIndex: 0,
      cueIndex: 0,
      chapterCard: null,
      boardStep: null,
      board: emptyBoard(),
      replaying: false,
      subtitle: null,
      pause: null,
      waitingTap: false,
      check: null,
      playingLyric: null,
      results: {},
      completedSteps: [],
      elapsedMs: 0,
      previewEnded: false,
      lastBank: {},
    };
  }

  subscribe(listener: (view: ClassRunnerView) => void): () => void {
    this.listeners.add(listener);
    listener(this.view);
    return () => this.listeners.delete(listener);
  }

  snapshot(): ClassRunnerView {
    return this.view;
  }

  private set(patch: Partial<ClassRunnerView>): void {
    const elapsedMs = this.elapsedBase + (this.startedAt && !this.paused ? Date.now() - this.startedAt : 0);
    this.view = { ...this.view, ...patch, elapsedMs };
    for (const listener of this.listeners) listener(this.view);
  }

  setSpeed(speed: number): void {
    this.options = { ...this.options, speed };
  }

  /** Switching full/quick continues from the current step in the new mode (guide §5.8). */
  setQuick(quick: boolean): void {
    this.options = { ...this.options, quick };
  }

  /* ---------------- control ---------------- */

  start(chapterIndex = 0, stepIndex = 0, resume = false): void {
    this.gen += 1;
    this.io.stopAudio();
    this.paused = false;
    this.flushWaiters();
    this.startedAt = Date.now();
    const gen = this.gen;
    this.set({ status: "running", previewEnded: false });
    void this.runFrom(gen, chapterIndex, stepIndex, resume).catch((error) => {
      if (!(error instanceof Cancelled)) throw error;
    });
  }

  /** Start at a step id (the editor's "play from here"). */
  startAt(stepId: string): void {
    const position = this.find(stepId);
    if (position) this.start(position.chapterIndex, position.stepIndex);
  }

  stop(): void {
    this.gen += 1;
    this.io.stopAudio();
    this.flushWaiters();
    this.paused = false;
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.streak = 0;
    this.bank = new BankRotator(this.cls.bank, this.options.random);
    this.view = this.initialView();
    for (const listener of this.listeners) listener(this.view);
  }

  pause(): void {
    if (this.view.status !== "running") return;
    this.paused = true;
    this.elapsedBase += this.startedAt ? Date.now() - this.startedAt : 0;
    this.startedAt = 0;
    this.io.pauseAudio();
    this.set({ status: "paused" });
  }

  resume(): void {
    if (this.view.status !== "paused") return;
    this.paused = false;
    this.startedAt = Date.now();
    this.io.resumeAudio();
    this.set({ status: "running" });
    const waiters = this.resumeWaiters;
    this.resumeWaiters = [];
    for (const waiter of waiters) waiter();
  }

  /** Big «ادامه» button: ends a wait cue or a repeat pause early. */
  tapContinue(): void {
    if (this.tapResolver) {
      const resolve = this.tapResolver;
      this.tapResolver = null;
      resolve();
    } else if (this.skipPause) {
      const skip = this.skipPause;
      this.skipPause = null;
      skip();
    }
  }

  answer(answer: ClassAnswer | null): void {
    if (!this.answerResolver) return;
    const resolve = this.answerResolver;
    this.answerResolver = null;
    resolve(answer);
  }

  next(): void {
    const { chapterIndex, stepIndex } = this.view;
    const step = this.stepAt(chapterIndex, stepIndex);
    // Unanswered check: "next" records skipped, no replay (guide §5.8).
    if (step && isCheckStep(step) && this.answerResolver && !this.view.results[step.id]) {
      this.view = { ...this.view, results: { ...this.view.results, [step.id]: "skipped" } };
    }
    const target = this.neighbour(chapterIndex, stepIndex, 1);
    if (target) this.start(target.chapterIndex, target.stepIndex);
    else this.finish();
  }

  previous(): void {
    const target = this.neighbour(this.view.chapterIndex, this.view.stepIndex, -1);
    this.start(target?.chapterIndex ?? 0, target?.stepIndex ?? 0);
  }

  repeatStep(): void {
    this.start(this.view.chapterIndex, this.view.stepIndex);
  }

  gotoChapter(index: number): void {
    this.start(Math.max(0, Math.min(index, this.cls.chapters.length - 1)), 0);
  }

  /* ---------------- lookup ---------------- */

  private stepAt(chapterIndex: number, stepIndex: number): ClassStep | null {
    return this.cls.chapters[chapterIndex]?.steps?.[stepIndex] ?? null;
  }

  private find(stepId: string): { chapterIndex: number; stepIndex: number } | null {
    for (const [chapterIndex, chapter] of this.cls.chapters.entries()) {
      const stepIndex = (chapter.steps ?? []).findIndex((step) => step.id === stepId);
      if (stepIndex >= 0) return { chapterIndex, stepIndex };
    }
    return null;
  }

  private findTeach(stepId: string): ClassTeachStep | null {
    const position = this.find(stepId);
    const step = position ? this.stepAt(position.chapterIndex, position.stepIndex) : null;
    return step && !isCheckStep(step) ? step : null;
  }

  private included(step: ClassStep): boolean {
    return !(this.options.quick && step.optional);
  }

  private neighbour(chapterIndex: number, stepIndex: number, direction: 1 | -1): { chapterIndex: number; stepIndex: number } | null {
    let c = chapterIndex;
    let s = stepIndex + direction;
    while (c >= 0 && c < this.cls.chapters.length) {
      const steps = this.cls.chapters[c].steps ?? [];
      while (s >= 0 && s < steps.length) {
        if (this.included(steps[s])) return { chapterIndex: c, stepIndex: s };
        s += direction;
      }
      c += direction;
      s = direction === 1 ? 0 : (this.cls.chapters[c]?.steps?.length ?? 0) - 1;
    }
    return null;
  }

  /* ---------------- timing primitives ---------------- */

  private check(gen: number): void {
    if (gen !== this.gen) throw new Cancelled();
  }

  private async gate(gen: number): Promise<void> {
    while (this.paused) {
      await new Promise<void>((resolve) => this.resumeWaiters.push(resolve));
      this.check(gen);
    }
    this.check(gen);
  }

  private flushWaiters(): void {
    const waiters = this.resumeWaiters;
    this.resumeWaiters = [];
    for (const waiter of waiters) waiter();
    this.tapResolver?.();
    this.tapResolver = null;
    this.answerResolver?.(null);
    this.answerResolver = null;
    this.skipPause?.();
    this.skipPause = null;
  }

  /** Pausable sleep; `onTick` gets the remaining ms; `skippable` lets «ادامه» end it. */
  private async sleep(gen: number, ms: number, onTick?: (left: number) => void, skippable = false): Promise<void> {
    const tick = this.options.tickMs ?? 50;
    let left = ms * (this.options.timeScale ?? 1);
    let skipped = false;
    if (skippable) this.skipPause = () => (skipped = true);
    try {
      while (left > 0 && !skipped) {
        await this.gate(gen);
        const step = Math.min(tick, left);
        await new Promise((resolve) => setTimeout(resolve, step));
        this.check(gen);
        if (!this.paused) left -= step;
        onTick?.(Math.max(0, left / (this.options.timeScale ?? 1)));
      }
    } finally {
      if (skippable) this.skipPause = null;
    }
  }

  private timing(id: string): ClassTiming | null {
    return this.options.timings.get(id) ?? null;
  }

  private async say(gen: number, segmentId: string | undefined, speedApplies = true): Promise<void> {
    if (!segmentId) return;
    const segment = this.segments.get(segmentId);
    if (!segment) return;
    await this.gate(gen);
    this.set({ subtitle: { track: segment.track, text: segment.text } });
    const rate = speedApplies ? this.options.speed : 1;
    const played = await this.io.playSegment(segment, this.timing(segment.id), rate);
    this.check(gen);
    if (!played) await this.sleep(gen, segmentMs(segment, this.options.timings) / rate);
    await this.gate(gen);
  }

  private async bankSay(gen: number, key: ClassBankKey): Promise<void> {
    const id = this.bank.next(key);
    if (!id) return;
    this.set({ lastBank: { ...this.view.lastBank, [key]: this.segments.get(id)?.text ?? id } });
    await this.say(gen, id);
  }

  /* ---------------- flow ---------------- */

  private async runFrom(gen: number, chapterIndex: number, stepIndex: number, resume: boolean): Promise<void> {
    if (resume) await this.bankSay(gen, "resume");
    let previous: { step: ClassTeachStep; state: BoardState } | null = null;
    for (let c = chapterIndex; c < this.cls.chapters.length; c += 1) {
      if (this.options.previewOnly && c > 0) {
        this.set({ previewEnded: true, status: "done", check: null, subtitle: null, pause: null });
        return;
      }
      const chapter = this.cls.chapters[c];
      const steps = chapter.steps ?? [];
      const first = c === chapterIndex ? stepIndex : 0;
      const firstIncluded = steps.findIndex((step) => this.included(step));
      for (let s = first; s < steps.length; s += 1) {
        const step = steps[s];
        if (!this.included(step)) continue;
        if (s === firstIncluded) {
          this.set({
            chapterIndex: c,
            stepIndex: s,
            cueIndex: 0,
            chapterCard: { number: c + 1, title: chapter.titleFa },
            board: emptyBoard(),
            boardStep: null,
            check: null,
            subtitle: null,
          });
          await this.sleep(gen, CHAPTER_CARD_MS);
          previous = null;
        }
        this.set({ chapterIndex: c, stepIndex: s, cueIndex: 0, chapterCard: null, replaying: false, pause: null, waitingTap: false });
        if (isCheckStep(step)) {
          await this.runCheck(gen, step);
          previous = null;
        } else {
          const board = boardAtStepStart(previous, step);
          this.set({ boardStep: step, board, check: null });
          const state = await this.runCues(gen, step, 0, (step.cues ?? []).length - 1, false);
          previous = { step, state };
        }
        this.set({ completedSteps: this.view.completedSteps.includes(step.id) ? this.view.completedSteps : [...this.view.completedSteps, step.id] });
      }
    }
    this.finish();
  }

  private finish(): void {
    this.gen += 1;
    this.io.stopAudio();
    this.flushWaiters();
    if (this.startedAt) this.elapsedBase += Date.now() - this.startedAt;
    this.startedAt = 0;
    this.set({ status: "done", check: null, subtitle: null, pause: null, waitingTap: false, playingLyric: null });
  }

  private async runCues(gen: number, step: ClassTeachStep, from: number, to: number, replay: boolean): Promise<BoardState> {
    const cues = step.cues ?? [];
    let previousAudio = false;
    for (let index = Math.max(0, from); index <= Math.min(to, cues.length - 1); index += 1) {
      const cue = cues[index];
      if (replay && cue.wait) continue;
      const audio = !!cue.say || !!cue.song;
      if (audio && previousAudio) await this.sleep(gen, CUE_GAP_MS);
      this.set({ cueIndex: index, board: applyBoardOps(this.view.board, cue.board), boardStep: step });
      await this.runCue(gen, cue);
      previousAudio = audio;
    }
    this.set({ subtitle: null });
    return this.view.board;
  }

  private async runCue(gen: number, cue: ClassCue): Promise<void> {
    if (cue.say) {
      await this.say(gen, cue.say);
      return;
    }
    if (cue.song) {
      await this.gate(gen);
      const to = cue.songTo ?? cue.song;
      this.set({ playingLyric: cue.song, subtitle: { track: "model", text: this.lyricText(cue.song, to) } });
      const played = await this.io.playSong(cue.song, to);
      this.check(gen);
      if (!played) await this.sleep(gen, songClipMs(this.lyrics, cue.song, cue.songTo, this.options.clock));
      this.set({ playingLyric: null, subtitle: null });
      return;
    }
    if (typeof cue.pauseMs === "number") {
      const total = cue.pauseMs;
      this.set({ pause: { kind: "pauseMs", totalMs: total, leftMs: total } });
      await this.sleep(gen, total, (left) => this.set({ pause: { kind: "pauseMs", totalMs: total, leftMs: left } }));
      this.set({ pause: null });
      return;
    }
    if (cue.pauseFor) {
      const segment = this.segments.get(cue.pauseFor);
      // Not scaled by the playback speed (guide §5.2).
      const total = pauseForMs(segment ? segmentMs(segment, this.options.timings) : 1000);
      this.set({ pause: { kind: "pauseFor", totalMs: total, leftMs: total }, subtitle: null });
      await this.sleep(gen, total, (left) => this.set({ pause: { kind: "pauseFor", totalMs: total, leftMs: left } }), true);
      this.set({ pause: null });
      return;
    }
    if (cue.wait === "tap") {
      await this.gate(gen);
      this.set({ waitingTap: true, subtitle: null });
      await new Promise<void>((resolve) => (this.tapResolver = resolve));
      this.check(gen);
      this.set({ waitingTap: false });
    }
  }

  private lyricText(from: string, to: string): string {
    const ids = this.lyrics.map((line) => line.id);
    const a = ids.indexOf(from);
    const b = ids.indexOf(to);
    if (a < 0) return "";
    return this.lyrics
      .slice(a, (b >= a ? b : a) + 1)
      .map((line) => line.text)
      .join(" / ");
  }

  private async runCheck(gen: number, step: ClassCheckStep): Promise<void> {
    const earlier = this.view.results[step.id];
    if (earlier === "correct" || earlier === "wrong") {
      // Repeat of an answered check: only the result card again (guide §5.8).
      this.set({
        check: { step, result: { ...evaluateClassAnswer(step.check, null), correct: earlier === "correct", dontKnow: false, answerText: "" }, review: true },
        board: emptyBoard(),
        boardStep: null,
      });
      await this.sleep(gen, 2500);
      this.set({ check: null });
      return;
    }
    this.set({ check: { step, result: null, review: false }, board: emptyBoard(), boardStep: null });
    const answered = new Promise<ClassAnswer | null>((resolve) => (this.answerResolver = resolve));
    let given: ClassAnswer | null | undefined;
    void answered.then((value) => {
      given = value;
      this.io.stopAudio();
    });
    await this.say(gen, step.check.prompt);
    this.check(gen);
    if (given === undefined) {
      // 20 s after the prompt: one "waiting" phrase, then wait silently.
      let waited = 0;
      while (given === undefined) {
        await this.sleep(gen, 100);
        waited += 100;
        if (waited === WAIT_PHRASE_AFTER_MS && given === undefined) {
          await this.bankSay(gen, "waiting");
        }
      }
    }
    const answer = await answered;
    this.check(gen);
    const dontKnow = answer === null;
    const result = evaluateClassAnswer(step.check, answer, this.options.locale);
    this.set({
      check: { step, result: { ...result, dontKnow }, review: false },
      results: { ...this.view.results, [step.id]: result.correct ? "correct" : "wrong" },
    });
    if (result.correct) {
      this.streak += 1;
      if (this.streak >= STREAK_EVERY) {
        this.streak = 0;
        await this.bankSay(gen, "streak");
      } else await this.bankSay(gen, "praise");
      await this.say(gen, step.feedback?.correct);
      await this.sleep(gen, 600);
      this.set({ check: null });
      return;
    }
    this.streak = 0;
    await this.bankSay(gen, dontKnow ? "dontKnow" : "wrong");
    await this.say(gen, step.feedback?.wrong);
    await this.bankSay(gen, "listenAgain");
    this.set({ check: null });
    for (const replay of replayPlan(step, result.wrongPairIds)) {
      const target = this.findTeach(replay.step);
      if (!target) continue;
      const from = replay.fromCue ?? 0;
      const to = replay.toCue ?? (target.cues ?? []).length - 1;
      this.set({ replaying: true, boardStep: target, board: boardBeforeCue(target, from) });
      await this.runCues(gen, target, from, to, true);
    }
    this.set({ replaying: false, board: emptyBoard(), boardStep: null });
    await this.bankSay(gen, "continue");
  }

  /** Tap on a board element / a lyric while the engine waits or is paused. */
  async tapSegment(segmentId: string): Promise<void> {
    const segment = this.segments.get(segmentId);
    if (!segment) return;
    await this.io.playSegment(segment, this.timing(segmentId), this.options.speed);
  }

  async tapLyric(lineId: string): Promise<void> {
    await this.io.playSong(lineId, lineId);
  }
}
