import type { Edition } from "./edition";
import type { TargetLanguage } from "./types";

/**
 * Work package (`.rdwork`, 1.0.55): how a song travels between Reedance
 * Operator and Reedance Studio, in both directions.
 *
 * The operator finishes a song (content, audio, cover, story audio, timings,
 * line reviews, teacher-voice recordings) and builds one `.rdwork`; the owner
 * drops it on the studio, checks it and builds the real `.rdpack` there. The
 * studio can send a song back the same way. A work package is never read by
 * the Android app and never holds pack keys, approval or the rights checklist.
 *
 * Container, format 2 (1.0.57, src/main/workSeal.ts): "RDWORK2\0", a JSON
 * header, the ZIP in 1 MiB AES-256-GCM segments and an Ed25519 signature.
 *
 *  - Sealed to its readers: the content key is wrapped for each reader with
 *    X-Wing (ML-KEM-768 + X25519, a post-quantum hybrid KEM) and HKDF-SHA256.
 *    An operator package is readable by Reedance Studio and by the operator
 *    who made it, never by another operator. A studio package is addressed to
 *    the chosen operator(s) and to the studio.
 *  - Signed by its maker: every operator app has its own key pair (made on the
 *    first start, kept with Windows DPAPI). The studio shows the maker's
 *    fingerprint, remembers operators it trusts and refuses blocked ones; the
 *    operator app accepts only the studio's own signature.
 *  - One id per package: the studio sees when a package was already imported.
 *
 * Format 1 (1.0.55, "RDWORK1\0", one AES-256-GCM key in both apps, no
 * signature) is still opened by the studio, with a warning; the operator app
 * no longer holds that key.
 *
 * ZIP entries (nothing else is accepted):
 *
 *   work.json            WorkManifest (below)
 *   draft.json           the song content exactly as the project stores it
 *   timing.json          WorkTiming (lyric and story timings, reviews)
 *   media/audio.<ext>    the song audio            (optional)
 *   media/cover.<ext>    the cover                 (optional)
 *   media/story.<ext>    the story narration audio (optional)
 *   voices/store.json    the teacher-voices store  (optional)
 *   voices/<asset>       each recording it points at
 *
 * Section and type (1.0.58). One `.rdwork` format will carry the work of
 * several operator apps: the songs operator today, a ReeView (films) and a
 * ReeTalk (dialogues) operator later. Every package says which part of
 * Reedance it belongs to, twice: in the signed container header (readable
 * before decryption, so any app can say "this package is for the ReeView
 * operator" without the key) and in `work.json` (`content`). Both must agree.
 *
 *   content.section   "song" | "reeview" | "reetalk"      (WORK_SECTIONS)
 *   content.type      what the payload is, per section      (WORK_SECTION_INFO)
 *   content.schema    version of that section's entries (1)
 *
 * Packages made before 1.0.58 have neither and are songs. An app opens only
 * the sections it supports and names the right app for the others.
 */
export const WORK_EXTENSION = "rdwork";
export const WORK_FORMAT = "reedance-work";
export const WORK_FORMAT_VERSION = 2;
/** Manifest versions this app reads (1 = 1.0.55 packages). */
export const WORK_FORMAT_VERSIONS = [1, 2] as const;
/** Whole file. Audio is capped at 240 MiB per file; a song with story and voices stays far below. */
export const WORK_MAX_BYTES = 1024 * 1024 * 1024;
export const WORK_NOTE_MAX = 2000;
export const OPERATOR_NAME_MAX = 80;

/** The parts of Reedance a work package can belong to (1.0.58). */
export const WORK_SECTIONS = ["song", "reeview", "reetalk"] as const;
export type WorkSection = (typeof WORK_SECTIONS)[number];

export interface WorkSectionInfo {
  /** `content.type` of this section's packages. */
  type: string;
  /** Newest `content.schema` this app reads for the section. */
  schema: number;
  fa: string;
  en: string;
  /** The operator app that makes these packages. */
  appFa: string;
  appEn: string;
  /** This version of the apps can build and open the section's packages. */
  supported: boolean;
}

export const WORK_SECTION_INFO: Record<WorkSection, WorkSectionInfo> = {
  song: {
    type: "song-project",
    schema: 1,
    fa: "آهنگ‌ها",
    en: "Songs",
    appFa: "Reedance Operator (آهنگ‌ها)",
    appEn: "Reedance Operator (songs)",
    supported: true,
  },
  reeview: {
    type: "reeview-film",
    schema: 1,
    fa: "ReeView (فیلم و انیمیشن)",
    en: "ReeView (films and animations)",
    appFa: "اپراتور ReeView (در راه)",
    appEn: "ReeView operator (planned)",
    supported: false,
  },
  reetalk: {
    type: "reetalk-dialogue",
    schema: 1,
    fa: "ReeTalk (گفت‌وگو)",
    en: "ReeTalk (dialogues)",
    appFa: "اپراتور ReeTalk (در راه)",
    appEn: "ReeTalk operator (planned)",
    supported: false,
  },
};

export interface WorkContent {
  section: WorkSection;
  type: string;
  schema: number;
}

/** What a package without `content` (made before 1.0.58) is. */
export const LEGACY_WORK_CONTENT: WorkContent = { section: "song", type: WORK_SECTION_INFO.song.type, schema: 1 };

export function workContentFor(section: WorkSection): WorkContent {
  return { section, type: WORK_SECTION_INFO[section].type, schema: WORK_SECTION_INFO[section].schema };
}

function sectionName(section: string): string {
  const info = (WORK_SECTION_INFO as Record<string, WorkSectionInfo | undefined>)[section];
  return info ? `${info.en} / ${info.fa}` : section;
}

/**
 * Checks a section / type pair from a header or a manifest: an unknown
 * section or a newer schema asks for an update, a known section this app
 * does not open names the app that does. Returns the clean content.
 */
export function checkWorkContent(raw: unknown, where: string): WorkContent {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(`${where}.content must be an object`);
  const value = raw as Record<string, unknown>;
  const section = value.section;
  const type = value.type;
  if (typeof section !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(section)) fail(`${where}.content.section is invalid`);
  if (typeof type !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(type)) fail(`${where}.content.type is invalid`);
  if (!(WORK_SECTIONS as readonly string[]).includes(section)) {
    throw new Error(
      `work package: this package is for the "${section}" section, which this app does not know; update the app / این بستهٔ کار مال بخش «${section}» است که این نسخه نمی‌شناسد؛ برنامه را به‌روز کنید`,
    );
  }
  const info = WORK_SECTION_INFO[section as WorkSection];
  if (!info.supported) {
    throw new Error(
      `work package: this package belongs to ${info.en}; open it with ${info.appEn} / این بستهٔ کار مال بخش ${info.fa} است و با ${info.appFa} باز می‌شود، نه این برنامه`,
    );
  }
  if (type !== info.type) fail(`${where}.content.type "${type}" does not belong to the ${sectionName(section)} section`);
  let schema = info.schema;
  if (value.schema !== undefined) {
    if (typeof value.schema !== "number" || !Number.isInteger(value.schema) || value.schema < 1) fail(`${where}.content.schema is invalid`);
    if (value.schema > info.schema) throw new Error(`work package: content schema ${value.schema} is newer than this app; update the app / نسخهٔ برنامه را به‌روز کنید`);
    schema = value.schema;
  }
  return { section: section as WorkSection, type, schema };
}

export const WORK_ENTRY = /^(work\.json|draft\.json|timing\.json|media\/(audio|story)\.(mp3|m4a|wav)|media\/cover\.(jpg|png|webp)|voices\/store\.json|voices\/[a-f0-9]{24}\.(mp3|m4a|wav))$/;

export interface WorkFileRef {
  sha256: string;
  bytes: number;
}

export interface WorkMediaRef {
  /** ZIP entry, e.g. `media/audio.mp3`. */
  entry: string;
  /** Original file name on the sender's computer (shown in the project). */
  fileName: string;
  sha256: string;
  durationMs?: number;
}

export interface WorkSummary {
  lines: number;
  timed: number;
  reviewed: number;
  storyLines: number;
  storyTimed: number;
  voiceBoxes: number;
  voiceFiles: number;
  errors: number;
  warnings: number;
}

export interface WorkManifest {
  format: typeof WORK_FORMAT;
  formatVersion: (typeof WORK_FORMAT_VERSIONS)[number];
  /** Format 2: the same id as the container header (32 hex). */
  packageId?: string;
  createdAt: string;
  /** Which part of Reedance this package is for (1.0.58; older packages: songs). */
  content: WorkContent;
  app: { edition: Edition; version: string };
  /**
   * Who made it: the operator name from Settings and (format 2) the
   * fingerprint of the key that signed the package (must match the header).
   */
  operator: { name: string; fingerprint?: string };
  note: string;
  project: {
    kind: "song";
    songId: string;
    targetLanguage: TargetLanguage;
    title: string;
    artist: string;
    level: string;
  };
  media: { audio?: WorkMediaRef; cover?: WorkMediaRef; story?: WorkMediaRef };
  /** Every other entry with its SHA-256 (the manifest itself excluded). */
  files: Record<string, WorkFileRef>;
  summary: WorkSummary;
}

export interface WorkLyricTiming {
  lineId: string;
  startMs: number | null;
  endMs: number | null;
  source: "manual" | "imported" | "whisper";
  confidence: number | null;
  reviewed: boolean;
}

export interface WorkStoryTiming {
  lineId: string;
  startMs: number | null;
  endMs: number | null;
}

export interface WorkTiming {
  /** The audio these lyric timings belong to (null = no audio, no timings). */
  audioSha256: string | null;
  lyric: WorkLyricTiming[];
  storyAudioSha256: string | null;
  story: WorkStoryTiming[];
}

/** What the studio shows before it imports a work package. */
export interface WorkPreview {
  /** Opaque handle of the picked file for `work.import`. */
  ticket: string;
  fileName: string;
  bytes: number;
  manifest: WorkManifest;
  /** The project this package updates, if one exists for the same song and language. */
  existing: { projectId: string; title: string; updatedAt: string } | null;
  security: WorkSecurity;
}

/**
 * Who stands behind a package, as the receiving app judged it:
 *
 *   studio   signed by Reedance Studio's own key
 *   self     signed by this operator app's key (a package it made itself)
 *   trusted  signed by an operator the studio already trusts
 *   new      signed by an operator key the studio has never seen
 *   blocked  signed by an operator the studio blocked (import refused)
 *   legacy   format 1 (1.0.55): no signature, one shared key
 */
export type WorkVerdict = "studio" | "self" | "trusted" | "new" | "blocked" | "legacy";

export interface WorkSecurity {
  container: 1 | 2;
  verdict: WorkVerdict;
  packageId: string | null;
  /** The signing key (format 2). */
  signer: { kind: "studio" | "operator"; fingerprint: string } | null;
  /** The name the studio knows this key by, when it differs from the manifest. */
  knownAs: string | null;
  /** Another trusted key already uses this operator name (possible impersonation). */
  nameClash: { name: string; fingerprint: string } | null;
  /** How many keys can open the package. */
  readers: number;
  /** This exact package was imported before. */
  duplicate: { importedAt: string; projectId: string } | null;
  /** What the user must confirm before the import (empty = nothing). */
  confirm: ("trust-new" | "legacy")[];
}

/** What the user confirmed in the import dialog. */
export interface WorkImportConfirm {
  trustNew?: boolean;
  acceptLegacy?: boolean;
}

/** This app's own work-package key, as the renderer may see it (never the secret). */
export interface WorkIdentityInfo {
  kind: "studio" | "operator";
  fingerprint: string;
  createdAt: string;
  /** Secret kept with the OS key store (Windows DPAPI); false = plain file fallback. */
  protected: boolean;
}

export type WorkOperatorStatus = "trusted" | "blocked";

/** An operator key the studio knows (Settings → «اپراتورها»). */
export interface WorkOperatorRecord {
  fingerprint: string;
  name: string;
  status: WorkOperatorStatus;
  /** base64 public keys: sign (Ed25519, 32 bytes), box (X-Wing, 1216 bytes). */
  signPub: string;
  boxPub: string;
  firstSeen: string;
  lastSeen: string;
  packages: number;
  source: "package" | "card";
}

/** `.rdid`: an operator's public identity card (to send packages to them). */
export const WORK_ID_EXTENSION = "rdid";
export const WORK_ID_FORMAT = "reedance-identity" as const;
export interface WorkIdentityCard {
  format: typeof WORK_ID_FORMAT;
  version: 1;
  kind: "operator";
  name: string;
  createdAt: string;
  signPub: string;
  boxPub: string;
  fingerprint: string;
  /** Ed25519 by signPub over the canonical card text (see workIdentity.ts). */
  signature: string;
}

/** `7F3A-91C2-0B5E-D4A8-…`: 128 bits of the fingerprint, for reading aloud. */
export function formatFingerprint(fingerprint: string): string {
  return (fingerprint.slice(0, 32).toUpperCase().match(/.{1,4}/g) ?? []).join("-");
}

export interface WorkImportOutcome {
  projectId: string;
  created: boolean;
  title: string;
  songId: string;
  operator: string;
  createdAt: string;
  note: string;
  summary: WorkSummary;
  /** Media actually taken from the package. */
  applied: { audio: boolean; cover: boolean; story: boolean; voices: number; lyricTimings: number; storyTimings: number; reviewed: number };
  warnings: string[];
}

export interface WorkExportOutcome {
  path: string;
  bytes: number;
  manifest: WorkManifest;
  /** The readable song cover written beside the `.rdwork` (`<name>.cover.jpg`, 1.0.63), when the song has one. */
  coverPath?: string;
}

/** Where a project's content last came from (shown in the project header). */
export interface WorkOrigin {
  operator: string;
  createdAt: string;
  importedAt: string;
  note: string;
  edition: Edition;
  /** Format 2: the signing key and how it was judged at import. */
  fingerprint?: string;
  verdict?: WorkVerdict;
}

/** `my-song-en-2026-12-14-0930.rdwork` */
export function workFileName(songId: string, language: string, at: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`;
  const slug = songId.replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "song";
  return `${slug}-${language}-${stamp}.${WORK_EXTENSION}`;
}

export function cleanOperatorName(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, OPERATOR_NAME_MAX) : "";
}

const SHA = /^[a-f0-9]{64}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function fail(message: string): never {
  throw new Error(`work package: ${message} / بستهٔ کار معتبر نیست: ${message}`);
}

function record(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${name} must be an object`);
  return value as Record<string, unknown>;
}

function text(value: unknown, name: string, max: number, allowEmpty = false): string {
  if (typeof value !== "string" || value.length > max || (!allowEmpty && !value.trim())) fail(`${name} is missing or too long`);
  return value;
}

function count(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100_000) fail(`${name} must be a count`);
  return value;
}

function mediaRef(value: unknown, name: string, entry: RegExp): WorkMediaRef | undefined {
  if (value === undefined) return undefined;
  const raw = record(value, name);
  const ref: WorkMediaRef = {
    entry: text(raw.entry, `${name}.entry`, 64),
    fileName: text(raw.fileName, `${name}.fileName`, 260),
    sha256: text(raw.sha256, `${name}.sha256`, 64),
  };
  if (!entry.test(ref.entry)) fail(`${name}.entry is not allowed`);
  if (!SHA.test(ref.sha256)) fail(`${name}.sha256 is not a SHA-256`);
  if (raw.durationMs !== undefined) {
    if (typeof raw.durationMs !== "number" || !Number.isFinite(raw.durationMs) || raw.durationMs < 0) fail(`${name}.durationMs is invalid`);
    ref.durationMs = Math.round(raw.durationMs);
  }
  return ref;
}

/** Strict check of `work.json`; returns a clean copy. */
export function parseWorkManifest(value: unknown, languages: readonly string[]): WorkManifest {
  const raw = record(value, "work.json");
  if (raw.format !== WORK_FORMAT) fail("this is not a Reedance work package");
  const formatVersion = WORK_FORMAT_VERSIONS.find((version) => version === raw.formatVersion);
  if (formatVersion === undefined) fail(`format version ${String(raw.formatVersion)} is newer than this app; update the app`);
  const createdAt = text(raw.createdAt, "createdAt", 40);
  if (!ISO.test(createdAt)) fail("createdAt is not an ISO time");
  const app = record(raw.app, "app");
  if (app.edition !== "studio" && app.edition !== "operator") fail("app.edition is invalid");
  const operator = record(raw.operator, "operator");
  // 1.0.58: the section first, so a ReeView or ReeTalk package names its own app instead of failing on song fields.
  const content = raw.content === undefined ? LEGACY_WORK_CONTENT : checkWorkContent(raw.content, "work.json");
  const project = record(raw.project, "project");
  if (project.kind !== content.section) fail(`project.kind "${String(project.kind)}" does not match the section "${content.section}"`);
  if (project.kind !== "song") fail("only songs travel in a work package");
  const targetLanguage = text(project.targetLanguage, "project.targetLanguage", 8);
  if (!languages.includes(targetLanguage)) fail(`language "${targetLanguage}" is not supported`);
  const songId = text(project.songId, "project.songId", 120);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(songId)) fail("project.songId is not a slug");
  const media = record(raw.media ?? {}, "media");
  const files = record(raw.files, "files");
  const cleanFiles: Record<string, WorkFileRef> = {};
  for (const [name, ref] of Object.entries(files)) {
    if (!WORK_ENTRY.test(name) || name === "work.json") fail(`files lists "${name}", which is not allowed`);
    const item = record(ref, `files.${name}`);
    const sha256 = text(item.sha256, `files.${name}.sha256`, 64);
    if (!SHA.test(sha256)) fail(`files.${name}.sha256 is not a SHA-256`);
    const bytes = item.bytes;
    if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes < 0 || bytes > WORK_MAX_BYTES) fail(`files.${name}.bytes is invalid`);
    cleanFiles[name] = { sha256, bytes };
  }
  if (!cleanFiles["draft.json"]) fail("draft.json is missing");
  if (!cleanFiles["timing.json"]) fail("timing.json is missing");
  const summary = record(raw.summary, "summary");
  let packageId: string | undefined;
  let fingerprint: string | undefined;
  if (formatVersion >= 2) {
    packageId = typeof raw.packageId === "string" && /^[a-f0-9]{32}$/.test(raw.packageId) ? raw.packageId : fail("packageId is invalid");
    fingerprint = typeof operator.fingerprint === "string" && SHA.test(operator.fingerprint) ? operator.fingerprint : fail("operator.fingerprint is invalid");
  }
  const manifest: WorkManifest = {
    format: WORK_FORMAT,
    formatVersion,
    ...(packageId ? { packageId } : {}),
    createdAt,
    content,
    app: { edition: app.edition, version: text(app.version, "app.version", 40) },
    operator: {
      name: cleanOperatorName(text(operator.name, "operator.name", OPERATOR_NAME_MAX * 2)) || fail("operator.name is empty"),
      ...(fingerprint ? { fingerprint } : {}),
    },
    note: text(raw.note ?? "", "note", WORK_NOTE_MAX, true),
    project: {
      kind: "song",
      songId,
      targetLanguage: targetLanguage as TargetLanguage,
      title: text(project.title, "project.title", 300, true),
      artist: text(project.artist ?? "", "project.artist", 300, true),
      level: text(project.level ?? "", "project.level", 4, true),
    },
    media: {},
    files: cleanFiles,
    summary: {
      lines: count(summary.lines, "summary.lines"),
      timed: count(summary.timed, "summary.timed"),
      reviewed: count(summary.reviewed, "summary.reviewed"),
      storyLines: count(summary.storyLines, "summary.storyLines"),
      storyTimed: count(summary.storyTimed, "summary.storyTimed"),
      voiceBoxes: count(summary.voiceBoxes, "summary.voiceBoxes"),
      voiceFiles: count(summary.voiceFiles, "summary.voiceFiles"),
      errors: count(summary.errors, "summary.errors"),
      warnings: count(summary.warnings, "summary.warnings"),
    },
  };
  const audio = mediaRef(media.audio, "media.audio", /^media\/audio\.(mp3|m4a|wav)$/);
  const cover = mediaRef(media.cover, "media.cover", /^media\/cover\.(jpg|png|webp)$/);
  const story = mediaRef(media.story, "media.story", /^media\/story\.(mp3|m4a|wav)$/);
  for (const [name, ref] of [
    ["audio", audio],
    ["cover", cover],
    ["story", story],
  ] as const) {
    if (!ref) continue;
    const file = cleanFiles[ref.entry];
    if (!file || file.sha256 !== ref.sha256) fail(`media.${name} does not match its file`);
    manifest.media[name] = ref;
  }
  if (story && !audio) fail("a story audio needs the song audio");
  return manifest;
}

/** Strict check of `timing.json` against the draft's line ids. */
export function parseWorkTiming(value: unknown, lineIds: ReadonlySet<string>, storyIds: ReadonlySet<string>): WorkTiming {
  const raw = record(value, "timing.json");
  const ms = (input: unknown, name: string): number | null => {
    if (input === null) return null;
    if (typeof input !== "number" || !Number.isInteger(input) || input < 0 || input > 86_400_000) fail(`${name} is not a time in ms`);
    return input;
  };
  const sha = (input: unknown, name: string): string | null => {
    if (input === null || input === undefined) return null;
    if (typeof input !== "string" || !SHA.test(input)) fail(`${name} is not a SHA-256`);
    return input;
  };
  const lyricRaw = Array.isArray(raw.lyric) ? raw.lyric : fail("timing.lyric must be a list");
  const storyRaw = Array.isArray(raw.story) ? raw.story : fail("timing.story must be a list");
  const seen = new Set<string>();
  const lyric: WorkLyricTiming[] = lyricRaw.map((item, index) => {
    const entry = record(item, `timing.lyric[${index}]`);
    const lineId = text(entry.lineId, `timing.lyric[${index}].lineId`, 120);
    if (!lineIds.has(lineId)) fail(`timing for unknown line "${lineId}"`);
    if (seen.has(lineId)) fail(`two timings for line "${lineId}"`);
    seen.add(lineId);
    const startMs = ms(entry.startMs, `${lineId}.startMs`);
    const endMs = ms(entry.endMs, `${lineId}.endMs`);
    if (startMs !== null && endMs !== null && endMs <= startMs) fail(`${lineId}: the end is not after the start`);
    const source = entry.source === "imported" || entry.source === "whisper" ? entry.source : "manual";
    const confidence = typeof entry.confidence === "number" && Number.isFinite(entry.confidence) ? Math.max(0, Math.min(1, entry.confidence)) : null;
    return { lineId, startMs, endMs, source, confidence, reviewed: entry.reviewed === true && startMs !== null };
  });
  const storySeen = new Set<string>();
  const story: WorkStoryTiming[] = storyRaw.map((item, index) => {
    const entry = record(item, `timing.story[${index}]`);
    const lineId = text(entry.lineId, `timing.story[${index}].lineId`, 120);
    if (!storyIds.has(lineId)) fail(`timing for unknown story line "${lineId}"`);
    if (storySeen.has(lineId)) fail(`two timings for story line "${lineId}"`);
    storySeen.add(lineId);
    const startMs = ms(entry.startMs, `${lineId}.startMs`);
    const endMs = ms(entry.endMs, `${lineId}.endMs`);
    if (startMs !== null && endMs !== null && endMs <= startMs) fail(`${lineId}: the end is not after the start`);
    return { lineId, startMs, endMs };
  });
  return { audioSha256: sha(raw.audioSha256, "timing.audioSha256"), lyric, storyAudioSha256: sha(raw.storyAudioSha256, "timing.storyAudioSha256"), story };
}
