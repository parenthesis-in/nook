/**
 * Web-preview emulation of Nook's background service worker. Used only when the
 * app runs as a plain web page (vite dev / preview). In the extension, the real
 * service worker handles all of this.
 */
import { DEFAULT_SETTINGS } from '../shared/defaults';
import {
  TIMER_PAUSE_KEY,
  TIMER_STORAGE_KEY,
  buildStoppedSession,
  completeIfDue,
  createIdleTimer,
  pauseTimer,
  reconcileIdleTimer,
  resetToFocus,
  resumeTimer,
  sessionEventToRow,
  startPhase,
  type TimerConfig,
  type TimerEvent,
} from '../shared/timer';
import type { TimerPhase, TimerState } from '../shared/types';
import { storageGet, storageSet } from './platform';

type DbCall = (method: string, params?: unknown) => Promise<any>;

let heartbeatStarted = false;
let tickHandle: ReturnType<typeof setInterval> | null = null;

function startHeartbeat(dbCall: DbCall) {
  if (heartbeatStarted) return;
  heartbeatStarted = true;
  tickHandle = setInterval(() => {
    void tickHeartbeat(dbCall);
  }, 1000);
  void tickHeartbeat(dbCall);
}

async function readConfig(dbCall: DbCall): Promise<TimerConfig & { notifications: boolean; chime: boolean }> {
  try {
    const rows = await dbCall('query', { sql: "SELECT value_json FROM settings WHERE key='timer'", params: [] });
    if (rows?.[0]) return { ...DEFAULT_SETTINGS.timer, ...JSON.parse(rows[0].value_json) };
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS.timer;
}

async function readState(): Promise<TimerState | null> {
  return (await storageGet<TimerState | null>(TIMER_STORAGE_KEY, null)) ?? null;
}

async function writeState(state: TimerState): Promise<void> {
  await storageSet(TIMER_STORAGE_KEY, state);
}

async function applyEvents(events: TimerEvent[], dbCall: DbCall) {
  for (const ev of events) {
    if (ev.kind === 'session') {
      try {
        await dbCall('run', {
          sql: `INSERT INTO focus_sessions (mode, planned_seconds, actual_seconds, status, task_id, started_at, ended_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: sessionEventToRow(ev),
        });
        await storageSet('nook_data_rev', { at: Date.now(), reason: 'focus-session' });
      } catch (err) {
        console.warn('[nook-web] could not record session', err);
      }
    } else if (ev.kind === 'notify') {
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(ev.title, { body: ev.message });
        }
      } catch {
        /* ignore */
      }
    }
  }
}

let tickBusy = false;

async function tickHeartbeat(dbCall: DbCall) {
  if (tickBusy) return;
  tickBusy = true;
  try {
    const config = await readConfig(dbCall);
    const state = await readState();
    if (state) {
      const result = completeIfDue(state, config, Date.now());
      if (result.completed) {
        await writeState(result.state);
        await applyEvents(result.events, dbCall);
      }
    }
    await pollMetrics(false, dbCall);
  } catch (err) {
    console.warn('[nook-web] heartbeat', err);
  } finally {
    tickBusy = false;
  }
}

async function getTimerState(dbCall: DbCall): Promise<TimerState> {
  const config = await readConfig(dbCall);
  const stored = await readState();
  if (!stored) {
    const fresh = createIdleTimer(config, 'focus');
    await writeState(fresh);
    return fresh;
  }
  const rec = reconcileIdleTimer(stored, config);
  if (rec !== stored) await writeState(rec);
  return rec;
}

async function timerAction(action: string, payload: any, dbCall: DbCall): Promise<TimerState> {
  const config = await readConfig(dbCall);
  const now = Date.now();
  let state = (await readState()) ?? createIdleTimer(config, 'focus', now);
  state = reconcileIdleTimer(state, config);
  const events: TimerEvent[] = [];
  switch (action) {
    case 'start': {
      const requested = payload?.phase as TimerPhase | undefined;
      if (state.status === 'paused' && (!requested || requested === state.phase)) {
        state = resumeTimer(state, now);
      } else if (state.status !== 'running') {
        if (state.status === 'paused') state = resetToFocus(state, config, now);
        state = startPhase(state, config, requested ?? state.phase, now, payload?.taskId);
      }
      break;
    }
    case 'pause':
      state = pauseTimer(state, now);
      break;
    case 'resume':
      state = resumeTimer(state, now);
      break;
    case 'reset':
    case 'skip': {
      const record = action === 'reset' ? (payload?.record as 'completed' | 'aborted' | undefined) : undefined;
      if (record) {
        const ev = buildStoppedSession(state, record, now);
        if (ev) events.push(ev);
      } else if (action === 'skip' && state.phase === 'focus' && state.status !== 'idle') {
        const ev = buildStoppedSession(state, 'aborted', now);
        if (ev) events.push(ev);
      }
      state = resetToFocus(state, config, now);
      break;
    }
    case 'set-task':
      state = { ...state, taskId: payload?.taskId ?? null, updatedAt: now };
      break;
    case 'sync-config':
      state = { ...state, updatedAt: now };
      break;
    default:
      throw new Error(`Unknown timer action: ${action}`);
  }
  await writeState(state);
  await applyEvents(events, dbCall);
  return state;
}

async function getSettingLocal<T>(key: string, fallback: T, dbCall: DbCall): Promise<T> {
  try {
    const rows = await dbCall('query', { sql: 'SELECT value_json FROM settings WHERE key = ?', params: [key] });
    if (rows?.[0]) {
      const parsed = JSON.parse(rows[0].value_json);
      if (parsed && typeof parsed === 'object' && fallback && typeof fallback === 'object' && !Array.isArray(parsed)) {
        return { ...(fallback as any), ...parsed };
      }
      return parsed ?? fallback;
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

function extractPath(data: any, path: string | null) {
  if (!path || !path.trim()) return typeof data === 'number' ? data : data?.value ?? data?.count;
  const parts = path.replace(/^\$\.?/, '').split(/[.[\]]+/).filter(Boolean);
  let cur = data;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

async function pollMetrics(force: boolean, dbCall: DbCall) {
  let rows: any[] = [];
  try {
    rows = await dbCall('query', {
      sql: `SELECT ms.metric_id, ms.endpoint, ms.value_path, ms.interval_minutes, ms.last_polled_at
            FROM metric_sources ms WHERE ms.is_enabled = 1`,
      params: [],
    });
  } catch {
    return { polled: 0, failed: 0 };
  }
  let polled = 0;
  let failed = 0;
  const now = Date.now();
  for (const row of rows) {
    const interval = Math.max(1, Number(row.interval_minutes) || 15) * 60000;
    if (!force && row.last_polled_at && now - row.last_polled_at < interval) continue;
    try {
      const res = await fetch(String(row.endpoint), { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const value = Number(extractPath(data, row.value_path ?? null));
      if (!Number.isFinite(value)) throw new Error('JSON path did not resolve to a number');
      await dbCall('batch', {
        operations: [
          { sql: 'UPDATE metrics SET current_value = ?, updated_at = ? WHERE id = ?', params: [value, now, row.metric_id] },
          { sql: 'INSERT INTO metric_history (metric_id, value, recorded_at) VALUES (?, ?, ?)', params: [row.metric_id, value, now] },
          { sql: 'UPDATE metric_sources SET last_polled_at = ?, last_error = NULL WHERE metric_id = ?', params: [now, row.metric_id] },
        ],
      });
      polled++;
    } catch (err: any) {
      failed++;
      await dbCall('run', {
        sql: 'UPDATE metric_sources SET last_polled_at = ?, last_error = ? WHERE metric_id = ?',
        params: [now, String(err?.message ?? err).slice(0, 200), row.metric_id],
      }).catch(() => {});
    }
  }
  if (polled || failed) await storageSet('nook_data_rev', { at: Date.now(), reason: 'metrics-poll' });
  return { polled, failed };
}

async function syncBlocker(dbCall: DbCall) {
  const now = Date.now();
  const timer = await readState();
  const focusActive = Boolean(timer && timer.status === 'running' && timer.phase === 'focus');
  const pauseUntil = Number((await storageGet<number>(TIMER_PAUSE_KEY, 0)) ?? 0);
  const paused = pauseUntil > now;
  const blocker = await getSettingLocal('blocker', DEFAULT_SETTINGS.blocker, dbCall);
  let rows: any[] = [];
  try {
    rows = await dbCall('query', { sql: 'SELECT id, domain, block_mode FROM blocked_domains WHERE is_enabled = 1', params: [] });
  } catch {
    /* ignore */
  }
  let activeCount = 0;
  if (blocker.enabled && !paused) {
    for (const r of rows) {
      if (r.block_mode === 'always' || (r.block_mode === 'focus_only' && focusActive)) activeCount++;
      else if (r.block_mode === 'schedule') activeCount++;
    }
  }
  const status = {
    blockerEnabled: blocker.enabled,
    focusActive,
    scheduleActive: false,
    paused,
    pauseUntil: paused ? pauseUntil : null,
    activeCount,
    enabledCount: rows.length,
    permissionGranted: true,
    updatedAt: now,
    webPreview: true,
  };
  await storageSet('nook_block_status', status);
  return status;
}

export async function handleWebBackground(message: any, dbCall: DbCall): Promise<any> {
  startHeartbeat(dbCall);
  switch (message.kind) {
    case 'timer':
      return timerAction(String(message.action), message.payload, dbCall);
    case 'timer-get':
      return getTimerState(dbCall);
    case 'blocker-sync':
      return syncBlocker(dbCall);
    case 'blocker-status': {
      const existing = await storageGet<any>('nook_block_status', null);
      if (!message.force && existing) return existing;
      return syncBlocker(dbCall);
    }
    case 'blocker-pause': {
      const until = Date.now() + Math.max(1, Number(message.minutes ?? 5)) * 60000;
      await storageSet(TIMER_PAUSE_KEY, until);
      return syncBlocker(dbCall);
    }
    case 'metrics-poll':
      return pollMetrics(Boolean(message.force), dbCall);
    case 'chime':
      return { ok: true };
    case 'ensure':
      return { ok: true };
    default:
      throw new Error(`Unknown background request: ${message.kind}`);
  }
}
