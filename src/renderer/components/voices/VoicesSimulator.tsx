import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bookmark, BookmarkCheck, ChevronDown, Lock, Pause, Play, RotateCcw, SkipForward, Volume2 } from "lucide-react";
import { evaluateVoiceAnswer, type VoiceAnswer, type VoiceAnswerResult } from "@shared/voiceAnswer";
import { VOICE_FOCUS_LABELS, estimateBoxMs, formatDuration, type SongVoices, type VoiceBox } from "@shared/songVoices";
import type { DraftContent } from "@shared/types";
import { useLang } from "../../i18n";
import { useSegmentAudio } from "../SegmentAudio";
import { Badge, Button, Callout, Toggle } from "../ui";
import { VoiceCheckCard } from "./VoiceCheckCard";

/**
 * Voices simulator (voices guide §6): behaves like the Android tab.
 *  - Teacher on top, «پخش همه» and «۲ از ۴ باکس».
 *  - ONE take on top plays every box in order; the boxes are below with
 *    lines (▶ plays the song line), key point, examples and a bookmark.
 *  - «متوجه شدم» per box opens its 1–3 questions one by one. Right: short
 *    praise. Wrong: «بیشتر دقت کن», the right answer with its line and
 *    «دوباره گوش بده» (the take from replayFromMs). A question is never
 *    asked again.
 *  - After the last question the box folds with «۲ از ۳ درست» and «باکس بعدی».
 *  - «پخش همه» plays the whole take; the questions wait with
 *    «سؤال‌ها منتظر تو هستند».
 *  - «پریمیوم بدون اشتراک»: every box is locked (premium guide P10; no free box).
 */

type Phase = "idle" | "checks" | "done";
type Result = (VoiceAnswerResult & { dontKnow: boolean }) | null;

interface BoxRun {
  phase: Phase;
  /** The voice was played to the end at least once (the questions wait). */
  heard: boolean;
  checkIndex: number;
  results: Result[];
}

function freshRun(box: VoiceBox): BoxRun {
  return { phase: "idle", heard: false, checkIndex: 0, results: box.checks.map(() => null) };
}

/** Short feedback sounds (the app uses its own; these only show where they play). */
function useCue(): (kind: "right" | "wrong") => void {
  const contextRef = useRef<AudioContext | null>(null);
  useEffect(() => () => void contextRef.current?.close(), []);
  return useCallback((kind) => {
    try {
      const context = contextRef.current ?? (contextRef.current = new AudioContext());
      const notes = kind === "right" ? [660, 880] : [300, 220];
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + index * 0.11;
        oscillator.frequency.value = frequency;
        oscillator.type = "sine";
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.18);
      });
    } catch {
      /* no audio device: the text feedback is enough */
    }
  }, []);
}

const PRAISE = ["آفرین!", "عالی بود!", "دقیقاً همین!", "درسته، خوب گوش دادی!"];

export function VoicesSimulator({
  content,
  voices,
  takeUrl,
  takeDurationMs,
}: {
  content: DraftContent;
  voices: SongVoices;
  /** rdmedia URL of the single take (undefined = none yet). */
  takeUrl?: string;
  /** Length of the single take. */
  takeDurationMs: number;
}): React.ReactElement {
  const { t } = useLang();
  const song = useSegmentAudio();
  const cue = useCue();
  const [noSubscription, setNoSubscription] = useState(false);
  const [dark, setDark] = useState(false);
  const [runs, setRuns] = useState<Record<string, BoxRun>>({});
  const [openId, setOpenId] = useState<string | null>(voices.boxes[0]?.id ?? null);
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set());
  const [playAll, setPlayAll] = useState(false);
  const [playing, setPlaying] = useState<{ boxId: string; positionMs: number; durationMs: number; paused: boolean } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const onEndRef = useRef<(() => void) | null>(null);

  const lines = useMemo(() => new Map(content.lyrics.map((line) => [line.id, line])), [content.lyrics]);
  const boxes = voices.boxes;
  const runOf = useCallback((box: VoiceBox): BoxRun => runs[box.id] ?? freshRun(box), [runs]);
  const locked = (_index: number): boolean => noSubscription;
  const doneCount = boxes.filter((box) => runOf(box).phase === "done").length;

  // An edit of the boxes restarts the simulator.
  const signature = JSON.stringify(boxes.map((box) => [box.id, box.checks.length]));
  useEffect(() => {
    setRuns({});
    setPlayAll(false);
    setOpenId(boxes[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const stopVoice = useCallback((): void => {
    audioRef.current?.pause();
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    onEndRef.current = null;
    setPlaying(null);
  }, []);
  useEffect(() => () => stopVoice(), [stopVoice]);

  const updateRun = (box: VoiceBox, patch: Partial<BoxRun>): void =>
    setRuns((current) => ({ ...current, [box.id]: { ...(current[box.id] ?? freshRun(box)), ...patch } }));

  /** Plays the single take from `fromMs` (or its silent stand-in); `onEnd` at the end. */
  const playVoice = (box: VoiceBox, fromMs: number, onEnd: () => void): void => {
    stopVoice();
    song.stop();
    const url = takeUrl;
    const durationMs = takeDurationMs || Math.max(5000, estimateBoxMs(box) * boxes.length);
    onEndRef.current = onEnd;
    const finish = (): void => {
      const callback = onEndRef.current;
      stopVoice();
      callback?.();
    };
    setPlaying({ boxId: box.id, positionMs: fromMs, durationMs, paused: false });
    if (url) {
      if (!audioRef.current || audioRef.current.dataset.url !== url) {
        audioRef.current?.pause();
        audioRef.current = new Audio(url);
        audioRef.current.dataset.url = url;
      }
      const audio = audioRef.current;
      audio.currentTime = fromMs / 1000;
      audio.onended = finish;
      void audio.play().catch(() => setPlaying(null));
      timerRef.current = window.setInterval(() => {
        setPlaying((current) => (current ? { ...current, positionMs: audio.currentTime * 1000, paused: audio.paused } : current));
      }, 200);
    } else {
      timerRef.current = window.setInterval(() => {
        setPlaying((current) => {
          if (!current || current.paused) return current;
          const positionMs = current.positionMs + 200;
          if (positionMs >= current.durationMs) {
            window.setTimeout(finish, 0);
            return { ...current, positionMs: current.durationMs };
          }
          return { ...current, positionMs };
        });
      }, 200);
    }
  };

  const togglePause = (): void => {
    if (!playing) return;
    const audio = audioRef.current;
    if (takeUrl && audio) {
      if (audio.paused) void audio.play();
      else audio.pause();
    }
    setPlaying({ ...playing, paused: !playing.paused });
  };

  const openChecks = (box: VoiceBox): void => {
    const run = runOf(box);
    if (run.phase === "done") return;
    updateRun(box, { phase: "checks", heard: true });
  };

  const listenBox = (box: VoiceBox, fromMs = 0): void => {
    setPlayAll(false);
    setOpenId(box.id);
    playVoice(box, fromMs, () =>
      setRuns((current) => {
        const run = current[box.id] ?? freshRun(box);
        return { ...current, [box.id]: run.phase === "done" ? { ...run, heard: true } : { ...run, heard: true, phase: "checks" } };
      }),
    );
  };

  const startPlayAll = (): void => {
    const order = boxes.filter((box, index) => !locked(index));
    if (!order.length) return;
    setPlayAll(true);
    setOpenId(order[0].id);
    playVoice(order[0], 0, () => {
      // One take covers every box: when it ends, every unlocked box has been heard.
      setRuns((current) => {
        const next = { ...current };
        for (const box of order) next[box.id] = { ...(next[box.id] ?? freshRun(box)), heard: true };
        return next;
      });
      setPlayAll(false);
    });
  };

  const answer = (box: VoiceBox, value: VoiceAnswer | null): void => {
    const run = runOf(box);
    const check = box.checks[run.checkIndex];
    if (!check) return;
    const evaluated = evaluateVoiceAnswer(check, value, content.targetLanguage);
    const results = [...run.results];
    results[run.checkIndex] = { ...evaluated, dontKnow: value === null };
    cue(evaluated.correct ? "right" : "wrong");
    updateRun(box, { results });
  };

  const nextCheck = (box: VoiceBox): void => {
    const run = runOf(box);
    if (run.checkIndex + 1 < box.checks.length) updateRun(box, { checkIndex: run.checkIndex + 1 });
    else {
      updateRun(box, { phase: "done" });
      if (playing?.boxId === box.id) stopVoice();
    }
  };

  const nextBox = (index: number): void => {
    const next = boxes.findIndex((_, position) => position > index && !locked(position));
    setOpenId(next >= 0 ? boxes[next].id : null);
  };

  const reset = (): void => {
    stopVoice();
    song.stop();
    setRuns({});
    setPlayAll(false);
    setOpenId(boxes[0]?.id ?? null);
  };

  const palette: React.CSSProperties = dark
    ? {
        ["--ph-paper" as string]: "#1e2124",
        ["--ph-ink" as string]: "#eef0f2",
        ["--ph-ink-soft" as string]: "#b3b9bf",
        ["--ph-accent" as string]: "#7fb2ff",
        ["--cb-board" as string]: "#2a2f33",
        ["--cb-line" as string]: "#3b4247",
      }
    : {
        ["--ph-paper" as string]: "#f6f4ef",
        ["--ph-ink" as string]: "#1d2329",
        ["--ph-ink-soft" as string]: "#5d666e",
        ["--ph-accent" as string]: "#2e70df",
        ["--cb-board" as string]: "#fffdf7",
        ["--cb-line" as string]: "#e4dfd2",
      };

  const teacherName = voices.teacher?.nameFa?.trim() || t("مدرس", "Teacher");
  const initials = [...teacherName][0] ?? "؟";

  const boxCard = (box: VoiceBox, index: number): React.ReactElement => {
    const run = runOf(box);
    const open = openId === box.id;
    const isLocked = locked(index);
    const correct = run.results.filter((result) => result?.correct).length;
    const isPlaying = playing?.boxId === box.id;
    const durationMs = takeDurationMs || estimateBoxMs(box) * boxes.length;
    const waiting = run.heard && run.phase === "idle";
    const result = run.results[run.checkIndex] ?? null;
    const check = box.checks[run.checkIndex];
    return (
      <article key={box.id} className={`vs-box${open ? " is-open" : ""}${run.phase === "done" ? " is-done" : ""}${isLocked ? " is-locked" : ""}`}>
        <button type="button" className="vs-box-head" onClick={() => !isLocked && setOpenId(open ? null : box.id)} aria-expanded={open}>
          <span className="vs-box-num">{index + 1}</span>
          <span className="vs-box-title">
            <strong>{box.titleFa || box.id}</strong>
            <small>{VOICE_FOCUS_LABELS[box.focus]?.fa}</small>
          </span>
          {isLocked ? (
            <Lock size={16} aria-label={t("با اشتراک", "subscribers")} />
          ) : run.phase === "done" ? (
            <span className="vs-score">
              {correct} از {box.checks.length} درست
            </span>
          ) : waiting ? (
            <span className="vs-waiting">سؤال‌ها منتظر تو هستند</span>
          ) : (
            <ChevronDown size={16} className={open ? "vs-rot" : ""} aria-hidden="true" />
          )}
        </button>
        {open && !isLocked ? (
          run.phase === "done" ? (
            <div className="vs-box-body">
              <p className="vs-done-line">
                {correct === box.checks.length ? "همه را درست جواب دادی!" : `${correct} از ${box.checks.length} سؤال را درست جواب دادی.`}
              </p>
              <div className="vs-row">
                <button type="button" className="vs-ghost" onClick={() => listenBox(box)}>
                  <RotateCcw size={14} /> دوباره گوش بده
                </button>
                {index < boxes.length - 1 ? (
                  <button type="button" className="vs-primary" onClick={() => nextBox(index)}>
                    باکس بعدی <SkipForward size={14} style={{ transform: "scaleX(-1)" }} />
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="vs-box-body">
              {(box.lineIds ?? []).length ? (
                <div className="vs-lines" dir="ltr">
                  {(box.lineIds ?? []).map((lineId) => (
                    <button
                      type="button"
                      key={lineId}
                      className={`vs-line${song.playingKey === `vs-${box.id}-${lineId}` ? " is-on" : ""}`}
                      onClick={() => {
                        stopVoice();
                        song.play(`vs-${box.id}-${lineId}`, [lineId]);
                      }}
                      title={song.hasAudio ? undefined : t("آهنگ صوت ندارد", "the song has no audio")}
                    >
                      <Volume2 size={13} /> <span>{lines.get(lineId)?.text ?? lineId}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="vs-note">{box.noteFa}</p>
              {(box.examples ?? []).length ? (
                <ul className="vs-examples">
                  {(box.examples ?? []).map((example, exampleIndex) => (
                    <li key={exampleIndex}>
                      <span dir="ltr">{example.text}</span>
                      <small>{example.meaningFa}</small>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="vs-player">
                <button
                  type="button"
                  className="vs-play"
                  onClick={() => (isPlaying ? togglePause() : listenBox(box))}
                  aria-label={isPlaying && !playing?.paused ? t("مکث", "Pause") : t("پخش", "Play")}
                >
                  {isPlaying && !playing?.paused ? <Pause size={18} /> : <Play size={18} />}
                </button>
                <div className="vs-track">
                  <i style={{ width: `${isPlaying && playing ? Math.min(100, (100 * playing.positionMs) / Math.max(1, playing.durationMs)) : 0}%` }} />
                </div>
                <span className="vs-time" dir="ltr">
                  {isPlaying && playing ? formatDuration(playing.positionMs) : "0:00"} / {formatDuration(durationMs)}
                </span>
                <button
                  type="button"
                  className={`vs-mark${bookmarks.has(box.id) ? " is-on" : ""}`}
                  onClick={() =>
                    setBookmarks((current) => {
                      const next = new Set(current);
                      if (next.has(box.id)) next.delete(box.id);
                      else next.add(box.id);
                      return next;
                    })
                  }
                  aria-pressed={bookmarks.has(box.id)}
                  title={t("نشان کردن در کتابخانه", "Bookmark in the library")}
                >
                  {bookmarks.has(box.id) ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
                </button>
              </div>
              {!takeUrl ? (
                <p className="vs-silent">
                  {t("ویس یکتیکه هنوز نیست؛ با مدت تخمینی و بی‌صدا پخش می‌شود.", "No take yet; plays silently for its estimated length.")}
                </p>
              ) : null}
              {run.phase === "idle" ? (
                <button type="button" className="vs-got" onClick={() => openChecks(box)}>
                  متوجه شدم
                </button>
              ) : check ? (
                <div className="vs-checks">
                  <div className="vs-check-count">
                    سؤال {run.checkIndex + 1} از {box.checks.length}
                  </div>
                  <VoiceCheckCard
                    key={`${box.id}-${run.checkIndex}`}
                    check={check}
                    result={result}
                    review={false}
                    onAnswer={(value) => answer(box, value)}
                    onListen={() => check.type === "listen" && song.play(`vs-check-${check.lineId}`, [check.lineId])}
                    footer={
                      <div className="vs-row">
                        {result && !result.correct ? (
                          <button type="button" className="vs-ghost" onClick={() => playVoice(box, check.replayFromMs ?? 0, () => undefined)}>
                            <RotateCcw size={14} /> دوباره گوش بده
                          </button>
                        ) : (
                          <span className="vs-praise">{PRAISE[(index + run.checkIndex) % PRAISE.length]}</span>
                        )}
                        <button type="button" className="vs-primary" onClick={() => nextCheck(box)}>
                          {run.checkIndex + 1 < box.checks.length ? "سؤال بعدی" : "پایان باکس"}
                        </button>
                      </div>
                    }
                  />
                </div>
              ) : null}
            </div>
          )
        ) : null}
      </article>
    );
  };

  const totalMs = takeDurationMs || boxes.reduce((sum, box) => sum + estimateBoxMs(box), 0);
  const withAudio = takeUrl ? boxes.length : 0;

  return (
    <div className="preview-layout cs-layout">
      <div className="preview-phone-wrap">
        <div className={`phone${dark ? " phone-dark" : ""}`} style={palette}>
          <div className="phone-notch" />
          <div className="phone-status" dir="ltr">
            <span>9:41</span>
            <span className="phone-status-icons">▂▄▆ ◔ ▮</span>
          </div>
          <div className="phone-screen vs-screen" dir="rtl">
            <header className="vs-head">
              <span className="vs-avatar" aria-hidden="true">
                {initials}
              </span>
              <div className="vs-head-text">
                <strong>{teacherName}</strong>
                <small>
                  {doneCount} از {boxes.length} باکس · {formatDuration(totalMs)}
                </small>
              </div>
              <button type="button" className="vs-primary" onClick={() => (playAll ? (stopVoice(), setPlayAll(false)) : startPlayAll())}>
                {playAll ? <Pause size={14} /> : <Play size={14} />} {playAll ? "توقف" : "پخش همه"}
              </button>
            </header>
            <div className="vs-progress" aria-hidden="true">
              {boxes.map((box) => (
                <i key={box.id} className={runOf(box).phase === "done" ? "is-done" : openId === box.id ? "is-current" : ""} />
              ))}
            </div>
            <div className="vs-list">{boxes.map(boxCard)}</div>
            {noSubscription ? <p className="vs-paywall">این آهنگ پریمیوم است؛ ویس‌ها با اشتراک باز می‌شوند.</p> : null}
          </div>
          <div className="phone-home" />
        </div>
      </div>
      <aside className="preview-side">
        <div className="preview-card">
          <h3>{t("کنترل شبیه‌ساز", "Simulator controls")}</h3>
          <div className="row gap-sm wrap">
            <Button size="sm" icon={RotateCcw} onClick={reset}>
              {t("شروع دوباره", "Start over")}
            </Button>
          </div>
          <Toggle
            checked={noSubscription}
            onChange={setNoSubscription}
            label={t("آهنگ پریمیوم، بدون اشتراک", "Premium song, no subscription")}
            hint={t("در اپ همهٔ باکس‌ها قفل‌اند (باکس رایگان وجود ندارد)", "Every box is locked in the app (there is no free box)")}
          />
          <Toggle checked={dark} onChange={setDark} label={t("تم تیره", "Dark theme")} />
        </div>
        <div className="preview-card">
          <h3>{t("وضعیت", "Status")}</h3>
          <ul className="preview-list">
            <li>
              {t("ویس یکتیکه", "Single take")}: {takeUrl ? <Badge tone="ok">{t("هست", "yes")}</Badge> : <Badge tone="muted">{t("ندارد", "none")}</Badge>}
            </li>
            <li>
              {t("مدت کل", "Total")}: <b>{formatDuration(totalMs)}</b>
            </li>
            <li>
              {t("آهنگ برای ▶ سطرها", "Song for line ▶")}:{" "}
              {song.hasAudio ? <Badge tone="ok">{t("هست", "yes")}</Badge> : <Badge tone="muted">{t("ندارد", "none")}</Badge>}
            </li>
            {boxes.map((box, index) => {
              const run = runOf(box);
              const right = run.results.filter((item) => item?.correct).length;
              const answered = run.results.filter(Boolean).length;
              return (
                <li key={box.id} className="tiny">
                  {index + 1}. <span dir="rtl">{box.titleFa || box.id}</span> ·{" "}
                  {run.phase === "done"
                    ? `${right}/${box.checks.length} ${t("درست", "right")}`
                    : run.phase === "checks"
                      ? `${answered}/${box.checks.length} ${t("جواب", "answered")}`
                      : run.heard
                        ? t("شنیده", "heard")
                        : "—"}
                  {bookmarks.has(box.id) ? ` · ${t("نشان‌شده", "bookmarked")}` : ""}
                </li>
              );
            })}
          </ul>
          <Callout tone="info">
            {t(
              "رفتار همان اپ است: یک ویس یکتیکه در بالا همهٔ باکس‌ها را پشت سر هم می‌خواند؛ سؤال‌های هر باکس با «متوجه شدم» باز می‌شوند، سؤال غلط تکرار نمی‌شود و «دوباره گوش بده» ویس را از جای replayFromMs پخش می‌کند. نشان‌ها فقط در همین شبیه‌ساز نگه داشته می‌شوند.",
              "Behaves like the app: one take on top narrates every box in order; each box's questions open with «متوجه شدم», a wrong question is not asked again and «دوباره گوش بده» plays the take from replayFromMs. Bookmarks are kept in this simulator only.",
            )}
          </Callout>
        </div>
      </aside>
    </div>
  );
}
