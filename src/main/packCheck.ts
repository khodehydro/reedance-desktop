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
import { validatePublishedReeview } from "./reeviewValidation";
import type { PublishedReeview } from "../shared/reeview";

import { classifyPackName, MAX_CONTENT_VERSION, packageUrlName } from "../shared/packNames";
import { catalogAccessOf, readPackAccess, type ContentAccessTier } from "../shared/access";

export {
  classifyPackName,
  isSimplePackName,
  MAX_CONTENT_VERSION,
  normalizeHostFileName,
  PACK_NAME_RE,
  packageUrlName,
  parsePackName,
  SIMPLE_PACK_NAME_RE,
  type PackFileName,
} from "../shared/packNames";
/** Android ReeTalk ids: `<language>-t<topic>-s<scenario>`, e.g. `en-t01-s01`. */
export const REETALK_ID_RE = /^([a-z]{2})-t([0-9]{2})-s([0-9]{2})$/;
export type PackKind = "song" | "reetalk";

export interface PackInspection {
  ok: boolean;
  /** Every reason the pack itself is not installable (empty when ok). */
  problems: string[];
  /** `reeview` (1.0.50) packs are checked here but are not in the panel catalog yet. */
  kind: PackKind | "reeview" | null;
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
  /**
   * Access tier inside the content JSON (1.0.59). `declared: false` = no
   * `access` block (older pack): the app keeps the catalog record's value.
   */
  access: { tier: ContentAccessTier; declared: boolean };
  /** Version and hash carried by a `v<code>-<sha256>.rdpack` file name, when the name has that shape. */
  name?: { version: number; sha256: string };
}

function validVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_CONTENT_VERSION;
}

/**
 * Open and validate a pack. `aesKey` is the embedded `enc-main` key.
 * `requireRelease` (default true): a song pack without `release` is refused —
 * new files must carry their version; pass false only for legacy reporting.
 */
export function inspectPack(bytes: Buffer, aesKey: Buffer, options: { fileName?: string; requireRelease?: boolean } = {}): PackInspection {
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
    access: { tier: "free", declared: false },
  };
  const fail = (message: string): PackInspection => {
    result.problems.push(message);
    result.ok = false;
    return result;
  };

  if (options.fileName) {
    const classified = classifyPackName(path.basename(options.fileName));
    if (!classified) {
      result.problems.push(`invalid pack file name "${path.basename(options.fileName)}"`);
    } else if (classified.type === "versioned") {
      result.name = { version: classified.version, sha256: classified.sha256 };
      if (classified.sha256 !== result.sha256) result.problems.push("file name hash differs from the sha256 of the file");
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
      try {
        zip = readZipStrict(plaintext, ZIP_MAX_TOTAL, "reeview");
        profile = "reeview";
      } catch {
        return fail(`invalid ZIP: ${(error as Error).message}`);
      }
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

  let content: unknown;
  if (profile === "reeview") {
    result.kind = "reeview";
    let film: PublishedReeview;
    try {
      film = JSON.parse(zip.files["reeview.json"].toString("utf8")) as PublishedReeview;
      content = film;
    } catch {
      return fail("reeview.json is not valid JSON");
    }
    result.contentId = String(film.movieId ?? "");
    result.language = String(film.targetLanguage ?? "");
    result.version = validVersion(film.contentVersionCode) ? film.contentVersionCode : null;
    if (result.version === null) result.problems.push("reeview.json contentVersionCode must be an integer 1…2147483647");
    for (const issue of validatePublishedReeview(film)) if (issue.severity === "error") result.problems.push(`${issue.path} ${issue.message}`);
    const cards = Array.isArray(film.cards) ? film.cards : [];
    for (const card of cards) mediaCheck(card.clip, `clip of ${card.id}`);
    const declared = new Set(cards.map((card) => card.clip?.path));
    for (const name of result.entries) if (name !== "reeview.json" && !declared.has(name)) result.problems.push(`the pack holds ${name} that reeview.json does not declare`);
  } else if (profile === "reetalk" || zip.files["dialogue.json"]) {
    result.kind = "reetalk";
    let dialogue: ReetalkDialogue;
    try {
      dialogue = JSON.parse(zip.files["dialogue.json"].toString("utf8")) as ReetalkDialogue;
      content = dialogue;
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
      content = lesson;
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
    mediaCheck(lesson.media?.classTeacher, "class teacher audio");
    mediaCheck(lesson.media?.classModel, "class model audio");
  }

  if (content !== undefined) {
    const access = readPackAccess(content);
    if ("error" in access) result.problems.push(`access: ${access.error}`);
    else result.access = access;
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
  kind: PackKind | "reeview";
  songId?: string;
  dialogueId?: string;
  /** ReeView (docs/interop/REEVIEW_ANDROID_FA.md): the film identity. */
  movieId?: string;
  categoryId?: string;
  language: string;
  packageVersion: number;
  packageSha256?: string;
  packageSizeBytes?: number;
  /**
   * The public download link (null for premium items). When present its file
   * name is checked before downloading: a versioned name must agree with
   * `packageVersion`/`packageSha256`; a simple name (`01.rdpack`) carries no
   * information, so the catalog must then provide `packageSha256`.
   */
  packageUrl?: string | null;
  /**
   * `free` | `paid` (1.0.59 for songs; ReeTalk and ReeView already had it).
   * Before download it decides whether a subscription is needed; after
   * download the pack's own `access` must agree with it (`premium` = `paid`).
   */
  access?: string;
}

/** Installed state on the device for one content identity. */
export interface InstalledState {
  version: number;
  sha256: string;
  /**
   * 1.0.60: the user deleted media of this pack to free storage (the lesson
   * stays). The same version and hash is then "restore-media" instead of
   * "up-to-date": the button downloads the same pack and puts back only the
   * removed files (src/shared/packMedia.ts planMediaRestore).
   */
  mediaRemoved?: boolean;
}

export type UpdateDecision =
  | { action: "download" }
  | { action: "update" }
  | { action: "up-to-date" }
  | { action: "restore-media" }
  | { action: "refuse"; reason: string };

/**
 * What the app button should do for a catalog record, before downloading:
 * nothing installed → download; higher version → update; the same version and
 * hash → up to date (restore-media when the user removed its media, 1.0.60);
 * the same version with another hash → refuse (mismatch,
 * never a silent update); a lower version → refuse (no rollback). A record
 * without a valid version is unknown, never an update.
 */
export function decideUpdate(entry: CatalogEntry, installed: InstalledState | null): UpdateDecision {
  if (!validVersion(entry.packageVersion)) return { action: "refuse", reason: "catalog has no verified packageVersion" };
  if (entry.packageSha256 !== undefined && !/^[a-f0-9]{64}$/.test(entry.packageSha256)) {
    return { action: "refuse", reason: "catalog packageSha256 is not 64 lowercase hex" };
  }
  if (entry.kind === "reeview" && (!entry.packageSha256 || entry.packageSizeBytes === undefined)) {
    // A ReeView pack is up to 256 MiB of video: the record must pin hash and size before anything is downloaded.
    return { action: "refuse", reason: "a ReeView catalog record must carry packageSha256 and packageSizeBytes" };
  }
  if (entry.packageUrl === null) return { action: "refuse", reason: "no public package link (premium item)" };
  if (entry.packageUrl !== undefined) {
    const link = packageUrlName(entry.packageUrl);
    if ("error" in link) return { action: "refuse", reason: link.error };
    if (link.name.type === "versioned") {
      if (link.name.version !== entry.packageVersion) {
        return { action: "refuse", reason: `file name says v${link.name.version}, catalog packageVersion is ${entry.packageVersion}` };
      }
      if (entry.packageSha256 && link.name.sha256 !== entry.packageSha256) {
        return { action: "refuse", reason: "file name hash differs from catalog packageSha256" };
      }
    } else if (!entry.packageSha256) {
      return { action: "refuse", reason: "a simple file name needs packageSha256 in the catalog" };
    }
  }
  if (!installed) return { action: "download" };
  if (entry.packageVersion > installed.version) return { action: "update" };
  if (entry.packageVersion < installed.version) return { action: "refuse", reason: "older than the installed version (no rollback)" };
  if (entry.packageSha256 && entry.packageSha256 !== installed.sha256) {
    return { action: "refuse", reason: "same version with a different sha256 (mismatch)" };
  }
  return installed.mediaRemoved ? { action: "restore-media" } : { action: "up-to-date" };
}

/** Every reason a downloaded pack must not be activated for this catalog record. */
export function checkAgainstCatalog(inspection: PackInspection, entry: CatalogEntry): string[] {
  const problems = [...inspection.problems];
  if (entry.packageSha256 !== undefined && entry.packageSha256 !== inspection.sha256 && entry.packageUrl) {
    const link = packageUrlName(entry.packageUrl);
    if (!("error" in link) && link.name.type === "simple" && inspection.version !== null && inspection.version < entry.packageVersion) {
      problems.push(
        `the host still serves v${inspection.version} under this name; the catalog already expects v${entry.packageVersion} (upload the new file or wait for the cache)`,
      );
    }
  }
  if (inspection.kind !== entry.kind) problems.push(`catalog expects a ${entry.kind} pack, the file is ${inspection.kind ?? "unreadable"}`);
  const expectedId = entry.kind === "song" ? entry.songId : entry.kind === "reeview" ? entry.movieId : entry.dialogueId;
  if (!expectedId) problems.push("catalog record has no package identity");
  else if (inspection.contentId !== expectedId) problems.push(`identity "${inspection.contentId}" ≠ catalog "${expectedId}"`);
  if (inspection.language !== entry.language) problems.push(`language "${inspection.language}" ≠ catalog "${entry.language}"`);
  if (entry.kind === "reetalk" && inspection.categoryId !== entry.categoryId) {
    problems.push(`categoryId "${inspection.categoryId ?? ""}" ≠ catalog "${entry.categoryId ?? ""}"`);
  }
  if (inspection.version !== entry.packageVersion)
    problems.push(`pack version ${inspection.version ?? "missing"} ≠ catalog packageVersion ${entry.packageVersion}`);
  if (entry.packageSha256 !== undefined && entry.packageSha256 !== inspection.sha256) problems.push("sha256 differs from catalog packageSha256");
  if (entry.packageSizeBytes !== undefined && entry.packageSizeBytes !== inspection.sizeBytes) problems.push("size differs from catalog packageSizeBytes");
  // 1.0.59: a pack that declares its tier must agree with the catalog (unknown catalog values count as paid).
  if (entry.access !== undefined && inspection.access.declared) {
    const catalog = entry.access === "free" ? "free" : "paid";
    const pack = catalogAccessOf(inspection.access.tier);
    if (catalog !== pack) problems.push(`access in the pack is ${inspection.access.tier} (${pack}) but the catalog says ${entry.access}`);
  }
  return problems;
}
