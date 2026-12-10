/**
 * Undo / redo for the project content (1.0.38).
 *
 * Every edit of every content tab goes through ProjectPage's `update` /
 * `updateTalk`, which records the state *before* the edit here. Typing is
 * grouped into one step: edits that follow each other within `mergeMs`
 * without a focus change count as one step (a pause, a click into another
 * field or a button starts a new one). Each step remembers where it was made
 * (`meta`, the tab) so undo can show the place that changes.
 *
 * The timeline keeps its own history (timings live outside the content); it
 * claims the keyboard while it is on screen (`claimTimelineUndo`).
 */

export interface HistoryEntry<T, M> {
  state: T;
  meta: M;
}

export class UndoHistory<T, M = undefined> {
  private past: HistoryEntry<T, M>[] = [];
  private future: HistoryEntry<T, M>[] = [];
  private lastAt = Number.NEGATIVE_INFINITY;
  private lastMeta: M | undefined;

  constructor(
    private readonly limit = 150,
    private readonly mergeMs = 1000,
  ) {}

  /** Call before applying an edit, with the state it replaces. */
  record(before: T, meta: M, now: number = Date.now()): void {
    const merge = now - this.lastAt < this.mergeMs && this.lastMeta === meta && this.past.length > 0;
    if (!merge) {
      this.past.push({ state: before, meta });
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.lastAt = now;
    this.lastMeta = meta;
  }

  /** The next edit starts a new step (focus moved, undo/redo, tab change). */
  breakMerge(): void {
    this.lastAt = Number.NEGATIVE_INFINITY;
  }

  /** Step back: returns the entry to restore, or null. `current` goes to redo. */
  undo(current: T): HistoryEntry<T, M> | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({ state: current, meta: entry.meta });
    this.breakMerge();
    return entry;
  }

  /** Step forward again after an undo. */
  redo(current: T): HistoryEntry<T, M> | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({ state: current, meta: entry.meta });
    this.breakMerge();
    return entry;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.breakMerge();
  }

  get undoCount(): number {
    return this.past.length;
  }

  get redoCount(): number {
    return this.future.length;
  }

  /** Where the next undo / redo would take effect. */
  get nextUndoMeta(): M | undefined {
    return this.past[this.past.length - 1]?.meta;
  }

  get nextRedoMeta(): M | undefined {
    return this.future[this.future.length - 1]?.meta;
  }
}

export type UndoKey = "undo" | "redo";

/** Ctrl/⌘+Z = undo; Ctrl/⌘+Shift+Z and Ctrl/⌘+Y = redo (any keyboard layout). */
export function undoKeyOf(event: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">): UndoKey | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  const z = key === "z" || event.code === "KeyZ";
  const y = key === "y" || event.code === "KeyY";
  if (z) return event.shiftKey ? "redo" : "undo";
  if (y && !event.shiftKey) return "redo";
  return null;
}

/* ---------------------- who owns Ctrl+Z right now ---------------------- */

let timelines = 0;

/** A mounted timeline handles Ctrl+Z for its timings (outside text fields). Returns the release. */
export function claimTimelineUndo(): () => void {
  timelines += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    timelines -= 1;
  };
}

export function timelineOwnsUndo(): boolean {
  return timelines > 0;
}

interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

export function isTextEditable(target: ElementLike | null | undefined): boolean {
  if (!target || !target.tagName) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || !!target.isContentEditable;
}

/**
 * Should the content history take this Ctrl+Z?
 * - not inside an open dialog or a `[data-native-undo]` area (timeline time
 *   fields, export settings: they are not content, the field keeps its own undo);
 * - outside text fields, not while a timeline is on screen (it undoes timings).
 */
export function contentHistoryTakes(target: ElementLike | null | undefined): boolean {
  if (target?.closest?.("[data-native-undo], .modal-backdrop")) return false;
  if (isTextEditable(target)) return true;
  return !timelineOwnsUndo();
}
