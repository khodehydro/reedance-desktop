import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Captions, ChevronLeft, ChevronRight, ListOrdered, Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { ClassRunner, type ClassRunnerIO, type ClassRunnerView } from "@shared/classRunner";
import {
  SONG_MAX_MS,
  TEACH_KIND_LABELS,
  CHECK_TYPE_LABELS,
  estimateClass,
  formatClock,
  isCheckStep,
  type ClassSegment,
  type ClassTiming,
  type SongClass,
  type SongClock,
} from "@shared/songClass";
import type { DraftContent, ProjectDetail } from "@shared/types";
import { api } from "../../api";
import { useLang } from "../../i18n";
import { Badge, Button, Callout, Select, Toggle } from "../ui";
import { ClassBoard } from "./ClassBoard";
import { ClassCheckCard } from "./ClassCheckCard";

/* ------------------------------------------------------------------ */
/* Audio: the two class recordings + the song                           */
/* ------------------------------------------------------------------ */

class BrowserClassAudio implements ClassRunnerIO {
  private players: { teacher?: HTMLAudioElement; model?: HTMLAudioElement; song?: HTMLAudioElement } = {};
  private current: HTMLAudioElement | null = null;
  private finish: (() => void) | null = null;
  private stopAt = 0;
  private raf = 0;
  private paused = false;

  constructor(
    urls: { teacher?: string; model?: string },
    songUrl: string | null,
    private readonly lineTimes: ReadonlyMap<string, { startMs: number; endMs: number | null }>,
    private readonly lineOrder: readonly string[],
  ) {
    if (urls.teacher) this.players.teacher = this.make(urls.teacher);
    if (urls.model) this.players.model = this.make(urls.model);
    if (songUrl) this.players.song = this.make(songUrl);
  }

  private make(url: string): HTMLAudioElement {
    const audio = new Audio(url);
    audio.preload = "auto";
    return audio;
  }

  private watch = (): void => {
    const audio = this.current;
    if (!audio) return;
    if (audio.currentTime * 1000 >= this.stopAt || audio.ended) {
      this.end();
      return;
    }
    this.raf = requestAnimationFrame(this.watch);
  };

  private end(): void {
    cancelAnimationFrame(this.raf);
    this.current?.pause();
    this.current = null;
    const finish = this.finish;
    this.finish = null;
    finish?.();
  }

  private playRange(audio: HTMLAudioElement, startMs: number, endMs: number, rate: number): Promise<boolean> {
    this.end();
    return new Promise<boolean>((resolve) => {
      this.current = audio;
      this.stopAt = endMs;
      this.finish = () => resolve(true);
      audio.currentTime = startMs / 1000;
      audio.playbackRate = rate;
      audio
        .play()
        .then(() => {
          if (this.paused) audio.pause();
          this.raf = requestAnimationFrame(this.watch);
        })
        .catch(() => {
          this.current = null;
          this.finish = null;
          resolve(false);
        });
    });
  }

  async playSegment(segment: ClassSegment, timing: ClassTiming | null, rate: number): Promise<boolean> {
    const audio = this.players[segment.track];
    if (!audio || !timing) return false;
    return this.playRange(audio, timing.startMs, timing.endMs, rate);
  }

  async playSong(fromLine: string, toLine: string): Promise<boolean> {
    const audio = this.players.song;
    const start = this.lineTimes.get(fromLine)?.startMs;
    if (!audio || typeof start !== "number") return false;
    const toIndex = this.lineOrder.indexOf(toLine);
    const end = this.lineTimes.get(toLine)?.endMs ?? (toIndex >= 0 ? this.lineTimes.get(this.lineOrder[toIndex + 1] ?? "")?.startMs : undefined);
    if (typeof end !== "number" || end <= start) return false;
    return this.playRange(audio, start, Math.min(end, start + SONG_MAX_MS), 1);
  }

  stopAudio(): void {
    this.paused = false;
    this.end();
  }

  pauseAudio(): void {
    this.paused = true;
    this.current?.pause();
    cancelAnimationFrame(this.raf);
  }

  resumeAudio(): void {
    this.paused = false;
    if (this.current) {
      void this.current.play().catch(() => this.end());
      this.raf = requestAnimationFrame(this.watch);
    }
  }

  dispose(): void {
    this.end();
    for (const audio of Object.values(this.players)) {
      audio?.pause();
      if (audio) audio.src = "";
    }
  }
}

/* ------------------------------------------------------------------ */
/* Simulator                                                            */
/* ------------------------------------------------------------------ */

const SPEEDS = ["0.75", "1", "1.25"] as const;

export interface SimulatorRequest {
  stepId: string;
  nonce: number;
}

export function ClassSimulator({
  projectId,
  content,
  cls,
  detail,
  timings,
  urls,
  request,
}: {
  projectId: string;
  content: DraftContent;
  cls: SongClass;
  detail: ProjectDetail;
  timings: ReadonlyMap<string, ClassTiming>;
  urls: { teacher?: string; model?: string };
  /** "Play from here" from the editor. */
  request: SimulatorRequest | null;
}): React.ReactElement {
  const { t, lang } = useLang();
  const [quick, setQuick] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>("1");
  const [subtitles, setSubtitles] = useState(true);
  const [dark, setDark] = useState(false);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [songUrl, setSongUrl] = useState<string | null>(null);
  const [view, setView] = useState<ClassRunnerView | null>(null);
  const [startStep, setStartStep] = useState<string>("");
  const runnerRef = useRef<ClassRunner | null>(null);

  useEffect(() => {
    let active = true;
    if (!detail.media) {
      setSongUrl(null);
      return undefined;
    }
    void api.media.playUrl(projectId, "audio").then((url) => {
      if (active) setSongUrl(url ? `${url}?v=${detail.media?.audioSha256 ?? ""}` : null);
    });
    return () => {
      active = false;
    };
  }, [projectId, detail.media]);

  const lineTimes = useMemo(() => {
    const map = new Map<string, { startMs: number; endMs: number | null }>();
    for (const mark of detail.marks) if (mark.startMs !== null) map.set(mark.lineId, { startMs: mark.startMs, endMs: mark.endMs });
    return map;
  }, [detail.marks]);
  const clock: SongClock = useMemo(() => ({ lineTimes }), [lineTimes]);
  const estimate = useMemo(() => estimateClass(cls, content.lyrics, timings, clock), [cls, content.lyrics, timings, clock]);

  // One engine per class / audio; an edit of the class restarts it.
  useEffect(() => {
    const io = new BrowserClassAudio(
      urls,
      songUrl,
      lineTimes,
      content.lyrics.map((line) => line.id),
    );
    const runner = new ClassRunner(cls, content.lyrics, io, {
      quick,
      speed: Number(speed),
      timings,
      clock,
      previewOnly,
      locale: content.targetLanguage,
    });
    runnerRef.current = runner;
    const unsubscribe = runner.subscribe(setView);
    return () => {
      unsubscribe();
      runner.stop();
      io.dispose();
      runnerRef.current = null;
    };
    // quick / speed are pushed into the running engine below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls, content.lyrics, content.targetLanguage, timings, clock, urls.teacher, urls.model, songUrl, previewOnly]);

  useEffect(() => runnerRef.current?.setQuick(quick), [quick]);
  useEffect(() => runnerRef.current?.setSpeed(Number(speed)), [speed]);

  useEffect(() => {
    if (!request) return;
    setPreviewOnly(false);
    const timer = setTimeout(() => runnerRef.current?.startAt(request.stepId), 0);
    return () => clearTimeout(timer);
  }, [request]);

  // Space = play/pause while the simulator is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      const runner = runnerRef.current;
      if (!runner) return;
      if (event.code === "Space") {
        event.preventDefault();
        const status = runner.snapshot().status;
        if (status === "running") runner.pause();
        else if (status === "paused") runner.resume();
        else runner.start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const runner = runnerRef.current;
  const status = view?.status ?? "idle";
  const chapter = view ? cls.chapters[view.chapterIndex] : null;
  const step = chapter?.steps?.[view?.stepIndex ?? 0] ?? null;
  const stepOptions = useMemo(
    () => [
      { value: "", label: t("از اول کلاس", "From the start") },
      ...cls.chapters.flatMap((item, chapterIndex) =>
        (item.steps ?? []).map((entry) => ({
          value: entry.id,
          label: `${chapterIndex + 1}. ${entry.id} · ${isCheckStep(entry) ? `${t("سؤال", "check")} ${lang === "fa" ? (CHECK_TYPE_LABELS[entry.check?.type]?.fa ?? "") : entry.check?.type}` : lang === "fa" ? (TEACH_KIND_LABELS[entry.kind]?.fa ?? entry.kind) : entry.kind}`,
        })),
      ),
    ],
    [cls, lang, t],
  );

  const recordings = { teacher: !!urls.teacher, model: !!urls.model };
  const timedCount = cls.segments.filter((segment) => timings.has(segment.id)).length;
  const results = Object.values(view?.results ?? {});
  const tally = {
    correct: results.filter((value) => value === "correct").length,
    wrong: results.filter((value) => value === "wrong").length,
    skipped: results.filter((value) => value === "skipped").length,
  };
  const totalMs = quick ? estimate.quickMs : estimate.fullMs;

  const palette: React.CSSProperties = dark
    ? {
        ["--ph-paper" as string]: "#1e2124",
        ["--ph-ink" as string]: "#eef0f2",
        ["--ph-ink-soft" as string]: "#b3b9bf",
        ["--ph-accent" as string]: "#7fb2ff",
        ["--cb-board" as string]: "#2a2f33",
        ["--cb-line" as string]: "#3b4247",
        ["--cb-marker" as string]: "rgba(255, 222, 89, 0.38)",
      }
    : {
        ["--ph-paper" as string]: "#f6f4ef",
        ["--ph-ink" as string]: "#1d2329",
        ["--ph-ink-soft" as string]: "#5d666e",
        ["--ph-accent" as string]: "#2e70df",
        ["--cb-board" as string]: "#fffdf7",
        ["--cb-line" as string]: "#e4dfd2",
        ["--cb-marker" as string]: "rgba(255, 214, 10, 0.45)",
      };

  const screen = (): React.ReactNode => {
    if (!view || status === "idle") {
      return (
        <div className="cs-home" dir="rtl">
          <span className="cs-kicker">{t("کلاس آهنگ", "Song class")}</span>
          <h3>{cls.titleFa || t("بدون عنوان", "Untitled")}</h3>
          <p className="cs-summary">{cls.summaryFa}</p>
          <ul className="cs-goals">
            {cls.goalsFa.map((goal, index) => (
              <li key={index}>{goal}</li>
            ))}
          </ul>
          <div className="cs-modes">
            <button type="button" className={`cs-mode${!quick ? " is-on" : ""}`} onClick={() => setQuick(false)}>
              {t("کامل", "Full")} · {formatClock(estimate.fullMs)}
            </button>
            <button type="button" className={`cs-mode${quick ? " is-on" : ""}`} onClick={() => setQuick(true)}>
              {t("سریع", "Quick")} · {formatClock(estimate.quickMs)}
            </button>
          </div>
          <ol className="cs-chapter-list">
            {cls.chapters.map((item, index) => (
              <li key={item.id}>
                <button type="button" onClick={() => runner?.gotoChapter(index)} disabled={previewOnly && index > 0}>
                  <span>{index + 1}</span> {item.titleFa}
                  {previewOnly && index > 0 ? <small> 🔒</small> : null}
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="cs-start" onClick={() => (startStep ? runner?.startAt(startStep) : runner?.start())}>
            {t("شروع کلاس", "Start the class")}
          </button>
        </div>
      );
    }
    if (status === "done") {
      return (
        <div className="cs-report" dir="rtl">
          <h3>{view.previewEnded ? t("پایان پیش‌نمایش", "End of the preview") : t("کارنامهٔ کلاس", "Class report")}</h3>
          {view.previewEnded ? (
            <p className="cs-summary">{t("بقیهٔ کلاس با اشتراک باز می‌شود.", "The rest of the class unlocks with a subscription.")}</p>
          ) : null}
          <div className="cs-tally">
            <div className="is-ok">
              <b>{tally.correct}</b>
              <span>{t("درست", "correct")}</span>
            </div>
            <div className="is-bad">
              <b>{tally.wrong}</b>
              <span>{t("غلط", "wrong")}</span>
            </div>
            <div>
              <b>{tally.skipped}</b>
              <span>{t("رد شده", "skipped")}</span>
            </div>
          </div>
          <p className="cs-summary">
            {t("زمان کلاس", "Class time")}: {formatClock(view.elapsedMs)}
          </p>
          <ul className="cs-review-list">
            {cls.chapters
              .flatMap((item) => item.steps ?? [])
              .filter(isCheckStep)
              .filter((entry) => view.results[entry.id] && view.results[entry.id] !== "correct")
              .map((entry) => (
                <li key={entry.id}>
                  <button type="button" onClick={() => runner?.startAt(entry.id)}>
                    {entry.check.questionFa}
                  </button>
                </li>
              ))}
          </ul>
          <button type="button" className="cs-start" onClick={() => runner?.start()}>
            {t("از اول", "Start over")}
          </button>
        </div>
      );
    }
    return (
      <>
        <div className="cs-board-wrap">
          <ClassBoard
            step={view.boardStep}
            state={view.board}
            lyrics={content.lyrics}
            dimmed={!!view.check}
            onTapSegment={status === "paused" || view.waitingTap ? (id) => void runner?.tapSegment(id) : undefined}
            onTapLyric={status === "paused" || view.waitingTap ? (id) => void runner?.tapLyric(id) : undefined}
          />
          {view.replaying ? <span className="cs-replay-tag">{t("دوباره گوش بده", "Listen again")}</span> : null}
          {view.check ? (
            <div className="cs-check-layer">
              <ClassCheckCard
                key={view.check.step.id + (view.check.review ? "-r" : "")}
                check={view.check.step.check}
                result={view.check.result}
                review={view.check.review}
                onAnswer={(answer) => runner?.answer(answer)}
                onListen={() => {
                  const check = view.check?.step.check;
                  if (check?.type === "listen") void runner?.tapSegment(check.listen);
                }}
              />
            </div>
          ) : null}
          {view.pause ? (
            <button type="button" className="cs-turn" onClick={() => runner?.tapContinue()} title={t("زدن = تمام کردن مکث", "Tap to end the pause")}>
              <svg viewBox="0 0 44 44" aria-hidden="true">
                <circle cx="22" cy="22" r="19" className="cs-ring-bg" />
                <circle
                  cx="22"
                  cy="22"
                  r="19"
                  className="cs-ring"
                  style={{ strokeDashoffset: `${119.4 * (view.pause.leftMs / Math.max(1, view.pause.totalMs))}` }}
                />
              </svg>
              <span>{view.pause.kind === "pauseFor" ? t("نوبت توست", "Your turn") : t("کمی صبر", "A moment")}</span>
            </button>
          ) : null}
          {view.waitingTap ? (
            <button type="button" className="cs-continue" onClick={() => runner?.tapContinue()}>
              {t("ادامه", "Continue")}
            </button>
          ) : null}
          {view.chapterCard ? (
            <div className="cs-chapter-card" dir="rtl">
              <span>
                {t("فصل", "Chapter")} {view.chapterCard.number}
              </span>
              <strong>{view.chapterCard.title}</strong>
            </div>
          ) : null}
        </div>
        <div className={`cs-subtitle${subtitles && view.subtitle ? "" : " is-empty"}`} dir={view.subtitle?.track === "model" ? "ltr" : "rtl"}>
          {subtitles && view.subtitle ? view.subtitle.text : ""}
        </div>
      </>
    );
  };

  return (
    <div className="preview-layout cs-layout">
      <div className="preview-phone-wrap">
        <div className={`phone${dark ? " phone-dark" : ""}`} style={palette}>
          <div className="phone-notch" />
          <div className="phone-status" dir="ltr">
            <span>9:41</span>
            <span className="phone-status-icons">▂▄▆ ◔ ▮</span>
          </div>
          <div className="phone-screen cs-screen">
            <div className="cs-appbar" dir="rtl">
              <button type="button" className="cs-icon" onClick={() => runner?.stop()} title={t("بستن کلاس", "Close the class")}>
                <ArrowLeft size={18} style={{ transform: "scaleX(-1)" }} />
              </button>
              <div className="cs-appbar-title">
                <strong>{t("کلاس", "Class")}</strong>
                <span>{chapter && status !== "idle" && status !== "done" ? chapter.titleFa : content.title}</span>
              </div>
              {status !== "idle" && status !== "done" ? <span className="cs-time">{formatClock(view?.elapsedMs ?? 0)}</span> : null}
            </div>
            {status !== "idle" && status !== "done" ? (
              <div className="cs-progress" aria-hidden="true">
                {cls.chapters.map((item, index) => {
                  const steps = item.steps ?? [];
                  const done = steps.filter((entry) => view?.completedSteps.includes(entry.id)).length;
                  return (
                    <span
                      key={item.id}
                      className={`cs-progress-part${index === view?.chapterIndex ? " is-current" : ""}`}
                      style={{ flex: Math.max(1, steps.length) }}
                    >
                      <i style={{ width: `${steps.length ? (100 * done) / steps.length : 0}%` }} />
                    </span>
                  );
                })}
              </div>
            ) : null}
            <div className="cs-body">{screen()}</div>
            {status !== "idle" && status !== "done" ? (
              <div className="cs-controls" dir="ltr">
                <button type="button" className="cs-icon" onClick={() => runner?.previous()} title={t("قدم قبل", "Previous step")}>
                  <SkipBack size={18} />
                </button>
                <button
                  type="button"
                  className="cs-icon is-main"
                  onClick={() => (status === "running" ? runner?.pause() : runner?.resume())}
                  title={status === "running" ? t("مکث", "Pause") : t("پخش", "Play")}
                >
                  {status === "running" ? <Pause size={20} /> : <Play size={20} />}
                </button>
                <button type="button" className="cs-icon" onClick={() => runner?.next()} title={t("قدم بعد", "Next step")}>
                  <SkipForward size={18} />
                </button>
                <button
                  type="button"
                  className="cs-speed"
                  onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
                  title={t("سرعت گفتار", "Speech speed")}
                >
                  {speed}×
                </button>
                <button
                  type="button"
                  className={`cs-icon${subtitles ? " is-on" : ""}`}
                  onClick={() => setSubtitles(!subtitles)}
                  title={t("زیرنویس", "Subtitles")}
                >
                  <Captions size={18} />
                </button>
                <button
                  type="button"
                  className={`cs-icon${showChapters ? " is-on" : ""}`}
                  onClick={() => setShowChapters(!showChapters)}
                  title={t("فصل‌ها", "Chapters")}
                >
                  <ListOrdered size={18} />
                </button>
              </div>
            ) : null}
            {showChapters && status !== "idle" && status !== "done" ? (
              <div className="cs-chapter-sheet" dir="rtl">
                {cls.chapters.map((item, index) => (
                  <button
                    type="button"
                    key={item.id}
                    className={index === view?.chapterIndex ? "is-on" : ""}
                    disabled={previewOnly && index > 0}
                    onClick={() => {
                      setShowChapters(false);
                      runner?.gotoChapter(index);
                    }}
                  >
                    <span>{index + 1}</span> {item.titleFa}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="phone-home" />
        </div>
        <p className="muted tiny preview-caption">
          {t(
            "فاصله: کلید Space پخش/مکث. روی تخته در حالت مکث هر کلمه یا سطر را بزنید تا دوباره پخش شود.",
            "Space = play/pause. While paused, tap a word or a lyric on the board to hear it again.",
          )}
        </p>
      </div>

      <div className="preview-side">
        <div className="preview-card">
          <h3>{t("کنترل شبیه‌ساز", "Simulator controls")}</h3>
          <div className="row gap-sm wrap">
            <Button size="sm" variant="primary" icon={Play} onClick={() => (startStep ? runner?.startAt(startStep) : runner?.start())}>
              {startStep ? t("پخش از این قدم", "Play from this step") : t("شروع از اول", "Start")}
            </Button>
            <Button size="sm" icon={RotateCcw} onClick={() => runner?.stop()}>
              {t("بازگشت به صفحهٔ کلاس", "Back to the class page")}
            </Button>
            <Button size="sm" variant="ghost" icon={ChevronRight} onClick={() => runner?.previous()} disabled={status === "idle" || status === "done"}>
              {t("قبلی", "Prev")}
            </Button>
            <Button size="sm" variant="ghost" icon={ChevronLeft} onClick={() => runner?.next()} disabled={status === "idle" || status === "done"}>
              {t("بعدی", "Next")}
            </Button>
          </div>
          <Select value={startStep} onChange={setStartStep} options={stepOptions} />
          <Toggle checked={quick} onChange={setQuick} label={t("حالت سریع (بدون قدم‌های اختیاری)", "Quick mode (optional steps skipped)")} />
          <Toggle checked={previewOnly} onChange={setPreviewOnly} label={t("پیش‌نمایش رایگان (فقط فصل ۱)", "Free preview (chapter 1 only)")} />
          <Toggle checked={dark} onChange={setDark} label={t("تم تیره (تخته‌سیاه)", "Dark theme (blackboard)")} />
        </div>

        <div className="preview-card">
          <h3>{t("مدت و صدا", "Length and audio")}</h3>
          <ul className="preview-list">
            <li>
              {t("مدت کامل", "Full")}: <b>{formatClock(estimate.fullMs)}</b> · {t("سریع", "quick")}: <b>{formatClock(estimate.quickMs)}</b>
            </li>
            <li>
              {t("سؤال‌ها", "Checks")}: <b>{estimate.checks}</b> · {t("تکرار کن", "repeats")}: <b>{estimate.pauseFor}</b>
            </li>
            <li>
              {t("صدای معلم", "Teacher audio")}:{" "}
              {recordings.teacher ? <Badge tone="ok">{t("هست", "yes")}</Badge> : <Badge tone="muted">{t("ندارد", "none")}</Badge>} ·{" "}
              {t("صدای نمونه", "Model audio")}:{" "}
              {recordings.model ? <Badge tone="ok">{t("هست", "yes")}</Badge> : <Badge tone="muted">{t("ندارد", "none")}</Badge>}
            </li>
            <li>
              {t("تکه‌های زمان‌دار", "Timed segments")}: <b>{timedCount}</b> / {cls.segments.length}
            </li>
            <li>
              {t("آهنگ", "Song")}:{" "}
              {songUrl && lineTimes.size ? <Badge tone="ok">{t("با سینک", "synced")}</Badge> : <Badge tone="muted">{t("تخمینی", "estimated")}</Badge>}
            </li>
          </ul>
          {timedCount < cls.segments.length ? (
            <Callout tone="info">
              {t(
                "تکه‌هایی که صدا یا زمان ندارند با مدت تخمینی و فقط با زیرنویس پخش می‌شوند؛ ترتیب، تخته، مکث‌ها و سؤال‌ها همان رفتار اپ را دارند.",
                "Segments without audio or timing play silently for their estimated length with the subtitle; the order, board, pauses and checks behave like the app.",
              )}
            </Callout>
          ) : null}
        </div>

        {view && status !== "idle" ? (
          <div className="preview-card">
            <h3>{t("الان", "Now")}</h3>
            <ul className="preview-list">
              <li>
                {t("فصل", "Chapter")} {view.chapterIndex + 1} / {cls.chapters.length} · <span className="mono-inline">{step?.id ?? "—"}</span>{" "}
                {step
                  ? isCheckStep(step)
                    ? `· ${t("سؤال", "check")} ${step.check?.type}`
                    : `· ${lang === "fa" ? (TEACH_KIND_LABELS[step.kind]?.fa ?? step.kind) : step.kind}`
                  : null}
              </li>
              <li>
                {t("نشانه", "Cue")}: {view.cueIndex + 1}
                {view.replaying ? ` · ${t("در حال بازپخش", "replaying")}` : ""}
              </li>
              <li>
                {t("زمان", "Time")}: {formatClock(view.elapsedMs)} / ~{formatClock(totalMs)}
              </li>
              <li>
                {t("درست", "Correct")} {tally.correct} · {t("غلط", "wrong")} {tally.wrong} · {t("رد", "skipped")} {tally.skipped}
              </li>
              {Object.entries(view.lastBank).map(([key, text]) => (
                <li key={key} className="tiny">
                  <span className="mono-inline">{key}</span>: <span dir="rtl">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
