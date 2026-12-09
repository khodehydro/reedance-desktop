/**
 * Packs without manifests (songs since Studio 1.0.28, ReeTalk since 1.0.34).
 *
 * A release is the `.rdpack` file alone (plus a readable `cover.*` next to it
 * for the panel's image link); the version and identity live inside the pack
 * (package-version handoff with the site panel and Android). `latest.json` and
 * `manifests/` are no longer produced, and the ones earlier versions left in
 * the archive are removed here. Only files that verifiably are a studio
 * manifest envelope — a song payload (manifestVersion 1 with a songId) or a
 * ReeTalk payload (manifestVersion 2, contentType "reetalk", dialogueId) — are
 * ever deleted; anything unreadable or foreign stays.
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

/** True when the file is a studio envelope around a song (v1) or ReeTalk (v2) payload. */
function isPackManifest(file: string): boolean {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 64 * 1024) return false;
    const envelope = JSON.parse(fs.readFileSync(file, "utf8")) as { payload?: unknown };
    if (typeof envelope.payload !== "string") return false;
    const payload = JSON.parse(Buffer.from(envelope.payload, "base64url").toString("utf8")) as {
      manifestVersion?: unknown;
      songId?: unknown;
      contentType?: unknown;
      dialogueId?: unknown;
    };
    return isPackPayload(payload);
  } catch {
    return false;
  }
}

function isPackPayload(payload: { manifestVersion?: unknown; songId?: unknown; contentType?: unknown; dialogueId?: unknown }): boolean {
  if (payload.manifestVersion === 1) return typeof payload.songId === "string" && payload.contentType === undefined;
  if (payload.manifestVersion === 2) return payload.contentType === "reetalk" && typeof payload.dialogueId === "string";
  return false;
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
  if (fs.existsSync(latest) && isPackManifest(latest) && removeFile(latest)) report.removedFiles.push(latest);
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
    if (isPackManifest(file) && removeFile(file)) report.removedFiles.push(file);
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
 * Remove song and ReeTalk manifests from the archive (`<root>/<lang>/<id>/`) and from
 * every folder a recorded export lives in, then clear the manifest
 * columns of those export rows. Idempotent and cheap: safe on every start.
 */
export function purgePackManifests(archiveRoot: string | null | undefined): ManifestPurgeReport {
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
      return isPackPayload(JSON.parse(row.payload_json) as { manifestVersion?: unknown; contentType?: unknown });
    } catch {
      return false;
    }
  });
  for (const row of songRows) dirs.add(path.resolve(path.dirname(row.pack_path)));
  for (const dir of dirs) purgeDir(dir, report);
  for (const row of songRows) {
    if (fs.existsSync(row.manifest_path) && isPackManifest(row.manifest_path) && removeFile(row.manifest_path)) {
      report.removedFiles.push(row.manifest_path);
    }
    if (!fs.existsSync(row.manifest_path)) {
      run("UPDATE exports SET manifest_path = '', manifest_sha256 = '' WHERE export_id = ?", [row.export_id]);
      report.clearedRows += 1;
    }
  }
  if (report.removedFiles.length || report.removedDirs.length || report.clearedRows) {
    audit("archive", "pack-manifests-removed", "system", {
      files: report.removedFiles.length,
      dirs: report.removedDirs.length,
      rows: report.clearedRows,
    });
  }
  return report;
}

/** @deprecated name of 1.0.28–1.0.33 (songs only); now removes ReeTalk manifests too. */
export const purgeSongManifests = purgePackManifests;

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
