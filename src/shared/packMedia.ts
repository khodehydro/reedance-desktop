/**
 * Removable media of an installed pack (1.0.60) — reference implementation.
 *
 * Packs are downloaded and stay on the phone. The learning content (lesson /
 * dialogue / film JSON, cover) is small; the media (song audio, story, class
 * and teacher-voice audio, ReeTalk audio, ReeView clips) is almost the whole
 * size. The Android app lets the user delete the media of one pack to free
 * storage while the JSON — and therefore every word, mark, review card and
 * result keyed by it — stays exactly as it was. Downloading the *same* pack
 * again (same version, same sha256) puts back only the deleted files, each
 * checked against the sha256 the installed JSON already declares; nothing
 * else on the phone changes. A newer version in the catalog is a normal
 * update instead (the media of version N must not be mixed with the text of
 * version N-1: line times would no longer match).
 *
 * No pack format change: every media file is already a separate ZIP entry
 * with its own `sha256` in the content JSON. Android guide:
 * docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md; fixtures:
 * contracts/fixtures/media-offload/index.json (npm run fixture:media).
 */

export type PackMediaKind = "song" | "reetalk" | "reeview";

/** Removable groups; the user removes / restores one group or all of them. */
export const MEDIA_GROUPS = ["song", "story", "class", "voices", "dialogue", "clips"] as const;
export type MediaGroup = (typeof MEDIA_GROUPS)[number];

export const MEDIA_GROUP_LABELS: Record<MediaGroup, { fa: string; en: string }> = {
  song: { fa: "صوت آهنگ", en: "Song audio" },
  story: { fa: "صوت داستان", en: "Story narration" },
  class: { fa: "صوت کلاس", en: "Class audio" },
  voices: { fa: "ویس‌های مدرس", en: "Teacher voices" },
  dialogue: { fa: "صوت دیالوگ", en: "Dialogue audio" },
  clips: { fa: "ویدئوی کارت‌ها", en: "Card videos" },
};

export interface RemovableMedia {
  group: MediaGroup;
  /** ZIP entry name = file name in the install folder. */
  path: string;
  /** The hash the content JSON declares; a restored file must match it. */
  sha256: string;
}

type Json = Record<string, unknown>;
const obj = (value: unknown): Json | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null);

function mediaRef(value: unknown): { path: string; sha256: string } | null {
  const item = obj(value);
  if (!item || typeof item.path !== "string" || typeof item.sha256 !== "string") return null;
  return { path: item.path, sha256: item.sha256 };
}

/** The content JSON entry of each kind; it is never removed. */
export const CONTENT_ENTRY: Record<PackMediaKind, string> = { song: "lesson.json", reetalk: "dialogue.json", reeview: "reeview.json" };

/**
 * Every removable file of a validated content JSON, in a stable order.
 * The cover (`cover.*`) is kept: the library and the catalog tile show it.
 */
export function removableMedia(kind: PackMediaKind, content: unknown): RemovableMedia[] {
  const root = obj(content);
  if (!root) return [];
  const out: RemovableMedia[] = [];
  const push = (group: MediaGroup, ref: { path: string; sha256: string } | null): void => {
    if (ref) out.push({ group, ...ref });
  };
  if (kind === "song") {
    const media = obj(root.media);
    push("song", mediaRef(media?.audio));
    push("story", mediaRef(media?.storyAudio));
    push("class", mediaRef(media?.classTeacher));
    push("class", mediaRef(media?.classModel));
    const boxes = obj(root.voices)?.boxes;
    if (Array.isArray(boxes)) for (const box of boxes) push("voices", mediaRef(obj(box)?.audio));
  } else if (kind === "reetalk") {
    push("dialogue", mediaRef(obj(root.media)?.audio));
  } else {
    const cards = root.cards;
    if (Array.isArray(cards)) for (const card of cards) push("clips", mediaRef(obj(card)?.clip));
  }
  return out;
}

/** Groups present in this pack (the removal sheet lists only these). */
export function mediaGroupsOf(kind: PackMediaKind, content: unknown): MediaGroup[] {
  const present = new Set(removableMedia(kind, content).map((item) => item.group));
  return MEDIA_GROUPS.filter((group) => present.has(group));
}

/**
 * What still works with some groups removed. Text features (lyrics,
 * translations, word by word, words, grammar, questions, story text, voice
 * notes, review, bookmarks) never depend on media and are always true.
 */
export interface OfflineFeatures {
  /** Song player, karaoke highlight, line ▶, word-card and review-card snippets, question evidence. */
  songAudio: boolean;
  storyNarration: boolean;
  /** The class needs both class tracks and the song (its third player). */
  classLesson: boolean;
  voicesAudio: boolean;
  /** The pack has teacher voices and their `listen` checks can play a song line. False = skip those checks, never show them broken. */
  voicesListenChecks: boolean;
  dialogueAudio: boolean;
  /** ReeView clip video and the sentence audio cut from it. */
  clipVideo: boolean;
  /** Always true: the learning content stays. */
  text: true;
}

export function offlineFeatures(kind: PackMediaKind, content: unknown, removed: Iterable<MediaGroup>): OfflineFeatures {
  const gone = new Set(removed);
  const groups = new Set(mediaGroupsOf(kind, content));
  const has = (group: MediaGroup): boolean => groups.has(group) && !gone.has(group);
  return {
    songAudio: has("song"),
    storyNarration: has("story"),
    classLesson: has("class") && has("song"),
    voicesAudio: has("voices"),
    voicesListenChecks: groups.has("voices") && has("song"),
    dialogueAudio: has("dialogue"),
    clipVideo: has("clips"),
    text: true,
  };
}

/** What the app keeps per installed pack next to its install record. */
export interface InstalledMedia {
  version: number;
  /** sha256 of the whole installed .rdpack file. */
  sha256: string;
  /** Groups the user removed (empty = complete). */
  removed: MediaGroup[];
}

export type RestorePlan =
  { action: "restore-media"; files: RemovableMedia[] } | { action: "update" } | { action: "nothing-removed" } | { action: "refuse"; reason: string };

/**
 * After the pack has been downloaded (its sha256 computed, decrypted and its
 * content JSON validated): restore only the removed files, run a normal
 * update, or refuse. `content` is the *installed* JSON (it is not replaced).
 */
export function planMediaRestore(
  kind: PackMediaKind,
  content: unknown,
  installed: InstalledMedia,
  downloaded: { version: number; sha256: string },
): RestorePlan {
  if (downloaded.version > installed.version) return { action: "update" };
  if (downloaded.version < installed.version) return { action: "refuse", reason: "older than the installed version (no rollback)" };
  if (downloaded.sha256 !== installed.sha256) return { action: "refuse", reason: "same version with a different sha256 (mismatch)" };
  if (installed.removed.length === 0) return { action: "nothing-removed" };
  const gone = new Set(installed.removed);
  return { action: "restore-media", files: removableMedia(kind, content).filter((item) => gone.has(item.group)) };
}

/** On-phone size of a pack once installed (extracted files), split by what the user can free. */
export interface PackStorage {
  /** Content JSON + cover: always stays. */
  keptBytes: number;
  /** Everything the user can delete and get back by downloading the same pack. */
  removableBytes: number;
  groups: { group: MediaGroup; bytes: number }[];
}

/** `sizes`: extracted size of every ZIP entry by name. */
export function packStorage(kind: PackMediaKind, content: unknown, sizes: Readonly<Record<string, number>>): PackStorage {
  const removable = removableMedia(kind, content);
  const removablePaths = new Set(removable.map((item) => item.path));
  const byGroup = new Map<MediaGroup, number>();
  for (const item of removable) byGroup.set(item.group, (byGroup.get(item.group) ?? 0) + (sizes[item.path] ?? 0));
  const keptBytes = Object.entries(sizes)
    .filter(([name]) => !removablePaths.has(name))
    .reduce((sum, [, bytes]) => sum + bytes, 0);
  const groups = MEDIA_GROUPS.filter((group) => byGroup.has(group)).map((group) => ({ group, bytes: byGroup.get(group)! }));
  return { keptBytes, removableBytes: groups.reduce((sum, item) => sum + item.bytes, 0), groups };
}
