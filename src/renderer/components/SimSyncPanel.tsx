import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  Locate,
  Minus,
  Play,
  Plus,
  Redo2,
  Repeat,
  Rewind,
  SkipForward,
  SlidersHorizontal,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import type { ProjectDetail } from "@shared/types";
import { isBlockingProblem, problemLabel, resolveTimings, type ResolvedTiming } from "@shared/timing";
import { LOW_SYNC_CONFIDENCE } from "@shared/lyricsync";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatMs, parseTimecode } from "../format";
import { claimTimelineUndo, undoKeyOf } from "../undoHistory";
import {
  autoEnd,
  clearLine,
  effectiveEnd,
  moveLine,
  nextOf,
  nudge,
  rippleShift,
  setEnd,
  setStart,
  unconfirmedIds,
  type EditError,
  type EditMap,
  type EditResult,
} from "../syncEdit";
import { buildWave, drawWave, type DecodedLike, type WaveData } from "./AudioTimeline";
import { Badge, useToast } from "./ui";

/* ================================================================== */
/* State: live timings with undo / redo and a debounced save           */
/* ================================================================== */

const HISTORY_LIMIT = 200;
const SAVE_DELAY_MS = 500;

function marksOf(ids: readonly string[], detail: ProjectDetail): EditMap {
  const map: EditMap = {};
  for (const id of ids) map[id] = { startMs: null, endMs: null };
  for (const mark of detail.marks) {
    if (!(mark.lineId in map)) continue;
    const source = mark.startMs !== null && (mark.source === "imported" || mark.source === "whisper") ? mark.source : undefined;
    map[mark.lineId] = source
      ? { startMs: mark.startMs, endMs: mark.endMs, source, confidence: mark.confidence ?? null }
      : { startMs: mark.startMs, endMs: mark.endMs };
  }
  return map;
}

function sameMark(a: EditMap[string] | undefined, b: EditMap[string]): boolean {
  return (
    !!a &&
    a.startMs === b.startMs &&
    a.endMs === b.endMs &&
    (a.source ?? "manual") === (b.source ?? "manual") &&
    ((a.source ?? "manual") === "manual" || (a.confidence ?? null) === (b.confidence ?? null))
  );
}

export type SaveState = "saved" | "pending" | "saving" | "error";

export interface SimSync {
  ids: string[];
  marks: EditMap;
  timings: ResolvedTiming[];
  durationMs: number;
  reviewed: ReadonlySet<string>;
  selectedId: string;
  select: (id: string) => void;
  commit: (next: EditMap) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  saveState: SaveState;
  saveError: string | null;
  /** Saves pending rows now (before a review needs the stored marks). */
  flush: () => Promise<boolean>;
  /** "Listened — it is right": the timings are reviewed against this audio. */
  confirm: (ids: string[]) => Promise<boolean>;
}

const cleanError = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/**
 * The simulator's own copy of the lyric / turn timings (1.0.43). The phone,
 * the readiness card and the sync editor all read it, so an edit is heard and
 * seen at once; changed rows are saved after a short pause, exactly like the
 * timeline (same API, same labels).
 */
export function useSimSync(detail: ProjectDetail, ids: string[], onChanged: () => Promise<void>): SimSync {
  const projectId = detail.summary.projectId;
  const durationMs = detail.media?.durationMs ?? 0;
  const [marks, setMarksState] = useState<EditMap>(() => marksOf(ids, detail));
  const marksRef = useRef(marks);
  const savedRef = useRef<EditMap>(marksOf(ids, detail));
  const undoRef = useRef<EditMap[]>([]);
  const redoRef = useRef<EditMap[]>([]);
  const [, setTick] = useState(0);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState(ids[0] ?? "");
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const setMarks = useCallback((next: EditMap) => {
    marksRef.current = next;
    setMarksState(next);
  }, []);
  const markDirty = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);

  /* Follow the stored marks whenever nothing local is pending. */
  useEffect(() => {
    savedRef.current = marksOf(ids, detail);
    if (dirtyRef.current) return;
    setMarks(marksOf(ids, detail));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.marks, ids]);

  useEffect(() => {
    if (!ids.includes(selectedId)) setSelectedId(ids[0] ?? "");
  }, [ids, selectedId]);

  // While the editor is on screen, Ctrl+Z outside text fields undoes timings (not the content).
  useEffect(() => claimTimelineUndo(), []);

  const commit = useCallback(
    (next: EditMap) => {
      undoRef.current.push(marksRef.current);
      if (undoRef.current.length > HISTORY_LIMIT) undoRef.current.shift();
      redoRef.current = [];
      setMarks(next);
      markDirty(true);
      setSaveState("pending");
      setSaveError(null);
      setTick((value) => value + 1);
    },
    [setMarks, markDirty],
  );
  const undo = useCallback(() => {
    const previous = undoRef.current.pop();
    if (!previous) return;
    redoRef.current.push(marksRef.current);
    setMarks(previous);
    markDirty(true);
    setSaveState("pending");
    setTick((value) => value + 1);
  }, [setMarks, markDirty]);
  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(marksRef.current);
    setMarks(next);
    markDirty(true);
    setSaveState("pending");
    setTick((value) => value + 1);
  }, [setMarks, markDirty]);

  const pendingPayload = useCallback(() => {
    const saved = savedRef.current;
    return Object.entries(marksRef.current)
      .filter(([lineId, mark]) => !sameMark(saved[lineId], mark))
      .map(([lineId, mark]) =>
        mark.source && mark.startMs !== null
          ? { lineId, startMs: mark.startMs, endMs: mark.endMs, source: mark.source, confidence: mark.confidence ?? null }
          : { lineId, startMs: mark.startMs, endMs: mark.endMs },
      );
  }, []);

  const savingRef = useRef<Promise<boolean> | null>(null);
  const flush = useCallback(async (): Promise<boolean> => {
    if (savingRef.current) await savingRef.current;
    const payload = pendingPayload();
    if (payload.length === 0) {
      markDirty(false);
      setSaveState("saved");
      return true;
    }
    const snapshot = { ...marksRef.current };
    setSaveState("saving");
    const run = (async () => {
      try {
        await api.marks.save(projectId, payload);
        const next = { ...savedRef.current };
        for (const entry of payload) next[entry.lineId] = snapshot[entry.lineId];
        savedRef.current = next;
        const still = pendingPayload().length > 0;
        markDirty(still);
        setSaveState(still ? "pending" : "saved");
        setSaveError(null);
        await onChangedRef.current();
        return true;
      } catch (error) {
        setSaveState("error");
        setSaveError(cleanError(error));
        return false;
      } finally {
        savingRef.current = null;
      }
    })();
    savingRef.current = run;
    return run;
  }, [pendingPayload, projectId, markDirty]);

  useEffect(() => {
    if (!dirty) return undefined;
    const timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dirty, marks, flush]);

  /* Leaving the simulator never loses an edit. */
  useEffect(
    () => () => {
      const payload = pendingPayload();
      if (payload.length > 0)
        void api.marks
          .save(projectId, payload)
          .then(() => onChangedRef.current())
          .catch(() => undefined);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const confirm = useCallback(
    async (lineIds: string[]): Promise<boolean> => {
      if (lineIds.length === 0) return false;
      if (!(await flush())) return false;
      try {
        await api.marks.setReviewed(projectId, lineIds, true);
        await onChangedRef.current();
        return true;
      } catch (error) {
        setSaveError(cleanError(error));
        return false;
      }
    },
    [flush, projectId],
  );

  const timings = useMemo(() => resolveTimings(ids, marks, durationMs), [ids, marks, durationMs]);
  const reviewed = useMemo(() => new Set(detail.marks.filter((mark) => mark.reviewed).map((mark) => mark.lineId)), [detail.marks]);

  return {
    ids,
    marks,
    timings,
    durationMs,
    reviewed,
    selectedId,
    select: setSelectedId,
    commit,
    undo,
    redo,
    canUndo: undoRef.current.length > 0,
    canRedo: redoRef.current.length > 0,
    saveState,
    saveError,
    flush,
    confirm,
  };
}

/* ================================================================== */
/* Waveform of the selected line                                       */
/* ================================================================== */

let waveCache: { key: string; wave: WaveData } | null = null;

/** Decodes the project audio once (shared by every visit of the simulator). */
function useWave(projectId: string, audioSha: string | undefined): WaveData | null {
  const key = `${projectId}:${audioSha ?? ""}`;
  const [wave, setWave] = useState<WaveData | null>(() => (waveCache?.key === key ? waveCache.wave : null));
  useEffect(() => {
    if (waveCache?.key === key) {
      setWave(waveCache.wave);
      return undefined;
    }
    let active = true;
    setWave(null);
    void (async () => {
      try {
        const bytes = await api.media.bytes(projectId, "audio");
        if (!bytes || typeof AudioContext === "undefined") return;
        const context = new AudioContext();
        const buffer = (await context.decodeAudioData(bytes.slice(0))) as unknown as DecodedLike;
        await context.close();
        const built = buildWave(buffer);
        waveCache = { key, wave: built };
        if (active) setWave(built);
      } catch {
        /* no waveform: the scope still shows the times */
      }
    })();
    return () => {
      active = false;
    };
  }, [key, projectId]);
  return wave;
}

/** What the player must offer the editor (the simulator's page-owned player). */
export interface SyncPlayer {
  ms: number;
  playing: boolean;
  speed: number;
  looping: boolean;
  setSpeed: (speed: number) => void;
  toggle: () => void;
  pause: () => void;
  seek: (ms: number) => void;
  playRange: (startMs: number, endMs: number, loop?: boolean) => void;
  getTime: () => number;
}

const SCOPE_H = 92;
const HANDLE_PX = 9;

/**
 * A close-up of the selected line: its waveform with the neighbours around
 * it, a draggable start and end handle and the playhead. Click elsewhere to
 * seek; one drag = one undo step.
 */
function LineScope({
  wave,
  startMs,
  endMs,
  endAuto,
  previous,
  nextStartMs,
  playheadMs,
  durationMs,
  padMs,
  onSeek,
  onEdge,
}: {
  wave: WaveData | null;
  startMs: number | null;
  endMs: number | null;
  endAuto: boolean;
  previous: { startMs: number; endMs: number } | null;
  nextStartMs: number | null;
  playheadMs: number;
  durationMs: number;
  padMs: number;
  onSeek: (ms: number) => void;
  onEdge: (edge: "start" | "end", ms: number) => void;
}): React.ReactElement {
  const { t } = useLang();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(360);
  const [drag, setDrag] = useState<{ edge: "start" | "end"; ms: number } | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const measure = (): void => setWidth(Math.max(200, Math.round(box.clientWidth || 360)));
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const shownStart = drag?.edge === "start" ? drag.ms : startMs;
  const shownEnd = drag?.edge === "end" ? drag.ms : endMs;
  // The window: the line with some air, or the playhead area for an untimed line.
  const anchorFrom = shownStart ?? playheadMs;
  const anchorTo = shownEnd ?? anchorFrom + 2500;
  const fromMs = Math.max(0, anchorFrom - padMs);
  const toMs = Math.max(fromMs + 500, durationMs > 0 ? Math.min(durationMs, anchorTo + padMs) : anchorTo + padMs);
  const msPerPx = (toMs - fromMs) / width;
  const x = useCallback((ms: number) => (ms - fromMs) / msPerPx, [fromMs, msPerPx]);
  const msAt = useCallback((px: number) => Math.round(fromMs + px * msPerPx), [fromMs, msPerPx]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(SCOPE_H * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${SCOPE_H}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0f1724";
    ctx.fillRect(0, 0, width, SCOPE_H);
    if (previous) {
      ctx.fillStyle = "rgba(150, 185, 255, 0.07)";
      ctx.fillRect(x(previous.startMs), 0, x(previous.endMs) - x(previous.startMs), SCOPE_H);
    }
    if (shownStart !== null && shownEnd !== null) {
      ctx.fillStyle = "rgba(111, 168, 242, 0.20)";
      ctx.fillRect(x(shownStart), 0, x(shownEnd) - x(shownStart), SCOPE_H);
    }
    ctx.fillStyle = "rgba(200, 216, 240, 0.55)";
    if (wave) drawWave(ctx, wave, fromMs, msPerPx, width, 14, SCOPE_H - 18);
    // Second ticks.
    ctx.fillStyle = "rgba(200, 216, 240, 0.7)";
    ctx.font = "10px ui-monospace, Consolas, monospace";
    ctx.textBaseline = "top";
    for (let second = Math.ceil(fromMs / 1000); second * 1000 <= toMs; second += 1) {
      const px = Math.round(x(second * 1000)) + 0.5;
      ctx.fillRect(px, 0, 1, 5);
      ctx.fillText(`${second}s`, px + 3, 1);
    }
    if (nextStartMs !== null) {
      ctx.fillStyle = "rgba(200, 216, 240, 0.45)";
      ctx.fillRect(Math.round(x(nextStartMs)), 0, 1, SCOPE_H);
    }
    const handle = (ms: number, color: string, dashed: boolean): void => {
      const px = Math.round(x(ms)) + 0.5;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(dashed ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, SCOPE_H);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.fillRect(px - 4, SCOPE_H - 10, 8, 10);
    };
    if (shownStart !== null) handle(shownStart, "#57d6a4", false);
    if (shownEnd !== null) handle(shownEnd, "#f2c27d", endAuto && drag?.edge !== "end");
    ctx.fillStyle = "#ff8a80";
    ctx.fillRect(Math.round(x(playheadMs)), 0, 1, SCOPE_H);
  }, [wave, width, fromMs, toMs, msPerPx, x, previous, shownStart, shownEnd, endAuto, nextStartMs, playheadMs, drag]);

  const pointerX = (event: React.PointerEvent): number => event.clientX - event.currentTarget.getBoundingClientRect().left;

  const onDown = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const px = pointerX(event);
    const nearStart = startMs !== null && Math.abs(px - x(startMs)) <= HANDLE_PX;
    const nearEnd = endMs !== null && Math.abs(px - x(endMs)) <= HANDLE_PX;
    if (nearStart || nearEnd) {
      // The closer handle wins when both are near (a very short line).
      const edge =
        nearStart && nearEnd ? (Math.abs(px - x(startMs as number)) <= Math.abs(px - x(endMs as number)) ? "start" : "end") : nearStart ? "start" : "end";
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({ edge, ms: msAt(px) });
      return;
    }
    onSeek(msAt(px));
  };
  const onMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (drag) {
      setDrag({ edge: drag.edge, ms: msAt(pointerX(event)) });
      return;
    }
    const px = pointerX(event);
    const near = (startMs !== null && Math.abs(px - x(startMs)) <= HANDLE_PX) || (endMs !== null && Math.abs(px - x(endMs)) <= HANDLE_PX);
    event.currentTarget.style.cursor = near ? "ew-resize" : "pointer";
  };
  const onUp = (): void => {
    if (!drag) return;
    const done = drag;
    setDrag(null);
    if (done.edge === "start" ? done.ms !== startMs : done.ms !== endMs) onEdge(done.edge, done.ms);
  };

  return (
    <div className="ss-scope" ref={boxRef} dir="ltr">
      <canvas
        ref={canvasRef}
        className="ss-scope-canvas"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => setDrag(null)}
        aria-label={t(
          "موج صدای این سطر: لبه‌ها را بکشید، جای دیگر کلیک کنید تا پخش از همان‌جا شروع شود",
          "This line's waveform: drag the edges, click elsewhere to seek",
        )}
      />
      {drag ? <span className="ss-scope-drag">{formatMs(drag.ms)}</span> : null}
      {!wave ? <span className="ss-scope-wait tiny muted">{t("موج صدا در حال آماده شدن…", "Preparing the waveform…")}</span> : null}
    </div>
  );
}

/* ================================================================== */
/* Panel                                                               */
/* ================================================================== */

export interface SyncLine {
  id: string;
  text: string;
  /** Translation shown under the text (Persian). */
  meaning?: string;
  /** Speaker name (ReeTalk) or the language of a foreign song line. */
  badge?: string;
}

type ListFilter = "all" | "problems" | "unconfirmed" | "untimed";
const NUDGE_SMALL = 20;
const NUDGE_BIG = 100;
const SPEED_CHOICES = [0.5, 0.75, 1] as const;
const PREROLL_MS = 1500;

function TimeField({
  value,
  disabled,
  onCommit,
  label,
}: {
  value: number | null;
  disabled?: boolean;
  onCommit: (ms: number) => void;
  label: string;
}): React.ReactElement {
  const [text, setText] = useState(formatMs(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(value === null ? "" : formatMs(value));
  }, [value, editing]);
  const apply = (): void => {
    setEditing(false);
    const parsed = parseTimecode(text);
    if (parsed === null || parsed === value) {
      setText(value === null ? "" : formatMs(value));
      return;
    }
    onCommit(parsed);
  };
  return (
    <input
      className="input mono ss-time-input"
      dir="ltr"
      aria-label={label}
      placeholder="mm:ss.mmm"
      value={text}
      disabled={disabled}
      onFocus={() => setEditing(true)}
      onChange={(event) => setText(event.target.value)}
      onBlur={apply}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          (event.target as HTMLInputElement).blur();
        } else if (event.key === "Escape") {
          setText(value === null ? "" : formatMs(value));
          setEditing(false);
          (event.target as HTMLInputElement).blur();
        }
      }}
      spellCheck={false}
    />
  );
}

function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  tone,
  children,
  className,
}: {
  icon?: React.ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean | "true" }>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "accent" | "ok" | "warn";
  children?: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <button
      type="button"
      className={`ss-btn${tone ? ` ss-btn-${tone}` : ""}${children ? "" : " ss-btn-icon"}${className ? ` ${className}` : ""}`}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={children ? undefined : label}
    >
      {Icon ? <Icon size={14} strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/**
 * Line-by-line sync editor beside the phone (1.0.43): everything the
 * timeline does for one line — and only for the line in front of you — while
 * the simulator shows exactly how the phone will follow it.
 */
export function SimSyncPanel({
  sync,
  player,
  lines,
  kind,
  projectId,
  audioSha,
}: {
  sync: SimSync;
  player: SyncPlayer;
  lines: SyncLine[];
  kind: "song" | "reetalk";
  projectId: string;
  audioSha?: string;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const wave = useWave(projectId, audioSha);
  const [filter, setFilter] = useState<ListFilter>("all");
  const [follow, setFollow] = useState(false);
  const [padMs, setPadMs] = useState(1200);
  const [rippleText, setRippleText] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);
  const { ids, marks, timings, durationMs, selectedId, select, commit, reviewed } = sync;
  const unit = kind === "reetalk" ? t("نوبت", "Turn") : t("سطر", "Line");

  const index = Math.max(0, ids.indexOf(selectedId));
  const line = lines[index];
  const timing = timings[index];
  const mark = marks[selectedId];
  const timed = mark?.startMs != null;
  const endAuto = timed && mark?.endMs == null;
  const shownEnd = timed ? effectiveEnd(ids, marks, selectedId, durationMs) : null;
  const unconfirmed = useMemo(() => unconfirmedIds(ids, marks, reviewed), [ids, marks, reviewed]);
  const problemIds = useMemo(
    () => timings.filter((item) => item.problems.some((problem) => problem !== "no-start" && isBlockingProblem(problem, kind))).map((item) => item.id),
    [timings, kind],
  );
  const untimedIds = useMemo(() => timings.filter((item) => item.startMs === null).map((item) => item.id), [timings]);
  const needsListen = unconfirmed.includes(selectedId);
  const low = needsListen && (mark?.confidence ?? 0) < LOW_SYNC_CONFIDENCE;
  const number = (id: string): number => ids.indexOf(id) + 1;

  /* The neighbours drawn in the scope. */
  const previousTimed = useMemo(() => {
    for (let at = index - 1; at >= 0; at -= 1) {
      const item = timings[at];
      if (item?.startMs != null && item.endMs != null) return { startMs: item.startMs, endMs: item.endMs };
    }
    return null;
  }, [timings, index]);
  const nextStartMs = useMemo(() => {
    for (let at = index + 1; at < ids.length; at += 1) {
      const start = marks[ids[at]]?.startMs;
      if (start != null) return start;
    }
    return null;
  }, [ids, marks, index]);

  const explain = useCallback(
    (error: EditError, limitMs: number | undefined, id: string): string => {
      const n = number(id);
      const at = limitMs !== undefined ? formatMs(limitMs) : "";
      switch (error) {
        case "no-start":
          return t(`${unit} ${n} هنوز شروع ندارد: اول شروع را بگذارید (M).`, `${unit} ${n} has no start yet: set the start first (M).`);
        case "before-previous":
          return t(
            `${unit} ${n} نمی‌تواند قبل از ${unit} قبلی شروع شود (زودترین: ${at}).`,
            `${unit} ${n} cannot start before the previous one (earliest ${at}).`,
          );
        case "after-next":
          return t(`${unit} ${n} نمی‌تواند از ${unit} بعدی جلو بزند (دیرترین: ${at}).`, `${unit} ${n} cannot pass the next one (latest ${at}).`);
        case "past-audio":
          return t(`بعد از پایان صوت نمی‌شود (حداکثر ${at}).`, `Not past the end of the audio (at most ${at}).`);
        case "end-before-start":
          return t(`پایان باید بعد از شروع باشد (زودترین: ${at}).`, `The end must come after the start (earliest ${at}).`);
        case "nothing-timed":
          return t("از این‌جا به بعد هیچ سطری زمان ندارد.", "No line from here on has a timing.");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids, t, unit],
  );

  /** Commits an edit or says why it was refused. */
  const apply = useCallback(
    (result: EditResult, id: string = selectedId): boolean => {
      if (!result.ok) {
        toast.push(explain(result.error, result.limitMs, id), "bad");
        return false;
      }
      commit(result.marks);
      if (result.ok && result.clamped)
        toast.push(t("پایان به شروعِ سطر بعد / پایان صوت محدود شد.", "The end was held at the next start / the audio end."), "info");
      return true;
    },
    [commit, explain, selectedId, t, toast],
  );

  const goTo = useCallback(
    (id: string | null, seek = true) => {
      if (!id) return;
      select(id);
      const start = marks[id]?.startMs;
      if (seek && start != null && !player.playing) player.seek(start);
    },
    [marks, player, select],
  );
  const step = useCallback((delta: 1 | -1) => goTo(ids[Math.max(0, Math.min(ids.length - 1, index + delta))] ?? null), [goTo, ids, index]);

  const playLine = useCallback(
    (loop = false, preroll = false) => {
      if (!timing || timing.startMs === null || timing.endMs === null) {
        toast.push(t(`${unit} ${index + 1} هنوز زمان ندارد.`, `${unit} ${index + 1} has no timing yet.`), "bad");
        return;
      }
      player.playRange(preroll ? Math.max(0, timing.startMs - PREROLL_MS) : timing.startMs, timing.endMs, loop);
    },
    [timing, player, toast, t, unit, index],
  );
  const playWithNext = useCallback(() => {
    const next = timings[index + 1];
    if (!timing || timing.startMs === null) return;
    const end = next?.endMs ?? timing.endMs;
    if (end !== null) player.playRange(timing.startMs, end);
  }, [timings, timing, index, player]);

  /** Tap sync: this line starts now, the next one becomes the line to tap. */
  const startHere = useCallback(() => {
    if (!selectedId) return;
    if (apply(setStart(ids, marks, selectedId, player.getTime(), durationMs))) {
      const next = ids[index + 1];
      if (next) select(next);
    }
  }, [apply, ids, marks, selectedId, player, durationMs, index, select]);
  const endHere = useCallback(() => {
    if (selectedId) apply(setEnd(ids, marks, selectedId, player.getTime(), durationMs));
  }, [apply, ids, marks, selectedId, player, durationMs]);
  const nudgeEdge = useCallback(
    (edge: "start" | "end", delta: number) => apply(nudge(ids, marks, selectedId, edge, delta, durationMs)),
    [apply, ids, marks, selectedId, durationMs],
  );

  const confirmLine = useCallback(
    async (advance: boolean) => {
      if (!needsListen) {
        if (advance) goTo(nextOf(ids, unconfirmed, selectedId));
        return;
      }
      if (await sync.confirm([selectedId])) {
        toast.push(t(`${unit} ${index + 1} تأیید شد.`, `${unit} ${index + 1} confirmed.`), "ok");
        if (advance)
          goTo(
            nextOf(
              ids,
              unconfirmed.filter((id) => id !== selectedId),
              selectedId,
            ),
          );
      } else if (sync.saveError) toast.push(sync.saveError, "bad");
    },
    [needsListen, goTo, ids, unconfirmed, selectedId, sync, toast, t, unit, index],
  );

  const ripple = useCallback(
    (seconds: number) => {
      const done = apply(rippleShift(ids, marks, selectedId, seconds * 1000, durationMs));
      if (done) {
        const count = ids.slice(index).filter((id) => marks[id]?.startMs != null).length;
        toast.push(
          t(
            `${count} ${kind === "reetalk" ? "نوبت" : "سطر"} از ${unit} ${index + 1} به بعد ${Math.abs(seconds)} ثانیه ${seconds > 0 ? "دیرتر" : "زودتر"} شد (Ctrl+Z = برگشت).`,
            `${count} line(s) from ${index + 1} on moved ${Math.abs(seconds)} s ${seconds > 0 ? "later" : "earlier"} (Ctrl+Z undoes).`,
          ),
          "ok",
        );
      }
    },
    [apply, ids, marks, selectedId, durationMs, index, toast, t, unit, kind],
  );
  const rippleTyped = (): void => {
    const text = rippleText.trim().replace(",", ".").replace("٫", ".");
    const seconds = Number(text);
    if (!text || !Number.isFinite(seconds) || seconds === 0) {
      toast.push(t("مقدار را به ثانیه بنویسید، مثلاً 0.25 یا ‎-0.4‎.", "Type seconds, e.g. 0.25 or -0.4."), "bad");
      return;
    }
    ripple(seconds);
    setRippleText("");
  };

  /* Follow playback: the line being sung becomes the line in the editor. */
  const activeIndex = useMemo(() => {
    if (!player.playing) return -1;
    let found = -1;
    for (const item of timings) if (item.startMs !== null && item.endMs !== null && player.ms >= item.startMs && player.ms < item.endMs) found = item.index;
    return found;
  }, [player.playing, player.ms, timings]);
  useEffect(() => {
    if (follow && activeIndex >= 0 && ids[activeIndex] && ids[activeIndex] !== selectedId) select(ids[activeIndex]);
  }, [follow, activeIndex, ids, selectedId, select]);

  /* Keep the selected row visible in the list. */
  useEffect(() => {
    const list = listRef.current;
    const row = list ? Array.from(list.querySelectorAll<HTMLElement>("[data-ss-id]")).find((element) => element.dataset.ssId === selectedId) : undefined;
    if (list && row && typeof list.scrollTo === "function")
      list.scrollTo({ top: row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2, behavior: "smooth" });
  }, [selectedId]);

  /* Keyboard: the same letters as the timeline, plus the nudges (bound once, reads the latest state). */
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => keyRef.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  keyRef.current = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return;
    if (target?.closest?.(".modal-backdrop, .ph-line-sheet")) return;
    const undoKey = undoKeyOf(event);
    if (undoKey) {
      event.preventDefault();
      if (undoKey === "undo") sync.undo();
      else sync.redo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const big = event.shiftKey ? NUDGE_BIG : NUDGE_SMALL;
    const handled = ((): boolean => {
      switch (event.code) {
        case "Space":
          player.toggle();
          return true;
        case "KeyM":
          startHere();
          return true;
        case "KeyE":
          endHere();
          return true;
        case "KeyP":
          playLine(false, event.shiftKey);
          return true;
        case "KeyL":
          if (player.looping) player.pause();
          else playLine(true);
          return true;
        case "KeyN":
          goTo(nextOf(ids, [...new Set([...problemIds, ...unconfirmed])], selectedId));
          return true;
        case "KeyJ":
        case "ArrowUp":
          step(-1);
          return true;
        case "KeyK":
        case "ArrowDown":
          step(1);
          return true;
        case "BracketLeft":
          nudgeEdge("start", -big);
          return true;
        case "BracketRight":
          nudgeEdge("start", big);
          return true;
        case "Comma":
          nudgeEdge("end", -big);
          return true;
        case "Period":
          nudgeEdge("end", big);
          return true;
        case "ArrowLeft":
          player.seek(player.ms - (event.shiftKey ? 1000 : 100));
          return true;
        case "ArrowRight":
          player.seek(player.ms + (event.shiftKey ? 1000 : 100));
          return true;
        case "Enter":
        case "NumpadEnter":
          void confirmLine(true);
          return true;
        case "Delete":
        case "Backspace":
          apply(clearLine(marks, selectedId));
          return true;
        default:
          return false;
      }
    })();
    if (handled) event.preventDefault();
  };

  const listIds = filter === "problems" ? problemIds : filter === "unconfirmed" ? unconfirmed : filter === "untimed" ? untimedIds : ids;
  const timedCount = ids.length - untimedIds.length;
  const sourceBadge = (): React.ReactElement => {
    if (!timed) return <Badge tone="muted">{t("بی‌زمان", "untimed")}</Badge>;
    if (mark?.source === "imported" || mark?.source === "whisper") {
      const label = mark.source === "imported" ? t("وارداتی", "imported") : "Whisper";
      const confidence = mark.confidence != null ? ` ${Math.round(mark.confidence * 100)}٪` : "";
      return reviewed.has(selectedId) ? (
        <Badge tone="ok">
          {label} · {t("تأییدشده", "confirmed")}
        </Badge>
      ) : (
        <Badge tone={low ? "warn" : "info"} title={t("هنوز کسی گوش نداده و تأیید نکرده", "Nobody listened and confirmed it yet")}>
          {label}
          {confidence} · {t("تأییدنشده", "unconfirmed")}
        </Badge>
      );
    }
    return reviewed.has(selectedId) ? (
      <Badge tone="ok">{t("دستی · تأییدشده", "manual · confirmed")}</Badge>
    ) : (
      <Badge tone="neutral">{t("دستی", "manual")}</Badge>
    );
  };
  const saveLabel =
    sync.saveState === "saved"
      ? t("ذخیره شد", "Saved")
      : sync.saveState === "saving"
        ? t("در حال ذخیره…", "Saving…")
        : sync.saveState === "pending"
          ? t("ذخیره می‌شود…", "Saving soon…")
          : t("ذخیره نشد", "Not saved");
  const lineProblems = timing?.problems.filter((problem) => problem !== "no-start") ?? [];

  return (
    <section className="preview-card ss-panel" aria-label={t("ویرایشگر سینک خط‌به‌خط", "Line-by-line sync editor")}>
      <header className="ss-head">
        <h3>
          <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" /> {t("ویرایشگر سینک خط‌به‌خط", "Line-by-line sync editor")}
        </h3>
        <span className={`ss-save ss-save-${sync.saveState}`} title={sync.saveError ?? undefined}>
          <span className="ss-save-dot" /> {saveLabel}
        </span>
        <IconButton icon={Undo2} label={t("برگشت (Ctrl+Z)", "Undo (Ctrl+Z)")} onClick={sync.undo} disabled={!sync.canUndo} />
        <IconButton icon={Redo2} label={t("جلو (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")} onClick={sync.redo} disabled={!sync.canRedo} />
      </header>
      {sync.saveState === "error" && sync.saveError ? <div className="callout callout-bad tiny">{sync.saveError}</div> : null}

      <div className="ss-stats">
        <Badge tone={timedCount === ids.length ? "ok" : "warn"}>
          {t("زمان‌دار", "timed")} {timedCount}/{ids.length}
        </Badge>
        {problemIds.length > 0 ? (
          <Badge tone="bad">
            {t("مشکل", "problems")} {problemIds.length}
          </Badge>
        ) : null}
        {unconfirmed.length > 0 ? (
          <Badge tone="warn">
            {t("تأییدنشده", "unconfirmed")} {unconfirmed.length}
          </Badge>
        ) : null}
        <span className="ss-grow" />
        <label
          className="ss-follow"
          title={t("هنگام پخش، سطری که خوانده می‌شود خودکار در ویرایشگر باز می‌شود", "While playing, the line being sung opens in the editor")}
        >
          <input type="checkbox" checked={follow} onChange={(event) => setFollow(event.target.checked)} /> {t("دنبال کردن پخش", "Follow playback")}
        </label>
      </div>

      {/* ---------------- the line in front of you ---------------- */}
      <div className={`ss-line${low ? " is-low" : ""}${lineProblems.length ? " is-problem" : ""}`}>
        <div className="ss-line-top">
          <IconButton icon={ChevronRight} label={t("سطر قبل (J / ↑)", "Previous line (J / ↑)")} onClick={() => step(-1)} disabled={index === 0} />
          <span className="ss-line-n">
            {unit} {index + 1}
            <span className="muted"> / {ids.length}</span>
          </span>
          <IconButton icon={ChevronLeft} label={t("سطر بعد (K / ↓)", "Next line (K / ↓)")} onClick={() => step(1)} disabled={index >= ids.length - 1} />
          {line?.badge ? <Badge tone="muted">{line.badge}</Badge> : null}
          {sourceBadge()}
          <span className="ss-grow" />
          <IconButton
            icon={TriangleAlert}
            label={t("بعدیِ نیازمند توجه: مشکل‌دار یا تأییدنشده (N)", "Next that needs attention: a problem or unconfirmed (N)")}
            onClick={() => goTo(nextOf(ids, [...new Set([...problemIds, ...unconfirmed])], selectedId))}
            disabled={problemIds.length + unconfirmed.length === 0}
          >
            {t("بعدیِ نیازمند توجه", "Next to check")}
          </IconButton>
        </div>
        <div className="ss-line-text" dir="auto">
          {line?.text || "—"}
        </div>
        {line?.meaning ? (
          <div className="ss-line-meaning tiny muted" dir="rtl">
            {line.meaning}
          </div>
        ) : null}
        {lineProblems.length > 0 ? (
          <div className="ss-line-problems tiny">{lineProblems.map((problem) => problemLabel(problem, lang === "fa" ? "fa" : "en")).join(" · ")}</div>
        ) : null}
      </div>

      <LineScope
        wave={wave}
        startMs={mark?.startMs ?? null}
        endMs={shownEnd}
        endAuto={endAuto}
        previous={previousTimed}
        nextStartMs={nextStartMs}
        playheadMs={player.ms}
        durationMs={durationMs}
        padMs={padMs}
        onSeek={player.seek}
        onEdge={(edge, ms) => apply(edge === "start" ? setStart(ids, marks, selectedId, ms, durationMs) : setEnd(ids, marks, selectedId, ms, durationMs))}
      />
      <div className="ss-scope-bar tiny muted">
        <span dir="ltr">
          {formatMs(player.ms)} · {t("طول سطر", "length")} {timed && shownEnd !== null ? `${((shownEnd - (mark?.startMs ?? 0)) / 1000).toFixed(2)} s` : "—"}
        </span>
        <span className="ss-grow" />
        <IconButton icon={Plus} label={t("نزدیک‌تر", "Zoom in")} onClick={() => setPadMs((value) => Math.max(250, Math.round(value / 1.6)))} />
        <IconButton icon={Minus} label={t("دورتر", "Zoom out")} onClick={() => setPadMs((value) => Math.min(8000, Math.round(value * 1.6)))} />
      </div>

      {/* ---------------- listen ---------------- */}
      <div className="ss-row ss-transport">
        <IconButton icon={Play} label={t("پخش همین سطر (P)", "Play this line (P)")} onClick={() => playLine()} disabled={!timed} tone="accent">
          {t("پخش سطر", "Play line")}
        </IconButton>
        <IconButton
          icon={Rewind}
          label={t(`پخش با ${PREROLL_MS / 1000} ثانیه قبل از شروع (Shift+P)`, `Play with ${PREROLL_MS / 1000} s lead-in (Shift+P)`)}
          onClick={() => playLine(false, true)}
          disabled={!timed}
        >
          {t("با پیش‌پخش", "Lead-in")}
        </IconButton>
        <IconButton
          icon={Repeat}
          label={t("تکرار پشت‌سرهم این سطر تا وقتی درست شود (L)", "Loop this line while you fix it (L)")}
          onClick={() => (player.looping ? player.pause() : playLine(true))}
          disabled={!timed}
          className={player.looping ? "is-on" : undefined}
        >
          {t("تکرار", "Loop")}
        </IconButton>
        <IconButton
          icon={SkipForward}
          label={t("این سطر و سطر بعد پشت‌سرهم (مرز دو سطر)", "This and the next line (hear the boundary)")}
          onClick={playWithNext}
          disabled={!timed}
        >
          {t("+ بعدی", "+ next")}
        </IconButton>
        <span className="ss-grow" />
        <span className="ss-speeds" role="group" aria-label={t("سرعت پخش", "Playback speed")}>
          {SPEED_CHOICES.map((speed) => (
            <button key={speed} type="button" className={`ss-chip${player.speed === speed ? " is-on" : ""}`} onClick={() => player.setSpeed(speed)}>
              {speed}×
            </button>
          ))}
        </span>
      </div>

      {/* ---------------- start / end ---------------- */}
      <div className="ss-edge">
        <span className="ss-edge-label ss-edge-start">{t("شروع", "Start")}</span>
        <IconButton
          label={t(`${NUDGE_BIG} میلی‌ثانیه زودتر (Shift+[)`, `${NUDGE_BIG} ms earlier (Shift+[)`)}
          onClick={() => nudgeEdge("start", -NUDGE_BIG)}
          disabled={!timed}
        >
          −{NUDGE_BIG}
        </IconButton>
        <IconButton
          label={t(`${NUDGE_SMALL} میلی‌ثانیه زودتر ([)`, `${NUDGE_SMALL} ms earlier ([)`)}
          onClick={() => nudgeEdge("start", -NUDGE_SMALL)}
          disabled={!timed}
        >
          −{NUDGE_SMALL}
        </IconButton>
        <TimeField
          value={mark?.startMs ?? null}
          label={t("زمان شروع", "Start time")}
          onCommit={(ms) => apply(setStart(ids, marks, selectedId, ms, durationMs))}
        />
        <IconButton
          label={t(`${NUDGE_SMALL} میلی‌ثانیه دیرتر (])`, `${NUDGE_SMALL} ms later (])`)}
          onClick={() => nudgeEdge("start", NUDGE_SMALL)}
          disabled={!timed}
        >
          +{NUDGE_SMALL}
        </IconButton>
        <IconButton
          label={t(`${NUDGE_BIG} میلی‌ثانیه دیرتر (Shift+])`, `${NUDGE_BIG} ms later (Shift+])`)}
          onClick={() => nudgeEdge("start", NUDGE_BIG)}
          disabled={!timed}
        >
          +{NUDGE_BIG}
        </IconButton>
        <IconButton
          icon={Crosshair}
          label={t("شروع = همین لحظهٔ پخش، بعد سطر بعدی (M)", "Start = the playhead, then the next line (M)")}
          onClick={startHere}
          tone="ok"
        >
          {t("الان (M)", "Now (M)")}
        </IconButton>
      </div>
      <div className="ss-edge">
        <span className="ss-edge-label ss-edge-end">{t("پایان", "End")}</span>
        <IconButton
          label={t(`${NUDGE_BIG} میلی‌ثانیه زودتر (Shift+,)`, `${NUDGE_BIG} ms earlier (Shift+,)`)}
          onClick={() => nudgeEdge("end", -NUDGE_BIG)}
          disabled={!timed}
        >
          −{NUDGE_BIG}
        </IconButton>
        <IconButton
          label={t(`${NUDGE_SMALL} میلی‌ثانیه زودتر (,)`, `${NUDGE_SMALL} ms earlier (,)`)}
          onClick={() => nudgeEdge("end", -NUDGE_SMALL)}
          disabled={!timed}
        >
          −{NUDGE_SMALL}
        </IconButton>
        <TimeField
          value={shownEnd}
          disabled={!timed}
          label={t("زمان پایان", "End time")}
          onCommit={(ms) => apply(setEnd(ids, marks, selectedId, ms, durationMs))}
        />
        <IconButton
          label={t(`${NUDGE_SMALL} میلی‌ثانیه دیرتر (.)`, `${NUDGE_SMALL} ms later (.)`)}
          onClick={() => nudgeEdge("end", NUDGE_SMALL)}
          disabled={!timed}
        >
          +{NUDGE_SMALL}
        </IconButton>
        <IconButton
          label={t(`${NUDGE_BIG} میلی‌ثانیه دیرتر (Shift+.)`, `${NUDGE_BIG} ms later (Shift+.)`)}
          onClick={() => nudgeEdge("end", NUDGE_BIG)}
          disabled={!timed}
        >
          +{NUDGE_BIG}
        </IconButton>
        <IconButton icon={Crosshair} label={t("پایان = همین لحظهٔ پخش (E)", "End = the playhead (E)")} onClick={endHere} disabled={!timed} tone="warn">
          {t("الان (E)", "Now (E)")}
        </IconButton>
      </div>
      <div className="ss-row ss-edge-extra tiny">
        {endAuto ? (
          <span className="muted">{t("پایان خودکار: سطر تا شروع سطر بعد ادامه دارد.", "Automatic end: the line lasts until the next one starts.")}</span>
        ) : timed ? (
          <button
            type="button"
            className="link-btn"
            onClick={() => apply(autoEnd(marks, selectedId))}
            title={t("پایانِ ثبت‌شده برداشته شود تا سطر تا شروع سطر بعد ادامه یابد", "Drop the recorded end so the line lasts until the next start")}
          >
            {t("پایان خودکار شود", "Make the end automatic")}
          </button>
        ) : (
          <span className="muted">
            {t(
              "این سطر زمان ندارد: آهنگ را پخش کنید و سر شروع سطر «الان (M)» را بزنید.",
              'This line has no timing: play the song and press "Now (M)" where it starts.',
            )}
          </span>
        )}
        <span className="ss-grow" />
        <IconButton
          icon={ArrowRightToLine}
          label={t("کل سطر ۵۰ میلی‌ثانیه زودتر", "Whole line 50 ms earlier")}
          onClick={() => apply(moveLine(ids, marks, selectedId, -50, durationMs))}
          disabled={!timed}
        >
          {t("کل سطر −50", "Line −50")}
        </IconButton>
        <IconButton
          icon={ArrowLeftToLine}
          label={t("کل سطر ۵۰ میلی‌ثانیه دیرتر", "Whole line 50 ms later")}
          onClick={() => apply(moveLine(ids, marks, selectedId, 50, durationMs))}
          disabled={!timed}
        >
          {t("کل سطر +50", "Line +50")}
        </IconButton>
      </div>

      {/* ---------------- decide ---------------- */}
      <div className="ss-row ss-decide">
        <IconButton
          icon={Check}
          label={
            needsListen
              ? t("گوش دادم، درست است (Enter)", "Listened — it is right (Enter)")
              : t("این سطر نیازی به تأیید ندارد", "This line needs no confirmation")
          }
          onClick={() => void confirmLine(false)}
          disabled={!needsListen}
          tone="ok"
        >
          {t("درست است", "It is right")}
        </IconButton>
        <IconButton
          icon={CheckCheck}
          label={t("تأیید و رفتن به بعدیِ تأییدنشده (Enter)", "Confirm and go to the next unconfirmed (Enter)")}
          onClick={() => void confirmLine(true)}
          disabled={unconfirmed.length === 0}
        >
          {t("تأیید و بعدی", "Confirm & next")}
        </IconButton>
        <span className="ss-grow" />
        <IconButton
          icon={Eraser}
          label={t("پاک کردن زمان این سطر (Delete)", "Clear this line's timing (Delete)")}
          onClick={() => apply(clearLine(marks, selectedId))}
          disabled={!timed}
        >
          {t("پاک کردن", "Clear")}
        </IconButton>
      </div>

      {/* ---------------- from here on ---------------- */}
      <div className="ss-ripple">
        <span
          className="ss-ripple-label"
          title={t("وقتی از یک سطر به بعد همه با هم جلو یا عقب‌اند", "When everything from a line on is early or late together")}
        >
          {t("از این سطر به بعد", "From this line on")}
        </span>
        {[-0.5, -0.1, 0.1, 0.5].map((seconds) => (
          <IconButton
            key={seconds}
            label={t(
              `این سطر و همهٔ بعدی‌ها ${Math.abs(seconds)} ثانیه ${seconds > 0 ? "دیرتر" : "زودتر"}`,
              `This and every later line ${Math.abs(seconds)} s ${seconds > 0 ? "later" : "earlier"}`,
            )}
            onClick={() => ripple(seconds)}
            disabled={!timed}
          >
            {seconds > 0 ? "+" : "−"}
            {Math.abs(seconds)}s
          </IconButton>
        ))}
        <input
          className="input mono ss-ripple-input"
          dir="ltr"
          value={rippleText}
          placeholder="±s"
          aria-label={t("جابه‌جایی به ثانیه", "Shift in seconds")}
          onChange={(event) => setRippleText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") rippleTyped();
          }}
        />
        <IconButton label={t("اعمال جابه‌جایی", "Apply the shift")} onClick={rippleTyped} disabled={!timed}>
          {t("اعمال", "Apply")}
        </IconButton>
      </div>

      {/* ---------------- every line ---------------- */}
      <div className="ss-filters" role="tablist">
        {(
          [
            ["all", t("همه", "All"), ids.length],
            ["problems", t("مشکل‌دار", "Problems"), problemIds.length],
            ["unconfirmed", t("تأییدنشده", "Unconfirmed"), unconfirmed.length],
            ["untimed", t("بی‌زمان", "Untimed"), untimedIds.length],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={`ss-chip${filter === id ? " is-on" : ""}`}
            onClick={() => setFilter(id)}
          >
            {label} <span className="ss-chip-n">{count}</span>
          </button>
        ))}
        <span className="ss-grow" />
        <IconButton
          icon={Locate}
          label={t("رفتن به سطری که الان پخش می‌شود", "Go to the line playing now")}
          onClick={() => activeIndex >= 0 && goTo(ids[activeIndex], false)}
          disabled={activeIndex < 0}
        />
      </div>
      <div className="ss-list" ref={listRef}>
        {listIds.length === 0 ? (
          <p className="tiny muted ss-empty">{t("چیزی در این فهرست نیست.", "Nothing in this list.")}</p>
        ) : (
          listIds.map((id) => {
            const at = ids.indexOf(id);
            const item = timings[at];
            const lineMark = marks[id];
            const problem = problemIds.includes(id);
            const pending = unconfirmed.includes(id);
            const lowLine = pending && (lineMark?.confidence ?? 0) < LOW_SYNC_CONFIDENCE;
            const state = item?.startMs == null ? "untimed" : problem ? "bad" : lowLine ? "low" : pending ? "pending" : "ok";
            return (
              <button
                key={id}
                type="button"
                data-ss-id={id}
                className={`ss-item is-${state}${id === selectedId ? " is-selected" : ""}${at === activeIndex ? " is-playing" : ""}`}
                onClick={() => goTo(id)}
                onDoubleClick={() => item?.startMs != null && item.endMs != null && player.playRange(item.startMs, item.endMs)}
                title={t("کلیک: انتخاب · دوبار کلیک: پخش", "Click: select · double-click: play")}
              >
                <span className="ss-item-n">{at + 1}</span>
                <span className="ss-item-dot" />
                <span className="ss-item-time" dir="ltr">
                  {item?.startMs == null ? "—" : formatMs(item.startMs).slice(0, 8)}
                </span>
                <span className="ss-item-text" dir="auto">
                  {lines[at]?.text ?? id}
                </span>
              </button>
            );
          })
        )}
      </div>
      <p className="tiny muted ss-keys">
        {t(
          "میان‌برها: Space پخش/توقف · M شروع = الان و سطر بعد · E پایان = الان · P پخش سطر · L تکرار · ↑/↓ سطر قبل/بعد · [ ] شروع ∓۲۰ms · , . پایان ∓۲۰ms (با Shift ۱۰۰ms) · N بعدیِ نیازمند توجه · Enter تأیید و بعدی · Ctrl+Z برگشت",
          "Keys: Space play/pause · M start = now, next line · E end = now · P play line · L loop · ↑/↓ previous/next · [ ] start ∓20 ms · , . end ∓20 ms (Shift = 100 ms) · N next to check · Enter confirm & next · Ctrl+Z undo",
        )}
      </p>
    </section>
  );
}
