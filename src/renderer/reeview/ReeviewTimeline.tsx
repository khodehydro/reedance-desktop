import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Crosshair,
  Flag,
  Magnet,
  Maximize2,
  MoveHorizontal,
  Pause,
  Pin,
  Play,
  RotateCcw,
  Shrink,
  SkipForward,
  Spline,
  TriangleAlert,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  anchorsOf,
  applyTimeMap,
  cardIssues,
  cardsNeedingFix,
  clipStatus,
  fitCardToLines,
  fitTimeMap,
  formatTimecode,
  KNOWN_RATES,
  parseTimecode,
  pickAudioTrack,
  remapDraft,
  setCardBounds,
  setLineTimes,
  shiftCard,
  warpFromAnchors,
  type ReeviewCard,
  type ReeviewTiming,
  type TimeMap,
} from "@shared/reeview";
import { CENSOR_MODE_LABELS } from "@shared/reeviewCensor";
import type { Issue } from "@shared/types";
import { useLang } from "../i18n";
import { Badge, Button, Callout, Select, useToast } from "../components/ui";
import { audioPeaks, type Peaks } from "./media";
import { ReeviewAutoSync } from "./ReeviewAutoSync";
import type { ReeviewApi } from "./useReeview";

/** Short names of the censor modes on the lane (1.0.56). */
const CENSOR_TAGS = {
  cut: { fa: "سانسور: حذف", en: "censor: cut" },
  blur: { fa: "سانسور: تار", en: "censor: blur" },
  black: { fa: "سانسور: سیاه", en: "censor: black" },
} as const;

/**
 * Timeline «همگام‌سازی» (1.0.50, reworked in 1.0.53). The JSON's times come
 * from a subtitle that may belong to another release of the film, so they can
 * be off by a constant (intro, logo) or drift (23.976 ↔ 25 fps).
 *
 * Every card counts as confirmed by default; only the cards the operator
 * marks «نیاز به اصلاح» or whose times break a timing rule are not. A card
 * moved by hand (drag, nudge, typed time) is saved at once — like the song
 * timeline — and pinned: a later offset/speed "apply" leaves it alone and it
 * is an anchor of the fit. Every edit is one undo step (Ctrl+Z).
 */

const PAD_VIEW_MS = 6000;
const MIN_SPAN_MS = 2000;
/** Wider views would decode minutes of audio for the waveform. */
const MAX_SPAN_MS = 180_000;
const SNAP_PX = 8;

type DragKind = "card-start" | "card-end" | "card-move" | "line-start" | "line-end" | "line-move";

interface Drag {
  kind: DragKind;
  cardId: string;
  lineId?: string;
  startX: number;
  card: ReeviewCard;
  moved: boolean;
}

interface View {
  fromMs: number;
  toMs: number;
}

/** Marks the card as placed by hand: pinned (an anchor, kept by "apply") and no longer «نیاز به اصلاح». */
export function pinCard(cardId: string) {
  return (value: ReeviewTiming): ReeviewTiming =>
    value.pinned.includes(cardId) && !value.needsFix.includes(cardId)
      ? value
      : { ...value, pinned: value.pinned.includes(cardId) ? value.pinned : [...value.pinned, cardId], needsFix: value.needsFix.filter((id) => id !== cardId) };
}

export function TimeField({ value, onCommit, title }: { value: number; onCommit: (ms: number) => void; title?: string }): React.ReactElement {
  const [text, setText] = useState(formatTimecode(value));
  useEffect(() => setText(formatTimecode(value)), [value]);
  const commit = (): void => {
    const parsed = parseTimecode(text);
    if (parsed === null || parsed < 0) setText(formatTimecode(value));
    else if (parsed !== value) onCommit(parsed);
  };
  return (
    <input
      className="input mono rv-time"
      dir="ltr"
      value={text}
      title={title}
      data-native-undo=""
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") (event.target as HTMLInputElement).blur();
        if (event.key === "Escape") setText(formatTimecode(value));
      }}
      spellCheck={false}
    />
  );
}

function Waveform({ peaks, fromMs, toMs }: { peaks: Peaks | null; fromMs: number; toMs: number }): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const draw = useCallback(() => {
    const element = canvas.current;
    if (!element) return;
    const ratio = window.devicePixelRatio || 1;
    const width = element.clientWidth;
    const height = element.clientHeight;
    element.width = Math.max(1, Math.round(width * ratio));
    element.height = Math.max(1, Math.round(height * ratio));
    const context = element.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!peaks) return;
    const style = getComputedStyle(element);
    context.fillStyle = style.getPropertyValue("--rv-wave").trim() || "#6fa8f2";
    const span = toMs - fromMs;
    const mid = height / 2;
    for (let x = 0; x < width; x += 1) {
      const atMs = fromMs + (x / width) * span;
      const nextMs = fromMs + ((x + 1) / width) * span;
      const first = Math.floor((atMs - peaks.fromMs) / peaks.bucketMs);
      const last = Math.max(first, Math.floor((nextMs - peaks.fromMs) / peaks.bucketMs));
      let level = 0;
      for (let index = first; index <= last; index += 1) if (index >= 0 && index < peaks.values.length) level = Math.max(level, peaks.values[index]);
      const bar = Math.max(1, level * (height - 6));
      context.fillRect(x, mid - bar / 2, 1, bar);
    }
  }, [peaks, fromMs, toMs]);
  useEffect(() => {
    draw();
    const element = canvas.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(element);
    return () => observer.disconnect();
  }, [draw]);
  return <canvas ref={canvas} className="rv-wave" aria-hidden="true" />;
}

/** Tick spacing so a view shows about 6–12 labelled ticks. */
function tickStep(spanMs: number): number {
  const steps = [250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000];
  return steps.find((step) => spanMs / step <= 12) ?? 60_000;
}

function shortTime(ms: number, step: number): string {
  const text = formatTimecode(ms);
  return step >= 1000 ? text.replace(/\.\d+$/, "") : text;
}

export function ReeviewTimeline({
  rv,
  selected,
  onSelect,
}: {
  rv: ReeviewApi;
  selected: string;
  onSelect: (cardId: string) => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const { state, draft, timing } = rv;
  const video = useRef<HTMLVideoElement | null>(null);
  const lane = useRef<HTMLDivElement | null>(null);
  const stopAt = useRef<number | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [peaksBusy, setPeaksBusy] = useState(false);
  const [view, setView] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  const viewCard = useRef<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [snapAt, setSnapAt] = useState<number | null>(null);
  const [snapOn, setSnapOn] = useState(true);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [mapOffset, setMapOffset] = useState("0");
  const [mapRate, setMapRate] = useState("1");

  const card = draft?.cards.find((item) => item.id === selected) ?? draft?.cards[0];
  const cardIndex = draft && card ? draft.cards.indexOf(card) : -1;
  const doc = state?.doc;
  const pinned = useMemo(() => new Set(timing.pinned), [timing.pinned]);
  const open = useMemo(() => new Set(draft ? cardsNeedingFix(draft, timing.needsFix, rv.issues) : []), [draft, timing.needsFix, rv.issues]);
  const videoUrl = state?.urls.video ?? null;
  const filmMs = doc?.video?.durationMs ?? Math.max(60_000, ...(draft?.cards.map((item) => item.endMs + 60_000) ?? [0]));
  const track = doc?.video?.audioTracks && draft ? pickAudioTrack(doc.video.audioTracks, draft.targetLanguage, doc.video.audioTrackId) : null;

  const changeView = useCallback((next: View | null) => {
    viewRef.current = next;
    setView(next);
  }, []);

  useEffect(() => {
    setMapOffset((timing.map.offsetMs / 1000).toFixed(3));
    setMapRate(String(KNOWN_RATES.find((item) => Math.abs(item.rate - timing.map.rate) < 1e-9)?.rate ?? timing.map.rate));
  }, [timing.map.offsetMs, timing.map.rate]);

  // The view follows the selected card: centred on a new card, moved again only when the card leaves it (never while dragging).
  useEffect(() => {
    if (!card || dragRef.current) return;
    const current = viewRef.current;
    if (current && viewCard.current === card.id && card.startMs >= current.fromMs && card.endMs <= current.toMs) return;
    viewCard.current = card.id;
    const span = Math.min(MAX_SPAN_MS, Math.max(MIN_SPAN_MS, card.endMs - card.startMs + 2 * PAD_VIEW_MS));
    const middle = (card.startMs + card.endMs) / 2;
    const fromMs = Math.max(0, middle - span / 2);
    changeView({ fromMs, toMs: fromMs + span });
  }, [card?.id, card?.startMs, card?.endMs, changeView]); // eslint-disable-line react-hooks/exhaustive-deps

  // A newly selected card: the picture jumps to its start (unless the film is playing).
  useEffect(() => {
    if (!card || !video.current || !video.current.paused) return;
    seek(card.startMs);
  }, [card?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The waveform is read for a window wider than the view and only again when the view leaves it.
  const [loaded, setLoaded] = useState<View | null>(null);
  useEffect(() => {
    if (!videoUrl || !view) return;
    if (loaded && view.fromMs >= loaded.fromMs && view.toMs <= Math.min(loaded.toMs, filmMs)) return;
    const span = view.toMs - view.fromMs;
    const wanted = { fromMs: Math.max(0, view.fromMs - span / 2), toMs: Math.min(filmMs, view.toMs + span / 2) };
    const handle = window.setTimeout(() => setLoaded(wanted), loaded ? 200 : 0);
    return () => window.clearTimeout(handle);
  }, [videoUrl, view, loaded, filmMs]);

  useEffect(() => {
    setLoaded(null);
    setPeaks(null);
  }, [videoUrl, track?.id]);

  useEffect(() => {
    if (!videoUrl || !loaded) return;
    let live = true;
    setPeaksBusy(true);
    audioPeaks(videoUrl, track?.id, loaded.fromMs, loaded.toMs)
      .then((result) => live && setPeaks(result))
      .catch(() => live && setPeaks(null))
      .finally(() => live && setPeaksBusy(false));
    return () => {
      live = false;
    };
  }, [videoUrl, loaded, track?.id]);

  const moveHead = useCallback((ms: number) => {
    playheadRef.current = ms;
    setPlayhead(ms);
  }, []);

  // Smooth playhead while playing, the stop point of "play range", and the view follows the playhead.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = (): void => {
      const element = video.current;
      if (element) {
        const ms = element.currentTime * 1000;
        moveHead(ms);
        if (stopAt.current !== null && ms >= stopAt.current) {
          element.pause();
          stopAt.current = null;
        }
        const current = viewRef.current;
        if (current && !dragRef.current && (ms > current.toMs || ms < current.fromMs)) {
          const span = current.toMs - current.fromMs;
          const fromMs = Math.max(0, ms - span * 0.1);
          changeView({ fromMs, toMs: fromMs + span });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, moveHead, changeView]);

  const seek = useCallback(
    (ms: number) => {
      const element = video.current;
      const clamped = Math.max(0, ms);
      moveHead(clamped);
      if (element) element.currentTime = clamped / 1000;
    },
    [moveHead],
  );

  const playRange = useCallback(
    (fromMs: number, toMs?: number) => {
      const element = video.current;
      if (!element) return;
      seek(fromMs);
      stopAt.current = toMs ?? null;
      void element.play().catch(() => undefined);
    },
    [seek],
  );

  const togglePlay = useCallback(() => {
    const element = video.current;
    if (!element) return;
    stopAt.current = null;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  }, []);

  // Space play/pause; ← → 0.1 s (Shift 1 s) when no field has the focus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = (event.shiftKey ? 1000 : 100) * (event.key === "ArrowLeft" ? -1 : 1);
        seek(playheadRef.current + step);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seek]);

  // Ctrl + wheel zooms around the pointer; Shift + wheel (or a sideways wheel) scrolls the view.
  const ready = !!(draft && doc && card && view);
  useEffect(() => {
    const element = lane.current;
    if (!element) return;
    const onWheel = (event: WheelEvent): void => {
      const current = viewRef.current;
      if (!current) return;
      const span = current.toMs - current.fromMs;
      const rect = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const at = current.fromMs + ((event.clientX - rect.left) / rect.width) * span;
        const nextSpan = Math.min(MAX_SPAN_MS, Math.max(MIN_SPAN_MS, span * (event.deltaY > 0 ? 1.25 : 0.8)));
        const fromMs = Math.max(0, at - ((at - current.fromMs) / span) * nextSpan);
        changeView({ fromMs, toMs: fromMs + nextSpan });
      } else if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        event.preventDefault();
        const delta = ((event.shiftKey ? event.deltaY : event.deltaX) / rect.width) * span;
        const fromMs = Math.max(0, current.fromMs + delta);
        changeView({ fromMs, toMs: fromMs + span });
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [ready, changeView]);

  if (!draft || !doc || !card || !view) return null;

  const span = view.toMs - view.fromMs;
  const pct = (ms: number): string => `${(((ms - view.fromMs) / span) * 100).toFixed(3)}%`;
  const width = (fromMs: number, toMs: number): string => `${(((toMs - fromMs) / span) * 100).toFixed(3)}%`;
  const laneWidth = (): number => lane.current?.getBoundingClientRect().width || 1;
  const msAt = (clientX: number): number => {
    const rect = lane.current?.getBoundingClientRect();
    if (!rect) return 0;
    return view.fromMs + ((clientX - rect.left) / rect.width) * span;
  };
  const zoom = (factor: number): void => {
    const middle = playhead >= view.fromMs && playhead <= view.toMs ? playhead : (view.fromMs + view.toMs) / 2;
    const nextSpan = Math.min(MAX_SPAN_MS, Math.max(MIN_SPAN_MS, span * factor));
    const fromMs = Math.max(0, middle - ((middle - view.fromMs) / span) * nextSpan);
    changeView({ fromMs, toMs: fromMs + nextSpan });
  };
  const fitView = (): void => {
    viewCard.current = null;
    const nextSpan = Math.min(MAX_SPAN_MS, Math.max(MIN_SPAN_MS, card.endMs - card.startMs + 2 * PAD_VIEW_MS));
    const fromMs = Math.max(0, (card.startMs + card.endMs) / 2 - nextSpan / 2);
    viewCard.current = card.id;
    changeView({ fromMs, toMs: fromMs + nextSpan });
  };

  const previous = cardIndex > 0 ? draft.cards[cardIndex - 1] : undefined;
  const next = cardIndex >= 0 && cardIndex < draft.cards.length - 1 ? draft.cards[cardIndex + 1] : undefined;

  /** Every time change of the timeline: one undo step, the card pinned and its mark cleared, saved at once. */
  const editCard = (change: (current: ReeviewCard) => ReeviewCard): ReeviewCard => {
    const changed = change(card);
    if (changed !== card) rv.updateCard(card.id, () => changed, { history: "step", timing: pinCard(card.id), now: true });
    return changed;
  };

  /** Times the dragged edges can snap to: the playhead, the other sentences, the card and its neighbours. */
  const snapTargets = (kind: DragKind, lineId: string | undefined): number[] => {
    const targets: number[] = [];
    if (videoUrl) targets.push(playheadRef.current);
    if (kind.startsWith("line")) {
      targets.push(card.startMs, card.endMs);
      for (const line of card.lines) if (line.id !== lineId) targets.push(line.startMs, line.endMs);
    } else {
      if (previous) targets.push(previous.endMs);
      if (next) targets.push(next.startMs);
    }
    return targets;
  };

  /** The moved edges at drag start → the delta that puts the nearest one on a target (or the plain delta). */
  const snapDelta = (edges: number[], delta: number, targets: number[], free: boolean): { delta: number; at: number | null } => {
    if (free || !snapOn) return { delta, at: null };
    const threshold = (SNAP_PX / laneWidth()) * span;
    let best: { delta: number; at: number; distance: number } | null = null;
    for (const edge of edges)
      for (const target of targets) {
        const distance = Math.abs(edge + delta - target);
        if (distance <= threshold && (!best || distance < best.distance)) best = { delta: target - edge, at: target, distance };
      }
    return best ? { delta: best.delta, at: best.at } : { delta, at: null };
  };

  const startDrag = (event: React.PointerEvent, kind: DragKind, lineId?: string): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    rv.beginGesture();
    const value: Drag = { kind, cardId: card.id, lineId, startX: event.clientX, card, moved: false };
    dragRef.current = value;
    setDrag(value);
  };

  const onDragMove = (event: React.PointerEvent): void => {
    const current = dragRef.current;
    if (!current) return;
    const raw = Math.round(((event.clientX - current.startX) / laneWidth()) * span);
    if (!current.moved && Math.abs(event.clientX - current.startX) < 3) return;
    current.moved = true;
    const base = current.card;
    const line = current.lineId ? base.lines.find((item) => item.id === current.lineId) : undefined;
    const edges =
      current.kind === "card-start"
        ? [base.startMs]
        : current.kind === "card-end"
          ? [base.endMs]
          : current.kind === "card-move"
            ? [base.startMs, base.endMs, ...(base.lines[0] ? [base.lines[0].startMs] : [])]
            : current.kind === "line-start"
              ? [line?.startMs ?? 0]
              : current.kind === "line-end"
                ? [line?.endMs ?? 0]
                : [line?.startMs ?? 0, line?.endMs ?? 0];
    const snapped = snapDelta(edges, Math.round(raw / 10) * 10, snapTargets(current.kind, current.lineId), event.altKey);
    let delta = snapped.delta;
    setSnapAt(snapped.at);
    rv.updateCard(current.cardId, () => {
      switch (current.kind) {
        case "card-move": {
          // Cards stay in film order (R16) and never start before 0.
          const low = Math.max(-base.startMs, previous ? previous.startMs + 1 - base.startMs : Number.NEGATIVE_INFINITY);
          const high = next ? next.startMs - 1 - base.startMs : Number.POSITIVE_INFINITY;
          if (low <= high) delta = Math.min(high, Math.max(low, delta));
          return shiftCard(base, delta);
        }
        case "card-start":
          return setCardBounds(base, base.startMs + delta, base.endMs);
        case "card-end":
          return setCardBounds(base, base.startMs, base.endMs + delta);
        default: {
          if (!line) return base;
          if (current.kind === "line-move") return setLineTimes(base, line.id, line.startMs + delta, line.endMs + delta);
          if (current.kind === "line-start") return setLineTimes(base, line.id, line.startMs + delta, line.endMs);
          return setLineTimes(base, line.id, line.startMs, line.endMs + delta);
        }
      }
    });
  };

  /** Release: the new time is committed at once (one undo step) and the card is pinned. */
  const endDrag = (event?: React.PointerEvent): void => {
    const current = dragRef.current;
    if (!current) return;
    dragRef.current = null;
    setDrag(null);
    setSnapAt(null);
    if (current.moved) rv.update((value) => value, { timing: pinCard(current.cardId) });
    rv.endGesture();
    // A click on a bar without moving it seeks there, like a click on the waveform.
    if (!current.moved && event?.type === "pointerup" && videoUrl) seek(msAt(event.clientX));
  };

  const isOpen = open.has(card.id);
  const isMarked = timing.needsFix.includes(card.id);
  const isPinned = pinned.has(card.id);
  const markCard = (): void => {
    if (isMarked)
      void rv.setTiming({ needsFix: timing.needsFix.filter((id) => id !== card.id), pinned: isPinned ? timing.pinned : [...timing.pinned, card.id] });
    else void rv.setTiming({ needsFix: [...timing.needsFix, card.id] });
  };
  const nextOpen = (): void => {
    const ids = draft.cards.map((item) => item.id).filter((id) => open.has(id));
    if (!ids.length) return;
    const after = ids.find((id) => draft.cards.findIndex((item) => item.id === id) > cardIndex) ?? ids[0];
    onSelect(after);
  };

  const currentMap = (): TimeMap | null => {
    const offset = Number(mapOffset.replace(",", "."));
    const rate = Number(mapRate);
    if (!Number.isFinite(offset) || !Number.isFinite(rate) || rate < 0.9 || rate > 1.1) return null;
    return { rate, offsetMs: Math.round(offset * 1000) };
  };

  const anchors = anchorsOf(draft, doc.original, pinned);
  const suggestion = anchors.length ? fitTimeMap(anchors) : null;

  const applyMap = (map: TimeMap): void => {
    const moved = draft.cards.filter((item) => !pinned.has(item.id)).length;
    rv.update((current) => remapDraft(current, doc.original, map, pinned), { timing: (value) => ({ ...value, map }), history: "step", now: true });
    toast.push(
      map.points
        ? t(
            `${moved} کارت با نگاشت چندتکه (${map.points.length} نقطه) جابه‌جا شد. کارت‌هایی که دستی جا انداخته بودید دست نخوردند. (Ctrl+Z برمی‌گرداند)`,
            `${moved} cards moved with a piecewise map (${map.points.length} points). Cards placed by hand were kept. (Ctrl+Z undoes it)`,
          )
        : t(
            `${moved} کارت با آفست ${(map.offsetMs / 1000).toFixed(3)} ث و ضریب ${map.rate.toFixed(5)} جابه‌جا شد. کارت‌هایی که دستی جا انداخته بودید دست نخوردند. (Ctrl+Z برمی‌گرداند)`,
            `${moved} cards moved (offset ${(map.offsetMs / 1000).toFixed(3)} s, rate ${map.rate.toFixed(5)}). Cards placed by hand were kept. (Ctrl+Z undoes it)`,
          ),
      "ok",
    );
  };

  /** 1.0.58: every stretch between two hand-placed cards gets its own offset and speed. */
  const applyWarp = (): void => {
    const { map, dropped } = warpFromAnchors(anchors);
    applyMap(map);
    if (dropped.length)
      toast.push(
        t(
          `${dropped.length} کارت دستی با بقیه نمی‌خواند (فیلم را به عقب می‌برد) و کنار گذاشته شد؛ جای آن را چک کنید.`,
          `${dropped.length} hand-placed card(s) disagree with the others (they would run the film backwards) and were left out; check them.`,
        ),
        "warn",
      );
  };

  /** 1.0.58: the selected card's first sentence starts at the playhead — the whole card moves there (a quick anchor while watching). */
  const firstLineHere = (): void => {
    const first = card.lines[0];
    if (!first) return;
    editCard((current) => shiftCard(current, Math.round(playhead) - first.startMs));
  };

  /** Back to the subtitle times (through the current map); the card is no longer pinned. */
  const resetCard = (): void => {
    const source = doc.original.cards[card.id];
    if (!source) return;
    rv.updateCard(
      card.id,
      (current) => ({
        ...current,
        startMs: applyTimeMap(source[0], timing.map),
        endMs: applyTimeMap(source[1], timing.map),
        lines: current.lines.map((line) => {
          const times = doc.original.lines[line.id];
          return times ? { ...line, startMs: applyTimeMap(times[0], timing.map), endMs: applyTimeMap(times[1], timing.map) } : line;
        }),
      }),
      { history: "step", timing: (value) => ({ ...value, pinned: value.pinned.filter((id) => id !== card.id) }), now: true },
    );
  };

  const setStart = (ms: number): void => {
    const changed = editCard((current) => setCardBounds(current, ms, current.endMs));
    if (changed.startMs !== ms)
      toast.push(
        t("شروع کارت نمی‌تواند بعد از شروع جملهٔ اولش باشد؛ تا همان‌جا رفت.", "A card cannot start after its first sentence; it stopped there."),
        "warn",
      );
  };
  const setEnd = (ms: number): void => {
    const changed = editCard((current) => setCardBounds(current, current.startMs, ms));
    if (changed.endMs !== ms)
      toast.push(
        t("پایان کارت نمی‌تواند قبل از پایان جملهٔ آخرش باشد؛ تا همان‌جا رفت.", "A card cannot end before its last sentence; it stopped there."),
        "warn",
      );
  };
  /** A sentence start typed after its end takes the end along (and the other way round). */
  const setLineStart = (lineId: string, ms: number): void => {
    editCard((current) => {
      const line = current.lines.find((item) => item.id === lineId);
      if (!line) return current;
      return setLineTimes(current, lineId, ms, ms >= line.endMs ? ms + (line.endMs - line.startMs) : line.endMs);
    });
  };
  const setLineEnd = (lineId: string, ms: number): void => {
    editCard((current) => {
      const line = current.lines.find((item) => item.id === lineId);
      if (!line) return current;
      return setLineTimes(current, lineId, ms <= line.startMs ? Math.max(0, ms - (line.endMs - line.startMs)) : line.startMs, ms);
    });
  };

  const issues: Issue[] = cardIssues(rv.issues, card.id);
  const speakers = new Map(draft.speakers.map((speaker) => [speaker.id, speaker]));
  const clip = clipStatus(card, doc.clips[card.id], doc.video?.key);
  const playheadIn = playhead >= view.fromMs && playhead <= view.toMs;
  const step = tickStep(span);
  const ticks: number[] = [];
  for (let at = Math.ceil(view.fromMs / step) * step; at <= view.toMs; at += step) ticks.push(at);
  const listed = onlyOpen ? draft.cards.filter((item) => open.has(item.id) || item.id === card.id) : draft.cards;

  return (
    <div className="rv-timeline">
      <section className="rv-sync panel">
        <div className="rv-sync-head">
          <div>
            <h3>{t("همگام‌سازی کل فیلم", "Sync the whole film")}</h3>
            <p className="muted small">
              {t(
                "همهٔ کارت‌ها به‌طور پیش‌فرض تأییدشده‌اند و فقط کارت‌های «نیاز به اصلاح» باید دستی جابه‌جا شوند. هر کارتی را که روی خط زمان بکشید یا جابه‌جا کنید همان لحظه ثبت و «دستی» (📌) می‌شود. اگر زیرنویس کم‌کم عقب می‌افتد، اول «گوش دادن به فیلم» را بزنید؛ یا دستی: یک کارت اول و یک کارت آخر فیلم را جا بیندازید، «محاسبه» و «اعمال» بزنید تا بقیه خودشان جابه‌جا شوند. هر قدم با Ctrl+Z برمی‌گردد.",
                "Every card is confirmed by default; only cards marked «needs a fix» need a hand move. A card you drag or nudge is committed at once and pinned (📌). If the subtitle slips more and more, start with «listen to the film»; or by hand: place one early and one late card, then fit and apply — the rest follow. Ctrl+Z undoes any step.",
              )}
            </p>
          </div>
          <div className="rv-sync-badges">
            <Badge tone={open.size ? "warn" : "ok"}>
              {open.size ? t(`${open.size} کارت نیاز به اصلاح`, `${open.size} need a fix`) : t("همهٔ کارت‌ها تأییدشده", "all cards confirmed")}
            </Badge>
            <Badge tone={anchors.length >= 2 ? "ok" : anchors.length ? "info" : "muted"}>
              {t(`${anchors.length} کارت دستی (لنگر)`, `${anchors.length} placed by hand (anchors)`)}
            </Badge>
          </div>
        </div>
        <ReeviewAutoSync rv={rv} onSelect={onSelect} />
        <h4 className="rv-sync-sub">{t("دستی: آفست و سرعت، یا چندتکه از کارت‌های دستی", "By hand: offset and speed, or piecewise from hand-placed cards")}</h4>
        {timing.map.points ? (
          <p className="tiny muted" dir="auto">
            {t(
              `نگاشت فعلی چندتکه است (${timing.map.points.length} نقطه). «اعمال» آفست و سرعت آن را با یک خط صاف عوض می‌کند.`,
              `The current map is piecewise (${timing.map.points.length} points). «Apply» replaces it with one straight offset and speed.`,
            )}
          </p>
        ) : null}
        <div className="rv-sync-row">
          <label className="rv-inline">
            <span>{t("آفست (ثانیه)", "Offset (s)")}</span>
            <input className="input mono rv-num" dir="ltr" data-native-undo="" value={mapOffset} onChange={(event) => setMapOffset(event.target.value)} />
          </label>
          <label className="rv-inline">
            <span>{t("سرعت (فریم‌ریت)", "Speed (frame rate)")}</span>
            <Select
              value={KNOWN_RATES.some((item) => String(item.rate) === mapRate) ? mapRate : "custom"}
              onChange={(value) => value !== "custom" && setMapRate(value)}
              options={[
                ...KNOWN_RATES.map((item) => ({ value: String(item.rate), label: t(item.fa, item.en) })),
                ...(KNOWN_RATES.some((item) => String(item.rate) === mapRate)
                  ? []
                  : [{ value: "custom", label: `${t("محاسبه‌شده", "fitted")} ×${Number(mapRate).toFixed(5)}` }]),
              ]}
            />
          </label>
          <Button
            icon={Wand2}
            disabled={!suggestion}
            onClick={() => {
              if (!suggestion) return;
              setMapOffset((suggestion.offsetMs / 1000).toFixed(3));
              setMapRate(String(suggestion.rate));
            }}
            title={t(
              "آفست و سرعت را از کارت‌هایی که دستی جا انداخته‌اید حساب می‌کند (برای سرعت دو کارت با فاصلهٔ بیش از یک دقیقه لازم است)",
              "Fits offset and speed from the cards you placed by hand (speed needs two anchors over a minute apart)",
            )}
          >
            {t("محاسبه از کارت‌های دستی", "Fit from hand-placed cards")}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              const map = currentMap();
              if (!map) toast.push(t("آفست یا سرعت نامعتبر است", "Invalid offset or speed"), "warn");
              else applyMap(map);
            }}
          >
            {t("اعمال روی بقیهٔ کارت‌ها", "Apply to the other cards")}
          </Button>
          <Button
            icon={Spline}
            disabled={anchors.length < 2}
            onClick={applyWarp}
            title={t(
              "هر فاصلهٔ بین دو کارت دستی آفست و سرعت خودش را می‌گیرد؛ برای زیرنویسی که جاهای مختلف فیلم مقدار متفاوتی عقب است (برش، نسخهٔ دیگر). دست‌کم دو کارت دستی لازم است.",
              "Each stretch between two hand-placed cards gets its own offset and speed — for a subtitle that is off by different amounts in different parts (a cut, another edit). Needs two hand-placed cards.",
            )}
          >
            {t("چندتکه از کارت‌های دستی", "Piecewise from hand-placed cards")}
          </Button>
        </div>
        {suggestion ? (
          <p className="tiny muted" dir="auto">
            {t("پیشنهاد:", "Suggested:")} {t("آفست", "offset")} {(suggestion.offsetMs / 1000).toFixed(3)} s · ×{suggestion.rate.toFixed(5)}
            {KNOWN_RATES.find((item) => item.rate === suggestion.rate && item.rate !== 1)
              ? ` (${t(KNOWN_RATES.find((item) => item.rate === suggestion.rate)!.fa, KNOWN_RATES.find((item) => item.rate === suggestion.rate)!.en)})`
              : ""}
          </p>
        ) : null}
      </section>

      <div className="rv-overview" dir="ltr" title={t("کل فیلم؛ روی یک کارت بزنید", "The whole film; click a card")}>
        {draft.cards.map((item) => {
          const status = clipStatus(item, doc.clips[item.id], doc.video?.key);
          return (
            <button
              key={item.id}
              className={`rv-ov-card${item.id === card.id ? " is-on" : ""}${pinned.has(item.id) ? " is-pinned" : ""}${open.has(item.id) ? " is-open" : ""} clip-${status}`}
              style={{ left: `${(item.startMs / filmMs) * 100}%`, width: `max(4px, ${((item.endMs - item.startMs) / filmMs) * 100}%)` }}
              onClick={() => onSelect(item.id)}
              title={`${item.id} · ${formatTimecode(item.startMs)} – ${formatTimecode(item.endMs)} · ${item.titleFa}`}
            />
          );
        })}
        <span className="rv-ov-view" style={{ left: `${(view.fromMs / filmMs) * 100}%`, width: `${(span / filmMs) * 100}%` }} />
        {videoUrl ? <span className="rv-ov-head" style={{ left: `${(playhead / filmMs) * 100}%` }} /> : null}
        <span className="rv-ov-scale">
          <span>0:00</span>
          <span>{formatTimecode(filmMs / 2).replace(/\.\d+$/, "")}</span>
          <span>{formatTimecode(filmMs).replace(/\.\d+$/, "")}</span>
        </span>
      </div>

      <div className="rv-work">
        <aside className="rv-card-list">
          <div className="rv-card-filter">
            <button className={`rv-pick${!onlyOpen ? " is-on" : ""}`} onClick={() => setOnlyOpen(false)}>
              {t("همه", "All")} {draft.cards.length}
            </button>
            <button className={`rv-pick${onlyOpen ? " is-on" : ""}`} onClick={() => setOnlyOpen(true)} disabled={open.size === 0 && !onlyOpen}>
              {t("نیاز به اصلاح", "Need a fix")} {open.size}
            </button>
          </div>
          {listed.map((item) => {
            const status = clipStatus(item, doc.clips[item.id], doc.video?.key);
            const needs = open.has(item.id);
            return (
              <button
                key={item.id}
                className={`rv-card-item${item.id === card.id ? " is-on" : ""}${needs ? " is-open" : ""}`}
                onClick={() => onSelect(item.id)}
              >
                <span className="rv-card-id mono">{item.id}</span>
                <span className="rv-card-text">
                  <strong>{item.titleFa}</strong>
                  <small className="mono" dir="ltr">
                    {formatTimecode(item.startMs)} · {((item.endMs - item.startMs) / 1000).toFixed(1)}s
                  </small>
                </span>
                <span className="rv-card-flags">
                  {pinned.has(item.id) ? <Pin size={13} aria-label={t("دستی جا افتاده", "placed by hand")} /> : null}
                  {needs ? (
                    <TriangleAlert size={14} className="rv-flag-open" aria-label={t("نیاز به اصلاح", "needs a fix")} />
                  ) : (
                    <CheckCircle2 size={14} className="rv-flag-ok" aria-label={t("تأییدشده", "confirmed")} />
                  )}
                  <i
                    className={`rv-dot clip-${status}`}
                    title={
                      status === "ok" ? t("کلیپ آماده", "clip ready") : status === "stale" ? t("کلیپ قدیمی", "clip out of date") : t("بدون کلیپ", "no clip")
                    }
                  />
                </span>
              </button>
            );
          })}
        </aside>

        <div className="rv-detail">
          <div className="rv-detail-head">
            <div>
              <h3>
                <span className="mono">{card.id}</span> · {card.titleFa} <span className="muted small">{card.titleEn}</span>
              </h3>
              <p className="small muted">{card.contextFa}</p>
            </div>
            <div className="rv-detail-badges">
              {isOpen ? <Badge tone="warn">{t("نیاز به اصلاح", "needs a fix")}</Badge> : <Badge tone="ok">{t("تأییدشده", "confirmed")}</Badge>}
              {isPinned ? <Badge tone="info">{t("دستی جا افتاده", "placed by hand")}</Badge> : null}
              <Badge tone={clip === "ok" ? "ok" : clip === "stale" ? "warn" : "muted"}>
                {clip === "ok"
                  ? t("کلیپ آماده", "clip ready")
                  : clip === "stale"
                    ? t("کلیپ باید دوباره بریده شود", "clip needs a recut")
                    : t("بدون کلیپ", "no clip")}
              </Badge>
            </div>
          </div>

          {state?.videoMissing ? (
            <Callout tone="warn" title={t("فایل فیلم سر جایش نیست", "The film file is gone")}>
              {t("فایل جابه‌جا یا پاک شده. از بالای صفحه دوباره انتخابش کنید.", "It was moved or deleted. Link it again at the top of the page.")}
            </Callout>
          ) : !videoUrl ? (
            <Callout tone="info" title={t("هنوز فیلم انتخاب نشده", "No film linked yet")}>
              {t(
                "بدون فیلم هم می‌شود زمان‌ها را عددی ویرایش کرد؛ برای شنیدن و دیدن موج صدا، فیلم را از بالای صفحه انتخاب کنید.",
                "Times can be edited as numbers without the film; link it at the top to hear it and see the waveform.",
              )}
            </Callout>
          ) : null}

          <div className="rv-player-row">
            {videoUrl ? (
              <video
                ref={video}
                className="rv-video"
                src={videoUrl}
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => {
                  setPlaying(false);
                  if (video.current) moveHead(video.current.currentTime * 1000);
                }}
                onSeeked={() => video.current && moveHead(video.current.currentTime * 1000)}
                onClick={togglePlay}
              />
            ) : null}
            <div className="rv-player-tools">
              <div className="rv-transport">
                <Button size="sm" icon={playing ? Pause : Play} disabled={!videoUrl} onClick={togglePlay}>
                  {playing ? t("توقف", "Pause") : t("پخش", "Play")}
                </Button>
                <Button size="sm" disabled={!videoUrl} onClick={() => playRange(card.startMs, card.endMs)}>
                  {t("پخش کل کارت", "Play card")}
                </Button>
                <Button
                  size="sm"
                  icon={MoveHorizontal}
                  disabled={!videoUrl || card.lines.length === 0}
                  onClick={firstLineHere}
                  title={t(
                    "وقتی جملهٔ اول این کارت در فیلم شروع شد بزنید: کل کارت با جمله‌هایش همان‌جا می‌رود و «دستی» 📌 می‌شود (لنگر سریع برای همگام‌سازی)",
                    "Press when this card's first sentence starts in the film: the whole card moves there and is pinned 📌 (a quick anchor for the sync)",
                  )}
                >
                  {t("جملهٔ اول همین‌جا شروع شد", "First sentence starts here")}
                </Button>
                <span className="mono rv-clock" dir="ltr">
                  {formatTimecode(playhead)}
                </span>
              </div>
              <div className="rv-tool-group">
                <span className="tiny muted">
                  {t("جابه‌جایی کل کارت با جمله‌ها (همان لحظه ثبت می‌شود)", "Move card with its sentences (committed at once)")}
                </span>
                <div className="rv-nudges" dir="ltr">
                  {[-1000, -500, -100, 100, 500, 1000].map((delta) => (
                    <button key={delta} className="rv-nudge" onClick={() => editCard((current) => shiftCard(current, delta))}>
                      {delta > 0 ? "+" : "−"}
                      {Math.abs(delta) / 1000}s
                    </button>
                  ))}
                </div>
              </div>
              <div className="rv-tool-group rv-bounds">
                <label className="rv-inline">
                  <span>{t("شروع کارت", "Card start")}</span>
                  <TimeField value={card.startMs} onCommit={setStart} />
                  <button
                    className="rv-icon"
                    title={t("شروع = جای پخش", "start = playhead")}
                    disabled={!videoUrl}
                    onClick={() => setStart(Math.round(playhead))}
                  >
                    <Crosshair size={14} />
                  </button>
                </label>
                <label className="rv-inline">
                  <span>{t("پایان کارت", "Card end")}</span>
                  <TimeField value={card.endMs} onCommit={setEnd} />
                  <button className="rv-icon" title={t("پایان = جای پخش", "end = playhead")} disabled={!videoUrl} onClick={() => setEnd(Math.round(playhead))}>
                    <Crosshair size={14} />
                  </button>
                </label>
              </div>
              <div className="rv-transport">
                <Button
                  size="sm"
                  icon={Shrink}
                  onClick={() => editCard((current) => fitCardToLines(current))}
                  title={t("بازهٔ کارت را با ۰٫۶ ثانیه فاصله دور جمله‌ها می‌گذارد", "Fits the card range around its sentences with 0.6 s of room")}
                >
                  {t("کارت دور جمله‌ها", "Fit to sentences")}
                </Button>
                <Button
                  size="sm"
                  icon={RotateCcw}
                  onClick={resetCard}
                  title={t(
                    "زمان‌های زیرنویس (با آفست و سرعت فعلی)؛ کارت دیگر «دستی» نیست و با «اعمال» جابه‌جا می‌شود",
                    "The subtitle times (with the current offset and speed); the card is no longer pinned and follows «apply»",
                  )}
                >
                  {t("برگشت به زیرنویس", "Back to subtitle")}
                </Button>
                <Button
                  size="sm"
                  variant={isMarked ? "primary" : "subtle"}
                  icon={isMarked ? CheckCircle2 : Flag}
                  onClick={markCard}
                  title={
                    isMarked
                      ? t("علامت «نیاز به اصلاح» برداشته و کارت «دستی» می‌شود", "Clears the «needs a fix» mark and pins the card")
                      : t("کارت را برای اصلاح دستی علامت می‌زند؛ تا اصلاح نشود بسته ساخته نمی‌شود", "Marks the card for a hand fix; the pack waits for it")
                  }
                >
                  {isMarked ? t("زمان این کارت درست است", "This card is right") : t("نیاز به اصلاح دارد", "Needs a fix")}
                </Button>
                {open.size > (isOpen ? 1 : 0) ? (
                  <Button size="sm" icon={SkipForward} onClick={nextOpen}>
                    {t("کارت بعدیِ نیازمند اصلاح", "Next card to fix")}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="rv-lane-tools" dir="ltr">
            <button
              className="rv-icon"
              onClick={() => zoom(0.8)}
              title={t("بزرگ‌نمایی (Ctrl + چرخ موس)", "Zoom in (Ctrl + wheel)")}
              disabled={span <= MIN_SPAN_MS}
            >
              <ZoomIn size={14} />
            </button>
            <button
              className="rv-icon"
              onClick={() => zoom(1.25)}
              title={t("کوچک‌نمایی (Ctrl + چرخ موس)", "Zoom out (Ctrl + wheel)")}
              disabled={span >= MAX_SPAN_MS}
            >
              <ZoomOut size={14} />
            </button>
            <button className="rv-icon" onClick={fitView} title={t("کل کارت در قاب", "Fit the card")}>
              <Maximize2 size={14} />
            </button>
            <button
              className={`rv-icon${snapOn ? " is-on" : ""}`}
              onClick={() => setSnapOn(!snapOn)}
              title={t(
                "چسبیدن به نشانگر پخش و لبهٔ جمله‌ها (Alt هنگام کشیدن موقتاً خاموشش می‌کند)",
                "Snap to the playhead and sentence edges (hold Alt while dragging to turn it off)",
              )}
            >
              <Magnet size={14} />
            </button>
            <span className="tiny muted mono">{(span / 1000).toFixed(span < 10_000 ? 1 : 0)} s</span>
          </div>

          <div
            className={`rv-lane${drag ? " is-dragging" : ""}`}
            dir="ltr"
            ref={lane}
            onPointerMove={onDragMove}
            onPointerUp={(event) => endDrag(event)}
            onPointerCancel={() => endDrag()}
            onLostPointerCapture={() => endDrag()}
            onPointerDown={(event) => {
              if (event.button === 0 && videoUrl) seek(msAt(event.clientX));
            }}
          >
            <div className="rv-lane-wave">
              <Waveform peaks={peaks} fromMs={view.fromMs} toMs={view.toMs} />
              {peaksBusy ? <span className="rv-lane-note tiny">{t("در حال خواندن صدا…", "reading audio…")}</span> : null}
              {!videoUrl ? <span className="rv-lane-note tiny">{t("بدون فیلم، موج صدا نیست", "no film, no waveform")}</span> : null}
            </div>
            {[previous, next].map((item) =>
              item && item.endMs > view.fromMs && item.startMs < view.toMs ? (
                <button
                  key={item.id}
                  className={`rv-neighbor${item.endMs > card.startMs && item.startMs < card.endMs ? " is-overlap" : ""}`}
                  style={{ left: pct(item.startMs), width: width(item.startMs, item.endMs) }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onSelect(item.id)}
                  title={`${item.id} · ${item.titleFa}`}
                >
                  <span className="mono">{item.id}</span>
                </button>
              ) : null,
            )}
            <div
              className={`rv-range${isOpen ? " is-open" : ""}`}
              style={{ left: pct(card.startMs), width: width(card.startMs, card.endMs) }}
              onPointerDown={(event) => startDrag(event, "card-move")}
              title={t("بکشید تا کل کارت با جمله‌ها جابه‌جا شود", "Drag to move the card with its sentences")}
            >
              <span className="rv-handle rv-handle-start" onPointerDown={(event) => startDrag(event, "card-start")} />
              <span className="rv-handle rv-handle-end" onPointerDown={(event) => startDrag(event, "card-end")} />
            </div>
            {(card.censor ?? []).map((part) =>
              part.endMs > view.fromMs && part.startMs < view.toMs ? (
                <span
                  key={part.id}
                  className={`rv-censor-span is-${part.mode}`}
                  style={{ left: pct(part.startMs), width: width(part.startMs, part.endMs) }}
                  title={`${t(CENSOR_MODE_LABELS[part.mode].fa, CENSOR_MODE_LABELS[part.mode].en)} · ${formatTimecode(part.startMs)} – ${formatTimecode(part.endMs)}${part.reasonFa ? `\n${part.reasonFa}` : ""}`}
                >
                  <span className="rv-censor-tag">{t(CENSOR_TAGS[part.mode].fa, CENSOR_TAGS[part.mode].en)}</span>
                </span>
              ) : null,
            )}
            <div className="rv-lines-lane">
              {card.lines.map((line, index) => (
                <div
                  key={line.id}
                  className={`rv-line-bar tone-${index % 4}`}
                  style={{ left: pct(line.startMs), width: width(line.startMs, line.endMs) }}
                  onPointerDown={(event) => startDrag(event, "line-move", line.id)}
                  onDoubleClick={() => playRange(line.startMs, line.endMs)}
                  title={`${line.text}\n${formatTimecode(line.startMs)} – ${formatTimecode(line.endMs)}`}
                >
                  <span className="rv-handle rv-handle-start" onPointerDown={(event) => startDrag(event, "line-start", line.id)} />
                  <span className="rv-line-label">
                    {index + 1}. {line.text}
                  </span>
                  <span className="rv-handle rv-handle-end" onPointerDown={(event) => startDrag(event, "line-end", line.id)} />
                </div>
              ))}
            </div>
            {snapAt !== null && snapAt >= view.fromMs && snapAt <= view.toMs ? <span className="rv-snap" style={{ left: pct(snapAt) }} /> : null}
            {videoUrl && playheadIn ? <span className="rv-playhead" style={{ left: pct(playhead) }} /> : null}
            <div className="rv-lane-scale">
              {ticks.map((at) => (
                <span key={at} className="rv-tick" style={{ left: pct(at) }}>
                  {shortTime(at, step)}
                </span>
              ))}
            </div>
          </div>
          <p className="tiny muted">
            {t(
              "روی موج بزنید تا آنجا برود؛ لبه‌ها را بکشید تا شروع/پایان عوض شود؛ وسط نوار را بکشید تا جابه‌جا شود — با رها کردن موس همان لحظه ثبت می‌شود. دوبار کلیک روی جمله آن را پخش می‌کند. Ctrl + چرخ موس: بزرگ‌نمایی، Shift + چرخ: جابه‌جایی قاب. فاصله: پخش/توقف، ← → ۰٫۱ ثانیه (با Shift یک ثانیه)، Ctrl+Z / Ctrl+Y: برگرد / دوباره.",
              "Click the waveform to seek; drag edges to change start/end; drag the middle to move — the release commits it. Double-click a sentence to play it. Ctrl + wheel zooms, Shift + wheel scrolls. Space play/pause, ← → 0.1 s (Shift 1 s), Ctrl+Z / Ctrl+Y undo / redo.",
            )}
          </p>

          <table className="rv-line-table">
            <thead>
              <tr>
                <th />
                <th>{t("جمله", "Sentence")}</th>
                <th>{t("شروع", "Start")}</th>
                <th>{t("پایان", "End")}</th>
                <th>{t("ریز تنظیم", "Nudge")}</th>
              </tr>
            </thead>
            <tbody>
              {card.lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <button
                      className="rv-icon"
                      disabled={!videoUrl}
                      onClick={() => playRange(line.startMs, line.endMs)}
                      title={t("پخش این جمله", "Play this sentence")}
                    >
                      <Play size={14} />
                    </button>
                  </td>
                  <td className="rv-line-cell">
                    <span className="mono tiny muted">{line.id}</span> <strong className="tiny">{speakers.get(line.speakerId)?.name ?? line.speakerId}:</strong>{" "}
                    <span dir="auto">{line.text}</span>
                  </td>
                  <td>
                    <span className="rv-inline">
                      <TimeField value={line.startMs} onCommit={(ms) => setLineStart(line.id, ms)} />
                      <button
                        className="rv-icon"
                        disabled={!videoUrl}
                        title={t("شروع = جای پخش", "start = playhead")}
                        onClick={() => setLineStart(line.id, Math.round(playhead))}
                      >
                        <Crosshair size={13} />
                      </button>
                    </span>
                  </td>
                  <td>
                    <span className="rv-inline">
                      <TimeField value={line.endMs} onCommit={(ms) => setLineEnd(line.id, ms)} />
                      <button
                        className="rv-icon"
                        disabled={!videoUrl}
                        title={t("پایان = جای پخش", "end = playhead")}
                        onClick={() => setLineEnd(line.id, Math.round(playhead))}
                      >
                        <Crosshair size={13} />
                      </button>
                    </span>
                  </td>
                  <td>
                    <span className="rv-nudges" dir="ltr">
                      {[-200, -50, 50, 200].map((delta) => (
                        <button
                          key={delta}
                          className="rv-nudge"
                          onClick={() => editCard((current) => setLineTimes(current, line.id, line.startMs + delta, line.endMs + delta))}
                        >
                          {delta > 0 ? "+" : "−"}
                          {Math.abs(delta)}
                        </button>
                      ))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {issues.length ? (
            <ul className="rv-issues">
              {issues.map((item, index) => (
                <li key={index} className={`is-${item.severity}`}>
                  <span className="mono tiny">{item.path.replace(`cards.${card.id}`, "").replace(/^\./, "") || card.id}</span> {item.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="tiny ok-text">{t("زمان‌ها و محتوای این کارت مشکلی ندارد.", "No problems in this card.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
