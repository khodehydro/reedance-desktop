import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { unzipSync, zipSync, type Zippable } from "fflate";
import { EDITION } from "../shared/edition";
import { SUPPORTED_LANGUAGES, isReeTalkContent, type DraftContent, type MarkPatch } from "../shared/types";
import { storyTimingLines } from "../shared/storyTiming";
import { normalizeVoicesStore, type VoiceAsset, type VoicesStoreDoc } from "../shared/voicesStore";
import {
  WORK_ENTRY,
  WORK_FORMAT,
  WORK_FORMAT_VERSION,
  WORK_MAX_BYTES,
  WORK_NOTE_MAX,
  LEGACY_WORK_CONTENT,
  WORK_EXTENSION,
  checkWorkContent,
  cleanOperatorName,
  parseWorkManifest,
  workContentFor,
  type WorkContent,
  parseWorkTiming,
  type WorkExportOutcome,
  type WorkFileRef,
  type WorkImportConfirm,
  type WorkImportOutcome,
  type WorkManifest,
  type WorkMediaRef,
  type WorkOrigin,
  type WorkPreview,
  type WorkSecurity,
  type WorkTiming,
} from "../shared/work";
import { all, audit, flushNow, get } from "./db";
import { parseDraftBytes } from "./import";
import { AUDIO_MAX_BYTES, COVER_LIMITS, COVER_MAX_BYTES, hashFile, importAudio, importCover, importStoryAudio, withMeasuredDuration } from "./media";
import { readFileLimited, writeFileAtomic } from "./paths";
import {
  createProject,
  getProjectDetail,
  loadProject,
  readMedia,
  readProjectContent,
  readStoryMarks,
  replaceProjectDraft,
  saveMarks,
  saveMedia,
  saveRawSnapshot,
  saveStoryMarks,
  setReviewed,
} from "./projects";
import { readVoiceAsset, readVoicesStore, storeVoiceAsset, writeVoicesStore } from "./voicesStore";
import { WORK_KEY_ID, workKey } from "./workKey";
import { myKeyPair, studioReader, studioSignPublic } from "./workIdentity";
import { inspectWork2, isWork2, openWork2, sealWork2, type WorkEnvelope, type WorkKeyPair, type WorkReader } from "./workSeal";
import { findOperator, markPackageSeen, nameClash, rememberOperator, seenPackage } from "./workTrust";

/** Format 1 (1.0.55): read by the studio only. Format 2 is in ./workSeal. */
export const WORK_MAGIC = Buffer.from("RDWORK1\0", "ascii");
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = WORK_MAGIC.length + NONCE_BYTES + 8;
/** ZIP plaintext cap (the whole package, audio included). */
const PLAIN_MAX = WORK_MAX_BYTES;
/** Whole file: the ZIP plus header, segment tags and signature. */
export const WORK_FILE_MAX = WORK_MAX_BYTES + 1024 * 1024;
const JSON_MAX = 8 * 1024 * 1024;
/** First bytes of a finished .rdpack, to name the mistake (kept as bytes: the pack code is not in the operator app). */
const PACK_MAGIC_BYTES = Buffer.from([0x52, 0x44, 0x50, 0x41, 0x43, 0x4b, 0x31]);

function sha256(data: Buffer | Uint8Array): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** Format 1, kept so tests can make a 1.0.55 package. Never used to write a real one. */
export function sealWorkLegacy(zip: Buffer, key: Buffer = workKey(), nonce: Buffer = crypto.randomBytes(NONCE_BYTES)): Buffer {
  if (zip.length > PLAIN_MAX) throw new Error("work package is larger than 1 GiB / بستهٔ کار از ۱ گیگابایت بزرگ‌تر است");
  const header = Buffer.alloc(HEADER_BYTES);
  WORK_MAGIC.copy(header, 0);
  nonce.copy(header, WORK_MAGIC.length);
  header.writeBigUInt64BE(BigInt(zip.length), WORK_MAGIC.length + NONCE_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(header);
  const body = Buffer.concat([cipher.update(zip), cipher.final()]);
  return Buffer.concat([header, body, cipher.getAuthTag()]);
}

function notAWorkPackage(file: Buffer): never {
  if (file.subarray(0, PACK_MAGIC_BYTES.length).equals(PACK_MAGIC_BYTES)) {
    throw new Error("this is a finished .rdpack for the Android app, not a work package / این فایل بستهٔ نهایی .rdpack است، نه بستهٔ کار");
  }
  throw new Error("not a Reedance work package (.rdwork) / این فایل بستهٔ کار ری‌دنس نیست");
}

export function openWorkLegacy(file: Buffer, key?: Buffer): Buffer {
  if (file.length < HEADER_BYTES + TAG_BYTES || !file.subarray(0, WORK_MAGIC.length).equals(WORK_MAGIC)) notAWorkPackage(file);
  if (!key && EDITION === "operator") {
    throw new Error("this work package is in the old 1.0.55 format; ask for a new one / این بستهٔ کار با قالب قدیمی 1.0.55 است؛ بستهٔ تازه بخواهید");
  }
  key = key ?? workKey();
  const header = file.subarray(0, HEADER_BYTES);
  const nonce = header.subarray(WORK_MAGIC.length, WORK_MAGIC.length + NONCE_BYTES);
  const length = header.readBigUInt64BE(WORK_MAGIC.length + NONCE_BYTES);
  const body = file.subarray(HEADER_BYTES, file.length - TAG_BYTES);
  if (BigInt(body.length) !== length || length > BigInt(PLAIN_MAX)) throw new Error("work package is truncated or damaged / بستهٔ کار ناقص یا خراب است");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAAD(header);
  decipher.setAuthTag(file.subarray(file.length - TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new Error("work package was changed or damaged after it was made / بستهٔ کار بعد از ساخته شدن تغییر کرده یا خراب شده است");
  }
}

export interface SealOptions {
  signer?: WorkKeyPair;
  /** Extra readers besides the studio and the signer (the operators a studio package goes to). */
  readers?: WorkReader[];
  packageId?: string;
  createdAt?: string;
  segment?: number;
  /** Section and type, written into the signed header too (1.0.58). */
  content?: WorkContent;
}

/** Who can open a package: always the studio and the maker, plus `extra`. */
export function packageReaders(signer: WorkKeyPair, extra: WorkReader[] = []): WorkReader[] {
  return [studioReader(), { boxPub: signer.boxPub, fingerprint: signer.fingerprint }, ...extra];
}

/** Format 2: seal a ZIP for the studio, the maker and any extra readers, signed by the maker. */
export function sealWork(zip: Buffer, options: SealOptions = {}): Buffer {
  if (zip.length > PLAIN_MAX) throw new Error("work package is larger than 1 GiB / بستهٔ کار از ۱ گیگابایت بزرگ‌تر است");
  const signer = options.signer ?? myKeyPair();
  return sealWork2({
    plain: zip,
    signer,
    readers: packageReaders(signer, options.readers),
    packageId: options.packageId,
    createdAt: options.createdAt,
    segment: options.segment,
    ...(options.content ? { content: { section: options.content.section, type: options.content.type } } : {}),
  });
}

export interface OpenedContainer {
  plain: Buffer;
  /** null = format 1 (no signature). */
  envelope: WorkEnvelope | null;
}

/**
 * Check, then decrypt. Format 2: the signature first, then who signed it (a
 * package that says "studio" must carry the studio's signature; an operator
 * app accepts only the studio's or its own), then the reader stanza.
 */
export function openWork(file: Buffer, keys: WorkKeyPair[] = [myKeyPair()]): OpenedContainer {
  if (!isWork2(file)) {
    if (file.subarray(0, WORK_MAGIC.length).equals(WORK_MAGIC)) return { plain: openWorkLegacy(file), envelope: null };
    notAWorkPackage(file);
  }
  const envelope = inspectWork2(file, PLAIN_MAX);
  // 1.0.58: a package for another section (ReeView, ReeTalk) names its app before anything is decrypted.
  if (envelope.header.content) checkWorkContent(envelope.header.content, "header");
  const { signer } = envelope;
  if (signer.kind === "studio" && !signer.signPub.equals(studioSignPublic())) {
    throw new Error("this work package says it comes from Reedance Studio but is not signed by it / امضای این بسته مال استودیو نیست");
  }
  const self = keys.some((key) => key.fingerprint === signer.fingerprint);
  if (EDITION === "operator" && signer.kind !== "studio" && !self) {
    throw new Error("this work package was made by another operator; only Reedance Studio opens it / این بسته را اپراتور دیگری ساخته؛ فقط استودیو بازش می‌کند");
  }
  return { plain: openWork2(file, envelope, keys), envelope };
}

function readEntries(zip: Buffer): Map<string, Buffer> {
  let total = 0;
  let count = 0;
  const files = unzipSync(new Uint8Array(zip.buffer, zip.byteOffset, zip.length), {
    filter: (file) => {
      if (!WORK_ENTRY.test(file.name)) throw new Error(`work package holds an unexpected file "${file.name.slice(0, 80)}"`);
      count += 1;
      total += file.originalSize;
      if (count > 64) throw new Error("work package holds too many files");
      if (total > PLAIN_MAX) throw new Error("work package expands beyond 1 GiB");
      return true;
    },
  });
  const out = new Map<string, Buffer>();
  for (const [name, data] of Object.entries(files)) out.set(name, Buffer.from(data.buffer, data.byteOffset, data.length));
  return out;
}

function jsonEntry(entries: Map<string, Buffer>, name: string): unknown {
  const bytes = entries.get(name);
  if (!bytes) throw new Error(`work package: ${name} is missing`);
  if (bytes.length > JSON_MAX) throw new Error(`work package: ${name} is too large`);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error(`work package: ${name} is not valid JSON`);
  }
}

/* ------------------------------------------------------------------ */
/* Export                                                               */
/* ------------------------------------------------------------------ */

function lyricIds(content: DraftContent): string[] {
  return [...new Set(content.lyrics.map((line) => line.id).filter((value): value is string => typeof value === "string"))];
}

function voiceAssets(doc: VoicesStoreDoc): VoiceAsset[] {
  const assets = new Map<string, VoiceAsset>();
  if (doc.source) assets.set(doc.source.assetId, doc.source);
  for (const file of Object.values(doc.files)) assets.set(file.assetId, file);
  return [...assets.values()];
}

export interface BuildWorkInput {
  operatorName: string;
  note?: string;
  appVersion: string;
  now?: Date;
  /** Signing key (default: this app's). */
  signer?: WorkKeyPair;
  /** Extra readers (a studio package: the operators it goes to). */
  readers?: WorkReader[];
}

/** Build the encrypted package of one song project (both editions). */
export function buildWorkPackage(projectId: string, input: BuildWorkInput): { bytes: Buffer; manifest: WorkManifest } {
  const operator = cleanOperatorName(input.operatorName);
  if (!operator) throw new Error("enter your name in Settings first: it goes into every work package / اول نام خود را در تنظیمات بنویسید");
  const row = loadProject(projectId);
  const stored = readProjectContent(row);
  if (isReeTalkContent(stored)) throw new Error("only songs travel in a work package / فقط آهنگ در بستهٔ کار می‌رود");
  const content = stored;
  const detail = getProjectDetail(projectId);
  const media = readMedia(projectId)?.media ?? null;
  const zip: Zippable = {};
  const files: Record<string, WorkFileRef> = {};
  const put = (name: string, data: Buffer, compress: boolean): string => {
    if (!WORK_ENTRY.test(name)) throw new Error(`internal: entry ${name} is not allowed`);
    const hash = sha256(data);
    zip[name] = [new Uint8Array(data.buffer, data.byteOffset, data.length), { level: compress ? 6 : 0 }];
    files[name] = { sha256: hash, bytes: data.length };
    return hash;
  };
  const mediaFile = (file: string | undefined, expected: string | undefined, what: string, limit: number): Buffer => {
    if (!file || !expected) throw new Error(`internal: ${what} has no file`);
    const bytes = readFileLimited(file, limit);
    if (sha256(bytes) !== expected) throw new Error(`the ${what} file changed on disk; select it again / فایل ${what} روی دیسک تغییر کرده است`);
    return bytes;
  };

  put("draft.json", Buffer.from(`${JSON.stringify(content, null, 2)}\n`, "utf8"), true);

  const refs: WorkManifest["media"] = {};
  if (media) {
    const audioEntry = `media/audio.${media.extension}`;
    const audioBytes = mediaFile(media.audioPath, media.audioSha256, "audio", AUDIO_MAX_BYTES);
    refs.audio = { entry: audioEntry, fileName: media.sourceName || path.basename(media.audioPath), sha256: put(audioEntry, audioBytes, false), durationMs: Math.round(media.durationMs) };
    if (media.coverPath && media.coverSha256 && media.coverExtension) {
      const entry = `media/cover.${media.coverExtension}`;
      refs.cover = { entry, fileName: path.basename(media.coverPath), sha256: put(entry, mediaFile(media.coverPath, media.coverSha256, "cover", COVER_MAX_BYTES), false) };
    }
    if (media.storyAudioPath && media.storyAudioSha256 && media.storyAudioExtension) {
      const entry = `media/story.${media.storyAudioExtension}`;
      refs.story = {
        entry,
        fileName: media.storyAudioFileName ?? path.basename(media.storyAudioPath),
        sha256: put(entry, mediaFile(media.storyAudioPath, media.storyAudioSha256, "story audio", AUDIO_MAX_BYTES), false),
        durationMs: Math.round(media.storyAudioDurationMs ?? 0),
      };
    }
  }

  const reviewed = new Set(detail.marks.filter((mark) => mark.reviewed).map((mark) => mark.lineId));
  const ids = new Set(lyricIds(content));
  const timing: WorkTiming = {
    audioSha256: media?.audioSha256 ?? null,
    lyric: media
      ? detail.marks
          .filter((mark) => ids.has(mark.lineId) && mark.startMs !== null)
          .map((mark) => ({
            lineId: mark.lineId,
            startMs: mark.startMs,
            endMs: mark.endMs,
            source: mark.source ?? "manual",
            confidence: mark.confidence ?? null,
            reviewed: reviewed.has(mark.lineId),
          }))
      : [],
    storyAudioSha256: media?.storyAudioSha256 ?? null,
    story: media?.storyAudioSha256 ? readStoryMarks(projectId, media).filter((mark) => mark.startMs !== null).map(({ lineId, startMs, endMs }) => ({ lineId, startMs, endMs })) : [],
  };
  put("timing.json", Buffer.from(`${JSON.stringify(timing, null, 2)}\n`, "utf8"), true);

  const voices = readVoicesStore(projectId);
  const assets = voiceAssets(voices);
  for (const asset of assets) put(`voices/${asset.assetId}`, readVoiceAsset(asset, `voice ${asset.label}`), false);
  if (assets.length > 0 || voices.voice || Object.keys(voices.bounds).length > 0) {
    put("voices/store.json", Buffer.from(`${JSON.stringify(voices, null, 2)}\n`, "utf8"), true);
  }

  const storyLines = storyTimingLines(content).length;
  const signer = input.signer ?? myKeyPair();
  const packageId = crypto.randomBytes(16).toString("hex");
  const createdAt = (input.now ?? new Date()).toISOString();
  const manifest: WorkManifest = {
    format: WORK_FORMAT,
    formatVersion: WORK_FORMAT_VERSION,
    packageId,
    createdAt,
    content: workContentFor("song"),
    app: { edition: signer.kind, version: input.appVersion.slice(0, 40) },
    operator: { name: operator, fingerprint: signer.fingerprint },
    note: (input.note ?? "").trim().slice(0, WORK_NOTE_MAX),
    project: {
      kind: "song",
      songId: content.songId,
      targetLanguage: content.targetLanguage,
      title: content.title,
      artist: content.artist ?? "",
      level: content.level ?? "",
    },
    media: refs,
    files,
    summary: {
      lines: ids.size,
      timed: timing.lyric.length,
      reviewed: timing.lyric.filter((mark) => mark.reviewed).length,
      storyLines,
      storyTimed: timing.story.length,
      voiceBoxes: content.voices?.boxes.length ?? 0,
      voiceFiles: Object.keys(voices.files).length,
      errors: detail.issues.length,
      warnings: detail.warnings.length,
    },
  };
  zip["work.json"] = [new Uint8Array(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8")), { level: 6 }];
  const plain = Buffer.from(zipSync(zip, { mtime: new Date("2020-01-01T00:00:00Z") }));
  return { bytes: sealWork(plain, { signer, readers: input.readers, packageId, createdAt, content: manifest.content }), manifest };
}

export function writeWorkPackage(projectId: string, target: string, input: BuildWorkInput): WorkExportOutcome {
  const { bytes, manifest } = buildWorkPackage(projectId, input);
  writeFileAtomic(target, bytes);
  const coverPath = writeWorkCover(projectId, target);
  audit(projectId, "work-exported", manifest.operator.name, {
    file: path.basename(target),
    bytes: bytes.length,
    summary: manifest.summary,
    ...(coverPath ? { cover: path.basename(coverPath) } : {}),
  });
  flushNow();
  return { path: target, bytes: bytes.length, manifest, ...(coverPath ? { coverPath } : {}) };
}

/**
 * A readable copy of the song cover beside the `.rdwork` (1.0.63): `<name>.cover.jpg|png|webp`. The package
 * itself is encrypted and already carries the cover; this copy is for the person who made it. Best effort: the
 * work package is what matters, so a failure here is only audited.
 */
export function writeWorkCover(projectId: string, target: string): string | undefined {
  const media = readMedia(projectId)?.media;
  const base = target.replace(new RegExp(`\\.${WORK_EXTENSION}$`, "i"), "");
  try {
    for (const other of ["jpg", "png", "webp"] as const) {
      const stale = `${base}.cover.${other}`;
      if (other !== media?.coverExtension && fs.existsSync(stale)) fs.rmSync(stale, { force: true });
    }
    if (!media?.coverPath || !media.coverSha256 || !media.coverExtension) return undefined;
    const coverPath = `${base}.cover.${media.coverExtension}`;
    const bytes = readFileLimited(media.coverPath, COVER_MAX_BYTES);
    if (hashFile(bytes) !== media.coverSha256) throw new Error("the project cover copy changed after import");
    writeFileAtomic(coverPath, bytes, 0o644);
    return coverPath;
  } catch (error) {
    audit(projectId, "work-cover-failed", "system", { message: (error as Error).message });
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* Import                                                               */
/* ------------------------------------------------------------------ */

export interface OpenedWork {
  manifest: WorkManifest;
  entries: Map<string, Buffer>;
  /** null = format 1 (1.0.55, unsigned). */
  envelope: WorkEnvelope | null;
}

/**
 * What a package says it is, without decrypting it (1.0.58): the section and
 * type from the signed header, the songs default for packages made before,
 * null when the file is not a work package at all. The signature is checked.
 */
export function peekWorkContent(file: Buffer): { section: string; type: string; declared: boolean } | null {
  try {
    if (!isWork2(file)) return file.subarray(0, WORK_MAGIC.length).equals(WORK_MAGIC) ? { ...LEGACY_WORK_CONTENT, declared: false } : null;
    const header = inspectWork2(file, PLAIN_MAX).header;
    return header.content ? { ...header.content, declared: true } : { section: LEGACY_WORK_CONTENT.section, type: LEGACY_WORK_CONTENT.type, declared: false };
  } catch {
    return null;
  }
}

/** Decrypt, unzip and check every entry against the manifest (and the manifest against the signed header). */
export function readWorkPackage(file: Buffer, keys?: WorkKeyPair[]): OpenedWork {
  if (file.length > WORK_FILE_MAX) throw new Error("work package is larger than 1 GiB");
  const { plain, envelope } = openWork(file, keys);
  const entries = readEntries(plain);
  const manifest = parseWorkManifest(jsonEntry(entries, "work.json"), SUPPORTED_LANGUAGES);
  if (envelope) {
    const mismatch = (what: string): never => {
      throw new Error(`work package: work.json and the signed header disagree on ${what} / بستهٔ کار دست‌کاری شده است`);
    };
    if (manifest.formatVersion < 2) mismatch("the format");
    if (manifest.packageId !== envelope.header.packageId) mismatch("the package id");
    if (manifest.operator.fingerprint !== envelope.signer.fingerprint) mismatch("the maker's key");
    if (manifest.app.edition !== envelope.signer.kind) mismatch("the app");
    if (manifest.createdAt !== envelope.header.createdAt) mismatch("the time");
    const declared = envelope.header.content;
    if (declared && (declared.section !== manifest.content.section || declared.type !== manifest.content.type)) mismatch("the section");
  } else if (manifest.formatVersion !== 1) {
    throw new Error("work package: a format-2 manifest in an unsigned container / بستهٔ کار دست‌کاری شده است");
  }
  for (const [name, bytes] of entries) {
    if (name === "work.json") continue;
    const ref = manifest.files[name];
    if (!ref) throw new Error(`work package: ${name} is not listed in work.json`);
    if (ref.bytes !== bytes.length || ref.sha256 !== sha256(bytes)) throw new Error(`work package: ${name} does not match work.json`);
  }
  for (const name of Object.keys(manifest.files)) if (!entries.has(name)) throw new Error(`work package: ${name} is missing`);
  return { manifest, entries, envelope };
}

/** How far to trust the package, from this app's point of view (see WorkVerdict). */
export function assessWork(opened: OpenedWork, keys: WorkKeyPair[] = [myKeyPair()]): WorkSecurity {
  const { manifest, envelope } = opened;
  if (!envelope) {
    return { container: 1, verdict: "legacy", packageId: null, signer: null, knownAs: null, nameClash: null, readers: 1, duplicate: null, confirm: ["legacy"] };
  }
  const { signer, header } = envelope;
  const base = {
    container: 2 as const,
    packageId: header.packageId,
    signer: { kind: signer.kind, fingerprint: signer.fingerprint },
    readers: header.recipients.length,
    duplicate: seenPackage(header.packageId),
    knownAs: null,
    nameClash: null,
    confirm: [] as WorkSecurity["confirm"],
  };
  if (signer.kind === "studio") return { ...base, verdict: "studio" };
  if (keys.some((key) => key.fingerprint === signer.fingerprint)) return { ...base, verdict: "self" };
  const known = findOperator(signer.fingerprint);
  const clash = nameClash(manifest.operator.name, signer.fingerprint);
  const extra = {
    knownAs: known && known.name !== manifest.operator.name ? known.name : null,
    nameClash: clash ? { name: clash.name, fingerprint: clash.fingerprint } : null,
  };
  if (known?.status === "blocked") return { ...base, ...extra, verdict: "blocked" };
  if (known) return { ...base, ...extra, verdict: "trusted" };
  return { ...base, ...extra, verdict: "new", confirm: ["trust-new"] };
}

function existingProject(songId: string, language: string): { projectId: string; title: string; updatedAt: string } | null {
  const row = get<{ project_id: string; updated_at: string }>(
    `SELECT p.project_id, p.updated_at FROM projects p JOIN songs s ON s.song_id = p.song_id WHERE p.song_id = ? AND s.target_language = ?`,
    [songId, language],
  );
  if (!row) return null;
  const content = readProjectContent(loadProject(row.project_id));
  return { projectId: row.project_id, title: isReeTalkContent(content) ? content.title.fa : content.title, updatedAt: row.updated_at };
}

const tickets = new Map<string, string>();

/** First step of the studio import: open the file and show who made it before anything changes. */
export function previewWorkFile(filePath: string): WorkPreview {
  const bytes = readFileLimited(filePath, WORK_FILE_MAX);
  const opened = readWorkPackage(bytes);
  const { manifest } = opened;
  const ticket = crypto.randomBytes(12).toString("hex");
  tickets.set(ticket, filePath);
  if (tickets.size > 20) tickets.delete(tickets.keys().next().value as string);
  return {
    ticket,
    fileName: path.basename(filePath),
    bytes: bytes.length,
    manifest,
    existing: existingProject(manifest.project.songId, manifest.project.targetLanguage),
    security: assessWork(opened),
  };
}

export function ticketPath(ticket: string): string {
  const file = tickets.get(ticket);
  if (!file) throw new Error("pick the work package again / بستهٔ کار را دوباره انتخاب کنید");
  return file;
}

function safeName(name: string, fallback: string): string {
  const base = path.basename(name).replace(/[^\p{L}\p{N}._ -]+/gu, "_").slice(0, 120);
  const ext = path.extname(fallback);
  return base && path.extname(base).toLowerCase() === ext ? base : `${path.basename(base || "file", path.extname(base))}${ext}`;
}

function withTemp<T>(ref: WorkMediaRef, bytes: Buffer, run: (file: string) => T): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rdwork-"));
  try {
    const file = path.join(dir, safeName(ref.fileName, ref.entry));
    fs.writeFileSync(file, bytes);
    return run(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Import a work package: create the project or update the one with the same song id and language. */
export function importWorkPackage(filePath: string, confirm: WorkImportConfirm = {}): WorkImportOutcome {
  const opened = readWorkPackage(readFileLimited(filePath, WORK_FILE_MAX));
  const { manifest, entries, envelope } = opened;
  const security = assessWork(opened);
  if (security.verdict === "blocked") {
    throw new Error("this operator is blocked in Settings; the package was not imported / این اپراتور در تنظیمات مسدود است");
  }
  if (security.confirm.includes("trust-new") && !confirm.trustNew) {
    throw new Error("compare the operator's fingerprint and confirm it first / اول اثر انگشت اپراتور را مقایسه و تأیید کنید");
  }
  if (security.confirm.includes("legacy") && !confirm.acceptLegacy) {
    throw new Error("confirm that you accept an unsigned 1.0.55 package first / اول پذیرش بستهٔ قدیمی بدون امضا را تأیید کنید");
  }
  const draftBytes = entries.get("draft.json") as Buffer;
  const parsed = parseDraftBytes(draftBytes, "draft.json");
  if (parsed.kind !== "song") throw new Error("work package: draft.json is not a song");
  const draft = parsed.draft;
  if (draft.songId !== manifest.project.songId || draft.targetLanguage !== manifest.project.targetLanguage) {
    throw new Error("work package: draft.json and work.json name different songs");
  }
  const lineIds = new Set(lyricIds(draft));
  const storyIds = new Set(storyTimingLines(draft).map((line) => line.id));
  const timing = parseWorkTiming(jsonEntry(entries, "timing.json"), lineIds, storyIds);
  const voicesRaw = entries.has("voices/store.json") ? normalizeVoicesStore(jsonEntry(entries, "voices/store.json")) : null;
  const warnings: string[] = parsed.warnings.map((issue) => `${issue.path}: ${issue.message}`);

  const existing = existingProject(draft.songId, draft.targetLanguage);
  const rawPath = saveRawSnapshot(parsed.sha, draftBytes);
  let projectId: string;
  if (existing) {
    const current = readProjectContent(loadProject(existing.projectId));
    if (isReeTalkContent(current)) throw new Error("a ReeTalk project already uses this id");
    projectId = existing.projectId;
    replaceProjectDraft(projectId, draft, { rawPath, rawSha256: parsed.sha });
  } else {
    projectId = createProject({ draft, rawPath, rawSha256: parsed.sha });
  }

  const applied: WorkImportOutcome["applied"] = { audio: false, cover: false, story: false, voices: 0, lyricTimings: 0, storyTimings: 0, reviewed: 0 };

  // Media: only what differs from the project is replaced (the same file keeps every timing).
  let media = readMedia(projectId)?.media ?? null;
  const { audio, cover, story } = manifest.media;
  if (audio) {
    if (media?.audioSha256 !== audio.sha256) {
      const imported = withTemp(audio, entries.get(audio.entry) as Buffer, (file) => importAudio(projectId, file, media));
      let next = imported.media;
      if (next.durationMs <= 0 && audio.durationMs && audio.durationMs > 0) next = withMeasuredDuration(next, audio.durationMs);
      saveMedia(projectId, next, true);
      media = next;
      applied.audio = true;
    }
  }
  if (media && cover && media.coverSha256 !== cover.sha256) {
    const current: typeof media = media;
    media = withTemp(cover, entries.get(cover.entry) as Buffer, (file) => importCover(projectId, file, current, COVER_LIMITS.song));
    saveMedia(projectId, media, false);
    applied.cover = true;
  }
  if (media && story && media.storyAudioSha256 !== story.sha256) {
    const current: typeof media = media;
    let next = withTemp(story, entries.get(story.entry) as Buffer, (file) => importStoryAudio(projectId, file, current));
    if ((next.storyAudioDurationMs ?? 0) <= 0 && story.durationMs && story.durationMs > 0) next = { ...next, storyAudioDurationMs: story.durationMs };
    saveMedia(projectId, next, false);
    media = next;
    applied.story = true;
  }
  if (!audio && media) warnings.push("the package has no audio; the project keeps its own audio and timings");

  // Lyric timings: the package is the truth for its audio (lines it leaves out lose their timing).
  const content = readProjectContent(loadProject(projectId));
  if (media && timing.audioSha256 && timing.audioSha256 === media.audioSha256) {
    const byLine = new Map(timing.lyric.map((mark) => [mark.lineId, mark]));
    const patch: MarkPatch[] = [...lineIds].map((lineId) => {
      const mark = byLine.get(lineId);
      return mark
        ? { lineId, startMs: mark.startMs, endMs: mark.startMs === null ? null : mark.endMs, source: mark.source, confidence: mark.confidence }
        : { lineId, startMs: null, endMs: null };
    });
    saveMarks(projectId, patch, media, content);
    applied.lyricTimings = timing.lyric.filter((mark) => mark.startMs !== null).length;
    const wanted = new Set(timing.lyric.filter((mark) => mark.reviewed && mark.startMs !== null).map((mark) => mark.lineId));
    const now = getProjectDetail(projectId).marks;
    const toReview = now.filter((mark) => wanted.has(mark.lineId) && !mark.reviewed && mark.startMs !== null).map((mark) => mark.lineId);
    const toReset = now.filter((mark) => !wanted.has(mark.lineId) && mark.reviewed).map((mark) => mark.lineId);
    if (toReview.length) setReviewed(projectId, toReview, true);
    if (toReset.length) setReviewed(projectId, toReset, false);
    applied.reviewed = wanted.size;
  } else if (timing.lyric.length > 0) {
    warnings.push("the lyric timings belong to another audio and were not applied");
  }

  if (media?.storyAudioSha256 && timing.storyAudioSha256 === media.storyAudioSha256) {
    const byLine = new Map(timing.story.map((mark) => [mark.lineId, mark]));
    saveStoryMarks(
      projectId,
      [...storyIds].map((lineId) => {
        const mark = byLine.get(lineId);
        return { lineId, startMs: mark?.startMs ?? null, endMs: mark?.startMs == null ? null : mark.endMs };
      }),
    );
    applied.storyTimings = timing.story.filter((mark) => mark.startMs !== null).length;
  } else if (timing.story.length > 0) {
    warnings.push("the story timings belong to another story audio and were not applied");
  }

  // Teacher voices: the package's store replaces the project's.
  if (voicesRaw) {
    const doc = voicesRaw;
    const stored = new Map<string, VoiceAsset>();
    const keep = (asset: VoiceAsset): boolean => {
      if (stored.has(asset.assetId)) return true;
      const bytes = entries.get(`voices/${asset.assetId}`);
      if (!bytes || sha256(bytes) !== asset.sha256) {
        warnings.push(`voice recording ${asset.label} is missing from the package`);
        return false;
      }
      const saved = storeVoiceAsset(bytes, asset.label, asset.durationMs > 0 ? asset.durationMs : undefined);
      if (saved.assetId !== asset.assetId) throw new Error("work package: a voice recording does not match its id");
      stored.set(asset.assetId, asset);
      return true;
    };
    if (doc.source && !keep(doc.source)) delete doc.source;
    for (const [box, file] of Object.entries(doc.files)) if (!keep(file)) delete doc.files[box];
    writeVoicesStore(projectId, doc);
    applied.voices = Object.keys(doc.files).length;
  }

  if (envelope && envelope.signer.kind === "operator" && EDITION === "studio" && security.verdict !== "self") {
    rememberOperator(
      {
        fingerprint: envelope.signer.fingerprint,
        name: manifest.operator.name,
        signPub: envelope.signer.signPub.toString("base64"),
        boxPub: envelope.signer.boxPub.toString("base64"),
        source: "package",
      },
      new Date(),
      true,
    );
  }
  if (envelope) markPackageSeen(envelope.header.packageId, projectId);

  audit(projectId, "work-imported", manifest.operator.name, {
    operator: manifest.operator.name,
    fingerprint: envelope?.signer.fingerprint ?? null,
    verdict: security.verdict,
    packageId: envelope?.header.packageId ?? null,
    container: security.container,
    createdAt: manifest.createdAt,
    note: manifest.note,
    edition: manifest.app.edition,
    appVersion: manifest.app.version,
    file: path.basename(filePath),
    summary: manifest.summary,
    applied,
  });
  flushNow();
  return {
    projectId,
    created: !existing,
    title: draft.title,
    songId: draft.songId,
    operator: manifest.operator.name,
    createdAt: manifest.createdAt,
    note: manifest.note,
    summary: manifest.summary,
    applied,
    warnings,
  };
}

/** The last work package this project was built from (shown in the project header). */
export function workOrigin(projectId: string): WorkOrigin | null {
  const row = all<{ at: string; detail: string }>(
    "SELECT at, detail FROM audit_events WHERE entity_id = ? AND kind = 'work-imported' ORDER BY at DESC LIMIT 1",
    [projectId],
  )[0];
  if (!row) return null;
  try {
    const detail = JSON.parse(row.detail) as { operator?: unknown; createdAt?: unknown; note?: unknown; edition?: unknown; fingerprint?: unknown; verdict?: unknown };
    const verdicts = ["studio", "self", "trusted", "new", "blocked", "legacy"] as const;
    const verdict = verdicts.find((value) => value === detail.verdict) ?? (typeof detail.fingerprint === "string" ? undefined : "legacy");
    return {
      operator: cleanOperatorName(detail.operator) || "?",
      createdAt: typeof detail.createdAt === "string" ? detail.createdAt : row.at,
      importedAt: row.at,
      note: typeof detail.note === "string" ? detail.note.slice(0, WORK_NOTE_MAX) : "",
      edition: detail.edition === "studio" ? "studio" : "operator",
      ...(typeof detail.fingerprint === "string" && /^[a-f0-9]{64}$/.test(detail.fingerprint) ? { fingerprint: detail.fingerprint } : {}),
      ...(verdict ? { verdict } : {}),
    };
  } catch {
    return null;
  }
}

export { WORK_KEY_ID };
