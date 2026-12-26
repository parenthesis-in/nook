import type { StateCreator } from 'zustand';
import { cloneDefaults, LIST_COLORS } from '../../shared/defaults';
import { parseQuotesText, parseTasksCsv } from '../../shared/importers';
import { TIMER_PAUSE_KEY } from '../../shared/timer';
import type { Quote, TaskList } from '../../shared/types';
import { clearAllAssets, ensureBundledWallpapersInOpfs, opfsUsage, wallpaperAssetUsage } from '../assets';
import { getAmbientEngine } from '../audio';
import { downloadBlob, downloadText, storageRemove } from '../platform';
import { blockerSync as blockerSyncRpc, db, dbCall, timerCommand } from '../rpc';
import { clearSnapshot, notifySync, persistNow } from './helpers';
import type { AppStore, WorkspaceSlice } from './types';

type WorkspaceSet = Parameters<StateCreator<AppStore, [], [], WorkspaceSlice>>[0];
type WorkspaceGet = Parameters<StateCreator<AppStore, [], [], WorkspaceSlice>>[1];

function fileStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Import/export, factory reset, and DB maintenance actions. */
export function createDataActions(
  set: WorkspaceSet,
  get: WorkspaceGet,
  afterRestore: () => Promise<void>,
): Pick<
  WorkspaceSlice,
  | 'exportJsonDownload'
  | 'exportSqliteDownload'
  | 'importJsonText'
  | 'importSqliteBytes'
  | 'importTasksCsv'
  | 'importQuotesText'
  | 'factoryReset'
  | 'refreshDbTools'
  | 'runIntegrityCheck'
  | 'rebuildSearchIndex'
> {
  return {
  /* ------------------------ backups / data ---------------------- */

  exportJsonDownload: async () => {
    try {
      const backup = await db.exportJson();
      downloadText(`nook-backup-${fileStamp()}.json`, JSON.stringify(backup, null, 2), 'application/json');
      await get().updateSetting('backup', { lastBackupAt: Date.now() });
      get().toast('JSON backup downloaded.', 'success');
    } catch (err: any) {
      get().toast(`Backup failed: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  exportSqliteDownload: async () => {
    try {
      const bytes = await db.exportDb();
      downloadBlob(`nook-${fileStamp()}.sqlite3`, new Blob([bytes], { type: 'application/vnd.sqlite3' }));
      await get().updateSetting('backup', { lastBackupAt: Date.now() });
      get().toast('Raw SQLite database downloaded.', 'success');
    } catch (err: any) {
      get().toast(`Export failed: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  importJsonText: async (text) => {
    let backup: any;
    try {
      backup = JSON.parse(text);
    } catch {
      get().toast('That file is not valid JSON.', 'danger');
      throw new Error('Invalid JSON');
    }
    if (!backup || backup.format !== 'nook-backup') {
      get().toast('That JSON file is not a Nook backup.', 'danger');
      throw new Error('Not a Nook backup');
    }
    try {
      await db.importJson(backup);
      await afterRestore();
      get().toast('Backup restored from JSON.', 'success');
    } catch (err: any) {
      get().toast(`Restore failed: ${String(err?.message ?? err)}`, 'danger');
      throw err;
    }
  },

  importSqliteBytes: async (bytes) => {
    try {
      await db.importDb(bytes);
      await afterRestore();
      get().toast('SQLite database restored. Custom wallpaper images aren’t stored inside the database file.', 'success');
    } catch (err: any) {
      get().toast(`Restore failed: ${String(err?.message ?? err)}`, 'danger');
      throw err;
    }
  },

  importTasksCsv: async (text) => {
    const parsed = parseTasksCsv(text);
    const errors = [...parsed.errors];
    if (!parsed.tasks.length) {
      return { added: 0, errors: errors.length ? errors : ['No tasks found in that CSV.'] };
    }
    const state = get();
    const lists: TaskList[] = [...state.lists];
    const today = lists.find((l) => l.is_system === 1 && l.name === 'Today');
    const inbox = lists.find((l) => l.is_system === 1 && l.name === 'Inbox');
    const defaultListId = inbox?.id ?? today?.id ?? lists[0]?.id ?? 0;
    const sortByList = new Map<number, number>();
    const maxSortFor = (listId: number) => {
      if (!sortByList.has(listId)) {
        let max = Math.max(-1, ...state.tasks.filter((t) => t.list_id === listId).map((t) => t.sort_order));
        sortByList.set(listId, max);
      }
      const next = sortByList.get(listId)! + 1;
      sortByList.set(listId, next);
      return next;
    };
    const ops: { sql: string; params?: unknown[] }[] = [];
    const now = Date.now();
    let added = 0;
    for (const row of parsed.tasks) {
      let listId = defaultListId;
      if (row.list) {
        const existing = lists.find((l) => l.name.toLowerCase() === row.list!.toLowerCase());
        if (existing) listId = existing.id;
        else {
          const color = LIST_COLORS[lists.length % LIST_COLORS.length];
          const sort = Math.max(-1, ...lists.map((l) => l.sort_order)) + 1;
          const res = await db.run(
            'INSERT INTO task_lists (name, color, is_system, sort_order, created_at) VALUES (?, ?, 0, ?, ?)',
            [row.list, color, sort, now],
          );
          const newList: TaskList = { id: res.lastInsertRowid, name: row.list, color, is_system: 0, sort_order: sort, created_at: now };
          lists.push(newList);
          listId = newList.id;
        }
      }
      if (!listId) {
        errors.push(`"${row.title}" skipped: no task list available.`);
        continue;
      }
      ops.push({
        sql: `INSERT INTO tasks (list_id, parent_task_id, title, notes, priority, due_date, recurrence_rule, is_completed, sort_order, created_at, completed_at)
              VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          listId,
          row.title,
          row.notes,
          row.priority,
          row.due_date,
          row.recurrence_rule,
          row.is_completed,
          maxSortFor(listId),
          now,
          row.is_completed ? now : null,
        ],
      });
      added++;
    }
    if (ops.length) await db.batch(ops);
    await get().refreshAll({});
    notifySync('tasks');
    return { added, errors };
  },

  importQuotesText: async (text) => {
    const items = parseQuotesText(text);
    if (!items.length) return 0;
    const now = Date.now();
    const ops = items.map((q) => ({
      sql: 'INSERT INTO quotes (type, text, author, is_custom, is_favorite, created_at) VALUES (?, ?, ?, 1, 0, ?)',
      params: [q.type, q.text, q.type === 'mantra' ? null : q.author, now],
    }));
    const results = await db.batch(ops);
    const added: Quote[] = items.map((q, i) => ({
      id: results[i]?.lastInsertRowid ?? 0,
      type: q.type,
      text: q.text,
      author: q.type === 'mantra' ? null : q.author,
      is_custom: 1,
      is_favorite: 0,
      created_at: now,
    }));
    set({ quotes: [...get().quotes, ...added] });
    await get().ensureQuote(false);
    persistNow(get);
    notifySync('quotes');
    return added.length;
  },

  factoryReset: async () => {
    try {
      await db.reset();
      await clearAllAssets();
      clearSnapshot();
      await get().resetSyncForFactoryReset();
      await storageRemove(TIMER_PAUSE_KEY).catch(() => {});
      getAmbientEngine().updateSettings(cloneDefaults().sound);
      set({
        notes: [],
        activeNoteId: null,
        noteRevisions: [],
        modal: null,
        modalTab: null,
        paletteOpen: false,
        focusOverlay: false,
        displayQuote: null,
        displayMantra: null,
        quoteDayKey: '',
        dbStats: null,
        integrity: null,
        storageInfo: null,
        tasks: [],
        goal: null,
        timer: null,
        focusStats: null,
        weatherError: null,
      });
      await get().refreshAll({ firstLoad: true, rotate: false });
      await get().ensureQuote(true);
      const timer = await timerCommand('reset').catch(() => null);
      if (timer) set({ timer });
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* ignore */
      }
      await get().refreshFocusStats();
      await get().refreshDbTools();
      notifySync('reset');
      get().toast('Nook has been reset to a clean slate.', 'success');
      // Re-run rotation/asset housekeeping for the fresh install.
      setTimeout(() => {
        void ensureBundledWallpapersInOpfs();
      }, 800);
    } catch (err: any) {
      get().toast(`Reset failed: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  refreshDbTools: async () => {
    try {
      const [stats, usage, assets] = await Promise.all([db.stats(), opfsUsage(), wallpaperAssetUsage()]);
      set({
        dbStats: stats,
        storageInfo: {
          usage: usage.usage,
          quota: usage.quota,
          assetCount: assets.count,
          assetBytes: assets.bytes,
        },
      });
    } catch (err) {
      console.warn('[nook] db tools failed', err);
    }
  },

  runIntegrityCheck: async () => {
    try {
      const res = await db.integrityCheck();
      set({ integrity: res });
      if (res.ok) get().toast('Integrity check passed — your database is healthy.', 'success');
      else get().toast('Integrity check found issues. Restore from a backup if problems persist.', 'danger');
    } catch (err: any) {
      get().toast(`Integrity check failed: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  rebuildSearchIndex: async () => {
    try {
      await dbCall('rebuildFts');
      get().toast('Full-text search index rebuilt.', 'success');
    } catch (err: any) {
      get().toast(`Could not rebuild index: ${String(err?.message ?? err)}`, 'danger');
    }
  },
  };
}
