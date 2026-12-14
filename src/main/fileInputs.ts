import fs from "node:fs";
import path from "node:path";

/**
 * File inputs of the studio (1.0.19): the folder each kind of file dialog
 * opened last, and validation of files dropped onto the window.
 *
 * Kept free of Electron so it can be unit-tested; the IPC layer passes the
 * settings store in.
 */

/**
 * Dialog families that remember their own folder: audio/cover/story audio of
 * one song usually sit side by side, drafts live in the content repository,
 * output folders and saved reports elsewhere again.
 */
export type DialogScope = "media" | "draft" | "folder" | "save" | "reels" | "work";

const SCOPES: readonly DialogScope[] = ["media", "draft", "folder", "save", "reels", "work"];
export const DIALOG_DIRS_KEY = "studio.dialogDirs";

export interface SettingsStore {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

interface Stored {
  dirs: Partial<Record<DialogScope, string>>;
  /** The most recent folder of any scope (fallback for a scope never used). */
  last?: string;
}

function isDirectory(target: string | undefined): target is string {
  if (!target) return false;
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function read(store: SettingsStore): Stored {
  try {
    const parsed = JSON.parse(store.get(DIALOG_DIRS_KEY) ?? "{}") as Partial<Stored>;
    const dirs: Stored["dirs"] = {};
    for (const scope of SCOPES) {
      const value = parsed.dirs?.[scope];
      if (typeof value === "string" && path.isAbsolute(value)) dirs[scope] = value;
    }
    return { dirs, last: typeof parsed.last === "string" && path.isAbsolute(parsed.last) ? parsed.last : undefined };
  } catch {
    return { dirs: {} };
  }
}

/**
 * Folder a dialog of `scope` should open in: the scope's own last folder,
 * else the most recent folder of any scope, else undefined (OS default).
 * Folders that were deleted or unplugged since are skipped.
 */
export function lastDialogDir(store: SettingsStore, scope: DialogScope): string | undefined {
  const stored = read(store);
  const own = stored.dirs[scope];
  if (isDirectory(own)) return own;
  if (isDirectory(stored.last)) return stored.last;
  return undefined;
}

/** Remember the folder of a chosen/dropped file (or a chosen folder itself). */
export function rememberDialogPath(store: SettingsStore, scope: DialogScope, target: string, isFolder = false): void {
  if (!target || !path.isAbsolute(target)) return;
  const dir = isFolder ? target : path.dirname(target);
  const stored = read(store);
  stored.dirs[scope] = dir;
  stored.last = dir;
  store.set(DIALOG_DIRS_KEY, JSON.stringify(stored));
}

/** `defaultPath` for a save dialog: the remembered folder + the proposed name. */
export function saveDefaultPath(store: SettingsStore, defaultName: string): string {
  const dir = lastDialogDir(store, "save");
  return dir ? path.join(dir, path.basename(defaultName)) : defaultName;
}

export const AUDIO_EXTENSIONS = ["mp3", "m4a", "wav"] as const;
export const IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const DRAFT_EXTENSIONS = ["json"] as const;
/** Work package (1.0.55). */
export const WORK_EXTENSIONS = ["rdwork"] as const;
/** Operator identity card (1.0.57). */
export const WORK_ID_EXTENSIONS = ["rdid"] as const;

/**
 * A file dropped onto the window. The renderer never builds paths itself: the
 * preload resolves the dropped `File` with `webUtils.getPathForFile`, and the
 * main process re-checks everything here before importing — absolute path,
 * an allowed extension for that drop zone, an existing regular file.
 */
export function droppedFile(value: unknown, extensions: readonly string[], label: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096 || value.includes("\0")) {
    throw new Error(`${label}: the dropped item is not a file on this computer`);
  }
  if (!path.isAbsolute(value)) throw new Error(`${label}: the dropped item is not a file on this computer`);
  const extension = path.extname(value).slice(1).toLowerCase();
  if (!extensions.includes(extension)) {
    throw new Error(`${label}: .${extension || "?"} files are not accepted here (${extensions.map((item) => `.${item}`).join(", ")})`);
  }
  let stat: fs.Stats;
  try {
    stat = fs.statSync(value);
  } catch {
    throw new Error(`${label}: the dropped file no longer exists`);
  }
  if (!stat.isFile()) throw new Error(`${label}: the dropped item is a folder, not a file`);
  return value;
}
