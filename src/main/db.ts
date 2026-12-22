import fs from "node:fs";
import path from "node:path";
import initSqlJs, { Database, SqlValue } from "sql.js";
import { migrateReeviewDoc, migrateSongContent } from "./contentMigration";
import { dbFile, ensureDirs, studioRoot, writeFileAtomic } from "./paths";
import { hashJson } from "./util";

/**
 * Local SQLite store for the studio (library, versions, stats, audit trail).
 *
 * `sql.js` is used instead of a native module so the packaged app needs no
 * post-install rebuild step; the database is still real SQLite with
 * parameterized SQL, foreign keys, UNIQUE constraints and versioned
 * migrations. The single file is flushed atomically after each transaction.
 */
let db: Database | null = null;
let dirty = false;
let flushTimer: NodeJS.Timeout | null = null;

/**
 * A migration is SQL, or a function for steps SQLite cannot express
 * idempotently (ADD COLUMN has no IF NOT EXISTS). Every step must be safe to
 * run again on a database that already has it.
 */
type Migration = string | ((database: Database) => void);

/** ADD COLUMN only when the column is missing (re-run safe). */
function addColumns(table: string, columns: readonly [name: string, type: string][]): (database: Database) => void {
  return (database) => {
    const existing = new Set((database.exec(`PRAGMA table_info(${table});`)[0]?.values ?? []).map((row) => String(row[1])));
    for (const [name, type] of columns) {
      if (!existing.has(name)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type};`);
    }
  };
}

const MIGRATIONS: Migration[] = [
  /* v1 */ `
  CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE songs(
    song_id TEXT PRIMARY KEY,
    target_language TEXT NOT NULL CHECK(target_language IN ('en','es','ko','tr')),
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE projects(
    project_id TEXT PRIMARY KEY,
    song_id TEXT NOT NULL REFERENCES songs(song_id),
    raw_json_path TEXT NOT NULL,
    raw_sha256 TEXT NOT NULL,
    draft_json TEXT NOT NULL,
    content_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    state TEXT NOT NULL,
    rights_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    approved_at TEXT,
    approved_by TEXT
  );

  CREATE TABLE project_media(
    project_id TEXT PRIMARY KEY REFERENCES projects(project_id) ON DELETE CASCADE,
    audio_copy_path TEXT NOT NULL,
    audio_source_name TEXT NOT NULL,
    audio_sha256 TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    extension TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    bytes INTEGER NOT NULL,
    cover_copy_path TEXT,
    cover_sha256 TEXT,
    cover_mime_type TEXT,
    cover_extension TEXT,
    cover_bytes INTEGER,
    imported_at TEXT NOT NULL
  );

  CREATE TABLE lyric_marks(
    project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    line_id TEXT NOT NULL,
    start_ms INTEGER,
    end_ms INTEGER,
    reviewed_audio_sha TEXT,
    reviewed_line_sha TEXT,
    PRIMARY KEY(project_id, line_id)
  );

  CREATE TABLE revisions(
    revision_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    song_id TEXT NOT NULL,
    snapshot_path TEXT NOT NULL,
    snapshot_sha256 TEXT NOT NULL,
    media_sha256 TEXT,
    timeline_sha256 TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    status TEXT NOT NULL,
    imported_at TEXT NOT NULL,
    approved_at TEXT,
    approver TEXT,
    rights_checklist_ref TEXT
  );

  CREATE TABLE exports(
    export_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(project_id),
    revision_id TEXT,
    song_id TEXT NOT NULL REFERENCES songs(song_id),
    version_code INTEGER NOT NULL,
    display_version TEXT NOT NULL,
    pack_path TEXT NOT NULL,
    pack_sha256 TEXT NOT NULL,
    pack_size INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    encryption_key_id TEXT NOT NULL,
    exported_at TEXT NOT NULL,
    file_state TEXT NOT NULL DEFAULT 'present',
    UNIQUE(song_id, version_code)
  );

  CREATE TABLE publications(
    export_id TEXT PRIMARY KEY REFERENCES exports(export_id),
    pack_url TEXT NOT NULL,
    remote_pack_sha256 TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    published_at TEXT NOT NULL
  );

  CREATE TABLE export_lexemes(
    export_id TEXT NOT NULL REFERENCES exports(export_id),
    lexeme_id TEXT NOT NULL,
    normalized_key TEXT NOT NULL,
    lemma TEXT NOT NULL,
    target_language TEXT NOT NULL,
    PRIMARY KEY(export_id, lexeme_id)
  );

  CREATE TABLE export_counts(
    export_id TEXT PRIMARY KEY REFERENCES exports(export_id),
    sentence_count INTEGER NOT NULL,
    grammar_count INTEGER NOT NULL,
    lyric_line_count INTEGER NOT NULL,
    idiom_count INTEGER NOT NULL,
    question_count INTEGER NOT NULL,
    vocab_table_count INTEGER NOT NULL
  );

  CREATE TABLE lexeme_registry(
    target_language TEXT NOT NULL,
    lexeme_id TEXT NOT NULL,
    normalized_key TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(target_language, lexeme_id)
  );

  CREATE TABLE audit_events(
    event_id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    actor TEXT NOT NULL,
    at TEXT NOT NULL,
    detail TEXT NOT NULL
  );

  CREATE TABLE settings(
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX idx_projects_song ON projects(song_id);
  CREATE INDEX idx_exports_song ON exports(song_id, version_code DESC);
  CREATE INDEX idx_lexemes_lang_key ON export_lexemes(target_language, normalized_key);
  CREATE INDEX idx_audit_entity ON audit_events(entity_id, at DESC);
  `,

  /* v2 — Turkish support (studio extension) on databases created by v1. */
  `
  CREATE TABLE songs_next(
    song_id TEXT PRIMARY KEY,
    target_language TEXT NOT NULL CHECK(target_language IN ('en','es','ko','tr')),
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  INSERT INTO songs_next(song_id, target_language, title, artist, created_at)
    SELECT song_id, target_language, title, artist, created_at FROM songs;
  DROP TABLE songs;
  ALTER TABLE songs_next RENAME TO songs;
  `,

  /* v3 — story narration audio on databases created before v3. */
  `
  ALTER TABLE project_media ADD COLUMN story_audio_copy_path TEXT;
  ALTER TABLE project_media ADD COLUMN story_audio_sha256 TEXT;
  ALTER TABLE project_media ADD COLUMN story_audio_mime_type TEXT;
  ALTER TABLE project_media ADD COLUMN story_audio_extension TEXT;
  ALTER TABLE project_media ADD COLUMN story_audio_duration_ms INTEGER;
  ALTER TABLE project_media ADD COLUMN story_audio_bytes INTEGER;
  `,

  /* v4 — story narration sync (1.0.15): one timing per story line, valid for one story audio. */
  `
  CREATE TABLE story_marks(
    project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    line_id TEXT NOT NULL,
    start_ms INTEGER,
    end_ms INTEGER,
    audio_sha TEXT,
    PRIMARY KEY(project_id, line_id)
  );
  `,

  /* v5 — German, French and Russian (1.0.17): widen the songs language CHECK. */
  `
  CREATE TABLE songs_next(
    song_id TEXT PRIMARY KEY,
    target_language TEXT NOT NULL CHECK(target_language IN ('en','es','ko','tr','de','fr','ru')),
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  INSERT INTO songs_next(song_id, target_language, title, artist, created_at)
    SELECT song_id, target_language, title, artist, created_at FROM songs;
  DROP TABLE songs;
  ALTER TABLE songs_next RENAME TO songs;
  `,

  /* v6 — sync preservation (1.0.27): timings of lines/turns/story lines that
     disappear are parked per audio instead of deleted, and come back when the
     same line (same id or same text) returns. */
  `
  CREATE TABLE IF NOT EXISTS parked_marks(
    project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    track TEXT NOT NULL CHECK(track IN ('lyric','story')),
    audio_sha TEXT NOT NULL,
    line_id TEXT NOT NULL,
    text_key TEXT NOT NULL,
    start_ms INTEGER,
    end_ms INTEGER,
    parked_at TEXT NOT NULL,
    PRIMARY KEY(project_id, track, audio_sha, line_id)
  );
  `,
  /* v7 — simple file names for the download host (1.0.35): the operator picks
     one name per content id (e.g. 01.rdpack); every export also writes the
     newest pack under that name next to the immutable versioned archive file.
     host_copies tracks the copy so rescans know it and stale copies can be
     removed safely when the name changes. */
  `
  CREATE TABLE IF NOT EXISTS host_names(
    song_id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS host_copies(
    song_id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    version_code INTEGER NOT NULL,
    export_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  /* v8 — synced lyrics next to the draft (1.0.40): every lyric timing knows
     where it came from ('manual' / NULL = the operator, 'imported' = a
     lyrics[].sync of a draft, 'whisper' = the automatic sync) and, for imported and
     automatic timings, how sure the source was. Existing rows stay NULL
     (= made by hand); parked timings keep both so they return labelled. */
  (database) => {
    addColumns("lyric_marks", [["source", "TEXT"], ["confidence", "REAL"]])(database);
    addColumns("parked_marks", [["source", "TEXT"], ["confidence", "REAL"]])(database);
  },
  /* v9 — access tier (1.0.59): free / premium per content id (song, ReeTalk
     dialogue or ReeView film), chosen at the final export and written into the
     pack (src/shared/access.ts). Every export remembers the tier it carried
     (access_embedded is always 1 since 1.0.62: every pack carries its tier). */
  (database) => {
    database.exec(`CREATE TABLE IF NOT EXISTS content_access(
      content_id TEXT PRIMARY KEY,
      tier TEXT NOT NULL CHECK(tier IN ('free','premium')),
      updated_at TEXT NOT NULL
    );`);
    addColumns("exports", [["access_tier", "TEXT"], ["access_embedded", "INTEGER"]])(database);
  },
  /* v10 — no manifests and no signatures (1.0.73): packs carry their version
     inside, so the manifest and signing columns of databases made before 1.0.73
     go; a publication records the hosted pack link. From 1.0.73 on an export's
     payload_json is its catalog record (catalog.json). */
  (database) => {
    const columns = (table: string): Set<string> =>
      new Set((database.exec(`PRAGMA table_info(${table});`)[0]?.values ?? []).map((row) => String(row[1])));
    const exportsHas = columns("exports");
    for (const name of ["manifest_path", "manifest_sha256", "signature_key_id", "used_test_keys"]) {
      if (exportsHas.has(name)) database.exec(`ALTER TABLE exports DROP COLUMN ${name};`);
    }
    const publicationsHas = columns("publications");
    if (publicationsHas.has("remote_manifest_sha256")) database.exec("ALTER TABLE publications DROP COLUMN remote_manifest_sha256;");
    if (publicationsHas.has("manifest_url")) database.exec("ALTER TABLE publications RENAME COLUMN manifest_url TO pack_url;");
  },
  /* v11 — sentences & expressions, grammar, notes (1.0.74): idioms are one
     kind of sentence item (a song's `idioms` join `sentences`, ReeTalk
     `phrases` become `sentences`, a ReeView card's `idioms` join its
     `sentences`), and `notes` is the new list of learner notes that are not
     grammar (the old internal notes string becomes `authorNotes`). Stored
     projects and ReeView film files move once (src/main/contentMigration.ts);
     export counts keep notes instead of idioms. */
  (database) => {
    const rows = database.exec("SELECT project_id, draft_json, content_json FROM projects;")[0]?.values ?? [];
    for (const [projectId, draftJson, contentJson] of rows) {
      const draft = JSON.parse(String(draftJson)) as Record<string, unknown>;
      const content = JSON.parse(String(contentJson)) as Record<string, unknown>;
      const draftChanged = migrateSongContent(draft);
      const contentChanged = migrateSongContent(content);
      if (!draftChanged && !contentChanged) continue;
      database.run("UPDATE projects SET draft_json = ?, content_json = ?, content_hash = ? WHERE project_id = ?", [
        JSON.stringify(draft),
        JSON.stringify(content),
        hashJson(content),
        String(projectId),
      ]);
    }
    const counts = new Set((database.exec("PRAGMA table_info(export_counts);")[0]?.values ?? []).map((row) => String(row[1])));
    if (counts.has("idiom_count")) {
      database.exec("UPDATE export_counts SET sentence_count = sentence_count + idiom_count;");
      database.exec("ALTER TABLE export_counts RENAME COLUMN idiom_count TO note_count;");
      database.exec("UPDATE export_counts SET note_count = 0;");
    }
    const filmDir = path.join(studioRoot(), "reeview", "projects");
    if (fs.existsSync(filmDir)) {
      for (const name of fs.readdirSync(filmDir)) {
        if (!name.endsWith(".json")) continue;
        const file = path.join(filmDir, name);
        try {
          const doc = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
          if (migrateReeviewDoc(doc)) writeFileAtomic(file, JSON.stringify(doc, null, 2));
        } catch {
          /* a damaged film file stays as it is; the library already skips it */
        }
      }
    }
  },
  /* v12 — teaching languages (1.0.75): one translated content file per
     language, stored beside the project so the base content, its hash and
     the approval flow never see it. The pack entry is `lang-<language>.json`. */
  `CREATE TABLE IF NOT EXISTS project_languages(
    project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
    language TEXT NOT NULL,
    content_json TEXT NOT NULL,
    content_sha256 TEXT NOT NULL,
    source_name TEXT,
    base_hash_at_add TEXT NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY(project_id, language)
  );`,
  /* v13 — lexeme registry regeneration (1.0.79): rows written by exports of
     pre-reconciliation content (e.g. "en:ending" -> "endings") still sit in
     the pure-cache `lexeme_registry` and block every new export with
     "lexemeId ... already points to ...; keep lexeme ids stable". Nothing
     else reads the table and each export re-inserts the rows it needs, so
     wipe it once here; rows regenerate from the reconciled catalog. */
  `DELETE FROM lexeme_registry;`,
];

export async function openDatabase(): Promise<void> {
  ensureDirs();
  const SQL = await initSqlJs({
    // The packaged app keeps the wasm beside the bundle; tests point at the
    // copy inside node_modules with REEDANCE_SQL_WASM_DIR.
    locateFile: (file) => path.join(process.env.REEDANCE_SQL_WASM_DIR ?? __dirname, file),
  });
  const file = dbFile();
  if (fs.existsSync(file)) {
    db = new SQL.Database(fs.readFileSync(file));
  } else {
    db = new SQL.Database();
  }
  db.run("PRAGMA foreign_keys = ON;");
  migrate();
  flushNow();
}

function migrate(): void {
  const database = requireDb();
  const current = (database.exec("PRAGMA user_version;")[0]?.values[0]?.[0] as number) ?? 0;
  // Table rebuilds (the v2 language CHECK) need the parent table to be
  // droppable; `PRAGMA foreign_keys` is a no-op inside a transaction, so it is
  // toggled around the whole migration run and restored afterwards.
  database.exec("PRAGMA foreign_keys = OFF;");
  try {
    for (let version = current; version < MIGRATIONS.length; version += 1) {
      database.exec("BEGIN;");
      try {
        const step = MIGRATIONS[version];
        if (typeof step === "string") database.exec(step);
        else step(database);
        database.exec(`PRAGMA user_version = ${version + 1};`);
        database.exec("COMMIT;");
      } catch (error) {
        database.exec("ROLLBACK;");
        throw error;
      }
    }
  } finally {
    database.exec("PRAGMA foreign_keys = ON;");
  }
  if (current < MIGRATIONS.length) {
    database.run("INSERT OR REPLACE INTO meta(key, value) VALUES ('schema_version', ?)", [
      String(MIGRATIONS.length),
    ]);
  }
}

function requireDb(): Database {
  if (!db) throw new Error("database is not open");
  return db;
}

export function markDirty(): void {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      flushNow();
    } catch (error) {
      console.error("failed to flush database", error);
    }
  }, 250);
}

/** Force the in-memory database to disk (called before exports and at quit). */
export function flushNow(): void {
  if (!db) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const bytes = Buffer.from(db.export());
  writeFileAtomic(dbFile(), bytes, 0o600);
  dirty = false;
}

export function closeDatabase(): void {
  if (!db) return;
  flushNow();
  db.close();
  db = null;
}

export function isDirty(): boolean {
  return dirty;
}

type Params = SqlValue[] | Record<string, SqlValue>;

export function all<T = Record<string, unknown>>(sql: string, params: Params = []): T[] {
  const stmt = requireDb().prepare(sql);
  try {
    if (Array.isArray(params)) stmt.bind(params);
    else stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    return rows;
  } finally {
    stmt.free();
  }
}

export function get<T = Record<string, unknown>>(sql: string, params: Params = []): T | undefined {
  return all<T>(sql, params)[0];
}

export function scalar<T extends SqlValue = SqlValue>(sql: string, params: Params = []): T | undefined {
  const row = get<Record<string, SqlValue>>(sql, params);
  if (!row) return undefined;
  const values = Object.values(row);
  return values[0] as T;
}

export function run(sql: string, params: Params = []): void {
  requireDb().run(sql, params as SqlValue[] | Record<string, SqlValue>);
  markDirty();
}

/** Run `fn` inside a SQLite transaction; flushes to disk on commit. */
export function transaction<T>(fn: () => T): T {
  const database = requireDb();
  database.exec("BEGIN;");
  try {
    const result = fn();
    database.exec("COMMIT;");
    markDirty();
    return result;
  } catch (error) {
    try {
      database.exec("ROLLBACK;");
    } catch {
      /* ignore rollback failure */
    }
    throw error;
  }
}

export function getSetting(key: string): string | undefined {
  return scalar<string>("SELECT value FROM settings WHERE key = ?", [key]) ?? undefined;
}

export function setSetting(key: string, value: string): void {
  run("INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [
    key,
    value,
  ]);
}

export function audit(entityId: string, kind: string, actor: string, detail: unknown): void {
  run("INSERT INTO audit_events(event_id, entity_id, kind, actor, at, detail) VALUES (?, ?, ?, ?, ?, ?)", [
    `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    entityId,
    kind,
    actor,
    new Date().toISOString(),
    typeof detail === "string" ? detail : JSON.stringify(detail),
  ]);
}

export function auditTrail(entityId: string, limit = 100) {
  return all<{ event_id: string; kind: string; actor: string; at: string; detail: string }>(
    "SELECT event_id, kind, actor, at, detail FROM audit_events WHERE entity_id = ? ORDER BY at DESC LIMIT ?",
    [entityId, limit],
  );
}
