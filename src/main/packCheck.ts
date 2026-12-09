/**
 * Package identity and version, read from the `.rdpack` itself (1.0.34).
 *
 * Shared contract with the site panel and Android
 * (reedance-site-doc `docs/package-version-handoff.md`): a release of a song
 * or a ReeTalk dialogue is ONE `.rdpack`, and the version that counts is the
 * one inside the pack — `lesson.json.release.contentVersionCode` for a song,
 * `dialogue.json.contentVersionCode` for ReeTalk. No `latest.json` or
 * manifest is needed to install or update it.
 *
 * `inspectPack` opens a pack exactly like the panel/app would (header,
 * AES-256-GCM, strict ZIP, content validation, media hashes) and reports what
 * it found. `checkAgainstCatalog` applies the catalog rules (identity,
 * language, version, size, hash) the Android installer must apply. Both are
 * pure (no database), so the Android fixtures and their tests use them too.
 */
import path from "node:path";
import type { Lesson, ReetalkDialogue } from "../shared/types";
import { decryptPack, parsePackHeader } from "./crypto/pack";
import { readZipStrict, ZIP_MAX_TOTAL, type ZipProfile } from "./crypto/zip";
import { validateReeTalkDialogue, validateReeTalkDraft } from "./reetalk";
import { sha256Hex } from "./util";
import { validateLessonSemantics, validateLessonStructure } from "./validation";

export const MAX_CONTENT_VERSION = 2147483647;
/** Android ReeTalk ids: `<language>-t<topic>-s<scenario>`, e.g. `en-t01-s01`. */
export const REETALK_ID_RE = /^([a-z]{2})-t([0-9]{2})-s([0-9]{2})$/;
export const PACK_NAME_RE = /^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$/;

export type PackKind = "song" | "reetalk";

export interface PackInspection {
  ok: boolean;
  /** Every reason the pack itself is not installable (empty when ok). */
  problems: string[];
  kind: PackKind | null;
  /** songId or dialogueId inside the pack. */
  contentId: string;
  language: string;
  /** ReeTalk only. */
  categoryId?: string;
  /** The version inside the pack (null when missing). */
  version: number | null;
  sha256: string;
  sizeBytes: number;
  entries: string[];
  hasCover: boolean;
  /** Version and hash carried by a `v<code>-<sha256>.rdpack` file name, when the name has that shape. */
  name?: { version: number; sha256: string };
}

/** Optional identity checks of the *file name* (a fixed name such as `01.rdpack` has none). */
export function parsePackName(fileName: string): { version: number; sha256: string } | null {
  const match = PACK_NAME_RE.exec(path.basename(fileName));
  if (!match) return null;
  const version = Number(match[1]);
  if (!Number.isSafeInteger(version) || version < 1 || version > MAX_CONTENT_VERSION) return null;
  return { version, sha256: match[2] };
}

function validVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_CONTENT_VERSION;
}

/**
 * Open and validate a pack. `aesKey` is the embedded `enc-main` key.
 * `requireRelease` (default true): a song pack without `release` is refused —
 * new files must carry their version; pass false only for legacy reporting.
 */
export function inspectPack(
  bytes: Buffer,
  aesKey: Buffer,
  options: { fileName?: string; requireRelease?: boolean } = {},
): PackInspection {
  const requireRelease = options.requireRelease ?? true;
  const result: PackInspection = {
    ok: false,
    problems: [],
    kind: null,
    contentId: "",
    language: "",
    version: null,
    sha256: sha256Hex(bytes),
    sizeBytes: bytes.length,
    entries: [],
    hasCover: false,
  };
  const fail = (message: string): PackInspection => {
    result.problems.push(message);
    result.ok = false;
    return result;
  };

  if (options.fileName) {
    const named = parsePackName(options.fileName);
    if (named) {
      result.name = named;
      if (named.sha256 !== result.sha256) result.problems.push("file name hash differs from the sha256 of the file");
    }
  }

  let plaintext: Buffer;
  try {
    parsePackHeader(bytes);
    plaintext = decryptPack(bytes, aesKey).plaintext;
  } catch (error) {
    return fail(`cannot open the pack (header/AES-GCM): ${(error as Error).message}`);
  }

  let profile: ZipProfile = "lesson";
  let zip: ReturnType<typeof readZipStrict>;
  try {
    zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, "lesson");
  } catch {
    try {
      zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, "reetalk");
      profile = "reetalk";
    } catch (error) {
      return fail(`invalid ZIP: ${(error as Error).message}`);
    }
  }
  result.entries = zip.entries.map((entry) => entry.name);
  result.hasCover = result.entries.some((name) => name.startsWith("cover."));

  const mediaCheck = (declared: { path: string; sha256: string } | undefined, label: string): void => {
    if (!declared) return;
    const file = zip.files[declared.path];
    if (!file) result.problems.push(`${label} ${declared.path} is missing from the pack`);
    else if (sha256Hex(file) !== declared.sha256) result.problems.push(`${label} bytes do not match the sha256 declared in the content file`);
  };

  if (profile === "reetalk" || zip.files["dialogue.json"]) {
    result.kind = "reetalk";
    let dialogue: ReetalkDialogue;
    try {
      dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
    } catch {
      return fail("dialogue.json is not valid JSON");
    }
    result.contentId = String(dialogue.dialogueId ?? "");
    result.language = String(dialogue.targetLanguage ?? "");
    result.categoryId = String(dialogue.categoryId ?? "");
    result.version = validVersion(dialogue.contentVersionCode) ? dialogue.contentVersionCode : null;
    if (result.version === null) result.problems.push("dialogue.json contentVersionCode must be an integer 1…2147483647");
    const id = REETALK_ID_RE.exec(result.contentId);
    if (!id) result.problems.push(`dialogueId "${result.contentId}" must look like en-t01-s01`);
    else if (id[1] !== result.language) result.problems.push(`dialogueId "${result.contentId}" does not start with its language "${result.language}"`);
    const audio = dialogue.media?.audio;
    // Content rules of the draft (speakers, turns, learning cards…) apply to the published dialogue too.
    for (const issue of validateReeTalkDraft({ ...dialogue, draftSchemaVersion: 1 })) {
      if (issue.severity === "error" && issue.path !== "$.dialogueId") result.problems.push(`${issue.path} ${issue.message}`);
    }
    for (const issue of validateReeTalkDialogue(dialogue, audio?.durationMs ?? 0, audio?.sha256 ?? "")) {
      if (issue.severity === "error") result.problems.push(`${issue.path} ${issue.message}`);
    }
    mediaCheck(audio, "audio");
    if (dialogue.media?.cover) mediaCheck(dialogue.media.cover, "cover");
    else if (result.hasCover) result.problems.push("the pack holds a cover that dialogue.json does not declare");
  } else {
    result.kind = "song";
    let lesson: Lesson;
    try {
      lesson = JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson;
    } catch {
      return fail("lesson.json is missing or not valid JSON");
    }
    result.contentId = String(lesson.songId ?? "");
    result.language = String(lesson.targetLanguage ?? "");
    const structure = validateLessonStructure(lesson);
    for (const issue of structure.slice(0, 8)) result.problems.push(`${issue.path} ${issue.message}`);
    if (!structure.length) {
      for (const issue of validateLessonSemantics(lesson, lesson.media.audio.durationMs, lesson.media.audio.sha256)) {
        if (issue.severity === "error") result.problems.push(`${issue.path} ${issue.message}`);
      }
    }
    if (lesson.release) {
      result.version = validVersion(lesson.release.contentVersionCode) ? lesson.release.contentVersionCode : null;
      if (result.version === null) result.problems.push("release.contentVersionCode must be an integer 1…2147483647");
    } else if (requireRelease) {
      result.problems.push("lesson.json has no release block (required for new packs)");
    } else if (result.name) {
      result.version = result.name.version; // legacy pack: the version only lives in the file name
    }
    mediaCheck(lesson.media?.audio, "audio");
    mediaCheck(lesson.media?.cover, "cover");
    mediaCheck(lesson.media?.storyAudio, "story audio");
  }

  if (result.name && result.version !== null && result.name.version !== result.version) {
    result.problems.push(`file name says v${result.name.version} but the pack says v${result.version}`);
  }
  result.ok = result.problems.length === 0;
  return result;
}

/**
 * A catalog record as the site panel publishes it (`GET /api/catalog/v1`):
 * `packageVersion` is the version the panel read from the pack. Songs carry
 * `songId`, ReeTalk `dialogueId` + `categoryId`; `language` is shared.
 */
export interface CatalogEntry {
  kind: PackKind;
  songId?: string;
  dialogueId?: string;
  categoryId?: string;
  language: string;
  packageVersion: number;
  packageSha256?: string;
  packageSizeBytes?: number;
}

/** Installed state on the device for one content identity. */
export interface InstalledState {
  version: number;
  sha256: string;
}

export type UpdateDecision =
  | { action: "download" }
  | { action: "update" }
  | { action: "up-to-date" }
  | { action: "refuse"; reason: string };

/**
 * What the app button should do for a catalog record, before downloading:
 * nothing installed → download; higher version → update; the same version and
 * hash → up to date; the same version with another hash → refuse (mismatch,
 * never a silent update); a lower version → refuse (no rollback). A record
 * without a valid version is unknown, never an update.
 */
export function decideUpdate(entry: CatalogEntry, installed: InstalledState | null): UpdateDecision {
  if (!validVersion(entry.packageVersion)) return { action: "refuse", reason: "catalog has no verified packageVersion" };
  if (!installed) return { action: "download" };
  if (entry.packageVersion > installed.version) return { action: "update" };
  if (entry.packageVersion < installed.version) return { action: "refuse", reason: "older than the installed version (no rollback)" };
  if (entry.packageSha256 && entry.packageSha256 !== installed.sha256) {
    return { action: "refuse", reason: "same version with a different sha256 (mismatch)" };
  }
  return { action: "up-to-date" };
}

/** Every reason a downloaded pack must not be activated for this catalog record. */
export function checkAgainstCatalog(inspection: PackInspection, entry: CatalogEntry): string[] {
  const problems = [...inspection.problems];
  if (inspection.kind !== entry.kind) problems.push(`catalog expects a ${entry.kind} pack, the file is ${inspection.kind ?? "unreadable"}`);
  const expectedId = entry.kind === "song" ? entry.songId : entry.dialogueId;
  if (!expectedId) problems.push("catalog record has no package identity");
  else if (inspection.contentId !== expectedId) problems.push(`identity "${inspection.contentId}" ≠ catalog "${expectedId}"`);
  if (inspection.language !== entry.language) problems.push(`language "${inspection.language}" ≠ catalog "${entry.language}"`);
  if (entry.kind === "reetalk" && inspection.categoryId !== entry.categoryId) {
    problems.push(`categoryId "${inspection.categoryId ?? ""}" ≠ catalog "${entry.categoryId ?? ""}"`);
  }
  if (inspection.version !== entry.packageVersion) problems.push(`pack version ${inspection.version ?? "missing"} ≠ catalog packageVersion ${entry.packageVersion}`);
  if (entry.packageSha256 !== undefined && entry.packageSha256 !== inspection.sha256) problems.push("sha256 differs from catalog packageSha256");
  if (entry.packageSizeBytes !== undefined && entry.packageSizeBytes !== inspection.sizeBytes) problems.push("size differs from catalog packageSizeBytes");
  return problems;
}
