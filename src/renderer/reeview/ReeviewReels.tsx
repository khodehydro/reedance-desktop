import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Clapperboard,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Layers,
  LayoutTemplate,
  Megaphone,
  Palette,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  Settings2,
  SkipBack,
  Subtitles,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { clipStatus, pickAudioTrack, type ReeviewCard } from "@shared/reeview";
import { clipViewCard, isCensored } from "@shared/reeviewCensor";
import { outputSize, REEL_FONTS, REEL_FORMATS, type ReelQuality, type ReelResolution } from "@shared/reels";
import {
  defaultRvReel,
  faDigits,
  isChipToken,
  newRvReelId,
  normalizeRvReel,
  rvBuildSrt,
  rvGainAt,
  rvLinesInRange,
  rvReelFileName,
  rvReelIssues,
  rvTemplateById,
  rvTimeline,
  RV_PALETTES,
  RV_REEL_LIMITS,
  RV_TEMPLATES,
  RV_VIDEO_SHAPES,
  withPalette,
  type RvAnimation,
  type RvChipStyle,
  type RvReelSpec,
  type RvReelsDoc,
  type RvSource,
  type RvTokenKeep,
  type RvTokenMode,
  type RvVideoShape,
} from "@shared/reeviewReels";
import { api, isMock } from "../api";
import { formatMs } from "../format";
import { useLang } from "../i18n";
import { claimTimelineUndo, undoKeyOf, UndoHistory } from "../undoHistory";
import { ColorField, Group, Range, Segmented } from "../components/ReelsTab";
import { Badge, Button, Field, Modal, Select, Spinner, TextInput, Toggle, useToast } from "../components/ui";
import { ReelExportCancelled, type ReelExportProgress } from "../reels/exportReel";
import { buildRvScene, drawRvFrame, drawRvSafeZones, loadRvBrand, loadRvFonts, type RvBrandMedia, type RvScene, type Sized } from "./reels/compositor";
import { exportRvReel, renderRvPng, rvFrameAt, sourceSecondsAt, type RvMediaSource } from "./reels/exportRvReel";
import type { ReeviewApi } from "./useReeview";

/**
 * ReeView social studio (Studio 1.0.54): reels for Instagram / TikTok /
 * Shorts made from a film card — the scene inside the app's share-card
 * design, the sentence and its meaning, and every element of the sentence
 * appearing one by one with its meaning. Reels are promotion only: they are
 * stored beside the project and never change the JSON or the pack.
 */

const PREVIEW_SHORT_SIDE = 540;
const SAVE_DELAY_MS = 500;
type SaveState = "saved" | "pending" | "saving" | "error";

function previewSize(spec: RvReelSpec): { width: number; height: number } {
  const full = outputSize(spec.formatId, "full");
  const scale = PREVIEW_SHORT_SIDE / Math.min(full.width, full.height);
  return { width: Math.round(full.width * scale), height: Math.round(full.height * scale) };
}

function short(text: string, max = 44): string {
  return text.length > max ? `${text.slice(0, max - 2)}…` : text;
}

/** Where the picture and the sound come from: the cut clip (what the app plays) or the linked film. */
function mediaSource(spec: RvReelSpec, card: ReeviewCard | undefined, state: ReeviewApi["state"]): RvMediaSource | null {
  if (!card || !state) return null;
  const clip = state.doc.clips[card.id];
  const clipUrl = state.urls.clips[card.id];
  const clipOk = !!clipUrl && !!clip && clipStatus(card, clip, state.doc.video?.key) === "ok";
  // 1.0.56: a censored card is made only from its cut clip (the film still has the censored scene), and the reel
  // works in clip time (see the view card in ReeviewReels), so the clip starts at 0.
  if (isCensored(card)) return clipOk && clip ? { url: clipUrl, offsetMs: 0, kind: "clip" } : null;
  const film = state.urls.video;
  const video = state.doc.video;
  const fromFilm = (): RvMediaSource | null =>
    film
      ? {
          url: film,
          offsetMs: 0,
          kind: "film",
          audioTrackId:
            video?.engine === "ffmpeg"
              ? undefined
              : (pickAudioTrack(video?.audioTracks ?? [], state.doc.draft.targetLanguage, video?.audioTrackId)?.id ?? undefined),
        }
      : null;
  const fromClip = (): RvMediaSource | null => (clipOk && clip ? { url: clipUrl, offsetMs: clip.startMs, kind: "clip" } : null);
  return spec.source === "film" ? (fromFilm() ?? fromClip()) : (fromClip() ?? fromFilm());
}

interface ExportState {
  progress: ReelExportProgress;
  controller: AbortController;
}

export function ReeviewReels({
  rv,
  projectId,
  selected,
  onSelect,
}: {
  rv: ReeviewApi;
  projectId: string;
  selected: string;
  onSelect: (cardId: string) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const { state, draft } = rv;
  const filmTitle = draft ? draft.title.fa || draft.title.en || draft.movieId : "";
  const film = useMemo(() => ({ title: filmTitle, cards: draft?.cards ?? [] }), [filmTitle, draft?.cards]);

  /* ----------------------------- documents ----------------------------- */
  const [doc, setDoc] = useState<RvReelsDoc | null>(null);
  const [currentId, setCurrentId] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const docRef = useRef<RvReelsDoc | null>(null);
  const saveTimer = useRef<number | null>(null);
  const history = useRef(new UndoHistory<RvReelsDoc, string>(200, 800));
  const [, setHistoryTick] = useState(0);
  const filmRef = useRef(film);
  filmRef.current = film;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const ready = !!draft;
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void api.reeview
      .loadReels(projectId)
      .then((loaded) => {
        if (!alive) return;
        let next = loaded;
        if (next.reels.length === 0)
          next = { version: 1, reels: [defaultRvReel(filmRef.current, { cardId: selectedRef.current, name: t("ریلز ۱", "Reel 1") })] };
        docRef.current = next;
        setDoc(next);
        setCurrentId(next.reels[0].id);
      })
      .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"));
    return () => {
      alive = false;
    };
  }, [projectId, ready, t, toast]);

  const persist = useCallback(
    (next: RvReelsDoc) => {
      setSaveState("pending");
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        setSaveState("saving");
        api.reeview
          .saveReels(projectId, next)
          .then(() => setSaveState(docRef.current === next ? "saved" : "pending"))
          .catch((error: unknown) => {
            setSaveState("error");
            toast.push(error instanceof Error ? error.message : String(error), "bad");
          });
      }, SAVE_DELAY_MS);
    },
    [projectId, toast],
  );

  useEffect(
    () => () => {
      if (saveTimer.current !== null && docRef.current) {
        window.clearTimeout(saveTimer.current);
        void api.reeview.saveReels(projectId, docRef.current).catch(() => undefined);
      }
    },
    [projectId],
  );

  const commitDoc = useCallback(
    (next: RvReelsDoc, meta: string, mergeable = true) => {
      const before = docRef.current;
      if (before) history.current.record(before, meta, Date.now(), mergeable);
      docRef.current = next;
      setDoc(next);
      setHistoryTick((value) => value + 1);
      persist(next);
    },
    [persist],
  );

  const spec = doc?.reels.find((reel) => reel.id === currentId) ?? doc?.reels[0] ?? null;

  const change = useCallback(
    (mutate: (current: RvReelSpec) => RvReelSpec, meta: string, mergeable = true) => {
      const current = docRef.current;
      if (!current) return;
      const target = current.reels.find((reel) => reel.id === currentId) ?? current.reels[0];
      if (!target) return;
      const updated = normalizeRvReel({ ...mutate(target), updatedAt: new Date().toISOString() }, target);
      commitDoc({ ...current, reels: current.reels.map((reel) => (reel.id === target.id ? updated : reel)) }, `${target.id}:${meta}`, mergeable);
    },
    [commitDoc, currentId],
  );

  const step = useCallback(
    (kind: "undo" | "redo") => {
      const current = docRef.current;
      if (!current) return;
      const entry = kind === "undo" ? history.current.undo(current) : history.current.redo(current);
      if (!entry) return;
      docRef.current = entry.state;
      setDoc(entry.state);
      const reelId = entry.meta.split(":")[0];
      if (entry.state.reels.some((reel) => reel.id === reelId)) setCurrentId(reelId);
      else if (!entry.state.reels.some((reel) => reel.id === currentId)) setCurrentId(entry.state.reels[0]?.id ?? "");
      setHistoryTick((value) => value + 1);
      persist(entry.state);
    },
    [currentId, persist],
  );

  // The tab owns Ctrl+Z while it is on screen (reels are not content: the ReeView history must not take it).
  useEffect(() => claimTimelineUndo(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const kind = undoKeyOf(event);
      if (!kind) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".modal-backdrop")) return;
      event.preventDefault();
      step(kind);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step]);

  /* ------------------------------- scene -------------------------------- */
  const [brand, setBrand] = useState<RvBrandMedia>({ mascot: null, mono: null, bazaar: null });
  useEffect(() => {
    let alive = true;
    void loadRvBrand().then((media) => {
      if (alive) setBrand(media);
    });
    return () => {
      alive = false;
    };
  }, []);

  const filmCard = spec && draft ? draft.cards.find((item) => item.id === spec.cardId) : undefined;
  const censored = filmCard ? isCensored(filmCard) : false;
  // A censored card is shown in its clip's time: the cuts are out, the sentences sit where the clip has them.
  const card = useMemo(() => (filmCard && censored ? clipViewCard(filmCard) : filmCard), [filmCard, censored]);
  const source = useMemo(() => (spec ? mediaSource(spec, filmCard, state) : null), [spec, filmCard, state]);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const sceneFor = useCallback(
    (size: { width: number; height: number }): RvScene | null =>
      spec && card && draft
        ? buildRvScene({
            spec,
            width: size.width,
            height: size.height,
            card,
            cards: draft.cards,
            speakers: draft.speakers.map((speaker) => ({ id: speaker.id, name: speaker.name })),
            filmTitle,
            media: brand,
          })
        : null,
    [brand, card, draft, filmTitle, spec],
  );

  const preview = spec ? previewSize(spec) : { width: 304, height: 540 };
  const previewWidth = preview.width;
  const previewHeight = preview.height;
  const scene = useMemo(() => sceneFor({ width: previewWidth, height: previewHeight }), [sceneFor, previewWidth, previewHeight]);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const [fontsReady, setFontsReady] = useState(0);
  const fontKey = spec ? `${spec.text.font}|${spec.text.faFont}` : "";
  const fontSample = card
    ? card.lines
        .slice(0, 3)
        .map((line) => `${line.text} ${line.translationFa}`)
        .join(" ")
    : "";
  const fontJob = useRef({ spec, fontSample });
  fontJob.current = { spec, fontSample };
  useEffect(() => {
    const job = fontJob.current;
    if (!fontKey || !job.spec) return;
    void loadRvFonts(job.spec, job.fontSample).then(() => setFontsReady((value) => value + 1));
  }, [fontKey]);

  /* ------------------------------ playback ------------------------------ */
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [safeZones, setSafeZones] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const timeRef = useRef(0);
  const clockRef = useRef(0);
  const total = scene?.timeline.totalMs ?? 0;

  const draw = useCallback(
    (tMs: number) => {
      const canvas = canvasRef.current;
      const current = sceneRef.current;
      if (!canvas || !current) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      const video = videoRef.current;
      const frame: Sized | null =
        video && video.readyState >= 2 && video.videoWidth > 0 ? { source: video, width: video.videoWidth, height: video.videoHeight } : null;
      drawRvFrame(context, current, tMs, frame);
      if (safeZones) drawRvSafeZones(context, current);
    },
    [safeZones],
  );

  useEffect(() => {
    if (!playing) draw(timeRef.current);
  }, [draw, playing, scene, fontsReady, timeMs]);

  const syncVideo = useCallback((tMs: number, play: boolean) => {
    const video = videoRef.current;
    const current = sceneRef.current;
    const media = sourceRef.current;
    if (!video || !current || !media) return;
    const inScene = tMs < current.timeline.sceneMs;
    const desired = sourceSecondsAt(current, media, tMs);
    if (Math.abs(video.currentTime - desired) > (play ? 0.3 : 0.02)) video.currentTime = desired;
    const gain = rvGainAt(current.spec, current.timeline, tMs);
    video.volume = Math.min(1, Math.max(0, gain));
    video.muted = gain <= 0;
    if (play && inScene && video.paused) void video.play().catch(() => undefined);
    if ((!play || !inScene) && !video.paused) video.pause();
  }, []);

  const seek = useCallback(
    (tMs: number) => {
      const clamped = Math.max(0, Math.min(total, tMs));
      timeRef.current = clamped;
      clockRef.current = performance.now() - clamped;
      setTimeMs(clamped);
      syncVideo(clamped, playing);
    },
    [playing, syncVideo, total],
  );

  const stop = useCallback(() => {
    setPlaying(false);
    videoRef.current?.pause();
  }, []);

  const play = useCallback(() => {
    if (!sceneRef.current) return;
    if (timeRef.current >= total - 50) timeRef.current = 0;
    clockRef.current = performance.now() - timeRef.current;
    syncVideo(timeRef.current, true);
    setPlaying(true);
  }, [syncVideo, total]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let raf = 0;
    const tick = (): void => {
      const current = sceneRef.current;
      if (!current) return;
      const video = videoRef.current;
      const media = sourceRef.current;
      let tMs: number;
      // The film drives the clock while it plays; the end card (and a missing picture) run on the wall clock.
      if (video && media && !video.paused && video.readyState >= 2 && timeRef.current < current.timeline.sceneMs - 60)
        tMs = video.currentTime * 1000 + media.offsetMs - current.timeline.startMs;
      else tMs = performance.now() - clockRef.current;
      clockRef.current = performance.now() - tMs;
      if (tMs >= current.timeline.totalMs) {
        if (loop) tMs = 0;
        else {
          timeRef.current = current.timeline.totalMs;
          setTimeMs(timeRef.current);
          stop();
          return;
        }
        clockRef.current = performance.now();
      }
      timeRef.current = Math.max(0, tMs);
      syncVideo(timeRef.current, true);
      draw(timeRef.current);
      if (frame % 6 === 0) setTimeMs(timeRef.current);
      frame += 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [draw, loop, playing, stop, syncVideo]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (event.code !== "Space" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target && (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName) || target.isContentEditable)) return;
      if (target?.closest?.(".modal-backdrop")) return;
      event.preventDefault();
      if (playing) stop();
      else play();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [play, playing, stop]);

  useEffect(() => {
    if (timeRef.current > total) seek(0);
  }, [seek, total]);

  /* ------------------------------- export ------------------------------- */
  const [exporting, setExporting] = useState<ExportState | null>(null);
  const [lastExport, setLastExport] = useState<{ path: string; warnings: string[]; codec: string; bytes: number; seconds: number } | null>(null);
  const movieId = draft?.movieId ?? projectId;

  const runExport = useCallback(async () => {
    if (!spec) return;
    stop();
    const controller = new AbortController();
    setExporting({ controller, progress: { stage: "prepare", fraction: 0 } });
    const started = performance.now();
    try {
      await loadRvFonts(
        spec,
        card
          ? card.lines
              .map((line) => `${line.text} ${line.translationFa}`)
              .join(" ")
              .slice(0, 2000)
          : "",
      );
      const full = sceneFor(outputSize(spec.formatId, spec.output.resolution));
      if (!full) throw new Error(t("کارت این ریلز پیدا نشد.", "This reel's card was not found."));
      const result = await exportRvReel({
        scene: full,
        source: sourceRef.current,
        signal: controller.signal,
        onProgress: (progress) => setExporting((current) => (current ? { ...current, progress } : current)),
      });
      const seconds = (performance.now() - started) / 1000;
      setExporting(null);
      const saved = await api.reels.saveOutput({ bytes: result.bytes, defaultName: rvReelFileName(movieId, spec, "mp4"), kind: "mp4" });
      if (saved) {
        setLastExport({
          path: saved,
          warnings: result.warnings,
          codec: `${result.videoCodec}${result.audioCodec ? ` + ${result.audioCodec}` : ""}`,
          bytes: result.bytes.byteLength,
          seconds,
        });
        toast.push(t("ویدیو ذخیره شد.", "The video was saved."), "ok");
      }
    } catch (error) {
      setExporting(null);
      if (error instanceof ReelExportCancelled) toast.push(t("خروجی لغو شد.", "Export cancelled."), "info");
      else toast.push(`${t("ساخت ویدیو ناموفق بود", "The video could not be made")}: ${error instanceof Error ? error.message : String(error)}`, "bad");
    }
  }, [card, movieId, sceneFor, spec, stop, t, toast]);

  const savePng = useCallback(async () => {
    if (!spec) return;
    try {
      await loadRvFonts(spec, fontSample);
      const full = sceneFor(outputSize(spec.formatId, "full"));
      if (!full) return;
      const media = sourceRef.current;
      const frame = media ? await rvFrameAt(full, media, timeRef.current).catch(() => null) : null;
      const bytes = await renderRvPng(full, timeRef.current, frame);
      const saved = await api.reels.saveOutput({ bytes, defaultName: rvReelFileName(movieId, spec, "png"), kind: "png" });
      if (saved) toast.push(t("تصویر کاور ذخیره شد.", "The still was saved."), "ok");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  }, [fontSample, movieId, sceneFor, spec, t, toast]);

  const saveSrt = useCallback(async () => {
    if (!spec || !card) return;
    const contents = rvBuildSrt(spec, card);
    if (!contents) {
      toast.push(t("در این بازه جمله‌ای برای زیرنویس نیست.", "No sentence for subtitles in this part."), "warn");
      return;
    }
    const saved = await api.app.saveTextFile({ defaultName: rvReelFileName(movieId, spec, "srt"), contents, filters: [{ name: "SRT", extensions: ["srt"] }] });
    if (saved) toast.push(t("زیرنویس ذخیره شد.", "Subtitles saved."), "ok");
  }, [card, movieId, spec, t, toast]);

  /* ------------------------------ reel list ----------------------------- */
  const addReel = useCallback(
    (copyOf?: RvReelSpec) => {
      const current = docRef.current;
      if (!current) return;
      if (current.reels.length >= RV_REEL_LIMITS.maxReels) {
        toast.push(t(`حداکثر ${faDigits(RV_REEL_LIMITS.maxReels)} ریلز برای هر فیلم.`, `At most ${RV_REEL_LIMITS.maxReels} reels per film.`), "warn");
        return;
      }
      const id = newRvReelId();
      const name = copyOf ? `${copyOf.name} (${t("کپی", "copy")})`.slice(0, RV_REEL_LIMITS.nameLength) : `${t("ریلز", "Reel")} ${current.reels.length + 1}`;
      const created: RvReelSpec = copyOf
        ? { ...structuredClone(copyOf), id, name, updatedAt: new Date().toISOString() }
        : defaultRvReel(filmRef.current, { id, name, cardId: selectedRef.current });
      commitDoc({ ...current, reels: [...current.reels, created] }, `${id}:add`, false);
      setCurrentId(id);
      seek(0);
    },
    [commitDoc, seek, t, toast],
  );

  /** One reel per card with the current design (cards that already have one are skipped). */
  const addForEveryCard = useCallback(() => {
    const current = docRef.current;
    if (!current || !spec || !draft) return;
    const covered = new Set(current.reels.map((reel) => reel.cardId));
    const room = RV_REEL_LIMITS.maxReels - current.reels.length;
    const missing = draft.cards.filter((item) => !covered.has(item.id)).slice(0, Math.max(0, room));
    if (missing.length === 0) {
      toast.push(t("همهٔ کارت‌ها ریلز دارند (یا سقف ریلزها پر است).", "Every card already has a reel (or the reel limit is reached)."), "info");
      return;
    }
    const now = Date.now();
    const made = missing.map((item, index) => ({
      ...structuredClone(spec),
      id: newRvReelId(now + index),
      name: `${item.id.replace("c-", t("صحنهٔ ", "Scene "))} · ${short(item.titleFa || item.titleEn, 40)}`.slice(0, RV_REEL_LIMITS.nameLength),
      cardId: item.id,
      lines: null,
      updatedAt: new Date(now).toISOString(),
    }));
    commitDoc({ ...current, reels: [...current.reels, ...made] }, `${made[0].id}:batch`, false);
    toast.push(
      t(`${faDigits(made.length)} ریلز با همین طراحی ساخته شد (Ctrl+Z برمی‌گرداند).`, `${made.length} reels made with this design (Ctrl+Z undoes).`),
      "ok",
    );
  }, [commitDoc, draft, spec, t, toast]);

  const removeReel = useCallback(() => {
    const current = docRef.current;
    if (!current || !spec) return;
    const rest = current.reels.filter((reel) => reel.id !== spec.id);
    const next = rest.length > 0 ? rest : [defaultRvReel(filmRef.current, { cardId: selectedRef.current, name: t("ریلز ۱", "Reel 1") })];
    commitDoc({ ...current, reels: next }, `${spec.id}:remove`, false);
    setCurrentId(next[0].id);
    toast.push(t("ریلز حذف شد (Ctrl+Z برمی‌گرداند).", "Reel removed (Ctrl+Z brings it back)."), "info");
  }, [commitDoc, spec, t, toast]);

  /* -------------------------------- views -------------------------------- */
  if (!draft || !state || !doc || !spec) {
    return (
      <div className="tab-body">
        <Spinner label={t("در حال بارگذاری ریلزها…", "Loading reels…")} />
      </div>
    );
  }

  const timeline = card ? rvTimeline(spec, card) : null;
  const partLines = card && timeline ? rvLinesInRange(card, timeline) : [];
  const clipOk = filmCard ? clipStatus(filmCard, state.doc.clips[filmCard.id], state.doc.video?.key) === "ok" && !!state.urls.clips[filmCard.id] : false;
  const issues = rvReelIssues(spec, card, { clipOk, filmUrl: !!state.urls.video && !censored }).filter(
    // The censored message below says it better than "no clip and no film".
    (issue) => !(censored && !clipOk && issue.en.startsWith("This card has no cut clip")),
  );
  if (censored && !clipOk)
    issues.unshift({
      level: "bad",
      fa: "این کارت سانسور دارد؛ ریلزش فقط از کلیپ بریده‌شده ساخته می‌شود. اول «برش همهٔ کارت‌ها» را بزنید.",
      en: "This card is censored; its reel is made only from the cut clip. Run «Cut all cards» first.",
    });
  const blocked = issues.some((issue) => issue.level === "bad");
  const out = outputSize(spec.formatId, spec.output.resolution);
  const bitsPerSecond =
    (((spec.output.quality === "very-high" ? 14 : spec.output.quality === "high" ? 8 : 4.5) * (out.width * out.height)) / (1080 * 1920)) *
      (spec.output.fps === 60 ? 1.5 : 1) *
      1_000_000 +
    192_000;
  const estimateMb = (bitsPerSecond * (total / 1000)) / 8 / 1024 / 1024;
  const exportFraction = exporting?.progress.fraction ?? 0;
  const cardOptions = draft.cards.map((item, index) => ({
    value: item.id,
    label: `${faDigits(index + 1)} · ${short(item.titleFa || item.titleEn, 36)} · ${formatMs(item.startMs).slice(0, 8)}`,
  }));
  const lineOptions = (card?.lines ?? []).map((line, index) => ({ value: line.id, label: `${String(index + 1).padStart(2, "0")} · ${short(line.text)}` }));
  const fromLine = spec.lines?.from ?? card?.lines[0]?.id ?? "";
  const toLine = spec.lines?.to ?? card?.lines[card.lines.length - 1]?.id ?? "";
  const cardSpan = card ? Math.max(1, card.endMs - card.startMs) : 1;
  const words = partLines.flatMap((line) =>
    line.tokens.filter((token) => isChipToken(token.surface)).map((token, index) => ({ key: `${line.id}-${index}`, token })),
  );
  const untranslated = words.filter((item) => !item.token.translationFa.trim()).length;
  const sourceLabel = !source
    ? t("بدون تصویر", "no picture")
    : source.kind === "clip"
      ? t("کلیپ بریده‌شدهٔ کارت", "the card's cut clip")
      : state.doc.video?.engine === "ffmpeg"
        ? t("نسخهٔ پیش‌نمایش فیلم", "the film's preview copy")
        : t("خود فیلم", "the film itself");

  const setPart = (from: string, to: string): void => change((current) => ({ ...current, lines: { from, to } }), "lines", false);

  return (
    <div className="tab-body reels-tab rv-reels" data-native-undo="">
      <div className="reels-toolbar">
        <Clapperboard size={18} aria-hidden="true" />
        <div className="reels-picker">
          <Select value={spec.id} onChange={(value) => setCurrentId(value)} options={doc.reels.map((reel) => ({ value: reel.id, label: reel.name }))} />
        </div>
        <div className="reels-name">
          <TextInput
            value={spec.name}
            onChange={(value) => change((current) => ({ ...current, name: value || current.name }), "name")}
            placeholder={t("نام ریلز", "Reel name")}
          />
        </div>
        <Button size="sm" icon={Plus} onClick={() => addReel()} title={t("ریلز تازه از کارت انتخاب‌شده", "New reel from the selected card")}>
          {t("ریلز تازه", "New reel")}
        </Button>
        <Button size="sm" icon={Copy} onClick={() => addReel(spec)}>
          {t("کپی", "Duplicate")}
        </Button>
        <Button
          size="sm"
          icon={Layers}
          onClick={addForEveryCard}
          title={t("برای هر کارتی که ریلز ندارد یک ریلز با همین طراحی بساز", "Make a reel with this design for every card without one")}
        >
          {t("برای همهٔ کارت‌ها", "For every card")}
        </Button>
        <Button size="sm" variant="ghost" icon={Trash2} onClick={removeReel} title={t("حذف این ریلز", "Delete this reel")} />
        <span className="reels-spacer" />
        <Button
          size="sm"
          variant="ghost"
          icon={Undo2}
          disabled={history.current.undoCount === 0}
          onClick={() => step("undo")}
          title={t("واگرد (Ctrl+Z)", "Undo (Ctrl+Z)")}
        />
        <Button
          size="sm"
          variant="ghost"
          icon={Redo2}
          disabled={history.current.redoCount === 0}
          onClick={() => step("redo")}
          title={t("ازنو (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")}
        />
        <Badge tone={saveState === "error" ? "bad" : saveState === "saved" ? "ok" : "muted"}>
          {saveState === "saved" ? t("ذخیره شد", "saved") : saveState === "error" ? t("ذخیره نشد", "not saved") : t("در حال ذخیره…", "saving…")}
        </Badge>
      </div>

      <div className="reels-layout">
        <div className="reels-stage">
          <div className={`reels-canvas-wrap reels-canvas-${spec.formatId}`}>
            <canvas
              ref={canvasRef}
              width={preview.width}
              height={preview.height}
              className="reels-canvas rv-reels-canvas"
              aria-label={t("پیش‌نمایش ریلز", "Reel preview")}
            />
          </div>
          <div className="reels-transport">
            <Button size="sm" variant="ghost" icon={SkipBack} onClick={() => seek(0)} title={t("ابتدای ریلز", "Reel start")} />
            <Button
              size="sm"
              variant="primary"
              icon={playing ? Pause : Play}
              onClick={() => (playing ? stop() : play())}
              title={t("پخش / توقف (Space)", "Play / pause (Space)")}
            />
            <input
              type="range"
              className="reels-scrub"
              min={0}
              max={Math.max(1, total)}
              step={10}
              value={Math.min(timeMs, total)}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label={t("زمان", "Time")}
            />
            <span className="reels-clock mono" dir="ltr">
              {formatMs(timeMs).slice(0, 8)} / {formatMs(total).slice(0, 8)}
            </span>
            <button
              type="button"
              className={`reels-icon-btn${loop ? " is-on" : ""}`}
              onClick={() => setLoop(!loop)}
              title={t("تکرار", "Loop")}
              aria-pressed={loop}
            >
              <Repeat size={15} />
            </button>
            <button
              type="button"
              className={`reels-icon-btn${safeZones ? " is-on" : ""}`}
              onClick={() => setSafeZones(!safeZones)}
              title={t("نمایش ناحیهٔ امن (رابط اینستاگرام/تیک‌تاک)", "Show safe zones (app interface)")}
              aria-pressed={safeZones}
            >
              {safeZones ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
          </div>
          <div className="reels-export">
            <Button variant="primary" icon={Download} onClick={() => void runExport()} disabled={!!exporting || blocked} full>
              {t("ساخت و ذخیرهٔ ویدیو MP4", "Render & save MP4")}
            </Button>
            <div className="row gap-sm">
              <Button size="sm" icon={Camera} onClick={() => void savePng()} disabled={!card}>
                {t("ذخیرهٔ این فریم (کاور)", "Save this frame (cover)")}
              </Button>
              <Button size="sm" icon={Subtitles} onClick={() => void saveSrt()} disabled={!card}>
                {t("زیرنویس SRT", "SRT subtitles")}
              </Button>
            </div>
            <p className="reels-meta">
              {out.width}×{out.height} · {spec.output.fps}fps · {(total / 1000).toFixed(1)}s · ≈{estimateMb.toFixed(estimateMb < 10 ? 1 : 0)} MB · {sourceLabel}
            </p>
            {lastExport ? (
              <div className="reels-last">
                <span className="mono" dir="ltr" title={lastExport.path}>
                  {lastExport.path.split(/[\\/]/).pop()}
                </span>
                <span>
                  {lastExport.codec} · {(lastExport.bytes / 1024 / 1024).toFixed(1)} MB · {lastExport.seconds.toFixed(0)}s
                </span>
                {!isMock ? (
                  <Button size="sm" variant="ghost" onClick={() => void api.app.showItemInFolder(lastExport.path)}>
                    {t("نمایش در پوشه", "Show in folder")}
                  </Button>
                ) : null}
                {lastExport.warnings.map((warning) => (
                  <span key={warning} className="reels-warn">
                    {warning}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          {issues.length > 0 ? (
            <ul className="reels-issues">
              {issues.map((issue) => (
                <li key={issue.en} className={`reels-issue is-${issue.level}`}>
                  {lang === "fa" ? issue.fa : issue.en}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="reels-controls">
          <Group title={t("قالب و ابعاد", "Template & size")} icon={LayoutTemplate}>
            <div className="reels-templates">
              {RV_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`reels-template rv-reel-template${spec.templateId === template.id ? " is-on" : ""}`}
                  onClick={() => change((current) => rvTemplateById(template.id).apply(current), "template", false)}
                >
                  <b>{lang === "fa" ? template.fa : template.en}</b>
                  <span>{lang === "fa" ? template.descriptionFa : template.descriptionEn}</span>
                </button>
              ))}
            </div>
            <div className="reels-formats">
              {REEL_FORMATS.map((format) => (
                <button
                  key={format.id}
                  type="button"
                  className={`reels-format rv-reel-format${spec.formatId === format.id ? " is-on" : ""}`}
                  onClick={() => change((current) => ({ ...current, formatId: format.id }), "format", false)}
                  title={lang === "fa" ? format.usesFa : format.usesEn}
                >
                  <span className="reels-format-shape" style={{ aspectRatio: `${format.width} / ${format.height}` }} />
                  <b>{lang === "fa" ? format.labelFa : format.labelEn}</b>
                  <span>{lang === "fa" ? format.usesFa : format.usesEn}</span>
                </button>
              ))}
            </div>
            <Toggle
              checked={spec.brand.safeArea}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, safeArea: value } }), "safe", false)}
              label={t("همه‌چیز داخل ناحیهٔ امن", "Keep everything inside the safe area")}
              hint={t(
                "دور از دکمه‌ها و کپشن اینستاگرام/تیک‌تاک؛ طرح کمی کوچک‌تر می‌شود.",
                "Away from the app's buttons and caption; the design gets a little smaller.",
              )}
            />
          </Group>

          <Group title={t("صحنه و بازه", "Scene & part")} icon={Film}>
            <Field label={t("کارت (صحنه)", "Card (scene)")}>
              <Select
                value={spec.cardId}
                onChange={(value) => {
                  change((current) => ({ ...current, cardId: value, lines: null }), "card", false);
                  onSelect(value);
                  seek(0);
                }}
                options={card ? cardOptions : [{ value: spec.cardId, label: `${spec.cardId} — ${t("پیدا نشد", "missing")}` }, ...cardOptions]}
              />
            </Field>
            {card ? (
              <>
                <div className="reels-songbar" aria-hidden="true">
                  {card.lines.map((line) => (
                    <span
                      key={line.id}
                      className="reels-songbar-line"
                      style={{
                        left: `${((line.startMs - card.startMs) / cardSpan) * 100}%`,
                        width: `${Math.max(0.5, ((line.endMs - line.startMs) / cardSpan) * 100)}%`,
                      }}
                    />
                  ))}
                  {timeline ? (
                    <span
                      className="reels-songbar-clip"
                      style={{ left: `${((timeline.startMs - card.startMs) / cardSpan) * 100}%`, width: `${(timeline.sceneMs / cardSpan) * 100}%` }}
                    />
                  ) : null}
                </div>
                <div className="reels-grid2">
                  <Field label={t("از جمله", "From sentence")}>
                    <Select value={fromLine} onChange={(value) => setPart(value, toLine)} options={lineOptions} />
                  </Field>
                  <Field label={t("تا جمله", "To sentence")}>
                    <Select value={toLine} onChange={(value) => setPart(fromLine, value)} options={lineOptions} />
                  </Field>
                </div>
                <div className="row gap-sm wrap">
                  <Button
                    size="sm"
                    variant={spec.lines ? "ghost" : "default"}
                    onClick={() => change((current) => ({ ...current, lines: null }), "lines", false)}
                  >
                    {t("کل کارت", "Whole card")}
                  </Button>
                  <Badge tone="muted">
                    {t(
                      `${faDigits(partLines.length)} جمله · ${faDigits(((timeline?.sceneMs ?? 0) / 1000).toFixed(1))} ثانیه`,
                      `${partLines.length} sentences · ${((timeline?.sceneMs ?? 0) / 1000).toFixed(1)} s`,
                    )}
                  </Badge>
                </div>
                {spec.lines ? (
                  <div className="reels-grid2">
                    <Range
                      label={t("فاصلهٔ قبل از جملهٔ اول", "Room before the first")}
                      value={spec.leadMs}
                      min={0}
                      max={RV_REEL_LIMITS.maxLeadMs}
                      step={50}
                      format={(value) => `${(value / 1000).toFixed(2)}s`}
                      onChange={(value) => change((current) => ({ ...current, leadMs: value }), "lead")}
                    />
                    <Range
                      label={t("فاصلهٔ بعد از جملهٔ آخر", "Room after the last")}
                      value={spec.tailMs}
                      min={0}
                      max={RV_REEL_LIMITS.maxLeadMs}
                      step={50}
                      format={(value) => `${(value / 1000).toFixed(2)}s`}
                      onChange={(value) => change((current) => ({ ...current, tailMs: value }), "tail")}
                    />
                  </div>
                ) : null}
              </>
            ) : null}
            <Field label={t("منبع تصویر و صدا", "Picture & sound from")} hint={t(`اکنون: ${sourceLabel}`, `Now: ${sourceLabel}`)}>
              <Segmented<RvSource>
                label={t("منبع", "Source")}
                value={spec.source}
                onChange={(value) => change((current) => ({ ...current, source: value }), "source", false)}
                options={[
                  { value: "clip", label: t("کلیپ بریده‌شده", "Cut clip") },
                  { value: "film", label: t("فیلم اصلی", "Original film") },
                ]}
              />
            </Field>
            <Field label={t("قاب تصویر", "Picture shape")}>
              <Segmented<RvVideoShape>
                label={t("قاب تصویر", "Picture shape")}
                value={spec.video.shape}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, shape: value } }), "shape", false)}
                options={RV_VIDEO_SHAPES.map((shape) => ({ value: shape.id, label: lang === "fa" ? shape.fa : shape.en }))}
              />
            </Field>
            <div className="reels-grid2">
              <Range
                label={t("بزرگ‌نمایی", "Zoom")}
                value={spec.video.zoom}
                min={1}
                max={2.5}
                step={0.05}
                format={(value) => `${value.toFixed(2)}×`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, zoom: value } }), "zoom")}
              />
              <Range
                label={t("گردی گوشه", "Corner radius")}
                value={spec.video.radius}
                min={0}
                max={120}
                step={2}
                format={(value) => `${value}px`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, radius: value } }), "radius")}
              />
              <Range
                label={t("کادر افقی", "Focus left/right")}
                value={spec.video.focusX}
                min={-1}
                max={1}
                step={0.05}
                format={(value) => value.toFixed(2)}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, focusX: value } }), "focus-x")}
              />
              <Range
                label={t("کادر عمودی", "Focus up/down")}
                value={spec.video.focusY}
                min={-1}
                max={1}
                step={0.05}
                format={(value) => value.toFixed(2)}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, focusY: value } }), "focus-y")}
              />
              <Range
                label={t("تیرگی تصویر", "Darken picture")}
                value={spec.video.dim}
                min={0}
                max={0.8}
                step={0.05}
                format={(value) => `${Math.round(value * 100)}%`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, dim: value } }), "dim")}
              />
              <Range
                label={t("بلندی صدای فیلم", "Film volume")}
                value={spec.video.volume}
                min={0}
                max={1.5}
                step={0.05}
                format={(value) => `${Math.round(value * 100)}%`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, volume: value } }), "volume")}
              />
              <Range
                label={t("محوشدن آغاز", "Fade in")}
                value={spec.video.fadeInMs}
                min={0}
                max={3000}
                step={50}
                format={(value) => `${(value / 1000).toFixed(2)}s`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, fadeInMs: value } }), "fade-in")}
              />
              <Range
                label={t("محوشدن پایان", "Fade out")}
                value={spec.video.fadeOutMs}
                min={0}
                max={4000}
                step={50}
                format={(value) => `${(value / 1000).toFixed(2)}s`}
                onChange={(value) => change((current) => ({ ...current, video: { ...current.video, fadeOutMs: value } }), "fade-out")}
              />
            </div>
          </Group>

          <Group title={t("رنگ‌ها", "Colours")} icon={Palette}>
            <div className="rv-palettes" role="radiogroup" aria-label={t("پالت", "Palette")}>
              {RV_PALETTES.map((palette) => (
                <button
                  key={palette.id}
                  type="button"
                  role="radio"
                  aria-checked={spec.palette.id === palette.id}
                  className={`rv-palette${spec.palette.id === palette.id ? " is-on" : ""}`}
                  title={lang === "fa" ? palette.fa : palette.en}
                  onClick={() => change((current) => withPalette(current, palette.id), "palette", false)}
                >
                  <span style={{ background: palette.background }}>
                    <i style={{ background: palette.card }} />
                    <i style={{ background: palette.badge }} />
                  </span>
                  <b>{lang === "fa" ? palette.fa : palette.en}</b>
                </button>
              ))}
            </div>
            <p className="field-hint">
              {t(
                "مثل کارت اشتراک خط در اپ؛ هر رنگ را جدا هم می‌توانید عوض کنید (پالت سفارشی).",
                "Like the app's share-line card; each colour can also be changed (custom palette).",
              )}
            </p>
            <div className="reels-grid2">
              <ColorField
                label={t("پس‌زمینه", "Background")}
                value={spec.palette.background}
                onChange={(value) => change((current) => ({ ...current, palette: { ...current.palette, id: "custom", background: value } }), "c-bg")}
              />
              <ColorField
                label={t("رنگ برند و دعوت", "Brand & call to action")}
                value={spec.palette.accent}
                onChange={(value) => change((current) => ({ ...current, palette: { ...current.palette, id: "custom", accent: value } }), "c-accent")}
              />
              <ColorField
                label={t("کارت", "Card")}
                value={spec.palette.card}
                onChange={(value) => change((current) => ({ ...current, palette: { ...current.palette, id: "custom", card: value } }), "c-card")}
              />
              <ColorField
                label={t("رنگ تأکید (کلمه‌ها)", "Highlight (words)")}
                value={spec.palette.badge}
                onChange={(value) => change((current) => ({ ...current, palette: { ...current.palette, id: "custom", badge: value } }), "c-badge")}
              />
            </div>
          </Group>

          <Group title={t("جمله، معنی و فونت", "Sentence, meaning & font")} icon={Type}>
            <Field label={t("فونت جمله و کلمه‌ها", "Sentence & word font")}>
              <div className="reels-fonts">
                {REEL_FONTS.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    className={`reels-font rv-reel-font${spec.text.font === face.id ? " is-on" : ""}`}
                    style={{ fontFamily: face.family, fontWeight: face.bold }}
                    onClick={() => change((current) => ({ ...current, text: { ...current.text, font: face.id } }), "font", false)}
                    title={lang === "fa" ? face.noteFa : face.noteEn}
                  >
                    <b>Aa</b>
                    <span>{face.label}</span>
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t("فونت فارسی (معنی، عنوان‌ها، برند)", "Persian font (meanings, titles, brand)")}>
              <div className="reels-fonts">
                {REEL_FONTS.map((face) => (
                  <button
                    key={face.id}
                    type="button"
                    className={`reels-font rv-reel-fafont${spec.text.faFont === face.id ? " is-on" : ""}`}
                    style={{ fontFamily: face.family, fontWeight: face.bold }}
                    onClick={() => change((current) => ({ ...current, text: { ...current.text, faFont: face.id } }), "fa-font", false)}
                    title={lang === "fa" ? face.noteFa : face.noteEn}
                  >
                    <b>اب</b>
                    <span>{face.label}</span>
                  </button>
                ))}
              </div>
            </Field>
            <div className="reels-grid2">
              <Range
                label={t("اندازهٔ جمله", "Sentence size")}
                value={spec.text.sentenceSize}
                min={24}
                max={110}
                step={1}
                format={(value) => `${value}px`}
                onChange={(value) => change((current) => ({ ...current, text: { ...current.text, sentenceSize: value } }), "s-size")}
              />
              <Range
                label={t("اندازهٔ معنی", "Meaning size")}
                value={spec.text.meaningSize}
                min={20}
                max={90}
                step={1}
                format={(value) => `${value}px`}
                onChange={(value) => change((current) => ({ ...current, text: { ...current.text, meaningSize: value } }), "m-size")}
              />
              <Range
                label={t("بیشترین سطر جمله", "Sentence rows (max)")}
                value={spec.text.maxRows}
                min={1}
                max={3}
                step={1}
                onChange={(value) => change((current) => ({ ...current, text: { ...current.text, maxRows: value } }), "rows")}
              />
            </div>
            <Toggle
              checked={spec.text.showMeaning}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, showMeaning: value } }), "show-meaning", false)}
              label={t("معنی فارسی جمله", "The sentence's Persian meaning")}
            />
            <Toggle
              checked={spec.text.showSpeaker}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, showSpeaker: value } }), "speaker", false)}
              label={t("نام گوینده بالای جمله", "Speaker name over the sentence")}
            />
            <Toggle
              checked={spec.text.karaoke}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, karaoke: value } }), "karaoke", false)}
              label={t("رنگی‌شدن کلمهٔ در حال نمایش در جمله", "Colour the current word in the sentence")}
              hint={t("کلمه‌های بعدی کم‌رنگ می‌مانند تا نوبتشان برسد.", "The next words stay faint until their turn.")}
            />
          </Group>

          <Group title={t("کلمه‌ها یکی‌یکی با معنی", "Words one by one with meaning")} icon={Settings2}>
            <Field label={t("کدام کلمه‌ها", "Which words")}>
              <Segmented<RvTokenMode>
                label={t("کدام کلمه‌ها", "Which words")}
                value={spec.tokens.mode}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, mode: value } }), "t-mode", false)}
                options={[
                  { value: "sequence", label: t("همه، یکی‌یکی", "All, one by one") },
                  { value: "all", label: t("همه با هم", "All together") },
                  { value: "vocab", label: t("فقط واژه‌های کارت", "Card vocabulary only") },
                  { value: "off", label: t("خاموش", "Off") },
                ]}
              />
            </Field>
            <Field label={t("نمایش", "Display")}>
              <Segmented<RvTokenKeep>
                label={t("نمایش", "Display")}
                value={spec.tokens.keep}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, keep: value } }), "t-keep", false)}
                options={[
                  { value: "stack", label: t("کنار هم می‌مانند", "They stay side by side") },
                  { value: "single", label: t("فقط کلمهٔ تازه (بزرگ)", "Only the newest (big)") },
                ]}
              />
            </Field>
            <Field label={t("ظاهر کلمه‌ها", "Chip style")}>
              <Segmented<RvChipStyle>
                label={t("ظاهر کلمه‌ها", "Chip style")}
                value={spec.tokens.style}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, style: value } }), "t-style", false)}
                options={[
                  { value: "soft", label: t("ملایم", "Soft") },
                  { value: "solid", label: t("پررنگ", "Solid") },
                  { value: "outline", label: t("خطی", "Outline") },
                  { value: "glass", label: t("شیشه‌ای", "Glass") },
                ]}
              />
            </Field>
            <Field label={t("حرکت ورود", "Entrance")}>
              <Segmented<RvAnimation>
                label={t("حرکت ورود", "Entrance")}
                value={spec.tokens.animation}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, animation: value } }), "t-anim", false)}
                options={[
                  { value: "pop", label: t("پرش", "Pop") },
                  { value: "rise", label: t("بالا آمدن", "Rise") },
                  { value: "fade", label: t("محو", "Fade") },
                ]}
              />
            </Field>
            <div className="reels-grid2">
              <Range
                label={t("اندازهٔ کلمه", "Word size")}
                value={spec.tokens.size}
                min={20}
                max={120}
                step={1}
                format={(value) => `${value}px`}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, size: value } }), "t-size")}
              />
              <Range
                label={t("بیشترین ردیف", "Rows (max)")}
                value={spec.tokens.maxRows}
                min={1}
                max={4}
                step={1}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, maxRows: value } }), "t-rows")}
              />
              <Range
                label={t("مکث پیش از کلمهٔ اول", "Wait before the first")}
                value={spec.tokens.leadMs}
                min={0}
                max={2000}
                step={50}
                format={(value) => `${(value / 1000).toFixed(2)}s`}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, leadMs: value } }), "t-lead")}
              />
              <Range
                label={t("پخش در طول جمله", "Spread over the sentence")}
                value={spec.tokens.spread}
                min={0.3}
                max={1}
                step={0.05}
                format={(value) => `${Math.round(value * 100)}%`}
                onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, spread: value } }), "t-spread")}
              />
            </div>
            <Toggle
              checked={spec.tokens.showMeaning}
              onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, showMeaning: value } }), "t-meaning", false)}
              label={t("معنی فارسی زیر هر کلمه", "Persian meaning under each word")}
            />
            <Toggle
              checked={spec.tokens.highlightVocab}
              onChange={(value) => change((current) => ({ ...current, tokens: { ...current.tokens, highlightVocab: value } }), "t-vocab", false)}
              label={t("واژه‌های کارت پررنگ‌تر", "Card vocabulary stands out")}
            />
            {words.length ? (
              <div className="rv-reel-words" aria-label={t("کلمه‌های این بازه", "Words in this part")}>
                {words.slice(0, 80).map(({ key, token }) => (
                  <span key={key} className={`rv-reel-word${token.translationFa.trim() ? "" : " is-missing"}`} title={token.translationEn}>
                    <b dir="auto">{token.surface}</b>
                    <i>{token.translationFa || "—"}</i>
                  </span>
                ))}
              </div>
            ) : null}
            {untranslated > 0 ? (
              <p className="field-hint">
                {t(
                  `${faDigits(untranslated)} کلمه معنی ندارد؛ در زبانهٔ «محتوا» کامل کنید.`,
                  `${untranslated} word(s) have no meaning; complete them in the Content tab.`,
                )}
              </p>
            ) : null}
          </Group>

          <Group title={t("برند، دعوت و پایان", "Brand, call to action & end card")} icon={Megaphone}>
            <Toggle
              checked={spec.brand.header}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, header: value } }), "header", false)}
              label={t("نشان ری‌دنس و نام برند بالا", "Reedance mascot and wordmark on top")}
            />
            <div className="reels-grid2">
              <Field label={t("نام برند", "Wordmark")}>
                <TextInput
                  value={spec.brand.brandText}
                  onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, brandText: value } }), "brand-text")}
                  dir="ltr"
                />
              </Field>
              <Field label={t("شعار", "Tagline")}>
                <TextInput
                  value={spec.brand.tagline}
                  onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, tagline: value } }), "tagline")}
                  dir="rtl"
                />
              </Field>
            </div>
            <Toggle
              checked={spec.brand.cta}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, cta: value } }), "cta", false)}
              label={t("کپسول «از بازار دانلود کنید»", "The “get it on Bazaar” capsule")}
            />
            <Field label={t("متن دعوت", "Call-to-action text")}>
              <TextInput
                value={spec.brand.ctaText}
                onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaText: value } }), "cta-text")}
                dir="rtl"
              />
            </Field>
            <Toggle
              checked={spec.brand.footer}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, footer: value } }), "footer", false)}
              label={t("پانویس کارت: نام فیلم و «صحنهٔ N از M»", "Card footer: film title and “scene N of M”")}
            />
            <Toggle
              checked={spec.brand.progress}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, progress: value } }), "progress", false)}
              label={t("نوار پیشرفت", "Progress bar")}
            />
            <Field label={t("تیتر آغاز (قلاب)", "Opening headline (hook)")} hint={t("خالی = بدون تیتر", "Empty = none")}>
              <TextInput
                value={spec.brand.hook}
                onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, hook: value } }), "hook")}
                dir="rtl"
              />
            </Field>
            <Range
              label={t("مدت تیتر", "Headline time")}
              value={spec.brand.hookMs}
              min={0}
              max={10000}
              step={100}
              format={(value) => `${(value / 1000).toFixed(1)}s`}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, hookMs: value } }), "hook-ms")}
            />
            <Toggle
              checked={spec.brand.outro}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, outro: value } }), "outro", false)}
              label={t("کارت پایانی", "End card")}
            />
            {spec.brand.outro ? (
              <>
                <Range
                  label={t("مدت کارت پایانی", "End card time")}
                  value={spec.brand.outroMs}
                  min={1000}
                  max={RV_REEL_LIMITS.maxOutroMs}
                  step={100}
                  format={(value) => `${(value / 1000).toFixed(1)}s`}
                  onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, outroMs: value } }), "outro-ms")}
                />
                <div className="reels-grid2">
                  <Field label={t("عنوان پایانی", "End title")}>
                    <TextInput
                      value={spec.brand.outroTitle}
                      onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, outroTitle: value } }), "outro-title")}
                    />
                  </Field>
                  <Field label={t("زیرعنوان پایانی", "End subtitle")}>
                    <TextInput
                      value={spec.brand.outroSubtitle}
                      onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, outroSubtitle: value } }), "outro-sub")}
                      dir="rtl"
                    />
                  </Field>
                </div>
              </>
            ) : null}
            <Field label={t("واترمارک گوشه", "Corner watermark")} hint={t("مثلاً آیدی اینستاگرام؛ خالی = بدون", "e.g. your Instagram handle; empty = none")}>
              <TextInput
                value={spec.brand.watermark}
                onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, watermark: value } }), "watermark")}
                dir="ltr"
              />
            </Field>
          </Group>

          <Group title={t("خروجی", "Output")} icon={Download} open={false}>
            <Field label={t("فریم بر ثانیه", "Frame rate")}>
              <Segmented<"30" | "60">
                label="fps"
                value={String(spec.output.fps) as "30" | "60"}
                onChange={(value) => change((current) => ({ ...current, output: { ...current.output, fps: value === "60" ? 60 : 30 } }), "fps", false)}
                options={[
                  { value: "30", label: "30" },
                  { value: "60", label: "60" },
                ]}
              />
            </Field>
            <Field label={t("کیفیت", "Quality")}>
              <Segmented<ReelQuality>
                label={t("کیفیت", "Quality")}
                value={spec.output.quality}
                onChange={(value) => change((current) => ({ ...current, output: { ...current.output, quality: value } }), "quality", false)}
                options={[
                  { value: "medium", label: t("معمولی", "Medium") },
                  { value: "high", label: t("بالا", "High") },
                  { value: "very-high", label: t("خیلی بالا", "Very high") },
                ]}
              />
            </Field>
            <Field label={t("وضوح", "Resolution")}>
              <Segmented<ReelResolution>
                label={t("وضوح", "Resolution")}
                value={spec.output.resolution}
                onChange={(value) => change((current) => ({ ...current, output: { ...current.output, resolution: value } }), "resolution", false)}
                options={[
                  { value: "full", label: "1080p" },
                  { value: "720", label: "720p" },
                ]}
              />
            </Field>
          </Group>
        </div>
      </div>

      {source ? (
        <video
          key={source.url}
          ref={videoRef}
          className="reels-hidden-video"
          src={source.url}
          crossOrigin="anonymous"
          playsInline
          preload="auto"
          onLoadedMetadata={() => syncVideo(timeRef.current, false)}
          onSeeked={() => {
            if (!playing) draw(timeRef.current);
          }}
          onLoadedData={() => {
            if (!playing) draw(timeRef.current);
          }}
        />
      ) : null}

      <Modal
        open={!!exporting}
        title={t("در حال ساخت ویدیو", "Rendering the video")}
        onClose={() => exporting?.controller.abort()}
        footer={
          <Button variant="danger" onClick={() => exporting?.controller.abort()}>
            {t("لغو", "Cancel")}
          </Button>
        }
      >
        <div className="stack">
          <div className="reels-progress">
            <span style={{ width: `${Math.round(exportFraction * 100)}%` }} />
          </div>
          <p>
            {exporting?.progress.stage === "prepare"
              ? t("آماده‌سازی…", "Preparing…")
              : exporting?.progress.stage === "audio"
                ? t("آماده‌سازی صدای صحنه…", "Preparing the scene's sound…")
                : exporting?.progress.stage === "video"
                  ? `${t("فریم", "Frame")} ${exporting.progress.frame ?? 0} / ${exporting.progress.frames ?? 0}`
                  : t("نهایی‌سازی فایل…", "Finishing the file…")}{" "}
            · {Math.round(exportFraction * 100)}%
          </p>
          <p className="field-hint">
            {t("ساخت روی پردازندهٔ همین رایانه انجام می‌شود؛ پنجره را باز نگه دارید.", "Rendering runs on this computer; keep the window open.")}
          </p>
        </div>
      </Modal>
    </div>
  );
}
