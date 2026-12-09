/**
 * Song packs without manifests (Studio 1.0.28).
 *
 * A song release is the `.rdpack` file alone (plus a readable `cover.*` next
 * to it for the panel's image link). `latest.json` and `manifests/` are no
 * longer produced for songs, and the ones earlier versions left in the archive
 * are removed here. ReeTalk dialogues keep their signed manifests untouched:
 * only files whose signed payload is a *song* payload (manifestVersion 1 with
 * a songId) are ever deleted, so a folder shared by a dialogue is safe.
 */
import fs from "node:fs";
import path from "node:path";
import { all, audit, run } from "./db";

export interface ManifestPurgeReport {
  /** Files removed from disk (latest.json + manifests/*.json of songs). */
  removedFiles: string[];
  /** Empty `manifests/` folders removed. */
  removedDirs: string[];
  /** Export rows whose manifest columns were cleared. */
  clearedRows: number;
}

/** True when the file is a signed envelope around a song (v1) payload. */
function isSongManifest(file: string): boolean {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 64 * 1024) return false;
    const envelope = JSON.parse(fs.readFileSync(file, "utf8")) as { payload?: unknown };
    if (typeof envelope.payload !== "string") return false;
    const payload = JSON.parse(Buffer.from(envelope.payload, "base64url").toString("utf8")) as {
      manifestVersion?: unknown;
      songId?: unknown;
      contentType?: unknown;
    };
    return payload.manifestVersion === 1 && typeof payload.songId === "string" && payload.contentType === undefined;
  } catch {
    return false;
  }
}

/** Delete a file the exporter wrote read-only (Windows refuses to unlink 0o444 files). */
function removeFile(file: string): boolean {
  try {
    fs.chmodSync(file, 0o666);
  } catch {
    /* best effort */
  }
  try {
    fs.rmSync(file, { force: true });
    return !fs.existsSync(file);
  } catch {
    return false;
  }
}

function purgeDir(dir: string, report: ManifestPurgeReport): void {
  const latest = path.join(dir, "latest.json");
  if (fs.existsSync(latest) && isSongManifest(latest) && removeFile(latest)) report.removedFiles.push(latest);
  const manifests = path.join(dir, "manifests");
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(manifests, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const file = path.join(manifests, entry.name);
    if (isSongManifest(file) && removeFile(file)) report.removedFiles.push(file);
  }
  try {
    if (fs.readdirSync(manifests).length === 0) {
      fs.rmdirSync(manifests);
      report.removedDirs.push(manifests);
    }
  } catch {
    /* keep a folder we cannot read or remove */
  }
}

/**
 * Remove song manifests from the archive (`<root>/<lang>/<songId>/`) and from
 * every folder a recorded song export lives in, then clear the manifest
 * columns of those export rows. Idempotent and cheap: safe on every start.
 */
export function purgeSongManifests(archiveRoot: string | null | undefined): ManifestPurgeReport {
  const report: ManifestPurgeReport = { removedFiles: [], removedDirs: [], clearedRows: 0 };
  const dirs = new Set<string>();
  if (archiveRoot && fs.existsSync(archiveRoot)) {
    for (const language of safeDirs(archiveRoot)) {
      for (const content of safeDirs(language)) dirs.add(path.resolve(content));
    }
  }
  const rows = all<{ export_id: string; pack_path: string; manifest_path: string; payload_json: string }>(
    "SELECT export_id, pack_path, manifest_path, payload_json FROM exports WHERE manifest_path <> ''",
  );
  const songRows = rows.filter((row) => {
    try {
      const payload = JSON.parse(row.payload_json) as { manifestVersion?: unknown; contentType?: unknown };
      return payload.manifestVersion === 1 && payload.contentType === undefined;
    } catch {
      return false;
    }
  });
  for (const row of songRows) dirs.add(path.resolve(path.dirname(row.pack_path)));
  for (const dir of dirs) purgeDir(dir, report);
  for (const row of songRows) {
    if (fs.existsSync(row.manifest_path) && isSongManifest(row.manifest_path) && removeFile(row.manifest_path)) {
      report.removedFiles.push(row.manifest_path);
    }
    if (!fs.existsSync(row.manifest_path)) {
      run("UPDATE exports SET manifest_path = '', manifest_sha256 = '' WHERE export_id = ?", [row.export_id]);
      report.clearedRows += 1;
    }
  }
  if (report.removedFiles.length || report.removedDirs.length || report.clearedRows) {
    audit("archive", "song-manifests-removed", "system", {
      files: report.removedFiles.length,
      dirs: report.removedDirs.length,
      rows: report.clearedRows,
    });
  }
  return report;
}

function safeDirs(parent: string): string[] {
  try {
    return fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => path.join(parent, entry.name));
  } catch {
    return [];
  }
}
