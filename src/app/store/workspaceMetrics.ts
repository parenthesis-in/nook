import type { StateCreator } from 'zustand';
import type { Metric, MetricHistory, MetricSource } from '../../shared/types';
import { isExtension, originPatternForUrl, requestHostPermission } from '../platform';
import { db, metricsPoll } from '../rpc';
import { notifySync, persistNow, schedulePersist } from './helpers';
import type { AppStore, WorkspaceSlice } from './types';

type WorkspaceSet = Parameters<StateCreator<AppStore, [], [], WorkspaceSlice>>[0];
type WorkspaceGet = Parameters<StateCreator<AppStore, [], [], WorkspaceSlice>>[1];

/** Metric CRUD + JSON endpoint polling actions for the workspace slice. */
export function createMetricsActions(
  set: WorkspaceSet,
  get: WorkspaceGet,
): Pick<
  WorkspaceSlice,
  | 'reloadMetrics'
  | 'addMetric'
  | 'updateMetric'
  | 'deleteMetric'
  | 'logMetricValue'
  | 'saveMetricSource'
  | 'deleteMetricSource'
  | 'pollMetricsNow'
> {
  return {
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
  };
}

function plusHistory(ops: { sql: string; params?: unknown[] }[], value: number, now: number): void {
  // metric_id is resolved by subquery for freshly inserted metrics.
  ops.push({
    sql: 'INSERT INTO metric_history (metric_id, value, recorded_at) SELECT id, ?, ? FROM metrics ORDER BY id DESC LIMIT 1',
    params: [value, now],
  });
}
