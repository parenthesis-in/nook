import { cloneDefaults } from '../../shared/defaults';
import { getDateKey } from '../../shared/date';
import type {
  AppSettings,
  BlockedDomain,
  Countdown,
  DailyGoal,
  Metric,
  MetricHistory,
  MetricSource,
  Note,
  QuickLink,
  Quote,
  TabGroup,
  TabGroupLink,
  TabStash,
  TabStashItem,
  Task,
  TaskList,
  Wallpaper,
} from '../../shared/types';
import { bundledStaticUrl, defaultWallpaperUrl } from '../assets';
import { db } from '../rpc';
import { readSnapshot, settingsFromRows } from './helpers';

/* ------------------------------------------------------------------ */
/* Initial state (synchronous snapshot for instant first paint)        */
/* ------------------------------------------------------------------ */

export function initialCoreState() {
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

export interface LoadedCore {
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

export async function loadCoreData(): Promise<LoadedCore> {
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
