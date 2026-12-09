import fs from "node:fs";
import path from "node:path";
import type { RescanReport, StagedBundle } from "../shared/types";
import { all, audit, flushNow, run } from "./db";
import { exportRow } from "./projects";
import { sha256Hex } from "./util";
import { writeFileAtomic } from "./paths";
import { exportSummaries } from "./projects";
import { purgePackManifests } from "./songPacks";
import { getHostFileName, hostCopyPaths } from "./hostCopy";

interface ExportFileRow {
  export_id: string;
  song_id: string;
  version_code: number;
  pack_path: string;
  pack_sha256: string;
  pack_size: number;
  manifest_path: string;
  manifest_sha256: string;
  file_state: string;
}

function walkPacks(root: string): string[] {
  const found: string[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(target, depth + 1);
      else if (entry.isFile() && entry.name.endsWith(".rdpack")) found.push(target);
    }
  };
  walk(root, 0);
  return found;
}

/**
 * Compare the database to what is actually on disk. Missing or drifted files
 * are reported, never silently re-counted; orphan packs stay untouched and are
 * listed so the operator can decide what to do with them.
 */
export function rescanArchive(archiveRoot: string): RescanReport {
  purgePackManifests(archiveRoot);
  const rows = all<ExportFileRow>(
    "SELECT export_id, song_id, version_code, pack_path, pack_sha256, pack_size, manifest_path, manifest_sha256, file_state FROM exports",
  );
  const report: RescanReport = { scanned: rows.length, present: 0, missing: [], orphans: [], warnings: [] };
  for (const row of rows) {
    let present = false;
    try {
      const stat = fs.statSync(row.pack_path);
      // Packs have no manifest since 1.0.28 (songs) / 1.0.34 (ReeTalk): empty path.
      if (row.manifest_path && !fs.existsSync(row.manifest_path)) {
        report.warnings.push(`manifest copy is missing for v${row.version_code} ${row.song_id}`);
      }
      if (stat.size !== row.pack_size) {
        report.warnings.push(`pack size changed on disk for v${row.version_code} ${row.song_id}`);
      } else if (stat.size <= 64 * 1024 * 1024) {
        const sha = sha256Hex(fs.readFileSync(row.pack_path));
        if (sha !== row.pack_sha256) {
          report.warnings.push(`pack hash changed on disk for v${row.version_code} ${row.song_id}`);
        } else {
          present = true;
        }
      } else {
        present = true;
      }
    } catch {
      present = false;
    }
    const state = present ? "present" : "missing";
    if (present) report.present += 1;
    else report.missing.push(`${row.song_id} v${row.version_code}`);
    if (state !== row.file_state) {
      run("UPDATE exports SET file_state = ? WHERE export_id = ?", [state, row.export_id]);
    }
  }
  const known = new Set(rows.map((row) => path.resolve(row.pack_path)));
  // Simple-name copies for the download host (1.0.35) are Studio's own files, not orphans.
  const hostCopies = hostCopyPaths();
  for (const [copyPath, copy] of hostCopies) {
    let sha: string | null = null;
    try {
      sha = sha256Hex(fs.readFileSync(copyPath));
    } catch {
      sha = null;
    }
    if (sha === null) report.warnings.push(`host copy ${path.basename(copyPath)} of ${copy.song_id} is missing (export again or save the host name)`);
    else if (sha !== copy.sha256) report.warnings.push(`host copy ${path.basename(copyPath)} of ${copy.song_id} was changed outside Studio`);
  }
  for (const pack of walkPacks(archiveRoot)) {
    const resolved = path.resolve(pack);
    if (!known.has(resolved) && !hostCopies.has(resolved)) report.orphans.push(pack);
  }
  audit("archive", "rescan", "operator", {
    scanned: report.scanned,
    present: report.present,
    missing: report.missing.length,
    orphans: report.orphans.length,
  });
  flushNow();
  return report;
}

/** Copy the immutable pack and manifest into a deploy folder (pack first). */
export function stageExport(exportId: string, folder: string): StagedBundle {
  const row = exportRow(exportId);
  if (!row) throw new Error("export not found");
  const packName = path.basename(row.pack_path);
  const targetPack = path.join(folder, packName);
  const hostName = getHostFileName(row.song_id);
  fs.mkdirSync(folder, { recursive: true });
  const packBytes = fs.readFileSync(row.pack_path);
  if (fs.existsSync(targetPack)) {
    const existing = sha256Hex(fs.readFileSync(targetPack));
    if (existing !== row.pack_sha256) {
      throw new Error("the target folder already has a different pack with this name; never overwrite a versioned pack");
    }
  } else {
    writeFileAtomic(targetPack, packBytes, 0o444);
  }
  // 1.0.35: the same bytes under the simple host name, ready to upload over the previous file.
  let hostCopyPath: string | undefined;
  if (hostName) {
    hostCopyPath = path.join(folder, hostName);
    if (fs.existsSync(hostCopyPath)) fs.chmodSync(hostCopyPath, 0o644);
    writeFileAtomic(hostCopyPath, packBytes, 0o644);
  }
  // A readable cover sitting next to the archived pack travels with it.
  let coverPath: string | undefined;
  for (const extension of ["jpg", "png", "webp"]) {
    const source = path.join(path.dirname(row.pack_path), `cover.${extension}`);
    if (!fs.existsSync(source)) continue;
    coverPath = path.join(folder, `cover.${extension}`);
    writeFileAtomic(coverPath, fs.readFileSync(source), 0o644);
    break;
  }
  if (!row.manifest_path) {
    // Pack-only release (songs 1.0.28, ReeTalk 1.0.34): the .rdpack is the whole release, no latest.json.
    audit(exportId, "staged", "operator", { folder, pack: targetPack, packOnly: true, ...(hostCopyPath ? { hostCopyPath } : {}) });
    return {
      folder,
      packPath: targetPack,
      manifestPath: "",
      ...(coverPath ? { coverPath } : {}),
      ...(hostCopyPath ? { hostCopyPath } : {}),
      packSha256: row.pack_sha256,
    };
  }
  const manifestBytes = fs.readFileSync(row.manifest_path);
  if (sha256Hex(manifestBytes) !== row.manifest_sha256) {
    throw new Error("the stored manifest copy no longer matches its recorded hash");
  }
  const targetManifest = path.join(folder, "latest.json");
  writeFileAtomic(targetManifest, manifestBytes, 0o444);
  audit(exportId, "staged", "operator", { folder, pack: targetPack });
  return {
    folder,
    packPath: targetPack,
    manifestPath: targetManifest,
    ...(coverPath ? { coverPath } : {}),
    packSha256: row.pack_sha256,
  };
}

export { exportSummaries };
