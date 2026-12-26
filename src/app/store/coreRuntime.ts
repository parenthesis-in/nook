import type { TimerState } from '../../shared/types';
import { getAmbientEngine } from '../audio';
import { blockerSync as blockerSyncRpc } from '../rpc';
import { schedulePersist } from './helpers';
import type { AppStore, SettingKey } from './types';

/* ------------------------------------------------------------------ */
/* Timer storage listener → audio + stats + blocker                    */
/* ------------------------------------------------------------------ */

let statsRefreshTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleStatsRefresh(get: () => AppStore, delay = 400): void {
  if (statsRefreshTimer) clearTimeout(statsRefreshTimer);
  statsRefreshTimer = setTimeout(() => {
    statsRefreshTimer = null;
    void get().refreshFocusStats();
  }, delay);
}

export function applyTimerAudio(next: TimerState, prev: TimerState | null, get: () => AppStore): void {
  const engine = getAmbientEngine();
  const sound = get().settings.sound;
  const enteringFocusRun =
    next.phase === 'focus' &&
    next.status === 'running' &&
    !(prev && prev.phase === 'focus' && prev.status === 'running');
  if (next.phase === 'focus' && next.status === 'running') {
    if (enteringFocusRun) {
      engine.unlock();
      if (sound.autoPlayOnFocus) {
        const anyMix = Object.values(sound.volumes).some((v) => v > 0.001);
        engine.restoreFromBreak();
        if (!anyMix) {
          const volumes = { ...sound.volumes, rain: 0.35 };
          engine.updateSettings({ ...sound, volumes });
          void get().updateSetting('sound', { volumes });
        }
      } else if (engine.isFaded) {
        engine.restoreFromBreak();
      }
    }
  } else if (next.phase !== 'focus' && next.status === 'running') {
    if (sound.fadeOnBreak) engine.fadeForBreak();
  } else if (engine.isFaded) {
    engine.restoreFromBreak();
  }
}

export function handleTimerStorageChange(
  next: TimerState | null,
  get: () => AppStore,
  set: (partial: Partial<AppStore>) => void,
): void {
  if (!next) return;
  const prev = get().timer;
  if (prev && prev.updatedAt === next.updatedAt) return;
  set({ timer: next });
  applyTimerAudio(next, prev, get);
  schedulePersist(get);
  scheduleStatsRefresh(get, 300);
  if (prev && (prev.status !== next.status || prev.phase !== next.phase)) {
    void blockerSyncRpc()
      .then((s) => set({ blockStatus: s }))
      .catch(() => {});
  }
}

export async function afterSettingsChanged<K extends SettingKey>(
  key: K,
  prev: any,
  next: any,
  set: (partial: Partial<AppStore>) => void,
  get: () => AppStore,
): Promise<void> {
  switch (key) {
    case 'sound':
      getAmbientEngine().updateSettings(next);
      break;
    case 'timer':
      void get()
        .timerSyncConfig()
        .catch(() => {});
      break;
    case 'blocker':
      void blockerSyncRpc()
        .then((s) => set({ blockStatus: s }))
        .catch((err) => console.warn('[nook] blocker sync failed', err));
      break;
    case 'weather':
      if (next.enabled) void get().refreshWeather(true);
      else set({ weatherError: null });
      break;
    case 'wallpaper':
      await get().ensureWallpaper(false, false);
      break;
    case 'focusGoal':
      await get().ensureGoal();
      break;
    case 'quotes':
      if (prev?.mode !== next?.mode) await get().ensureQuote(false);
      break;
    case 'profile':
      if (prev?.rolloverHour !== next?.rolloverHour) {
        await get().refreshAll({});
        void get().refreshFocusStats();
      }
      break;
    default:
      break;
  }
}
