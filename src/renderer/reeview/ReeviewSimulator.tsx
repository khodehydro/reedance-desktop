import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  Captions,
  CaptionsOff,
  CheckCircle2,
  Film,
  Languages,
  Lightbulb,
  Lock,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipForward,
  Star,
  Volume2,
} from "lucide-react";
import { NOTE_KIND_LABELS, SENTENCE_KIND_LABELS } from "@shared/types";
import { clipStatus, formatTimecode, type ReeviewCard, type ReeviewDraft, type ReeviewLine, type ReeviewSpeaker } from "@shared/reeview";
import { clipViewCard, isCensored } from "@shared/reeviewCensor";
import type { Question, Word } from "@shared/types";
import { useLang } from "../i18n";
import { Callout, Toggle } from "../components/ui";
import { Example, paletteStyle, PhoneFrame, RelatedChips, SongPhoneTable } from "../components/PreviewTab";
import type { ReeviewApi } from "./useReeview";

/**
 * Phone simulator «پیش‌نمایش» (1.0.50, rebuilt like the Android app in
 * 1.0.53 — `ReeViewCard.kt` / `ReeViewCatalog.kt`). The film page (facts,
 * story, scenes with watched / practised ★ / locked), then a scene: the clip
 * with its own controls (5 s back, play, repeat, speed 1 → 1.25 → 0.75,
 * subtitles both / film only / off over the picture, a seek bar with a tick
 * at every sentence), and the tabs the app shows — an empty vocabulary,
 * grammar & notes or practice tab is hidden like on the phone.
 *
 * Tapping a sentence plays only its sound (the picture pauses), «آهسته» at
 * 0.75. Before the cut the scene plays from the linked film between the
 * card's times; after the cut from the clip, at clip-relative times, exactly
 * as the app will.
 */

type Tab = "lines" | "tokens" | "vocabulary" | "grammar" | "sentences" | "notes" | "practice";
type Subtitles = 0 | 1 | 2;
const SUBTITLE_BOTH: Subtitles = 0;
const SUBTITLE_FILM: Subtitles = 1;
const SUBTITLE_OFF: Subtitles = 2;
const SUBTITLES_KEY = "reedance.reeview.simSubtitles";
const SPEEDS = [1, 1.25, 0.75];

/** Android `reeViewNumber`: Persian digits in the Persian interface. */
function faNum(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function clock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function speakerName(speaker: ReeviewSpeaker | undefined, fallback: string): string {
  return speaker?.nameFa?.trim() || speaker?.name || fallback;
}

/** Where a scene plays from: the fresh clip (scene starts at 0) or the film (scene starts at the card start). */
interface Source {
  url: string | null;
  kind: "clip" | "film" | null;
  /** Source time of the scene start, ms. */
  baseMs: number;
}

interface Progress {
  watched: Set<string>;
  practiced: Set<string>;
}

export function ReeviewSimulator({
  rv,
  selected,
  onSelect,
}: {
  rv: ReeviewApi;
  selected: string;
  onSelect: (cardId: string) => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const { draft, state } = rv;
  const [open, setOpen] = useState<string | null>(selected || null);
  const [dark, setDark] = useState(false);
  const [freeUser, setFreeUser] = useState(false);
  const [progress, setProgress] = useState<Progress>({ watched: new Set(), practiced: new Set() });
  const [subtitles, setSubtitlesRaw] = useState<Subtitles>(() => {
    const stored = Number(globalThis.localStorage?.getItem(SUBTITLES_KEY));
    return stored === 1 || stored === 2 ? stored : SUBTITLE_BOTH;
  });
  const setSubtitles = (value: Subtitles): void => {
    setSubtitlesRaw(value);
    globalThis.localStorage?.setItem(SUBTITLES_KEY, String(value));
  };

  useEffect(() => {
    if (selected) setOpen(selected);
  }, [selected]);

  if (!draft || !state) return null;
  const index = draft.cards.findIndex((item) => item.id === open);
  const card: ReeviewCard | undefined = index >= 0 ? draft.cards[index] : undefined;
  const locked = (_cardIndex: number): boolean => freeUser;
  const clipOk = card ? clipStatus(card, state.doc.clips[card.id], state.doc.video?.key) === "ok" : false;
  const clipUrl = card ? (state.urls.clips[card.id] ?? null) : null;
  // 1.0.56: a censored card never plays from the film — the film still has the censored scene. Only its cut clip
  // plays, and the scene is shown in clip time (the cuts are out).
  const censored = card ? isCensored(card) : false;
  const source: Source =
    card && clipOk && clipUrl
      ? { url: clipUrl, kind: "clip", baseMs: 0 }
      : card && state.urls.video && !censored
        ? { url: state.urls.video, kind: "film", baseMs: card.startMs }
        : { url: null, kind: null, baseMs: 0 };
  const sceneCard = card && censored && source.kind === "clip" ? clipViewCard(card) : card;
  const go = (cardId: string | null): void => {
    setOpen(cardId);
    if (cardId) onSelect(cardId);
  };
  const next = index >= 0 && index < draft.cards.length - 1 ? draft.cards[index + 1] : undefined;
  const hiddenTabs = card
    ? [
        card.vocabulary.length === 0 ? t("واژگان", "Vocabulary") : null,
        card.grammar.length === 0 ? t("گرامر", "Grammar") : null,
        card.sentences.length === 0 ? t("جمله‌ها و اصطلاحات", "Sentences & expressions") : null,
        card.notes.length === 0 ? t("نکته‌ها", "Notes") : null,
        card.questions.length === 0 ? t("تمرین", "Practice") : null,
      ].filter((item): item is string => !!item)
    : [];

  return (
    <div className="rv-sim-wrap">
      <PhoneFrame style={paletteStyle(0, dark)} dark={dark}>
        <div className="rv-phone rvp" dir="rtl">
          {!card ? (
            <FilmScreen draft={draft} progress={progress} locked={locked} filmMs={state.doc.video?.durationMs} onOpen={(id) => go(id)} />
          ) : locked(index) ? (
            <LockedScreen onBack={() => go(null)} />
          ) : (
            <SceneScreen
              key={`${card.id}:${source.url ?? ""}`}
              draft={draft}
              card={sceneCard ?? card}
              number={index + 1}
              total={draft.cards.length}
              source={source}
              subtitles={subtitles}
              setSubtitles={setSubtitles}
              onBack={() => go(null)}
              onNext={next ? () => go(next.id) : null}
              onWatched={() => setProgress((value) => ({ ...value, watched: new Set(value.watched).add(card.id) }))}
              onPracticed={(complete) =>
                setProgress((value) => {
                  const practiced = new Set(value.practiced);
                  if (complete) practiced.add(card.id);
                  return { ...value, practiced };
                })
              }
            />
          )}
        </div>
      </PhoneFrame>
      <div className="rv-sim-side">
        <Callout tone="info" title={t("مثل اپ اندروید", "Like the Android app")}>
          {t(
            "صفحهٔ فیلم، صحنه‌ها و تب‌ها همان‌طورند که در گوشی دیده می‌شوند؛ تب خالی (واژگان، گرامر، جمله‌ها و اصطلاحات، نکته‌ها، تمرین) مثل اپ پنهان می‌شود. روی هر جمله بزنید: فقط صدای همان جمله پخش می‌شود و تصویر می‌ایستد؛ «آهسته» با سرعت ۰٫۷۵. اگر کلیپ کارت بریده شده باشد از کلیپ پخش می‌شود (دقیقاً مثل اپ)؛ وگرنه از خود فیلم بین زمان‌های کارت.",
            "The film page, scenes and tabs are what the phone shows; an empty tab (vocabulary, grammar, sentences & expressions, notes, practice) is hidden like in the app. Tap a sentence: only its sound plays and the picture pauses; «Slow» plays at 0.75. With a cut clip it plays from the clip (exactly as the app); otherwise from the film between the card's times.",
          )}
        </Callout>
        <div className="rv-sim-meta small">
          <Toggle checked={dark} onChange={setDark} label={t("تم تیره", "Dark theme")} />
          <Toggle
            checked={freeUser}
            onChange={setFreeUser}
            label={t("فیلم پریمیوم، بدون اشتراک", "Premium film, no subscription")}
            hint={t("در اپ همهٔ صحنه‌ها قفل‌اند (limit = 0)", "Every scene is locked in the app (limit = 0)")}
          />
          <button className="rv-pick" onClick={() => setProgress({ watched: new Set(), practiced: new Set() })}>
            <RotateCcw size={12} /> {t("شروع دوباره (پاک کردن دیده‌شده و تمرین‌شده)", "Start over (clear watched and practised)")}
          </button>
        </div>
        {card ? (
          <div className="rv-sim-meta small">
            <div>
              {t("کارت", "Card")} <span className="mono">{card.id}</span> ·{" "}
              <span dir="ltr" className="mono">
                {formatTimecode(card.startMs)} – {formatTimecode(card.endMs)}
              </span>
            </div>
            <div className={source.kind === "clip" ? "ok-text" : source.kind ? "warn-text" : "muted"}>
              {source.kind === "clip"
                ? t("پخش از کلیپ بریده‌شده (همان چیزی که در بسته می‌رود)", "Playing the cut clip (what goes into the pack)")
                : source.kind === "film"
                  ? t("کلیپ این کارت هنوز بریده نشده یا قدیمی است؛ از خود فیلم پخش می‌شود", "This card's clip is not cut or out of date; playing from the film")
                  : censored
                    ? t(
                        "این کارت سانسور دارد؛ تا کلیپش دوباره بریده نشود پخش نمی‌شود (از خود فیلم پخش نمی‌کنیم چون صحنهٔ سانسورشده در آن هست). «برش همهٔ کارت‌ها» را بزنید.",
                        "This card is censored; it does not play until its clip is cut again (the film itself still has the censored scene). Run «Cut all cards».",
                      )
                    : t("نه کلیپ و نه فیلم؛ فقط متن دیده می‌شود", "No clip or film; text only")}
            </div>
            {hiddenTabs.length ? (
              <div className="muted">
                {t("تب‌های پنهان در اپ (خالی‌اند):", "Hidden in the app (empty):")} {hiddenTabs.join("، ")}
              </div>
            ) : null}
            <div className="rv-sim-jump">
              {draft.cards.map((item) => (
                <button key={item.id} className={`rv-pick${item.id === card.id ? " is-on" : ""}`} onClick={() => go(item.id)}>
                  {item.id.replace("c-", "")}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Film page                                                           */
/* ------------------------------------------------------------------ */

function FilmScreen({
  draft,
  progress,
  locked,
  filmMs,
  onOpen,
}: {
  draft: ReeviewDraft;
  progress: Progress;
  locked: (index: number) => boolean;
  filmMs?: number;
  onOpen: (cardId: string) => void;
}): React.ReactElement {
  const { t } = useLang();
  const minutes = Math.max(1, Math.round((filmMs ?? draft.subtitle.lastCueEndMs) / 60_000));
  const words = new Set(draft.cards.flatMap((card) => card.vocabulary.map((word) => word.lexemeId))).size;
  const kind = draft.work.kind === "animation" ? t("انیمیشن", "Animation") : draft.work.kind === "series" ? t("سریال", "Series") : t("فیلم", "Movie");
  const target = draft.cards.find((card) => !progress.watched.has(card.id)) ?? draft.cards[0];
  const started = progress.watched.size > 0;
  return (
    <div className="rvp-scroll">
      <header className="rvp-film-head">
        <div className="rvp-cover" aria-hidden="true">
          <Film size={30} />
        </div>
        <strong className="rvp-film-title">{draft.title.fa}</strong>
        <span className="rvp-muted" dir="ltr">
          {draft.work.originalTitle}
          {draft.work.year ? ` · ${draft.work.year}` : ""}
        </span>
        <span className="rvp-muted">{kind}</span>
        <button className="rvp-primary" onClick={() => onOpen(target.id)}>
          <Play size={14} /> {started ? t("ادامه", "Continue") : t("شروع", "Start")}
        </button>
      </header>
      <div className="rvp-facts">
        <span>
          <small>{t("سطح", "Level")}</small>
          <strong>{draft.level}</strong>
        </span>
        <span>
          <small>{t("زبان", "Language")}</small>
          <strong>{draft.targetLanguage.toUpperCase()}</strong>
        </span>
        <span>
          <small>{t("صحنه‌ها", "Scenes")}</small>
          <strong>{faNum(draft.cards.length)}</strong>
        </span>
        <span>
          <small>{t("مدت", "Length")}</small>
          <strong>{faNum(minutes)}</strong>
        </span>
        <span>
          <small>{t("لغت", "Words")}</small>
          <strong>{faNum(words)}</strong>
        </span>
      </div>
      <div className="rvp-section-title">{t("داستان فیلم", "About the film")}</div>
      <p className="rvp-summary">{draft.summaryFa}</p>
      <div className="rvp-section-title">{t("صحنه‌ها", "Scenes")}</div>
      <div className="rvp-scenes">
        {draft.cards.map((card, index) => {
          const isLocked = locked(index);
          const watched = progress.watched.has(card.id);
          const practiced = progress.practiced.has(card.id);
          const seconds = Math.round((card.endMs - card.startMs) / 1000);
          return (
            <button key={card.id} className={`rvp-scene${isLocked ? " is-locked" : ""}`} onClick={() => onOpen(card.id)}>
              <span className={`rvp-scene-num${watched ? " is-done" : ""}`}>{isLocked ? <Lock size={13} /> : faNum(index + 1)}</span>
              <span className="rvp-scene-text">
                <strong>{card.titleFa}</strong>
                <small>
                  {faNum(seconds)} {t("ثانیه", "s")}
                  {watched ? ` · ${t("دیده‌شده", "watched")}` : ""}
                  {practiced ? ` · ${t("تمرین‌شده", "practised")}` : ""}
                </small>
              </span>
              {practiced ? <Star size={15} className="rvp-star" aria-label={t("تمرین‌شده", "practised")} /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LockedScreen({ onBack }: { onBack: () => void }): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="rvp-scroll">
      <div className="rvp-topbar">
        <button className="rvp-icon" onClick={onBack} aria-label={t("بازگشت", "Back")}>
          <ChevronLeft size={20} style={{ transform: "scaleX(-1)" }} />
        </button>
      </div>
      <div className="rvp-locked">
        <Lock size={28} />
        <strong>{t("فیلم پریمیوم", "Premium film")}</strong>
        <p>{t("همهٔ صحنه‌های این فیلم با اشتراک پریمیوم باز می‌شوند.", "Every scene of this film unlocks with Premium.")}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

function SceneScreen({
  draft,
  card,
  number,
  total,
  source,
  subtitles,
  setSubtitles,
  onBack,
  onNext,
  onWatched,
  onPracticed,
}: {
  draft: ReeviewDraft;
  card: ReeviewCard;
  number: number;
  total: number;
  source: Source;
  subtitles: Subtitles;
  setSubtitles: (value: Subtitles) => void;
  onBack: () => void;
  onNext: (() => void) | null;
  onWatched: () => void;
  onPracticed: (complete: boolean) => void;
}): React.ReactElement {
  const { t } = useLang();
  const video = useRef<HTMLVideoElement | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stopAt = useRef<number | null>(null);
  const watched = useRef(false);
  const onWatchedRef = useRef(onWatched);
  onWatchedRef.current = onWatched;
  const sceneMs = Math.max(1, card.endMs - card.startMs);
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [repeat, setRepeat] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sentence, setSentence] = useState<string | null>(null);
  const [focusLine, setFocusLine] = useState<string | null>(null);
  const [showFa, setShowFa] = useState(true);
  const [sheetWord, setSheetWord] = useState<Word | null>(null);
  const speakers = useMemo(() => new Map(draft.speakers.map((speaker) => [speaker.id, speaker])), [draft.speakers]);
  const words = useMemo(() => new Map(card.vocabulary.map((word) => [word.lexemeId, word])), [card.vocabulary]);
  /** Absolute film time → time in the source (seconds). */
  const toSource = useCallback((absMs: number): number => Math.max(0, (source.baseMs + absMs - card.startMs) / 1000), [source.baseMs, card.startMs]);

  const tabs = useMemo((): Tab[] => {
    const list: Tab[] = ["lines", "tokens"];
    if (card.vocabulary.length) list.push("vocabulary");
    if (card.grammar.length) list.push("grammar");
    if (card.sentences.length) list.push("sentences");
    if (card.notes.length) list.push("notes");
    if (card.questions.length) list.push("practice");
    return list;
  }, [card]);
  const [tab, setTab] = useState<Tab>("lines");
  const shownTab = tabs.includes(tab) ? tab : "lines";
  const labels: Record<Tab, string> = {
    lines: t("جمله‌ها", "Sentences"),
    tokens: t("کلمه‌به‌کلمه", "Word by word"),
    vocabulary: t("واژگان", "Vocabulary"),
    grammar: t("گرامر", "Grammar"),
    sentences: t("جمله‌ها و اصطلاحات", "Sentences & expressions"),
    notes: t("نکته‌ها", "Notes"),
    practice: t("تمرین", "Practice"),
  };

  const seekScene = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(sceneMs, ms));
      setPos(clamped);
      if (video.current) video.current.currentTime = (source.baseMs + clamped) / 1000;
    },
    [sceneMs, source.baseMs],
  );

  const stopSentence = useCallback(() => {
    stopAt.current = null;
    audio.current?.pause();
    setSentence(null);
  }, []);

  const playVideo = useCallback(() => {
    const element = video.current;
    if (!element || !source.url) return;
    stopSentence();
    if (pos >= sceneMs - 50) seekScene(0);
    element.playbackRate = speed;
    void element.play().catch(() => setFailed(true));
  }, [source.url, stopSentence, pos, sceneMs, seekScene, speed]);

  const toggleVideo = (): void => {
    if (video.current && !video.current.paused) video.current.pause();
    else playVideo();
  };

  // The scene clock: the film plays only between the card's times; repeat starts the scene again.
  useEffect(() => {
    let frame = 0;
    const tick = (): void => {
      const element = video.current;
      if (element && !element.paused) {
        let rel = element.currentTime * 1000 - source.baseMs;
        if (rel >= sceneMs) {
          if (repeat) {
            element.currentTime = source.baseMs / 1000;
            rel = 0;
          } else {
            element.pause();
            rel = sceneMs;
          }
        }
        setPos(Math.max(0, rel));
        // Watched at 90 % of the scene (or its end), once per visit.
        if (!watched.current && rel * 10 >= sceneMs * 9) {
          watched.current = true;
          onWatchedRef.current();
        }
      }
      const sound = audio.current;
      if (sound && stopAt.current !== null && sound.currentTime >= stopAt.current) {
        sound.pause();
        stopAt.current = null;
        setSentence(null);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [source.baseMs, sceneMs, repeat]);

  // One sentence at a time, never with the picture.
  const hear = useCallback(
    (line: ReeviewLine, rate = 1) => {
      const sound = audio.current;
      if (!sound || !source.url) return;
      video.current?.pause();
      sound.playbackRate = rate;
      sound.currentTime = toSource(line.startMs);
      stopAt.current = toSource(line.endMs);
      setSentence(line.id);
      void sound.play().catch(() => setSentence(null));
    },
    [source.url, toSource],
  );
  const toggle = (line: ReeviewLine): void => (sentence === line.id ? stopSentence() : hear(line));

  const practising = shownTab === "practice";
  useEffect(() => {
    if (practising) {
      video.current?.pause();
      stopSentence();
    }
  }, [practising, stopSentence]);

  const lineAt = (rel: number): ReeviewLine | undefined => card.lines.find((line) => rel >= line.startMs - card.startMs && rel < line.endMs - card.startMs);
  const subtitleLine = subtitles !== SUBTITLE_OFF && !failed ? lineAt(pos) : undefined;
  const highlighted = sentence ?? (playing ? lineAt(pos)?.id : undefined) ?? focusLine;
  const lineOf = (lexemeId: string): ReeviewLine | undefined => card.lines.find((line) => line.tokens.some((token) => token.lexemeId === lexemeId));
  const chips = (ids: readonly (string | undefined)[]): React.ReactNode => {
    const linked = ids
      .map((id) => card.lines.findIndex((line) => line.id === id))
      .filter((value, position, list) => value >= 0 && list.indexOf(value) === position);
    if (!linked.length) return null;
    return (
      <div className="rvp-chips">
        {linked.map((lineIndex) => {
          const line = card.lines[lineIndex];
          const on = sentence === line.id;
          return (
            <button
              key={line.id}
              className={`rvp-chip${on ? " is-playing" : ""}`}
              disabled={!source.url}
              onClick={() => {
                setFocusLine(line.id);
                hear(line);
              }}
            >
              {on ? <Volume2 size={13} /> : <Play size={12} />} {t(`جملهٔ ${faNum(lineIndex + 1)}`, `Sentence ${lineIndex + 1}`)}
            </button>
          );
        })}
      </div>
    );
  };
  const hearButton = (line: ReeviewLine | undefined): React.ReactNode =>
    line ? (
      <button
        className={`rvp-round${sentence === line.id ? " is-playing" : ""}`}
        disabled={!source.url}
        onClick={() => toggle(line)}
        title={sentence === line.id ? t("توقف صدا", "Stop audio") : t("شنیدن جمله", "Hear the sentence")}
        aria-label={sentence === line.id ? t("توقف صدا", "Stop audio") : t("شنیدن جمله", "Hear the sentence")}
      >
        {sentence === line.id ? <Pause size={16} /> : <Volume2 size={16} />}
      </button>
    ) : null;
  const subtitleLabel =
    subtitles === SUBTITLE_BOTH
      ? t("زیرنویس: هر دو", "Subtitles: both")
      : subtitles === SUBTITLE_FILM
        ? t("زیرنویس: فقط زبان فیلم", "Subtitles: film only")
        : t("زیرنویس: خاموش", "Subtitles: off");
  const speedText = speed === 0.75 ? t("۰٫۷۵×", "0.75×") : speed === 1.25 ? t("۱٫۲۵×", "1.25×") : t("۱×", "1×");

  return (
    <div className="rvp-scene-screen">
      <div className="rvp-topbar">
        <button className="rvp-icon" onClick={onBack} aria-label={t("بازگشت", "Back")} title={t("بازگشت", "Back")}>
          <ChevronLeft size={20} style={{ transform: "scaleX(-1)" }} />
        </button>
        <span className="rvp-topbar-title">{draft.title.fa}</span>
        {onNext ? (
          <button className="rvp-icon" onClick={onNext} aria-label={t("صحنهٔ بعد", "Next scene")} title={t("صحنهٔ بعد", "Next scene")}>
            <SkipForward size={18} style={{ transform: "scaleX(-1)" }} />
          </button>
        ) : (
          <span className="rvp-icon-space" />
        )}
      </div>
      {source.url ? <audio ref={audio} src={source.url} preload="metadata" onPause={() => stopAt.current === null && setSentence(null)} /> : null}

      {practising ? (
        <div className="rvp-scroll">
          <div className="rvp-pills rv-sim-tabs">
            {tabs.map((key) => (
              <button key={key} className={`rvp-pill${shownTab === key ? " is-on" : ""}`} onClick={() => setTab(key)}>
                {labels[key]}
              </button>
            ))}
          </div>
          <PracticeSession
            questions={card.questions}
            lines={card.lines}
            hear={source.url ? hear : null}
            onFinished={(_correct, count) => onPracticed(count === card.questions.length)}
            onNext={onNext}
            onBack={() => setTab("lines")}
          />
        </div>
      ) : (
        <div className="rvp-scroll">
          <section className="rvp-video-card">
            <div className="rvp-video" onClick={toggleVideo} role="button" aria-label={t("پخش یا مکث", "Play or pause")}>
              {source.url ? (
                <video
                  ref={video}
                  src={source.url}
                  preload="metadata"
                  playsInline
                  onLoadedMetadata={() => {
                    if (video.current) video.current.currentTime = source.baseMs / 1000;
                  }}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onError={() => setFailed(true)}
                />
              ) : null}
              {!source.url || failed ? (
                <span className="rvp-video-note">
                  {source.url
                    ? t(
                        "این ویدئو اینجا پخش نشد. صدای جمله‌ها را از تب «جمله‌ها» بشنو.",
                        "This video can't play here. Hear the sentences in the Sentences tab.",
                      )
                    : t("نه کلیپ هست نه فیلم؛ فقط متن", "No clip or film; text only")}
                </span>
              ) : !playing ? (
                <span className="rvp-video-play">
                  <Play size={24} />
                </span>
              ) : null}
              {subtitleLine ? (
                <span className="rvp-subtitle">
                  <span dir="ltr">{subtitleLine.text}</span>
                  {subtitles === SUBTITLE_BOTH && subtitleLine.translationFa ? <small>{subtitleLine.translationFa}</small> : null}
                </span>
              ) : null}
            </div>
            <div className="rvp-video-title">
              <strong>{card.titleFa}</strong>
              <small>
                {draft.title.fa} · {t(`صحنهٔ ${faNum(number)} از ${faNum(total)}`, `Scene ${number} of ${total}`)}
              </small>
            </div>
            <SeekBar positionMs={pos} durationMs={sceneMs} marks={card.lines.map((line) => line.startMs - card.startMs)} onSeek={seekScene} />
            <div className="rvp-times" dir="ltr">
              <span>{clock(pos)}</span>
              <span>{clock(sceneMs)}</span>
            </div>
            <div className="rvp-controls" dir="ltr">
              <button
                className={`rvp-ctl${subtitles !== SUBTITLE_OFF ? " is-on" : ""}`}
                onClick={() => setSubtitles(((subtitles + 1) % 3) as Subtitles)}
                title={subtitleLabel}
                aria-label={subtitleLabel}
              >
                {subtitles === SUBTITLE_BOTH ? <Languages size={17} /> : subtitles === SUBTITLE_FILM ? <Captions size={17} /> : <CaptionsOff size={17} />}
              </button>
              <button
                className="rvp-ctl"
                onClick={() => seekScene(pos - 5000)}
                title={t("۵ ثانیه عقب", "Back 5 seconds")}
                aria-label={t("۵ ثانیه عقب", "Back 5 seconds")}
                disabled={!source.url}
              >
                <RotateCcw size={17} />
                <small>5</small>
              </button>
              <button
                className="rvp-ctl is-main"
                onClick={toggleVideo}
                title={t("پخش یا مکث", "Play or pause")}
                aria-label={t("پخش یا مکث", "Play or pause")}
                disabled={!source.url}
              >
                {playing ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <button
                className={`rvp-ctl${repeat ? " is-on" : ""}`}
                onClick={() => setRepeat(!repeat)}
                title={t("تکرار صحنه", "Repeat scene")}
                aria-label={t("تکرار صحنه", "Repeat scene")}
              >
                <Repeat size={17} />
              </button>
              <button
                className={`rvp-ctl rvp-speed${speed !== 1 ? " is-on" : ""}`}
                onClick={() => {
                  const value = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
                  setSpeed(value);
                  if (video.current) video.current.playbackRate = value;
                }}
                title={t(`سرعت پخش ${speedText}`, `Playback speed ${speedText}`)}
              >
                {speedText}
              </button>
            </div>
          </section>

          {card.contextFa ? <p className="rvp-context">{card.contextFa}</p> : null}
          <div className="rvp-pills rv-sim-tabs">
            {tabs.map((key) => (
              <button key={key} className={`rvp-pill${shownTab === key ? " is-on" : ""}`} onClick={() => setTab(key)}>
                {labels[key]}
              </button>
            ))}
          </div>

          {shownTab === "lines" ? (
            <>
              <div className="rvp-tools">
                <span>{t("روی هر جمله بزن تا صدایش را بشنوی.", "Tap a sentence to hear it.")}</span>
                <button className="rvp-text-btn" onClick={() => setShowFa(!showFa)}>
                  {showFa ? t("پنهان کردن ترجمه", "Hide translation") : t("نمایش ترجمه", "Show translation")}
                </button>
              </div>
              {card.lines.map((line, lineIndex) => {
                const name = speakerName(speakers.get(line.speakerId), line.speakerId);
                return (
                  <div key={line.id} className={`rvp-line${highlighted === line.id ? " is-on" : ""}`}>
                    <button
                      className="rvp-line-main rv-sim-line"
                      disabled={!source.url}
                      onClick={() => toggle(line)}
                      aria-label={t(
                        `جملهٔ ${faNum(lineIndex + 1)} از ${faNum(card.lines.length)}، ${name}: ${line.text}`,
                        `Sentence ${lineIndex + 1} of ${card.lines.length}, ${name}: ${line.text}`,
                      )}
                    >
                      <span className="rvp-speaker">
                        {sentence === line.id ? <Volume2 size={13} /> : null} {name}
                      </span>
                      <span className="rvp-foreign" dir="ltr">
                        {line.text}
                      </span>
                      {showFa && line.translationFa ? <span className="rvp-fa">{line.translationFa}</span> : null}
                      {line.noteFa ? (
                        <span className="rvp-note">
                          <Lightbulb size={14} /> {line.noteFa}
                        </span>
                      ) : null}
                    </button>
                    <span className="rvp-line-side">
                      <button
                        className="rvp-icon"
                        disabled={!source.url}
                        onClick={() => hear(line)}
                        title={t("تکرار جمله", "Repeat sentence")}
                        aria-label={t("تکرار جمله", "Repeat sentence")}
                      >
                        <Repeat size={16} />
                      </button>
                      <button className="rvp-slow" disabled={!source.url} onClick={() => hear(line, 0.75)} title={t("پخش آهسته", "Play slowly")}>
                        {t("آهسته", "Slow")}
                      </button>
                    </span>
                  </div>
                );
              })}
            </>
          ) : shownTab === "tokens" ? (
            card.lines.map((line, lineIndex) => (
              <div key={line.id} className={`rvp-panel rvp-token-line${highlighted === line.id ? " is-on" : ""}`}>
                <div className="rvp-token-head">
                  <span className="rvp-speaker">
                    {faNum(lineIndex + 1)} · {speakerName(speakers.get(line.speakerId), line.speakerId)}
                  </span>
                  {hearButton(line)}
                </div>
                <div className="rvp-tokens" dir="ltr">
                  {line.tokens.map((token, tokenIndex) => {
                    const word = token.lexemeId ? words.get(token.lexemeId) : undefined;
                    return (
                      <button key={tokenIndex} className={`rvp-token${word ? " is-word" : ""}`} disabled={!word} onClick={() => word && setSheetWord(word)}>
                        <span>{token.surface}</span>
                        {token.translationFa ? <small dir="rtl">{token.translationFa}</small> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          ) : shownTab === "vocabulary" ? (
            card.vocabulary.map((word) => (
              <div key={word.lexemeId} className="rvp-panel">
                <WordBody word={word} />
                <div className="rvp-footer">{hearButton(lineOf(word.lexemeId))}</div>
              </div>
            ))
          ) : shownTab === "grammar" ? (
            <>
              {card.grammar.map((item) => (
                <div key={item.id} className="rvp-panel">
                  <span className="rvp-kind">{item.tagFa}</span>
                  <strong className="rvp-title">{item.titleFa}</strong>
                  <p className="rvp-body">{item.bodyFa}</p>
                  {item.example?.text ? <Example text={item.example.text} fa={item.example.translationFa} /> : null}
                  {(item.tables ?? []).map((table, tableIndex) => (
                    <SongPhoneTable key={tableIndex} table={table} />
                  ))}
                  {item.takeawayFa ? <div className="ph-takeaway">💡 {item.takeawayFa}</div> : null}
                  {chips(item.lineIds ?? [])}
                </div>
              ))}
            </>
          ) : shownTab === "sentences" ? (
            <>
              {card.sentences.map((item) => (
                <div key={item.id} className="rvp-panel">
                  <span className="rvp-kind">{t(SENTENCE_KIND_LABELS[item.kind].fa, SENTENCE_KIND_LABELS[item.kind].en)}</span>
                  <strong className="rvp-title" dir="ltr">
                    {item.text}
                  </strong>
                  <span>{item.translationFa}</span>
                  {item.literalFa ? <span className="rvp-muted">{t("تحت‌اللفظی:", "Literally:")} {item.literalFa}</span> : null}
                  {item.contextFa ? <span className="rvp-muted">{item.contextFa}</span> : null}
                  {chips([item.lineId])}
                </div>
              ))}
            </>
          ) : (
            <>
              {card.notes.map((note) => (
                <div key={note.id} className="rvp-panel">
                  <span className="rvp-kind">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</span>
                  <strong className="rvp-title">{note.titleFa}</strong>
                  <p className="rvp-body">{note.bodyFa}</p>
                  {chips(note.lineIds ?? [])}
                </div>
              ))}
            </>
          )}

          {onNext ? (
            <button className="rvp-next" onClick={onNext}>
              {t("صحنهٔ بعد", "Next scene")} <ChevronLeft size={16} />
            </button>
          ) : null}
        </div>
      )}

      {sheetWord ? (
        <div className="ph-line-sheet-scrim" onClick={() => setSheetWord(null)}>
          <div className="ph-line-sheet rvp-sheet" role="dialog" onClick={(event) => event.stopPropagation()}>
            <div className="ph-line-sheet-handle" />
            <div className="ph-line-sheet-head">
              <strong>{t("واژه", "Word")}</strong>
              <button type="button" className="ph-line-sheet-x" onClick={() => setSheetWord(null)} aria-label={t("بستن", "Close")}>
                ×
              </button>
            </div>
            <div className="ph-line-sheet-body">
              <WordBody word={sheetWord} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A word card as `WordLearningContent` shows it: lemma, reading, meaning, related words, example and tables. */
function WordBody({ word }: { word: Word }): React.ReactElement {
  const { t } = useLang();
  const grammar = [
    word.partFa,
    word.genderFa,
    word.article ? `${t("حرف تعریف", "article")}: ${word.article}` : "",
    word.plural ? `${t("جمع", "plural")}: ${word.plural}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="rvp-word">
      <div className="ph-card-head" dir="ltr">
        <strong className="rvp-title">{word.lemma}</strong>
        {word.ipa ? <span className="ph-ipa">/{word.ipa.replace(/^\/|\/$/g, "")}/</span> : null}
      </div>
      {word.faReading ? <div className="ph-reading">{word.faReading}</div> : null}
      <div>
        {word.translationFa}
        {grammar ? <span className="rvp-muted"> · {grammar}</span> : null}
      </div>
      <RelatedChips label={t("مترادف", "Synonyms")} kind="synonyms" items={word.synonyms} />
      <RelatedChips label={t("متضاد", "Antonyms")} kind="antonyms" items={word.antonyms} />
      {word.example?.text ? <Example text={word.example.text} fa={word.example.translationFa} /> : null}
      {(word.tables ?? []).map((table, index) => (
        <SongPhoneTable key={index} table={table} />
      ))}
    </div>
  );
}

/** Android's seek bar: left to right, a tick at the start of every sentence, tap or drag to seek. */
function SeekBar({
  positionMs,
  durationMs,
  marks,
  onSeek,
}: {
  positionMs: number;
  durationMs: number;
  marks: number[];
  onSeek: (ms: number) => void;
}): React.ReactElement {
  const { t } = useLang();
  const bar = useRef<HTMLDivElement | null>(null);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const fraction = dragAt ?? Math.min(1, Math.max(0, positionMs / durationMs));
  const at = (clientX: number): number => {
    const rect = bar.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };
  return (
    <div
      ref={bar}
      className="rvp-seek"
      dir="ltr"
      role="slider"
      aria-label={t("نوار پیشرفت صحنه", "Scene progress")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      onPointerDown={(event) => {
        (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
        setDragAt(at(event.clientX));
      }}
      onPointerMove={(event) => dragAt !== null && setDragAt(at(event.clientX))}
      onPointerUp={(event) => {
        onSeek(at(event.clientX) * durationMs);
        setDragAt(null);
      }}
      onPointerCancel={() => setDragAt(null)}
    >
      <span className="rvp-seek-track" />
      <span className="rvp-seek-fill" style={{ width: `${fraction * 100}%` }} />
      {marks.map((mark, index) => (
        <span
          key={index}
          className={`rvp-seek-mark${mark / durationMs <= fraction ? " is-past" : ""}`}
          style={{ left: `${Math.min(100, Math.max(0, (mark / durationMs) * 100))}%` }}
        />
      ))}
      <span className="rvp-seek-thumb" style={{ left: `${fraction * 100}%` }} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Practice                                                            */
/* ------------------------------------------------------------------ */

function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^\p{L}\p{N}' ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** One question after another, the score at the end (Android `LessonPracticeSession`). */
function PracticeSession({
  questions,
  lines,
  hear,
  onFinished,
  onNext,
  onBack,
}: {
  questions: Question[];
  lines: ReeviewLine[];
  hear: ((line: ReeviewLine, rate?: number) => void) | null;
  onFinished: (correct: number, total: number) => void;
  onNext: (() => void) | null;
  onBack: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const [round, setRound] = useState(0);
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [answered, setAnswered] = useState<boolean | null>(null);
  const done = index >= questions.length;
  const question = questions[index];
  const line = question?.lineId ? lines.find((item) => item.id === question.lineId) : undefined;

  if (done) {
    return (
      <div className="rvp-panel rvp-result">
        <CheckCircle2 size={26} />
        <strong>{t(`نتیجهٔ این صحنه: ${faNum(correct)} از ${faNum(questions.length)}`, `This scene: ${correct} of ${questions.length}`)}</strong>
        <button
          className="rvp-outline"
          onClick={() => {
            setRound(round + 1);
            setIndex(0);
            setCorrect(0);
            setAnswered(null);
          }}
        >
          {t("تمرین دوباره", "Practise again")}
        </button>
        {onNext ? (
          <button className="rvp-primary" onClick={onNext}>
            {t("صحنهٔ بعد", "Next scene")}
          </button>
        ) : null}
        <button className="rvp-text-btn" onClick={onBack}>
          {t("برگشت به جمله‌ها", "Back to sentences")}
        </button>
      </div>
    );
  }

  return (
    <div className="rvp-panel rvp-q rv-q">
      <div className="rvp-q-head">
        <span className="rvp-kind">{question.skillFa}</span>
        <span className="rvp-muted">
          {faNum(index + 1)} / {faNum(questions.length)}
        </span>
        {line && hear ? (
          <button className="rvp-round" onClick={() => hear(line)} title={t("شنیدن جمله", "Hear the sentence")}>
            <Volume2 size={15} />
          </button>
        ) : null}
      </div>
      <strong className="rvp-q-prompt">{question.promptFa}</strong>
      <QuestionBody
        key={`${round}:${question.id}`}
        question={question}
        onAnswer={(ok) => {
          setAnswered(ok);
          if (ok) setCorrect((value) => value + 1);
        }}
      />
      {answered !== null ? (
        <>
          <p className={`rvp-q-verdict${answered ? " is-right" : " is-wrong"}`}>{answered ? t("درست است!", "Correct!") : t("درست نبود.", "Not quite.")}</p>
          {question.explanationFa ? <p className="rvp-body">{question.explanationFa}</p> : null}
          <button
            className="rvp-primary"
            onClick={() => {
              const nextIndex = index + 1;
              setIndex(nextIndex);
              setAnswered(null);
              if (nextIndex >= questions.length) onFinished(correct, questions.length);
            }}
          >
            {index + 1 < questions.length ? t("سؤال بعد", "Next question") : t("دیدن نتیجه", "See the result")}
          </button>
        </>
      ) : null}
    </div>
  );
}

function QuestionBody({ question, onAnswer }: { question: Question; onAnswer: (ok: boolean) => void }): React.ReactElement {
  const { t } = useLang();
  const [picked, setPicked] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [left, setLeft] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const finish = (ok: boolean): void => {
    setChecked(true);
    onAnswer(ok);
  };

  if (question.type === "choice")
    return (
      <div className="rvp-options">
        {question.options.map((option) => (
          <button
            key={option.id}
            className={`ph-option${picked && option.id === question.correctId ? " is-correct" : ""}${picked === option.id && option.id !== question.correctId ? " is-wrong" : ""}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(option.id);
              finish(option.id === question.correctId);
            }}
            dir="auto"
          >
            {option.fa}
          </button>
        ))}
      </div>
    );

  if (question.type === "order") {
    const shown = question.presentationOrder ?? question.chunks.map((chunk) => chunk.id);
    const text = (id: string): string => question.chunks.find((chunk) => chunk.id === id)?.text ?? id;
    const right = question.chunks.map((chunk) => chunk.id).join(" ") === order.join(" ");
    return (
      <div className="rvp-order">
        <div className={`rvp-answer${checked ? (right ? " is-right" : " is-wrong") : ""}`} dir="ltr">
          {order.length === 0 ? <span className="rvp-muted">{t("تکه‌ها را به ترتیب بزن", "Tap the pieces in order")}</span> : null}
          {order.map((id) => (
            <button key={id} className="rvp-token" disabled={checked} onClick={() => setOrder(order.filter((item) => item !== id))}>
              {text(id)}
            </button>
          ))}
        </div>
        <div className="rvp-tokens" dir="ltr">
          {shown
            .filter((id) => !order.includes(id))
            .map((id) => (
              <button key={id} className="rvp-token" disabled={checked} onClick={() => setOrder([...order, id])}>
                {text(id)}
              </button>
            ))}
        </div>
        {checked && !right ? (
          <p className="rvp-muted" dir="ltr">
            {question.chunks.map((chunk) => chunk.text).join(" ")}
          </p>
        ) : null}
        {!checked ? (
          <button className="rvp-outline" disabled={order.length !== question.chunks.length} onClick={() => finish(right)}>
            {t("بررسی", "Check")}
          </button>
        ) : null}
      </div>
    );
  }

  if (question.type === "typing") {
    const ok = question.accepted.some((answer) => normalizeAnswer(answer) === normalizeAnswer(typed));
    return (
      <div className="rvp-typing">
        <p className="rvp-foreign" dir="ltr">
          {question.context}
        </p>
        <input
          className="rvp-input"
          dir="ltr"
          value={typed}
          disabled={checked}
          data-native-undo=""
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && typed.trim() && !checked && finish(ok)}
          placeholder={t("جواب را بنویس", "Type the answer")}
        />
        {checked && !ok ? (
          <p className="rvp-muted" dir="ltr">
            {question.accepted.join(" / ")}
          </p>
        ) : null}
        {!checked ? (
          <button className="rvp-outline" disabled={!typed.trim()} onClick={() => finish(ok)}>
            {t("بررسی", "Check")}
          </button>
        ) : null}
      </div>
    );
  }

  // A film quiz has no speaking question (reeview.schema.json); the song type allows it since 1.0.61.
  if (question.type === "speak") return <p className="rvp-muted">{question.text}</p>;
  const meanings = question.meaningOrder ?? question.pairs.map((pair) => pair.id);
  const allPaired = Object.keys(pairs).length === question.pairs.length;
  const ok = question.pairs.every((pair) => pairs[pair.id] === pair.id);
  return (
    <div className="rvp-match">
      <div className="rvp-match-col" dir="ltr">
        {question.pairs.map((pair) => (
          <button
            key={pair.id}
            className={`rvp-token${left === pair.id ? " is-word" : ""}${checked ? (pairs[pair.id] === pair.id ? " is-right" : " is-wrong") : ""}`}
            disabled={checked}
            onClick={() => setLeft(pair.id)}
          >
            {pair.text}
            {pairs[pair.id] ? <small dir="rtl">{question.pairs.find((item) => item.id === pairs[pair.id])?.fa}</small> : null}
          </button>
        ))}
      </div>
      <div className="rvp-match-col">
        {meanings.map((id) => {
          const pair = question.pairs.find((item) => item.id === id);
          const used = Object.values(pairs).includes(id);
          return (
            <button
              key={id}
              className="rvp-token"
              disabled={checked || used || left === null}
              onClick={() => {
                if (left === null) return;
                setPairs({ ...pairs, [left]: id });
                setLeft(null);
              }}
            >
              {pair?.fa}
            </button>
          );
        })}
      </div>
      {!checked ? (
        <div className="rvp-match-actions">
          <button className="rvp-text-btn" onClick={() => setPairs({})} disabled={!Object.keys(pairs).length}>
            {t("از نو", "Reset")}
          </button>
          <button className="rvp-outline" disabled={!allPaired} onClick={() => finish(ok)}>
            {t("بررسی", "Check")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
