import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeReelsDoc,
  REEL_ASSET_ID,
  REEL_IMAGE_EXTENSIONS,
  REEL_VIDEO_EXTENSIONS,
  reelAssetKind,
  type ReelAssetKind,
  type ReelsDoc,
} from "../shared/reels";
import { normalizeRvReelsDoc, rekeyRvReels, type RvReelsDoc } from "../shared/reeviewReels";
import type { ReeviewCard } from "../shared/reeview";
import type { ReelAsset } from "../shared/types";
import { assertInside, studioRoot, writeFileAtomic } from "./paths";

/**
 * Reels store (Studio 1.0.45): per-project reel specs and the videos/images
 * picked for them. Nothing here is part of a project's content or a pack.
 *
 *   <studio>/reels/projects/<projectId>.json   specs (normalised on read and write)
 *   <studio>/reels/assets/<sha24>.<ext>        copied media, content-addressed
 *
 * Assets are copied (not referenced) so a reel keeps working when the original
 * file is moved, and the media protocol only ever serves files from this folder.
 */

export const REEL_VIDEO_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export const REEL_IMAGE_MAX_BYTES = 60 * 1024 * 1024;
export const REEL_OUTPUT_MAX_BYTES = 1536 * 1024 * 1024;

export function reelsRoot(): string {
  return path.join(studioRoot(), "reels");
}

function assetsDir(): string {
  return path.join(reelsRoot(), "assets");
}

function docFile(projectId: string): string {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(projectId)) throw new Error("invalid project id");
  return assertInside(path.join(reelsRoot(), "projects"), path.join(reelsRoot(), "projects", `${projectId}.json`));
}

/** Absolute path of a stored asset, or null when the id is not one of ours / the file is gone. */
export function reelAssetPath(assetId: string): string | null {
  if (!REEL_ASSET_ID.test(assetId)) return null;
  const file = assertInside(assetsDir(), path.join(assetsDir(), assetId));
  return fs.existsSync(file) ? file : null;
}

export function reelAssetMime(assetId: string): string {
  const ext = assetId.slice(assetId.lastIndexOf(".") + 1);
  switch (ext) {
    case "mp4":
    case "m4v":
      return "video/mp4";
    case "mov":
      return "video/quicktime";
    case "webm":
      return "video/webm";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    default:
      return "image/jpeg";
  }
}

export function readReelsDoc(projectId: string): ReelsDoc {
  const file = docFile(projectId);
  if (!fs.existsSync(file)) return { version: 1, reels: [], styles: [] };
  try {
    return normalizeReelsDoc(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    // A damaged file is kept aside instead of being overwritten silently.
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      /* ignore */
    }
    return { version: 1, reels: [], styles: [] };
  }
}

export function writeReelsDoc(projectId: string, raw: unknown): ReelsDoc {
  const doc = normalizeReelsDoc(raw);
  writeFileAtomic(docFile(projectId), `${JSON.stringify(doc, null, 2)}\n`);
  return doc;
}

export function removeReelsDoc(projectId: string): void {
  const file = docFile(projectId);
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
}

/* ReeView reels (1.0.54): one spec file per ReeView project, beside the song reels. */

function reeviewDocFile(projectId: string): string {
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(projectId)) throw new Error("invalid project id");
  const dir = path.join(reelsRoot(), "reeview");
  return assertInside(dir, path.join(dir, `${projectId}.json`));
}

export function readRvReelsDoc(projectId: string): RvReelsDoc {
  const file = reeviewDocFile(projectId);
  if (!fs.existsSync(file)) return { version: 1, reels: [] };
  try {
    return normalizeRvReelsDoc(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      /* ignore */
    }
    return { version: 1, reels: [] };
  }
}

export function writeRvReelsDoc(projectId: string, raw: unknown): RvReelsDoc {
  const doc = normalizeRvReelsDoc(raw);
  writeFileAtomic(reeviewDocFile(projectId), `${JSON.stringify(doc, null, 2)}\n`);
  return doc;
}

/** 1.0.56: the film's reels follow renumbered cards and sentences (a censor step); reels of removed cards go. */
export function followRvReels(projectId: string, renamed: Readonly<Record<string, string>>, cards: readonly Pick<ReeviewCard, "id" | "lines">[]): number {
  // Not skipped when nothing was renumbered: the last card removed renames nothing, yet its reels must go.
  const file = reeviewDocFile(projectId);
  if (!fs.existsSync(file)) return 0;
  const next = rekeyRvReels(readRvReelsDoc(projectId), renamed, cards);
  if (next.changed) writeRvReelsDoc(projectId, next.doc);
  return next.removed;
}

export function removeRvReelsDoc(projectId: string): void {
  const file = reeviewDocFile(projectId);
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
}

/** What the first bytes say the file is (extension is not trusted). */
export function sniffReelMedia(head: Buffer): { kind: ReelAssetKind; ext: string } | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: "image", ext: "jpg" };
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { kind: "image", ext: "png" };
  if (head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return { kind: "image", ext: "webp" };
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { kind: "video", ext: "webm" };
  if (head.length >= 12) {
    const box = head.toString("latin1", 4, 8);
    if (box === "ftyp") {
      const brand = head.toString("latin1", 8, 12);
      return { kind: "video", ext: brand === "qt  " ? "mov" : "mp4" };
    }
    if (box === "moov" || box === "mdat" || box === "wide" || box === "free" || box === "skip") return { kind: "video", ext: "mov" };
  }
  return null;
}

function hashFile(file: string): string {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const chunk = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (;;) {
      const read = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (read <= 0) break;
      hash.update(chunk.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

/** Copy a picked/dropped file into the store (deduplicated by content). */
export function importReelAsset(source: string, expected: ReelAssetKind): ReelAsset {
  const stat = fs.statSync(source);
  if (!stat.isFile()) throw new Error("not a regular file");
  const ext = path.extname(source).slice(1).toLowerCase();
  const allowed: readonly string[] = expected === "video" ? REEL_VIDEO_EXTENSIONS : REEL_IMAGE_EXTENSIONS;
  if (!allowed.includes(ext))
    throw new Error(
      expected === "video"
        ? `unsupported video type .${ext} (use ${REEL_VIDEO_EXTENSIONS.join(", ")})`
        : `unsupported image type .${ext} (use ${REEL_IMAGE_EXTENSIONS.join(", ")})`,
    );
  const limit = expected === "video" ? REEL_VIDEO_MAX_BYTES : REEL_IMAGE_MAX_BYTES;
  if (stat.size > limit) throw new Error(`file is larger than ${Math.round(limit / 1024 / 1024)} MiB`);
  if (stat.size < 16) throw new Error("file is empty");
  const head = Buffer.alloc(16);
  const fd = fs.openSync(source, "r");
  try {
    fs.readSync(fd, head, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  const sniffed = sniffReelMedia(head);
  if (!sniffed || sniffed.kind !== expected)
    throw new Error(expected === "video" ? "the file is not a video (mp4, mov or webm)" : "the file is not an image (jpg, png or webp)");
  const storedExt = expected === "video" ? (ext === "m4v" ? "m4v" : sniffed.ext) : sniffed.ext;
  const assetId = `${hashFile(source).slice(0, 24)}.${storedExt}`;
  if (reelAssetKind(assetId) !== expected) throw new Error("unexpected asset type");
  fs.mkdirSync(assetsDir(), { recursive: true });
  const target = assertInside(assetsDir(), path.join(assetsDir(), assetId));
  if (!fs.existsSync(target)) {
    const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
    fs.copyFileSync(source, tmp);
    fs.renameSync(tmp, target);
  }
  return { assetId, kind: expected, name: path.basename(source).slice(0, 200), bytes: stat.size, url: `rdmedia://media/reels/${assetId}` };
}

/** Description of an asset already in the store. */
export function describeReelAsset(assetId: string, name?: string): ReelAsset | null {
  const file = reelAssetPath(assetId);
  const kind = reelAssetKind(assetId);
  if (!file || !kind) return null;
  return { assetId, kind, name: name ?? assetId, bytes: fs.statSync(file).size, url: `rdmedia://media/reels/${assetId}` };
}
