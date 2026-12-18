import fs from "node:fs";
import path from "node:path";
import type { RescanReport, StagedBundle } from "../shared/types";
import { all, audit, flushNow, run } from "./db";
import { exportRow } from "./projects";
import { sha256Hex } from "./util";
import { writeFileAtomic } from "./paths";
import { exportSummaries } from "./projects";
import { CATALOG_FILE_NAME } from "../shared/catalog";
import { getHostFileName, hostCopyPaths } from "./hostCopy";

interface ExportFileRow {
  export_id: string;
  song_id: string;
  version_code: number;
  pack_path: string;
  pack_sha256: string;
  pack_size: number;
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
  const rows = all<ExportFileRow>("SELECT export_id, song_id, version_code, pack_path, pack_sha256, pack_size, file_state FROM exports");
  const report: RescanReport = { scanned: rows.length, present: 0, missing: [], orphans: [], warnings: [] };
  for (const row of rows) {
    let present = false;
    try {
      const stat = fs.statSync(row.pack_path);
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

/** Copy the immutable pack into a deploy folder, with its cover and `catalog.json` when the archive has them. */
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
  // catalog.json (1.0.73) travels only when it describes exactly this version's bytes.
  let catalogPath: string | undefined;
  const catalogSource = path.join(path.dirname(row.pack_path), CATALOG_FILE_NAME);
  try {
    const record = JSON.parse(fs.readFileSync(catalogSource, "utf8")) as { packageVersion?: unknown; package?: { sha256?: unknown } };
    if (record.packageVersion === row.version_code && record.package?.sha256 === row.pack_sha256) {
      catalogPath = path.join(folder, CATALOG_FILE_NAME);
      writeFileAtomic(catalogPath, fs.readFileSync(catalogSource), 0o644);
    }
  } catch {
    /* no catalog.json for this version: the pack is still the whole release */
  }
  // The web sidecar (1.0.75) travels with the pack when this export wrote one.
  let webBundlePath: string | undefined;
  const webSource = path.join(path.dirname(row.pack_path), `${path.basename(row.pack_path, ".rdpack")}.web`);
  if (fs.existsSync(webSource) && fs.statSync(webSource).isDirectory()) {
    const targetDir = path.join(folder, path.basename(webSource));
    fs.mkdirSync(targetDir, { recursive: true });
    for (const name of fs.readdirSync(webSource)) {
      const source = path.join(webSource, name);
      if (!fs.statSync(source).isFile()) continue;
      writeFileAtomic(path.join(targetDir, name), fs.readFileSync(source), 0o644);
    }
    webBundlePath = targetDir;
  }
  audit(exportId, "staged", "operator", {
    folder,
    pack: targetPack,
    ...(hostCopyPath ? { hostCopyPath } : {}),
    ...(catalogPath ? { catalogPath } : {}),
    ...(webBundlePath ? { webBundlePath } : {}),
  });
  return {
    folder,
    packPath: targetPack,
    ...(catalogPath ? { catalogPath } : {}),
    ...(coverPath ? { coverPath } : {}),
    ...(hostCopyPath ? { hostCopyPath } : {}),
    ...(webBundlePath ? { webBundlePath } : {}),
    packSha256: row.pack_sha256,
  };
}

export { exportSummaries };
