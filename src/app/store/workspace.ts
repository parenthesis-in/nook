import type { StateCreator } from 'zustand';
import { GROUP_COLORS } from '../../shared/defaults';
import type { QuickLink, TabGroup, TabGroupLink, TabStash, TabStashItem } from '../../shared/types';
import { getAmbientEngine } from '../audio';
import { isExtension, normalizeUrlInput, prettyHost } from '../platform';
import { blockerSync as blockerSyncRpc, db } from '../rpc';
import { notifySync, persistNow } from './helpers';
import { createDataActions } from './workspaceData';
import { createMetricsActions } from './workspaceMetrics';
import type { AppStore, WorkspaceSlice } from './types';

function sortQuickLinks(list: QuickLink[]): QuickLink[] {
  return [...list].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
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

  ...createMetricsActions(set, get),
  ...createDataActions(set, get, afterRestore),
  };
};

