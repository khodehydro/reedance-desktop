/**
 * Line-by-line sync edits for the simulator's sync editor (1.0.43).
 *
 * Pure functions over the mark map (no DOM, no React) so every rule is pinned
 * in `tests/sync-edit.test.ts`. The lesson order is fixed: a line starts after
 * the previous timed line and before the next one, so an edit that would
 * break the order is refused with the limit it hit (the operator sees why),
 * and an end is clamped to the next start / the audio end.
 *
 * Labels: a hand edit makes the line the operator's own (the imported /
 * Whisper label goes, like the timeline); a ripple shift keeps the labels —
 * a shifted imported timing still needs a listen.
 */
import type { MarkSource } from "@shared/types";

export interface EditMark {
  startMs: number | null;
  endMs: number | null;
  source?: MarkSource;
  confidence?: number | null;
}
export type EditMap = Record<string, EditMark>;

/** Two consecutive starts (or a start and its end) are at least this far apart. */
export const MIN_LINE_MS = 80;

export type EditError = "no-start" | "before-previous" | "after-next" | "past-audio" | "end-before-start" | "nothing-timed";

export type EditResult = { ok: true; marks: EditMap; clamped?: boolean; trimmedPrevious?: string } | { ok: false; error: EditError; limitMs?: number };

interface Around {
  index: number;
  previousId: string | null;
  previous: EditMark | null;
  nextStart: number | null;
}

/** The nearest timed neighbours of `id`. */
function around(ids: readonly string[], marks: EditMap, id: string): Around {
  const index = ids.indexOf(id);
  let previousId: string | null = null;
  for (let at = index - 1; at >= 0; at -= 1) {
    if (marks[ids[at]]?.startMs != null) {
      previousId = ids[at];
      break;
    }
  }
  let nextStart: number | null = null;
  for (let at = index + 1; at < ids.length && index >= 0; at += 1) {
    const start = marks[ids[at]]?.startMs;
    if (start != null) {
      nextStart = start;
      break;
    }
  }
  return { index, previousId, previous: previousId ? marks[previousId] : null, nextStart };
}

/** The end the pack will carry: recorded, else the next start, else the audio end. */
export function effectiveEnd(ids: readonly string[], marks: EditMap, id: string, durationMs: number): number | null {
  const mark = marks[id];
  if (mark?.startMs == null) return null;
  if (mark.endMs != null) return mark.endMs;
  const index = ids.indexOf(id);
  const next = ids[index + 1];
  const nextStart = next !== undefined ? (marks[next]?.startMs ?? null) : null;
  return nextStart ?? (durationMs > 0 ? durationMs : null);
}

const own = (startMs: number | null, endMs: number | null): EditMark => ({ startMs, endMs });

/** How far past a line the scope shows when its automatic end would run to the audio tail. */
export const SCOPE_TAIL_SPAN_MS = 6000;

export interface ScopeWindow {
  fromMs: number;
  toMs: number;
}

/**
 * The scope's window: the previous timed line's start → the next line's end
 * around the selection. An automatic end that would fall through to the audio
 * duration (the selection, or the next line, is the last placed one) is capped
 * to a slice after its own start — a half-synced song must never zoom the
 * whole rest of the track into the window as one unadjustable package.
 */
export function scopeWindow(
  ids: readonly string[],
  marks: EditMap,
  selectedId: string,
  playheadMs: number,
  durationMs: number,
  padMs: number,
): ScopeWindow {
  const index = ids.indexOf(selectedId);
  const selectedStart = marks[selectedId]?.startMs ?? null;
  const previousId = previousTimed(ids, marks, selectedId);
  let nextId: string | null = null;
  for (let at = index + 1; at < ids.length; at += 1) {
    if (marks[ids[at]]?.startMs != null) {
      nextId = ids[at];
      break;
    }
  }
  /** `effectiveEnd`, but the "audio duration" fallthrough becomes a bounded tail slice. */
  const viewEnd = (id: string): number | null => {
    const end = effectiveEnd(ids, marks, id, durationMs);
    if (end === null) return null;
    if (durationMs > 0 && end >= durationMs && marks[id]?.endMs == null) {
      return Math.min(durationMs, (marks[id]?.startMs ?? 0) + SCOPE_TAIL_SPAN_MS);
    }
    return end;
  };
  const anchorFrom = (previousId ? marks[previousId].startMs : null) ?? selectedStart ?? playheadMs;
  const anchorTo =
    (nextId ? viewEnd(nextId) : null) ?? (selectedStart !== null ? viewEnd(selectedId) : null) ?? anchorFrom + 4000;
  const fromMs = Math.max(0, anchorFrom - padMs);
  const toMs = Math.max(fromMs + 800, durationMs > 0 ? Math.min(durationMs, anchorTo + padMs) : anchorTo + padMs);
  return { fromMs, toMs };
}

/**
 * Start of `id` at `ms`. Refused before (or on) the previous timed start and
 * at / after the next one. A previous recorded end that would overlap is cut
 * back to the new start; this line's own end is dropped when it is no longer
 * after the start (it then ends at the next start).
 */
export function setStart(ids: readonly string[], marks: EditMap, id: string, ms: number, durationMs: number): EditResult {
  const start = Math.max(0, Math.round(ms));
  const near = around(ids, marks, id);
  if (durationMs > 0 && start >= durationMs) return { ok: false, error: "past-audio", limitMs: durationMs - 1 };
  if (near.previous && near.previous.startMs != null && start < near.previous.startMs + MIN_LINE_MS) {
    return { ok: false, error: "before-previous", limitMs: near.previous.startMs + MIN_LINE_MS };
  }
  if (near.nextStart !== null && start > near.nextStart - MIN_LINE_MS) {
    return { ok: false, error: "after-next", limitMs: near.nextStart - MIN_LINE_MS };
  }
  const current = marks[id] ?? own(null, null);
  const end = current.endMs !== null && current.endMs > start ? current.endMs : null;
  const next: EditMap = { ...marks, [id]: own(start, end) };
  let trimmedPrevious: string | undefined;
  if (near.previousId && near.previous && near.previous.endMs !== null && near.previous.endMs > start) {
    next[near.previousId] = { ...near.previous, endMs: null };
    trimmedPrevious = near.previousId;
  }
  return trimmedPrevious ? { ok: true, marks: next, trimmedPrevious } : { ok: true, marks: next };
}

/** End of `id` at `ms` (recorded). Needs a start; clamped to the next start / audio end. */
export function setEnd(ids: readonly string[], marks: EditMap, id: string, ms: number, durationMs: number): EditResult {
  const current = marks[id];
  if (current?.startMs == null) return { ok: false, error: "no-start" };
  const near = around(ids, marks, id);
  let end = Math.round(ms);
  let clamped = false;
  const ceiling = Math.min(near.nextStart ?? Number.MAX_SAFE_INTEGER, durationMs > 0 ? durationMs : Number.MAX_SAFE_INTEGER);
  if (end > ceiling) {
    end = ceiling;
    clamped = true;
  }
  if (end < current.startMs + MIN_LINE_MS) return { ok: false, error: "end-before-start", limitMs: current.startMs + MIN_LINE_MS };
  return { ok: true, marks: { ...marks, [id]: own(current.startMs, end) }, clamped };
}

/** Moves one edge by `deltaMs` (the end starts from its effective value when it is automatic). */
export function nudge(ids: readonly string[], marks: EditMap, id: string, edge: "start" | "end", deltaMs: number, durationMs: number): EditResult {
  const current = marks[id];
  if (current?.startMs == null) return { ok: false, error: "no-start" };
  if (edge === "start") return setStart(ids, marks, id, current.startMs + deltaMs, durationMs);
  const base = effectiveEnd(ids, marks, id, durationMs) ?? current.startMs;
  return setEnd(ids, marks, id, base + deltaMs, durationMs);
}

/** Moves the whole line (start and a recorded end) by `deltaMs`, keeping its length. */
export function moveLine(ids: readonly string[], marks: EditMap, id: string, deltaMs: number, durationMs: number): EditResult {
  const current = marks[id];
  if (current?.startMs == null) return { ok: false, error: "no-start" };
  const near = around(ids, marks, id);
  if (current.endMs !== null) {
    const ceiling = Math.min(near.nextStart ?? Number.MAX_SAFE_INTEGER, durationMs > 0 ? durationMs : Number.MAX_SAFE_INTEGER);
    if (current.endMs + deltaMs > ceiling) return { ok: false, error: "after-next", limitMs: ceiling };
  }
  const started = setStart(ids, marks, id, current.startMs + deltaMs, durationMs);
  if (!started.ok) return started;
  const startMs = current.startMs + Math.round(deltaMs);
  const endMs = current.endMs === null ? null : current.endMs + Math.round(deltaMs);
  return { ...started, marks: { ...started.marks, [id]: own(Math.max(0, startMs), endMs) } };
}

/**
 * The boundary between `rightId` and the timed line before it moves to `ms`:
 * the right line starts there and the left line ends there when its end
 * followed that start (automatic, or recorded and touching) or would
 * overlap it. A recorded gap stays. The right line keeps its length limit:
 * it may not start at / after its own end. Both lines become hand-made.
 */
export function moveBoundary(ids: readonly string[], marks: EditMap, rightId: string, ms: number, durationMs: number): EditResult {
  const right = marks[rightId];
  if (right?.startMs == null) return { ok: false, error: "no-start" };
  const near = around(ids, marks, rightId);
  if (!near.previousId || !near.previous || near.previous.startMs == null) return setStart(ids, marks, rightId, ms, durationMs);
  const start = Math.max(0, Math.round(ms));
  if (durationMs > 0 && start >= durationMs) return { ok: false, error: "past-audio", limitMs: durationMs - 1 };
  const floor = near.previous.startMs + MIN_LINE_MS;
  if (start < floor) return { ok: false, error: "before-previous", limitMs: floor };
  const rightEnd = right.endMs ?? near.nextStart ?? (durationMs > 0 ? durationMs : Number.MAX_SAFE_INTEGER);
  if (start > rightEnd - MIN_LINE_MS) return { ok: false, error: "after-next", limitMs: rightEnd - MIN_LINE_MS };
  const left = near.previous;
  const touching = left.endMs !== null && Math.abs(left.endMs - right.startMs) <= 1;
  const leftEnd = left.endMs === null ? null : touching || left.endMs > start ? start : left.endMs;
  const next: EditMap = { ...marks, [rightId]: own(start, right.endMs) };
  if (leftEnd !== left.endMs) next[near.previousId] = own(left.startMs, leftEnd);
  return { ok: true, marks: next };
}

/** The timed line just before `id` (the left side of its start boundary), or null. */
export function previousTimed(ids: readonly string[], marks: EditMap, id: string): string | null {
  return around(ids, marks, id).previousId;
}

/** The line ends where the next one starts again (the recorded end goes). */
export function autoEnd(marks: EditMap, id: string): EditResult {
  const current = marks[id];
  if (current?.startMs == null) return { ok: false, error: "no-start" };
  return { ok: true, marks: { ...marks, [id]: own(current.startMs, null) } };
}

export function clearLine(marks: EditMap, id: string): EditResult {
  const current = marks[id];
  if (current?.startMs == null) return { ok: false, error: "no-start" };
  return { ok: true, marks: { ...marks, [id]: own(null, null) } };
}

/**
 * Ripple: `id` and every timed line after it move by `deltaMs` (the common
 * "from here on it drifts" fix). Labels stay. Refused when the first moved
 * line would reach the previous one or the last one would leave the audio; a
 * previous recorded end that would overlap is cut back, moved ends past the
 * audio end become automatic.
 */
export function rippleShift(ids: readonly string[], marks: EditMap, id: string, deltaMs: number, durationMs: number): EditResult {
  const delta = Math.round(deltaMs);
  const from = ids.indexOf(id);
  if (from < 0) return { ok: false, error: "nothing-timed" };
  const moved = ids.slice(from).filter((lineId) => marks[lineId]?.startMs != null);
  if (moved.length === 0) return { ok: false, error: "nothing-timed" };
  const first = marks[moved[0]].startMs as number;
  const near = around(ids, marks, moved[0]);
  const floor = near.previous?.startMs != null ? near.previous.startMs + MIN_LINE_MS : 0;
  if (first + delta < floor) return { ok: false, error: "before-previous", limitMs: floor - first };
  const last = marks[moved[moved.length - 1]].startMs as number;
  if (durationMs > 0 && last + delta >= durationMs) return { ok: false, error: "past-audio", limitMs: durationMs - 1 - last };
  const next: EditMap = { ...marks };
  for (const lineId of moved) {
    const mark = marks[lineId];
    const endMs = mark.endMs === null ? null : durationMs > 0 && mark.endMs + delta > durationMs ? null : mark.endMs + delta;
    next[lineId] = { ...mark, startMs: (mark.startMs as number) + delta, endMs };
  }
  let trimmedPrevious: string | undefined;
  if (near.previousId && near.previous && near.previous.endMs !== null && near.previous.endMs > first + delta) {
    next[near.previousId] = { ...near.previous, endMs: null };
    trimmedPrevious = near.previousId;
  }
  return trimmedPrevious ? { ok: true, marks: next, trimmedPrevious } : { ok: true, marks: next };
}

/** Line ids in order that still want a listen: timed, imported / Whisper, not confirmed. */
export function unconfirmedIds(ids: readonly string[], marks: EditMap, reviewed: ReadonlySet<string>): string[] {
  return ids.filter((id) => {
    const mark = marks[id];
    return mark?.startMs != null && (mark.source === "imported" || mark.source === "whisper") && !reviewed.has(id);
  });
}

/** The first id of `wanted` after `currentId` in `ids` order, wrapping around; null when empty. */
export function nextOf(ids: readonly string[], wanted: readonly string[], currentId: string | null, step: 1 | -1 = 1): string | null {
  if (wanted.length === 0) return null;
  const set = new Set(wanted);
  const start = currentId ? ids.indexOf(currentId) : -1;
  for (let offset = 1; offset <= ids.length; offset += 1) {
    const index = (((start + offset * step) % ids.length) + ids.length) % ids.length;
    if (set.has(ids[index])) return ids[index];
  }
  return null;
}
