/**
 * One-time reset of the exporter's lexeme_registry (src/main/exporter.ts).
 *
 * The registry remembers one normalizedKey per (target_language, lexeme_id)
 * so a published lexemeId can never silently change word. It is a pure cache:
 * nothing else reads it, and every export re-inserts the row it needs. When
 * content is reconciled globally (all cards of an id agree on one lemma/key),
 * stale rows from exports made *before* that reconciliation only block new
 * exports with "lexemeId ... already points to ...". Wiping the table lets the
 * rows regenerate from the reconciled content — no other state is touched.
 *
 * Usage (close Studio first so its periodic flush cannot overwrite the file):
 *   npm run registry:reset
 *   REEDANCE_STUDIO_ROOT=/path/to/studio npm run registry:reset   # explicit root
 *   node scripts/reset-lexeme-registry.mjs /path/to/studio/studio.db
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import initSqlJs from "sql.js";

function candidates() {
  const explicit = process.env.REEDANCE_STUDIO_ROOT?.trim();
  if (explicit) return [path.join(path.resolve(explicit), "studio", "studio.db")];
  const arg = process.argv[2];
  if (arg) return [path.resolve(arg)];
  const appData =
    process.platform === "win32"
      ? process.env.APPDATA
      : process.platform === "darwin"
        ? path.join(os.homedir(), "Library", "Application Support")
        : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  if (!appData) return [];
  const names = ["Reedance Studio", "reedance-studio"];
  return names.map((name) => path.join(appData, name, "studio", "studio.db"));
}

const file = candidates().find((c) => fs.existsSync(c));
if (!file) {
  console.error("studio.db not found. Tried:");
  for (const c of candidates()) console.error("  " + c);
  console.error("Pass the path explicitly: node scripts/reset-lexeme-registry.mjs <studio.db>");
  process.exit(1);
}

console.log(`database: ${file}`);
console.log("Close Studio before running this (its in-memory flush would overwrite the change).");

const SQL = await initSqlJs();
const db = new SQL.Database(fs.readFileSync(file));
const before = db.exec("SELECT count(*) FROM lexeme_registry");
const rows = Number(before[0]?.values?.[0]?.[0] ?? 0);
if (rows === 0) {
  console.log("lexeme_registry is already empty — nothing to do.");
  process.exit(0);
}

const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
fs.copyFileSync(file, backup);
db.run("DELETE FROM lexeme_registry");
const after = Number(db.exec("SELECT count(*) FROM lexeme_registry")[0].values[0][0]);
const bytes = Buffer.from(db.export());
const tmp = `${file}.tmp-${process.pid}`;
fs.writeFileSync(tmp, bytes);
if (process.platform === "win32" && fs.existsSync(file)) {
  try {
    fs.chmodSync(file, 0o666);
  } catch {}
}
fs.renameSync(tmp, file);

console.log(`deleted ${rows - after} row(s); lexeme_registry now has ${after}.`);
console.log(`backup:  ${backup}`);
console.log("Next export re-inserts each row from the reconciled content.");
