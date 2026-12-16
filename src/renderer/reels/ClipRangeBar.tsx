import React, { useEffect, useRef, useState } from "react";
import { dragClip, levelPeaks, REEL_LIMITS, type ClipDragKind, type ReelLevels, type ReelLine } from "@shared/reels";
import { formatMs } from "../format";

/**
 * Song range bar (1.0.68): the clip of a reel is set by dragging its start
 * and end handles, or by dragging the clip itself; a drag on the empty song
 * draws a new range. Edges stick to line starts / ends (hold Alt to place
 * freely). The keyboard moves the focused handle (←/→ 0.1 s, Shift 1 s).
 *
 * The same bar shows the whole song (overview) or a close-up around the
 * clip (detail); the close-up keeps its window while a drag is running.
 */

export interface ClipRangeBarProps {
  durationMs: number;
  /** Visible window in song ms. */
  viewFrom: number;
  viewTo: number;
  clip: { startMs: number; endMs: number };
  lines: readonly ReelLine[];
  levels: ReelLevels | null;
  /** Song time of the playhead (inside the clip). */
  playheadMs: number;
  snapPoints: readonly number[];
  /** Every move while dragging (`final` on release). */
  onChange: (clip: { startMs: number; endMs: number }, final: boolean) => void;
  onSeek: (songMs: number) => void;
  label: string;
  labels: { start: string; end: string; clip: string; hint: string };
  className?: string;
}

interface DragState {
  kind: ClipDragKind;
  pointerId: number;
  anchorMs: number;
  originX: number;
  origin: { startMs: number; endMs: number };
  view: { from: number; to: number };
  moved: boolean;
}

const SNAP_PX = 8;

function short(ms: number): string {
  return formatMs(Math.max(0, ms)).slice(0, 8);
}

export function ClipRangeBar(props: ClipRangeBarProps): React.ReactElement {
  const { durationMs, clip, lines, levels, playheadMs, snapPoints, onChange, onSeek, label, labels } = props;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState<ClipDragKind | null>(null);
  const [frozen, setFrozen] = useState<{ from: number; to: number } | null>(null);
  const from = frozen?.from ?? Math.max(0, props.viewFrom);
  const to = frozen?.to ?? Math.max(from + 1, Math.min(Math.max(durationMs, 1), props.viewTo));
  const span = Math.max(1, to - from);
  const pct = (ms: number): number => ((ms - from) / span) * 100;

  // Loudness of the visible window.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    if (!levels) return;
    const peaks = levelPeaks(levels, from, to, Math.max(1, Math.floor(width / 2)));
    context.fillStyle = "rgba(127, 127, 127, 0.55)";
    peaks.forEach((peak, index) => {
      const h = Math.max(1, peak * height * 0.9);
      context.fillRect(index * 2, (height - h) / 2, 1.4, h);
    });
  }, [levels, from, to]);

  const msAt = (clientX: number, view = { from, to }): number | null => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    return view.from + ((clientX - rect.left) / rect.width) * (view.to - view.from);
  };

  const snapMs = (alt: boolean, view: { from: number; to: number }): number => {
    if (alt) return 0;
    const width = trackRef.current?.getBoundingClientRect().width ?? 0;
    return width > 0 ? (SNAP_PX / width) * (view.to - view.from) : 0;
  };

  const begin = (event: React.PointerEvent, kind: ClipDragKind): void => {
    if (event.button !== 0) return;
    const view = { from, to };
    const at = msAt(event.clientX, view);
    if (at === null) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    drag.current = { kind, pointerId: event.pointerId, anchorMs: at, originX: event.clientX, origin: { ...clip }, view, moved: false };
    setFrozen(view);
    setDragging(kind);
  };

  const move = (event: React.PointerEvent): void => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    if (!state.moved && Math.abs(event.clientX - state.originX) < 3) return;
    state.moved = true;
    const at = msAt(event.clientX, state.view);
    if (at === null) return;
    onChange(dragClip(state.origin, state.kind, state.anchorMs, at, durationMs, { snap: snapPoints, snapMs: snapMs(event.altKey, state.view) }), false);
  };

  const end = (event: React.PointerEvent): void => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(null);
    setFrozen(null);
    if (!state.moved) {
      // A click: inside the clip it moves the playhead there.
      if (state.anchorMs >= clip.startMs && state.anchorMs <= clip.endMs) onSeek(state.anchorMs);
      return;
    }
    const at = msAt(event.clientX, state.view);
    if (at === null) return;
    onChange(dragClip(state.origin, state.kind, state.anchorMs, at, durationMs, { snap: snapPoints, snapMs: snapMs(event.altKey, state.view) }), true);
  };

  const nudge = (event: React.KeyboardEvent, kind: "start" | "end" | "move"): void => {
    const direction = event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    const stepMs = (event.shiftKey ? 1000 : 100) * direction;
    const anchor = kind === "start" ? clip.startMs : kind === "end" ? clip.endMs : clip.startMs;
    onChange(dragClip(clip, kind, anchor, anchor + stepMs, durationMs), true);
  };

  const length = clip.endMs - clip.startMs;
  const tooLong = length >= REEL_LIMITS.maxClipMs;
  return (
    <div className={`reels-rangebar${dragging ? " is-dragging" : ""}${props.className ? ` ${props.className}` : ""}`} dir="ltr">
      <div
        ref={trackRef}
        className="reels-rangebar-track"
        onPointerDown={(event) => begin(event, "new")}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label={label}
        role="group"
      >
        <canvas ref={canvasRef} className="reels-rangebar-wave" width={720} height={40} aria-hidden="true" />
        {lines.map((line) =>
          line.endMs < from || line.startMs > to ? null : (
            <span
              key={line.id}
              className={`reels-rangebar-line${line.startMs >= clip.startMs && line.endMs <= clip.endMs ? " is-in" : ""}`}
              style={{ left: `${pct(line.startMs)}%`, width: `${Math.max(0.2, ((line.endMs - line.startMs) / span) * 100)}%` }}
              title={line.text}
            />
          ),
        )}
        <span className="reels-rangebar-shade" style={{ left: 0, width: `${Math.max(0, pct(clip.startMs))}%` }} />
        <span className="reels-rangebar-shade" style={{ left: `${Math.min(100, pct(clip.endMs))}%`, right: 0 }} />
        <div
          className="reels-rangebar-clip"
          style={{ left: `${pct(clip.startMs)}%`, width: `${(length / span) * 100}%` }}
          onPointerDown={(event) => begin(event, "move")}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          tabIndex={0}
          role="slider"
          aria-label={labels.clip}
          aria-valuemin={0}
          aria-valuemax={Math.round(durationMs)}
          aria-valuenow={Math.round(clip.startMs)}
          aria-valuetext={`${short(clip.startMs)} – ${short(clip.endMs)}`}
          onKeyDown={(event) => nudge(event, "move")}
          title={labels.hint}
        >
          <span className="reels-rangebar-len">
            {(length / 1000).toFixed(1)}s{tooLong ? " · max" : ""}
          </span>
        </div>
        {(["start", "end"] as const).map((kind) => {
          const value = kind === "start" ? clip.startMs : clip.endMs;
          return (
            <div
              key={kind}
              className={`reels-rangebar-handle is-${kind}${dragging === kind ? " is-active" : ""}`}
              style={{ left: `${pct(value)}%` }}
              onPointerDown={(event) => begin(event, kind)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              tabIndex={0}
              role="slider"
              aria-label={kind === "start" ? labels.start : labels.end}
              aria-valuemin={0}
              aria-valuemax={Math.round(durationMs)}
              aria-valuenow={Math.round(value)}
              aria-valuetext={short(value)}
              onKeyDown={(event) => nudge(event, kind)}
            >
              <span className="reels-rangebar-grip" />
              <span className="reels-rangebar-tip mono">{short(value)}</span>
            </div>
          );
        })}
        {playheadMs >= from && playheadMs <= to ? <span className="reels-rangebar-playhead" style={{ left: `${pct(playheadMs)}%` }} /> : null}
      </div>
      <div className="reels-rangebar-scale mono" aria-hidden="true">
        <span>{short(from)}</span>
        <span>{short(from + span / 2)}</span>
        <span>{short(to)}</span>
      </div>
    </div>
  );
}
