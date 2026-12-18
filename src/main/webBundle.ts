import fs from "node:fs";
import path from "node:path";
import { writeFileAtomic } from "./paths";
import type { Lesson } from "../shared/types";

/**
 * Web sidecar (1.0.75): next to every song pack the exporter writes a
 * `vXXXXXX.web/` folder with the same content in the clear, for the web app
 * that serves a lesson online without asking anyone to install a pack:
 *
 * - `lesson.json` — byte for byte the lesson inside the pack;
 * - `sync.json` — the playhead file: line and sentence windows against the song audio;
 * - `audio.<ext>` — the song audio itself;
 * - `lang-XX.json` — one per teaching language in the pack, same bytes as inside.
 *
 * The folder is derived state: files are rewritten only when their bytes
 * changed, and files of a previous export that this one no longer produces are
 * pruned. Nothing here is encrypted — anyone who can read the folder can read
 * the lesson — so it is built to be uploaded deliberately, never by accident.
 */
const PRUNABLE = /^(lesson\.json|sync\.json|audio\.[A-Za-z0-9]+|lang-[a-z]{2,3}\.json)$/;

export interface WebBundleFile {
  name: string;
  data: Buffer;
}

/** `<pack dir>/v000001.web` for `<pack dir>/v000001.rdpack`. */
export function webBundleDir(packPath: string): string {
  const base = path.basename(packPath);
  if (!base.endsWith(".rdpack")) throw new Error(`not a pack file: ${base}`);
  return path.join(path.dirname(packPath), `${base.slice(0, -".rdpack".length)}.web`);
}

/**
 * Write (or refresh) the folder for this pack. Existing identical bytes are
 * left alone — a rebuilt "same" export touches nothing — and stale outputs of
 * an older export are removed so the folder always mirrors the pack it sits
 * next to. Returns the folder path.
 */
export function writeWebBundle(packPath: string, files: readonly WebBundleFile[]): string {
  const dir = webBundleDir(packPath);
  fs.mkdirSync(dir, { recursive: true });
  const expected = new Set<string>();
  for (const file of files) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(file.name)) throw new Error(`unsafe web bundle file name: ${file.name}`);
    expected.add(file.name);
    const target = path.join(dir, file.name);
    try {
      if (fs.readFileSync(target).equals(file.data)) continue;
    } catch {
      /* not written yet */
    }
    writeFileAtomic(target, file.data, 0o644);
  }
  for (const name of fs.readdirSync(dir)) {
    if (expected.has(name) || !PRUNABLE.test(name)) continue;
    const target = path.join(dir, name);
    try {
      if (fs.statSync(target).isFile()) fs.rmSync(target);
    } catch {
      /* vanished under us; the next export retries */
    }
  }
  return dir;
}

/**
 * `sync.json`: every timing the web player needs, derived from the published
 * lesson only (no clocks, no randomness — the same lesson always produces the
 * same bytes). Lines carry their text so the karaoke bar is self-sufficient;
 * translations and everything else stay in `lesson.json`, which the player
 * loads alongside. Sentences inherit the window of the line they belong to;
 * a sentence without a resolvable line is not in this file (read it from
 * `lesson.json`). Story narration is not here either — it is timed against
 * `story.audio`, a different file.
 */
export function buildSyncFile(lesson: Lesson): Buffer {
  const release = lesson.release;
  if (!release) throw new Error("lesson.json has no release block; sync.json needs the pack version");
  const durationMs = lesson.media.audio.durationMs;
  const lineWindows = new Map<string, { startMs: number; endMs: number }>();
  const lines = lesson.lyrics.map((line) => {
    // Assembly always derives an end; the fallback mirrors its own last-line rule.
    const endMs = line.endMs ?? durationMs;
    lineWindows.set(line.id, { startMs: line.startMs, endMs });
    return {
      id: line.id,
      startMs: line.startMs,
      endMs,
      text: line.text,
      ...(line.language ? { language: line.language } : {}),
    };
  });
  const sentences = lesson.sentences.flatMap((sentence) => {
    if (!sentence.lineId) return [];
    const window = lineWindows.get(sentence.lineId);
    if (!window) return [];
    return [
      {
        id: sentence.id,
        kind: sentence.kind,
        lineId: sentence.lineId,
        startMs: window.startMs,
        endMs: window.endMs,
        text: sentence.text,
      },
    ];
  });
  const sync = {
    schemaVersion: 1,
    songId: lesson.songId,
    targetLanguage: lesson.targetLanguage,
    contentVersionCode: release.contentVersionCode,
    displayVersion: release.displayVersion,
    durationMs: lesson.media.audio.durationMs,
    audio: { file: lesson.media.audio.path, sha256: lesson.media.audio.sha256 },
    lines,
    sentences,
  };
  return Buffer.from(JSON.stringify(sync, null, 2), "utf8");
}
