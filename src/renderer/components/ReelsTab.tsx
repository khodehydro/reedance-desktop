import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookA,
  Camera,
  Clapperboard,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Images,
  LayoutTemplate,
  Megaphone,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  SkipBack,
  Subtitles,
  Trash2,
  Type,
  Undo2,
  WandSparkles,
  X,
} from "lucide-react";
import {
  buildSrt,
  clipDuration,
  clipFromLines,
  defaultReelSpec,
  linesInClip,
  newReelId,
  normalizeReelSpec,
  outputSize,
  reelFileName,
  reelIssues,
  REEL_FONTS,
  REEL_FORMATS,
  REEL_LIMITS,
  REEL_TEMPLATES,
  scheduleCards,
  songGainAt,
  suggestClip,
  templateById,
  videoTimeAt,
  type ReelAssetRef,
  type ReelSpec,
  type ReelsDoc,
} from "@shared/reels";
import type { ProjectContent, ProjectDetail, ReelAsset } from "@shared/types";
import { api, isMock } from "../api";
import { formatMs, parseTimecode } from "../format";
import { useLang } from "../i18n";
import { claimTimelineUndo, undoKeyOf, UndoHistory } from "../undoHistory";
import { drawReelFrame, drawSafeZones, loadReelFonts, type ReelScene, type Sized } from "../reels/compositor";
import { exportReel, ReelExportCancelled, renderReelPng, videoFrameAt, type ReelExportProgress } from "../reels/exportReel";
import { reelSource, type ReelSource } from "../reels/reelData";
import { Badge, Button, Callout, Field, Modal, Select, Spinner, TextInput, Toggle, useToast } from "./ui";

/**
 * Reels / social content builder (Studio 1.0.45).
 *
 * Builds short promotion videos from a part of the song: background video,
 * images or the cover, the timed lines with their meaning, word cards,
 * a hook title, branding and an end card — then exports an MP4 (plus a PNG
 * still and an SRT). Reels never change the project content or the pack.
 */

const PREVIEW_SHORT_SIDE = 540;
const SAVE_DELAY_MS = 500;
const SWATCHES = ["#ffffff", "#f5c518", "#ff5c5c", "#4cd9a0", "#5aa9ff", "#c084fc", "#ff8a3d", "#111111"];

type SaveState = "saved" | "pending" | "saving" | "error";

interface ExportState {
  progress: ReelExportProgress;
  controller: AbortController;
}

function previewSize(spec: ReelSpec): { width: number; height: number } {
  const full = outputSize(spec.formatId, "full");
  const scale = PREVIEW_SHORT_SIDE / Math.min(full.width, full.height);
  return { width: Math.round(full.width * scale), height: Math.round(full.height * scale) };
}

async function loadBitmap(url: string): Promise<Sized | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    return { source: bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    return null;
  }
}

function lineLabel(index: number, text: string): string {
  const short = text.length > 42 ? `${text.slice(0, 40)}…` : text;
  return `${String(index + 1).padStart(2, "0")} · ${short}`;
}

/** Fraction slider with a % read-out. */
export function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}): React.ReactElement {
  return (
    <label className="reels-range">
      <span className="reels-range-head">
        <span>{label}</span>
        <b>{format ? format(value) : String(value)}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}): React.ReactElement {
  return (
    <div className="reels-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={`reels-seg-btn${value === option.value ? " is-on" : ""}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }): React.ReactElement {
  return (
    <div className="reels-color">
      <span className="field-label">{label}</span>
      <div className="reels-swatches">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            className={`reels-swatch${value === swatch ? " is-on" : ""}`}
            style={{ background: swatch }}
            title={swatch}
            aria-label={swatch}
            onClick={() => onChange(swatch)}
          />
        ))}
        <input type="color" className="reels-color-input" value={value} onChange={(event) => onChange(event.target.value.toLowerCase())} aria-label={label} />
      </div>
    </div>
  );
}

export function Group({
  title,
  icon: Icon,
  children,
  open = true,
}: {
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  children: React.ReactNode;
  open?: boolean;
}): React.ReactElement {
  return (
    <details className="reels-group" open={open}>
      <summary>
        <Icon size={15} />
        <span>{title}</span>
      </summary>
      <div className="reels-group-body">{children}</div>
    </details>
  );
}

function TimeInput({ value, onCommit, label }: { value: number; onCommit: (ms: number) => void; label: string }): React.ReactElement {
  const [draft, setDraft] = useState(formatMs(value));
  useEffect(() => setDraft(formatMs(value)), [value]);
  return (
    <label className="reels-time">
      <span className="field-label">{label}</span>
      <input
        className="input mono"
        dir="ltr"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          const parsed = parseTimecode(draft);
          if (parsed === null) setDraft(formatMs(value));
          else onCommit(parsed);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") (event.target as HTMLInputElement).blur();
        }}
      />
    </label>
  );
}

export function ReelsTab({
  detail,
  content,
  onOpenTimeline,
}: {
  detail: ProjectDetail;
  content: ProjectContent;
  onOpenTimeline: () => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const projectId = detail.summary.projectId;
  const source: ReelSource = useMemo(() => reelSource(detail, content), [detail, content]);
  const songContext = useMemo(() => ({ title: source.title, artist: source.artist, durationMs: source.durationMs, lines: source.lines }), [source]);

  /* ----------------------------- documents ----------------------------- */
  const [doc, setDoc] = useState<ReelsDoc | null>(null);
  const [currentId, setCurrentId] = useState<string>("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const docRef = useRef<ReelsDoc | null>(null);
  const saveTimer = useRef<number | null>(null);
  const history = useRef(new UndoHistory<ReelsDoc, string>(200, 800));
  const [, setHistoryTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void api.reels
      .load(projectId)
      .then((loaded) => {
        if (!alive) return;
        let next = loaded;
        if (next.reels.length === 0) next = { version: 1, reels: [defaultReelSpec(songContext, { name: t("ریلز ۱", "Reel 1") })] };
        docRef.current = next;
        setDoc(next);
        setCurrentId(next.reels[0].id);
      })
      .catch((error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const persist = useCallback(
    (next: ReelsDoc) => {
      setSaveState("pending");
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        setSaveState("saving");
        api.reels
          .save(projectId, next)
          .then(() => setSaveState(docRef.current === next ? "saved" : "pending"))
          .catch((error: unknown) => {
            setSaveState("error");
            toast.push(error instanceof Error ? error.message : String(error), "bad");
          });
      }, SAVE_DELAY_MS);
    },
    [projectId, toast],
  );

  // Flush a pending save when leaving the tab.
  useEffect(
    () => () => {
      if (saveTimer.current !== null && docRef.current) {
        window.clearTimeout(saveTimer.current);
        void api.reels.save(projectId, docRef.current).catch(() => undefined);
      }
    },
    [projectId],
  );

  const commitDoc = useCallback(
    (next: ReelsDoc, meta: string, mergeable = true) => {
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
    (mutate: (current: ReelSpec) => ReelSpec, meta: string, mergeable = true) => {
      const current = docRef.current;
      if (!current) return;
      const target = current.reels.find((reel) => reel.id === currentId) ?? current.reels[0];
      if (!target) return;
      const updated = normalizeReelSpec({ ...mutate(target), updatedAt: new Date().toISOString() }, target, source.durationMs || undefined);
      commitDoc({ ...current, reels: current.reels.map((reel) => (reel.id === target.id ? updated : reel)) }, `${target.id}:${meta}`, mergeable);
    },
    [commitDoc, currentId, source.durationMs],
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

  // The tab owns Ctrl+Z while it is on screen (reels are not content: the content history must not take it).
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

  /* ------------------------------- assets ------------------------------- */
  const [assets, setAssets] = useState<Record<string, ReelAsset>>({});
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const refs = useMemo(() => {
    if (!doc) return [] as ReelAssetRef[];
    const list: ReelAssetRef[] = [];
    for (const reel of doc.reels) {
      if (reel.background.video) list.push(reel.background.video);
      list.push(...reel.background.images);
      if (reel.brand.logo) list.push(reel.brand.logo);
    }
    return list;
  }, [doc]);
  const refKey = [...new Set(refs.map((ref) => ref.assetId))].sort().join(",");
  useEffect(() => {
    const unknown = refs.filter((ref) => !assets[ref.assetId] && !missing.has(ref.assetId));
    if (unknown.length === 0) return;
    void api.reels.describe(unknown).then((found) => {
      setAssets((current) => ({ ...current, ...Object.fromEntries(found.map((asset) => [asset.assetId, asset])) }));
      const foundIds = new Set(found.map((asset) => asset.assetId));
      const gone = unknown.filter((ref) => !foundIds.has(ref.assetId)).map((ref) => ref.assetId);
      if (gone.length) setMissing((current) => new Set([...current, ...gone]));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refKey]);

  const bitmaps = useRef(new Map<string, Promise<Sized | null>>());
  const [media, setMedia] = useState<{ cover: Sized | null; images: (Sized | null)[]; logo: Sized | null }>({ cover: null, images: [], logo: null });
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!detail.media?.coverPath && !detail.summary.audio?.hasCover) {
      setCoverUrl(null);
      return;
    }
    void api.media
      .playUrl(projectId, "cover")
      .then((url) => setCoverUrl(url ? `${url}${url.startsWith("rdmedia:") ? `?v=${detail.media?.coverSha256 ?? ""}` : ""}` : null));
  }, [projectId, detail.media?.coverPath, detail.media?.coverSha256, detail.summary.audio?.hasCover]);

  const bitmapFor = useCallback((key: string, url: string | undefined): Promise<Sized | null> => {
    if (!url) return Promise.resolve(null);
    const cached = bitmaps.current.get(key);
    if (cached) return cached;
    const pending = loadBitmap(url);
    bitmaps.current.set(key, pending);
    return pending;
  }, []);

  const imageKey = spec ? spec.background.images.map((image) => image.assetId).join(",") : "";
  const logoId = spec?.brand.logo?.assetId ?? "";
  useEffect(() => {
    if (!spec) return;
    let alive = true;
    void (async () => {
      const [cover, logo, ...images] = await Promise.all([
        coverUrl ? bitmapFor(`cover:${coverUrl}`, coverUrl) : Promise.resolve(null),
        logoId ? bitmapFor(logoId, assets[logoId]?.url) : Promise.resolve(null),
        ...spec.background.images.map((image) => bitmapFor(image.assetId, assets[image.assetId]?.url)),
      ]);
      if (alive) setMedia({ cover, logo, images });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageKey, logoId, coverUrl, assets]);

  const [importing, setImporting] = useState<"video" | "image" | "logo" | null>(null);
  const importMedia = useCallback(
    async (kind: "video" | "image" | "logo", files?: File[]) => {
      setImporting(kind);
      try {
        const found = await api.reels.importMedia(kind === "video" ? "video" : "image", files);
        if (found.length === 0) {
          if (isMock && kind === "video")
            toast.push(t("پیش‌نمایش مرورگر: یک فایل ویدیو را روی این بخش رها کنید.", "Browser preview: drop a video file onto this area."), "info");
          return;
        }
        setAssets((current) => ({ ...current, ...Object.fromEntries(found.map((asset) => [asset.assetId, asset])) }));
        const refsOf = found.map((asset) => ({ assetId: asset.assetId, name: asset.name }));
        if (kind === "video")
          change((current) => ({ ...current, background: { ...current.background, mode: "video", video: refsOf[0], videoOffsetMs: 0 } }), "video", false);
        else if (kind === "logo") change((current) => ({ ...current, brand: { ...current.brand, logo: refsOf[0] } }), "logo", false);
        else
          change(
            (current) => ({
              ...current,
              background: { ...current.background, mode: "images", images: [...current.background.images, ...refsOf].slice(0, REEL_LIMITS.maxImages) },
            }),
            "images",
            false,
          );
      } catch (error) {
        toast.push(error instanceof Error ? error.message : String(error), "bad");
      } finally {
        setImporting(null);
      }
    },
    [change, t, toast],
  );

  /* ------------------------------- scene -------------------------------- */
  const cards = useMemo(() => (spec ? scheduleCards(spec, source.lines, source.highlightIds, source.words) : []), [spec, source]);
  const highlight = useMemo(() => {
    const ids = new Set(cards.map((card) => card.word.lexemeId));
    if (spec && spec.cards.source === "highlights") for (const id of source.highlightIds) ids.add(id);
    return ids;
  }, [cards, spec, source.highlightIds]);

  const sceneFor = useCallback(
    (size: { width: number; height: number }): ReelScene | null =>
      spec
        ? {
            spec,
            width: size.width,
            height: size.height,
            lines: source.lines,
            cards,
            highlight,
            song: { title: source.title, artist: source.artist },
            media,
          }
        : null,
    [cards, highlight, media, source, spec],
  );

  const preview = spec ? previewSize(spec) : { width: 304, height: 540 };
  const scene = useMemo(() => sceneFor(preview), [sceneFor, preview.width, preview.height]); // eslint-disable-line react-hooks/exhaustive-deps
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const [fontsReady, setFontsReady] = useState(0);
  const fontKey = spec?.text.font ?? "";
  useEffect(() => {
    if (!spec) return;
    void loadReelFonts(
      spec,
      source.lines
        .slice(0, 3)
        .map((line) => `${line.text} ${line.translationFa}`)
        .join(" "),
    ).then(() => setFontsReady((value) => value + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey]);

  /* ------------------------------ playback ------------------------------ */
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [timeMs, setTimeMs] = useState(0);
  const timeRef = useRef(0);
  const [safeZones, setSafeZones] = useState(false);
  const [videoMs, setVideoMs] = useState(0);
  const total = spec ? clipDuration(spec) : 0;

  useEffect(() => {
    if (!detail.media) return;
    void api.media
      .playUrl(projectId, "audio")
      .then((url) => setAudioUrl(url ? `${url}${url.startsWith("rdmedia:") ? `?v=${detail.media?.audioSha256 ?? ""}` : ""}` : null));
  }, [projectId, detail.media, detail.media?.audioSha256]);

  const videoAsset = spec?.background.mode === "video" && spec.background.video ? assets[spec.background.video.assetId] : undefined;

  const draw = useCallback(
    (tMs: number) => {
      const canvas = canvasRef.current;
      const current = sceneRef.current;
      if (!canvas || !current) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      const video = videoRef.current;
      const frame: Sized | null =
        video && video.readyState >= 2 && current.spec.background.mode === "video"
          ? { source: video, width: video.videoWidth, height: video.videoHeight }
          : null;
      drawReelFrame(context, current, tMs, frame);
      if (safeZones) drawSafeZones(context, current);
    },
    [safeZones],
  );

  // Still frame whenever something changes while paused.
  useEffect(() => {
    if (!playing) draw(timeRef.current);
  }, [draw, playing, scene, fontsReady, timeMs]);

  const syncVideo = useCallback(
    (tMs: number, play: boolean) => {
      const video = videoRef.current;
      const current = sceneRef.current;
      if (!video || !current || current.spec.background.mode !== "video" || !videoMs) return;
      const desired = videoTimeAt(current.spec, tMs, videoMs) / 1000;
      if (Math.abs(video.currentTime - desired) > (play ? 0.3 : 0.02)) video.currentTime = desired;
      video.volume = Math.min(1, current.spec.background.videoVolume);
      video.muted = current.spec.background.videoVolume <= 0;
      if (play && video.paused) void video.play().catch(() => undefined);
      if (!play && !video.paused) video.pause();
    },
    [videoMs],
  );

  const seek = useCallback(
    (tMs: number) => {
      const clamped = Math.max(0, Math.min(total, tMs));
      timeRef.current = clamped;
      setTimeMs(clamped);
      const audio = audioRef.current;
      if (audio && spec) audio.currentTime = (spec.clip.startMs + clamped) / 1000;
      syncVideo(clamped, playing);
    },
    [playing, spec, syncVideo, total],
  );

  const stop = useCallback(() => {
    setPlaying(false);
    audioRef.current?.pause();
    videoRef.current?.pause();
  }, []);

  const play = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !spec) return;
    if (timeRef.current >= total - 50) timeRef.current = 0;
    audio.currentTime = (spec.clip.startMs + timeRef.current) / 1000;
    audio.volume = songGainAt(spec, timeRef.current);
    void audio.play().then(
      () => setPlaying(true),
      (error: unknown) => toast.push(error instanceof Error ? error.message : String(error), "bad"),
    );
  }, [spec, toast, total]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = (): void => {
      const audio = audioRef.current;
      const current = sceneRef.current;
      if (!audio || !current) return;
      const tMs = audio.currentTime * 1000 - current.spec.clip.startMs;
      if (tMs >= clipDuration(current.spec)) {
        if (loop) {
          audio.currentTime = current.spec.clip.startMs / 1000;
          timeRef.current = 0;
        } else {
          timeRef.current = clipDuration(current.spec);
          setTimeMs(timeRef.current);
          stop();
          return;
        }
      } else {
        timeRef.current = Math.max(0, tMs);
      }
      audio.volume = songGainAt(current.spec, timeRef.current);
      syncVideo(timeRef.current, true);
      draw(timeRef.current);
      if (frame % 6 === 0) setTimeMs(timeRef.current);
      frame += 1;
      raf = requestAnimationFrame(tick);
    };
    let raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [draw, loop, playing, stop, syncVideo]);

  // Space toggles playback (outside text fields).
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

  // Keep the playhead inside the clip when the clip changes.
  useEffect(() => {
    if (timeRef.current > total) seek(0);
  }, [seek, total]);

  /* ------------------------------- export ------------------------------- */
  const [exporting, setExporting] = useState<ExportState | null>(null);
  const songBuffer = useRef<{ sha: string; buffer: AudioBuffer } | null>(null);
  const [lastExport, setLastExport] = useState<{ path: string; warnings: string[]; codec: string; bytes: number; seconds: number } | null>(null);

  const decodeSong = useCallback(async (): Promise<AudioBuffer> => {
    const sha = detail.media?.audioSha256 ?? "";
    if (songBuffer.current && songBuffer.current.sha === sha) return songBuffer.current.buffer;
    const bytes = await api.media.bytes(projectId, "audio");
    if (!bytes) throw new Error(t("فایل صوتی پیدا نشد.", "The audio file was not found."));
    const decoder = new OfflineAudioContext(2, 1, 48_000);
    const buffer = await decoder.decodeAudioData(bytes.slice(0));
    songBuffer.current = { sha, buffer };
    return buffer;
  }, [detail.media?.audioSha256, projectId, t]);

  const runExport = useCallback(async () => {
    if (!spec) return;
    stop();
    const controller = new AbortController();
    setExporting({ controller, progress: { stage: "prepare", fraction: 0 } });
    const started = performance.now();
    try {
      await loadReelFonts(
        spec,
        source.lines
          .map((line) => `${line.text} ${line.translationFa}`)
          .join(" ")
          .slice(0, 2000),
      );
      const size = outputSize(spec.formatId, spec.output.resolution);
      const full = sceneFor(size);
      if (!full) throw new Error("no reel");
      const song = await decodeSong();
      let video: Blob | null = null;
      if (spec.background.mode === "video" && videoAsset) video = await (await fetch(videoAsset.url)).blob();
      const result = await exportReel({
        scene: full,
        song,
        video,
        signal: controller.signal,
        onProgress: (progress) => setExporting((current) => (current ? { ...current, progress } : current)),
      });
      const seconds = (performance.now() - started) / 1000;
      setExporting(null);
      const saved = await api.reels.saveOutput({ bytes: result.bytes, defaultName: reelFileName(detail.summary.songId, spec, "mp4"), kind: "mp4" });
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
  }, [decodeSong, detail.summary.songId, sceneFor, source.lines, spec, stop, t, toast, videoAsset]);

  const savePng = useCallback(async () => {
    if (!spec) return;
    try {
      await loadReelFonts(spec, "");
      const size = outputSize(spec.formatId, "full");
      const full = sceneFor(size);
      if (!full) return;
      let frame: Sized | null = null;
      if (spec.background.mode === "video" && videoAsset)
        frame = await videoFrameAt(await (await fetch(videoAsset.url)).blob(), spec, timeRef.current, size.width, size.height);
      const bytes = await renderReelPng(full, timeRef.current, frame);
      const saved = await api.reels.saveOutput({ bytes, defaultName: reelFileName(detail.summary.songId, spec, "png"), kind: "png" });
      if (saved) toast.push(t("تصویر کاور ذخیره شد.", "The still was saved."), "ok");
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  }, [detail.summary.songId, sceneFor, spec, t, toast, videoAsset]);

  const saveSrt = useCallback(async () => {
    if (!spec) return;
    const contents = buildSrt(source.lines, spec);
    if (!contents) {
      toast.push(t("در این بازه سطری برای زیرنویس نیست.", "No line for subtitles in this range."), "warn");
      return;
    }
    const saved = await api.app.saveTextFile({
      defaultName: reelFileName(detail.summary.songId, spec, "srt"),
      contents,
      filters: [{ name: "SRT", extensions: ["srt"] }],
    });
    if (saved) toast.push(t("زیرنویس ذخیره شد.", "Subtitles saved."), "ok");
  }, [detail.summary.songId, source.lines, spec, t, toast]);

  /* ------------------------------ reel list ----------------------------- */
  const addReel = useCallback(
    (copyOf?: ReelSpec) => {
      const current = docRef.current;
      if (!current) return;
      if (current.reels.length >= REEL_LIMITS.maxReels) {
        toast.push(t("حداکثر ۵۰ ریلز برای هر پروژه.", "At most 50 reels per project."), "warn");
        return;
      }
      const id = newReelId();
      const name = copyOf ? `${copyOf.name} (${t("کپی", "copy")})`.slice(0, REEL_LIMITS.nameLength) : `${t("ریلز", "Reel")} ${current.reels.length + 1}`;
      const created: ReelSpec = copyOf
        ? { ...structuredClone(copyOf), id, name, updatedAt: new Date().toISOString() }
        : defaultReelSpec(songContext, { id, name });
      commitDoc({ ...current, reels: [...current.reels, created] }, `${id}:add`, false);
      setCurrentId(id);
      seek(0);
    },
    [commitDoc, seek, songContext, t, toast],
  );

  const removeReel = useCallback(() => {
    const current = docRef.current;
    if (!current || !spec) return;
    const rest = current.reels.filter((reel) => reel.id !== spec.id);
    const next = rest.length > 0 ? rest : [defaultReelSpec(songContext, { name: t("ریلز ۱", "Reel 1") })];
    commitDoc({ ...current, reels: next }, `${spec.id}:remove`, false);
    setCurrentId(next[0].id);
    toast.push(t("ریلز حذف شد (Ctrl+Z برمی‌گرداند).", "Reel removed (Ctrl+Z brings it back)."), "info");
  }, [commitDoc, songContext, spec, t, toast]);

  /* -------------------------------- views -------------------------------- */
  if (!detail.media) {
    return (
      <div className="tab-body">
        <Callout tone="warn" title={t("ابتدا فایل صوتی آهنگ را انتخاب کنید", "Select the song audio first")}>
          {t("ریلز از بخشی از آهنگ و سطرهای زمان‌دار ساخته می‌شود.", "A reel is made from a part of the song and its timed lines.")}
        </Callout>
      </div>
    );
  }
  if (!doc || !spec) {
    return (
      <div className="tab-body">
        <Spinner label={t("در حال بارگذاری ریلزها…", "Loading reels…")} />
      </div>
    );
  }

  const clipLines = linesInClip(source.lines, spec);
  const issues = reelIssues(spec, source.lines, { hasCover: !!media.cover, cards: cards.length });
  const out = outputSize(spec.formatId, spec.output.resolution);
  const firstLine = clipLines[0]?.id ?? "";
  const lastLine = clipLines[clipLines.length - 1]?.id ?? "";
  const bitsPerSecond =
    (((spec.output.quality === "very-high" ? 14 : spec.output.quality === "high" ? 8 : 4.5) * (out.width * out.height)) / (1080 * 1920)) *
      (spec.output.fps === 60 ? 1.5 : 1) *
      1_000_000 +
    192_000;
  const estimateMb = (bitsPerSecond * (total / 1000)) / 8 / 1024 / 1024;
  const wordsInClip = [
    ...new Set(clipLines.flatMap((line) => line.tokens.map((token) => token.lexemeId).filter((id): id is string => !!id && source.words.has(id)))),
  ];
  const otherWords = [...source.words.keys()].filter((id) => !wordsInClip.includes(id));
  const lineOptions = source.lines.map((line, index) => ({ value: line.id, label: lineLabel(index, line.text) }));
  const songTotal = Math.max(1, source.durationMs);
  const exportFraction = exporting?.progress.fraction ?? 0;

  return (
    <div className="tab-body reels-tab" data-native-undo>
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
        <Button size="sm" icon={Plus} onClick={() => addReel()}>
          {t("ریلز تازه", "New reel")}
        </Button>
        <Button size="sm" icon={Copy} onClick={() => addReel(spec)}>
          {t("کپی", "Duplicate")}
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
        {/* ------------------------------ stage ------------------------------ */}
        <div className="reels-stage">
          <div className={`reels-canvas-wrap reels-canvas-${spec.formatId}`}>
            <canvas ref={canvasRef} width={preview.width} height={preview.height} className="reels-canvas" aria-label={t("پیش‌نمایش ریلز", "Reel preview")} />
          </div>
          <div className="reels-transport">
            <Button size="sm" variant="ghost" icon={SkipBack} onClick={() => seek(0)} title={t("ابتدای بازه", "Clip start")} />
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
            <Button variant="primary" icon={Download} onClick={() => void runExport()} disabled={!!exporting} full>
              {t("ساخت و ذخیرهٔ ویدیو MP4", "Render & save MP4")}
            </Button>
            <div className="row gap-sm">
              <Button size="sm" icon={Camera} onClick={() => void savePng()}>
                {t("ذخیرهٔ این فریم (کاور)", "Save this frame (cover)")}
              </Button>
              <Button size="sm" icon={Subtitles} onClick={() => void saveSrt()}>
                {t("زیرنویس SRT", "SRT subtitles")}
              </Button>
            </div>
            <p className="reels-meta">
              {out.width}×{out.height} · {spec.output.fps}fps · {(total / 1000).toFixed(1)}s · ≈{estimateMb.toFixed(estimateMb < 10 ? 1 : 0)} MB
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
          {source.lines.length === 0 ? (
            <Button size="sm" variant="ghost" onClick={onOpenTimeline}>
              {t("رفتن به تایم‌لاین", "Open the timeline")}
            </Button>
          ) : null}
        </div>

        {/* ----------------------------- controls ---------------------------- */}
        <div className="reels-controls">
          <Group title={t("قالب و ابعاد", "Template & size")} icon={LayoutTemplate}>
            <div className="reels-templates">
              {REEL_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  className={`reels-template${spec.templateId === template.id ? " is-on" : ""}`}
                  onClick={() => change((current) => templateById(template.id).apply(current), "template", false)}
                >
                  <b>{lang === "fa" ? template.labelFa : template.labelEn}</b>
                  <span>{lang === "fa" ? template.descriptionFa : template.descriptionEn}</span>
                </button>
              ))}
            </div>
            <div className="reels-formats">
              {REEL_FORMATS.map((format) => (
                <button
                  key={format.id}
                  type="button"
                  className={`reels-format${spec.formatId === format.id ? " is-on" : ""}`}
                  onClick={() => change((current) => ({ ...current, formatId: format.id }), "format", false)}
                  title={lang === "fa" ? format.usesFa : format.usesEn}
                >
                  <span className="reels-format-shape" style={{ aspectRatio: `${format.width} / ${format.height}` }} />
                  <b>{lang === "fa" ? format.labelFa : format.labelEn}</b>
                  <span>{lang === "fa" ? format.usesFa : format.usesEn}</span>
                </button>
              ))}
            </div>
          </Group>

          <Group title={t("بخش آهنگ", "Song part")} icon={Music}>
            <div className="reels-songbar" aria-hidden="true">
              {source.lines.map((line) => (
                <span
                  key={line.id}
                  className="reels-songbar-line"
                  style={{ left: `${(line.startMs / songTotal) * 100}%`, width: `${Math.max(0.3, ((line.endMs - line.startMs) / songTotal) * 100)}%` }}
                />
              ))}
              <span className="reels-songbar-clip" style={{ left: `${(spec.clip.startMs / songTotal) * 100}%`, width: `${(total / songTotal) * 100}%` }} />
            </div>
            <div className="reels-grid2">
              <Field label={t("از سطر", "From line")}>
                <Select
                  value={firstLine}
                  onChange={(value) => {
                    const clip = clipFromLines(source.lines, value, lastLine || value, source.durationMs);
                    if (clip) change((current) => ({ ...current, clip: { ...current.clip, ...clip } }), "clip", false);
                  }}
                  options={firstLine ? lineOptions : [{ value: "", label: "—" }, ...lineOptions]}
                />
              </Field>
              <Field label={t("تا سطر", "To line")}>
                <Select
                  value={lastLine}
                  onChange={(value) => {
                    const clip = clipFromLines(source.lines, firstLine || value, value, source.durationMs);
                    if (clip) change((current) => ({ ...current, clip: { ...current.clip, ...clip } }), "clip", false);
                  }}
                  options={lastLine ? lineOptions : [{ value: "", label: "—" }, ...lineOptions]}
                />
              </Field>
              <TimeInput
                label={t("شروع", "Start")}
                value={spec.clip.startMs}
                onCommit={(ms) => change((current) => ({ ...current, clip: { ...current.clip, startMs: ms } }), "clip-start", false)}
              />
              <TimeInput
                label={t("پایان", "End")}
                value={spec.clip.endMs}
                onCommit={(ms) => change((current) => ({ ...current, clip: { ...current.clip, endMs: ms } }), "clip-end", false)}
              />
            </div>
            <div className="row gap-sm wrap">
              <Button
                size="sm"
                icon={WandSparkles}
                onClick={() => {
                  const clip = suggestClip(source.lines, source.durationMs);
                  change((current) => ({ ...current, clip: { ...current.clip, ...clip } }), "clip", false);
                  seek(0);
                }}
              >
                {t("پیشنهاد خودکار (~۲۰ ثانیه)", "Suggest (~20 s)")}
              </Button>
              {[15, 30, 60].map((seconds) => (
                <Button
                  key={seconds}
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    change(
                      (current) => ({ ...current, clip: { ...current.clip, endMs: Math.min(source.durationMs, current.clip.startMs + seconds * 1000) } }),
                      "clip",
                      false,
                    )
                  }
                >
                  {seconds}s
                </Button>
              ))}
              <Badge tone="muted">
                {clipLines.length} {t("سطر", "lines")} · {(total / 1000).toFixed(1)}s
              </Badge>
            </div>
            <Range
              label={t("محوشدن ابتدا", "Fade in")}
              value={spec.clip.fadeInMs}
              min={0}
              max={3000}
              step={100}
              format={(value) => `${(value / 1000).toFixed(1)}s`}
              onChange={(value) => change((current) => ({ ...current, clip: { ...current.clip, fadeInMs: value } }), "fade-in")}
            />
            <Range
              label={t("محوشدن انتها", "Fade out")}
              value={spec.clip.fadeOutMs}
              min={0}
              max={5000}
              step={100}
              format={(value) => `${(value / 1000).toFixed(1)}s`}
              onChange={(value) => change((current) => ({ ...current, clip: { ...current.clip, fadeOutMs: value } }), "fade-out")}
            />
            <Range
              label={t("بلندی آهنگ", "Song volume")}
              value={spec.clip.songVolume}
              min={0}
              max={1}
              step={0.05}
              format={(value) => `${Math.round(value * 100)}%`}
              onChange={(value) => change((current) => ({ ...current, clip: { ...current.clip, songVolume: value } }), "song-volume")}
            />
          </Group>

          <Group title={t("پس‌زمینه", "Background")} icon={Film}>
            <Segmented
              label={t("نوع پس‌زمینه", "Background type")}
              value={spec.background.mode}
              onChange={(mode) => change((current) => ({ ...current, background: { ...current.background, mode } }), "bg-mode", false)}
              options={[
                { value: "video", label: t("ویدیو", "Video") },
                { value: "images", label: t("تصویر(ها)", "Image(s)") },
                { value: "cover", label: t("کاور آهنگ", "Song cover") },
                { value: "color", label: t("رنگ", "Colour") },
              ]}
            />
            {spec.background.mode === "video" ? (
              <div
                className="reels-drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const files = [...event.dataTransfer.files];
                  if (files.length) void importMedia("video", files.slice(0, 1));
                }}
              >
                {spec.background.video ? (
                  <div className="reels-asset">
                    <Film size={15} />
                    <span className="mono" dir="ltr">
                      {spec.background.video.name}
                    </span>
                    {missing.has(spec.background.video.assetId) ? <Badge tone="bad">{t("فایل پیدا نشد", "file missing")}</Badge> : null}
                    {videoMs ? <Badge tone="muted">{formatMs(videoMs).slice(0, 5)}</Badge> : null}
                    <button
                      type="button"
                      className="reels-icon-btn"
                      onClick={() => change((current) => ({ ...current, background: { ...current.background, video: null } }), "video", false)}
                      aria-label={t("برداشتن", "Remove")}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <p>{t("ویدیو را اینجا رها کنید یا انتخاب کنید (mp4، mov، webm).", "Drop a video here or choose one (mp4, mov, webm).")}</p>
                )}
                <Button size="sm" icon={Film} onClick={() => void importMedia("video")} disabled={importing !== null}>
                  {importing === "video"
                    ? t("در حال کپی…", "Copying…")
                    : spec.background.video
                      ? t("تعویض ویدیو", "Replace video")
                      : t("انتخاب ویدیو", "Choose video")}
                </Button>
                {spec.background.video ? (
                  <>
                    <Range
                      label={t("شروع از ثانیهٔ ویدیو", "Start inside the video")}
                      value={Math.min(spec.background.videoOffsetMs, Math.max(0, videoMs - 100))}
                      min={0}
                      max={Math.max(100, videoMs - 100)}
                      step={100}
                      format={(value) => `${(value / 1000).toFixed(1)}s`}
                      onChange={(value) => change((current) => ({ ...current, background: { ...current.background, videoOffsetMs: value } }), "video-offset")}
                    />
                    <Range
                      label={t("صدای خود ویدیو زیر آهنگ", "Video's own sound under the song")}
                      value={spec.background.videoVolume}
                      min={0}
                      max={1}
                      step={0.05}
                      format={(value) => (value === 0 ? t("بی‌صدا", "muted") : `${Math.round(value * 100)}%`)}
                      onChange={(value) => change((current) => ({ ...current, background: { ...current.background, videoVolume: value } }), "video-volume")}
                    />
                    {videoMs > 0 && videoMs - spec.background.videoOffsetMs < total ? (
                      <p className="field-hint">{t("ویدیو کوتاه‌تر از بازه است و تکرار می‌شود.", "The video is shorter than the clip and loops.")}</p>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
            {spec.background.mode === "images" ? (
              <div
                className="reels-drop"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const files = [...event.dataTransfer.files];
                  if (files.length) void importMedia("image", files.slice(0, REEL_LIMITS.maxImages));
                }}
              >
                {spec.background.images.length === 0 ? (
                  <p>
                    {t("یک یا چند تصویر را اینجا رها کنید یا انتخاب کنید (jpg، png، webp).", "Drop one or more images here or choose them (jpg, png, webp).")}
                  </p>
                ) : null}
                <div className="reels-thumbs">
                  {spec.background.images.map((image, index) => (
                    <div key={`${image.assetId}-${index}`} className="reels-thumb">
                      {assets[image.assetId] ? (
                        <img src={assets[image.assetId].url} alt={image.name} crossOrigin="anonymous" />
                      ) : (
                        <span className="reels-thumb-missing">?</span>
                      )}
                      <div className="reels-thumb-actions">
                        <button
                          type="button"
                          className="reels-icon-btn"
                          disabled={index === 0}
                          aria-label={t("جلوتر", "Earlier")}
                          onClick={() =>
                            change(
                              (current) => {
                                const images = [...current.background.images];
                                [images[index - 1], images[index]] = [images[index], images[index - 1]];
                                return { ...current, background: { ...current.background, images } };
                              },
                              "images",
                              false,
                            )
                          }
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="reels-icon-btn"
                          disabled={index === spec.background.images.length - 1}
                          aria-label={t("عقب‌تر", "Later")}
                          onClick={() =>
                            change(
                              (current) => {
                                const images = [...current.background.images];
                                [images[index + 1], images[index]] = [images[index], images[index + 1]];
                                return { ...current, background: { ...current.background, images } };
                              },
                              "images",
                              false,
                            )
                          }
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="reels-icon-btn"
                          aria-label={t("حذف", "Remove")}
                          onClick={() =>
                            change(
                              (current) => ({
                                ...current,
                                background: { ...current.background, images: current.background.images.filter((_, at) => at !== index) },
                              }),
                              "images",
                              false,
                            )
                          }
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button size="sm" icon={Images} onClick={() => void importMedia("image")} disabled={importing !== null}>
                  {importing === "image" ? t("در حال کپی…", "Copying…") : t("افزودن تصویر", "Add images")}
                </Button>
                <Range
                  label={t("مدت هر تصویر", "Time per image")}
                  value={spec.background.slideMs}
                  min={1000}
                  max={15000}
                  step={250}
                  format={(value) => `${(value / 1000).toFixed(1)}s`}
                  onChange={(value) => change((current) => ({ ...current, background: { ...current.background, slideMs: value } }), "slide")}
                />
                <Range
                  label={t("محوشدن بین تصاویر", "Cross-fade")}
                  value={spec.background.transitionMs}
                  min={0}
                  max={2000}
                  step={100}
                  format={(value) => (value === 0 ? t("بدون", "cut") : `${(value / 1000).toFixed(1)}s`)}
                  onChange={(value) => change((current) => ({ ...current, background: { ...current.background, transitionMs: value } }), "transition")}
                />
              </div>
            ) : null}
            {spec.background.mode === "images" || spec.background.mode === "cover" ? (
              <Toggle
                checked={spec.background.kenBurns}
                onChange={(value) => change((current) => ({ ...current, background: { ...current.background, kenBurns: value } }), "kenburns", false)}
                label={t("زوم و حرکت آرام (Ken Burns)", "Slow zoom & pan (Ken Burns)")}
              />
            ) : null}
            <ColorField
              label={t("رنگ پس‌زمینه", "Background colour")}
              value={spec.background.color}
              onChange={(value) => change((current) => ({ ...current, background: { ...current.background, color: value } }), "bg-color")}
            />
            <Range
              label={t("تیره‌کردن", "Darken")}
              value={spec.background.dim}
              min={0}
              max={0.85}
              step={0.05}
              format={(value) => `${Math.round(value * 100)}%`}
              onChange={(value) => change((current) => ({ ...current, background: { ...current.background, dim: value } }), "dim")}
            />
            <Range
              label={t("محوکردن (Blur)", "Blur")}
              value={spec.background.blur}
              min={0}
              max={40}
              step={1}
              format={(value) => `${value}px`}
              onChange={(value) => change((current) => ({ ...current, background: { ...current.background, blur: value } }), "blur")}
            />
          </Group>

          <Group title={t("متن، معنی و فونت", "Text, meaning & font")} icon={Type}>
            <div className="reels-fonts">
              {REEL_FONTS.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  className={`reels-font${spec.text.font === face.id ? " is-on" : ""}`}
                  style={{ fontFamily: face.family, fontWeight: face.bold }}
                  onClick={() => change((current) => ({ ...current, text: { ...current.text, font: face.id } }), "font", false)}
                  title={lang === "fa" ? face.noteFa : face.noteEn}
                >
                  <b>Aa اب</b>
                  <span>{face.label}</span>
                </button>
              ))}
            </div>
            <Toggle
              checked={spec.text.showOriginal}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, showOriginal: value } }), "show-original", false)}
              label={t("نمایش متن اصلی سطر", "Show the sung line")}
            />
            <Field label={t("معنی سطر", "Line meaning")}>
              <Segmented
                label={t("معنی سطر", "Line meaning")}
                value={spec.text.translation}
                onChange={(value) => change((current) => ({ ...current, text: { ...current.text, translation: value } }), "translation", false)}
                options={[
                  { value: "fa", label: t("فارسی", "Persian") },
                  { value: "en", label: t("انگلیسی", "English") },
                  { value: "none", label: t("بدون معنی", "None") },
                ]}
              />
            </Field>
            <Field label={t("جای متن", "Text position")}>
              <Segmented
                label={t("جای متن", "Text position")}
                value={spec.text.position}
                onChange={(value) => change((current) => ({ ...current, text: { ...current.text, position: value } }), "position", false)}
                options={[
                  { value: "top", label: t("بالا", "Top") },
                  { value: "center", label: t("وسط", "Centre") },
                  { value: "bottom", label: t("پایین", "Bottom") },
                ]}
              />
            </Field>
            <Range
              label={t("اندازهٔ سطر", "Line size")}
              value={spec.text.sizePct}
              min={3}
              max={11}
              step={0.1}
              format={(value) => value.toFixed(1)}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, sizePct: value } }), "size")}
            />
            <Range
              label={t("اندازهٔ معنی", "Meaning size")}
              value={spec.text.translationSizePct}
              min={2.5}
              max={9}
              step={0.1}
              format={(value) => value.toFixed(1)}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, translationSizePct: value } }), "tsize")}
            />
            <ColorField
              label={t("رنگ متن", "Text colour")}
              value={spec.text.color}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, color: value } }), "color")}
            />
            <ColorField
              label={t("رنگ تأکید (واژه‌ها، تیتر، نوار)", "Accent (words, title, bars)")}
              value={spec.text.accent}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, accent: value } }), "accent")}
            />
            <div className="reels-grid2">
              <Field label={t("کادر متن", "Text style")}>
                <Select
                  value={spec.text.box}
                  onChange={(value) => change((current) => ({ ...current, text: { ...current.text, box: value } }), "box", false)}
                  options={[
                    { value: "box", label: t("کادر تیره", "Dark box") },
                    { value: "shadow", label: t("سایه", "Shadow") },
                    { value: "outline", label: t("دورخط", "Outline") },
                    { value: "none", label: t("ساده", "Plain") },
                  ]}
                />
              </Field>
              <Field label={t("حرکت ورود سطر", "Line animation")}>
                <Select
                  value={spec.text.animation}
                  onChange={(value) => change((current) => ({ ...current, text: { ...current.text, animation: value } }), "animation", false)}
                  options={[
                    { value: "pop", label: t("پاپ", "Pop") },
                    { value: "slide", label: t("لغزش", "Slide up") },
                    { value: "fade", label: t("محو", "Fade") },
                    { value: "none", label: t("بدون", "None") },
                  ]}
                />
              </Field>
            </div>
            <Toggle
              checked={spec.text.highlightWords}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, highlightWords: value } }), "highlight", false)}
              label={t("رنگی‌کردن واژه‌های آموزشی در سطر", "Colour the lesson words in the line")}
            />
            <Toggle
              checked={spec.text.karaokeBar}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, karaokeBar: value } }), "karaoke", false)}
              label={t("نوار کارائوکه زیر سطر", "Karaoke bar under the line")}
            />
            <Toggle
              checked={spec.text.showNeighbours}
              onChange={(value) => change((current) => ({ ...current, text: { ...current.text, showNeighbours: value } }), "neighbours", false)}
              label={t("سطر قبلی و بعدی کم‌رنگ", "Dimmed previous / next line")}
            />
          </Group>

          <Group title={t("کارت واژه", "Word cards")} icon={BookA}>
            <Toggle
              checked={spec.cards.enabled}
              onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, enabled: value } }), "cards-on", false)}
              label={t("نمایش کارت واژه هنگام خوانده‌شدن واژه", "Show a card when the word is sung")}
            />
            {spec.cards.enabled ? (
              <>
                <Field label={t("کدام واژه‌ها", "Which words")}>
                  <Segmented
                    label={t("کدام واژه‌ها", "Which words")}
                    value={spec.cards.source}
                    onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, source: value } }), "cards-source", false)}
                    options={[
                      { value: "highlights", label: t("واژه‌های برجسته", "Highlights") },
                      { value: "lines", label: t("همهٔ واژه‌های بازه", "All in range") },
                      { value: "manual", label: t("انتخاب دستی", "Pick") },
                    ]}
                  />
                </Field>
                {spec.cards.source === "manual" ? (
                  <div className="reels-words">
                    {[...wordsInClip, ...otherWords].slice(0, 120).map((id) => {
                      const word = source.words.get(id);
                      if (!word) return null;
                      const on = spec.cards.lexemeIds.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`reels-word${on ? " is-on" : ""}${wordsInClip.includes(id) ? "" : " is-out"}`}
                          onClick={() =>
                            change(
                              (current) => ({
                                ...current,
                                cards: {
                                  ...current.cards,
                                  lexemeIds: on ? current.cards.lexemeIds.filter((entry) => entry !== id) : [...current.cards.lexemeIds, id],
                                },
                              }),
                              "cards-pick",
                              false,
                            )
                          }
                          title={wordsInClip.includes(id) ? word.translationFa : t("در این بازه خوانده نمی‌شود", "Not sung in this range")}
                        >
                          {word.lemma}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <div className="reels-grid2">
                  <Field label={t("معنی روی کارت", "Meaning on the card")}>
                    <Select
                      value={spec.cards.meaning}
                      onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, meaning: value } }), "cards-meaning", false)}
                      options={[
                        { value: "fa", label: t("فارسی", "Persian") },
                        { value: "en", label: t("انگلیسی", "English") },
                        { value: "both", label: t("هر دو", "Both") },
                      ]}
                    />
                  </Field>
                  <Field label={t("رنگ کارت", "Card style")}>
                    <Select
                      value={spec.cards.style}
                      onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, style: value } }), "cards-style", false)}
                      options={[
                        { value: "accent", label: t("رنگ تأکید", "Accent") },
                        { value: "light", label: t("روشن", "Light") },
                        { value: "dark", label: t("تیره", "Dark") },
                      ]}
                    />
                  </Field>
                </div>
                <Toggle
                  checked={spec.cards.showIpa}
                  onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, showIpa: value } }), "cards-ipa", false)}
                  label={t("تلفظ (IPA)", "Pronunciation (IPA)")}
                />
                <Toggle
                  checked={spec.cards.showPart}
                  onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, showPart: value } }), "cards-part", false)}
                  label={t("نقش دستوری", "Part of speech")}
                />
                <Toggle
                  checked={spec.cards.showExample}
                  onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, showExample: value } }), "cards-example", false)}
                  label={t("جملهٔ نمونه", "Example sentence")}
                />
                <Range
                  label={t("حداکثر کارت", "Max cards")}
                  value={spec.cards.maxCards}
                  min={1}
                  max={REEL_LIMITS.maxCards}
                  step={1}
                  onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, maxCards: value } }), "cards-max")}
                />
                <Range
                  label={t("کمترین زمان نمایش", "Minimum time on screen")}
                  value={spec.cards.minMs}
                  min={800}
                  max={6000}
                  step={100}
                  format={(value) => `${(value / 1000).toFixed(1)}s`}
                  onChange={(value) => change((current) => ({ ...current, cards: { ...current.cards, minMs: value } }), "cards-min")}
                />
                {cards.length > 0 ? (
                  <ul className="reels-cardlist">
                    {cards.map((card) => (
                      <li key={card.word.lexemeId}>
                        <button type="button" onClick={() => seek(card.startMs + 300)}>
                          <span className="mono" dir="ltr">
                            {formatMs(card.startMs).slice(0, 8)}
                          </span>
                          <b dir="ltr">{card.word.lemma}</b>
                          <span>{card.word.translationFa}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="field-hint">{t("در این بازه واژه‌ای برای کارت پیدا نشد.", "No word for a card in this range.")}</p>
                )}
              </>
            ) : null}
          </Group>

          <Group title={t("تیتر، برند و دعوت به نصب", "Title, branding & call to action")} icon={Megaphone}>
            <Field
              label={t("تیتر جذاب ابتدای ویدیو (قلاب)", "Hook title at the start")}
              hint={t("مثلاً: «با این آهنگ ۵ واژهٔ تازه یاد بگیر»", "e.g. “Learn 5 new words with this song”")}
            >
              <TextInput
                value={spec.brand.hook}
                onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, hook: value } }), "hook")}
                dir="auto"
              />
            </Field>
            <Range
              label={t("مدت تیتر", "Title duration")}
              value={spec.brand.hookMs}
              min={0}
              max={10000}
              step={250}
              format={(value) => (value === 0 ? t("خاموش", "off") : `${(value / 1000).toFixed(1)}s`)}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, hookMs: value } }), "hook-ms")}
            />
            <Toggle
              checked={spec.brand.showSongTitle}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, showSongTitle: value } }), "song-title", false)}
              label={t("نام آهنگ و خواننده بالای تصویر", "Song title and artist on top")}
            />
            <Toggle
              checked={spec.brand.progressBar}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, progressBar: value } }), "progress", false)}
              label={t("نوار پیشرفت ویدیو", "Video progress bar")}
            />
            <Field label={t("واترمارک (نام برند)", "Watermark (brand name)")}>
              <TextInput
                value={spec.brand.watermark}
                onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, watermark: value } }), "watermark")}
                dir="auto"
              />
            </Field>
            <div className="reels-asset">
              <span className="field-label">{t("لوگو", "Logo")}</span>
              {spec.brand.logo ? (
                <>
                  <span className="mono" dir="ltr">
                    {spec.brand.logo.name}
                  </span>
                  <button
                    type="button"
                    className="reels-icon-btn"
                    onClick={() => change((current) => ({ ...current, brand: { ...current.brand, logo: null } }), "logo", false)}
                    aria-label={t("برداشتن", "Remove")}
                  >
                    <X size={14} />
                  </button>
                </>
              ) : null}
              <Button size="sm" onClick={() => void importMedia("logo")} disabled={importing !== null}>
                {spec.brand.logo ? t("تعویض", "Replace") : t("انتخاب لوگو (PNG شفاف)", "Choose logo (transparent PNG)")}
              </Button>
            </div>
            <Toggle
              checked={spec.brand.ctaEnabled}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaEnabled: value } }), "cta-on", false)}
              label={t("کارت پایانی دعوت به نصب برنامه", "End card inviting to install the app")}
            />
            {spec.brand.ctaEnabled ? (
              <>
                <Field label={t("عنوان کارت پایانی", "End card title")}>
                  <TextInput
                    value={spec.brand.ctaTitle}
                    onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaTitle: value } }), "cta-title")}
                    dir="auto"
                  />
                </Field>
                <Field label={t("متن کارت پایانی", "End card text")}>
                  <TextInput
                    value={spec.brand.ctaSubtitle}
                    onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaSubtitle: value } }), "cta-sub")}
                    dir="auto"
                  />
                </Field>
                <Range
                  label={t("مدت کارت پایانی", "End card duration")}
                  value={spec.brand.ctaMs}
                  min={1000}
                  max={8000}
                  step={250}
                  format={(value) => `${(value / 1000).toFixed(1)}s`}
                  onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaMs: value } }), "cta-ms")}
                />
              </>
            ) : null}
          </Group>

          <Group title={t("کیفیت خروجی", "Output quality")} icon={Download} open={false}>
            <div className="reels-grid2">
              <Field label={t("فریم بر ثانیه", "Frames per second")}>
                <Select
                  value={String(spec.output.fps) as "30" | "60"}
                  onChange={(value) => change((current) => ({ ...current, output: { ...current.output, fps: value === "60" ? 60 : 30 } }), "fps", false)}
                  options={[
                    { value: "30", label: "30 fps" },
                    { value: "60", label: t("60 fps (روان‌تر، کندتر)", "60 fps (smoother, slower)") },
                  ]}
                />
              </Field>
              <Field label={t("کیفیت", "Quality")}>
                <Select
                  value={spec.output.quality}
                  onChange={(value) => change((current) => ({ ...current, output: { ...current.output, quality: value } }), "quality", false)}
                  options={[
                    { value: "medium", label: t("متوسط (حجم کم)", "Medium (small file)") },
                    { value: "high", label: t("بالا", "High") },
                    { value: "very-high", label: t("خیلی بالا", "Very high") },
                  ]}
                />
              </Field>
              <Field label={t("وضوح", "Resolution")}>
                <Select
                  value={spec.output.resolution}
                  onChange={(value) => change((current) => ({ ...current, output: { ...current.output, resolution: value } }), "resolution", false)}
                  options={[
                    { value: "full", label: `1080p (${outputSize(spec.formatId, "full").width}×${outputSize(spec.formatId, "full").height})` },
                    { value: "720", label: `720p (${outputSize(spec.formatId, "720").width}×${outputSize(spec.formatId, "720").height})` },
                  ]}
                />
              </Field>
            </div>
            <p className="field-hint">
              {t(
                "خروجی MP4 با H.264 و AAC که اینستاگرام، تیک‌تاک، یوتیوب و تلگرام می‌پذیرند. ساخت کاملاً آفلاین و روی همین رایانه انجام می‌شود.",
                "MP4 with H.264 and AAC, accepted by Instagram, TikTok, YouTube and Telegram. Rendering is fully offline on this computer.",
              )}
            </p>
          </Group>
        </div>
      </div>

      {audioUrl ? <audio ref={audioRef} src={audioUrl} preload="auto" crossOrigin="anonymous" onEnded={() => stop()} /> : null}
      {videoAsset ? (
        <video
          ref={videoRef}
          className="reels-hidden-video"
          src={videoAsset.url}
          crossOrigin="anonymous"
          muted
          playsInline
          preload="auto"
          onLoadedMetadata={(event) => {
            setVideoMs(Math.round((event.currentTarget.duration || 0) * 1000));
            syncVideo(timeRef.current, false);
          }}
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
                ? t("ترکیب صدا…", "Mixing the sound…")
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
