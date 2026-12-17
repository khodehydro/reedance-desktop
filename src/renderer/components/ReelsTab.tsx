import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookA,
  Camera,
  ChevronsDownUp,
  ChevronsUpDown,
  Clapperboard,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Images,
  LayoutTemplate,
  Layers,
  Megaphone,
  Palette,
  Save,
  Sparkles,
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
  Wand2,
  WandSparkles,
  X,
} from "lucide-react";
import {
  applyPalette,
  buildSrt,
  clipDuration,
  clipFromLines,
  clipSnapPoints,
  defaultReelSpec,
  linesInClip,
  loudnessEnvelope,
  newReelId,
  normalizeReelSpec,
  normalizeReelStyle,
  outputSize,
  reelFileName,
  reelIssues,
  reelLook,
  withLook,
  REEL_FONTS,
  REEL_FORMATS,
  REEL_INVITE_PARTS,
  REEL_STORES,
  REEL_LANGUAGE_FA,
  REEL_LIMITS,
  REEL_PALETTES,
  REEL_TEMPLATE_CATEGORIES,
  REEL_TEMPLATES,
  REEL_TEXT_VARIABLES,
  scheduleCards,
  songGainAt,
  suggestClip,
  templateById,
  videoTimeAt,
  type ReelAssetRef,
  type ReelInviteAnim,
  type ReelInvitePart,
  type ReelStoreId,
  type ReelLevels,
  type ReelSpec,
  type ReelsDoc,
  type ReelTemplateCategory,
} from "@shared/reels";
import type { ProjectContent, ProjectDetail, ReelAsset } from "@shared/types";
import { api, isMock } from "../api";
import { formatMs, parseTimecode } from "../format";
import { useLang } from "../i18n";
import { claimTimelineUndo, undoKeyOf, UndoHistory } from "../undoHistory";
import { drawReelFrame, drawSafeZones, loadReelFonts, type ReelScene, type Sized } from "../reels/compositor";
import { exportReel, ReelExportCancelled, renderReelPng, videoFrameAt, type ReelExportProgress } from "../reels/exportReel";
import { reelSource, type ReelSource } from "../reels/reelData";
import "../reels/fonts";
import { ClipRangeBar } from "../reels/ClipRangeBar";
import { TemplateThumb } from "../reels/TemplateThumb";
import { Badge, Button, Callout, Field, Modal, Select, Spinner, TextArea, TextInput, Toggle, useToast } from "./ui";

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

/** The Reedance app icon (`src/renderer/public/logo.png`): the invite card's mark when no logo is chosen. */
const BRAND_LOGO_URL = "./logo.png";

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

type Opt<T extends string> = { value: T; fa: string; en: string };
const o = <T extends string>(value: T, fa: string, en: string): Opt<T> => ({ value, fa, en });

const LAYOUTS = [o("line", "یک سطر کامل", "Whole line"), o("chunks", "کلمه‌به‌کلمه", "Word groups"), o("stack", "ورق متن", "Lyric sheet"), o("poster", "پوستر", "Poster")];
const BOXES = [
  o("none", "بدون کادر", "None"),
  o("rows", "کادر هر ردیف", "Box per row"),
  o("card", "کارت یکپارچه", "One card"),
  o("band", "نوار تمام‌عرض", "Full-width band"),
  o("marker", "ماژیک پشت سطر", "Marker strip"),
  o("sticker", "استیکر", "Sticker"),
];
const EFFECTS = [o("none", "بدون", "None"), o("shadow", "سایه", "Shadow"), o("outline", "دورخط", "Outline"), o("glow", "درخشش", "Glow"), o("neon", "نئون", "Neon"), o("extrude", "سه‌بعدی", "Extrude")];
const ENTRANCES = [
  o("none", "بدون", "None"),
  o("fade", "محو", "Fade"),
  o("pop", "پاپ", "Pop"),
  o("slide", "لغزش از کنار", "Slide"),
  o("rise", "بالا آمدن", "Rise"),
  o("drop", "افتادن با جهش", "Drop"),
  o("zoom", "زوم", "Zoom"),
  o("blur", "از محو به واضح", "Blur in"),
  o("wipe", "کشیده‌شدن", "Wipe"),
  o("typewriter", "ماشین تحریر", "Typewriter"),
  o("bounce", "فنری", "Bounce"),
];
const EXITS = [o("cut", "قطع", "Cut"), o("fade", "محو", "Fade"), o("rise", "بالا رفتن", "Rise"), o("fall", "پایین رفتن", "Fall"), o("zoom", "زوم", "Zoom"), o("blur", "محو شدن", "Blur out")];
const WORD_MOTIONS = [
  o("none", "بدون", "None"),
  o("color", "رنگ واژهٔ در حال خواندن", "Colour the sung word"),
  o("fill", "پرشدن کارائوکه", "Karaoke fill"),
  o("pop", "پاپ واژه", "Word pop"),
  o("bounce", "جهش واژه", "Word bounce"),
  o("glow", "درخشش واژه", "Word glow"),
  o("underline", "زیرخط", "Underline"),
  o("marker", "ماژیک روی واژه", "Highlighter"),
  o("pill", "کپسول لغزان", "Gliding pill"),
  o("reveal", "ظاهرشدن واژه‌به‌واژه", "Word-by-word reveal"),
];
const BLOCK_MOTIONS = [o("none", "ثابت", "Still"), o("breathe", "نفس", "Breathe"), o("float", "شناور", "Float"), o("drift", "رانش", "Drift"), o("sway", "تاب", "Sway"), o("pulse", "تپش با صدا", "Pulse")];
const BLANKS = [o("off", "خاموش", "Off"), o("highlights", "واژه‌های مهم خالی", "Key words blank"), o("last", "واژهٔ آخر خالی", "Last word blank")];
const CASES = [o("none", "همان‌طور", "As is"), o("upper", "حروف بزرگ", "UPPER"), o("lower", "حروف کوچک", "lower"), o("title", "اول بزرگ", "Title")];
const ALIGNS = [o("left", "چپ", "Left"), o("center", "وسط", "Centre"), o("right", "راست", "Right")];
const FRAMES = [
  o("none", "بدون", "None"),
  o("bunny", "خرگوش ری‌دنس روی کارت", "Reedance bunny card"),
  o("ears", "خرگوش ری‌دنس از پایین", "Reedance bunny peeking"),
  o("joy", "استیکرهای شادی", "Joy stickers"),
  o("player", "پلیر موسیقی", "Music player"),
  o("vinyl", "صفحهٔ گرامافون", "Vinyl"),
  o("cassette", "نوار کاست", "Cassette"),
  o("polaroid", "پولاروید", "Polaroid"),
  o("notes", "یادداشت گوشی", "Phone notes"),
  o("chat", "گفت‌وگوی پیام‌رسان", "Chat"),
  o("notify", "اعلان صفحهٔ قفل", "Lock-screen notification"),
  o("window", "پنجرهٔ رترو", "Retro window"),
  o("paper", "کاغذ دفتر", "Notebook paper"),
  o("film", "نوار فیلم", "Film strip"),
  o("tv", "تلویزیون قدیمی", "Old TV"),
  o("magazine", "جلد مجله", "Magazine cover"),
];
const PARTICLES = [o("none", "بدون", "None"), o("dust", "غبار نور", "Light dust"), o("notes", "نت موسیقی", "Music notes"), o("stars", "ستاره", "Stars"), o("hearts", "قلب", "Hearts"), o("bubbles", "حباب", "Bubbles")];
const VISUALIZERS = [o("none", "بدون", "None"), o("bars", "میله‌ای", "Bars"), o("wave", "موج", "Wave"), o("ring", "حلقه دور کاور", "Ring"), o("dots", "نقطه‌ها", "Dots")];
const FILTERS = [
  o("none", "بدون", "None"),
  o("mono", "سیاه‌وسفید", "Mono"),
  o("noir", "نوآر", "Noir"),
  o("warm", "گرم", "Warm"),
  o("cool", "سرد", "Cool"),
  o("vintage", "قدیمی", "Vintage"),
  o("vivid", "پررنگ", "Vivid"),
  o("fade", "مات", "Faded"),
];
const BLENDS = [o("normal", "معمولی", "Normal"), o("color", "رنگ (دوتون)", "Colour (duotone)"), o("multiply", "ضرب", "Multiply"), o("screen", "روشن‌کننده", "Screen")];
const HOOK_STYLES = [o("box", "کادر رنگی", "Colour box"), o("plain", "ساده و درشت", "Plain"), o("sticker", "استیکر", "Sticker"), o("banner", "نوار تمام‌عرض", "Banner"), o("outline", "دورخط", "Outline")];
const TITLE_STYLES = [o("chip", "کپسول", "Chip"), o("plain", "ساده", "Plain"), o("corner", "گوشه", "Corner")];
const CTA_STYLES = [o("full", "تمام‌صفحه", "Full screen"), o("card", "کارت", "Card"), o("pill", "نوار پایین", "Bottom bar")];
const CARD_STYLES = [
  o("accent", "رنگ تأکید", "Accent"),
  o("light", "روشن", "Light"),
  o("dark", "تیره", "Dark"),
  o("glass", "شیشه‌ای", "Glass"),
  o("outline", "دورخط", "Outline"),
  o("sticker", "استیکر", "Sticker"),
  o("paper", "کاغذی", "Paper"),
];
const INVITE_ANIMS = [
  o("none", "بدون", "None"),
  o("fade", "محو", "Fade"),
  o("rise", "بالا آمدن", "Rise"),
  o("drop", "افتادن", "Drop"),
  o("pop", "پاپ", "Pop"),
  o("zoom", "زوم", "Zoom"),
  o("slide", "لغزش", "Slide"),
  o("bounce", "فنری", "Bounce"),
  o("blur", "از محو به واضح", "Blur in"),
  o("typewriter", "ماشین تحریر", "Typewriter"),
];
const INVITE_BACKGROUNDS = [o("brand", "رنگ برند با حلقه‌ها", "Brand colour"), o("color", "رنگ ساده", "Plain colour"), o("dim", "تیره‌شدن ویدیو", "Dimmed video"), o("blur", "ویدیوی محو", "Blurred video"), o("cover", "کاور آهنگ", "Song cover")];
const INVITE_ALIGNS = [o("top", "بالا", "Top"), o("center", "وسط", "Centre"), o("bottom", "پایین", "Bottom")];
const INVITE_PART_NAMES: Record<ReelInvitePart, [string, string]> = {
  mark: ["لوگو", "Logo"],
  title: ["عنوان", "Title"],
  subtitle: ["متن", "Text"],
  button: ["دکمه", "Button"],
  stores: ["مارکت‌ها", "Stores"],
};
const STORE_NAMES: Record<ReelStoreId, [string, string]> = {
  bazaar: ["کافه‌بازار", "Cafe Bazaar"],
  myket: ["مایکت", "Myket"],
  "google-play": ["گوگل‌پلی", "Google Play"],
  "app-store": ["اپ‌استور", "App Store"],
  web: ["وب‌سایت", "Website"],
};
const CARD_REVEALS = [o("together", "همه با هم", "Together"), o("flip", "برگشتن (حدس بزن)", "Flip (guess it)"), o("typing", "تایپ معنی", "Type the meaning")];
const CARD_POSITIONS = [o("auto", "خودکار", "Auto"), o("top", "بالا", "Top"), o("center", "وسط", "Centre"), o("bottom", "پایین", "Bottom")];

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

/** Collapse-all / expand-all signal for every Group under it (`seq` changes on each click). */
const GroupsSignal = React.createContext<{ seq: number; open: boolean } | null>(null);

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
  const signal = React.useContext(GroupsSignal);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (signal && signal.seq > 0 && ref.current) ref.current.open = signal.open;
  }, [signal]);
  return (
    <details ref={ref} className="reels-group" open={open}>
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
  const [category, setCategory] = useState<ReelTemplateCategory | "all" | "mine">("all");
  const [styleName, setStyleName] = useState("");
  const [levels, setLevels] = useState<ReelLevels | null>(null);

  useEffect(() => {
    let alive = true;
    void api.reels
      .load(projectId)
      .then((loaded) => {
        if (!alive) return;
        let next = loaded;
        if (next.reels.length === 0) next = { ...next, reels: [defaultReelSpec(songContext, { name: t("ریلز ۱", "Reel 1") })] };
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
  const [media, setMedia] = useState<{ cover: Sized | null; images: (Sized | null)[]; logo: Sized | null; brandLogo: Sized | null }>({
    cover: null,
    images: [],
    logo: null,
    brandLogo: null,
  });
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
      const [brandLogo, cover, logo, ...images] = await Promise.all([
        bitmapFor("brand-logo", BRAND_LOGO_URL),
        coverUrl ? bitmapFor(`cover:${coverUrl}`, coverUrl) : Promise.resolve(null),
        logoId ? bitmapFor(logoId, assets[logoId]?.url) : Promise.resolve(null),
        ...spec.background.images.map((image) => bitmapFor(image.assetId, assets[image.assetId]?.url)),
      ]);
      if (alive) setMedia({ cover, logo, images, brandLogo });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageKey, logoId, coverUrl, assets]);

  const [importing, setImporting] = useState<"video" | "image" | "logo" | null>(null);
  const [fold, setFold] = useState<{ seq: number; open: boolean }>({ seq: 0, open: true });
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
            levels,
            words: source.words,
            vars: { level: source.level ?? "", language: REEL_LANGUAGE_FA[source.targetLanguage] ?? source.targetLanguage },
            songDurationMs: source.durationMs,
          }
        : null,
    [cards, highlight, levels, media, source, spec],
  );

  // Gallery miniatures: redrawn only when what they show changes (not on every slider move).
  const thumbKey = spec
    ? [spec.formatId, spec.clip.startMs, spec.clip.endMs, spec.background.mode, spec.background.images.map((image) => image.assetId).join(","), spec.cards.label].join("|")
    : "";
  const thumbScene = useMemo<ReelScene | null>(
    () =>
      spec
        ? {
            spec,
            width: previewSize(spec).width,
            height: previewSize(spec).height,
            lines: source.lines,
            cards: [],
            highlight: new Set(source.highlightIds),
            song: { title: source.title, artist: source.artist },
            media,
            levels: null,
            words: source.words,
            songDurationMs: source.durationMs,
          }
        : null,
    [thumbKey, media, source], // eslint-disable-line react-hooks/exhaustive-deps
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

  // Song loudness for the visualiser, the beat pulse and the range bar's wave.
  useEffect(() => {
    if (!detail.media || typeof OfflineAudioContext === "undefined") return;
    let alive = true;
    void decodeSong()
      .then((buffer) => {
        if (!alive) return;
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
        setLevels(loudnessEnvelope(channels, buffer.sampleRate));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [decodeSong, detail.media]);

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
  const snapPoints = clipSnapPoints(source.lines);
  const detailPad = Math.max(3000, total * 0.35);
  const playheadSongMs = spec.clip.startMs + Math.min(timeMs, total);

  const saveStyle = (): void => {
    const current = docRef.current;
    if (!current) return;
    if (current.styles.length >= REEL_LIMITS.maxStyles) {
      toast.push(t("حداکثر ۳۰ سبک ذخیره می‌شود؛ یکی را حذف کنید.", "At most 30 saved styles; delete one first."), "warn");
      return;
    }
    const style = normalizeReelStyle({
      id: newReelId().replace(/^reel-/, "style-"),
      name: styleName.trim() || `${t("سبک", "Style")} ${current.styles.length + 1}`,
      look: reelLook(spec),
    });
    if (!style) return;
    commitDoc({ ...current, styles: [...current.styles, style] }, `${spec.id}:style-save`, false);
    setStyleName("");
    toast.push(t("سبک ذخیره شد؛ در «سبک‌های من» است.", "Style saved under “My styles”."), "ok");
  };
  const removeStyle = (id: string): void => {
    const current = docRef.current;
    if (!current) return;
    commitDoc({ ...current, styles: current.styles.filter((style) => style.id !== id) }, `${spec.id}:style-remove`, false);
  };
  const setText = <K extends keyof ReelSpec["text"]>(key: K, value: ReelSpec["text"][K], merge = true): void =>
    change((current) => ({ ...current, text: { ...current.text, [key]: value } }), `text-${String(key)}`, merge);
  const setDecor = <K extends keyof ReelSpec["decor"]>(key: K, value: ReelSpec["decor"][K], merge = true): void =>
    change((current) => ({ ...current, decor: { ...current.decor, [key]: value } }), `decor-${String(key)}`, merge);
  const setBg = <K extends keyof ReelSpec["background"]>(key: K, value: ReelSpec["background"][K], merge = true): void =>
    change((current) => ({ ...current, background: { ...current.background, [key]: value } }), `bg-${String(key)}`, merge);
  const setCards = <K extends keyof ReelSpec["cards"]>(key: K, value: ReelSpec["cards"][K], merge = true): void =>
    change((current) => ({ ...current, cards: { ...current.cards, [key]: value } }), `cards-${String(key)}`, merge);
  const setBrand = <K extends keyof ReelSpec["brand"]>(key: K, value: ReelSpec["brand"][K], merge = true): void =>
    change((current) => ({ ...current, brand: { ...current.brand, [key]: value } }), `brand-${String(key)}`, merge);
  const opts = <T extends string>(list: Opt<T>[]): { value: T; label: string }[] => list.map((entry) => ({ value: entry.value, label: lang === "fa" ? entry.fa : entry.en }));
  const pct = (value: number): string => `${Math.round(value * 100)}%`;
  const setRow = <K extends keyof ReelSpec["wordRow"]>(key: K, value: ReelSpec["wordRow"][K], merge = false): void =>
    change((current) => ({ ...current, wordRow: { ...current.wordRow, [key]: value } }), `row-${String(key)}`, merge);
  const setInvite = <K extends keyof ReelSpec["invite"]>(key: K, value: ReelSpec["invite"][K], merge = false): void =>
    change((current) => ({ ...current, invite: { ...current.invite, [key]: value } }), `invite-${String(key)}`, merge);
  const times = (value: number): string => `×${value.toFixed(2)}`;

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
          <div className="reels-fold-bar">
            <Button size="sm" variant="ghost" onClick={() => setFold((current) => ({ seq: current.seq + 1, open: false }))}>
              <ChevronsDownUp size={14} />
              {t("بستن همه", "Collapse all")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setFold((current) => ({ seq: current.seq + 1, open: true }))}>
              <ChevronsUpDown size={14} />
              {t("باز کردن همه", "Expand all")}
            </Button>
          </div>
          <GroupsSignal.Provider value={fold}>
          <Group title={t("قالب‌ها، رنگ‌ها و ابعاد", "Templates, colours & size")} icon={LayoutTemplate}>
            <div className="reels-cats" role="tablist" aria-label={t("دسته‌های قالب", "Template categories")}>
              {[
                { id: "all" as const, fa: "همه", en: "All" },
                ...REEL_TEMPLATE_CATEGORIES,
                { id: "mine" as const, fa: "سبک‌های من", en: "My styles" },
              ].map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={category === entry.id}
                  className={`reels-cat${category === entry.id ? " is-on" : ""}`}
                  onClick={() => setCategory(entry.id)}
                >
                  {lang === "fa" ? entry.fa : entry.en}
                  {entry.id === "mine" && doc.styles.length > 0 ? <span className="reels-cat-count">{doc.styles.length}</span> : null}
                </button>
              ))}
            </div>
            {category === "mine" ? (
              <div className="reels-styles">
                <div className="reels-style-save">
                  <TextInput value={styleName} onChange={setStyleName} placeholder={t("نام سبک (مثلاً: کانال اصلی)", "Style name (e.g. main channel)")} dir="auto" />
                  <Button size="sm" icon={Save} onClick={saveStyle}>
                    {t("ذخیرهٔ ظاهر این ریلز", "Save this look")}
                  </Button>
                </div>
                {doc.styles.length === 0 ? (
                  <p className="field-hint">
                    {t(
                      "ظاهر دلخواهتان (فونت، رنگ، حرکت، صحنه، کارت و کارت پایانی) را ذخیره کنید تا با یک کلیک روی ریلزهای دیگر هم بنشیند. متن‌ها، بازه و فایل‌ها عوض نمی‌شوند.",
                      "Save a look (fonts, colours, motion, scene, cards, end card) and put it on other reels with one click. Texts, the clip and files stay.",
                    )}
                  </p>
                ) : null}
                <div className="reels-templates">
                  {doc.styles.map((style) => (
                    <div key={style.id} className={`reels-template${spec.templateId === "custom" && JSON.stringify(reelLook(spec)) === JSON.stringify(style.look) ? " is-on" : ""}`}>
                      {thumbScene ? <TemplateThumb scene={thumbScene} spec={withLook(thumbScene.spec, style.look, "custom")} ready={fontsReady} /> : null}
                      <button type="button" className="reels-template-hit" onClick={() => change((current) => withLook(current, style.look, "custom"), "style-apply", false)}>
                        <b>{style.name}</b>
                      </button>
                      <button
                        type="button"
                        className="reels-icon-btn reels-template-del"
                        aria-label={t("حذف سبک", "Delete style")}
                        title={t("حذف سبک", "Delete style")}
                        onClick={() => removeStyle(style.id)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="reels-templates">
                {REEL_TEMPLATES.filter((template) => category === "all" || template.category === category).map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className={`reels-template${spec.templateId === template.id ? " is-on" : ""}`}
                    onClick={() => change((current) => templateById(template.id).apply(current), "template", false)}
                    title={lang === "fa" ? template.descriptionFa : template.descriptionEn}
                  >
                    {thumbScene ? <TemplateThumb scene={thumbScene} spec={template.apply(thumbScene.spec)} ready={fontsReady} /> : null}
                    <b>{lang === "fa" ? template.labelFa : template.labelEn}</b>
                    <span>{lang === "fa" ? template.descriptionFa : template.descriptionEn}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="reels-palettes" aria-label={t("رنگ‌بندی آماده", "Colour sets")}>
              <span className="field-label">
                <Palette size={13} /> {t("رنگ‌بندی آماده (روی قالب فعلی)", "Colour set (on the current look)")}
              </span>
              <div className="reels-palette-row">
                {REEL_PALETTES.map((palette) => (
                  <button
                    key={palette.id}
                    type="button"
                    className={`reels-palette${spec.text.accent === palette.accent && spec.text.color === palette.text ? " is-on" : ""}`}
                    title={lang === "fa" ? palette.fa : palette.en}
                    aria-label={lang === "fa" ? palette.fa : palette.en}
                    onClick={() => change((current) => applyPalette(current, palette), "palette", false)}
                  >
                    <span style={{ background: palette.background }} />
                    <span style={{ background: palette.accent }} />
                    <span style={{ background: palette.text }} />
                  </button>
                ))}
              </div>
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
            <p className="field-hint reels-range-help">
              {t(
                "ابتدا و انتهای ویدیو را با کشیدن دستگیره‌ها تعیین کنید؛ خود بازه را هم می‌شود جابه‌جا کرد. روی آهنگ بکشید تا بازهٔ تازه بسازید. لبه‌ها به شروع و پایان سطرها می‌چسبند (Alt = آزاد). کلید جهت: ۰٫۱ ثانیه، با Shift: ۱ ثانیه.",
                "Drag the handles to set where the video starts and ends; drag the clip to move it. Drag on the song to draw a new range. Edges stick to line starts and ends (Alt = free). Arrow keys: 0.1 s, with Shift: 1 s.",
              )}
            </p>
            {(() => {
              const labels = {
                start: t("ابتدای ویدیو", "Video start"),
                end: t("انتهای ویدیو", "Video end"),
                clip: t("بازهٔ ویدیو", "Video range"),
                hint: t("بکشید تا بازه جابه‌جا شود", "Drag to move the range"),
              };
              // One drag = one undo step (the moves merge under one label).
              const onClip = (clip: { startMs: number; endMs: number }): void => change((current) => ({ ...current, clip: { ...current.clip, ...clip } }), "clip-drag", true);
              const onSeekSong = (songMs: number): void => seek(songMs - spec.clip.startMs);
              return (
                <>
                  <ClipRangeBar
                    durationMs={songTotal}
                    viewFrom={0}
                    viewTo={songTotal}
                    clip={spec.clip}
                    lines={source.lines}
                    levels={levels}
                    playheadMs={playheadSongMs}
                    snapPoints={snapPoints}
                    onChange={onClip}
                    onSeek={onSeekSong}
                    label={t("کل آهنگ", "Whole song")}
                    labels={labels}
                    className="is-overview"
                  />
                  <ClipRangeBar
                    durationMs={songTotal}
                    viewFrom={Math.max(0, spec.clip.startMs - detailPad)}
                    viewTo={Math.min(songTotal, spec.clip.endMs + detailPad)}
                    clip={spec.clip}
                    lines={source.lines}
                    levels={levels}
                    playheadMs={playheadSongMs}
                    snapPoints={snapPoints}
                    onChange={onClip}
                    onSeek={onSeekSong}
                    label={t("نمای نزدیک بازه", "Close-up of the range")}
                    labels={labels}
                    className="is-detail"
                  />
                </>
              );
            })()}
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
            <div className="reels-grid2">
              <Field label={t("فیلتر رنگ", "Colour filter")}>
                <Select value={spec.background.filter} onChange={(value) => setBg("filter", value, false)} options={opts(FILTERS)} />
              </Field>
              <Field label={t("ترکیب رنگ روکش", "Tint blend")}>
                <Select value={spec.background.tintBlend} onChange={(value) => setBg("tintBlend", value, false)} options={opts(BLENDS)} />
              </Field>
            </div>
            <ColorField label={t("رنگ روکش (دوتون)", "Tint colour (duotone)")} value={spec.background.tint} onChange={(value) => setBg("tint", value)} />
            <Range label={t("شدت روکش", "Tint amount")} value={spec.background.tintAmount} min={0} max={1} step={0.05} format={pct} onChange={(value) => setBg("tintAmount", value)} />
            {spec.background.mode !== "color" ? (
              <>
                <Range label={t("بزرگ‌نمایی تصویر", "Picture zoom")} value={spec.background.zoom} min={1} max={2} step={0.02} format={(value) => `${value.toFixed(2)}×`} onChange={(value) => setBg("zoom", value)} />
                {spec.background.zoom > 1.001 ? (
                  <div className="reels-grid2">
                    <Range label={t("جابه‌جایی افقی", "Pan left / right")} value={spec.background.cropX} min={-1} max={1} step={0.05} format={(value) => value.toFixed(2)} onChange={(value) => setBg("cropX", value)} />
                    <Range label={t("جابه‌جایی عمودی", "Pan up / down")} value={spec.background.cropY} min={-1} max={1} step={0.05} format={(value) => value.toFixed(2)} onChange={(value) => setBg("cropY", value)} />
                  </div>
                ) : null}
                <Toggle checked={spec.background.mirror} onChange={(value) => setBg("mirror", value, false)} label={t("آینه‌ای (برعکس افقی)", "Mirror horizontally")} />
              </>
            ) : null}
          </Group>

          <Group title={t("متن، معنی و فونت", "Text, meaning & font")} icon={Type}>
            <span className="field-label">{t("فونت سطر آهنگ", "Font of the sung line")}</span>
            <div className="reels-fonts">
              {REEL_FONTS.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  className={`reels-font${spec.text.font === face.id ? " is-on" : ""}`}
                  style={{ fontFamily: face.family, fontWeight: face.bold }}
                  onClick={() => setText("font", face.id, false)}
                  title={lang === "fa" ? face.noteFa : face.noteEn}
                >
                  <b>{face.script === "fa" ? "Aa اب" : "Aa"}</b>
                  <span>{face.label}</span>
                </button>
              ))}
            </div>
            <Field label={t("فونت معنی", "Font of the meaning")}>
              <Select
                value={spec.text.translationFont}
                onChange={(value) => setText("translationFont", value, false)}
                options={REEL_FONTS.map((face) => ({ value: face.id, label: `${face.label}${face.script === "fa" ? t(" · فارسی", " · Persian") : ""}` }))}
              />
            </Field>
            <Field label={t("چیدمان متن", "Text layout")}>
              <Segmented label={t("چیدمان متن", "Text layout")} value={spec.text.layout} onChange={(value) => setText("layout", value, false)} options={opts(LAYOUTS)} />
            </Field>
            {spec.text.layout === "chunks" || spec.text.layout === "poster" ? (
              <Range
                label={spec.text.layout === "chunks" ? t("واژه در هر لحظه", "Words at a time") : t("اندازهٔ هر صفحهٔ پوستر", "Words per poster page")}
                value={spec.text.chunkWords}
                min={1}
                max={6}
                step={1}
                onChange={(value) => setText("chunkWords", value)}
              />
            ) : null}
            {spec.text.layout === "stack" ? (
              <Range label={t("سطرهای قبل و بعد", "Lines before / after")} value={spec.text.stackLines} min={0} max={3} step={1} onChange={(value) => setText("stackLines", value)} />
            ) : null}
            <Toggle checked={spec.text.showOriginal} onChange={(value) => setText("showOriginal", value, false)} label={t("نمایش متن اصلی سطر", "Show the sung line")} />
            <Field label={t("معنی سطر", "Line meaning")}>
              <Segmented
                label={t("معنی سطر", "Line meaning")}
                value={spec.text.translation}
                onChange={(value) => setText("translation", value, false)}
                options={[
                  { value: "fa", label: t("فارسی", "Persian") },
                  { value: "en", label: t("انگلیسی", "English") },
                  { value: "none", label: t("بدون معنی", "None") },
                ]}
              />
            </Field>
            <Toggle checked={spec.text.translationFirst} onChange={(value) => setText("translationFirst", value, false)} label={t("معنی بالای سطر", "Meaning above the line")} />
            <div className="reels-grid2">
              <Field label={t("جای متن", "Text position")}>
                <Segmented
                  label={t("جای متن", "Text position")}
                  value={spec.text.position}
                  onChange={(value) => setText("position", value, false)}
                  options={[
                    { value: "top", label: t("بالا", "Top") },
                    { value: "center", label: t("وسط", "Centre") },
                    { value: "bottom", label: t("پایین", "Bottom") },
                  ]}
                />
              </Field>
              <Field label={t("تراز", "Alignment")}>
                <Segmented label={t("تراز", "Alignment")} value={spec.text.align} onChange={(value) => setText("align", value, false)} options={opts(ALIGNS)} />
              </Field>
            </div>
            <Range label={t("جابه‌جایی عمودی", "Vertical shift")} value={spec.text.offsetY} min={-30} max={30} step={0.5} format={(value) => `${value > 0 ? "+" : ""}${value}%`} onChange={(value) => setText("offsetY", value)} />
            <Range label={t("پهنای متن", "Text width")} value={spec.text.widthPct} min={50} max={100} step={1} format={(value) => `${value}%`} onChange={(value) => setText("widthPct", value)} />
            <Range label={t("اندازهٔ سطر", "Line size")} value={spec.text.sizePct} min={2.5} max={14} step={0.1} format={(value) => value.toFixed(1)} onChange={(value) => setText("sizePct", value)} />
            <Range label={t("اندازهٔ معنی", "Meaning size")} value={spec.text.translationSizePct} min={2.5} max={9} step={0.1} format={(value) => value.toFixed(1)} onChange={(value) => setText("translationSizePct", value)} />
            <div className="reels-grid2">
              <Range label={t("فاصلهٔ خطوط", "Line height")} value={spec.text.lineHeight} min={0.9} max={2} step={0.05} format={(value) => value.toFixed(2)} onChange={(value) => setText("lineHeight", value)} />
              <Range label={t("فاصلهٔ حروف", "Letter spacing")} value={spec.text.letterSpacing} min={-0.05} max={0.3} step={0.01} format={(value) => value.toFixed(2)} onChange={(value) => setText("letterSpacing", value)} />
            </div>
            <Field label={t("حروف", "Letter case")}>
              <Segmented label={t("حروف", "Letter case")} value={spec.text.case} onChange={(value) => setText("case", value, false)} options={opts(CASES)} />
            </Field>
            <ColorField label={t("رنگ متن", "Text colour")} value={spec.text.color} onChange={(value) => setText("color", value)} />
            <ColorField label={t("رنگ تأکید (واژه‌ها، تیتر، نوار)", "Accent (words, title, bars)")} value={spec.text.accent} onChange={(value) => setText("accent", value)} />
            <ColorField label={t("رنگ معنی", "Meaning colour")} value={spec.text.translationColor} onChange={(value) => setText("translationColor", value)} />
            <Toggle checked={spec.text.highlightWords} onChange={(value) => setText("highlightWords", value, false)} label={t("رنگی‌کردن واژه‌های آموزشی در سطر", "Colour the lesson words in the line")} />
            {spec.text.highlightWords ? (
              <>
                <Range label={t("درشتی واژه‌های آموزشی", "Size of lesson words")} value={spec.text.emphasis} min={1} max={2} step={0.05} format={(value) => `${value.toFixed(2)}×`} onChange={(value) => setText("emphasis", value)} />
                <Toggle checked={spec.text.wordGloss} onChange={(value) => setText("wordGloss", value, false)} label={t("معنی کوچک زیر واژه‌های آموزشی", "Small meaning under lesson words")} />
              </>
            ) : null}
            <Field label={t("چالش «کامل کن» (جای خالی)", "“Finish the lyrics” blanks")} hint={t("واژه تا لحظهٔ خوانده‌شدن خالی می‌ماند", "The word stays blank until it is sung")}>
              <Segmented label={t("جای خالی", "Blanks")} value={spec.text.blanks} onChange={(value) => setText("blanks", value, false)} options={opts(BLANKS)} />
            </Field>
            <Toggle checked={spec.text.karaokeBar} onChange={(value) => setText("karaokeBar", value, false)} label={t("نوار کارائوکه زیر سطر", "Karaoke bar under the line")} />
          </Group>

          <Group title={t("جلوه، کادر و حرکت", "Effects, boxes & motion")} icon={Sparkles}>
            <div className="reels-grid2">
              <Field label={t("جلوهٔ حروف", "Letter effect")}>
                <Select value={spec.text.effect} onChange={(value) => setText("effect", value, false)} options={opts(EFFECTS)} />
              </Field>
              <Field label={t("کادر پشت متن", "Box behind the text")}>
                <Select value={spec.text.box} onChange={(value) => setText("box", value, false)} options={opts(BOXES)} />
              </Field>
            </div>
            {spec.text.effect !== "none" ? (
              <>
                <ColorField label={t("رنگ جلوه (سایه، دورخط، نور)", "Effect colour (shadow, outline, light)")} value={spec.text.effectColor} onChange={(value) => setText("effectColor", value)} />
                <Range label={t("شدت جلوه", "Effect strength")} value={spec.text.effectStrength} min={0} max={1} step={0.05} format={pct} onChange={(value) => setText("effectStrength", value)} />
              </>
            ) : null}
            {spec.text.box !== "none" ? (
              <>
                <ColorField label={t("رنگ کادر", "Box colour")} value={spec.text.boxColor} onChange={(value) => setText("boxColor", value)} />
                <div className="reels-grid2">
                  <Range label={t("پررنگی کادر", "Box opacity")} value={spec.text.boxOpacity} min={0.1} max={1} step={0.05} format={pct} onChange={(value) => setText("boxOpacity", value)} />
                  <Range label={t("گردی گوشه‌ها", "Corner roundness")} value={spec.text.boxRadius} min={0} max={1} step={0.05} format={pct} onChange={(value) => setText("boxRadius", value)} />
                </div>
              </>
            ) : null}
            <div className="reels-grid2">
              <Field label={t("ورود سطر", "Line entrance")}>
                <Select value={spec.text.entrance} onChange={(value) => setText("entrance", value, false)} options={opts(ENTRANCES)} />
              </Field>
              <Field label={t("خروج سطر", "Line exit")}>
                <Select value={spec.text.exit} onChange={(value) => setText("exit", value, false)} options={opts(EXITS)} />
              </Field>
              <Field label={t("حرکت واژهٔ در حال خواندن", "Motion of the sung word")}>
                <Select value={spec.text.wordMotion} onChange={(value) => setText("wordMotion", value, false)} options={opts(WORD_MOTIONS)} />
              </Field>
              <Field label={t("حرکت کل متن", "Motion of the whole text")}>
                <Select value={spec.text.motion} onChange={(value) => setText("motion", value, false)} options={opts(BLOCK_MOTIONS)} />
              </Field>
            </div>
            <Range label={t("سرعت حرکت‌ها", "Animation speed")} value={spec.text.speed} min={0.5} max={2} step={0.05} format={(value) => `${value.toFixed(2)}×`} onChange={(value) => setText("speed", value)} />
            <p className="field-hint">
              {t(
                "زمان هر واژه از زمان سطر و طول واژه تخمین زده می‌شود؛ هرچه سطرها در تایم‌لاین دقیق‌تر باشند، حرکت واژه‌ها دقیق‌تر است. قاعدهٔ طلایی: واژه‌ها شلوغ‌تر، حرکت کل متن آرام‌تر.",
                "Word times are estimated from the line time and the word length; the more precise the timeline, the more precise the word motion. Rule of thumb: busier words, calmer block.",
              )}
            </p>
          </Group>

          <Group title={t("صحنه، تزئین و صدا", "Scene, decor & audio-reactive")} icon={Wand2}>
            <Field label={t("صحنهٔ دور متن", "Scene around the text")}>
              <Select value={spec.decor.frame} onChange={(value) => setDecor("frame", value, false)} options={opts(FRAMES)} />
            </Field>
            {spec.decor.frame !== "none" ? (
              <div className="reels-grid2">
                <ColorField label={t("رنگ صحنه", "Scene colour")} value={spec.decor.frameColor} onChange={(value) => setDecor("frameColor", value)} />
                <ColorField label={t("رنگ نوشته روی صحنه", "Ink on the scene")} value={spec.decor.frameInk} onChange={(value) => setDecor("frameInk", value)} />
              </div>
            ) : null}
            <div className="reels-grid2">
              <Field label={t("ذرات معلق", "Particles")}>
                <Select value={spec.decor.particles} onChange={(value) => setDecor("particles", value, false)} options={opts(PARTICLES)} />
              </Field>
              <Field label={t("اکولایزر (واکنش به صدا)", "Visualiser (reacts to sound)")}>
                <Select value={spec.decor.visualizer} onChange={(value) => setDecor("visualizer", value, false)} options={opts(VISUALIZERS)} />
              </Field>
            </div>
            {spec.decor.particles !== "none" ? (
              <>
                <Range label={t("مقدار ذرات", "Particle amount")} value={spec.decor.particleAmount} min={0.05} max={1} step={0.05} format={pct} onChange={(value) => setDecor("particleAmount", value)} />
                <ColorField label={t("رنگ ذرات", "Particle colour")} value={spec.decor.particleColor} onChange={(value) => setDecor("particleColor", value)} />
              </>
            ) : null}
            {spec.decor.visualizer !== "none" ? (
              <ColorField label={t("رنگ اکولایزر", "Visualiser colour")} value={spec.decor.visualizerColor} onChange={(value) => setDecor("visualizerColor", value)} />
            ) : null}
            <Range label={t("تپش با ضرب آهنگ", "Pulse with the beat")} value={spec.decor.beatPulse} min={0} max={1} step={0.05} format={pct} onChange={(value) => setDecor("beatPulse", value)} />
            <div className="reels-grid2">
              <Range label={t("دانهٔ فیلم", "Film grain")} value={spec.decor.grain} min={0} max={1} step={0.05} format={pct} onChange={(value) => setDecor("grain", value)} />
              <Range label={t("تیرگی لبه‌ها", "Vignette")} value={spec.decor.vignette} min={0} max={1} step={0.05} format={pct} onChange={(value) => setDecor("vignette", value)} />
              <Range label={t("نوار سینمایی", "Cinema bars")} value={spec.decor.letterbox} min={0} max={0.2} step={0.01} format={pct} onChange={(value) => setDecor("letterbox", value)} />
              <Range label={t("قاب دور تصویر", "Border")} value={spec.decor.border} min={0} max={0.03} step={0.002} format={(value) => (value === 0 ? t("خاموش", "off") : `${(value * 100).toFixed(1)}%`)} onChange={(value) => setDecor("border", value)} />
            </div>
            {spec.decor.border > 0 ? <ColorField label={t("رنگ قاب", "Border colour")} value={spec.decor.borderColor} onChange={(value) => setDecor("borderColor", value)} /> : null}
            <Toggle checked={spec.decor.scanlines} onChange={(value) => setDecor("scanlines", value, false)} label={t("خطوط اسکن تلویزیون قدیمی", "Old-TV scan lines")} />
          </Group>

          <Group title={t("کارت‌های معنی واژه‌به‌واژه", "Word-by-word meaning cards")} icon={Layers}>
            <Toggle
              checked={spec.wordRow.enabled}
              onChange={(value) => setRow("enabled", value)}
              label={t("زیر یا بالای جمله، برای هر واژه یک کارت با معنی همان واژه", "A card with the meaning of each word, under or over the line")}
            />
            {spec.wordRow.enabled ? (
              <>
                <div className="reels-grid2">
                  <Field label={t("جای کارت‌ها", "Cards position")}>
                    <Segmented
                      label={t("جای کارت‌ها", "Cards position")}
                      value={spec.wordRow.position}
                      onChange={(value) => setRow("position", value)}
                      options={[
                        { value: "below", label: t("زیر جمله", "Below") },
                        { value: "above", label: t("بالای جمله", "Above") },
                      ]}
                    />
                  </Field>
                  <Field label={t("معنی", "Meaning")}>
                    <Segmented
                      label={t("معنی", "Meaning")}
                      value={spec.wordRow.meaning}
                      onChange={(value) => setRow("meaning", value)}
                      options={[
                        { value: "fa", label: t("فارسی", "Persian") },
                        { value: "en", label: t("انگلیسی", "English") },
                      ]}
                    />
                  </Field>
                </div>
                <Field label={t("آمدن کارت‌ها", "How cards appear")}>
                  <Segmented
                    label={t("آمدن کارت‌ها", "How cards appear")}
                    value={spec.wordRow.reveal}
                    onChange={(value) => setRow("reveal", value)}
                    options={[
                      { value: "sung", label: t("هم‌زمان با خوانده‌شدن هر واژه", "As each word is sung") },
                      { value: "stagger", label: t("پشت‌سرهم", "One after another") },
                      { value: "together", label: t("همه با هم", "Together") },
                    ]}
                  />
                </Field>
                <div className="reels-grid2">
                  <Field label={t("کدام واژه‌ها", "Which words")}>
                    <Segmented
                      label={t("کدام واژه‌ها", "Which words")}
                      value={spec.wordRow.words}
                      onChange={(value) => setRow("words", value)}
                      options={[
                        { value: "all", label: t("همهٔ واژه‌ها", "Every word") },
                        { value: "vocab", label: t("فقط واژه‌های درس", "Lesson words") },
                      ]}
                    />
                  </Field>
                  <Field label={t("ظاهر کارت‌ها", "Card look")}>
                    <Select value={spec.wordRow.style} onChange={(value) => setRow("style", value)} options={opts(CARD_STYLES)} />
                  </Field>
                </div>
                <Range label={t("اندازهٔ کارت‌ها", "Card size")} value={spec.wordRow.scale} min={0.6} max={1.8} step={0.05} format={times} onChange={(value) => setRow("scale", value, true)} />
                <p className="field-hint">
                  {t(
                    "معنی هر کارت همان ترجمهٔ واژه‌به‌واژهٔ جمله (توکن‌ها) است؛ اگر خالی باشد معنی واژهٔ درس به کار می‌رود و واژهٔ بی‌معنی فقط خودش نشان داده می‌شود.",
                    "Each card shows the word-by-word translation of the line (tokens); when empty the lesson word's meaning is used, otherwise only the word is shown.",
                  )}
                </p>
              </>
            ) : null}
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
                      options={opts(CARD_STYLES)}
                    />
                  </Field>
                  <Field label={t("نحوهٔ نمایش", "Reveal")}>
                    <Select value={spec.cards.reveal} onChange={(value) => setCards("reveal", value, false)} options={opts(CARD_REVEALS)} />
                  </Field>
                  <Field label={t("جای کارت", "Card position")}>
                    <Select value={spec.cards.position} onChange={(value) => setCards("position", value, false)} options={opts(CARD_POSITIONS)} />
                  </Field>
                </div>
                <Range label={t("اندازهٔ کارت", "Card size")} value={spec.cards.scale} min={0.6} max={1.5} step={0.05} format={(value) => `${value.toFixed(2)}×`} onChange={(value) => setCards("scale", value)} />
                <Field label={t("برچسب بالای کارت", "Chip above the card")} hint={t("خالی = بدون برچسب", "Empty = no chip")}>
                  <TextInput value={spec.cards.label} onChange={(value) => setCards("label", value)} dir="auto" />
                </Field>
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
            <div className="reels-grid2">
              <Field label={t("ظاهر تیتر", "Hook style")}>
                <Select value={spec.brand.hookStyle} onChange={(value) => setBrand("hookStyle", value, false)} options={opts(HOOK_STYLES)} />
              </Field>
              <Field label={t("جای تیتر", "Hook position")}>
                <Segmented
                  label={t("جای تیتر", "Hook position")}
                  value={spec.brand.hookPosition}
                  onChange={(value) => setBrand("hookPosition", value, false)}
                  options={[
                    { value: "top", label: t("بالا", "Top") },
                    { value: "center", label: t("وسط", "Centre") },
                  ]}
                />
              </Field>
            </div>
            <div className="reels-vars" aria-label={t("متغیرها", "Variables")}>
              <span className="field-hint">{t("متغیرها (در تیتر، برچسب و متن‌ها):", "Variables (hook, chips, texts):")}</span>
              {REEL_TEXT_VARIABLES.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className="reels-var mono"
                  title={lang === "fa" ? entry.fa : entry.en}
                  onClick={() => setBrand("hook", `${spec.brand.hook}${spec.brand.hook && !spec.brand.hook.endsWith(" ") ? " " : ""}{${entry.key}}`, false)}
                >
                  {`{${entry.key}}`}
                </button>
              ))}
            </div>
            <Toggle
              checked={spec.brand.showSongTitle}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, showSongTitle: value } }), "song-title", false)}
              label={t("نام آهنگ و خواننده بالای تصویر", "Song title and artist on top")}
            />
            {spec.brand.showSongTitle ? (
              <Field label={t("ظاهر نام آهنگ", "Title style")}>
                <Segmented label={t("ظاهر نام آهنگ", "Title style")} value={spec.brand.titleStyle} onChange={(value) => setBrand("titleStyle", value, false)} options={opts(TITLE_STYLES)} />
              </Field>
            ) : null}
            <Toggle
              checked={spec.brand.progressBar}
              onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, progressBar: value } }), "progress", false)}
              label={t("نوار پیشرفت ویدیو", "Video progress bar")}
            />
            {spec.brand.progressBar ? (
              <Field label={t("جای نوار پیشرفت", "Progress bar position")}>
                <Segmented
                  label={t("جای نوار پیشرفت", "Progress bar position")}
                  value={spec.brand.progressPosition}
                  onChange={(value) => setBrand("progressPosition", value, false)}
                  options={[
                    { value: "top", label: t("بالا", "Top") },
                    { value: "bottom", label: t("پایین", "Bottom") },
                  ]}
                />
              </Field>
            ) : null}
            <div className="reels-grid2">
              <Field label={t("برچسب گوشه (مثلاً «قسمت ۱» یا «B1»)", "Corner label (e.g. “Part 1”, “B1”)")}>
                <TextInput value={spec.brand.badge} onChange={(value) => setBrand("badge", value)} dir="auto" />
              </Field>
              <Field label={t("گوشهٔ برچسب", "Label corner")}>
                <Segmented
                  label={t("گوشهٔ برچسب", "Label corner")}
                  value={spec.brand.badgeCorner}
                  onChange={(value) => setBrand("badgeCorner", value, false)}
                  options={[
                    { value: "top-left", label: t("بالا چپ", "Top left") },
                    { value: "top-right", label: t("بالا راست", "Top right") },
                  ]}
                />
              </Field>
            </div>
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
                <Field label={t("ظاهر کارت پایانی", "End card style")}>
                  <Segmented label={t("ظاهر کارت پایانی", "End card style")} value={spec.brand.ctaStyle} onChange={(value) => setBrand("ctaStyle", value, false)} options={opts(CTA_STYLES)} />
                </Field>
                <Field label={t("عنوان (چندخطی؛ Enter = خط تازه)", "Title (multi-line; Enter = new line)")}>
                  <TextArea
                    rows={2}
                    value={spec.brand.ctaTitle}
                    onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaTitle: value } }), "cta-title")}
                    dir="auto"
                  />
                </Field>
                <Field label={t("متن (چندخطی)", "Text (multi-line)")}>
                  <TextArea
                    rows={3}
                    value={spec.brand.ctaSubtitle}
                    onChange={(value) => change((current) => ({ ...current, brand: { ...current.brand, ctaSubtitle: value } }), "cta-sub")}
                    dir="auto"
                  />
                </Field>
                <Field label={t("متن دکمه (خالی = بدون دکمه)", "Button text (empty = no button)")}>
                  <TextInput value={spec.brand.ctaButton} onChange={(value) => setBrand("ctaButton", value)} dir="auto" />
                </Field>
                {spec.brand.ctaStyle !== "pill" ? (
                  <>
                    <Field label={t("جای محتوا", "Content position")}>
                      <Segmented label={t("جای محتوا", "Content position")} value={spec.invite.align} onChange={(value) => setInvite("align", value)} options={opts(INVITE_ALIGNS)} />
                    </Field>
                    <div className="reels-grid2">
                      <Range label={t("اندازهٔ لوگو (۰ = بدون)", "Logo size (0 = none)")} value={spec.invite.markSize} min={0} max={2} step={0.05} format={times} onChange={(value) => setInvite("markSize", value, true)} />
                      <Range label={t("اندازهٔ عنوان", "Title size")} value={spec.invite.titleSize} min={0.5} max={2} step={0.05} format={times} onChange={(value) => setInvite("titleSize", value, true)} />
                      <Range label={t("اندازهٔ متن", "Text size")} value={spec.invite.subtitleSize} min={0.5} max={2} step={0.05} format={times} onChange={(value) => setInvite("subtitleSize", value, true)} />
                      <Range label={t("اندازهٔ دکمه", "Button size")} value={spec.invite.buttonSize} min={0.5} max={2} step={0.05} format={times} onChange={(value) => setInvite("buttonSize", value, true)} />
                    </div>
                    <Field label={t("مارکت‌ها (به همین ترتیب نشان داده می‌شوند)", "Stores (shown in this order)")}>
                      <div className="reels-seg" role="group" aria-label={t("مارکت‌ها", "Stores")}>
                        {REEL_STORES.map((store) => {
                          const on = spec.invite.stores.includes(store);
                          return (
                            <button
                              key={store}
                              type="button"
                              aria-pressed={on}
                              className={`reels-seg-btn${on ? " is-on" : ""}`}
                              onClick={() => setInvite("stores", on ? spec.invite.stores.filter((entry) => entry !== store) : [...spec.invite.stores, store])}
                            >
                              {lang === "fa" ? STORE_NAMES[store][0] : STORE_NAMES[store][1]}
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                    {spec.invite.stores.length > 0 ? (
                      <div className="reels-grid2">
                        <Field label={t("نمایش مارکت", "Store look")}>
                          <Segmented
                            label={t("نمایش مارکت", "Store look")}
                            value={spec.invite.storeStyle}
                            onChange={(value) => setInvite("storeStyle", value)}
                            options={[
                              { value: "badge", label: t("نشان با نام", "Badge") },
                              { value: "icon", label: t("فقط آیکن", "Icon") },
                            ]}
                          />
                        </Field>
                        <Range label={t("اندازهٔ مارکت‌ها", "Store size")} value={spec.invite.storeSize} min={0.5} max={1.8} step={0.05} format={times} onChange={(value) => setInvite("storeSize", value, true)} />
                      </div>
                    ) : null}
                    <span className="field-label">{t("انیمیشن ورود هر بخش", "Entrance of each part")}</span>
                    <div className="reels-grid2">
                      {REEL_INVITE_PARTS.map((part) => (
                        <Field key={part} label={lang === "fa" ? INVITE_PART_NAMES[part][0] : INVITE_PART_NAMES[part][1]}>
                          <Select
                            value={spec.invite.anim[part]}
                            onChange={(value: ReelInviteAnim) => setInvite("anim", { ...spec.invite.anim, [part]: value })}
                            options={opts(INVITE_ANIMS)}
                          />
                        </Field>
                      ))}
                    </div>
                    <Range
                      label={t("فاصلهٔ ورود بخش‌ها", "Delay between parts")}
                      value={spec.invite.staggerMs}
                      min={0}
                      max={800}
                      step={20}
                      format={(value) => `${value}ms`}
                      onChange={(value) => setInvite("staggerMs", value, true)}
                    />
                    <Field label={t("پس‌زمینه", "Background")}>
                      <Select value={spec.invite.background} onChange={(value) => setInvite("background", value)} options={opts(INVITE_BACKGROUNDS)} />
                    </Field>
                    <div className="reels-grid2">
                      <ColorField label={t("رنگ پس‌زمینه", "Background colour")} value={spec.invite.bgColor} onChange={(value) => setInvite("bgColor", value)} />
                      <ColorField label={t("رنگ متن", "Text colour")} value={spec.invite.textColor} onChange={(value) => setInvite("textColor", value)} />
                    </div>
                    <Range label={t("پوشانندگی پس‌زمینه", "Background opacity")} value={spec.invite.bgOpacity} min={0} max={1} step={0.02} format={pct} onChange={(value) => setInvite("bgOpacity", value, true)} />
                  </>
                ) : null}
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
          </GroupsSignal.Provider>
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
