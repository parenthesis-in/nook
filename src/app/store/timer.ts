import type { StateCreator } from 'zustand';
import type { BlockedDomain, BlockMode, TimerPhase, TimerState } from '../../shared/types';
import { isExtension, removeHostPermission, requestHostPermission, storageRemove } from '../platform';
import { isBlockedDomainHostStillNeeded } from '../../shared/blocker';
import {
  blockerPause as blockerPauseRpc,
  blockerStatus as blockerStatusRpc,
  blockerSync as blockerSyncRpc,
  db,
  timerCommand,
} from '../rpc';
import { applyTimerAudio, scheduleStatsRefresh } from './core';
import { TIMER_PAUSE_KEY } from '../../shared/timer';
import { notifySync, persistNow, schedulePersist } from './helpers';
import type { AppStore, TimerSlice } from './types';

export function sanitizeDomainInput(raw: string): string | null {
  let d = (raw ?? '').trim().toLowerCase();
  if (!d) return null;
  d = d
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '')
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');
  if (!d || /[\s@]/.test(d)) return null;
  if (!/^[a-z0-9\u00a1-\uffff]([a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?(\.[a-z0-9\u00a1-\uffff]([a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?)+$/i.test(d)) {
    return null;
  }
  return d;
}

export const createTimerSlice: StateCreator<AppStore, [], [], TimerSlice> = (set, get) => {
  const commitTimer = async (next: TimerState) => {
    const prev = get().timer;
    set({ timer: next });
    schedulePersist(get);
    if (!prev || prev.updatedAt !== next.updatedAt) {
      applyTimerAudio(next, prev, get);
      scheduleStatsRefresh(get, 250);
      if (!prev || prev.status !== next.status || prev.phase !== next.phase) {
        void blockerSyncRpc()
          .then((s) => set({ blockStatus: s }))
          .catch(() => {});
      }
    }
  };

  const run = async (action: string, payload?: Record<string, unknown>) => {
    try {
      const next = await timerCommand(action, payload);
      await commitTimer(next);
    } catch (err: any) {
      get().toast(`Timer: ${String(err?.message ?? err)}`, 'danger');
    }
  };

  return {
    timerStart: async (phase?: TimerPhase, taskId?: number | null) =>
      run('start', { phase, taskId: taskId === undefined ? undefined : taskId }),
    timerPause: async () => run('pause'),
    timerResume: async () => run('resume'),
    timerReset: async (record?: 'completed' | 'aborted') => run('reset', { record }),
    timerSkip: async () => run('skip'),
    timerSetTask: async (taskId) => run('set-task', { taskId }),
    timerSyncConfig: async () => {
      try {
        const next = await timerCommand('sync-config');
        set({ timer: next });
        schedulePersist(get);
      } catch (err) {
        console.warn('[nook] timer sync failed', err);
      }
    },

    updateTimerSettings: async (patch) => {
      await get().updateSetting('timer', patch);
      await get().timerSyncConfig();
    },

    /* --------------------------- blocker -------------------------- */

    addBlockedDomain: async (domainInput, mode) => {
      const domain = sanitizeDomainInput(domainInput);
      if (!domain) {
        get().toast('Enter a site like example.com — full URLs are fine too.', 'danger');
        return false;
      }
      if (get().blocked.some((b) => b.domain === domain)) {
        get().toast(`${domain} is already on your list.`);
        return false;
      }
      let granted = true;
      if (isExtension) {
        granted = await requestHostPermission([`*://*.${domain}/*`]);
      }
      const now = Date.now();
      const tempRule = -now - Math.floor(Math.random() * 100000);
      try {
        const res = await db.run(
          'INSERT INTO blocked_domains (domain, rule_id, is_enabled, block_mode, created_at) VALUES (?, ?, 1, ?, ?)',
          [domain, tempRule, mode, now],
        );
        const id = res.lastInsertRowid;
        let ruleId = 1000 + id;
        try {
          await db.run('UPDATE blocked_domains SET rule_id = ? WHERE id = ?', [ruleId, id]);
        } catch {
          const maxRow = await db.query<{ m: number | null }>('SELECT MAX(rule_id) AS m FROM blocked_domains WHERE id != ?', [id]);
          ruleId = Math.max(999, Number(maxRow[0]?.m ?? 999)) + 1;
          await db.run('UPDATE blocked_domains SET rule_id = ? WHERE id = ?', [ruleId, id]);
        }
        const row: BlockedDomain = {
          id,
          domain,
          rule_id: ruleId,
          is_enabled: 1,
          block_mode: mode,
          created_at: now,
        };
        set({ blocked: [row, ...get().blocked] });
        persistNow(get);
        notifySync('blocker');
        try {
          const status = await blockerSyncRpc();
          set({ blockStatus: status });
        } catch (err) {
          console.warn('[nook] blocker sync failed', err);
        }
        if (!granted) {
          get().toast(`${domain} was saved, but site access wasn't granted — press Grant access to activate blocking.`, 'danger');
        } else {
          const when = mode === 'focus_only' ? 'during focus sessions' : mode === 'always' ? 'always' : 'on schedule';
          get().toast(`${domain} will be blocked ${when} when Focus Blocker is on.`, 'success');
        }
        return true;
      } catch (err: any) {
        get().toast(String(err?.message ?? err), 'danger');
        return false;
      }
    },

    toggleBlockedDomain: async (id) => {
      const row = get().blocked.find((b) => b.id === id);
      if (!row) return;
      const next = row.is_enabled ? 0 : 1;
      set({ blocked: get().blocked.map((b) => (b.id === id ? { ...b, is_enabled: next } : b)) });
      await db.run('UPDATE blocked_domains SET is_enabled = ? WHERE id = ?', [next, id]);
      persistNow(get);
      notifySync('blocker');
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* ignore */
      }
    },

    setBlockedMode: async (id, mode) => {
      const row = get().blocked.find((b) => b.id === id);
      if (!row || row.block_mode === mode) return;
      set({ blocked: get().blocked.map((b) => (b.id === id ? { ...b, block_mode: mode } : b)) });
      await db.run('UPDATE blocked_domains SET block_mode = ? WHERE id = ?', [mode, id]);
      persistNow(get);
      notifySync('blocker');
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* ignore */
      }
    },

    deleteBlockedDomain: async (id) => {
      const row = get().blocked.find((b) => b.id === id);
      await db.run('DELETE FROM blocked_domains WHERE id = ?', [id]);
      const remaining = get().blocked.filter((b) => b.id !== id);
      set({ blocked: remaining });
      persistNow(get);
      notifySync('blocker');
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* ignore */
      }
      // Release the site's host permission if nothing else (other blocked
      // entries, configured weather or metric endpoints) still needs it.
      if (row && isExtension) {
        const stillNeeded = isBlockedDomainHostStillNeeded(row.domain, {
          remainingBlockedDomains: remaining.map((b) => b.domain),
          weather: get().settings.weather,
          metricEndpoints: get().metricSources.map((s) => s.endpoint),
        });
        if (!stillNeeded) {
          const removed = await removeHostPermission([`*://*.${row.domain}/*`]);
          if (removed) {
            try {
              set({ blockStatus: await blockerSyncRpc() });
            } catch {
              /* ignore */
            }
          }
        }
      }
    },

    updateBlockerSettings: async (patch) => {
      await get().updateSetting('blocker', patch);
    },

    pauseBlockingNow: async (minutes) => {
      try {
        const status = await blockerPauseRpc(minutes);
        set({ blockStatus: status });
        const mins = Math.max(1, Math.round(minutes ?? get().settings.blocker.pauseMinutes ?? 5));
        get().toast(`Blocking paused for ${mins} minute${mins === 1 ? '' : 's'}. Breathe.`);
      } catch (err: any) {
        get().toast(`Could not pause blocking: ${String(err?.message ?? err)}`, 'danger');
      }
    },

    resumeBlockingNow: async () => {
      await storageRemove(TIMER_PAUSE_KEY);
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* ignore */
      }
    },

    refreshBlockStatus: async (force = false) => {
      try {
        set({ blockStatus: await blockerStatusRpc(force) });
      } catch (err) {
        console.warn('[nook] block status failed', err);
      }
    },
  };
};
