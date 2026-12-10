import fs from "node:fs";
import path from "node:path";
import { isReeTalkContent, type MediaFileRef, type MediaInfo } from "../shared/types";
import {
  COVER_LIMITS,
  hashFile,
  importAudio,
  importCover,
  importStoryAudio,
  keepMediaFile,
  keptMediaPath,
  readKeptInfo,
  writePackageCover,
  type MediaSlot,
} from "./media";
import { packageDirFor } from "./paths";
import { audit, flushNow } from "./db";
import { loadProject, readMedia, readProjectContent, saveMedia } from "./projects";

/** The file a slot holds right now (sha + extension), or null when empty. */
export function mediaFileRef(media: MediaInfo | null | undefined, slot: MediaSlot): MediaFileRef | null {
  if (!media) return null;
  if (slot === "audio") return { sha256: media.audioSha256, extension: media.extension };
  if (slot === "cover") return media.coverSha256 && media.coverExtension ? { sha256: media.coverSha256, extension: media.coverExtension } : null;
  return media.storyAudioSha256 && media.storyAudioExtension ? { sha256: media.storyAudioSha256, extension: media.storyAudioExtension } : null;
}

function keptFile(projectId: string, slot: MediaSlot, target: MediaFileRef): string {
  const file = keptMediaPath(projectId, slot, target.sha256, target.extension);
  if (!fs.existsSync(file)) {
    throw new Error(
      "the earlier file is no longer kept, so this step cannot be undone / فایل قبلی دیگر نگه داشته نشده؛ این قدم برگشت‌پذیر نیست",
    );
  }
  if (hashFile(fs.readFileSync(file)) !== target.sha256) throw new Error("the kept file is damaged (checksum) / فایل نگه‌داشته‌شده خراب است");
  return file;
}

const NO_COVER = { coverPath: undefined, coverSha256: undefined, coverMimeType: undefined, coverExtension: undefined, coverBytes: undefined };
const NO_STORY = {
  storyAudioPath: undefined,
  storyAudioFileName: undefined,
  storyAudioSha256: undefined,
  storyAudioMimeType: undefined,
  storyAudioExtension: undefined,
  storyAudioDurationMs: undefined,
  storyAudioBytes: undefined,
};

/** Remove the cover (kept first, so it can come back). */
export function removeCoverKept(projectId: string): MediaInfo {
  const media = readMedia(projectId)?.media;
  if (!media) throw new Error("this project has no media yet");
  keepMediaFile(projectId, "cover", media.coverPath, media.coverSha256);
  if (media.coverPath && fs.existsSync(media.coverPath)) fs.rmSync(media.coverPath, { force: true });
  const updated: MediaInfo = { ...media, ...NO_COVER };
  saveMedia(projectId, updated, false);
  return updated;
}

/** Remove the story narration (kept first, so it — and its timings — can come back). */
export function removeStoryAudioKept(projectId: string): MediaInfo {
  const media = readMedia(projectId)?.media;
  if (!media) throw new Error("this project has no media yet");
  keepMediaFile(projectId, "story", media.storyAudioPath, media.storyAudioSha256, {
    sourceName: media.storyAudioFileName,
    durationMs: media.storyAudioDurationMs,
  });
  if (media.storyAudioPath && fs.existsSync(media.storyAudioPath)) fs.rmSync(media.storyAudioPath, { force: true });
  const updated: MediaInfo = { ...media, ...NO_STORY };
  saveMedia(projectId, updated, false);
  return updated;
}

/**
 * Undo / redo of a media change (1.0.39): put an earlier file back into its
 * slot — or empty the slot (`target` null; cover and story audio only). The
 * file that is replaced is kept, so the step can be redone. Timings follow
 * automatically: they are parked per audio file, so the earlier song audio or
 * story narration comes back with its own timings.
 */
export function restoreMedia(projectId: string, slot: MediaSlot, target: MediaFileRef | null, archiveRoot: string): MediaInfo {
  const current = readMedia(projectId)?.media;
  if (!current) throw new Error("this project has no media yet");
  const now = mediaFileRef(current, slot);
  if ((now === null && target === null) || (now && target && now.sha256 === target.sha256 && now.extension === target.extension)) return current;

  let updated: MediaInfo;
  if (slot === "audio") {
    if (!target) throw new Error("the song audio can be replaced but not removed / صوت را نمی‌شود حذف کرد، فقط عوض کرد");
    const file = keptFile(projectId, slot, target);
    const note = readKeptInfo(projectId, slot, target.sha256, target.extension);
    const { media } = importAudio(projectId, file, current);
    updated = {
      ...media,
      sourceName: note?.sourceName || media.sourceName,
      durationMs: note?.durationMs && note.durationMs > 0 ? note.durationMs : media.durationMs,
    };
    saveMedia(projectId, updated, true);
  } else if (slot === "story") {
    if (!target) return removeStoryAudioKept(projectId);
    const file = keptFile(projectId, slot, target);
    const note = readKeptInfo(projectId, slot, target.sha256, target.extension);
    const story = importStoryAudio(projectId, file, current);
    updated = {
      ...story,
      storyAudioDurationMs: note?.durationMs && note.durationMs > 0 ? note.durationMs : story.storyAudioDurationMs,
    };
    saveMedia(projectId, updated, false);
  } else {
    if (!target) return removeCoverKept(projectId);
    const file = keptFile(projectId, slot, target);
    const content = readProjectContent(loadProject(projectId));
    const reetalk = isReeTalkContent(content);
    updated = importCover(projectId, file, current, reetalk ? COVER_LIMITS.reetalk : COVER_LIMITS.song);
    saveMedia(projectId, updated, false);
    // The readable cover next to the packs follows when it is already there.
    try {
      const dir = packageDirFor(archiveRoot, content.targetLanguage, reetalk ? content.dialogueId : content.songId);
      if (["jpg", "png", "webp"].some((extension) => fs.existsSync(path.join(dir, `cover.${extension}`)))) {
        writePackageCover(dir, fs.readFileSync(updated.coverPath!), updated.coverExtension ?? "jpg");
      }
    } catch {
      // The package folder copy is refreshed again on the next export.
    }
  }
  audit(projectId, "media-restored", "operator", { slot, sha256: target.sha256 });
  flushNow();
  return updated;
}
