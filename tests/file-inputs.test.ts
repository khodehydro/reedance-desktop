import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AUDIO_EXTENSIONS,
  DIALOG_DIRS_KEY,
  IMAGE_EXTENSIONS,
  droppedFile,
  lastDialogDir,
  rememberDialogPath,
  saveDefaultPath,
  type SettingsStore,
} from "../src/main/fileInputs";

function memoryStore(): SettingsStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (key) => data.get(key), set: (key, value) => void data.set(key, value) };
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-files-"));
const music = path.join(root, "music", "Selena Gomez");
const drafts = path.join(root, "drafts");
fs.mkdirSync(music, { recursive: true });
fs.mkdirSync(drafts, { recursive: true });
const song = path.join(music, "Calm Down.mp3");
const cover = path.join(music, "cover.JPG");
fs.writeFileSync(song, "ID3");
fs.writeFileSync(cover, "jpg");

test("dialogs reopen in the folder of the last file of the same family", () => {
  const store = memoryStore();
  assert.equal(lastDialogDir(store, "media"), undefined, "first run: OS default");
  rememberDialogPath(store, "media", song);
  assert.equal(lastDialogDir(store, "media"), music, "the cover/story dialog opens next to the song");
  rememberDialogPath(store, "draft", path.join(drafts, "calm-down.rddraft.json"));
  assert.equal(lastDialogDir(store, "draft"), drafts);
  assert.equal(lastDialogDir(store, "media"), music, "importing a draft does not move the media folder");
  // A family never used falls back to the most recent folder of any family.
  assert.equal(lastDialogDir(store, "folder"), drafts);
  rememberDialogPath(store, "folder", root, true);
  assert.equal(lastDialogDir(store, "folder"), root, "a chosen folder is remembered itself, not its parent");
});

test("a remembered folder that disappeared is skipped; junk in the store is ignored", () => {
  const store = memoryStore();
  const gone = path.join(root, "unplugged-usb");
  fs.mkdirSync(gone);
  rememberDialogPath(store, "media", path.join(gone, "a.mp3"));
  rememberDialogPath(store, "draft", path.join(drafts, "x.json"));
  fs.rmSync(gone, { recursive: true });
  assert.equal(lastDialogDir(store, "media"), drafts, "falls back to the last folder that still exists");
  store.set(DIALOG_DIRS_KEY, "{not json");
  assert.equal(lastDialogDir(store, "media"), undefined);
  store.set(DIALOG_DIRS_KEY, JSON.stringify({ dirs: { media: "relative/dir", draft: 42 }, last: "also/relative" }));
  assert.equal(lastDialogDir(store, "media"), undefined, "relative or non-string paths are never used");
  rememberDialogPath(store, "media", "relative.mp3");
  assert.equal(lastDialogDir(store, "media"), undefined, "relative paths are never remembered");
});

test("save dialogs propose the name inside the last save folder", () => {
  const store = memoryStore();
  assert.equal(saveDefaultPath(store, "stats.csv"), "stats.csv");
  rememberDialogPath(store, "save", path.join(drafts, "old.csv"));
  assert.equal(saveDefaultPath(store, "stats.csv"), path.join(drafts, "stats.csv"));
  assert.equal(saveDefaultPath(store, "../../evil/stats.csv"), path.join(drafts, "stats.csv"), "only the base name is used");
});

test("dropped files: absolute, allowed extension (any case), existing regular file", () => {
  assert.equal(droppedFile(song, AUDIO_EXTENSIONS, "drop"), song);
  assert.equal(droppedFile(cover, IMAGE_EXTENSIONS, "drop"), cover, "extension check is case-insensitive");
  assert.throws(() => droppedFile(cover, AUDIO_EXTENSIONS, "drop"), /\.jpg files are not accepted here \(\.mp3, \.m4a, \.wav\)/);
  assert.throws(() => droppedFile(path.join(music, "missing.mp3"), AUDIO_EXTENSIONS, "drop"), /no longer exists/);
  const folder = path.join(root, "album.mp3");
  fs.mkdirSync(folder);
  assert.throws(() => droppedFile(folder, AUDIO_EXTENSIONS, "drop"), /folder, not a file/);
  for (const bad of ["", "song.mp3", "./song.mp3", 42, null, undefined, `${song}\0.png`, "x".repeat(5000)]) {
    assert.throws(() => droppedFile(bad, AUDIO_EXTENSIONS, "drop"), /not a file on this computer|not accepted/, String(bad).slice(0, 20));
  }
});
