/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { APP_VERSION } from '../shared/defaults';
import { prepareBackupForImport, sanitizeBackupForExport } from '../shared/backup';
import { getDayBounds, toLocalDateKey, addDaysToDateKey } from '../shared/date';
import type { FocusStats, JsonBackup, LocalSearchResults } from '../shared/types';
import { runMigrations, seedDatabase, rebuildFts, SCHEMA_VERSION } from './schema';
import { buildFtsQuery } from '../shared/importers';

const DB_NAME = '/nook.sqlite3';
const KNOWN_TABLES = [
  'settings',
  'daily_goals',
  'task_lists',
  'tasks',
  'focus_sessions',
  'blocked_domains',
  'notes',
  'note_revisions',
  'countdowns',
  'tab_stashes',
  'tab_stash_items',
  'tab_groups',
  'tab_group_links',
  'quotes',
  'wallpapers',
  'metrics',
  'metric_history',
  'quick_links',
  'metric_sources',
];
const TABLE_CHILD_ORDER = [
  'metric_sources',
  'metric_history',
  'tab_group_links',
  'tab_groups',
  'tab_stash_items',
  'tab_stashes',
  'note_revisions',
  'notes',
  'blocked_domains',
  'focus_sessions',
  'daily_goals',
  'tasks',
  'task_lists',
  'quick_links',
  'wallpapers',
  'quotes',
  'countdowns',
  'metrics',
  'settings',
];

let sqlite3: any = null;
let db: any = null;
let sahPool: any = null;
let engine = 'uninitialized'; // 'opfs' | 'opfs-sahpool' | 'memory'
let journalMode = 'unknown';
let openError: string | null = null;

async function boot(): Promise<void> {
  sqlite3 = await (sqlite3InitModule as any)({
    print: () => {},
    printErr: (...args: unknown[]) => console.warn('[nook-sqlite]', ...args),
  });

  let opened = false;
  // 1. Preferred: SQLite's OPFS VFS. Uses createSyncAccessHandle() under the
  //    hood and keeps the real file at OPFS root: /nook.sqlite3.
  if (sqlite3.oo1?.OpfsDb) {
    try {
      db = new sqlite3.oo1.OpfsDb(DB_NAME, 'c');
      engine = 'opfs';
      opened = true;
    } catch (err) {
      console.warn('[nook-sqlite] OPFS VFS unavailable, trying SAH pool:', err);
      db = null;
    }
  }
  // 2. Broad-compatibility fallback: the sync access handle pool VFS.
  if (!opened) {
    try {
      sahPool = await sqlite3.installOpfsSAHPoolVfs({
        name: 'nook',
        directory: '/nook-db',
        initialCapacity: 8,
      });
      db = new sahPool.OpfsSAHPoolDb(DB_NAME);
      engine = 'opfs-sahpool';
      opened = true;
    } catch (err) {
      console.warn('[nook-sqlite] SAH pool VFS unavailable, using memory fallback:', err);
      db = null;
    }
  }
  // 3. Last resort (e.g. unsupported embedding context): in-memory DB.
  if (!opened) {
    db = new sqlite3.oo1.DB(':memory:');
    engine = 'memory';
  }

  db.exec('PRAGMA foreign_keys = ON;');
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
  } catch {
    /* not fatal */
  }
  try {
    const rows = db.exec({ sql: 'PRAGMA journal_mode = WAL;', rowMode: 'array', returnValue: 'resultRows' });
    journalMode = String(rows?.[0]?.[0] ?? 'unknown').toLowerCase();
  } catch (err) {
    console.warn('[nook-sqlite] WAL pragma rejected, continuing:', err);
    try {
      const rows = db.exec({ sql: 'PRAGMA journal_mode;', rowMode: 'array', returnValue: 'resultRows' });
      journalMode = String(rows?.[0]?.[0] ?? 'unknown').toLowerCase();
    } catch {
      journalMode = 'unknown';
    }
  }
  runMigrations(db, sqlite3);
  seedDatabase(db);
  openError = null;
}

const ready: Promise<void> = boot().catch((err) => {
  openError = String(err?.message ?? err);
  console.error('[nook-sqlite] boot failed', err);
});

function ensureDb() {
  if (!db) throw new Error(openError ?? 'Database is not ready');
}

/* ------------------------------------------------------------------ */
/* DB file helpers                                                     */
/* ------------------------------------------------------------------ */

function exportBytes(): Uint8Array<ArrayBuffer> {
  ensureDb();
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    /* WAL may not be active */
  }
  // The export helper lives on capi in the bundled WASM build (older builds exposed it at the top level).
  const exportFn = sqlite3.capi?.sqlite3_js_db_export ?? sqlite3.sqlite3_js_db_export;
  if (typeof exportFn !== 'function') throw new Error('SQLite database export is not available in this runtime.');
  const bytes = exportFn(db) as Uint8Array;
  // Copy into a plain ArrayBuffer so it can cross the worker boundary cleanly.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

/**
 * Chrome extension messaging only carries JSON-safe values, so raw database
 * bytes travel as base64 strings between the worker, the offscreen document,
 * the service worker and the page.
 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function isValidSqliteHeader(bytes: Uint8Array): boolean {
  const magic = 'SQLite format 3\u0000';
  if (bytes.byteLength < 512) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic.charCodeAt(i)) return false;
  }
  return true;
}

function closeDb() {
  if (db) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    db = null;
  }
}

async function openFresh(): Promise<void> {
  if (engine === 'opfs') {
    db = new sqlite3.oo1.OpfsDb(DB_NAME, 'c');
  } else if (engine === 'opfs-sahpool') {
    db = new sahPool.OpfsSAHPoolDb(DB_NAME);
  } else {
    db = new sqlite3.oo1.DB(':memory:');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
  } catch {
    /* ignore */
  }
  try {
    const rows = db.exec({ sql: 'PRAGMA journal_mode = WAL;', rowMode: 'array', returnValue: 'resultRows' });
    journalMode = String(rows?.[0]?.[0] ?? 'unknown').toLowerCase();
  } catch {
    /* ignore */
  }
}

async function importRawBytes(bytes: Uint8Array, backupBytes: Uint8Array): Promise<any> {
  if (!isValidSqliteHeader(bytes)) {
    throw new Error('That file is not a valid SQLite database.');
  }
  if (bytes.byteLength % 512 !== 0) {
    throw new Error('The SQLite file appears truncated or corrupt.');
  }

  // Try the import, validating Nook's schema afterwards. Roll back from the
  // in-memory snapshot if anything goes wrong.
  try {
    closeDb();
    if (engine === 'opfs') {
      await (sqlite3.oo1.OpfsDb as any).importDb(DB_NAME, bytes);
    } else if (engine === 'opfs-sahpool') {
      await sahPool.importDb(DB_NAME, bytes);
    } else {
      throw new Error('Raw SQLite import is not available with the in-memory fallback.');
    }
    await openFresh();
    validateNookSchema();
    runMigrations(db, sqlite3);
    rebuildFts(db);
    seedDatabase(db);
    const integrity = db.selectObjects('PRAGMA integrity_check') as Record<string, string>[];
    if (!(integrity.length === 1 && Object.values(integrity[0])[0] === 'ok')) {
      throw new Error('The imported database failed SQLite integrity checks.');
    }
    return { ok: true };
  } catch (err) {
    console.error('[nook-sqlite] import failed, restoring backup', err);
    try {
      closeDb();
      if (engine === 'opfs') {
        await (sqlite3.oo1.OpfsDb as any).importDb(DB_NAME, backupBytes);
      } else if (engine === 'opfs-sahpool') {
        await sahPool.importDb(DB_NAME, backupBytes);
      }
      await openFresh();
      runMigrations(db, sqlite3);
      seedDatabase(db);
    } catch (restoreErr) {
      console.error('[nook-sqlite] backup restore failed', restoreErr);
      openError = 'Database restore failed. Restart the extension.';
    }
    throw err;
  }
}

function validateNookSchema() {
  ensureDb();
  const tables = (db.selectObjects("SELECT name FROM sqlite_master WHERE type='table'") as { name: string }[]).map(
    (r) => r.name,
  );
  const required = ['settings', 'daily_goals', 'task_lists', 'tasks', 'notes', 'quotes', 'wallpapers'];
  const missing = required.filter((t) => !tables.includes(t));
  if (missing.length) {
    throw new Error(`This SQLite file is missing Nook tables: ${missing.join(', ')}.`);
  }
}

function tableColumns(table: string): string[] {
  const rows = db.selectObjects(`PRAGMA table_info("${table}")`) as { name: string }[];
  return rows.map((r) => r.name);
}

async function importJsonBackup(backup: JsonBackup): Promise<{ ok: true }> {
  ensureDb();
  // JSON exports intentionally omit the weather API key. When restoring on
  // the same device, carry the locally stored key over without reading it from
  // the backup file.
  let localWeatherApiKey = '';
  try {
    const row = db.selectObject("SELECT value_json FROM settings WHERE key='weather'") as { value_json?: string } | undefined;
    if (row?.value_json) {
      const localWeather = JSON.parse(row.value_json);
      if (localWeather && typeof localWeather.apiKey === 'string') localWeatherApiKey = localWeather.apiKey;
    }
  } catch {
    /* ignore malformed local settings */
  }
  const prepared = prepareBackupForImport(backup, localWeatherApiKey);
  for (const table of KNOWN_TABLES) {
    const rows = (prepared.tables as any)[table];
    if (rows !== undefined && !Array.isArray(rows)) {
      throw new Error(`Archive table "${table}" is not an array.`);
    }
  }

  db.transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const table of TABLE_CHILD_ORDER) {
      db.exec(`DELETE FROM "${table}"`);
    }
    for (const table of KNOWN_TABLES) {
      const rows = (prepared.tables as any)[table];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const cols = new Set(tableColumns(table));
      for (const rawRow of rows) {
        if (!rawRow || typeof rawRow !== 'object') continue;
        const keys = Object.keys(rawRow).filter((k) => cols.has(k));
        if (!keys.length) continue;
        const sql = `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys
          .map(() => '?')
          .join(', ')})`;
        const values = keys.map((k) => {
          const v = (rawRow as any)[k];
          return v === undefined ? null : v;
        });
        db.exec({ sql, bind: values });
      }
    }
    rebuildFts(db);
    ensureSeededFlag();
    validateNookSchema();
  });
  // Make sure system lists exist after an unusual (but valid) archive.
  seedDatabase(db);
  const fk = db.selectObjects('PRAGMA foreign_key_check');
  if (fk.length) {
    console.warn('[nook-sqlite] foreign key warnings after JSON import', fk);
  }
  return { ok: true };
}

function ensureSeededFlag() {
  const flag = db.selectObject("SELECT value_json FROM settings WHERE key='seeded'");
  if (!flag) {
    db.exec({
      sql: "INSERT INTO settings (key, value_json, updated_at) VALUES ('seeded', ?, ?)",
      bind: [JSON.stringify({ v1: true }), Date.now()],
    });
  }
}

async function exportJsonBackup(): Promise<JsonBackup> {
  ensureDb();
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of KNOWN_TABLES) {
    try {
      tables[table] = db.selectObjects(`SELECT * FROM "${table}"`) as Record<string, unknown>[];
    } catch {
      tables[table] = [];
    }
  }
  return sanitizeBackupForExport({
    format: 'nook-backup',
    version: 1,
    appVersion: APP_VERSION,
    exportedAt: Date.now(),
    tables,
  });
}

async function resetEverything(): Promise<{ ok: true }> {
  closeDb();
  if (engine === 'opfs') {
    try {
      const root = await navigator.storage.getDirectory();
      for (const name of ['nook.sqlite3', 'nook.sqlite3-wal', 'nook.sqlite3-shm', 'nook.sqlite3-journal']) {
        try {
          await root.removeEntry(name);
        } catch {
          /* file may not exist */
        }
      }
      await openFresh();
    } catch (err) {
      console.warn('[nook-sqlite] could not remove OPFS DB files, dropping tables instead', err);
      await openFresh();
      dropAllTables();
    }
  } else if (engine === 'opfs-sahpool') {
    try {
      await sahPool.wipeFiles();
    } catch (err) {
      console.warn('[nook-sqlite] wipeFiles failed', err);
    }
    await openFresh();
  } else {
    dropAllTables();
  }
  runMigrations(db, sqlite3);
  seedDatabase(db);
  return { ok: true };
}

function dropAllTables() {
  db.exec('PRAGMA foreign_keys = OFF;');
  const objects = db.selectObjects(
    "SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'",
  ) as { type: string; name: string }[];
  for (const obj of objects) {
    const kind = obj.type === 'trigger' ? 'TRIGGER' : obj.type === 'view' ? 'VIEW' : obj.type === 'table' ? 'TABLE' : null;
    if (kind) db.exec(`DROP ${kind} IF EXISTS "${obj.name.replace(/"/g, '""')}"`);
  }
  db.exec('PRAGMA user_version = 0;');
  db.exec('PRAGMA foreign_keys = ON;');
}

async function dbFileSize(): Promise<number> {
  if (engine === 'opfs') {
    try {
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle('nook.sqlite3');
      const file = await fh.getFile();
      return file.size;
    } catch {
      return exportBytes().byteLength;
    }
  }
  if (engine === 'opfs-sahpool') {
    try {
      return (sahPool.exportFile(DB_NAME) as Uint8Array).byteLength;
    } catch {
      return exportBytes().byteLength;
    }
  }
  return exportBytes().byteLength;
}

async function getStats() {
  ensureDb();
  const tables: { name: string; rows: number }[] = [];
  for (const table of KNOWN_TABLES) {
    try {
      tables.push({ name: table, rows: Number(db.selectValue(`SELECT COUNT(*) FROM "${table}"`) ?? 0) });
    } catch {
      tables.push({ name: table, rows: 0 });
    }
  }
  return {
    schemaVersion: Number(db.selectValue('PRAGMA user_version') ?? SCHEMA_VERSION),
    sqliteVersion: sqlite3.version?.libVersion ?? 'unknown',
    vfs: engine,
    journalMode,
    dbFileSize: await dbFileSize(),
    tables,
  };
}

function integrityCheck() {
  ensureDb();
  const rows = db.selectObjects('PRAGMA integrity_check') as Record<string, string>[];
  const messages = rows.map((r) => String(Object.values(r)[0] ?? ''));
  const fk = db.selectObjects('PRAGMA foreign_key_check') as Record<string, unknown>[];
  return {
    ok: messages.length === 1 && messages[0] === 'ok' && fk.length === 0,
    messages,
    foreignKeyIssues: fk.length,
  };
}

/* ------------------------------------------------------------------ */
/* Full-text search                                                    */
/* ------------------------------------------------------------------ */

function searchLocal(rawQuery: string): LocalSearchResults {
  ensureDb();
  const match = buildFtsQuery(rawQuery);
  if (!match) return { tasks: [], notes: [], stashes: [] };

  const tasks = db.selectObjects(
    `SELECT t.id AS id, t.title AS title, tl.name AS listName,
            snippet(tasks_fts, 0, '<mark>', '</mark>', '…', 12) AS snippet
     FROM tasks_fts
     JOIN tasks t ON t.id = tasks_fts.rowid
     LEFT JOIN task_lists tl ON tl.id = t.list_id
     WHERE tasks_fts MATCH ? AND t.is_completed = 0
     ORDER BY bm25(tasks_fts, 4.0, 1.0) LIMIT 5`,
    [match],
  ) as LocalSearchResults['tasks'];

  const notes = db.selectObjects(
    `SELECT n.id AS id, n.title AS title,
            snippet(notes_fts, 1, '<mark>', '</mark>', '…', 14) AS snippet
     FROM notes_fts
     JOIN notes n ON n.id = notes_fts.rowid
     WHERE notes_fts MATCH ?
     ORDER BY bm25(notes_fts, 4.0, 1.0), n.updated_at DESC LIMIT 5`,
    [match],
  ) as LocalSearchResults['notes'];

  const stashes = db.selectObjects(
    `SELECT i.id AS itemId, i.stash_id AS stashId, s.name AS stashName, i.title AS title, i.url AS url
     FROM stash_items_fts
     JOIN tab_stash_items i ON i.id = stash_items_fts.rowid
     JOIN tab_stashes s ON s.id = i.stash_id
     WHERE stash_items_fts MATCH ?
     ORDER BY bm25(stash_items_fts, 3.0, 1.5) LIMIT 5`,
    [match],
  ) as LocalSearchResults['stashes'];

  return { tasks, notes, stashes };
}

/* ------------------------------------------------------------------ */
/* Focus analytics — real SQLite aggregation queries                   */
/* ------------------------------------------------------------------ */

interface FocusStatsParams {
  now: number;
  rolloverHour: number;
}

function focusStats(params: FocusStatsParams): FocusStats {
  ensureDb();
  const now = params.now ?? Date.now();
  const rollover = params.rolloverHour ?? 0;
  const dateKey = (() => {
    const d = new Date(now);
    d.setHours(d.getHours() - rollover);
    return toLocalDateKey(d);
  })();
  const dayStart = getDayBounds(dateKey).start + rollover * 3600000;

  const todayStartDate = new Date(now);
  todayStartDate.setHours(rollover, 0, 0, 0);
  const weekStartDate = new Date(todayStartDate);
  const dow = (weekStartDate.getDay() + 6) % 7; // Monday = 0
  weekStartDate.setDate(weekStartDate.getDate() - dow);
  const monthStartDate = new Date(todayStartDate.getFullYear(), todayStartDate.getMonth(), 1, 0, 0, 0, 0);
  const weekStart = weekStartDate.getTime();
  const monthStart = monthStartDate.getTime();

  const sumRange = (from: number) =>
    Number(
      db.selectValue(
        "SELECT COALESCE(SUM(actual_seconds), 0) FROM focus_sessions WHERE status = 'completed' AND started_at >= ?",
        [from],
      ) ?? 0,
    );

  const todaySeconds = sumRange(dayStart);
  const weekSeconds = sumRange(weekStart);
  const monthSeconds = sumRange(monthStart);
  const totalSeconds = Number(
    db.selectValue("SELECT COALESCE(SUM(actual_seconds), 0) FROM focus_sessions WHERE status = 'completed'") ?? 0,
  );
  const pomodoros = Number(
    db.selectValue(
      "SELECT COUNT(*) FROM focus_sessions WHERE status = 'completed' AND mode = 'pomodoro'",
    ) ?? 0,
  );
  const sessions = Number(
    db.selectValue("SELECT COUNT(*) FROM focus_sessions WHERE status = 'completed'") ?? 0,
  );

  const dailyRows = db.selectObjects(
    `SELECT date(started_at / 1000, 'unixepoch', 'localtime') AS day,
            CAST(COALESCE(SUM(actual_seconds), 0) AS INTEGER) AS seconds,
            COUNT(*) AS sessions
     FROM focus_sessions
     WHERE status = 'completed'
     GROUP BY day
     ORDER BY day ASC`,
  ) as { day: string; seconds: number; sessions: number }[];

  const hourlyRows = db.selectObjects(
    `SELECT CAST(strftime('%w', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS dow,
            CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS hour,
            CAST(COALESCE(SUM(actual_seconds), 0) AS INTEGER) AS seconds
     FROM focus_sessions
     WHERE status = 'completed'
     GROUP BY dow, hour`,
  ) as { dow: number; hour: number; seconds: number }[];

  // Streaks from daily buckets.
  const daySet = new Set(dailyRows.filter((r) => r.seconds > 0).map((r) => r.day));
  const todayKey = toLocalDateKey(new Date(now));
  let currentStreak = 0;
  let cursor = daySet.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
  while (daySet.has(cursor)) {
    currentStreak++;
    cursor = addDaysToDateKey(cursor, -1);
  }
  let longestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  const sortedDays = Array.from(daySet).sort();
  for (const day of sortedDays) {
    if (prev && addDaysToDateKey(prev, 1) === day) run++;
    else run = 1;
    longestStreak = Math.max(longestStreak, run);
    prev = day;
  }

  return {
    todaySeconds,
    weekSeconds,
    monthSeconds,
    totalSeconds,
    pomodoros,
    sessions,
    currentStreak,
    longestStreak,
    daily: dailyRows,
    hourly: hourlyRows,
  };
}

/* ------------------------------------------------------------------ */
/* Message handling                                                    */
/* ------------------------------------------------------------------ */

async function handle(method: string, params: any): Promise<any> {
  await ready;
  if (openError && !db) throw new Error(openError);
  ensureDb();

  switch (method) {
    case 'ping':
      return { ok: true };
    case 'query': {
      const rows = db.selectObjects(params.sql, params.params ?? []);
      return rows;
    }
    case 'run': {
      db.exec({ sql: params.sql, bind: params.params ?? [] });
      return {
        changes: db.changes(),
        lastInsertRowid: Number(db.selectValue('SELECT last_insert_rowid()') ?? 0),
      };
    }
    case 'batch': {
      const results: { changes: number; lastInsertRowid: number }[] = [];
      db.transaction(() => {
        for (const op of params.operations as { sql: string; params?: unknown[] }[]) {
          db.exec({ sql: op.sql, bind: op.params ?? [] });
          results.push({
            changes: db.changes(),
            lastInsertRowid: Number(db.selectValue('SELECT last_insert_rowid()') ?? 0),
          });
        }
      });
      return results;
    }
    case 'exportDb': {
      return bytesToBase64(exportBytes());
    }
    case 'importDb': {
      let incoming: Uint8Array;
      if (typeof params?.bytesBase64 === 'string') incoming = base64ToBytes(params.bytesBase64);
      else if (typeof params?.bytes === 'string') incoming = base64ToBytes(params.bytes);
      else if (params?.bytes instanceof Uint8Array) incoming = params.bytes;
      else incoming = new Uint8Array(params?.bytes ?? []);
      const backup = exportBytes();
      await importRawBytes(incoming, backup);
      return { ok: true };
    }
    case 'exportJson':
      return exportJsonBackup();
    case 'importJson':
      return importJsonBackup(params.backup);
    case 'reset':
      return resetEverything();
    case 'stats':
      return getStats();
    case 'integrityCheck':
      return integrityCheck();
    case 'searchLocal':
      return searchLocal(String(params.query ?? ''));
    case 'focusStats':
      return focusStats(params);
    case 'rebuildFts':
      rebuildFts(db);
      return { ok: true };
    default:
      throw new Error(`Unknown database method: ${method}`);
  }
}

let queue: Promise<void> = Promise.resolve();
const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent) => {
  const req = event.data;
  if (!req || typeof req !== 'object' || req.kind !== 'db') return;
  queue = queue.then(async () => {
    try {
      const result = await handle(req.method, req.params ?? {});
      ctx.postMessage({ id: req.id, ok: true, result });
    } catch (err: any) {
      ctx.postMessage({ id: req.id, ok: false, error: String(err?.message ?? err) });
    }
  });
};

// Kick initialization as soon as the worker loads.
void ready;
