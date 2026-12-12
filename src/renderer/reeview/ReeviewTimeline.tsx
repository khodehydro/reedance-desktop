import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Crosshair, Pause, Play, RotateCcw, Shrink, Wand2 } from "lucide-react";
import {
  anchorsOf,
  applyTimeMap,
  cardIssues,
  clipStatus,
  fitCardToLines,
  fitTimeMap,
  formatTimecode,
  KNOWN_RATES,
  parseTimecode,
  pickAudioTrack,
  remapDraft,
  shiftCard,
  type ReeviewCard,
  type ReeviewLine,
  type TimeMap,
} from "@shared/reeview";
import type { Issue } from "@shared/types";
import { useLang } from "../i18n";
import { Badge, Button, Callout, Select, useToast } from "../components/ui";
import { audioPeaks, type Peaks } from "./media";
import type { ReeviewApi } from "./useReeview";

/**
 * Timeline «همگام‌سازی» (1.0.50). The JSON's times come from a subtitle that
 * may belong to another release of the film, so they can be off by a constant
 * (intro, logo) or drift (23.976 ↔ 25 fps). The operator fixes one card early
 * and one late in the film, confirms them, and the studio fits offset + rate
 * from those anchors and moves every other card; each card and each sentence
 * can then be fine-tuned on the waveform of the film's own audio.
 */

const PAD_VIEW_MS = 6000;

type Drag =
  | { kind: "card-start" | "card-end" | "card-move"; cardId: string; startX: number; card: ReeviewCard }
  | { kind: "line-start" | "line-end" | "line-move"; cardId: string; lineId: string; startX: number; card: ReeviewCard };

function TimeField({ value, onCommit, title }: { value: number; onCommit: (ms: number) => void; title?: string }): React.ReactElement {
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
  const { state, draft } = rv;
  const video = useRef<HTMLVideoElement | null>(null);
  const lane = useRef<HTMLDivElement | null>(null);
  const stopAt = useRef<number | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [peaksBusy, setPeaksBusy] = useState(false);
  const [view, setView] = useState<{ cardId: string; fromMs: number; toMs: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [mapOffset, setMapOffset] = useState("0");
  const [mapRate, setMapRate] = useState("1");

  const card = draft?.cards.find((item) => item.id === selected) ?? draft?.cards[0];
  const doc = state?.doc;
  const confirmed = useMemo(() => new Set(doc?.confirmed ?? []), [doc?.confirmed]);
  const videoUrl = state?.urls.video ?? null;
  const filmMs = doc?.video?.durationMs ?? Math.max(60_000, ...(draft?.cards.map((item) => item.endMs + 60_000) ?? [0]));
  const track = doc?.video?.audioTracks && draft ? pickAudioTrack(doc.video.audioTracks, draft.targetLanguage, doc.video.audioTrackId) : null;

  useEffect(() => {
    if (!doc) return;
    setMapOffset((doc.map.offsetMs / 1000).toFixed(3));
    setMapRate(String(KNOWN_RATES.find((item) => Math.abs(item.rate - doc.map.rate) < 1e-9)?.rate ?? doc.map.rate));
  }, [doc?.map.offsetMs, doc?.map.rate]); // eslint-disable-line react-hooks/exhaustive-deps

  // The view window follows the selected card; it stays put while dragging.
  useEffect(() => {
    if (!card) return;
    if (view && view.cardId === card.id && card.startMs >= view.fromMs && card.endMs <= view.toMs) return;
    setView({ cardId: card.id, fromMs: Math.max(0, card.startMs - PAD_VIEW_MS), toMs: card.endMs + PAD_VIEW_MS });
  }, [card?.id, card?.startMs, card?.endMs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!videoUrl || !view) {
      setPeaks(null);
      return;
    }
    let live = true;
    setPeaksBusy(true);
    audioPeaks(videoUrl, track?.id, view.fromMs, view.toMs)
      .then((result) => live && setPeaks(result))
      .catch(() => live && setPeaks(null))
      .finally(() => live && setPeaksBusy(false));
    return () => {
      live = false;
    };
  }, [videoUrl, view?.fromMs, view?.toMs, track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth playhead while playing, and the stop point of "play range".
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = (): void => {
      const element = video.current;
      if (element) {
        const ms = element.currentTime * 1000;
        setPlayhead(ms);
        if (stopAt.current !== null && ms >= stopAt.current) {
          element.pause();
          stopAt.current = null;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const seek = useCallback((ms: number) => {
    const element = video.current;
    const clamped = Math.max(0, ms);
    setPlayhead(clamped);
    if (element) element.currentTime = clamped / 1000;
  }, []);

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
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const step = (event.shiftKey ? 1000 : 100) * (event.key === "ArrowLeft" ? -1 : 1);
        seek(playhead + step);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seek, playhead]);

  if (!draft || !doc || !card || !view) return null;

  const span = view.toMs - view.fromMs;
  const pct = (ms: number): string => `${(((ms - view.fromMs) / span) * 100).toFixed(3)}%`;
  const msAt = (clientX: number): number => {
    const rect = lane.current?.getBoundingClientRect();
    if (!rect) return 0;
    return view.fromMs + ((clientX - rect.left) / rect.width) * span;
  };
  const deltaMs = (clientX: number, startX: number): number => {
    const rect = lane.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.round((((clientX - startX) / rect.width) * span) / 10) * 10;
  };

  const startDrag = (event: React.PointerEvent, next: Drag): void => {
    event.stopPropagation();
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    setDrag(next);
  };

  const onDragMove = (event: React.PointerEvent): void => {
    if (!drag) return;
    const delta = deltaMs(event.clientX, drag.startX);
    const base = drag.card;
    rv.updateCard(drag.cardId, () => {
      if (drag.kind === "card-move") return shiftCard(base, delta);
      if (drag.kind === "card-start") return { ...base, startMs: Math.max(0, Math.min(base.endMs - 1000, base.startMs + delta)) };
      if (drag.kind === "card-end") return { ...base, endMs: Math.max(base.startMs + 1000, base.endMs + delta) };
      if (!("lineId" in drag)) return base;
      const lineId = drag.lineId;
      return {
        ...base,
        lines: base.lines.map((line) => {
          if (line.id !== lineId) return line;
          if (drag.kind === "line-move") return { ...line, startMs: Math.max(0, line.startMs + delta), endMs: Math.max(0, line.endMs + delta) };
          if (drag.kind === "line-start") return { ...line, startMs: Math.max(0, Math.min(line.endMs - 200, line.startMs + delta)) };
          return { ...line, endMs: Math.max(line.startMs + 200, line.endMs + delta) };
        }),
      };
    });
  };

  const updateLine = (lineId: string, change: (line: ReeviewLine) => ReeviewLine): void =>
    rv.updateCard(card.id, (current) => ({ ...current, lines: current.lines.map((line) => (line.id === lineId ? change(line) : line)) }));

  const isConfirmed = confirmed.has(card.id);
  const toggleConfirm = (): void => {
    const next = isConfirmed ? doc.confirmed.filter((id) => id !== card.id) : [...doc.confirmed, card.id];
    void rv.setTiming({ confirmed: next });
  };

  const currentMap = (): TimeMap | null => {
    const offset = Number(mapOffset.replace(",", "."));
    const rate = Number(mapRate);
    if (!Number.isFinite(offset) || !Number.isFinite(rate) || rate < 0.9 || rate > 1.1) return null;
    return { rate, offsetMs: Math.round(offset * 1000) };
  };

  const anchors = anchorsOf(draft, doc.original, confirmed);
  const suggestion = anchors.length ? fitTimeMap(anchors) : null;

  const applyMap = async (map: TimeMap): Promise<void> => {
    const moved = draft.cards.filter((item) => !confirmed.has(item.id)).length;
    rv.update((current) => remapDraft(current, doc.original, map, confirmed));
    await rv.setTiming({ map });
    toast.push(
      t(
        `${moved} کارت با آفست ${(map.offsetMs / 1000).toFixed(3)} ث و ضریب ${map.rate.toFixed(5)} جابه‌جا شد. کارت‌های تأییدشده دست نخوردند.`,
        `${moved} cards moved (offset ${(map.offsetMs / 1000).toFixed(3)} s, rate ${map.rate.toFixed(5)}). Confirmed cards were kept.`,
      ),
      "ok",
    );
  };

  const resetCard = (): void => {
    const source = doc.original.cards[card.id];
    if (!source) return;
    rv.updateCard(card.id, (current) => ({
      ...current,
      startMs: applyTimeMap(source[0], doc.map),
      endMs: applyTimeMap(source[1], doc.map),
      lines: current.lines.map((line) => {
        const times = doc.original.lines[line.id];
        return times ? { ...line, startMs: applyTimeMap(times[0], doc.map), endMs: applyTimeMap(times[1], doc.map) } : line;
      }),
    }));
  };

  const issues: Issue[] = cardIssues(rv.issues, card.id);
  const speakers = new Map(draft.speakers.map((speaker) => [speaker.id, speaker]));
  const clip = clipStatus(card, doc.clips[card.id], doc.video?.key);
  const playheadIn = playhead >= view.fromMs && playhead <= view.toMs;

  return (
    <div className="rv-timeline">
      <section className="rv-sync panel">
        <div className="rv-sync-head">
          <div>
            <h3>{t("همگام‌سازی کل فیلم", "Sync the whole film")}</h3>
            <p className="muted small">
              {t(
                "۱) یک کارت اول فیلم را روی صدا جا بیندازید و «تأیید» بزنید. ۲) همین کار را برای یک کارت آخر فیلم بکنید. ۳) «محاسبه از کارت‌های تأییدشده» و «اعمال» بزنید؛ بقیهٔ کارت‌ها خودشان جابه‌جا می‌شوند. ۴) هر کارت را مرور و جمله‌ها را ریز تنظیم کنید.",
                "1) Line up a card early in the film and confirm it. 2) Do the same for a late card. 3) Fit from confirmed cards and apply; every other card follows. 4) Review each card and fine-tune its sentences.",
              )}
            </p>
          </div>
          <Badge tone={anchors.length >= 2 ? "ok" : anchors.length ? "info" : "muted"}>
            {t(`${anchors.length} کارت تأییدشده (لنگر)`, `${anchors.length} confirmed (anchors)`)}
          </Badge>
        </div>
        <div className="rv-sync-row">
          <label className="rv-inline">
            <span>{t("آفست (ثانیه)", "Offset (s)")}</span>
            <input className="input mono rv-num" dir="ltr" value={mapOffset} onChange={(event) => setMapOffset(event.target.value)} />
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
              "آفست و سرعت را از کارت‌های تأییدشده حساب می‌کند (دو کارت با فاصلهٔ بیش از یک دقیقه برای سرعت لازم است)",
              "Fits offset and speed from the confirmed cards (speed needs two anchors over a minute apart)",
            )}
          >
            {t("محاسبه از کارت‌های تأییدشده", "Fit from confirmed")}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              const map = currentMap();
              if (!map) toast.push(t("آفست یا سرعت نامعتبر است", "Invalid offset or speed"), "warn");
              else void applyMap(map);
            }}
          >
            {t("اعمال روی کارت‌های تأییدنشده", "Apply to unconfirmed cards")}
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
          const bad = cardIssues(rv.issues, item.id).some((issue) => issue.severity === "error");
          return (
            <button
              key={item.id}
              className={`rv-ov-card${item.id === card.id ? " is-on" : ""}${confirmed.has(item.id) ? " is-confirmed" : ""}${bad ? " is-bad" : ""} clip-${status}`}
              style={{ left: `${(item.startMs / filmMs) * 100}%`, width: `max(4px, ${((item.endMs - item.startMs) / filmMs) * 100}%)` }}
              onClick={() => onSelect(item.id)}
              title={`${item.id} · ${formatTimecode(item.startMs)} – ${formatTimecode(item.endMs)} · ${item.titleFa}`}
            />
          );
        })}
        {videoUrl ? <span className="rv-ov-head" style={{ left: `${(playhead / filmMs) * 100}%` }} /> : null}
        <span className="rv-ov-scale">
          <span>0:00</span>
          <span>{formatTimecode(filmMs / 2).replace(/\.\d+$/, "")}</span>
          <span>{formatTimecode(filmMs).replace(/\.\d+$/, "")}</span>
        </span>
      </div>

      <div className="rv-work">
        <aside className="rv-card-list">
          {draft.cards.map((item) => {
            const status = clipStatus(item, doc.clips[item.id], doc.video?.key);
            const bad = cardIssues(rv.issues, item.id).some((issue) => issue.severity === "error");
            return (
              <button key={item.id} className={`rv-card-item${item.id === card.id ? " is-on" : ""}`} onClick={() => onSelect(item.id)}>
                <span className="rv-card-id mono">{item.id}</span>
                <span className="rv-card-text">
                  <strong>{item.titleFa}</strong>
                  <small className="mono" dir="ltr">
                    {formatTimecode(item.startMs)} · {((item.endMs - item.startMs) / 1000).toFixed(1)}s
                  </small>
                </span>
                <span className="rv-card-flags">
                  {confirmed.has(item.id) ? <CheckCircle2 size={14} aria-label={t("تأییدشده", "confirmed")} /> : null}
                  <i
                    className={`rv-dot clip-${status}${bad ? " is-bad" : ""}`}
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
              {isConfirmed ? <Badge tone="ok">{t("تأییدشده", "confirmed")}</Badge> : <Badge tone="muted">{t("تأییدنشده", "not confirmed")}</Badge>}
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
                  if (video.current) setPlayhead(video.current.currentTime * 1000);
                }}
                onSeeked={() => video.current && setPlayhead(video.current.currentTime * 1000)}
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
                <span className="mono rv-clock" dir="ltr">
                  {formatTimecode(playhead)}
                </span>
              </div>
              <div className="rv-tool-group">
                <span className="tiny muted">{t("جابه‌جایی کل کارت با جمله‌ها", "Move card with its sentences")}</span>
                <div className="rv-nudges" dir="ltr">
                  {[-1000, -500, -100, 100, 500, 1000].map((delta) => (
                    <button key={delta} className="rv-nudge" onClick={() => rv.updateCard(card.id, (current) => shiftCard(current, delta))}>
                      {delta > 0 ? "+" : "−"}
                      {Math.abs(delta) / 1000}s
                    </button>
                  ))}
                </div>
              </div>
              <div className="rv-tool-group rv-bounds">
                <label className="rv-inline">
                  <span>{t("شروع کارت", "Card start")}</span>
                  <TimeField value={card.startMs} onCommit={(ms) => rv.updateCard(card.id, (current) => ({ ...current, startMs: ms }))} />
                  <button
                    className="rv-icon"
                    title={t("شروع = جای پخش", "start = playhead")}
                    disabled={!videoUrl}
                    onClick={() => rv.updateCard(card.id, (current) => ({ ...current, startMs: Math.round(playhead) }))}
                  >
                    <Crosshair size={14} />
                  </button>
                </label>
                <label className="rv-inline">
                  <span>{t("پایان کارت", "Card end")}</span>
                  <TimeField value={card.endMs} onCommit={(ms) => rv.updateCard(card.id, (current) => ({ ...current, endMs: ms }))} />
                  <button
                    className="rv-icon"
                    title={t("پایان = جای پخش", "end = playhead")}
                    disabled={!videoUrl}
                    onClick={() => rv.updateCard(card.id, (current) => ({ ...current, endMs: Math.round(playhead) }))}
                  >
                    <Crosshair size={14} />
                  </button>
                </label>
              </div>
              <div className="rv-transport">
                <Button
                  size="sm"
                  icon={Shrink}
                  onClick={() => rv.updateCard(card.id, (current) => fitCardToLines(current))}
                  title={t("بازهٔ کارت را با ۰٫۶ ثانیه فاصله دور جمله‌ها می‌گذارد", "Fits the card range around its sentences with 0.6 s of room")}
                >
                  {t("کارت دور جمله‌ها", "Fit to sentences")}
                </Button>
                <Button
                  size="sm"
                  icon={RotateCcw}
                  onClick={resetCard}
                  title={t("زمان‌های زیرنویس (با آفست و سرعت فعلی)", "The subtitle times (with the current offset and speed)")}
                >
                  {t("برگشت به زیرنویس", "Back to subtitle")}
                </Button>
                <Button size="sm" variant={isConfirmed ? "subtle" : "primary"} icon={CheckCircle2} onClick={toggleConfirm}>
                  {isConfirmed ? t("لغو تأیید", "Unconfirm") : t("زمان این کارت درست است", "This card is right")}
                </Button>
              </div>
            </div>
          </div>

          <div
            className={`rv-lane${drag ? " is-dragging" : ""}`}
            dir="ltr"
            ref={lane}
            onPointerMove={onDragMove}
            onPointerUp={() => setDrag(null)}
            onPointerCancel={() => setDrag(null)}
            onPointerDown={(event) => {
              if (event.button === 0 && videoUrl) seek(msAt(event.clientX));
            }}
          >
            <div className="rv-lane-wave">
              <Waveform peaks={peaks} fromMs={view.fromMs} toMs={view.toMs} />
              {peaksBusy ? <span className="rv-lane-note tiny">{t("در حال خواندن صدا…", "reading audio…")}</span> : null}
              {!videoUrl ? <span className="rv-lane-note tiny">{t("بدون فیلم، موج صدا نیست", "no film, no waveform")}</span> : null}
            </div>
            <div
              className="rv-range"
              style={{ left: pct(card.startMs), width: `${((card.endMs - card.startMs) / span) * 100}%` }}
              onPointerDown={(event) => startDrag(event, { kind: "card-move", cardId: card.id, startX: event.clientX, card })}
              title={t("بکشید تا کل کارت با جمله‌ها جابه‌جا شود", "Drag to move the card with its sentences")}
            >
              <span
                className="rv-handle rv-handle-start"
                onPointerDown={(event) => startDrag(event, { kind: "card-start", cardId: card.id, startX: event.clientX, card })}
              />
              <span
                className="rv-handle rv-handle-end"
                onPointerDown={(event) => startDrag(event, { kind: "card-end", cardId: card.id, startX: event.clientX, card })}
              />
            </div>
            <div className="rv-lines-lane">
              {card.lines.map((line, index) => (
                <div
                  key={line.id}
                  className={`rv-line-bar tone-${index % 4}`}
                  style={{ left: pct(line.startMs), width: `${((line.endMs - line.startMs) / span) * 100}%` }}
                  onPointerDown={(event) => startDrag(event, { kind: "line-move", cardId: card.id, lineId: line.id, startX: event.clientX, card })}
                  onDoubleClick={() => playRange(line.startMs, line.endMs)}
                  title={`${line.text}\n${formatTimecode(line.startMs)} – ${formatTimecode(line.endMs)}`}
                >
                  <span
                    className="rv-handle rv-handle-start"
                    onPointerDown={(event) => startDrag(event, { kind: "line-start", cardId: card.id, lineId: line.id, startX: event.clientX, card })}
                  />
                  <span className="rv-line-label">{line.text}</span>
                  <span
                    className="rv-handle rv-handle-end"
                    onPointerDown={(event) => startDrag(event, { kind: "line-end", cardId: card.id, lineId: line.id, startX: event.clientX, card })}
                  />
                </div>
              ))}
            </div>
            {videoUrl && playheadIn ? <span className="rv-playhead" style={{ left: pct(playhead) }} /> : null}
            <div className="rv-lane-scale">
              <span>{formatTimecode(view.fromMs)}</span>
              <span>{formatTimecode(view.toMs)}</span>
            </div>
          </div>
          <p className="tiny muted">
            {t(
              "روی موج بزنید تا آنجا برود؛ لبه‌ها را بکشید تا شروع/پایان عوض شود؛ وسط نوار را بکشید تا جابه‌جا شود؛ دوبار کلیک روی جمله آن را پخش می‌کند. فاصله: پخش/توقف، ← → ۰٫۱ ثانیه (با Shift یک ثانیه).",
              "Click the waveform to seek; drag edges to change start/end; drag the middle to move; double-click a sentence to play it. Space play/pause, ← → 0.1 s (Shift 1 s).",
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
                      <TimeField value={line.startMs} onCommit={(ms) => updateLine(line.id, (current) => ({ ...current, startMs: ms }))} />
                      <button
                        className="rv-icon"
                        disabled={!videoUrl}
                        title={t("شروع = جای پخش", "start = playhead")}
                        onClick={() => updateLine(line.id, (current) => ({ ...current, startMs: Math.round(playhead) }))}
                      >
                        <Crosshair size={13} />
                      </button>
                    </span>
                  </td>
                  <td>
                    <span className="rv-inline">
                      <TimeField value={line.endMs} onCommit={(ms) => updateLine(line.id, (current) => ({ ...current, endMs: ms }))} />
                      <button
                        className="rv-icon"
                        disabled={!videoUrl}
                        title={t("پایان = جای پخش", "end = playhead")}
                        onClick={() => updateLine(line.id, (current) => ({ ...current, endMs: Math.round(playhead) }))}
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
                          onClick={() =>
                            updateLine(line.id, (current) => ({
                              ...current,
                              startMs: Math.max(0, current.startMs + delta),
                              endMs: Math.max(0, current.endMs + delta),
                            }))
                          }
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
