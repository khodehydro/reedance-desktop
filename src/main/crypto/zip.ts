import { unzipSync, zipSync, type Zippable } from "fflate";

/**
 * ZIP plaintext used only inside the final `.rdpack`.
 *
 * Contract v1 restricts the archive to flat ASCII entry names at the root,
 * STORE or DEFLATE only, no extra fields, no data descriptors, no encryption,
 * no ZIP64 and no duplicate entries. A song pack has lesson.json + one audio
 * + optional cover + optional story audio + optional class recordings (two)
 * + optional box voices (one per box, at most six); a ReeTalk
 * pack has dialogue.json + one audio + an optional cover (1.0.24: the cover is no longer mandatory).
 *
 * Every entry is packed at the maximum DEFLATE level so the pack is tighter
 * than a standard ZIP: lesson.json and uncompressed sources (WAV PCM) shrink
 * dramatically, and already-compressed containers (MP3/M4A/JPEG) still go
 * through the strongest deflate available.
 */
/** lesson + audio + cover + story audio + the two class recordings (1.0.46) + up to six box voices (1.0.48). */
export const ZIP_MAX_ENTRIES = 12;
export const ZIP_MAX_TOTAL = 252 * 1024 * 1024;
export const ZIP_MAX_PLAINTEXT = 256 * 1024 * 1024;

/**
 * Content profile of the plaintext ZIP.
 *
 * - `lesson`  — song pack: `lesson.json` + one audio + optional cover + optional story (2..4 entries).
 * - `reetalk` — dialogue pack: `dialogue.json` + one audio + optional cover (2..3 entries).
 */
export type ZipProfile = "lesson" | "reetalk" | "reeview";

/** ReeView (1.0.50): `reeview.json` + one MP4 per card, `clip-c-1.mp4` … `clip-c-40.mp4`. */
export type ClipEntryName = `clip-c-${number}.mp4`;
export const CLIP_ENTRY = /^clip-c-[1-9][0-9]?\.mp4$/;
export const REEVIEW_ZIP_MAX_CLIPS = 40;

/** Maximum DEFLATE level — the pack must beat a standard ZIP, not match it. */
export const MAX_DEFLATE_LEVEL = 9;

/** Teacher voices (1.0.48): one file per box, `voice-v-1.mp3` … `voice-v-6.wav`. */
export type VoiceEntryName = `voice-v-${1 | 2 | 3 | 4 | 5 | 6}.${"mp3" | "m4a" | "wav"}`;
export const VOICE_ENTRY = /^voice-v-[1-6]\.(mp3|m4a|wav)$/;

export interface ZipEntryInput {
  name:
    | "lesson.json"
    | "dialogue.json"
    | "audio.mp3"
    | "audio.m4a"
    | "audio.wav"
    | "cover.jpg"
    | "cover.png"
    | "cover.webp"
    | "story.mp3"
    | "story.m4a"
    | "story.wav"
    | "class-teacher.mp3"
    | "class-teacher.m4a"
    | "class-teacher.wav"
    | "class-model.mp3"
    | "class-model.m4a"
    | "class-model.wav"
    | VoiceEntryName
    | "reeview.json"
    | ClipEntryName;
  data: Buffer;
  /** Pack the entry with maximum DEFLATE; STORE (false) is only used by tests. */
  compress: boolean;
}

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

/** ReeView: reeview.json + 1..40 clips, nothing else (the film itself never ships). */
function validateReeviewNames(names: readonly string[]): void {
  if (names.length < 2 || names.length > REEVIEW_ZIP_MAX_CLIPS + 1) {
    throw new Error(`a ReeView ZIP must contain reeview.json + 1..${REEVIEW_ZIP_MAX_CLIPS} clips, found ${names.length} entries`);
  }
  if (!names.includes("reeview.json")) throw new Error("ReeView ZIP has no reeview.json");
  for (const name of names) {
    if (name !== "reeview.json" && !CLIP_ENTRY.test(name)) throw new Error(`unexpected ReeView ZIP entry ${name}`);
  }
}

function validateProfile(entries: ZipEntryInput[], profile: ZipProfile): void {
  const names = entries.map((entry) => entry.name);
  if (profile === "reeview") {
    validateReeviewNames(names);
    return;
  }
  if (names.some((name) => name === "reeview.json" || CLIP_ENTRY.test(name))) throw new Error("ReeView entries belong only in a ReeView ZIP");
  if (profile === "reetalk") {
    if (entries.length < 2 || entries.length > 3) {
      throw new Error(`a ReeTalk ZIP must contain 2..3 entries (dialogue.json + audio + optional cover), found ${entries.length}`);
    }
    if (!names.includes("dialogue.json")) throw new Error("ReeTalk ZIP has no dialogue.json");
    if (names.includes("lesson.json")) throw new Error("a ReeTalk ZIP must not contain lesson.json");
    if (names.some((name) => name.startsWith("story."))) throw new Error("a ReeTalk ZIP must not contain story audio");
    if (!names.some((name) => name.startsWith("audio."))) throw new Error("a ReeTalk ZIP has no audio entry");
    if (names.filter((name) => name.startsWith("audio.")).length !== 1) throw new Error("a ReeTalk ZIP must contain exactly one audio entry");
    if (names.filter((name) => name.startsWith("cover.")).length > 1) throw new Error("a ReeTalk ZIP may contain at most one cover");
    if (entries.length === 3 && !names.some((name) => name.startsWith("cover."))) throw new Error("the third ReeTalk ZIP entry must be the cover");
    return;
  }
  if (entries.length < 2 || entries.length > ZIP_MAX_ENTRIES) {
    throw new Error(
      `ZIP must contain 2..${ZIP_MAX_ENTRIES} entries (lesson + audio + optional cover + optional story audio + optional class recordings + optional box voices)`,
    );
  }
  for (const name of names) {
    if (name.startsWith("voice-") && !VOICE_ENTRY.test(name)) throw new Error(`unknown voice entry ${name}`);
  }
  if (!names.includes("lesson.json")) throw new Error("ZIP has no lesson.json");
  // One file per kind: the song audio (required), cover, story audio and each class recording.
  for (const kind of [
    "audio.",
    "cover.",
    "story.",
    "class-teacher.",
    "class-model.",
    "voice-v-1.",
    "voice-v-2.",
    "voice-v-3.",
    "voice-v-4.",
    "voice-v-5.",
    "voice-v-6.",
  ]) {
    const count = names.filter((name) => name.startsWith(kind)).length;
    if (count > 1) throw new Error(`ZIP has ${count} ${kind}* entries; at most one is allowed`);
    if (kind === "audio." && count === 0) throw new Error("ZIP has no song audio");
  }
  const teacher = names.some((name) => name.startsWith("class-teacher."));
  const model = names.some((name) => name.startsWith("class-model."));
  if (teacher !== model) throw new Error("the two class recordings ship together");
}

export function buildZip(entries: ZipEntryInput[], profile: ZipProfile = "lesson"): Buffer {
  validateProfile(entries, profile);
  const seen = new Set<string>();
  const zippable: Zippable = {};
  let total = 0;
  for (const entry of entries) {
    if (!SAFE_NAME.test(entry.name)) throw new Error(`unsafe ZIP entry name: ${entry.name}`);
    const lowered = entry.name.toLowerCase();
    if (seen.has(lowered)) throw new Error(`duplicate ZIP entry: ${entry.name}`);
    seen.add(lowered);
    if (entry.data.length === 0) throw new Error(`ZIP entry ${entry.name} is empty`);
    total += entry.data.length;
    zippable[entry.name] = [new Uint8Array(entry.data), { level: entry.compress ? MAX_DEFLATE_LEVEL : 0 }];
  }
  if (total > ZIP_MAX_PLAINTEXT) throw new Error("ZIP plaintext exceeds the 256 MiB contract limit");
  // A fixed in-range timestamp keeps our packs byte-reproducible apart from the
  // random GCM nonce; fflate encodes DOS time and rejects dates < 1980.
  const out = zipSync(zippable, { mtime: new Date("2020-01-01T00:00:00Z") });
  if (out.length > ZIP_MAX_PLAINTEXT) throw new Error("ZIP output exceeds the 256 MiB contract limit");
  return Buffer.from(out);
}

export interface ReadZipResult {
  entries: { name: string; size: number }[];
  files: Record<string, Buffer>;
}

/**
 * Strict reader used to re-open our own output and to validate archives found
 * during a library rescan. It never writes to disk: extraction happens in
 * memory with size and ratio limits, so a hostile archive cannot escape a
 * staging directory (there is no staging directory).
 */
export function readZipStrict(data: Buffer, maxTotal = ZIP_MAX_TOTAL, profile: ZipProfile = "lesson"): ReadZipResult {
  if (data.length > ZIP_MAX_PLAINTEXT) throw new Error("ZIP is larger than 256 MiB");
  const files: Record<string, Buffer> = {};
  let total = 0;
  const entries: { name: string; size: number }[] = [];
  const unzipped = unzipSync(new Uint8Array(data), {
    filter: (file) => {
      const name = file.name;
      if (!SAFE_NAME.test(name)) throw new Error(`unsafe ZIP entry name: ${name}`);
      if (name.includes("/") || name.includes("\\") || name.includes("..")) {
        throw new Error(`ZIP entry must live at the archive root: ${name}`);
      }
      if (file.originalSize > maxTotal) throw new Error(`ZIP entry ${name} is too large`);
      const compressed = Math.max(file.size, 1);
      const ratio = file.originalSize / compressed;
      const isJson = name.endsWith(".json");
      // Uncompressed WAV PCM legitimately deflates far below its original size;
      // the bound stays far below zip-bomb territory while accepting any real
      // container produced by maximum DEFLATE.
      if (!isJson && ratio > 1000) throw new Error(`suspicious compression ratio for ${name}`);
      return true;
    },
  });
  for (const [name, bytes] of Object.entries(unzipped)) {
    total += bytes.length;
    if (total > maxTotal) throw new Error("extracted ZIP content exceeds the contract limit");
    files[name] = Buffer.from(bytes);
    entries.push({ name, size: bytes.length });
  }
  if (profile === "reeview") {
    validateReeviewNames(entries.map((entry) => entry.name));
    return { entries, files };
  }
  if (profile === "reetalk") {
    if (entries.length < 2 || entries.length > 3) {
      throw new Error(`a ReeTalk ZIP must contain 2..3 entries (cover optional), found ${entries.length}`);
    }
    if (!files["dialogue.json"]) throw new Error("ZIP has no dialogue.json");
    if (files["lesson.json"]) throw new Error("a ReeTalk ZIP must not contain lesson.json");
    const names = entries.map((entry) => entry.name);
    if (names.filter((name) => name.startsWith("audio.")).length !== 1) throw new Error("a ReeTalk ZIP must contain exactly one audio entry");
    if (names.some((name) => name.startsWith("story."))) throw new Error("a ReeTalk ZIP must not contain story audio");
    if (names.filter((name) => name.startsWith("cover.")).length !== entries.length - 2) throw new Error("the only optional ReeTalk ZIP entry is the cover");
    return { entries, files };
  }
  if (entries.length < 2 || entries.length > ZIP_MAX_ENTRIES) {
    throw new Error(`ZIP must contain 2..${ZIP_MAX_ENTRIES} entries, found ${entries.length}`);
  }
  if (!files["lesson.json"]) throw new Error("ZIP has no lesson.json");
  return { entries, files };
}
