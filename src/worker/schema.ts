import { STARTER_QUOTES, STARTER_WALLPAPERS } from '../shared/defaults';

export const SCHEMA_VERSION = 1;

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  is_completed INTEGER NOT NULL DEFAULT 0,
  linked_task_id INTEGER,
  completed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT,
  is_system INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES task_lists(id) ON DELETE CASCADE,
  parent_task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  recurrence_rule TEXT,
  is_completed INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_tasks_list ON tasks(list_id);
CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks(is_completed);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL,
  planned_seconds INTEGER NOT NULL,
  actual_seconds INTEGER NOT NULL,
  status TEXT NOT NULL,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_focus_started ON focus_sessions(started_at);

CREATE TABLE IF NOT EXISTS blocked_domains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain TEXT NOT NULL UNIQUE,
  rule_id INTEGER NOT NULL UNIQUE,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  block_mode TEXT NOT NULL DEFAULT 'focus_only',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body_md TEXT NOT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS note_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body_md TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_note_revisions_note ON note_revisions(note_id, created_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  title, body_md, content='notes', content_rowid='id', tokenize='porter unicode61'
);
CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid, title, body_md) VALUES (new.id, new.title, new.body_md);
END;
CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body_md) VALUES('delete', old.id, old.title, old.body_md);
END;
CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, body_md) VALUES('delete', old.id, old.title, old.body_md);
  INSERT INTO notes_fts(rowid, title, body_md) VALUES (new.id, new.title, new.body_md);
END;

CREATE TABLE IF NOT EXISTS countdowns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  target_at INTEGER NOT NULL,
  display_mode TEXT NOT NULL DEFAULT 'days',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tab_stashes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tab_stash_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stash_id INTEGER NOT NULL REFERENCES tab_stashes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  favicon_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_stash_items_stash ON tab_stash_items(stash_id);

CREATE VIRTUAL TABLE IF NOT EXISTS stash_items_fts USING fts5(
  title, url, content='tab_stash_items', content_rowid='id', tokenize='unicode61'
);
CREATE TRIGGER IF NOT EXISTS stash_items_ai AFTER INSERT ON tab_stash_items BEGIN
  INSERT INTO stash_items_fts(rowid, title, url) VALUES (new.id, new.title, new.url);
END;
CREATE TRIGGER IF NOT EXISTS stash_items_ad AFTER DELETE ON tab_stash_items BEGIN
  INSERT INTO stash_items_fts(stash_items_fts, rowid, title, url) VALUES('delete', old.id, old.title, old.url);
END;
CREATE TRIGGER IF NOT EXISTS stash_items_au AFTER UPDATE ON tab_stash_items BEGIN
  INSERT INTO stash_items_fts(stash_items_fts, rowid, title, url) VALUES('delete', old.id, old.title, old.url);
  INSERT INTO stash_items_fts(rowid, title, url) VALUES (new.id, new.title, new.url);
END;

CREATE TABLE IF NOT EXISTS tab_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tab_group_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL REFERENCES tab_groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_group_links_group ON tab_group_links(group_id);

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  author TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS wallpapers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  opfs_path TEXT NOT NULL UNIQUE,
  is_custom INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  current_value REAL NOT NULL,
  unit TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS metric_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  metric_id INTEGER NOT NULL REFERENCES metrics(id) ON DELETE CASCADE,
  value REAL NOT NULL,
  recorded_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_metric_history_metric ON metric_history(metric_id, recorded_at);

CREATE TABLE IF NOT EXISTS quick_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  icon TEXT,
  folder TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS metric_sources (
  metric_id INTEGER PRIMARY KEY REFERENCES metrics(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  value_path TEXT,
  interval_minutes INTEGER NOT NULL DEFAULT 15,
  is_enabled INTEGER NOT NULL DEFAULT 1,
  last_polled_at INTEGER,
  last_error TEXT
);

CREATE VIRTUAL TABLE IF NOT EXISTS tasks_fts USING fts5(
  title, notes, content='tasks', content_rowid='id', tokenize='porter unicode61'
);
CREATE TRIGGER IF NOT EXISTS tasks_ai AFTER INSERT ON tasks BEGIN
  INSERT INTO tasks_fts(rowid, title, notes) VALUES (new.id, new.title, new.notes);
END;
CREATE TRIGGER IF NOT EXISTS tasks_ad AFTER DELETE ON tasks BEGIN
  INSERT INTO tasks_fts(tasks_fts, rowid, title, notes) VALUES('delete', old.id, old.title, old.notes);
END;
CREATE TRIGGER IF NOT EXISTS tasks_au AFTER UPDATE OF title, notes ON tasks BEGIN
  INSERT INTO tasks_fts(tasks_fts, rowid, title, notes) VALUES('delete', old.id, old.title, old.notes);
  INSERT INTO tasks_fts(rowid, title, notes) VALUES (new.id, new.title, new.notes);
END;
`;

type Db = any;
type Sqlite3 = any;

function getUserVersion(db: Db): number {
  return Number(db.selectValue('PRAGMA user_version') ?? 0);
}

export function runMigrations(db: Db, sqlite3: Sqlite3): { from: number; to: number } {
  void sqlite3;
  const from = getUserVersion(db);
  if (from < 1) {
    db.exec('BEGIN');
    try {
      db.exec(SCHEMA_V1);
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  // Future migrations append here, each guarded by `if (version < N)`.
  return { from, to: SCHEMA_VERSION };
}

export function rebuildFts(db: Db): void {
  for (const [fts, content] of [
    ['notes_fts', 'notes'],
    ['tasks_fts', 'tasks'],
    ['stash_items_fts', 'tab_stash_items'],
  ] as const) {
    try {
      db.exec(`INSERT INTO ${fts}(${fts}) VALUES('rebuild')`);
    } catch (err) {
      console.warn(`[nook-db] could not rebuild ${fts} (${content})`, err);
    }
  }
}

export function seedDatabase(db: Db): void {
  const now = Date.now();
  const seededRaw = db.selectObject('SELECT value_json FROM settings WHERE key = ?', ['seeded']) as
    | { value_json: string }
    | undefined;
  let seeded: { v1?: boolean } = {};
  try {
    seeded = seededRaw ? JSON.parse(seededRaw.value_json) : {};
  } catch {
    seeded = {};
  }

  const listCount = Number(db.selectValue('SELECT COUNT(*) FROM task_lists') ?? 0);
  if (listCount === 0) {
    const insertList = db.prepare('INSERT INTO task_lists (name, color, is_system, sort_order, created_at) VALUES (?, ?, 1, ?, ?)');
    try {
      insertList.bind(['Inbox', '#9db4c8', 0, now]).stepReset();
      insertList.bind(['Today', '#e7a76c', 1, now]).stepReset();
      insertList.bind(['Done', '#9db38f', 2, now]).stepReset();
    } finally {
      insertList.finalize();
    }
  }

  if (!seeded.v1) {
    const quoteCount = Number(db.selectValue('SELECT COUNT(*) FROM quotes') ?? 0);
    if (quoteCount === 0) {
      db.transaction(() => {
        const stmt = db.prepare(
          'INSERT INTO quotes (type, text, author, is_custom, is_favorite, created_at) VALUES (?, ?, ?, 0, ?, ?)',
        );
        try {
          for (const q of STARTER_QUOTES) {
            stmt.bind([q.type, q.text, q.author, q.favorite ? 1 : 0, now]).stepReset();
          }
        } finally {
          stmt.finalize();
        }
      });
    }

    const wallpaperCount = Number(db.selectValue('SELECT COUNT(*) FROM wallpapers') ?? 0);
    if (wallpaperCount === 0) {
      db.transaction(() => {
        const stmt = db.prepare(
          'INSERT INTO wallpapers (title, opfs_path, is_custom, is_favorite, is_hidden, created_at) VALUES (?, ?, 0, ?, 0, ?)',
        );
        try {
          for (const w of STARTER_WALLPAPERS) {
            stmt.bind([w.title, w.opfsPath, w.favorite ? 1 : 0, now]).stepReset();
          }
        } finally {
          stmt.finalize();
        }
      });
    }

    // Make sure a wallpaper is active on first run.
    const wpRaw = db.selectObject('SELECT value_json FROM settings WHERE key = ?', ['wallpaper']) as
      | { value_json: string }
      | undefined;
    let wp: any = null;
    try {
      wp = wpRaw ? JSON.parse(wpRaw.value_json) : null;
    } catch {
      wp = null;
    }
    if (!wp || !wp.activeId) {
      const first =
        (db.selectObject('SELECT id FROM wallpapers ORDER BY is_favorite DESC, id ASC LIMIT 1') as { id: number } | undefined) ??
        null;
      const merged = { ...(wp ?? {}), activeId: first?.id ?? null };
      db.exec({
        sql: `INSERT INTO settings (key, value_json, updated_at) VALUES ('wallpaper', ?, ?)
              ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        bind: [JSON.stringify(merged), now],
      });
    }

    db.exec({
      sql: `INSERT INTO settings (key, value_json, updated_at) VALUES ('seeded', ?, ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      bind: [JSON.stringify({ v1: true }), now],
    });
  }
}
