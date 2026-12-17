import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  DraftContent,
  LearningTable,
  ProjectContent,
  RelatedWord,
  ProjectDetail,
  ReetalkDraft,
  ReetalkQuestion,
  ReetalkTable,
  ReetalkTableCell,
} from "@shared/types";
import {
  activeIndexAt,
  isBlockingProblem,
  problemLabel,
  revealedCountAt,
  type ResolvedTiming,
} from "@shared/timing";
import { api } from "../api";
import { useLang } from "../i18n";
import { languageName } from "../lineLanguage";
import { alternateLineLanguage, NOTE_KIND_LABELS, SENTENCE_KIND_LABELS } from "@shared/types";
import { lineSheet, lineSheetIndex, type LineSheetTab } from "@shared/lineLearning";
import { boldLexemes, isBoldToken } from "@shared/highlights";
import { resolveStoryTimings, storyTimingLines } from "@shared/storyTiming";
import { songLexemes, storySegments } from "@shared/storyWords";
import { formatMs } from "../format";
import { Badge, Button, Toggle } from "./ui";
import { SimSyncPanel, useSimSync, type SimSync, type SyncLine } from "./SimSyncPanel";
import { PracticeSim } from "./PracticeSim";

/** The sync editor beside the phone (1.0.43): the live timings plus where to draw the panel. */
interface SimEditor {
  sync: SimSync;
  /** The panel's place in the side column; null while the editor is closed. */
  host: HTMLElement | null;
}

const EDITOR_KEY = "reedance.simulator.syncEditor";

/* ================================================================== */
/* Shared: palette, player, readiness                                  */
/* ================================================================== */

/** Android `DialoguePalette` tones: paper, ink, accent, onAccent, alt (light / dark). */
const PAPERS = [
  { id: "system", fa: "سیستم", en: "System", light: ["#fbfcff", "#1a1c20", "#3d5f93", "#ffffff", "#4f6354"], dark: ["#17191d", "#e8ebf1", "#b8cbfa", "#21304f", "#b5d8ca"] },
  { id: "sepia", fa: "کاهی", en: "Sepia", light: ["#f7ebd4", "#302219", "#784617", "#fff5e8", "#615325"], dark: ["#241c14", "#ffebd5", "#f3be81", "#412808", "#d9c394"] },
  { id: "blue", fa: "آبی", en: "Blue", light: ["#e5f1f6", "#182d3a", "#225a79", "#f0faff", "#22625b"], dark: ["#14242d", "#e2f4ff", "#9cd2f7", "#113247", "#a9d9d1"] },
  { id: "peach", fa: "هلویی", en: "Peach", light: ["#ffe7dc", "#3e231f", "#973e30", "#fff5f1", "#785014"], dark: ["#33211d", "#ffebe1", "#ffaf97", "#47221c", "#ffcc85"] },
  { id: "mint", fa: "نعنایی", en: "Mint", light: ["#e2f7e9", "#17332b", "#17664b", "#f3fff8", "#4b612b"], dark: ["#142d27", "#defff1", "#87e2ba", "#153a2c", "#c7e892"] },
  { id: "lavender", fa: "یاسی", en: "Lavender", light: ["#f2e7fc", "#302347", "#65449b", "#fff7ff", "#8a3f70"], dark: ["#2b203b", "#f6ebff", "#d7baff", "#39234e", "#f4b4d8"] },
] as const;

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
function mix(a: string, b: string, amount: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const channel = (x: number, y: number) => Math.round(x + (y - x) * amount);
  return `rgb(${channel(r1, r2)}, ${channel(g1, g2)}, ${channel(b1, b2)})`;
}

/** The Android chat wallpaper motif (DialogueWallpaper.kt), tiled as an SVG pattern. */
const WALLPAPER_PATH =
  "M12,29 C5,23 9,12 18,12 H32 C43,12 46,28 35,32 H25 L17,38 V32 Z M19,22 H32 M72,12 C84,2 94,19 85,26 C77,32 68,21 75,16 C80,13 84,17 81,20 " +
  "M122,33 Q122,43 132,44 Q121,45 120,55 Q120,45 111,44 Q121,43 122,33 M42,61 C47,52 57,55 61,62 C66,53 80,56 80,65 C80,74 69,81 61,85 C52,79 36,70 42,61 " +
  "M95,82 Q103,71 111,81 T130,79 M94,89 Q103,79 111,89 T130,87 M10,99 C18,92 18,110 27,104 S35,102 37,107 " +
  "M51,121 Q56,106 72,111 Q83,117 76,128 Q71,135 61,131 L54,135 L55,128 Q50,126 51,121 M109,121 Q109,128 116,129 Q109,130 108,137 Q107,130 101,129 Q108,128 109,121";

function wallpaper(accent: string): string {
  const stroke = encodeURIComponent(accent);
  const tile = `<path d='${WALLPAPER_PATH}' fill='none' stroke='${stroke}' stroke-opacity='0.19' stroke-width='1.25' stroke-linecap='round'/>`;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='144' height='288' viewBox='0 0 144 288'>` +
    `${tile}<g transform='translate(72 144)'>${tile}</g><g transform='translate(-72 144)'>${tile}</g></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "'")}")`;
}

export function paletteStyle(paperIndex: number, dark: boolean): React.CSSProperties {
  const [paper, ink, accent, onAccent, alt] = PAPERS[paperIndex][dark ? "dark" : "light"];
  const neutral = (amount: number) => mix(paper, ink, amount);
  return {
    ["--ph-paper" as string]: paper,
    ["--ph-ink" as string]: ink,
    ["--ph-ink-soft" as string]: mix(ink, paper, 0.25),
    ["--ph-accent" as string]: accent,
    ["--ph-on-accent" as string]: onAccent,
    ["--ph-alt" as string]: alt,
    ["--ph-surface" as string]: neutral(0.08),
    ["--ph-surface-high" as string]: neutral(0.13),
    ["--ph-outline" as string]: neutral(0.27),
    ["--ph-primary-container" as string]: mix(paper, accent, 0.3),
    ["--ph-secondary-container" as string]: mix(paper, alt, 0.17),
    ["--ph-wallpaper" as string]: wallpaper(accent),
  };
}

interface Player {
  audio: React.ReactElement;
  playing: boolean;
  ms: number;
  durationMs: number;
  speed: number;
  ended: boolean;
  setSpeed: (speed: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  seek: (ms: number) => void;
  /** `loop`: start again at `startMs` each time the range end is reached (sync editor, 1.0.43). */
  playRange: (startMs: number, endMs: number, loop?: boolean) => void;
  /** True while a range loops. */
  looping: boolean;
  /** Exact position, read from the audio element (capture by ear). */
  getTime: () => number;
  setVolume: (volume: number) => void;
  failed: boolean;
}

/** One page-owned player, like the Android reader: range playback stops exactly at the range end. */
function usePlayer(projectId: string, storedDuration: number, onRangeEnd?: () => void, kind: "audio" | "story-audio" = "audio"): Player {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef<number | null>(null);
  const loopRef = useRef<{ startMs: number; endMs: number } | null>(null);
  const [looping, setLooping] = useState(false);
  const rangeEndRef = useRef(onRangeEnd);
  rangeEndRef.current = onRangeEnd;
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ms, setMs] = useState(0);
  const [speed, setSpeedState] = useState(1);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [elementMs, setElementMs] = useState(0);

  useEffect(() => {
    let active = true;
    void api.media.playUrl(projectId, kind).then((value) => {
      if (active) setUrl(value);
    });
    return () => {
      active = false;
    };
  }, [projectId, kind]);

  useEffect(() => {
    if (!playing) return undefined;
    let frame = 0;
    const tick = (): void => {
      const audio = audioRef.current;
      if (!audio) return;
      let now = audio.currentTime * 1000;
      const stopAt = stopAtRef.current;
      const loop = loopRef.current;
      if (stopAt !== null && now >= stopAt && loop) {
        audio.currentTime = loop.startMs / 1000;
        now = loop.startMs;
      } else if (stopAt !== null && now >= stopAt) {
        audio.pause();
        audio.currentTime = stopAt / 1000;
        now = stopAt;
        stopAtRef.current = null;
        rangeEndRef.current?.();
      }
      setMs(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const play = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setEnded(false);
    void audio.play().catch(() => setFailed(true));
  }, []);
  const endLoop = useCallback(() => {
    if (!loopRef.current) return;
    loopRef.current = null;
    setLooping(false);
  }, []);
  const pause = useCallback(() => {
    endLoop();
    audioRef.current?.pause();
  }, [endLoop]);
  const seek = useCallback((value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    stopAtRef.current = null;
    endLoop();
    audio.currentTime = Math.max(0, value) / 1000;
    setMs(Math.max(0, value));
    setEnded(false);
  }, []);
  const toggle = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      stopAtRef.current = null;
      endLoop();
      play();
    } else {
      endLoop();
      audio.pause();
    }
  }, [play, endLoop]);
  const playRange = useCallback(
    (startMs: number, endMs: number, loop = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = startMs / 1000;
      setMs(startMs);
      stopAtRef.current = endMs;
      loopRef.current = loop && endMs > startMs ? { startMs, endMs } : null;
      setLooping(loop && endMs > startMs);
      play();
    },
    [play],
  );

  const audio = (
    <audio
      ref={audioRef}
      src={url ?? undefined}
      preload="auto"
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onEnded={() => {
        setPlaying(false);
        setEnded(true);
      }}
      onError={() => setFailed(true)}
      onLoadedMetadata={(event) => {
        event.currentTarget.playbackRate = speed;
        const duration = event.currentTarget.duration;
        if (Number.isFinite(duration) && duration > 0) setElementMs(Math.round(duration * 1000));
      }}
    />
  );

  return {
    audio,
    playing,
    ms,
    durationMs: storedDuration > 0 ? storedDuration : elementMs,
    speed,
    ended,
    failed,
    setSpeed: (value) => {
      setSpeedState(value);
      if (audioRef.current) audioRef.current.playbackRate = value;
    },
    toggle,
    play,
    pause,
    seek,
    playRange,
    looping,
    getTime: () => (audioRef.current && !audioRef.current.paused ? Math.round(audioRef.current.currentTime * 1000) : Math.round(ms)),
    setVolume: (volume) => {
      if (audioRef.current) audioRef.current.volume = volume;
    },
  };
}

function useCoverUrl(detail: ProjectDetail): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!detail.media?.coverPath) {
      setUrl(null);
      return undefined;
    }
    void api.media.playUrl(detail.summary.projectId, "cover").then((value) => {
      if (active) setUrl(value ? `${value}?v=${detail.media?.coverSha256 ?? ""}` : null);
    });
    return () => {
      active = false;
    };
  }, [detail.media?.coverPath, detail.media?.coverSha256, detail.summary.projectId]);
  return url;
}

/** Earliest start → latest end of the given units (the Android evidence rule). */
function unitRange(ids: readonly string[] | undefined, timings: readonly ResolvedTiming[]): { startMs: number; endMs: number } | null {
  if (!ids?.length) return null;
  const wanted = new Set(ids);
  const ranges = timings.filter((timing) => wanted.has(timing.id) && timing.startMs !== null && timing.endMs !== null);
  if (ranges.length === 0) return null;
  return { startMs: Math.min(...ranges.map((range) => range.startMs as number)), endMs: Math.max(...ranges.map((range) => range.endMs as number)) };
}

function HearButton({ range, label, onPlay }: { range: { startMs: number; endMs: number } | null; label: string; onPlay: (startMs: number, endMs: number) => void }): React.ReactElement | null {
  if (!range) return null;
  return (
    <button type="button" className="ph-evidence" onClick={() => onPlay(range.startMs, range.endMs)} title={`${formatMs(range.startMs)} → ${formatMs(range.endMs)}`}>
      ▶ {label}
    </button>
  );
}

export function PhoneFrame({ children, style, dark }: { children: React.ReactNode; style?: React.CSSProperties; dark: boolean }): React.ReactElement {
  return (
    <div className={`phone${dark ? " phone-dark" : ""}`} style={style}>
      <div className="phone-notch" />
      <div className="phone-status" dir="ltr">
        <span>9:41</span>
        <span className="phone-status-icons">▂▄▆ ◔ ▮</span>
      </div>
      <div className="phone-screen">{children}</div>
      <div className="phone-home" />
    </div>
  );
}

/* ================================================================== */
/* Entry                                                               */
/* ================================================================== */

/**
 * Android simulator: plays the project the way the phone will — the same
 * audio file, the same exported timings (recorded end → next start → audio
 * end) and the same reading modes — so a broken sync is caught here instead
 * of after exporting and installing a pack.
 */
export function PreviewTab({
  detail,
  content,
  onOpenTimeline,
  onOpenExport,
  onChanged,
}: {
  detail: ProjectDetail;
  content: ProjectContent;
  onOpenTimeline: () => void;
  onOpenExport: () => void;
  /** Reload after the sync editor saved timings. */
  onChanged: () => Promise<void>;
}): React.ReactElement {
  const { t } = useLang();
  const reetalk = "contentType" in content && content.contentType === "reetalk";
  const lines = useMemo(
    () => (reetalk ? (content as ReetalkDraft).turns.map((turn) => turn.id) : (content as DraftContent).lyrics.map((line) => line.id)),
    [content, reetalk],
  );
  // 1.0.43: the phone, the readiness card and the sync editor share the live timings.
  const sync = useSimSync(detail, lines, onChanged);
  const timings = sync.timings;
  const [editorOpen, setEditorOpenState] = useState(() => window.localStorage.getItem(EDITOR_KEY) !== "closed");
  const setEditorOpen = (open: boolean): void => {
    setEditorOpenState(open);
    window.localStorage.setItem(EDITOR_KEY, open ? "open" : "closed");
  };
  const [host, setHost] = useState<HTMLElement | null>(null);
  const editor: SimEditor = { sync, host: editorOpen ? host : null };

  if (!detail.media) {
    return (
      <div className="tab-body">
        <div className="callout callout-warn">
          {t("برای شبیه‌سازی ابتدا فایل صوتی را انتخاب و خطوط را زمان‌گذاری کنید.", "Select the audio and time the lines before simulating.")}{" "}
          <Button size="sm" variant="ghost" onClick={onOpenTimeline}>
            {t("برو به تایم‌لاین", "Open the timeline")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="tab-body preview-tab">
      <div className="preview-layout">
        <div className="preview-stage">
          {reetalk ? (
            <ReeTalkSimulator detail={detail} draft={content as ReetalkDraft} timings={timings} editor={editor} />
          ) : (
            <SongSimulator detail={detail} draft={content as DraftContent} timings={timings} editor={editor} />
          )}
        </div>
        <Readiness
          detail={detail}
          timings={timings}
          kind={reetalk ? "reetalk" : "song"}
          onOpenTimeline={onOpenTimeline}
          onOpenExport={onOpenExport}
          editorOpen={editorOpen}
          onToggleEditor={() => setEditorOpen(!editorOpen)}
          editorHost={setHost}
          onPickLine={(id) => {
            sync.select(id);
            if (!editorOpen) setEditorOpen(true);
          }}
        />
      </div>
    </div>
  );
}

function Readiness({
  detail,
  timings,
  kind,
  onOpenTimeline,
  onOpenExport,
  editorOpen,
  onToggleEditor,
  editorHost,
  onPickLine,
}: {
  detail: ProjectDetail;
  timings: ResolvedTiming[];
  kind: "song" | "reetalk";
  onOpenTimeline: () => void;
  onOpenExport: () => void;
  editorOpen: boolean;
  onToggleEditor: () => void;
  /** Where the simulator draws the sync editor. */
  editorHost: (element: HTMLElement | null) => void;
  /** A problem row opens its line in the sync editor. */
  onPickLine: (id: string) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const timed = timings.filter((timing) => timing.startMs !== null).length;
  const problems = timings.filter((timing) => timing.problems.length > 0);
  const blocking = problems.filter((timing) => timing.problems.some((problem) => isBlockingProblem(problem, kind)));
  const derived = timings.filter((timing) => timing.endSource === "next" || timing.endSource === "duration").length;
  const failedGates = detail.preflight.gates.filter((gate) => !gate.ok);
  const unit = kind === "reetalk" ? t("نوبت", "turn") : t("سطر", "line");

  return (
    <aside className="preview-side">
      <div className="ss-toggle-row">
        <button type="button" className={`ss-toggle${editorOpen ? " is-on" : ""}`} onClick={onToggleEditor} aria-pressed={editorOpen}>
          {editorOpen ? t("بستن ویرایشگر سینک", "Close the sync editor") : t("ویرایشگر سینک خط‌به‌خط", "Line-by-line sync editor")}
        </button>
      </div>
      {editorOpen ? <div className="ss-host" ref={editorHost} /> : null}
      <section className="preview-card">
        <h3>{t("آمادگی خروجی", "Export readiness")}</h3>
        <div className="row gap-sm wrap">
          <Badge tone={detail.preflight.canExport ? "ok" : "bad"}>
            {detail.preflight.canExport ? t("آمادهٔ خروجی", "ready to export") : t("هنوز آماده نیست", "not ready yet")}
          </Badge>
          <Badge tone={timed === timings.length ? "ok" : "warn"}>
            {t("زمان‌دار", "timed")} {timed}/{timings.length}
          </Badge>
          {derived > 0 && (
            <Badge tone="muted">
              {t("پایان خودکار", "auto ends")} {derived}
            </Badge>
          )}
        </div>
        {failedGates.length > 0 && (
          <ul className="preview-list">
            {failedGates.map((gate) => (
              <li key={gate.key}>
                <span className="dot dot-bad" /> {lang === "fa" ? gate.labelFa : gate.labelEn}
                {gate.detail ? <span className="tiny muted"> — {gate.detail}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <div className="row gap-sm wrap">
          <Button size="sm" variant="ghost" onClick={onOpenTimeline}>
            {t("اصلاح در تایم‌لاین", "Fix in the timeline")}
          </Button>
          <Button size="sm" variant={detail.preflight.canExport ? "primary" : "ghost"} onClick={onOpenExport}>
            {t("رفتن به خروجی", "Go to export")}
          </Button>
        </div>
      </section>

      <section className="preview-card">
        <h3>
          {t("بررسی زمان‌بندی", "Timing check")}{" "}
          {blocking.length > 0 ? <Badge tone="bad">{blocking.length}</Badge> : <Badge tone="ok">✓</Badge>}
        </h3>
        {problems.length === 0 ? (
          <p className="tiny muted">{t(`همهٔ ${unit}‌ها زمان معتبر دارند.`, `Every ${unit} has a valid time.`)}</p>
        ) : (
          <ul className="preview-list preview-problems">
            {problems.slice(0, 40).map((timing) => (
              <li key={timing.id}>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => onPickLine(timing.id)}
                  title={t("باز کردن در ویرایشگر سینک", "Open in the sync editor")}
                >
                  {unit} {timing.index + 1}
                </button>
                : {timing.problems.map((problem) => problemLabel(problem, lang === "fa" ? "fa" : "en")).join(" · ")}
              </li>
            ))}
          </ul>
        )}
        <p className="tiny muted">
          {t(
            "شبیه‌ساز دقیقاً همان زمان‌هایی را پخش می‌کند که در بسته می‌رود: پایانِ ثبت‌نشده = شروع سطر بعد، و آخرین سطر = پایان صوت.",
            "The simulator plays exactly the timings that ship: a missing end = the next line's start, the last line = the end of the audio.",
          )}
        </p>
      </section>
    </aside>
  );
}

/* ================================================================== */
/* ReeTalk: chat reader                                                */
/* ================================================================== */

type SpeakerMode = "both" | "mute" | "listen" | "role";
const MODES: SpeakerMode[] = ["both", "mute", "listen", "role"];
const MODE_FLAGS: Record<SpeakerMode, { audio: boolean; messages: boolean }> = {
  both: { audio: true, messages: true },
  mute: { audio: false, messages: true },
  listen: { audio: true, messages: false },
  role: { audio: false, messages: false },
};
type Translation = "original" | "sentence" | "word";
const SPEEDS = [0.75, 1, 1.25, 1.5];

function ReeTalkSimulator({ detail, draft, timings, editor }: { detail: ProjectDetail; draft: ReetalkDraft; timings: ResolvedTiming[]; editor: SimEditor }): React.ReactElement {
  const { t } = useLang();
  const syncLines: SyncLine[] = useMemo(() => {
    const names = new Map(draft.speakers.map((speaker) => [speaker.id, speaker.name]));
    return draft.turns.map((turn) => ({ id: turn.id, text: turn.text, meaning: turn.translation.fa, badge: names.get(turn.speakerId) ?? turn.speakerId }));
  }, [draft]);
  const coverUrl = useCoverUrl(detail);
  const [tab, setTab] = useState(0);
  const [started, setStarted] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const [singleTurn, setSingleTurn] = useState<number | null>(null);
  const [modes, setModes] = useState<[SpeakerMode, SpeakerMode]>(["both", "both"]);
  const [hideAll, setHideAll] = useState(false);
  const [listMode, setListMode] = useState(true);
  const [translation, setTranslation] = useState<Translation>("original");
  const [font, setFont] = useState(1);
  const [paper, setPaper] = useState(0);
  const [dark, setDark] = useState(true);
  const [appearance, setAppearance] = useState(false);
  const player = usePlayer(detail.summary.projectId, detail.media?.durationMs ?? 0, () => setSingleTurn(null));
  const messagesRef = useRef<HTMLDivElement | null>(null);

  const speakerIndex = useMemo(() => new Map(draft.speakers.map((speaker, index) => [speaker.id, index])), [draft.speakers]);
  const active = player.playing ? activeIndexAt(timings, player.ms) : -1;
  const untimed = timings.filter((timing) => timing.startMs === null).length;

  /* Continuous playback reveals bubbles as their start is reached (Android behaviour). */
  useEffect(() => {
    if (player.playing && singleTurn === null) {
      const count = revealedCountAt(timings, player.ms);
      setRevealed((current) => Math.max(current, count));
    }
  }, [player.ms, player.playing, singleTurn, timings]);

  /* Per-speaker audio: a muted speaker's turn still advances in its time. */
  useEffect(() => {
    const turn = active >= 0 ? draft.turns[active] : null;
    const index = turn ? speakerIndex.get(turn.speakerId) ?? 0 : -1;
    player.setVolume(index >= 0 && !MODE_FLAGS[modes[index]].audio ? 0 : 1);
  }, [active, modes, draft.turns, speakerIndex, player]);

  /* Keep the newest bubble in view. */
  useEffect(() => {
    const box = messagesRef.current;
    if (box && listMode && typeof box.scrollTo === "function") box.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [revealed, listMode, translation]);

  const playPause = (): void => {
    if (player.playing) {
      player.pause();
      return;
    }
    setStarted(true);
    setSingleTurn(null);
    const lastEnd = timings.reduce((max, timing) => Math.max(max, timing.endMs ?? 0), 0);
    if (player.ended || (lastEnd > 0 && player.ms >= lastEnd - 5)) {
      setRevealed(0);
      player.seek(0);
    }
    player.play();
  };

  const selectTurn = (index: number): void => {
    if (editor.host && draft.turns[index]) editor.sync.select(draft.turns[index].id);
    const timing = timings[index];
    if (!timing || timing.startMs === null || timing.endMs === null) return;
    setSingleTurn(index);
    player.playRange(timing.startMs, timing.endMs);
  };

  const playEvidence = (question: ReetalkQuestion): void => {
    const range = unitRange(question.evidenceTurnIds, timings);
    if (range) player.playRange(range.startMs, range.endMs);
  };
  const hearLabel = t("شنیدن در مکالمه", "Hear it in the dialogue");

  const tabs = [t("چت", "Chat"), t("لغات", "Words"), t("گرامر", "Grammar"), t("جمله‌ها و اصطلاحات", "Sentences"), t("نکته‌ها", "Notes"), t("سؤالات", "Questions")];
  const visibleTurns = draft.turns.slice(0, revealed).map((turn, index) => ({ turn, index }));
  const messages = listMode ? visibleTurns : visibleTurns.slice(-2);
  const activeSpeaker = active >= 0 ? speakerIndex.get(draft.turns[active].speakerId) ?? 0 : -1;
  const modeLabel = (mode: SpeakerMode): string =>
    ({ both: t("صدا و پیام", "Audio and messages"), mute: t("بی‌صدا", "Muted"), listen: t("فقط صدا", "Audio only"), role: t("نقش‌آفرینی", "Role-play") })[mode];
  const translationLabel = { original: t("متن اصلی", "Original"), sentence: t("ترجمهٔ جمله", "Sentence"), word: t("کلمه‌به‌کلمه", "Word by word") }[translation];

  return (
    <div className="preview-phone-wrap">
      <PhoneFrame style={paletteStyle(paper, dark)} dark={dark}>
        {player.audio}
        <div className="ph-appbar">
          <span className="ph-back">‹</span>
          <div className="ph-title">
            <strong>{draft.title.fa}</strong>
            <span dir="ltr">{draft.title.en}</span>
          </div>
          <span className="ph-chip">{draft.level}</span>
        </div>
        <div className="ph-pills">
          {tabs.map((label, index) => (
            <button key={label} type="button" className={`ph-pill${tab === index ? " is-on" : ""}`} onClick={() => setTab(index)}>
              {label}
            </button>
          ))}
        </div>

        {tab === 0 ? (
          <>
            {player.failed && <div className="ph-error">{t("فایل صوتی پخش نشد.", "Could not play the recording.")}</div>}
            {untimed > 0 && (
              <div className="ph-warning">
                {t(`${untimed} نوبت زمان ندارد و در گوشی نمایش داده نمی‌شود.`, `${untimed} turn(s) have no time and will not appear on the phone.`)}
              </div>
            )}
            <div className="ph-chat">
              {hideAll ? (
                <div className="ph-hidden-all">
                  <ListeningWave listening={activeSpeaker >= 0 && MODE_FLAGS[modes[activeSpeaker]].audio} />
                  <span>{t("پیام‌ها پنهان‌اند", "Messages hidden")}</span>
                </div>
              ) : (
                <div className={`ph-messages${listMode ? "" : " is-pair"}`} ref={messagesRef}>
                  {messages.map(({ turn, index }) => {
                    const speaker = speakerIndex.get(turn.speakerId) ?? 0;
                    const flags = MODE_FLAGS[modes[speaker]];
                    return (
                      <div key={turn.id} className={`ph-bubble-row side-${speaker}`} dir="ltr">
                        <button
                          type="button"
                          className={`ph-bubble speaker-${speaker}${index === active ? " is-active" : ""}${flags.messages ? "" : " is-hidden"} font-${font}`}
                          onClick={() => selectTurn(index)}
                          title={`${formatMs(timings[index]?.startMs ?? null)} → ${formatMs(timings[index]?.endMs ?? null)}`}
                        >
                          {!flags.messages ? (
                            <span className="ph-dots">...</span>
                          ) : (
                            <>
                              {index === active && flags.audio && <ListeningWave listening compact />}
                              {translation === "word" ? (
                                <span className="ph-words">
                                  {turn.tokens.map((token, tokenIndex) => (
                                    <span key={`${turn.id}-${tokenIndex}`} className="ph-word">
                                      <span>{token.surface}</span>
                                      <span className="ph-gloss" dir="rtl">
                                        {token.gloss.fa}
                                      </span>
                                    </span>
                                  ))}
                                </span>
                              ) : (
                                <span className="ph-text">{turn.text}</span>
                              )}
                              {translation === "sentence" && (
                                <span className="ph-meaning" dir="rtl">
                                  {turn.translation.fa}
                                </span>
                              )}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {!started && revealed === 0 && !hideAll && (
                <div className="ph-cover">
                  {coverUrl ? <img src={coverUrl} alt="" /> : <div className="ph-cover-missing">{t("کاور انتخاب نشده", "No cover selected")}</div>}
                </div>
              )}
              {!started && revealed === 0 && <div className="ph-hint">{t("برای شروع گفت‌وگو روی پخش بزن", "Tap play to start the dialogue")}</div>}
            </div>

            <div className="ph-player" dir="ltr">
              {draft.speakers.slice(0, 2).map((speaker, index) => (
                <button
                  key={speaker.id}
                  type="button"
                  className={`ph-avatar side-${index}`}
                  onClick={() =>
                    setModes((current) => {
                      const next = [...current] as [SpeakerMode, SpeakerMode];
                      next[index] = MODES[(MODES.indexOf(current[index]) + 1) % MODES.length];
                      return next;
                    })
                  }
                  title={t("تغییر حالت این گوینده", "Change this speaker's mode")}
                >
                  <span className={`ph-avatar-face tone-${index}`}>{speaker.gender === "woman" ? "👩" : "👨"}</span>
                  <span className="ph-avatar-name">{speaker.name}</span>
                  <span className="ph-avatar-mode">{modeLabel(modes[index])}</span>
                </button>
              ))}
              <button type="button" className="ph-play" onClick={playPause} aria-label={player.playing ? "pause" : "play"}>
                {player.playing ? "❚❚" : "▶"}
              </button>
            </div>
            <div className="ph-controls">
              <button type="button" className={`ph-control${player.speed !== 1 ? " is-on" : ""}`} onClick={() => player.setSpeed(SPEEDS[(SPEEDS.indexOf(player.speed) + 1) % SPEEDS.length])} title={t("سرعت پخش", "Playback speed")}>
                {player.speed}×
              </button>
              <button type="button" className={`ph-control${listMode ? "" : " is-on"}`} onClick={() => setListMode((value) => !value)} title={listMode ? t("لیست", "List") : t("دو پیام آخر", "Last two messages")}>
                {listMode ? "☰" : "⧉"}
              </button>
              <button type="button" className={`ph-control${hideAll ? " is-on" : ""}`} onClick={() => setHideAll((value) => !value)} title={t("نمایش یا پنهان‌کردن پیام‌ها", "Show or hide messages")}>
                {hideAll ? "◡" : "◉"}
              </button>
              <button
                type="button"
                className={`ph-control${translation !== "original" ? " is-on" : ""}`}
                onClick={() => setTranslation((value) => (value === "original" ? "sentence" : value === "sentence" ? "word" : "original"))}
                title={translationLabel}
              >
                {translation === "original" ? "Aa" : translation === "sentence" ? "فا" : "w/w"}
              </button>
              <button type="button" className={`ph-control${appearance ? " is-on" : ""}`} onClick={() => setAppearance((value) => !value)} title={t("تنظیمات ظاهر چت", "Chat appearance")}>
                ⚙
              </button>
            </div>
            {appearance && (
              <div className="ph-sheet">
                <strong>{t("ظاهر چت", "Chat appearance")}</strong>
                <button type="button" onClick={() => setFont((value) => (value + 1) % 3)}>
                  {t("اندازهٔ نوشته", "Text size")}: {[t("کوچک", "Small"), t("متوسط", "Medium"), t("بزرگ", "Large")][font]}
                </button>
                <button type="button" onClick={() => setDark((value) => !value)}>
                  {t("نور", "Brightness")}: {dark ? t("کم", "Dim") : t("عادی", "Normal")}
                </button>
                <button type="button" onClick={() => setPaper((value) => (value + 1) % PAPERS.length)}>
                  {t("پس‌زمینه", "Background")}: {t(PAPERS[paper].fa, PAPERS[paper].en)}
                </button>
                <button type="button" className="ph-sheet-close" onClick={() => setAppearance(false)}>
                  {t("بستن", "Close")}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="ph-learning">
            {tab === 1 &&
              draft.learning.words.map((word) => (
                <article key={word.id} className="ph-card">
                  <div className="ph-card-head" dir="ltr">
                    <strong>{word.text}</strong>
                    <span className="ph-ipa">{word.pronunciation.ipa}</span>
                  </div>
                  <div className="ph-reading">{word.pronunciation.faReading}</div>
                  <div>{word.meaning.fa}</div>
                  <Example text={word.example.text} fa={word.example.translation.fa} />
                  <HearButton range={unitRange(word.evidenceTurnIds, timings)} label={hearLabel} onPlay={player.playRange} />
                </article>
              ))}
            {tab === 2 &&
              draft.learning.grammar.map((grammar) => (
                <article key={grammar.id} className="ph-card">
                  <strong>{grammar.title.fa}</strong>
                  <p>{grammar.explanation.fa}</p>
                  <Example text={grammar.example.text} fa={grammar.example.translation.fa} />
                  {grammar.tables.map((table, index) => (
                    <PhoneTable key={index} table={table} />
                  ))}
                  <div className="ph-takeaway">💡 {grammar.takeaway.fa}</div>
                  <HearButton range={unitRange(grammar.evidenceTurnIds, timings)} label={hearLabel} onPlay={player.playRange} />
                </article>
              ))}
            {tab === 3 &&
              draft.learning.sentences.map((phrase) => (
                <article key={phrase.id} className="ph-card">
                  <span className="ph-chip">{t(SENTENCE_KIND_LABELS[phrase.kind].fa, SENTENCE_KIND_LABELS[phrase.kind].en)}</span>
                  <div className="ph-card-head" dir="ltr">
                    <strong>{phrase.text}</strong>
                    <span className="ph-ipa">{phrase.pronunciation.ipa}</span>
                  </div>
                  <div className="ph-reading">{phrase.pronunciation.faReading}</div>
                  <div>{phrase.meaning.fa}</div>
                  <div className="ph-context">{phrase.context.fa}</div>
                  <Example text={phrase.example.text} fa={phrase.example.translation.fa} />
                  <HearButton range={unitRange(phrase.evidenceTurnIds, timings)} label={hearLabel} onPlay={player.playRange} />
                </article>
              ))}
            {tab === 4 &&
              (draft.learning.notes.length === 0 ? (
                <p className="ph-line-sheet-empty">{t("این گفتگو نکته‌ای ندارد.", "This dialogue has no notes.")}</p>
              ) : (
                draft.learning.notes.map((note) => (
                  <article key={note.id} className="ph-card">
                    <span className="ph-chip">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</span>
                    <strong>{note.title.fa}</strong>
                    <p>{note.body.fa}</p>
                    <HearButton range={unitRange(note.evidenceTurnIds, timings)} label={hearLabel} onPlay={player.playRange} />
                  </article>
                ))
              ))}
            {tab === 5 &&
              draft.learning.questions.map((question) => <QuestionCard key={question.id} question={question} onEvidence={() => playEvidence(question)} />)}
          </div>
        )}
      </PhoneFrame>
      {editor.host
        ? createPortal(
            <SimSyncPanel sync={editor.sync} player={player} lines={syncLines} kind="reetalk" projectId={detail.summary.projectId} audioSha={detail.media?.audioSha256} />,
            editor.host,
          )
        : null}
      <div className="preview-caption tiny muted">
        {t("روی هر پیام بزنید تا فقط همان نوبت پخش شود و درست در پایانش بایستد.", "Tap a message to replay just that turn — it must stop exactly at its end.")}
        {singleTurn !== null && (
          <>
            {" "}
            · {t("در حال پخش نوبت", "playing turn")} {singleTurn + 1}
          </>
        )}
        {" · "}
        <span dir="ltr">
          {formatMs(player.ms)} / {formatMs(player.durationMs)}
        </span>
      </div>
    </div>
  );
}

function ListeningWave({ listening, compact = false }: { listening: boolean; compact?: boolean }): React.ReactElement {
  const bars = compact ? 5 : 9;
  return (
    <span className={`ph-wave${compact ? " is-compact" : ""}${listening ? " is-listening" : ""}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, index) => (
        <span key={index} style={{ animationDelay: `${index * 0.11}s` }} />
      ))}
    </span>
  );
}

export function Example({ text, fa }: { text: string; fa: string }): React.ReactElement {
  return (
    <div className="ph-example">
      <div dir="ltr">{text}</div>
      <div className="ph-meaning">{fa}</div>
    </div>
  );
}

/** Synonym/antonym chips as Android 0.1.2 shows them under the meaning. */
export function RelatedChips({ label, kind, items }: { label: string; kind: "synonyms" | "antonyms"; items?: RelatedWord[] }): React.ReactElement | null {
  if (!items?.length) return null;
  return (
    <div className={`ph-related ph-related-${kind}`}>
      <span className="ph-related-label">{label}</span>
      <div className="ph-related-list">
        {items.map((item, index) => (
          <span key={index} className={`ph-related-chip${item.lexemeId ? " linked" : ""}`} title={item.noteFa ?? ""}>
            <bdi dir="ltr">{item.text}</bdi>
            <span className="ph-related-meaning">{item.translationFa}</span>
            {item.noteFa ? <span className="ph-related-note">({item.noteFa})</span> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A song table (word or vocabulary table): plain strings are song-language text, {fa,en} cells are localized. */
export function SongPhoneTable({ table }: { table: LearningTable }): React.ReactElement {
  const cell = (value: LearningTable["rows"][number][number]): { text: string; ltr: boolean } =>
    typeof value === "string" ? { text: value, ltr: true } : { text: value.fa, ltr: false };
  return (
    <div className="ph-table-wrap">
      <div className="ph-table-title">{table.titleFa}</div>
      <table className="ph-table">
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th key={index}>{cell(column).text}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((value, cellIndex) => {
                const shown = cell(value);
                return (
                  <td key={cellIndex} dir={shown.ltr ? "ltr" : "rtl"}>
                    {shown.text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function cellText(cell: ReetalkTableCell): { text: string; ltr: boolean } {
  return "text" in cell ? { text: cell.text, ltr: true } : { text: cell.fa, ltr: false };
}

function PhoneTable({ table }: { table: ReetalkTable }): React.ReactElement {
  return (
    <div className="ph-table-wrap">
      <div className="ph-table-title">{table.title.fa}</div>
      <table className="ph-table">
        <thead>
          <tr>
            {table.columns.map((column, index) => (
              <th key={index}>{column.fa}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => {
                const value = cellText(cell);
                return (
                  <td key={cellIndex} dir={value.ltr ? "ltr" : "rtl"}>
                    {value.text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function QuestionCard({ question, onEvidence }: { question: ReetalkQuestion; onEvidence: () => void }): React.ReactElement {
  const { t } = useLang();
  const [answer, setAnswer] = useState<string | null>(null);
  const stage = { gist: t("برداشت کلی", "Gist"), detail: t("جزئیات", "Detail"), review: t("مرور", "Review") }[question.stage];
  return (
    <article className="ph-card">
      <span className="ph-chip">{stage}</span>
      <strong className="ph-question">{question.prompt.fa}</strong>
      {question.options.map((option) => {
        const marker = answer !== null && option.id === question.correctOptionId ? "✓ " : option.id === answer ? "✕ " : "";
        return (
          <button
            key={option.id}
            type="button"
            className={`ph-option${answer !== null && option.id === question.correctOptionId ? " is-correct" : ""}${option.id === answer && option.id !== question.correctOptionId ? " is-wrong" : ""}`}
            disabled={answer !== null}
            onClick={() => setAnswer(option.id)}
          >
            {marker}
            {option.text.fa}
          </button>
        );
      })}
      {answer !== null && (
        <>
          <p className="ph-explanation">{question.explanation.fa}</p>
          <button type="button" className="ph-evidence" onClick={onEvidence}>
            ▶ {t("شنیدن نوبت‌های شاهد", "Hear the evidence turns")}
          </button>
        </>
      )}
    </article>
  );
}

/* ================================================================== */
/* Song: lyric player                                                  */
/* ================================================================== */

function SongSimulator({ detail, draft, timings, editor }: { detail: ProjectDetail; draft: DraftContent; timings: ResolvedTiming[]; editor: SimEditor }): React.ReactElement {
  const { t, lang } = useLang();
  const coverUrl = useCoverUrl(detail);
  const player = usePlayer(detail.summary.projectId, detail.media?.durationMs ?? 0);
  const syncLines: SyncLine[] = useMemo(
    () =>
      draft.lyrics.map((line) => {
        const foreign = alternateLineLanguage(draft.targetLanguage, line);
        return { id: line.id, text: line.text, meaning: line.translationFa, badge: foreign ? languageName(foreign, lang) : undefined };
      }),
    [draft, lang],
  );
  const editing = editor.host !== null;
  const [mode, setMode] = useState(0);
  const [dark, setDark] = useState(true);
  const [sheetLineId, setSheetLineId] = useState<string | null>(null);
  // 1.0.60: the phone after the user deleted this pack's audio to free storage (the lesson stays).
  const [audioRemoved, setAudioRemoved] = useState(false);
  const soundTimings = useMemo(() => (audioRemoved ? timings.map((timing) => ({ ...timing, startMs: null, endMs: null })) : timings), [audioRemoved, timings]);
  const listRef = useRef<HTMLDivElement | null>(null);
  // 1.0.29: highlighted vocabulary is drawn bold wherever its tokens occur.
  const bold = useMemo(() => boldLexemes(draft), [draft]);
  const active = audioRemoved ? -1 : activeIndexAt(timings, player.ms);
  const sheetLine = sheetLineId ? draft.lyrics.find((line) => line.id === sheetLineId) ?? null : null;
  const hasStory = storyTimingLines(draft).length > 0 && !!draft.story?.title?.trim();
  const pills = [t("متن اصلی", "Original"), t("ترجمهٔ جمله", "Sentence"), t("کلمه‌به‌کلمه", "Word by word"), t("کارت‌ها", "Cards"), ...(hasStory ? [t("داستان", "Story")] : [])];

  /* Auto-scroll the active line to the middle of the list. */
  useEffect(() => {
    const list = listRef.current;
    if (!list || active < 0) return;
    const row = list.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (row && typeof list.scrollTo === "function") list.scrollTo({ top: row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2, behavior: "smooth" });
  }, [active]);

  const progress = player.durationMs > 0 ? Math.min(100, (player.ms / player.durationMs) * 100) : 0;

  return (
    <div className="preview-phone-wrap">
      <PhoneFrame style={paletteStyle(0, dark)} dark={dark}>
        {audioRemoved ? null : player.audio}
        <div className="ph-song-head">
          {coverUrl ? <img src={coverUrl} alt="" /> : <div className="ph-song-cover-missing">♪</div>}
          <div>
            <strong dir="auto">{draft.title}</strong>
            <span dir="auto">{draft.artist ?? ""}</span>
          </div>
        </div>
        <div className="ph-pills">
          {pills.map((label, index) => (
            <button
              key={label}
              type="button"
              className={`ph-pill${mode === index ? " is-on" : ""}`}
              onClick={() => {
                // Android pauses the song when the story narration takes over.
                if (index === 4) player.pause();
                setMode(index);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 4 && hasStory ? (
          <StoryReaderSim detail={detail} draft={draft} audioRemoved={audioRemoved} />
        ) : mode === 3 ? (
          <SongCards draft={draft} timings={soundTimings} onPlay={player.playRange} />
        ) : (
        <div className="ph-lyrics" ref={listRef}>
          {draft.lyrics.map((line, index) => {
            const timing = timings[index];
            const timed = timing?.startMs !== null && timing?.endMs !== null;
            const playable = timed && !audioRemoved;
            const foreign = alternateLineLanguage(draft.targetLanguage, line);
            return (
              <div
                key={line.id}
                data-index={index}
                className={`ph-lyric${index === active ? " is-active" : ""}${timed ? "" : " is-untimed"}${editing && line.id === editor.sync.selectedId ? " is-sync-selected" : ""}`}
                dir="ltr"
              >
                <button
                  type="button"
                  className="ph-lyric-play"
                  disabled={!playable}
                  onClick={() => {
                    if (editing) editor.sync.select(line.id);
                    if (playable) player.playRange(timing.startMs as number, timing.endMs as number);
                  }}
                  title={playable ? `${formatMs(timing.startMs)} → ${formatMs(timing.endMs)}` : audioRemoved ? t("صوت حذف شده", "audio removed") : t("زمان ندارد", "untimed")}
                >
                  ▶
                </button>
                <div
                  className="ph-lyric-body"
                  role="button"
                  tabIndex={0}
                  onClick={() => setSheetLineId(line.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSheetLineId(line.id);
                    }
                  }}
                  title={t("یادگیری این خط", "Learn this line")}
                >
                  {foreign ? <span className="ph-lang-badge">{languageName(foreign, lang)}</span> : null}
                  <div className="ph-words">
                    {(line.tokens.length > 0 ? line.tokens : [{ surface: line.text, translationFa: "", translationEn: "" }]).map((token, tokenIndex) => (
                      <span key={tokenIndex} className="ph-word">
                        <span
                          className={`ph-lyric-word${isBoldToken(bold, draft.targetLanguage, line, token) ? " is-key" : ""}`}
                          title={isBoldToken(bold, draft.targetLanguage, line, token) ? t("واژهٔ مهم", "Key word") : undefined}
                        >
                          {token.surface}
                        </span>
                        {mode === 2 && (
                          <span className="ph-gloss" dir="rtl">
                            {token.translationFa}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                  {mode === 1 && (
                    <div className="ph-meaning" dir="rtl">
                      {line.translationFa}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )}
        {mode === 4 && hasStory ? null : audioRemoved ? (
          <div className="ph-mini ph-offloaded">
            <span>{t("صوت این آهنگ از گوشی حذف شده؛ متن و درس‌ها سر جایشان است.", "This song's audio was removed; the text and lessons are all here.")}</span>
            <button type="button" className="ph-control" onClick={() => setAudioRemoved(false)} title={t("دانلود دوبارهٔ همین بسته؛ فقط صوت برمی‌گردد", "Download the same pack again; only the audio comes back")}>
              {t("⤓ دانلود صوت", "⤓ Get audio")}
            </button>
          </div>
        ) : (
        <div className="ph-mini" dir="ltr">
          <button type="button" className="ph-play small" onClick={player.toggle} aria-label={player.playing ? "pause" : "play"}>
            {player.playing ? "❚❚" : "▶"}
          </button>
          <div
            className="ph-progress"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              player.seek(((event.clientX - rect.left) / rect.width) * player.durationMs);
            }}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <span className="ph-time">{formatMs(player.ms).slice(0, 5)}</span>
          <button type="button" className="ph-control" onClick={() => player.setSpeed(SPEEDS[(SPEEDS.indexOf(player.speed) + 1) % SPEEDS.length])}>
            {player.speed}×
          </button>
          <button type="button" className="ph-control" onClick={() => setDark((value) => !value)} title={t("روشن / تیره", "Light / dark")}>
            ◐
          </button>
        </div>
        )}
        {sheetLine ? (
          <LineLearningSheet key={sheetLine.id} draft={draft} line={sheetLine} timings={soundTimings} onPlay={player.playRange} onClose={() => setSheetLineId(null)} />
        ) : null}
      </PhoneFrame>
      {editor.host && !audioRemoved && !(mode === 4 && hasStory)
        ? createPortal(
            <SimSyncPanel sync={editor.sync} player={player} lines={syncLines} kind="song" projectId={detail.summary.projectId} audioSha={detail.media?.audioSha256} />,
            editor.host,
          )
        : null}
      <div className="preview-offload">
        <Toggle
          checked={audioRemoved}
          onChange={(value) => {
            if (value) player.pause();
            setAudioRemoved(value);
          }}
          label={t("شبیه‌سازی: صوت از گوشی حذف شده", "Simulate: audio removed from the phone")}
          hint={t(
            "کاربر می‌تواند صوت بسته را برای آزاد کردن حافظه پاک کند. متن، ترجمه، واژه‌ها، کارت‌ها، سؤال‌ها و داستان می‌مانند؛ پخش، ▶ سطرها و «شنیدن» کارت‌ها نیست. با دانلود دوبارهٔ همین بسته فقط صوت برمی‌گردد.",
            "The user can delete the pack's audio to free storage. Text, translations, words, cards, questions and the story stay; playback, line ▶ and card «hear» buttons are gone. Downloading the same pack again brings back only the audio.",
          )}
        />
      </div>
      <div className="preview-caption tiny muted">
        {t(
          "سطر فعال با زمان‌بندی خروجی جلو می‌رود؛ «▶» هر سطر فقط همان بازه را پخش می‌کند؛ با کلیک روی متن سطر، برگهٔ «یادگیری این خط» مثل اندروید باز می‌شود.",
          "The active line follows the exported timing; each ▶ plays only that line's range; click a line's text to open the Android \"Learn this line\" sheet.",
        )}{" "}
        <span dir="ltr">
          {formatMs(player.ms)} / {formatMs(player.durationMs)}
        </span>
      </div>
    </div>
  );
}

/**
 * Android story reader (`SongStory.kt` StoryReader) with the 1.0.15 narration
 * sync: the line being read is highlighted, the page turns by itself while the
 * narration plays, and tapping a timed line seeks there. Without a story audio
 * it is the plain reader (text + meanings), like old packs on the phone.
 */
function StoryReaderSim({ detail, draft, audioRemoved = false }: { detail: ProjectDetail; draft: DraftContent; audioRemoved?: boolean }): React.ReactElement {
  const { t } = useLang();
  // 1.0.60: with the pack's audio removed the phone shows the plain reader (no narration).
  const hasAudio = !!detail.media?.storyAudioFileName && !audioRemoved;
  const storyDuration = detail.media?.storyAudioDurationMs ?? 0;
  const player = usePlayer(detail.summary.projectId, storyDuration, undefined, "story-audio");
  const lines = useMemo(() => storyTimingLines(draft), [draft]);
  /* 1.0.30: story words borrowed from the lyrics are bold, the same text walk Android uses. */
  const heard = useMemo(() => songLexemes(draft), [draft]);
  const tokensOf = (pageIndex: number, lineIndex: number) => draft.story?.pages[pageIndex]?.lines[lineIndex]?.tokens ?? [];
  const timings = useMemo(() => resolveStoryTimings(draft, detail.storyMarks ?? [], storyDuration), [draft, detail.storyMarks, storyDuration]);
  const pageIndexes = useMemo(() => [...new Set(lines.map((line) => line.pageIndex))], [lines]);
  const [page, setPage] = useState(0);
  const [paper, setPaper] = useState(0);
  const [meaning, setMeaning] = useState(false);
  const active = hasAudio ? activeIndexAt(timings, player.ms) : -1;
  const activePage = active >= 0 ? pageIndexes.indexOf(lines[active].pageIndex) : -1;
  const timedCount = timings.filter((timing) => timing.startMs !== null).length;

  /* Auto page turn: while the narration plays, follow the line being read. */
  useEffect(() => {
    if (player.playing && activePage >= 0) setPage((current) => (current === activePage ? current : activePage));
  }, [activePage, player.playing]);

  const papers = ["#ffffff", "#f3e6c8", "#18191c"];
  const ink = paper === 2 ? "#ffffff" : "#252322";
  const current = pageIndexes[Math.min(page, pageIndexes.length - 1)] ?? 0;
  const progress = player.durationMs > 0 ? Math.min(100, (player.ms / player.durationMs) * 100) : 0;

  return (
    <div className="ph-story" style={{ background: papers[paper], color: ink }}>
      {hasAudio ? player.audio : null}
      <div className="ph-story-title" dir="auto">
        {draft.story?.title}
      </div>
      <div className="ph-story-page" dir="ltr">
        {lines.map((line, index) => {
          if (line.pageIndex !== current) return null;
          const timing = timings[index];
          const timed = timing?.startMs !== null && timing?.startMs !== undefined;
          return (
            <div
              key={line.id}
              className={`ph-story-line${index === active ? " is-active" : ""}${hasAudio && !timed ? " is-untimed" : ""}`}
              role={hasAudio && timed ? "button" : undefined}
              tabIndex={hasAudio && timed ? 0 : undefined}
              onClick={() => {
                if (!hasAudio || !timed) return;
                player.seek(timing.startMs as number);
                if (!player.playing) player.play();
              }}
              title={hasAudio ? (timed ? `${formatMs(timing.startMs)} → ${formatMs(timing.endMs)}` : t("زمان ندارد", "untimed")) : undefined}
            >
              <span className="ph-story-text">
                {storySegments(line.text, tokensOf(line.pageIndex, line.lineIndex), heard).map((segment, segmentIndex) =>
                  segment.bold ? (
                    <strong key={segmentIndex} className="ph-story-key">
                      {segment.text}
                    </strong>
                  ) : (
                    <React.Fragment key={segmentIndex}>{segment.text}</React.Fragment>
                  ),
                )}
              </span>
              {meaning && line.translationFa ? (
                <span className="ph-story-meaning" dir="rtl">
                  {line.translationFa}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="ph-story-nav">
        <button type="button" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page <= 0}>
          {t("قبلی", "Previous")}
        </button>
        <span>
          {Math.min(page, pageIndexes.length - 1) + 1} / {pageIndexes.length}
        </span>
        <button type="button" onClick={() => setPage((value) => Math.min(pageIndexes.length - 1, value + 1))} disabled={page >= pageIndexes.length - 1}>
          {t("بعدی", "Next")}
        </button>
        <button type="button" onClick={() => setMeaning((value) => !value)} className={meaning ? "is-on" : ""} title={t("معنی سطرها", "Line meanings")}>
          {t("معنی", "Meaning")}
        </button>
        <button type="button" onClick={() => setPaper((value) => (value + 1) % papers.length)} title={t("رنگ کاغذ", "Paper colour")}>
          ◐
        </button>
      </div>
      {hasAudio ? (
        <div className="ph-mini ph-story-bar" dir="ltr">
          <button type="button" className="ph-play small" onClick={player.toggle} aria-label={player.playing ? "pause" : "play"}>
            {player.playing ? "❚❚" : "▶"}
          </button>
          <div
            className="ph-progress"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              player.seek(((event.clientX - rect.left) / rect.width) * player.durationMs);
            }}
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <span className="ph-time">{formatMs(player.ms).slice(0, 5)}</span>
          <button type="button" className="ph-control" onClick={() => player.setSpeed(SPEEDS[(SPEEDS.indexOf(player.speed) + 1) % SPEEDS.length])}>
            {player.speed}×
          </button>
        </div>
      ) : null}
      {hasAudio && timedCount < lines.length ? (
        <div className="ph-warning ph-story-warning">
          {t(`فقط ${timedCount} از ${lines.length} سطر داستان زمان دارد — در تب «داستان» › «سینک با صوت» کامل کنید.`, `Only ${timedCount} of ${lines.length} story lines are timed — finish them in Story › Sync with audio.`)}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Android "Learn this line" bottom sheet (`LineLearningSheet.kt`): title, the
 * line and its translation, then Grammar / Notes / Sentences / Words pages. The content is
 * selected by `@shared/lineLearning`, the same rules the phone uses.
 */
function LineLearningSheet({
  draft,
  line,
  timings,
  onPlay,
  onClose,
}: {
  draft: DraftContent;
  line: DraftContent["lyrics"][number];
  timings: ResolvedTiming[];
  onPlay: (startMs: number, endMs: number) => void;
  onClose: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const sheet = useMemo(() => lineSheet(lineSheetIndex(draft), line), [draft, line]);
  const [tab, setTab] = useState<LineSheetTab>(sheet.initialTab);
  const hear = t("شنیدن در آهنگ", "Hear it in the song");
  const linesOf = (lexemeId: string): string[] =>
    draft.lyrics.filter((item) => item.tokens.some((token) => token.lexemeId === lexemeId)).map((item) => item.id);
  const tabs: { id: LineSheetTab; label: string; count: number }[] = [
    { id: "grammar", label: t("گرامر", "Grammar"), count: sheet.grammar.length },
    { id: "notes", label: t("نکته‌ها", "Notes"), count: sheet.notes.length },
    { id: "sentences", label: t("جمله‌ها", "Sentences"), count: sheet.sentences.length },
    { id: "words", label: t("لغات", "Words"), count: sheet.words.length },
  ];
  const count = tabs.find((item) => item.id === tab)?.count ?? 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ph-line-sheet-scrim" onClick={onClose}>
      <div className="ph-line-sheet" role="dialog" aria-label={t("یادگیری این خط", "Learn this line")} onClick={(event) => event.stopPropagation()}>
        <div className="ph-line-sheet-handle" />
        <div className="ph-line-sheet-head">
          <strong>{t("یادگیری این خط", "Learn this line")}</strong>
          <button type="button" className="ph-line-sheet-x" onClick={onClose} aria-label={t("بستن", "Close")}>
            ×
          </button>
        </div>
        <div className="ph-line-sheet-text" dir="ltr">
          {line.text}
        </div>
        <div className="ph-line-sheet-fa">{line.translationFa}</div>
        <div className="ph-pills ph-line-sheet-pills">
          {tabs.map((item) => (
            <button key={item.id} type="button" className={`ph-pill${tab === item.id ? " is-on" : ""}`} onClick={() => setTab(item.id)}>
              {item.label}
              <span className="ph-pill-count">{item.count}</span>
            </button>
          ))}
        </div>
        <div className="ph-line-sheet-body">
          {tab === "grammar"
            ? sheet.grammar.map((item) => (
                <article key={item.id} className="ph-card">
                  <span className="ph-chip">{item.tagFa}</span>
                  <strong>{item.titleFa}</strong>
                  <p>{item.bodyFa}</p>
                  {item.example?.text ? <Example text={item.example.text} fa={item.example.translationFa} /> : null}
                  {(item.tables ?? []).map((table, index) => (
                    <SongPhoneTable key={index} table={table} />
                  ))}
                  {item.takeawayFa ? <div className="ph-takeaway">💡 {item.takeawayFa}</div> : null}
                  <HearButton range={unitRange(item.lineIds?.length ? item.lineIds : [line.id], timings)} label={hear} onPlay={onPlay} />
                </article>
              ))
            : null}
          {tab === "notes"
            ? sheet.notes.map((note) => (
                <article key={note.id} className="ph-card">
                  <span className="ph-chip">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</span>
                  <strong>{note.titleFa}</strong>
                  <p>{note.bodyFa}</p>
                  <HearButton range={unitRange(note.lineIds?.length ? note.lineIds : [line.id], timings)} label={hear} onPlay={onPlay} />
                </article>
              ))
            : null}
          {tab === "sentences"
            ? sheet.sentences.map((phrase) => (
                <article key={phrase.id} className="ph-card">
                  <span className="ph-chip">{t(SENTENCE_KIND_LABELS[phrase.kind].fa, SENTENCE_KIND_LABELS[phrase.kind].en)}</span>
                  <div className="ph-card-head" dir="ltr">
                    <strong>{phrase.text}</strong>
                  </div>
                  <div>{phrase.translationFa}</div>
                  {phrase.literalFa ? <div className="ph-muted">{t("تحت‌اللفظی:", "Literally:")} {phrase.literalFa}</div> : null}
                  {phrase.contextFa ? <div className="ph-context">{phrase.contextFa}</div> : null}
                  <HearButton range={unitRange([phrase.lineId ?? line.id], timings)} label={hear} onPlay={onPlay} />
                </article>
              ))
            : null}
          {tab === "words"
            ? sheet.words.map((word, index) =>
                word.card ? (
                  <article key={word.card.lexemeId} className="ph-card">
                    <div className="ph-card-head" dir="ltr">
                      <strong>{word.card.lemma}</strong>
                      {word.card.ipa ? <span className="ph-ipa">{word.card.ipa}</span> : null}
                    </div>
                    {word.card.faReading ? <div className="ph-reading">{word.card.faReading}</div> : null}
                    <div>
                      {word.card.translationFa}
                      {word.card.partFa ? <span className="ph-line-sheet-part"> · {word.card.partFa}</span> : null}
                    </div>
                    <RelatedChips label={t("مترادف", "Synonyms")} kind="synonyms" items={word.card.synonyms} />
                    <RelatedChips label={t("متضاد", "Antonyms")} kind="antonyms" items={word.card.antonyms} />
                    {word.card.example?.text ? <Example text={word.card.example.text} fa={word.card.example.translationFa} /> : null}
                    {(word.card.tables ?? []).map((table, tableIndex) => (
                      <SongPhoneTable key={tableIndex} table={table} />
                    ))}
                    <HearButton range={unitRange(linesOf(word.card.lexemeId), timings)} label={hear} onPlay={onPlay} />
                  </article>
                ) : (
                  <article key={`gloss:${index}`} className="ph-card is-gloss" title={t("این کلمه کارت لغت ندارد؛ اندروید فقط ترجمهٔ توکن را نشان می‌دهد.", "No vocabulary card — Android shows only the token gloss.")}>
                    <div className="ph-card-head" dir="ltr">
                      <strong>{word.lemma}</strong>
                    </div>
                    <div>{word.translationFa}</div>
                  </article>
                ),
              )
            : null}
          {count === 0 ? (
            <p className="ph-line-sheet-empty">
              {sheet.foreign
                ? t("این خط به زبان دیگری است و آموزش داده نمی‌شود.", "This line is in another language and is not taught.")
                : t("برای این خط در این بخش محتوایی در دسترس نیست.", "Nothing is available for this line in this section.")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Learning cards of a song with "hear it in the song" — what each card plays on Android (see docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md). */
function SongCards({
  draft,
  timings,
  onPlay,
}: {
  draft: DraftContent;
  timings: ResolvedTiming[];
  onPlay: (startMs: number, endMs: number) => void;
}): React.ReactElement {
  const { t } = useLang();
  const hear = t("شنیدن در آهنگ", "Hear it in the song");
  const linesOf = (lexemeId: string): string[] =>
    draft.lyrics.filter((line) => line.tokens.some((token) => token.lexemeId === lexemeId)).map((line) => line.id);
  const one = (lineId?: string): string[] => (lineId ? [lineId] : []);
  return (
    <div className="ph-learning">
      {draft.vocabulary.length > 0 && <div className="ph-section-title">{t("لغات", "Words")}</div>}
      {draft.vocabulary.map((word) => (
        <article key={word.lexemeId} className="ph-card">
          <div className="ph-card-head" dir="ltr">
            <strong>{word.lemma}</strong>
            {word.ipa ? <span className="ph-ipa">{word.ipa}</span> : null}
          </div>
          {word.faReading ? <div className="ph-reading">{word.faReading}</div> : null}
          <div>{word.translationFa}</div>
          <RelatedChips label={t("مترادف", "Synonyms")} kind="synonyms" items={word.synonyms} />
          <RelatedChips label={t("متضاد", "Antonyms")} kind="antonyms" items={word.antonyms} />
          {(word.tables ?? []).map((table, index) => (
            <SongPhoneTable key={index} table={table} />
          ))}
          <HearButton range={unitRange(linesOf(word.lexemeId), timings)} label={hear} onPlay={onPlay} />
        </article>
      ))}
      {draft.grammar.length > 0 && <div className="ph-section-title">{t("گرامر", "Grammar")}</div>}
      {draft.grammar.map((item) => (
        <article key={item.id} className="ph-card">
          <strong>{item.titleFa}</strong>
          <p>{item.bodyFa}</p>
          {item.takeawayFa ? <div className="ph-takeaway">💡 {item.takeawayFa}</div> : null}
          <HearButton range={unitRange(item.lineIds, timings)} label={hear} onPlay={onPlay} />
        </article>
      ))}
      {draft.notes.length > 0 && <div className="ph-section-title">{t("نکته‌ها", "Notes")}</div>}
      {draft.notes.map((note) => (
        <article key={note.id} className="ph-card">
          <span className="ph-chip">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</span>
          <strong>{note.titleFa}</strong>
          <p>{note.bodyFa}</p>
          {note.lineIds?.length ? <HearButton range={unitRange(note.lineIds, timings)} label={hear} onPlay={onPlay} /> : null}
        </article>
      ))}
      {draft.sentences.length > 0 && <div className="ph-section-title">{t("جمله‌ها و اصطلاحات", "Sentences & expressions")}</div>}
      {draft.sentences.map((phrase) => (
        <article key={phrase.id} className="ph-card">
          <span className="ph-chip">{t(SENTENCE_KIND_LABELS[phrase.kind].fa, SENTENCE_KIND_LABELS[phrase.kind].en)}</span>
          <div className="ph-card-head" dir="ltr">
            <strong>{phrase.text}</strong>
          </div>
          <div>{phrase.translationFa}</div>
                  {phrase.literalFa ? <div className="ph-muted">{t("تحت‌اللفظی:", "Literally:")} {phrase.literalFa}</div> : null}
          {phrase.contextFa ? <div className="ph-context">{phrase.contextFa}</div> : null}
          <HearButton range={unitRange(one(phrase.lineId), timings)} label={hear} onPlay={onPlay} />
        </article>
      ))}
      {/* Practice v2 (1.0.61): the quiz and the listening games exactly as authored. */}
      <PracticeSim draft={draft} timings={timings} onPlay={onPlay} />
    </div>
  );
}
