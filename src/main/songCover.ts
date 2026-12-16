/**
 * The song's own cover (Studio 1.0.63): the picture in the audio file's
 * metadata becomes the project cover, so nobody has to look for the artwork on
 * the web. It then travels like a selected cover — into the pack, as the
 * readable `cover.*` next to the pack, and inside a work package (`.rdwork`)
 * with a readable copy beside it.
 *
 * Automatic on a song audio import, with one rule: a cover chosen by hand is
 * never replaced. "Chosen by hand" needs no stored flag — a cover that is the
 * very picture of the previous audio file came from that file; any other cover
 * was selected. «کاور از فایل آهنگ» takes the picture explicitly.
 */
import fs from "node:fs";
import type { EmbeddedCoverReport, MediaInfo } from "../shared/types";
import { findEmbeddedCover } from "./embeddedCover";
import { checkCover, coverDimensions, COVER_LIMITS, hashFile, importCoverBytes } from "./media";

type Found = { kind: "picture"; bytes: Buffer; sha: string } | { kind: "none" } | { kind: "unusable"; reason: string };

/** The usable picture in a stored song audio file. Never throws. */
export function embeddedCoverIn(audioPath: string | undefined, extension: MediaInfo["extension"] | undefined): Found {
  if (!audioPath || !extension) return { kind: "none" };
  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(audioPath);
  } catch {
    return { kind: "none" };
  }
  const picture = findEmbeddedCover(buffer, extension);
  if (!picture) return { kind: "none" };
  const bytes = Buffer.from(picture.data); // own copy: the audio buffer can go
  try {
    checkCover(bytes, COVER_LIMITS.song);
  } catch (error) {
    const declared = picture.declaredMime ? ` (${picture.declaredMime})` : "";
    const message = (error as Error).message;
    return {
      kind: "unusable",
      reason: message.startsWith("unsupported cover format")
        ? `the picture in the song file is not JPG, PNG or WEBP${declared} / تصویر داخل فایل آهنگ JPG، PNG یا WEBP نیست`
        : message,
    };
  }
  return { kind: "picture", bytes, sha: hashFile(bytes) };
}

/** sha256 of the usable picture in a song audio file, or null. */
export function embeddedCoverSha(media: MediaInfo | null | undefined): string | null {
  if (!media) return null;
  const found = embeddedCoverIn(media.audioPath, media.extension);
  return found.kind === "picture" ? found.sha : null;
}

function describe(bytes: Buffer, extension: EmbeddedCoverReport["extension"]): Pick<EmbeddedCoverReport, "width" | "height" | "bytes" | "extension"> {
  const size = coverDimensions(bytes);
  return { ...(size ? { width: size.width, height: size.height } : {}), bytes: bytes.length, extension };
}

/**
 * Apply the picture of `media`'s (already imported) audio.
 * - `force`: «کاور از فایل آهنگ» — replace whatever cover is there.
 * - otherwise (audio import): only when there is no cover, or the cover is the
 *   picture of the previous audio file (`previousSha`, read before the import).
 * Returns the media to save (unchanged unless `applied`) and the report.
 */
export function applyEmbeddedCover(
  projectId: string,
  media: MediaInfo,
  options: { force?: boolean; previousSha?: string | null } = {},
): { media: MediaInfo; report: EmbeddedCoverReport } {
  const found = embeddedCoverIn(media.audioPath, media.extension);
  const fromPrevious = !!media.coverSha256 && !!options.previousSha && media.coverSha256 === options.previousSha;
  if (found.kind === "none") return { media, report: { status: "none", ...(fromPrevious && !options.force ? { stale: true } : {}) } };
  if (found.kind === "unusable") {
    return { media, report: { status: "unusable", reason: found.reason, ...(fromPrevious && !options.force ? { stale: true } : {}) } };
  }
  const extension = checkCover(found.bytes);
  if (media.coverSha256 === found.sha) return { media, report: { status: "same", ...describe(found.bytes, extension) } };
  if (!options.force && media.coverPath && !fromPrevious) return { media, report: { status: "kept", ...describe(found.bytes, extension) } };
  const updated = importCoverBytes(projectId, found.bytes, media, COVER_LIMITS.song);
  return { media: updated, report: { status: "applied", ...describe(found.bytes, extension) } };
}
