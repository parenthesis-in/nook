import type { StateCreator } from 'zustand';
import { cloneDefaults } from '../../shared/defaults';
import { getDateKey, toLocalDateKey } from '../../shared/date';
import { computeGoalSync, pickNextInPool } from '../../shared/selectors';
import { TIMER_STORAGE_KEY } from '../../shared/timer';
import type {
  AppSettings,
  BlockedDomain,
  Countdown,
  DailyGoal,
  FocusStats,
  Metric,
  MetricHistory,
  MetricSource,
  Note,
  QuickLink,
  Quote,
  SettingKey,
  TabGroup,
  TabGroupLink,
  TabStash,
  TabStashItem,
  Task,
  TaskList,
  TimerState,
  Wallpaper,
  WallpaperAdjustments,
  WallpaperRotation,
  WidgetId,
} from '../../shared/types';
import {
  bundledStaticUrl,
  defaultWallpaperUrl,
  deleteWallpaperAsset,
  ensureBundledWallpapersInOpfs,
  loadWallpaperUrl,
  saveCustomWallpaper,
} from '../assets';
import { getAmbientEngine } from '../audio';
import { addLog } from '../diagnostics';
import {
  hasHostPermission,
  isExtension,
  onStorageKeyChange,
  originPatternForUrl,
  prettyHost,
  requestHostPermission,
  storageGet,
  storageSet,
} from '../platform';
import { blockerStatus as blockerStatusRpc, blockerSync as blockerSyncRpc, db, ensureBackground, timerGet } from '../rpc';
import { fetchWeather } from '../weather';
import {
  BLOCK_STATUS_KEY,
  DATA_REV_KEY,
  SNAPSHOT_KEY,
  isPlainObject,
  notifySync,
  persistNow,
  readSnapshot,
  schedulePersist,
  setupSyncChannel,
  settingsFromRows,
  writeSetting,
} from './helpers';
import type { AppStore, CoreSlice } from './types';

/* ------------------------------------------------------------------ */
/* Initial state (synchronous snapshot for instant first paint)        */
/* ------------------------------------------------------------------ */

function initialCoreState() {
  const snap = readSnapshot();
  const settings = snap?.settings ?? cloneDefaults();
  let wallpaperUrl = defaultWallpaperUrl();
  let activeWallpaper: Wallpaper | null = null;
  if (snap?.wallpapers?.length) {
    activeWallpaper = snap.wallpapers.find((w) => w.id === settings.wallpaper.activeId) ?? null;
    if (activeWallpaper && !activeWallpaper.is_custom) {
      wallpaperUrl = bundledStaticUrl(activeWallpaper.opfs_path) ?? wallpaperUrl;
    }
  }
  return {
    settings,
    lists: snap?.lists ?? [],
    tasks: snap?.tasks ?? [],
    goal: snap?.goal ?? null,
    quotes: snap?.quotes ?? [],
    displayQuote: snap?.displayQuote ?? null,
    displayMantra: snap?.displayMantra ?? null,
    quoteDayKey: snap?.quoteDayKey ?? '',
    wallpapers: snap?.wallpapers ?? [],
    activeWallpaper,
    wallpaperUrl,
    notes: snap?.notes ?? [],
    countdowns: snap?.countdowns ?? [],
    stashes: snap?.stashes ?? [],
    stashItems: snap?.stashItems ?? [],
    groups: snap?.groups ?? [],
    groupLinks: snap?.groupLinks ?? [],
    blocked: snap?.blocked ?? [],
    quickLinks: snap?.quickLinks ?? [],
    metrics: snap?.metrics ?? [],
    metricHistory: snap?.metricHistory ?? [],
    metricSources: snap?.metricSources ?? [],
    timer: snap?.timer ?? null,
    focusStats: snap?.focusStats ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* DB loaders                                                          */
/* ------------------------------------------------------------------ */

interface LoadedCore {
  settings: AppSettings;
  lists: TaskList[];
  tasks: Task[];
  goal: DailyGoal | null;
  quotes: Quote[];
  wallpapers: Wallpaper[];
  notes: Note[];
  countdowns: Countdown[];
  stashes: TabStash[];
  stashItems: TabStashItem[];
  groups: TabGroup[];
  groupLinks: TabGroupLink[];
  blocked: BlockedDomain[];
  quickLinks: QuickLink[];
  metrics: Metric[];
  metricHistory: MetricHistory[];
  metricSources: MetricSource[];
}

async function loadCoreData(): Promise<LoadedCore> {
  const settingRows = await db.query<{ key: string; value_json: string }>('SELECT key, value_json FROM settings');
  const settings = settingsFromRows(settingRows);
  const today = getDateKey(Date.now(), settings.profile.rolloverHour);
  const historyCutoff = Date.now() - 45 * 86400000;
  const [
    lists,
    tasks,
    goalRows,
    quotes,
    wallpapers,
    notes,
    countdowns,
    stashes,
    stashItems,
    groups,
    groupLinks,
    blocked,
    quickLinks,
    metrics,
    metricHistory,
    metricSources,
  ] = await Promise.all([
    db.query<TaskList>('SELECT * FROM task_lists ORDER BY sort_order ASC, id ASC'),
    db.query<Task>('SELECT * FROM tasks ORDER BY sort_order ASC, id ASC'),
    db.query<DailyGoal>('SELECT * FROM daily_goals WHERE date_key = ? ORDER BY id DESC LIMIT 1', [today]),
    db.query<Quote>('SELECT * FROM quotes ORDER BY id ASC'),
    db.query<Wallpaper>('SELECT * FROM wallpapers ORDER BY is_custom DESC, created_at DESC, id DESC'),
    db.query<Note>('SELECT * FROM notes ORDER BY is_pinned DESC, updated_at DESC, id DESC'),
    db.query<Countdown>('SELECT * FROM countdowns ORDER BY is_pinned DESC, target_at ASC, id ASC'),
    db.query<TabStash>('SELECT * FROM tab_stashes ORDER BY created_at DESC, id DESC'),
    db.query<TabStashItem>('SELECT * FROM tab_stash_items ORDER BY sort_order ASC, id ASC'),
    db.query<TabGroup>('SELECT * FROM tab_groups ORDER BY sort_order ASC, id ASC'),
    db.query<TabGroupLink>('SELECT * FROM tab_group_links ORDER BY sort_order ASC, id ASC'),
    db.query<BlockedDomain>('SELECT * FROM blocked_domains ORDER BY id DESC'),
    db.query<QuickLink>('SELECT * FROM quick_links ORDER BY sort_order ASC, id ASC'),
    db.query<Metric>('SELECT * FROM metrics ORDER BY sort_order ASC, id ASC'),
    db.query<MetricHistory>('SELECT * FROM metric_history WHERE recorded_at >= ? ORDER BY recorded_at ASC, id ASC', [
      historyCutoff,
    ]),
    db.query<MetricSource>('SELECT * FROM metric_sources'),
  ]);
  return {
    settings,
    lists,
    tasks,
    goal: goalRows[0] ?? null,
    quotes,
    wallpapers,
    notes,
    countdowns,
    stashes,
    stashItems,
    groups,
    groupLinks,
    blocked,
    quickLinks,
    metrics,
    metricHistory,
    metricSources,
  };
}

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
  const enteringFocusRun = next.phase === 'focus' && next.status === 'running' && !(prev && prev.phase === 'focus' && prev.status === 'running');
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

function handleTimerStorageChange(next: TimerState | null, get: () => AppStore, set: (partial: Partial<AppStore>) => void): void {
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

async function afterSettingsChanged<K extends SettingKey>(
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

/* ------------------------------------------------------------------ */
/* Slice                                                               */
/* ------------------------------------------------------------------ */

let toastSeq = 0;
let copiedAssetsOnce = false;
let watcherStarted = false;

export const createCoreSlice: StateCreator<AppStore, [], [], CoreSlice> = (set, get) => ({
  booted: false,
  initStarted: false,
  dbError: null,
  syncing: false,
  ...initialCoreState(),
  noteRevisions: [],
  activeNoteId: null,
  modal: null,
  modalTab: null,
  paletteOpen: false,
  focusOverlay: false,
  toasts: [],
  blockStatus: null,
  dbStats: null,
  integrity: null,
  storageInfo: null,
  weatherLoading: false,
  weatherError: null,

  init: async () => {
    if (get().initStarted) return;
    set({ initStarted: true });
    try {
      await get().refreshAll({ firstLoad: true, rotate: true });
      const timer = await timerGet().catch(() => null);
      if (timer) set({ timer });
      set({ booted: true });
      addLog('info', 'app', 'Boot complete · SQLite database ready');
      getAmbientEngine().updateSettings(get().settings.sound);

      setupSyncChannel(() => {
        void get()
          .refreshAll({})
          .catch((err) => console.warn('[nook] sync refresh failed', err));
      });

      onStorageKeyChange(TIMER_STORAGE_KEY, (next) => handleTimerStorageChange(next, get, set));
      onStorageKeyChange(BLOCK_STATUS_KEY, (status) => {
        if (status) set({ blockStatus: status });
      });
      onStorageKeyChange(DATA_REV_KEY, () => {
        void get()
          .refreshAll({})
          .catch(() => {});
      });

      // Optional encrypted sync: load local vault/session state (and auto-sync
      // when the user opted in, Google Drive is connected and the vault is unlocked).
      void get()
        .initSync()
        .catch((err) => console.warn('[nook] initSync failed', err));

      // On-demand background services.
      void ensureBackground().catch(() => {});
      void blockerStatusRpc(false)
        .then((s) => set({ blockStatus: s }))
        .catch(() => {});
      void get().refreshFocusStats();
      void get().refreshWeather(false);

      if (!copiedAssetsOnce) {
        copiedAssetsOnce = true;
        setTimeout(() => {
          void ensureBundledWallpapersInOpfs();
        }, 1500);
      }

      if (!watcherStarted) {
        watcherStarted = true;
        // Watches for day rollover (focus goal, quote) and balance-mode override expiry.
        let lastKey = getDateKey(Date.now(), get().settings.profile.rolloverHour);
        let lastQuoteDay = get().quoteDayKey;
        setInterval(() => {
          const key = getDateKey(Date.now(), get().settings.profile.rolloverHour);
          if (key !== lastKey) {
            lastKey = key;
            void get().refreshAll({});
            void get().refreshFocusStats();
          }
          const today = toLocalDateKey(new Date());
          if (today !== lastQuoteDay && get().quoteDayKey !== today) {
            lastQuoteDay = today;
            void get().ensureQuote(false);
          }
        }, 30000);
      }
    } catch (err: any) {
      console.error('[nook] init failed', err);
      set({ booted: true, dbError: String(err?.message ?? err) });
    }
  },

  refreshAll: async (opts) => {
    set({ syncing: true });
    try {
      const data = await loadCoreData();
      set({ ...data, dbError: null });
      await get().ensureGoal();
      await get().ensureWallpaper(Boolean(opts?.firstLoad && opts?.rotate), false);
      await get().ensureQuote(false);
      schedulePersist(get);
    } finally {
      set({ syncing: false });
    }
  },

  updateSetting: async (key, patch) => {
    const prev = get().settings[key];
    let nextVal: any;
    if (isPlainObject(prev) && isPlainObject(patch)) nextVal = { ...prev, ...patch };
    else nextVal = patch;
    const settings = { ...get().settings, [key]: nextVal } as AppSettings;
    set({ settings });
    schedulePersist(get);
    try {
      await writeSetting(key, nextVal);
    } catch (err) {
      console.warn(`[nook] could not persist setting "${String(key)}"`, err);
    }
    await afterSettingsChanged(key, prev, nextVal, set, get);
    notifySync(`setting:${String(key)}`);
  },

  setModal: (modal, tab = null) => set({ modal, modalTab: modal === 'settings' ? tab ?? get().modalTab ?? 'general' : null }),
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  setFocusOverlay: (open) => set({ focusOverlay: open }),

  toast: (message, tone = 'default') => {
    const id = ++toastSeq;
    if (tone === 'danger') addLog('warn', 'ui', message);
    set({ toasts: [...get().toasts.slice(-3), { id, message, tone }] });
    setTimeout(() => get().dismissToast(id), 3800);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

  setActiveNote: async (id) => {
    set({ activeNoteId: id, noteRevisions: [] });
    if (id != null) await get().loadRevisions(id);
  },

  /* ---------------------------- goal ---------------------------- */

  ensureGoal: async () => {
    const { settings, lists, tasks, goal } = get();
    const now = Date.now();
    const today = getDateKey(now, settings.profile.rolloverHour);
    const current = goal && goal.date_key === today ? goal : null;
    if (!settings.focusGoal.pullTopTask) {
      if (goal && goal.date_key !== today) {
        // Stale manual goal belongs to a previous day; keep it in history, clear active slot.
        set({ goal: null });
        schedulePersist(get);
      }
      return;
    }
    const res = computeGoalSync({ settings, lists, tasks, currentGoal: current, now });
    if (res.action === 'delete' && current) {
      await db.run('DELETE FROM daily_goals WHERE id = ?', [current.id]);
      set({ goal: null });
      schedulePersist(get);
    } else if (res.action === 'upsert' && res.goal) {
      const g = res.goal;
      await db.run(
        `INSERT INTO daily_goals (date_key, title, is_completed, linked_task_id, completed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(date_key) DO UPDATE SET
           title = excluded.title,
           linked_task_id = excluded.linked_task_id,
           is_completed = CASE WHEN daily_goals.linked_task_id IS excluded.linked_task_id AND daily_goals.title = excluded.title THEN daily_goals.is_completed ELSE 0 END,
           completed_at = CASE WHEN daily_goals.linked_task_id IS excluded.linked_task_id AND daily_goals.title = excluded.title THEN daily_goals.completed_at ELSE NULL END`,
        [g.date_key, g.title, g.is_completed, g.linked_task_id, g.completed_at, g.created_at],
      );
      const rows = await db.query<DailyGoal>('SELECT * FROM daily_goals WHERE date_key = ? LIMIT 1', [g.date_key]);
      set({ goal: rows[0] ?? null });
      schedulePersist(get);
    } else if (current && current.id === 0) {
      set({ goal: null });
    }
  },

  /* --------------------------- quotes --------------------------- */

  ensureQuote: async (force = false) => {
    const { quotes, settings, displayQuote, displayMantra, quoteDayKey } = get();
    const mode = settings.quotes.mode;
    const today = toLocalDateKey(new Date());
    const validQuote = displayQuote ? quotes.find((q) => q.id === displayQuote.id) ?? null : null;
    const validMantra = displayMantra ? quotes.find((q) => q.id === displayMantra.id) ?? null : null;
    const modeOk =
      mode === 'mantra'
        ? validQuote?.type === 'mantra'
        : mode === 'quote'
          ? validQuote?.type === 'quote'
          : validQuote?.type === 'quote' && validMantra?.type === 'mantra';
    const needNew = force || quoteDayKey !== today || !modeOk;
    if (!needNew) {
      if (validQuote !== displayQuote || validMantra !== displayMantra) set({ displayQuote: validQuote, displayMantra: validMantra });
      return;
    }
    const quotePool = quotes.filter((q) => q.type === 'quote');
    const mantraPool = quotes.filter((q) => q.type === 'mantra');
    let nextQuote: Quote | null = null;
    let nextMantra: Quote | null = null;
    if (mode === 'quote') {
      nextQuote = pickNextInPool(quotePool, validQuote?.type === 'quote' ? validQuote.id : null);
    } else if (mode === 'mantra') {
      nextQuote = pickNextInPool(mantraPool, validQuote?.type === 'mantra' ? validQuote.id : null);
    } else {
      nextQuote = pickNextInPool(quotePool, validQuote?.type === 'quote' ? validQuote.id : null);
      nextMantra = pickNextInPool(mantraPool, validMantra?.id ?? null);
    }
    set({ displayQuote: nextQuote, displayMantra: nextMantra, quoteDayKey: today });
    const prev = settings.quotes;
    const nextQs = {
      ...prev,
      lastQuoteId: nextQuote && nextQuote.type === 'quote' ? nextQuote.id : prev.lastQuoteId,
      lastMantraId: nextQuote && nextQuote.type === 'mantra' ? nextQuote.id : nextMantra?.id ?? prev.lastMantraId,
      lastBothId: nextQuote && nextQuote.type === 'quote' ? nextQuote.id : prev.lastBothId,
    };
    if (
      nextQs.lastQuoteId !== prev.lastQuoteId ||
      nextQs.lastMantraId !== prev.lastMantraId ||
      nextQs.lastBothId !== prev.lastBothId
    ) {
      set({ settings: { ...get().settings, quotes: nextQs } });
      try {
        await writeSetting('quotes', nextQs);
      } catch {
        /* non fatal */
      }
    }
    schedulePersist(get);
  },

  cycleQuote: async () => {
    await get().ensureQuote(true);
  },

  /* ------------------------- wallpapers ------------------------- */

  ensureWallpaper: async (rotateForNewTab = false, forceRotate = false) => {
    const { wallpapers, settings } = get();
    const visible = wallpapers.filter((w) => w.is_hidden === 0);
    const currentActive = wallpapers.find((w) => w.id === settings.wallpaper.activeId && w.is_hidden === 0) ?? null;
    let target: Wallpaper | null =
      currentActive ??
      visible.find((w) => w.is_favorite === 1) ??
      visible[0] ??
      wallpapers[0] ??
      null;
    let wp = settings.wallpaper;
    const now = Date.now();
    const d = new Date(now);
    const rot = wp.rotation;
    const key =
      rot === 'daily'
        ? getDateKey(now, settings.profile.rolloverHour)
        : rot === 'hourly'
          ? `${toLocalDateKey(d)}-${d.getHours()}`
          : null;
    const shouldRotate =
      visible.length > 1 &&
      (forceRotate ||
        ((rot === 'daily' || rot === 'hourly') && key !== wp.lastRotationKey) ||
        (rotateForNewTab && rot === 'newtab'));
    let changed = false;
    if (shouldRotate) {
      const activeId = target?.id;
      const idx = activeId != null ? visible.findIndex((w) => w.id === activeId) : -1;
      const rotated = visible[(idx + 1 + visible.length) % visible.length] ?? null;
      if (rotated) target = rotated;
      wp = { ...wp, activeId: target?.id ?? wp.activeId, lastRotationKey: key, lastRotationAt: now };
      changed = true;
    } else {
      if (target && target.id !== wp.activeId) {
        wp = { ...wp, activeId: target.id };
        changed = true;
      }
      if ((rot === 'daily' || rot === 'hourly') && key && wp.lastRotationKey == null) {
        wp = { ...wp, lastRotationKey: key };
        changed = true;
      }
    }
    if (changed) {
      set({ settings: { ...get().settings, wallpaper: wp } });
      try {
        await writeSetting('wallpaper', wp);
      } catch {
        /* non fatal */
      }
    }
    let url: string | null = null;
    try {
      url = await loadWallpaperUrl(target);
    } catch {
      url = null;
    }
    set({ activeWallpaper: target, wallpaperUrl: url ?? defaultWallpaperUrl() });
    schedulePersist(get);
  },

  rotateWallpaper: async () => {
    await get().ensureWallpaper(false, true);
    notifySync('wallpaper');
  },

  setWallpaper: async (id) => {
    const state = get();
    const wp = state.wallpapers.find((w) => w.id === id);
    if (!wp) return;
    const now = Date.now();
    const d = new Date(now);
    const rot = state.settings.wallpaper.rotation;
    const key =
      rot === 'daily' ? getDateKey(now, state.settings.profile.rolloverHour) : rot === 'hourly' ? `${toLocalDateKey(d)}-${d.getHours()}` : null;
    const nextWp = { ...state.settings.wallpaper, activeId: id, lastRotationKey: key, lastRotationAt: now };
    const nextWallpaper = wp.is_hidden ? { ...wp, is_hidden: 0 } : wp;
    set({
      settings: { ...state.settings, wallpaper: nextWp },
      wallpapers: wp.is_hidden ? state.wallpapers.map((w) => (w.id === id ? nextWallpaper : w)) : state.wallpapers,
      activeWallpaper: nextWallpaper,
    });
    if (wp.is_hidden) await db.run('UPDATE wallpapers SET is_hidden = 0 WHERE id = ?', [id]).catch(() => {});
    await writeSetting('wallpaper', nextWp).catch(() => {});
    const url = await loadWallpaperUrl(nextWallpaper).catch(() => null);
    if (!url && wp.is_custom) get().toast("That image's local file is missing — try re-uploading it.", 'danger');
    set({ wallpaperUrl: url ?? defaultWallpaperUrl() });
    schedulePersist(get);
    notifySync('wallpaper');
  },

  addCustomWallpaper: async (file, title) => {
    try {
      const saved = await saveCustomWallpaper(file, title);
      const now = Date.now();
      const res = await db.run(
        'INSERT INTO wallpapers (title, opfs_path, is_custom, is_favorite, is_hidden, created_at) VALUES (?, ?, 1, 0, 0, ?)',
        [saved.title, saved.opfsPath, now],
      );
      const wp: Wallpaper = {
        id: res.lastInsertRowid,
        title: saved.title,
        opfs_path: saved.opfsPath,
        is_custom: 1,
        is_favorite: 0,
        is_hidden: 0,
        created_at: now,
      };
      set({ wallpapers: [wp, ...get().wallpapers] });
      await get().setWallpaper(wp.id);
      get().toast('Wallpaper added to your local library.', 'success');
      return true;
    } catch (err: any) {
      get().toast(String(err?.message ?? err), 'danger');
      return false;
    }
  },

  addWallpaperFromUrl: async (urlInput, title) => {
    let target: URL;
    try {
      target = new URL(urlInput.trim());
      if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('protocol');
    } catch {
      get().toast('Enter a full image URL starting with http:// or https://.', 'danger');
      return false;
    }

    // Fetching a remote image requires access to that origin. Ask for the
    // narrowest permission (just this site) on the user's click; the downloaded
    // image is stored in OPFS so future use never touches the network again.
    if (isExtension) {
      const pattern = originPatternForUrl(target.href);
      if (pattern) {
        const granted = await requestHostPermission([pattern]);
        if (!granted) {
          get().toast(`Access to ${target.hostname} wasn’t granted, so Nook can’t fetch that image.`, 'danger');
          return false;
        }
      }
    }

    try {
      const res = await fetch(target.href, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) throw new Error(`The server responded with HTTP ${res.status}.`);
      const declared = Number(res.headers.get('content-length') || 0);
      if (declared > 40 * 1024 * 1024) throw new Error('That image is larger than 40 MB. Try a smaller image.');
      const blob = await res.blob();
      if (!blob.size) throw new Error('The URL returned an empty file.');
      if (blob.size > 40 * 1024 * 1024) throw new Error('That image is larger than 40 MB. Try a smaller image.');

      const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
      let headerType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (headerType === 'image/jpg') headerType = 'image/jpeg';
      const pathExt = (target.pathname.toLowerCase().match(/\.(jpe?g|png|webp|avif)$/) || [])[1] || '';
      const extType = pathExt ? (pathExt === 'jpg' || pathExt === 'jpeg' ? 'image/jpeg' : `image/${pathExt}`) : '';
      const type = ALLOWED.includes(headerType) ? headerType : extType;
      if (!ALLOWED.includes(type)) {
        throw new Error('That URL isn’t a JPG, PNG, WebP or AVIF image.');
      }

      const rawBase =
        decodeURIComponent(target.pathname.split('/').filter(Boolean).pop() || 'wallpaper')
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9._-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60) || 'wallpaper';
      const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1];
      const file = new File([blob], `${rawBase}.${ext}`, { type });
      return await get().addCustomWallpaper(file, title?.trim() || undefined);
    } catch (err: any) {
      const message =
        err instanceof TypeError
          ? 'Couldn’t fetch that image. Check that the URL points directly to an image and allows access.'
          : String(err?.message ?? err);
      get().toast(message, 'danger');
      return false;
    }
  },

  toggleFavoriteWallpaper: async (id) => {
    const wp = get().wallpapers.find((w) => w.id === id);
    if (!wp) return;
    const next = wp.is_favorite ? 0 : 1;
    set({ wallpapers: get().wallpapers.map((w) => (w.id === id ? { ...w, is_favorite: next } : w)) });
    await db.run('UPDATE wallpapers SET is_favorite = ? WHERE id = ?', [next, id]);
    schedulePersist(get);
    notifySync('wallpapers');
  },

  toggleHideWallpaper: async (id) => {
    const wp = get().wallpapers.find((w) => w.id === id);
    if (!wp) return;
    const next = wp.is_hidden ? 0 : 1;
    set({ wallpapers: get().wallpapers.map((w) => (w.id === id ? { ...w, is_hidden: next } : w)) });
    await db.run('UPDATE wallpapers SET is_hidden = ? WHERE id = ?', [next, id]);
    if (next === 1 && get().settings.wallpaper.activeId === id) {
      await get().ensureWallpaper(false, false);
      get().toast('Hidden. Switched to the next visible wallpaper.');
    }
    schedulePersist(get);
    notifySync('wallpapers');
  },

  deleteWallpaper: async (id) => {
    const wp = get().wallpapers.find((w) => w.id === id);
    if (!wp) return;
    await db.run('DELETE FROM wallpapers WHERE id = ?', [id]);
    await deleteWallpaperAsset(wp.opfs_path);
    set({ wallpapers: get().wallpapers.filter((w) => w.id !== id) });
    if (get().settings.wallpaper.activeId === id) await get().ensureWallpaper(false, false);
    get().toast(wp.is_custom ? 'Wallpaper deleted from your library.' : 'Wallpaper removed from your library.');
    schedulePersist(get);
    notifySync('wallpapers');
  },

  updateWallpaperAdjustments: async (patch: Partial<WallpaperAdjustments>) => {
    const cur = get().settings.wallpaper.adjustments;
    await get().updateSetting('wallpaper', { adjustments: { ...cur, ...patch } });
  },

  setWallpaperRotation: async (rotation: WallpaperRotation) => {
    await get().updateSetting('wallpaper', { rotation, lastRotationKey: null });
    await get().ensureWallpaper(false, false);
    notifySync('wallpaper');
  },

  /* ---------------------- focus stats / weather ----------------- */

  refreshFocusStats: async () => {
    try {
      const { settings } = get();
      const stats = await db.focusStats(Date.now(), settings.profile.rolloverHour);
      set({ focusStats: stats });
      schedulePersist(get);
    } catch (err) {
      console.warn('[nook] focus stats failed', err);
    }
  },

  refreshWeather: async (force = false) => {
    const settings = get().settings.weather;
    if (!settings.enabled) {
      set({ weatherError: null, weatherLoading: false });
      return;
    }
    const cache = get().settings.weather_cache;
    const ttl = Math.max(5, settings.ttlMinutes || 30) * 60000;
    if (!force && cache && Date.now() - cache.fetchedAt < ttl) return;
    set({ weatherLoading: true, weatherError: null });
    try {
      if (isExtension) {
        const origins =
          settings.provider === 'open-meteo'
            ? ['https://api.open-meteo.com/*', 'https://geocoding-api.open-meteo.com/*']
            : ['https://api.openweathermap.org/*'];
        const ok = await hasHostPermission(origins);
        if (!ok) throw new Error('Weather access is not allowed yet. Open Settings → Weather and press Connect to grant access.');
      }
      const res = await fetchWeather(settings);
      let weatherSettings = get().settings.weather;
      if (res.coords) {
        weatherSettings = {
          ...weatherSettings,
          lat: res.coords.lat,
          lon: res.coords.lon,
          city: weatherSettings.city || res.coords.label,
        };
        set({ settings: { ...get().settings, weather: weatherSettings } });
        await writeSetting('weather', weatherSettings).catch(() => {});
      }
      set({ settings: { ...get().settings, weather_cache: res.cache }, weatherLoading: false, weatherError: null });
      await writeSetting('weather_cache', res.cache as any).catch(() => {});
      schedulePersist(get);
    } catch (err: any) {
      set({ weatherLoading: false, weatherError: String(err?.message ?? err) });
    }
  },

  /* --------------------------- balance -------------------------- */

  toggleBalanceManual: async (manual) => {
    const next = manual ?? !get().settings.balance.manual;
    await get().updateSetting('balance', { manual: next, overrideUntil: next ? null : get().settings.balance.overrideUntil });
  },

  overrideBalance: async (minutes) => {
    const until = Date.now() + Math.max(1, minutes) * 60000;
    await get().updateSetting('balance', { manual: false, overrideUntil: until });
  },

  resetBalanceOverride: async () => {
    await get().updateSetting('balance', { manual: false, overrideUntil: null });
  },

  /* --------------------------- widgets -------------------------- */

  toggleWidgetVisible: async (id: WidgetId) => {
    const widgets = get().settings.layout.widgets;
    const cur = widgets[id] ?? { visible: false, rail: 'right' as const, order: 99 };
    await get().updateSetting('layout', {
      widgets: { ...widgets, [id]: { ...cur, visible: !cur.visible } },
    });
  },

  setWidgetRail: async (id: WidgetId, rail) => {
    const widgets = get().settings.layout.widgets;
    const cur = widgets[id] ?? { visible: true, rail, order: 99 };
    const maxOrder = Math.max(-1, ...Object.values(widgets).filter((w) => w.rail === rail).map((w) => w.order));
    await get().updateSetting('layout', { widgets: { ...widgets, [id]: { ...cur, rail, order: maxOrder + 1 } } });
  },

  moveWidgetTo: async (id, rail, index) => {
    const widgets = get().settings.layout.widgets;
    const cur = widgets[id];
    if (!cur) return;
    const sourceRail = cur.rail;
    const next = { ...widgets };
    const sortedOnRail = (side: 'left' | 'right', exclude?: WidgetId) =>
      Object.entries(widgets)
        .filter(([wid, w]) => wid !== exclude && w.rail === side)
        .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0]))
        .map(([wid]) => wid as WidgetId);

    const targetIds = sortedOnRail(rail, id);
    const clamped = Math.max(0, Math.min(Math.round(index), targetIds.length));
    targetIds.splice(clamped, 0, id);
    targetIds.forEach((wid, i) => {
      next[wid] = { ...(widgets[wid] ?? cur), rail, order: i };
    });

    if (sourceRail !== rail) {
      sortedOnRail(sourceRail, id).forEach((wid, i) => {
        next[wid] = { ...widgets[wid], rail: sourceRail, order: i };
      });
    }
    await get().updateSetting('layout', { widgets: next });
  },

  moveWidgetOrder: async (id: WidgetId, dir) => {
    const widgets = get().settings.layout.widgets;
    const cur = widgets[id];
    if (!cur) return;
    const railItems = Object.entries(widgets)
      .filter(([, w]) => w.rail === cur.rail)
      .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0]))
      .map(([wid]) => wid as WidgetId);
    const idx = railItems.indexOf(id);
    const swapWith = idx + dir;
    if (idx < 0 || swapWith < 0 || swapWith >= railItems.length) return;
    [railItems[idx], railItems[swapWith]] = [railItems[swapWith], railItems[idx]];
    const next = { ...widgets };
    railItems.forEach((wid, i) => {
      next[wid] = { ...next[wid], rail: cur.rail, order: i };
    });
    await get().updateSetting('layout', { widgets: next });
  },
});

/* Re-exported helpers for slices that need them */
export { storageGet, storageSet, prettyHost, persistNow, notifySync, SNAPSHOT_KEY };
