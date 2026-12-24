import { cloneDefaults } from '../../shared/defaults';
import type { AppSettings, SettingKey } from '../../shared/types';
import { db } from '../rpc';
import type { AppStore, BackupSnapshot } from './types';

export const SNAPSHOT_KEY = 'nook:snapshot';
export const BLOCK_STATUS_KEY = 'nook_block_status';
export const DATA_REV_KEY = 'nook_data_rev';

export function isPlainObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** Deep-merges saved settings over defaults so new keys always have values. */
export function mergeDeep<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return (patch === undefined ? base : (patch as T)) ?? base;
  }
  const out: Record<string, any> = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const key of Object.keys(patch)) {
    const b = (base as any)[key];
    const p = patch[key];
    if (isPlainObject(b) && isPlainObject(p)) out[key] = mergeDeep(b, p);
    else if (p !== undefined) out[key] = p;
  }
  return out as T;
}

export function normalizeSettings(raw: unknown): AppSettings {
  const defaults = cloneDefaults();
  const merged = mergeDeep(defaults, raw);
  // Guard a few invariants that older snapshots or hand-edited settings might break.
  if (merged.wallpaper?.adjustments) {
    merged.wallpaper.adjustments = { ...defaults.wallpaper.adjustments, ...merged.wallpaper.adjustments };
  }
  if (merged.layout?.widgets) {
    merged.layout.widgets = mergeDeep(defaults.layout.widgets, merged.layout.widgets);
  }
  if (merged.sound?.volumes) {
    merged.sound.volumes = { ...defaults.sound.volumes, ...merged.sound.volumes };
  }
  if (![0, 1, 2, 3, 4, 5, 6].includes(merged.profile.rolloverHour)) merged.profile.rolloverHour = 4;
  if (merged.timer.focusMin < 1) merged.timer.focusMin = 1;
  if (merged.timer.shortBreakMin < 1) merged.timer.shortBreakMin = 1;
  if (merged.timer.longBreakMin < 1) merged.timer.longBreakMin = 1;
  if (merged.timer.cyclesBeforeLong < 1) merged.timer.cyclesBeforeLong = 1;
  return merged;
}

export function buildSnapshot(state: AppStore): BackupSnapshot {
  return {
    v: 1,
    settings: state.settings,
    lists: state.lists,
    tasks: state.tasks,
    goal: state.goal,
    quotes: state.quotes,
    displayQuote: state.displayQuote,
    displayMantra: state.displayMantra,
    quoteDayKey: state.quoteDayKey,
    wallpapers: state.wallpapers,
    notes: state.notes,
    countdowns: state.countdowns,
    stashes: state.stashes,
    stashItems: state.stashItems,
    groups: state.groups,
    groupLinks: state.groupLinks,
    blocked: state.blocked,
    quickLinks: state.quickLinks,
    metrics: state.metrics,
    metricHistory: state.metricHistory.slice(-400),
    metricSources: state.metricSources,
    timer: state.timer,
    focusStats: state.focusStats,
  };
}

export function readSnapshot(): BackupSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1) return null;
    return {
      ...parsed,
      settings: normalizeSettings(parsed.settings),
    } as BackupSnapshot;
  } catch {
    return null;
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function persistNow(get: () => AppStore): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    const snapshot = buildSnapshot(get());
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch (err) {
    // Quota or private-mode issues should never break the UI.
    console.warn('[nook] snapshot persist failed', err);
  }
}

export function schedulePersist(get: () => AppStore): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow(get);
  }, 150);
}

export function clearSnapshot(): void {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    /* ignore */
  }
}

export async function writeSetting<K extends SettingKey>(key: K, value: AppSettings[K]): Promise<void> {
  const now = Date.now();
  await db.run(
    `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), now],
  );
}

export async function updateTable(
  table: string,
  id: number,
  patch: Record<string, unknown>,
): Promise<void> {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  const sets = keys.map((k) => `"${k}" = ?`).join(', ');
  const params = keys.map((k) => {
    const v = patch[k];
    return v === undefined ? null : v;
  });
  await db.run(`UPDATE "${table}" SET ${sets} WHERE id = ?`, [...params, id]);
}

/* ------------------------------------------------------------------ */
/* Cross-tab + cross-context sync                                      */
/* ------------------------------------------------------------------ */

let channel: BroadcastChannel | null = null;

export function setupSyncChannel(onRemote: () => void): void {
  if (channel || typeof BroadcastChannel === 'undefined') return;
  try {
    channel = new BroadcastChannel('nook-sync');
    channel.onmessage = (event) => {
      const data = event.data;
      if (data && data.kind === 'changed') onRemote();
    };
  } catch (err) {
    console.warn('[nook] BroadcastChannel unavailable', err);
  }
}

let localMutationListener: ((reason: string) => void) | null = null;

/** Register a listener for changes made in *this* tab (used by seamless sync). */
export function onLocalMutation(listener: ((reason: string) => void) | null): void {
  localMutationListener = listener;
}

export function notifySync(reason: string): void {
  try {
    channel?.postMessage({ kind: 'changed', reason, at: Date.now() });
  } catch {
    /* ignore */
  }
  try {
    localMutationListener?.(reason);
  } catch {
    /* never let a listener break a local write */
  }
}

/** Parses a JSON settings row list into a full AppSettings object. */
export function settingsFromRows(rows: { key: string; value_json: string }[]): AppSettings {
  const patch: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      patch[row.key] = JSON.parse(row.value_json);
    } catch {
      /* skip corrupt row */
    }
  }
  return normalizeSettings(patch);
}
