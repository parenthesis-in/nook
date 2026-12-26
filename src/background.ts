/**
 * Nook service worker.
 *
 * New-tab pages never talk to the database directly: every SQLite call is
 * proxied here to the offscreen document (which owns the SQLite worker), using
 * Web Locks on the client side to coordinate writes across tabs. The service
 * worker also owns timers (chrome.alarms), site blocking (declarativeNetRequest)
 * and opt-in metric polling.
 */
import { DEFAULT_SETTINGS } from './shared/defaults';
import { isBlockScheduleActive, sanitizeBlockedDomain as sanitizeDomain } from './shared/blocker';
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
} from './shared/timer';
import type {
  BlockMode,
  BlockerSettings,
  SoundSettings,
  TimerPhase,
  TimerSettings,
  TimerState,
} from './shared/types';

const OFFSCREEN_URL = 'offscreen.html';
const BLOCK_STATUS_KEY = 'nook_block_status';
const DATA_REV_KEY = 'nook_data_rev';
const HEARTBEAT_ALARM = 'nook-heartbeat';
const TIMER_COMPLETE_ALARM = 'nook-timer-complete';
const PAUSE_END_ALARM = 'nook-pause-end';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* ------------------------------------------------------------------ */
/* Offscreen document + SQLite RPC                                     */
/* ------------------------------------------------------------------ */

let creatingOffscreen: Promise<void> | null = null;

async function offscreenExists(): Promise<boolean> {
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
    });
    return contexts.length > 0;
  } catch {
    return false;
  }
}

async function rawCallOffscreen(payload: Record<string, unknown>): Promise<any> {
  return chrome.runtime.sendMessage({ target: 'nook-offscreen', ...payload });
}

async function ensureOffscreen(): Promise<void> {
  if (await offscreenExists()) return;
  if (creatingOffscreen) return creatingOffscreen;
  creatingOffscreen = (async () => {
    if (await offscreenExists()) return;
    try {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_URL,
        reasons: ['WORKERS' as chrome.offscreen.Reason, 'AUDIO_PLAYBACK' as chrome.offscreen.Reason],
        justification:
          'Runs the local SQLite OPFS worker and plays completion chimes without any network access.',
      });
    } catch (err) {
      if (!String(err).includes('Only a single offscreen document')) {
        console.warn('[nook-bg] offscreen create failed', err);
      }
    }
    // Wait for the offscreen page to register its message listener.
    for (let i = 0; i < 60; i++) {
      try {
        const res = await rawCallOffscreen({ kind: 'ping' });
        if (res?.ok) return;
      } catch {
        /* listener not ready yet */
      }
      await sleep(50);
    }
    throw new Error('Nook background worker did not start.');
  })();
  try {
    await creatingOffscreen;
  } finally {
    creatingOffscreen = null;
  }
}

async function dbRpc<T = any>(method: string, params?: unknown): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await ensureOffscreen();
      const res = await rawCallOffscreen({ kind: 'db', method, params });
      if (!res) {
        lastError = new Error('No response from the local database.');
      } else if (!res.ok) {
        throw new Error(res.error || 'Database request failed');
      } else {
        return res.result as T;
      }
    } catch (err) {
      const msg = String((err as Error)?.message ?? err);
      // Retry only transport-level failures, never SQL errors.
      if (/Receiving end does not exist|message port closed|No response|did not start|Could not establish/i.test(msg)) {
        lastError = err;
        await sleep(120);
        continue;
      }
      throw err;
    }
    await sleep(120);
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError ?? 'Database unavailable'));
}

async function playChime(chime: 'complete' | 'break' | 'breakOver'): Promise<void> {
  try {
    await ensureOffscreen();
    await rawCallOffscreen({ kind: 'chime', chime });
  } catch (err) {
    console.warn('[nook-bg] chime failed', err);
  }
}

/** Reads a setting from SQLite. Throws on database/parse failure so callers
 *  that must not silently fall back to defaults (e.g. the blocker) can react. */
async function getSettingStrict<K extends keyof typeof DEFAULT_SETTINGS>(key: K): Promise<(typeof DEFAULT_SETTINGS)[K]> {
  const fallback = DEFAULT_SETTINGS[key];
  const rows = await dbRpc<{ value_json: string }[]>('query', {
    sql: 'SELECT value_json FROM settings WHERE key = ?',
    params: [key],
  });
  if (rows?.[0]) {
    const parsed = JSON.parse(rows[0].value_json);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      return { ...(fallback as object), ...parsed } as (typeof DEFAULT_SETTINGS)[K];
    }
    return (parsed ?? fallback) as (typeof DEFAULT_SETTINGS)[K];
  }
  return fallback;
}

async function getSetting<K extends keyof typeof DEFAULT_SETTINGS>(key: K): Promise<(typeof DEFAULT_SETTINGS)[K]> {
  try {
    return await getSettingStrict(key);
  } catch (err) {
    console.warn(`[nook-bg] could not read setting "${String(key)}"`, err);
    return DEFAULT_SETTINGS[key];
  }
}

async function bumpDataRev(reason: string): Promise<void> {
  try {
    await chrome.storage.local.set({ [DATA_REV_KEY]: { at: Date.now(), reason } });
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Alarms                                                              */
/* ------------------------------------------------------------------ */

async function ensureAlarms(): Promise<void> {
  try {
    const hb = await chrome.alarms.get(HEARTBEAT_ALARM);
    if (!hb) {
      await chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 1, delayInMinutes: 1 });
    }
  } catch (err) {
    console.warn('[nook-bg] ensureAlarms failed', err);
  }
}

async function scheduleTimerAlarm(state: TimerState): Promise<void> {
  try {
    await chrome.alarms.clear(TIMER_COMPLETE_ALARM);
    if (state.status === 'running' && state.endsAt != null) {
      await chrome.alarms.create(TIMER_COMPLETE_ALARM, { when: Math.max(Date.now() + 200, state.endsAt) });
    }
  } catch (err) {
    console.warn('[nook-bg] scheduleTimerAlarm failed', err);
  }
}

/* ------------------------------------------------------------------ */
/* Timer engine                                                        */
/* ------------------------------------------------------------------ */

async function withTimerLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (navigator as any).locks;
  if (locks?.request) return locks.request('nook-timer-engine', fn) as Promise<T>;
  return fn();
}

async function readTimer(): Promise<TimerState | null> {
  try {
    const data = await chrome.storage.local.get(TIMER_STORAGE_KEY);
    const state = data[TIMER_STORAGE_KEY] as TimerState | undefined;
    return state ?? null;
  } catch {
    return null;
  }
}

async function writeTimer(state: TimerState): Promise<void> {
  await chrome.storage.local.set({ [TIMER_STORAGE_KEY]: state });
}

async function getTimerConfig(): Promise<TimerConfig & Pick<TimerSettings, 'notifications' | 'chime'>> {
  return getSetting('timer');
}

async function getTimerState(): Promise<TimerState> {
  const config = await getTimerConfig();
  return withTimerLock(async () => {
    const stored = await readTimer();
    if (!stored) {
      const fresh = createIdleTimer(config, 'focus');
      await writeTimer(fresh);
      await scheduleTimerAlarm(fresh);
      return fresh;
    }
    const reconciled = reconcileIdleTimer(stored, config);
    if (reconciled !== stored) {
      await writeTimer(reconciled);
      await scheduleTimerAlarm(reconciled);
    }
    return reconciled;
  });
}

async function notify(title: string, message: string, config: Pick<TimerSettings, 'notifications'>): Promise<void> {
  if (!config.notifications) return;
  if (!chrome.notifications?.create) return;
  try {
    await chrome.notifications.create(`nook-${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 2,
      silent: true,
    });
  } catch (err) {
    console.warn('[nook-bg] notification failed', err);
  }
}

async function applyEvents(events: TimerEvent[], config: Pick<TimerSettings, 'notifications' | 'chime'>): Promise<void> {
  for (const ev of events) {
    if (ev.kind === 'session') {
      try {
        await dbRpc('run', {
          sql: `INSERT INTO focus_sessions (mode, planned_seconds, actual_seconds, status, task_id, started_at, ended_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          params: sessionEventToRow(ev),
        });
        await bumpDataRev('focus-session');
      } catch (err) {
        console.error('[nook-bg] could not record focus session', err);
      }
    } else if (ev.kind === 'notify') {
      await notify(ev.title, ev.message, config);
    } else if (ev.kind === 'chime') {
      if (config.chime) await playChime(ev.chime);
    }
  }
}

async function persistTimer(state: TimerState): Promise<void> {
  await writeTimer(state);
  await scheduleTimerAlarm(state);
  await syncBlockRules().catch((err) => console.warn('[nook-bg] blocker sync after timer failed', err));
  await updateBadge(state);
}

async function handleTimerAction(action: string, payload?: any): Promise<TimerState> {
  return withTimerLock(async () => {
    const config = await getTimerConfig();
    const now = Date.now();
    let state = (await readTimer()) ?? createIdleTimer(config, 'focus', now);
    state = reconcileIdleTimer(state, config);
    const events: TimerEvent[] = [];

    switch (action) {
      case 'start': {
        const requested = payload?.phase as TimerPhase | undefined;
        if (state.status === 'paused' && (!requested || requested === state.phase)) {
          state = resumeTimer(state, now);
        } else if (state.status === 'running') {
          // Already running; nothing to do.
        } else {
          if (state.status === 'paused') state = resetToFocus(state, config, now);
          const phase: TimerPhase = requested ?? state.phase;
          state = startPhase(state, config, phase, now, payload?.taskId);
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
      case 'set-task': {
        state = { ...state, taskId: payload?.taskId ?? null, updatedAt: now };
        break;
      }
      case 'sync-config': {
        // Reconcile handled above; persist and return.
        state = { ...state, updatedAt: now };
        break;
      }
      default:
        throw new Error(`Unknown timer action: ${action}`);
    }

    await writeTimer(state);
    await scheduleTimerAlarm(state);
    await applyEvents(events, config);
    await syncBlockRules().catch((err) => console.warn('[nook-bg] blocker sync after timer failed', err));
    await updateBadge(state);
    return state;
  });
}

async function checkTimerCompletion(): Promise<void> {
  await withTimerLock(async () => {
    const config = await getTimerConfig();
    const now = Date.now();
    const state = await readTimer();
    if (!state) return;
    const result = completeIfDue(state, config, now);
    if (!result.completed) {
      // If an alarm fired a hair early, make sure it is still scheduled.
      if (state.status === 'running' && state.endsAt != null) await scheduleTimerAlarm(state);
      return;
    }
    await writeTimer(result.state);
    await scheduleTimerAlarm(result.state);
    await applyEvents(result.events, config);
    await syncBlockRules().catch((err) => console.warn('[nook-bg] blocker sync after completion failed', err));
    await updateBadge(result.state);
  });
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */

async function updateBadge(state: TimerState | null): Promise<void> {
  if (!chrome.action) return;
  try {
    if (!state) {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }
    const now = Date.now();
    if (state.status === 'idle' && state.phase === 'focus') {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }
    let text = '';
    if (state.phase === 'focus' && state.mode === 'flowtime') {
      const elapsed = state.elapsedBeforePauseMs + (state.status === 'running' && state.startedAt ? now - state.startedAt : 0);
      text = `${Math.min(99, Math.floor(elapsed / 60000))}m`;
    } else {
      const elapsed = state.elapsedBeforePauseMs + (state.status === 'running' && state.startedAt ? now - state.startedAt : 0);
      const remainingSec = Math.max(0, Math.ceil((state.durationSec * 1000 - elapsed) / 1000));
      text = `${Math.ceil(remainingSec / 60)}m`;
      if (state.status === 'paused') text = `❚❚${text}`;
    }
    let color = '#b8763f';
    if (state.phase !== 'focus') color = '#5f7f6a';
    if (state.status === 'paused') color = '#5b6670';
    await chrome.action.setBadgeBackgroundColor({ color });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' }).catch(() => {});
    await chrome.action.setBadgeText({ text });
  } catch {
    /* badge failures are non-critical */
  }
}

/* ------------------------------------------------------------------ */
/* Site blocker (declarativeNetRequest dynamic rules)                  */
/* ------------------------------------------------------------------ */

function blockedPageUrlFor(originalUrl: string): string {
  return `${chrome.runtime.getURL('blocked.html')}#url=${originalUrl}`;
}

/** Open tabs on a newly-active blocked domain should not stay usable. */
async function redirectOpenBlockedTabs(domains: string[]): Promise<void> {
  const blocked = Array.from(new Set(domains.map((d) => sanitizeDomain(d)).filter((d): d is string => Boolean(d))));
  if (!blocked.length) return;
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id == null || !tab.url) continue;
      let host = '';
      try {
        const url = new URL(tab.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
        host = url.hostname.toLowerCase().replace(/^www\./, '');
      } catch {
        continue;
      }
      const matches = blocked.some((domain) => host === domain || host.endsWith(`.${domain}`));
      if (!matches) continue;
      try {
        await chrome.tabs.update(tab.id, { url: blockedPageUrlFor(tab.url) });
      } catch (err) {
        console.warn('[nook-bg] could not redirect blocked tab', err);
      }
    }
  } catch (err) {
    console.warn('[nook-bg] could not query open tabs for blocking', err);
  }
}

let blockerSyncChain: Promise<any> = Promise.resolve();

function syncBlockRules(): Promise<BlockStatus> {
  const run = async (): Promise<BlockStatus> => {
    const now = Date.now();
    const timer = await readTimer();
    const focusActive = Boolean(timer && timer.status === 'running' && timer.phase === 'focus');
    const local = await chrome.storage.local.get(TIMER_PAUSE_KEY);
    const pauseUntil = Number(local[TIMER_PAUSE_KEY] ?? 0);
    const paused = pauseUntil > now;

    /**
     * A failed database read must never look like "blocker disabled / no
     * domains": keep the currently installed DNR rules, report the error, and
     * let the 1-minute heartbeat retry the sync.
     */
    const keepRulesOnError = async (what: string, err: unknown): Promise<BlockStatus> => {
      console.warn(`[nook-bg] could not load ${what}; keeping existing blocking rules`, err);
      try {
        await ensureAlarms();
      } catch {
        /* best-effort retry scheduling via heartbeat */
      }
      let previous: BlockStatus | undefined;
      try {
        previous = (await chrome.storage.local.get(BLOCK_STATUS_KEY))[BLOCK_STATUS_KEY] as BlockStatus | undefined;
      } catch {
        /* ignore */
      }
      let existingRuleCount = 0;
      try {
        existingRuleCount = (await chrome.declarativeNetRequest.getDynamicRules()).length;
      } catch {
        /* ignore */
      }
      const status: BlockStatus = {
        blockerEnabled: previous?.blockerEnabled ?? false,
        focusActive,
        scheduleActive: previous?.scheduleActive ?? false,
        paused,
        pauseUntil: paused ? pauseUntil : null,
        activeCount: previous?.activeCount ?? existingRuleCount,
        enabledCount: previous?.enabledCount ?? 0,
        permissionGranted: previous?.permissionGranted ?? true,
        pauseMinutes: previous?.pauseMinutes ?? 5,
        error: `Couldn’t load ${what}. Existing blocking rules were kept; retrying automatically.`,
        updatedAt: now,
      };
      try {
        await chrome.storage.local.set({ [BLOCK_STATUS_KEY]: status });
      } catch {
        /* ignore */
      }
      return status;
    };

    let blocker: BlockerSettings;
    try {
      blocker = await getSettingStrict('blocker');
    } catch (err) {
      return keepRulesOnError('blocker settings', err);
    }

    // Only the domains the user explicitly blocked (and granted access to) are matched.
    let grantedOrigins: string[] = [];
    let allUrls = false;
    try {
      const perms = await chrome.permissions.getAll();
      grantedOrigins = perms.origins ?? [];
      allUrls = grantedOrigins.includes('<all_urls>') || grantedOrigins.includes('*://*/*');
    } catch {
      allUrls = true;
    }
    const hasHostForDomain = (domain: string): boolean => {
      if (allUrls) return true;
      return grantedOrigins.some((pattern) => {
        if (pattern === 'http://*/*' || pattern === 'https://*/*') return true;
        const m = /^[a-z*]+:\/\/([^/]+)\//.exec(pattern);
        if (!m) return false;
        const host = m[1].toLowerCase();
        if (host.startsWith('*.')) {
          const base = host.slice(2);
          return domain === base || domain.endsWith(`.${base}`);
        }
        return domain === host || domain.endsWith(`.${host}`);
      });
    };
    let permissionGranted = true;

    let rows: { id: number; domain: string; rule_id: number; block_mode: BlockMode }[];
    try {
      rows = await dbRpc('query', {
        sql: 'SELECT id, domain, rule_id, block_mode FROM blocked_domains WHERE is_enabled = 1 ORDER BY id ASC',
      });
    } catch (err) {
      return keepRulesOnError('blocked sites', err);
    }

    const scheduleActive = isBlockScheduleActive(now, blocker);
    const rules: chrome.declarativeNetRequest.Rule[] = [];
    const activeDomains: string[] = [];
    const seenRuleIds = new Set<number>();
    let activeCount = 0;

    if (blocker.enabled && !paused) {
      for (const row of rows) {
        const reasonActive =
          row.block_mode === 'always' ||
          (row.block_mode === 'focus_only' && focusActive) ||
          (row.block_mode === 'schedule' && scheduleActive);
        if (!reasonActive) continue;
        activeCount++;
        const domain = sanitizeDomain(row.domain);
        if (!domain) continue;
        if (!hasHostForDomain(domain)) {
          permissionGranted = false;
          continue;
        }
        const id = Number(row.rule_id);
        if (!Number.isInteger(id) || id < 1 || seenRuleIds.has(id)) continue;
        seenRuleIds.add(id);
        activeDomains.push(domain);
        rules.push({
          id,
          priority: 1,
          // Pass the original URL to the blocked page via the fragment so it
          // can show the correct domain and resume it after a pause.
          action: {
            type: 'redirect' as chrome.declarativeNetRequest.RuleActionType,
            redirect: { regexSubstitution: `${chrome.runtime.getURL('blocked.html')}#url=\\0` },
          },
          condition: {
            regexFilter: '^https?://.*',
            requestDomains: [domain],
            resourceTypes: ['main_frame' as chrome.declarativeNetRequest.ResourceType],
          },
        });
      }
    }

    try {
      const existing = await chrome.declarativeNetRequest.getDynamicRules();
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existing.map((r) => r.id),
        addRules: rules,
      });
    } catch (err) {
      console.warn('[nook-bg] declarativeNetRequest update failed', err);
    }

    // Tabs that are already open on a newly-active blocked domain should not
    // stay usable; redirect them now (new navigations are handled by DNR).
    if (activeDomains.length) {
      await redirectOpenBlockedTabs(activeDomains);
    }

    const status: BlockStatus = {
      blockerEnabled: blocker.enabled,
      focusActive,
      scheduleActive,
      paused,
      pauseUntil: paused ? pauseUntil : null,
      activeCount,
      enabledCount: rows.length,
      permissionGranted,
      pauseMinutes: Math.max(1, Math.min(60, Math.round(Number(blocker.pauseMinutes) || 5))),
      error: null,
      updatedAt: now,
    };
    try {
      await chrome.storage.local.set({ [BLOCK_STATUS_KEY]: status });
    } catch {
      /* ignore */
    }
    await updateBadge(timer);
    return status;
  };
  const next = blockerSyncChain.then(run, run);
  blockerSyncChain = next.catch(() => {});
  return next;
}

interface BlockStatus {
  blockerEnabled: boolean;
  focusActive: boolean;
  scheduleActive: boolean;
  paused: boolean;
  pauseUntil: number | null;
  activeCount: number;
  enabledCount: number;
  permissionGranted: boolean;
  pauseMinutes: number;
  error: string | null;
  updatedAt: number;
}

async function getBlockStatus(forceSync = false): Promise<BlockStatus> {
  if (!forceSync) {
    const data = await chrome.storage.local.get(BLOCK_STATUS_KEY);
    const status = data[BLOCK_STATUS_KEY] as BlockStatus | undefined;
    if (status && Date.now() - status.updatedAt < 15000) return status;
  }
  return syncBlockRules();
}

async function pauseBlocking(minutes?: number): Promise<BlockStatus> {
  const blocker = await getSetting('blocker');
  const mins = Math.max(1, Math.min(60, Number(minutes ?? blocker.pauseMinutes ?? 5)));
  const until = Date.now() + mins * 60000;
  await chrome.storage.local.set({ [TIMER_PAUSE_KEY]: until });
  try {
    await chrome.alarms.clear(PAUSE_END_ALARM);
    await chrome.alarms.create(PAUSE_END_ALARM, { when: until + 300 });
  } catch {
    /* ignore */
  }
  return syncBlockRules();
}

/* ------------------------------------------------------------------ */
/* Opt-in metric endpoint polling                                      */
/* ------------------------------------------------------------------ */

function extractJsonPath(data: any, path: string | null): unknown {
  if (!path || !path.trim()) {
    return typeof data === 'number' ? data : data?.value ?? data?.count ?? undefined;
  }
  const parts = path
    .trim()
    .replace(/^\$\.?/, '')
    .split(/[.[\]]+/)
    .filter(Boolean);
  let cur = data;
  for (const part of parts) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

async function pollMetricSources(force = false): Promise<{ polled: number; failed: number }> {
  let rows: any[] = [];
  try {
    rows = await dbRpc('query', {
      sql: `SELECT ms.metric_id, ms.endpoint, ms.value_path, ms.interval_minutes, ms.last_polled_at, ms.last_error, m.label
            FROM metric_sources ms JOIN metrics m ON m.id = ms.metric_id
            WHERE ms.is_enabled = 1`,
    });
  } catch {
    return { polled: 0, failed: 0 };
  }
  let polled = 0;
  let failed = 0;
  const now = Date.now();
  for (const row of rows) {
    const intervalMs = Math.max(1, Number(row.interval_minutes) || 15) * 60000;
    if (!force && row.last_polled_at && now - Number(row.last_polled_at) < intervalMs) continue;
    try {
      const res = await fetch(String(row.endpoint), { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const raw = extractJsonPath(json, row.value_path ?? null);
      const value = typeof raw === 'boolean' ? (raw ? 1 : 0) : Number(raw);
      if (!Number.isFinite(value)) throw new Error('JSON path did not resolve to a number');
      await dbRpc('batch', {
        operations: [
          { sql: 'UPDATE metrics SET current_value = ?, updated_at = ? WHERE id = ?', params: [value, now, row.metric_id] },
          { sql: 'INSERT INTO metric_history (metric_id, value, recorded_at) VALUES (?, ?, ?)', params: [row.metric_id, value, now] },
          { sql: 'UPDATE metric_sources SET last_polled_at = ?, last_error = NULL WHERE metric_id = ?', params: [now, row.metric_id] },
        ],
      });
      polled++;
    } catch (err: any) {
      failed++;
      const message = String(err?.message ?? err).slice(0, 240);
      await dbRpc('run', {
        sql: 'UPDATE metric_sources SET last_polled_at = ?, last_error = ? WHERE metric_id = ?',
        params: [now, message, row.metric_id],
      }).catch(() => {});
    }
  }
  if (polled || failed) await bumpDataRev('metrics-poll');
  return { polled, failed };
}

/* ------------------------------------------------------------------ */
/* Heartbeat + message router                                          */
/* ------------------------------------------------------------------ */

async function runHeartbeat(): Promise<void> {
  try {
    await ensureAlarms();
    await checkTimerCompletion();
    await syncBlockRules();
    await pollMetricSources(false);
    const state = await readTimer();
    await updateBadge(state);
  } catch (err) {
    console.warn('[nook-bg] heartbeat error', err);
  }
}

async function handleBackgroundMessage(message: any): Promise<any> {
  switch (message.kind) {
    case 'db-rpc':
      return dbRpc(message.method, message.params);
    case 'timer':
      return handleTimerAction(String(message.action), message.payload);
    case 'timer-get':
      return getTimerState();
    case 'blocker-sync':
      return syncBlockRules();
    case 'blocker-status':
      return getBlockStatus(Boolean(message.force));
    case 'blocker-pause':
      return pauseBlocking(message.minutes);
    case 'chime':
      await playChime(message.chime ?? 'complete');
      return { ok: true };
    case 'metrics-poll':
      return pollMetricSources(Boolean(message.force));
    case 'notify': {
      const config = await getTimerConfig();
      await notify(String(message.title ?? 'Nook'), String(message.message ?? ''), { notifications: config.notifications });
      return { ok: true };
    }
    case 'ensure': {
      await ensureAlarms();
      await ensureOffscreen();
      return { ok: true };
    }
    default:
      throw new Error(`Unknown background request: ${String(message.kind)}`);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object' || message.target !== 'nook-bg') return;
  handleBackgroundMessage(message)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) }));
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === TIMER_COMPLETE_ALARM) {
    void checkTimerCompletion();
  } else if (alarm.name === HEARTBEAT_ALARM) {
    void runHeartbeat();
  } else if (alarm.name === PAUSE_END_ALARM) {
    void syncBlockRules();
    void bumpDataRev('blocking-resumed');
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void (async () => {
    await ensureAlarms();
    await ensureOffscreen().catch((err) => console.warn('[nook-bg] install prewarm failed', err));
    await syncBlockRules().catch(() => {});
  })();
});

chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    await ensureAlarms();
    await syncBlockRules().catch(() => {});
    await pollMetricSources(false).catch(() => {});
  })();
});

chrome.permissions.onAdded.addListener(() => {
  void syncBlockRules();
  void pollMetricSources(false);
});

chrome.permissions.onRemoved.addListener(() => {
  void syncBlockRules();
});

if (chrome.action?.onClicked) {
  chrome.action.onClicked.addListener(() => {
    void (async () => {
      try {
        const url = chrome.runtime.getURL('newtab.html');
        const existing = await chrome.tabs.query({ url });
        if (existing.length && existing[0].id != null) {
          await chrome.tabs.update(existing[0].id, { active: true });
          if (existing[0].windowId != null) await chrome.windows.update(existing[0].windowId, { focused: true });
        } else {
          await chrome.tabs.create({ url });
        }
      } catch {
        await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
      }
    })();
  });
}

if (chrome.notifications?.onClicked) {
  chrome.notifications.onClicked.addListener((notificationId) => {
    void chrome.notifications.clear(notificationId);
    void chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
  });
}

// Register the periodic heartbeat as early as possible.
void ensureAlarms();

// Keep TypeScript aware that these imported helpers are intentionally re-exported
// for future background features.
export type { SoundSettings };
