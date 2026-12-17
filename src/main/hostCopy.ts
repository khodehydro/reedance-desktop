/**
 * Simple file names for the download host (1.0.35).
 *
 * The archive keeps every release under its immutable versioned name
 * (`v000002.rdpack`, 1.0.72): that is the history, the source of the suggested
 * version number and what *Verify* checks. On top of that the operator may
 * choose ONE simple name per content id (e.g. `01.rdpack`, rule in
 * `src/shared/packNames.ts`, identical to the panel). Every export then also
 * writes the newest pack under that name in the same folder, ready to upload
 * over the previous file on the host. The version still travels inside the
 * pack, so the panel and the app never need the name to mean anything.
 *
 * `host_copies` remembers which file Studio wrote, so an archive rescan does
 * not list it as an orphan and a renamed copy can be removed safely (only when
 * its bytes are one of this id's own exports).
 */
import fs from "node:fs";
import path from "node:path";
import type { HostCopyInfo } from "../shared/types";
import { normalizeHostFileName } from "../shared/packNames";
import { all, audit, flushNow, get, run } from "./db";
import { writeFileAtomic } from "./paths";
import { nowIso, sha256Hex } from "./util";

interface HostCopyRow {
  song_id: string;
  path: string;
  sha256: string;
  version_code: number;
  export_id: string;
  updated_at: string;
}

interface LatestExportRow {
  export_id: string;
  version_code: number;
  pack_path: string;
  pack_sha256: string;
}

export function getHostFileName(songId: string): string | null {
  return get<{ file_name: string }>("SELECT file_name FROM host_names WHERE song_id = ?", [songId])?.file_name ?? null;
}

function ownShas(songId: string): Set<string> {
  return new Set(all<{ pack_sha256: string }>("SELECT pack_sha256 FROM exports WHERE song_id = ?", [songId]).map((row) => row.pack_sha256));
}

function fileSha(file: string): string | null {
  try {
    return sha256Hex(fs.readFileSync(file));
  } catch {
    return null;
  }
}

/** Remove a copy Studio wrote earlier, but only if it still holds one of this id's own packs. */
function removeTrackedCopy(row: HostCopyRow, shas: Set<string>): void {
  const sha = fileSha(row.path);
  if (sha !== null && (sha === row.sha256 || shas.has(sha))) {
    try {
      fs.chmodSync(row.path, 0o644);
      fs.unlinkSync(row.path);
    } catch {
      /* best effort: a locked file stays and is reported by the next rescan */
    }
  }
  run("DELETE FROM host_copies WHERE song_id = ?", [row.song_id]);
}

/**
 * Make the folder match the chosen name: the newest export of `songId` is
 * written (or kept) as `<folder>/<name>`, a copy under a previous name is
 * removed, and with no name nothing extra exists. Returns the copy, or null
 * when there is no name or no export yet. Throws when a different file that
 * Studio did not write already uses the name.
 */
export function refreshHostCopy(songId: string): HostCopyInfo | null {
  const fileName = getHostFileName(songId);
  const tracked = get<HostCopyRow>("SELECT * FROM host_copies WHERE song_id = ?", [songId]) ?? null;
  const latest =
    get<LatestExportRow>(
      "SELECT export_id, version_code, pack_path, pack_sha256 FROM exports WHERE song_id = ? ORDER BY version_code DESC LIMIT 1",
      [songId],
    ) ?? null;
  const shas = ownShas(songId);
  const target = fileName && latest ? path.join(path.dirname(latest.pack_path), fileName) : null;

  if (tracked && tracked.path !== target) removeTrackedCopy(tracked, shas);
  if (!fileName || !latest || !target) {
    flushNow();
    return null;
  }

  const packBytes = fs.readFileSync(latest.pack_path);
  if (sha256Hex(packBytes) !== latest.pack_sha256) {
    throw new Error(`the archived v${latest.version_code} pack no longer matches its recorded hash; not copying it`);
  }
  const existing = fs.existsSync(target) ? fileSha(target) : null;
  if (existing !== latest.pack_sha256) {
    const ours = existing === null || (tracked !== null && tracked.path === target) || shas.has(existing);
    if (!ours) {
      throw new Error(
        `"${fileName}" already exists in ${path.dirname(target)} and is not one of this content's packs; choose another name / فایل دیگری با این نام در پوشه هست؛ نام دیگری انتخاب کنید`,
      );
    }
    if (fs.existsSync(target)) fs.chmodSync(target, 0o644);
    writeFileAtomic(target, packBytes, 0o644);
  }
  const timestamp = nowIso();
  run(
    `INSERT INTO host_copies(song_id, path, sha256, version_code, export_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(song_id) DO UPDATE SET path = excluded.path, sha256 = excluded.sha256, version_code = excluded.version_code,
       export_id = excluded.export_id, updated_at = excluded.updated_at`,
    [songId, target, latest.pack_sha256, latest.version_code, latest.export_id, timestamp],
  );
  if (!tracked || tracked.path !== target || tracked.sha256 !== latest.pack_sha256) {
    audit(songId, "host-copy-written", "operator", { fileName, path: target, versionCode: latest.version_code, sha256: latest.pack_sha256 });
  }
  flushNow();
  return { fileName, path: target, versionCode: latest.version_code, sha256: latest.pack_sha256, present: true };
}

/** Store (or clear with null/empty) the simple host name of a content id, then refresh the copy. */
export function setHostFileName(songId: string, raw: string | null): HostCopyInfo | null {
  const previous = getHostFileName(songId);
  if (raw === null || raw.trim() === "") {
    run("DELETE FROM host_names WHERE song_id = ?", [songId]);
  } else {
    const fileName = normalizeHostFileName(raw);
    run(
      `INSERT INTO host_names(song_id, file_name, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(song_id) DO UPDATE SET file_name = excluded.file_name, updated_at = excluded.updated_at`,
      [songId, fileName, nowIso()],
    );
  }
  try {
    return refreshHostCopy(songId);
  } catch (error) {
    // Keep the folder and the stored name consistent: an unusable name is not saved.
    if (previous === null) run("DELETE FROM host_names WHERE song_id = ?", [songId]);
    else run("UPDATE host_names SET file_name = ? WHERE song_id = ?", [previous, songId]);
    flushNow();
    throw error;
  }
}

/** What the project page shows: the chosen name and the current copy (checked on disk). */
export function hostCopyInfo(songId: string): HostCopyInfo | null {
  const fileName = getHostFileName(songId);
  const row = get<HostCopyRow>("SELECT * FROM host_copies WHERE song_id = ?", [songId]);
  if (!fileName || !row) return null;
  let present = false;
  try {
    const stat = fs.statSync(row.path);
    present = stat.isFile();
  } catch {
    present = false;
  }
  return { fileName, path: row.path, versionCode: row.version_code, sha256: row.sha256, present };
}

/** Every copy Studio wrote (absolute paths), so the archive rescan does not call them orphans. */
export function hostCopyPaths(): Map<string, HostCopyRow> {
  return new Map(all<HostCopyRow>("SELECT * FROM host_copies").map((row) => [path.resolve(row.path), row]));
}
