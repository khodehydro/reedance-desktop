import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IDENTITY_MAP,
  invertRenamed,
  rekeyTiming,
  reeviewRules,
  ruleCode,
  type ReeviewCard,
  type ReeviewClip,
  type ReeviewDraft,
  type ReeviewOriginalTimes,
  type ReeviewState,
  type ReeviewTiming,
} from "@shared/reeview";
import type { Issue } from "@shared/types";
import { api } from "../api";
import { timelineOwnsUndo, undoKeyOf, UndoHistory } from "../undoHistory";

/**
 * One ReeView project in the renderer: the server state, a local working copy
 * of the draft and of its timing (pinned cards, needs-fix marks, the map),
 * saved together 600 ms after the last edit, and local rule checks on every
 * keystroke (the schema issues come from the main process after a save).
 *
 * 1.0.53: every edit goes through `update`, which records the state it
 * replaces for undo / redo (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y and the header
 * buttons). Typing groups into one step; a drag on the timeline is one step
 * (`beginGesture` / `endGesture`) and is saved the moment it ends.
 */

/** A state undo / redo can return to. */
interface Snapshot {
  draft: ReeviewDraft;
  timing: ReeviewTiming;
  original: ReeviewOriginalTimes;
  clips: Record<string, ReeviewClip>;
  /** Id changes of the step that leaves this state (a card added or removed), so clips and marks follow back. */
  renamed: Record<string, string>;
}

export interface EditOptions {
  /** Id changes from `renumberDraft` (cards added or removed). */
  renamed?: Record<string, string>;
  /** The timing change that goes with the edit (pin the card, clear its mark, a new map). */
  timing?: (timing: ReeviewTiming) => ReeviewTiming;
  /**
   * History grouping: edits with the same key in quick succession are one
   * step (typing in a field); `"step"` is always its own step; `"none"` is
   * not recorded (inside a gesture). Default `"edit"`.
   */
  history?: string;
  /** Save now instead of 600 ms later. */
  now?: boolean;
}

const SAVE_DELAY_MS = 600;

function timingOf(state: ReeviewState): ReeviewTiming {
  return { pinned: state.doc.pinned, needsFix: state.doc.needsFix, map: state.doc.map };
}

export function useReeview(projectId: string) {
  const [state, setStateRaw] = useState<ReeviewState | null>(null);
  const [draft, setDraftRaw] = useState<ReeviewDraft | null>(null);
  const [timing, setTimingRaw] = useState<ReeviewTiming>({ pinned: [], needsFix: [], map: IDENTITY_MAP });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "pending" | "saving" | "error">("idle");
  const [, setHistoryTick] = useState(0);
  const stateRef = useRef<ReeviewState | null>(null);
  const draftRef = useRef<ReeviewDraft | null>(null);
  const timingRef = useRef<ReeviewTiming>(timing);
  const pending = useRef<{ draft: ReeviewDraft; renamed: Record<string, string>; timing: ReeviewTiming } | null>(null);
  const timer = useRef<number | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const history = useRef(new UndoHistory<Snapshot, string>(200, 1000));
  const gesture = useRef<Snapshot | null>(null);

  const applyState = useCallback((next: ReeviewState) => {
    stateRef.current = next;
    setStateRaw(next);
  }, []);
  const showDraft = useCallback((next: ReeviewDraft, nextTiming: ReeviewTiming) => {
    draftRef.current = next;
    timingRef.current = nextTiming;
    setDraftRaw(next);
    setTimingRaw(nextTiming);
  }, []);
  const bump = useCallback(() => setHistoryTick((value) => value + 1), []);

  /** Server calls run one after another (a save, then an undo that replaces it). */
  const enqueue = useCallback((job: () => Promise<void>): Promise<void> => {
    const run = queue.current.then(job, job);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  /** Takes the server's state; the local draft follows only when no edit is waiting or in a gesture. */
  const accept = useCallback(
    (next: ReeviewState) => {
      applyState(next);
      if (!pending.current && !gesture.current) showDraft(next.doc.draft, timingOf(next));
    },
    [applyState, showDraft],
  );

  const reload = useCallback(async () => {
    try {
      accept(await api.reeview.state(projectId));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [projectId, accept]);

  useEffect(() => {
    history.current.clear();
    void reload();
  }, [reload]);

  const flush = useCallback((): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    return enqueue(async () => {
      const job = pending.current;
      if (!job) return;
      pending.current = null;
      setSaving("saving");
      try {
        const next = await api.reeview.saveDraft(projectId, job.draft, Object.keys(job.renamed).length ? job.renamed : undefined, job.timing);
        // The local draft stays as it is (the operator may have typed on); the rest comes from the server.
        applyState(next);
        setSaving(pending.current ? "pending" : "idle");
      } catch (cause) {
        setSaving("error");
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    });
  }, [projectId, enqueue, applyState]);

  // Save before leaving the page.
  useEffect(() => () => void flush(), [flush]);

  const snapshot = useCallback((): Snapshot | null => {
    const current = draftRef.current;
    const server = stateRef.current;
    if (!current || !server) return null;
    return { draft: current, timing: timingRef.current, original: server.doc.original, clips: server.doc.clips, renamed: {} };
  }, []);

  const update = useCallback(
    (change: (current: ReeviewDraft) => ReeviewDraft, options: EditOptions = {}) => {
      const current = draftRef.current;
      const before = snapshot();
      if (!current || !before) return;
      const next = change(current);
      const renamed = options.renamed ?? {};
      const restructured = Object.keys(renamed).length > 0;
      let nextTiming = restructured
        ? rekeyTiming(
            timingRef.current,
            renamed,
            next.cards.map((card) => card.id),
          )
        : timingRef.current;
      if (options.timing) nextTiming = options.timing(nextTiming);
      if (next === current && nextTiming === timingRef.current) return;
      const key = options.history ?? "edit";
      if (!gesture.current && key !== "none") {
        history.current.record({ ...before, renamed }, key, Date.now(), key !== "step" && !restructured);
        bump();
      }
      showDraft(next, nextTiming);
      const merged = { ...(pending.current?.renamed ?? {}) };
      // Chain renames: a → b then b → c becomes a → c.
      for (const [from, to] of Object.entries(renamed)) {
        const earlier = Object.entries(merged).find(([, target]) => target === from);
        if (earlier) merged[earlier[0]] = to;
        else merged[from] = to;
      }
      pending.current = { draft: next, renamed: merged, timing: nextTiming };
      setSaving("pending");
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (options.now) void flush();
      else timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [snapshot, showDraft, bump, flush],
  );

  const updateCard = useCallback(
    (cardId: string, change: (card: ReeviewCard) => ReeviewCard, options?: EditOptions) =>
      update((current) => {
        const index = current.cards.findIndex((card) => card.id === cardId);
        if (index < 0) return current;
        const changed = change(current.cards[index]);
        if (changed === current.cards[index]) return current;
        const cards = current.cards.slice();
        cards[index] = changed;
        return { ...current, cards };
      }, options),
    [update],
  );

  /** Timing only (marks, map): its own undo step, saved at once. */
  const setTiming = useCallback(
    (input: Partial<ReeviewTiming>): Promise<void> => {
      update((current) => current, { timing: (value) => ({ ...value, ...input }), history: "step", now: true });
      return queue.current;
    },
    [update],
  );

  /**
   * A drag on the timeline: edits in between are not recorded one by one;
   * `endGesture` makes them one undo step and saves at once.
   */
  const beginGesture = useCallback(() => {
    gesture.current = snapshot();
  }, [snapshot]);

  const endGesture = useCallback(() => {
    const before = gesture.current;
    gesture.current = null;
    if (!before) return false;
    const changed = before.draft !== draftRef.current || before.timing !== timingRef.current;
    if (changed) {
      history.current.record(before, "gesture", Date.now(), false);
      bump();
      void flush();
    }
    return changed;
  }, [bump, flush]);

  const step = useCallback(
    (kind: "undo" | "redo"): boolean => {
      const log = history.current;
      const entry = kind === "undo" ? log.peekUndo() : log.peekRedo();
      const current = snapshot();
      if (!entry || !current || gesture.current) return false;
      if (kind === "undo") log.undo({ ...current, renamed: entry.state.renamed });
      else log.redo({ ...current, renamed: entry.state.renamed });
      const target = entry.state;
      const renamed = kind === "undo" ? invertRenamed(target.renamed) : target.renamed;
      showDraft(target.draft, target.timing);
      bump();
      // What was waiting is saved first; the restore then replaces it on disk.
      void flush();
      void enqueue(async () => {
        setSaving("saving");
        try {
          const next = await api.reeview.restore(projectId, {
            draft: target.draft,
            original: target.original,
            clips: target.clips,
            renamed,
            ...target.timing,
          });
          applyState(next);
          setSaving(pending.current ? "pending" : "idle");
        } catch (cause) {
          setSaving("error");
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      });
      return true;
    },
    [snapshot, showDraft, bump, flush, enqueue, projectId, applyState],
  );

  const undo = useCallback(() => step("undo"), [step]);
  const redo = useCallback(() => step("redo"), [step]);

  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y anywhere on the project page, also in its text fields
  // (a `[data-native-undo]` field such as a time box keeps its own undo until it commits).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const kind = undoKeyOf(event);
      if (!kind) return;
      // The reels tab (1.0.54) owns Ctrl+Z for its own designs while it is on screen.
      if (timelineOwnsUndo()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.("[data-native-undo], .modal-backdrop")) return;
      event.preventDefault();
      step(kind);
    };
    // Moving to another field or button starts a new undo step.
    const onFocus = (): void => history.current.breakMerge();
    window.addEventListener("keydown", onKey);
    window.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("focusin", onFocus);
    };
  }, [step]);

  const issues: Issue[] = useMemo(() => {
    if (!draft || !state) return [];
    const schema = state.issues.filter((item) => !ruleCode(item));
    return [...schema, ...reeviewRules(draft, state.doc.video?.durationMs)];
  }, [draft, state]);

  return {
    state,
    draft,
    /** The local timing (pinned cards, needs-fix marks, map); ahead of `state.doc` while a save waits. */
    timing,
    issues,
    error,
    saving,
    reload,
    update,
    updateCard,
    setTiming,
    accept,
    flush,
    setError,
    beginGesture,
    endGesture,
    undo,
    redo,
    canUndo: history.current.undoCount > 0,
    canRedo: history.current.redoCount > 0,
  };
}

export type ReeviewApi = ReturnType<typeof useReeview>;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
