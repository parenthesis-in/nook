import type { StateCreator } from 'zustand';
import { cloneDefaults, DEFAULT_SETTINGS, GROUP_COLORS, LIST_COLORS } from '../../shared/defaults';
import { toLocalDateKey } from '../../shared/date';
import { parseQuotesText, parseTasksCsv } from '../../shared/importers';
import { TIMER_PAUSE_KEY } from '../../shared/timer';
import type {
  Metric,
  MetricHistory,
  MetricSource,
  QuickLink,
  Quote,
  TabGroup,
  TabGroupLink,
  TabStash,
  TabStashItem,
  Task,
  TaskList,
} from '../../shared/types';
import { clearAllAssets, opfsUsage, wallpaperAssetUsage } from '../assets';
import { getAmbientEngine } from '../audio';
import {
  downloadBlob,
  downloadText,
  isExtension,
  normalizeUrlInput,
  originPatternForUrl,
  prettyHost,
  requestHostPermission,
  storageRemove,
} from '../platform';
import {
  blockerSync as blockerSyncRpc,
  db,
  dbCall,
  metricsPoll,
  timerCommand,
} from '../rpc';
import {
  clearSnapshot,
  notifySync,
  persistNow,
  schedulePersist,
} from './helpers';
import type { AppStore, WorkspaceSlice } from './types';

function sortQuickLinks(list: QuickLink[]): QuickLink[] {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
}

function fileStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

async function openManyUrls(urls: string[]): Promise<number> {
  const clean = Array.from(new Set(urls.filter((u) => /^https?:\/\//i.test(u)))).slice(0, 30);
  if (!clean.length) return 0;
  if (isExtension && chrome.windows?.create) {
    await chrome.windows.create({ url: clean, focused: true });
    return clean.length;
  }
  for (const u of clean) {
    window.open(u, '_blank', 'noopener,noreferrer');
  }
  return clean.length;
}

export const createWorkspaceSlice: StateCreator<AppStore, [], [], WorkspaceSlice> = (set, get) => {
  const afterRestore = async (): Promise<void> => {
    await get().refreshAll({ firstLoad: false });
    await get().ensureQuote(true);
    const state = get();
    const active = state.activeNoteId != null ? state.notes.find((n) => n.id === state.activeNoteId) ?? null : null;
    if (!active) await get().setActiveNote(state.notes[0]?.id ?? null);
    else await get().loadRevisions(active.id);
    await get().updateSetting('backup', { lastRestoreAt: Date.now() });
    await get().timerSyncConfig();
    try {
      const status = await blockerSyncRpc();
      set({ blockStatus: status });
    } catch {
      /* ignore */
    }
    getAmbientEngine().updateSettings(get().settings.sound);
    await get().refreshFocusStats();
    await get().refreshDbTools();
    await get().refreshWeather(false);
    notifySync('restore');
  };

  return {
  /* --------------------------- tab stash ------------------------ */

  captureCurrentWindow: async (name) => {
    if (!isExtension || !chrome.tabs?.query) {
      get().toast('Capturing tabs is available in the browser extension.');
      return;
    }
    try {
      const selfUrl = chrome.runtime.getURL('');
      const raw = await chrome.tabs.query({ currentWindow: true });
      const tabs = raw
        .filter((t) => t.url && /^https?:\/\//i.test(t.url) && !t.url.startsWith(selfUrl))
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      if (!tabs.length) {
        get().toast('Nothing to stash — Nook skips chrome:// and extension pages.');
        return;
      }
      const label =
        name?.trim() ||
        new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const id = await get().createStash(
        label,
        tabs.map((t) => ({ title: t.title || prettyHost(t.url!), url: t.url!, favicon_url: t.favIconUrl ?? null })),
      );
      if (id != null) get().toast(`Stashed ${tabs.length} tab${tabs.length === 1 ? '' : 's'}.`, 'success');
    } catch (err: any) {
      get().toast(`Could not capture tabs: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  createStash: async (name, tabs) => {
    const cleanName = name.trim() || 'Untitled stash';
    const now = Date.now();
    const valid = tabs
      .map((t) => ({ ...t, url: normalizeUrlInput(t.url) ?? t.url }))
      .filter((t) => /^https?:\/\//i.test(t.url));
    if (!valid.length) {
      get().toast('No valid http(s) links to save.', 'danger');
      return null;
    }
    try {
      const res = await db.run('INSERT INTO tab_stashes (name, created_at) VALUES (?, ?)', [cleanName, now]);
      const stashId = res.lastInsertRowid;
      const ops = valid.map((t, i) => ({
        sql: 'INSERT INTO tab_stash_items (stash_id, title, url, favicon_url, sort_order) VALUES (?, ?, ?, ?, ?)',
        params: [stashId, t.title?.trim() || prettyHost(t.url), t.url, t.favicon_url ?? null, i],
      }));
      const results = await db.batch(ops);
      const stash: TabStash = { id: stashId, name: cleanName, created_at: now };
      const items: TabStashItem[] = valid.map((t, i) => ({
        id: results[i]?.lastInsertRowid ?? 0,
        stash_id: stashId,
        title: t.title?.trim() || prettyHost(t.url),
        url: t.url,
        favicon_url: t.favicon_url ?? null,
        sort_order: i,
      }));
      set({ stashes: [stash, ...get().stashes], stashItems: [...get().stashItems, ...items] });
      persistNow(get);
      notifySync('stash');
      return stashId;
    } catch (err: any) {
      get().toast(String(err?.message ?? err), 'danger');
      return null;
    }
  },

  renameStash: async (id, name) => {
    const clean = name.trim();
    if (!clean) return;
    set({ stashes: get().stashes.map((s) => (s.id === id ? { ...s, name: clean } : s)) });
    await db.run('UPDATE tab_stashes SET name = ? WHERE id = ?', [clean, id]);
    persistNow(get);
    notifySync('stash');
  },

  deleteStash: async (id) => {
    await db.run('DELETE FROM tab_stashes WHERE id = ?', [id]);
    set({
      stashes: get().stashes.filter((s) => s.id !== id),
      stashItems: get().stashItems.filter((i) => i.stash_id !== id),
    });
    persistNow(get);
    notifySync('stash');
    get().toast('Stash deleted.');
  },

  deleteStashItem: async (id) => {
    await db.run('DELETE FROM tab_stash_items WHERE id = ?', [id]);
    set({ stashItems: get().stashItems.filter((i) => i.id !== id) });
    persistNow(get);
    notifySync('stash');
  },

  addStashItem: async (stashId, title, url) => {
    const normalized = normalizeUrlInput(url);
    if (!normalized) {
      get().toast('Enter a valid http(s) URL.', 'danger');
      return;
    }
    const existing = get().stashItems.filter((i) => i.stash_id === stashId);
    const sort = Math.max(-1, ...existing.map((i) => i.sort_order)) + 1;
    const finalTitle = title.trim() || prettyHost(normalized);
    const res = await db.run(
      'INSERT INTO tab_stash_items (stash_id, title, url, favicon_url, sort_order) VALUES (?, ?, ?, NULL, ?)',
      [stashId, finalTitle, normalized, sort],
    );
    const item: TabStashItem = {
      id: res.lastInsertRowid,
      stash_id: stashId,
      title: finalTitle,
      url: normalized,
      favicon_url: null,
      sort_order: sort,
    };
    set({ stashItems: [...get().stashItems, item] });
    persistNow(get);
    notifySync('stash');
  },

  restoreStash: async (id) => {
    const items = get()
      .stashItems.filter((i) => i.stash_id === id)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (!items.length) {
      get().toast('This stash has no links to restore.');
      return;
    }
    try {
      const opened = await openManyUrls(items.map((i) => i.url));
      const total = items.length;
      get().toast(
        opened < total
          ? `Opened ${opened} of ${total} tabs in a new window (30 at a time).`
          : `Opened ${opened} tab${opened === 1 ? '' : 's'} in a new window.`,
        'success',
      );
    } catch (err: any) {
      get().toast(`Could not restore tabs: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  openUrl: async (url) => {
    const target = normalizeUrlInput(url) ?? (/^https?:\/\//i.test(url) ? url : null);
    if (!target) {
      get().toast('That link is not a valid http(s) URL.', 'danger');
      return;
    }
    if (isExtension && chrome.tabs?.create) {
      try {
        await chrome.tabs.create({ url: target });
        return;
      } catch {
        /* fall through to window.open */
      }
    }
    window.open(target, '_blank', 'noopener,noreferrer');
  },

  /* --------------------------- launchers ------------------------ */

  addGroup: async (name, color) => {
    const clean = name.trim();
    if (!clean) return null;
    const groups = get().groups;
    const sort = Math.max(-1, ...groups.map((g) => g.sort_order)) + 1;
    const finalColor = color ?? Object.keys(GROUP_COLORS)[groups.length % Object.keys(GROUP_COLORS).length];
    const res = await db.run('INSERT INTO tab_groups (name, color, sort_order) VALUES (?, ?, ?)', [clean, finalColor, sort]);
    const group: TabGroup = { id: res.lastInsertRowid, name: clean, color: finalColor, sort_order: sort };
    set({ groups: [...groups, group] });
    persistNow(get);
    notifySync('launchers');
    return group;
  },

  updateGroup: async (id, patch) => {
    const clean: Record<string, unknown> = {};
    if (patch.name !== undefined && patch.name.trim()) clean.name = patch.name.trim();
    if (patch.color !== undefined) clean.color = patch.color;
    const keys = Object.keys(clean);
    if (!keys.length) return;
    set({ groups: get().groups.map((g) => (g.id === id ? { ...g, ...(clean as Partial<TabGroup>) } : g)) });
    await db.run(`UPDATE tab_groups SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => clean[k]),
      id,
    ]);
    persistNow(get);
    notifySync('launchers');
  },

  deleteGroup: async (id) => {
    await db.run('DELETE FROM tab_groups WHERE id = ?', [id]);
    set({
      groups: get().groups.filter((g) => g.id !== id),
      groupLinks: get().groupLinks.filter((l) => l.group_id !== id),
    });
    const workIds = get().settings.balance.workGroupIds;
    if (workIds.includes(id)) await get().updateSetting('balance', { workGroupIds: workIds.filter((x) => x !== id) });
    persistNow(get);
    notifySync('launchers');
    get().toast('Group deleted.');
  },

  addGroupLink: async (groupId, title, url) => {
    const normalized = normalizeUrlInput(url);
    if (!normalized) {
      get().toast('Enter a valid http(s) URL.', 'danger');
      return;
    }
    const existing = get().groupLinks.filter((l) => l.group_id === groupId);
    const sort = Math.max(-1, ...existing.map((l) => l.sort_order)) + 1;
    const finalTitle = title.trim() || prettyHost(normalized);
    const res = await db.run('INSERT INTO tab_group_links (group_id, title, url, sort_order) VALUES (?, ?, ?, ?)', [
      groupId,
      finalTitle,
      normalized,
      sort,
    ]);
    const link: TabGroupLink = { id: res.lastInsertRowid, group_id: groupId, title: finalTitle, url: normalized, sort_order: sort };
    set({ groupLinks: [...get().groupLinks, link] });
    persistNow(get);
    notifySync('launchers');
  },

  updateGroupLink: async (id, patch) => {
    const clean: Record<string, unknown> = {};
    if (patch.title !== undefined && patch.title.trim()) clean.title = patch.title.trim();
    if (patch.url !== undefined) {
      const n = normalizeUrlInput(patch.url);
      if (!n) {
        get().toast('Enter a valid http(s) URL.', 'danger');
        return;
      }
      clean.url = n;
    }
    if (patch.group_id !== undefined) clean.group_id = patch.group_id;
    const keys = Object.keys(clean);
    if (!keys.length) return;
    set({ groupLinks: get().groupLinks.map((l) => (l.id === id ? { ...l, ...(clean as Partial<TabGroupLink>) } : l)) });
    await db.run(`UPDATE tab_group_links SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => clean[k]),
      id,
    ]);
    persistNow(get);
    notifySync('launchers');
  },

  deleteGroupLink: async (id) => {
    await db.run('DELETE FROM tab_group_links WHERE id = ?', [id]);
    set({ groupLinks: get().groupLinks.filter((l) => l.id !== id) });
    persistNow(get);
    notifySync('launchers');
  },

  launchGroup: async (id) => {
    const group = get().groups.find((g) => g.id === id);
    const links = get()
      .groupLinks.filter((l) => l.group_id === id)
      .sort((a, b) => a.sort_order - b.sort_order);
    if (!links.length) {
      get().toast('Add at least one link to this group first.');
      return;
    }
    try {
      const opened = await openManyUrls(links.map((l) => l.url));
      get().toast(`Opened ${opened} tab${opened === 1 ? '' : 's'} from ${group?.name ?? 'group'}.`, 'success');
    } catch (err: any) {
      get().toast(`Could not launch group: ${String(err?.message ?? err)}`, 'danger');
    }
  },

  /* -------------------------- quick links ----------------------- */

  addQuickLink: async (input) => {
    const normalized = normalizeUrlInput(input.url);
    if (!normalized) {
      get().toast('Enter a valid http(s) link.', 'danger');
      return;
    }
    const links = get().quickLinks;
    const sort = Math.max(-1, ...links.map((l) => l.sort_order)) + 1;
    const now = Date.now();
    const title = input.title.trim() || prettyHost(normalized);
    const folder = input.folder?.trim() || null;
    const res = await db.run(
      'INSERT INTO quick_links (title, url, icon, folder, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [title, normalized, input.icon ?? null, folder, sort, now],
    );
    const link: QuickLink = {
      id: res.lastInsertRowid,
      title,
      url: normalized,
      icon: input.icon ?? null,
      folder,
      sort_order: sort,
      created_at: now,
    };
    set({ quickLinks: sortQuickLinks([...links, link]) });
    persistNow(get);
    notifySync('links');
  },

  updateQuickLink: async (id, patch) => {
    const clean: Record<string, unknown> = {};
    if (patch.title !== undefined && patch.title.trim()) clean.title = patch.title.trim();
    if (patch.url !== undefined) {
      const n = normalizeUrlInput(patch.url);
      if (!n) {
        get().toast('Enter a valid http(s) link.', 'danger');
        return;
      }
      clean.url = n;
    }
    if (patch.icon !== undefined) clean.icon = patch.icon || null;
    if (patch.folder !== undefined) clean.folder = patch.folder?.trim() || null;
    if (patch.sort_order !== undefined) clean.sort_order = patch.sort_order;
    const keys = Object.keys(clean);
    if (!keys.length) return;
    set({ quickLinks: sortQuickLinks(get().quickLinks.map((l) => (l.id === id ? { ...l, ...(clean as Partial<QuickLink>) } : l))) });
    await db.run(`UPDATE quick_links SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => clean[k]),
      id,
    ]);
    persistNow(get);
    notifySync('links');
  },

  deleteQuickLink: async (id) => {
    await db.run('DELETE FROM quick_links WHERE id = ?', [id]);
    set({ quickLinks: get().quickLinks.filter((l) => l.id !== id) });
    persistNow(get);
    notifySync('links');
  },

  reorderQuickLinks: async (orderedIds) => {
    const indexById = new Map(orderedIds.map((id, i) => [id, i]));
    const updated = get().quickLinks.map((l) => (indexById.has(l.id) ? { ...l, sort_order: indexById.get(l.id)! } : l));
    set({ quickLinks: sortQuickLinks(updated) });
    await db.batch(orderedIds.map((id, i) => ({ sql: 'UPDATE quick_links SET sort_order = ? WHERE id = ?', params: [i, id] })));
    persistNow(get);
    notifySync('links');
  },

  /* ---------------------------- metrics ------------------------- */

  reloadMetrics: async () => {
    const cutoff = Date.now() - 45 * 86400000;
    const [metrics, sources, history] = await Promise.all([
      db.query<Metric>('SELECT * FROM metrics ORDER BY sort_order ASC, id ASC'),
      db.query<MetricSource>('SELECT * FROM metric_sources'),
      db.query<MetricHistory>('SELECT * FROM metric_history WHERE recorded_at >= ? ORDER BY recorded_at ASC, id ASC', [cutoff]),
    ]);
    set({ metrics, metricSources: sources, metricHistory: history });
    schedulePersist(get);
  },

  addMetric: async (label, unit, currentValue) => {
    const clean = label.trim();
    if (!clean) return null;
    const now = Date.now();
    const value = Number.isFinite(currentValue) ? currentValue : 0;
    const sort = Math.max(-1, ...get().metrics.map((m) => m.sort_order)) + 1;
    try {
      const ops = [
        {
          sql: 'INSERT INTO metrics (label, current_value, unit, sort_order, updated_at) VALUES (?, ?, ?, ?, ?)',
          params: [clean, value, unit?.trim() || null, sort, now],
        },
      ];
      plusHistory(ops, value, now);
      await db.batch(ops);
      await get().reloadMetrics();
      notifySync('metrics');
      return get().metrics.find((m) => m.label === clean) ?? null;
    } catch (err: any) {
      get().toast(String(err?.message ?? err), 'danger');
      return null;
    }
  },

  updateMetric: async (id, patch) => {
    const metric = get().metrics.find((m) => m.id === id);
    if (!metric) return;
    const now = Date.now();
    const label = patch.label !== undefined ? patch.label.trim() || metric.label : metric.label;
    const unit = patch.unit !== undefined ? patch.unit?.trim() || null : metric.unit;
    const valueChanged = patch.current_value !== undefined && patch.current_value !== metric.current_value;
    const value = valueChanged ? Number(patch.current_value) : metric.current_value;
    if (valueChanged && !Number.isFinite(value)) return;
    set({
      metrics: get().metrics.map((m) =>
        m.id === id ? { ...m, label, unit, current_value: value, updated_at: valueChanged ? now : m.updated_at } : m,
      ),
    });
    await db.run('UPDATE metrics SET label = ?, unit = ?, current_value = ?, updated_at = ? WHERE id = ?', [
      label,
      unit,
      value,
      valueChanged ? now : metric.updated_at,
      id,
    ]);
    if (valueChanged) {
      const res = await db.run('INSERT INTO metric_history (metric_id, value, recorded_at) VALUES (?, ?, ?)', [id, value, now]);
      set({
        metricHistory: [...get().metricHistory, { id: res.lastInsertRowid, metric_id: id, value, recorded_at: now }],
      });
    }
    schedulePersist(get);
    notifySync('metrics');
  },

  deleteMetric: async (id) => {
    await db.run('DELETE FROM metrics WHERE id = ?', [id]);
    set({
      metrics: get().metrics.filter((m) => m.id !== id),
      metricHistory: get().metricHistory.filter((h) => h.metric_id !== id),
      metricSources: get().metricSources.filter((s) => s.metric_id !== id),
    });
    persistNow(get);
    notifySync('metrics');
  },

  logMetricValue: async (id, value) => {
    if (!Number.isFinite(value)) return;
    const now = Date.now();
    const results = await db.batch([
      { sql: 'UPDATE metrics SET current_value = ?, updated_at = ? WHERE id = ?', params: [value, now, id] },
      { sql: 'INSERT INTO metric_history (metric_id, value, recorded_at) VALUES (?, ?, ?)', params: [id, value, now] },
    ]);
    const historyId = results[1]?.lastInsertRowid ?? 0;
    set({
      metrics: get().metrics.map((m) => (m.id === id ? { ...m, current_value: value, updated_at: now } : m)),
      metricHistory: [...get().metricHistory, { id: historyId, metric_id: id, value, recorded_at: now }],
    });
    schedulePersist(get);
    notifySync('metrics');
  },

  saveMetricSource: async (metricId, source) => {
    const endpoint = source.endpoint.trim();
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad protocol');
    } catch {
      get().toast('Enter a valid http(s) JSON endpoint URL.', 'danger');
      return false;
    }
    if (isExtension) {
      let granted = true;
      const origin = originPatternForUrl(endpoint);
      if (origin) granted = await requestHostPermission([origin]);
      if (!granted) {
        get().toast("Access to that endpoint wasn't granted, so polling can't run.", 'danger');
        return false;
      }
    }
    const interval = Math.max(1, Math.round(source.interval_minutes || 15));
    await db.run(
      `INSERT INTO metric_sources (metric_id, endpoint, value_path, interval_minutes, is_enabled, last_polled_at, last_error)
       VALUES (?, ?, ?, ?, ?, NULL, NULL)
       ON CONFLICT(metric_id) DO UPDATE SET endpoint = excluded.endpoint, value_path = excluded.value_path,
         interval_minutes = excluded.interval_minutes, is_enabled = excluded.is_enabled, last_polled_at = NULL, last_error = NULL`,
      [metricId, endpoint, source.value_path?.trim() || null, interval, source.is_enabled ? 1 : 0],
    );
    const existing = get().metricSources.find((s) => s.metric_id === metricId);
    const next: MetricSource = {
      metric_id: metricId,
      endpoint,
      value_path: source.value_path?.trim() || null,
      interval_minutes: interval,
      is_enabled: source.is_enabled ? 1 : 0,
      last_polled_at: null,
      last_error: null,
    };
    set({ metricSources: existing ? get().metricSources.map((s) => (s.metric_id === metricId ? next : s)) : [...get().metricSources, next] });
    persistNow(get);
    notifySync('metrics');
    get().toast('Endpoint saved. Nook will poll it only while the browser is running.', 'success');
    return true;
  },

  deleteMetricSource: async (metricId) => {
    await db.run('DELETE FROM metric_sources WHERE metric_id = ?', [metricId]);
    set({ metricSources: get().metricSources.filter((s) => s.metric_id !== metricId) });
    persistNow(get);
    notifySync('metrics');
  },

  pollMetricsNow: async () => {
    try {
      const res = await metricsPoll(true);
      await get().reloadMetrics();
      if (!res.polled && !res.failed) get().toast('No enabled endpoints to poll. Add one under a metric’s source settings.');
      else if (res.failed) get().toast(`Polled ${res.polled} endpoint(s); ${res.failed} failed. Check the endpoint details.`, 'danger');
      else get().toast(`Updated ${res.polled} metric${res.polled === 1 ? '' : 's'} from JSON.`, 'success');
    } catch (err: any) {
      get().toast(`Polling failed: ${String(err?.message ?? err)}`, 'danger');
    }
  },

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
        void import('../assets').then((m) => m.ensureBundledWallpapersInOpfs());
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
};

function plusHistory(ops: { sql: string; params?: unknown[] }[], value: number, now: number): void {
  // metric_id is resolved by subquery for freshly inserted metrics.
  ops.push({
    sql: 'INSERT INTO metric_history (metric_id, value, recorded_at) SELECT id, ?, ? FROM metrics ORDER BY id DESC LIMIT 1',
    params: [value, now],
  });
}

void DEFAULT_SETTINGS;
void toLocalDateKey;
void TIMER_PAUSE_KEY;
