export type ISO = string;

export interface SettingRow {
  key: string;
  value_json: string;
  updated_at: number;
}

export interface DailyGoal {
  id: number;
  date_key: string;
  title: string;
  is_completed: number;
  linked_task_id: number | null;
  completed_at: number | null;
  created_at: number;
}

export interface TaskList {
  id: number;
  name: string;
  color: string | null;
  is_system: number;
  sort_order: number;
  created_at: number;
}

export interface Task {
  id: number;
  list_id: number;
  parent_task_id: number | null;
  title: string;
  notes: string | null;
  priority: number; // 0 none, 1 low, 2 medium, 3 high
  due_date: string | null;
  recurrence_rule: string | null;
  is_completed: number;
  sort_order: number;
  created_at: number;
  completed_at: number | null;
}

export type RecurrenceRule = 'daily' | 'weekly' | 'weekdays';

export interface FocusSession {
  id: number;
  mode: 'pomodoro' | 'flowtime';
  planned_seconds: number;
  actual_seconds: number;
  status: 'completed' | 'aborted';
  task_id: number | null;
  started_at: number;
  ended_at: number | null;
}

export type BlockMode = 'focus_only' | 'always' | 'schedule';

export interface BlockedDomain {
  id: number;
  domain: string;
  rule_id: number;
  is_enabled: number;
  block_mode: BlockMode;
  created_at: number;
}

export interface Note {
  id: number;
  title: string;
  body_md: string;
  is_pinned: number;
  created_at: number;
  updated_at: number;
}

export interface NoteRevision {
  id: number;
  note_id: number;
  title: string;
  body_md: string;
  created_at: number;
}

export type CountdownMode = 'days' | 'hms' | 'progress';

export interface Countdown {
  id: number;
  title: string;
  target_at: number;
  display_mode: CountdownMode;
  is_pinned: number;
  created_at: number;
}

export interface TabStash {
  id: number;
  name: string;
  created_at: number;
}

export interface TabStashItem {
  id: number;
  stash_id: number;
  title: string;
  url: string;
  favicon_url: string | null;
  sort_order: number;
}

export interface TabGroup {
  id: number;
  name: string;
  color: string | null;
  sort_order: number;
}

export interface TabGroupLink {
  id: number;
  group_id: number;
  title: string;
  url: string;
  sort_order: number;
}

export interface Quote {
  id: number;
  type: 'quote' | 'mantra';
  text: string;
  author: string | null;
  is_custom: number;
  is_favorite: number;
  created_at: number;
}

export interface Wallpaper {
  id: number;
  title: string | null;
  opfs_path: string;
  is_custom: number;
  is_favorite: number;
  is_hidden: number;
  created_at: number;
}

export interface Metric {
  id: number;
  label: string;
  current_value: number;
  unit: string | null;
  sort_order: number;
  updated_at: number;
}

export interface MetricHistory {
  id: number;
  metric_id: number;
  value: number;
  recorded_at: number;
}

export interface MetricSource {
  metric_id: number;
  endpoint: string;
  value_path: string | null;
  interval_minutes: number;
  is_enabled: number;
  last_polled_at: number | null;
  last_error: string | null;
}

export interface QuickLink {
  id: number;
  title: string;
  url: string;
  icon: string | null;
  folder: string | null;
  sort_order: number;
  created_at: number;
}

/* ------------------------------------------------------------------ */
/* Settings shapes                                                     */
/* ------------------------------------------------------------------ */

export interface ProfileSettings {
  displayName: string;
  rolloverHour: number;
  use24h: boolean;
  showSeconds: boolean;
  clockWeight: 'bold' | 'thin';
  showWeekNumber: boolean;
}

export type SearchEngineId = 'google' | 'duckduckgo' | 'brave' | 'kagi' | 'perplexity' | 'custom';

export interface SearchSettings {
  engine: SearchEngineId;
  customUrl: string;
}

export interface FocusGoalSettings {
  pullTopTask: boolean;
  activeListId: number | null;
}

export interface TimerSettings {
  mode: 'pomodoro' | 'flowtime';
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  cyclesBeforeLong: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  notifications: boolean;
  chime: boolean;
}

export interface BlockerSettings {
  enabled: boolean;
  scheduleStart: string; // HH:MM
  scheduleEnd: string; // HH:MM
  scheduleDays: number[]; // 0=Sun .. 6=Sat
  pauseMinutes: number;
}

export type SoundId = 'rain' | 'campfire' | 'forest' | 'cafe' | 'brown' | 'white' | 'pink';

export interface SoundSettings {
  masterVolume: number;
  muted: boolean;
  volumes: Record<SoundId, number>;
  autoPlayOnFocus: boolean;
  fadeOnBreak: boolean;
}

export interface QuotesSettings {
  mode: 'quote' | 'mantra' | 'both';
  lastQuoteId: number | null;
  lastMantraId: number | null;
  lastBothId: number | null;
}

export type WallpaperRotation = 'daily' | 'newtab' | 'hourly' | 'pinned';

export interface WallpaperAdjustments {
  blur: number; // px 0..20
  dim: number; // -40..40 (positive = brighter, negative = dimmer)
  contrast: number; // 80..130
  vignette: number; // 0..80
}

export interface WallpaperSettings {
  activeId: number | null;
  rotation: WallpaperRotation;
  lastRotationKey: string | null;
  lastRotationAt: number | null;
  adjustments: WallpaperAdjustments;
}

export interface BalanceSettings {
  manual: boolean;
  scheduleEnabled: boolean;
  start: string; // HH:MM
  end: string; // HH:MM
  weekends: boolean;
  overrideUntil: number | null;
  workGroupIds: number[];
}

export type WidgetId = 'tasks' | 'focusTimer' | 'topSites' | 'notes' | 'countdowns' | 'soundscapes' | 'tabGroups';

export interface WidgetLayout {
  visible: boolean;
  rail: 'left' | 'right';
  order: number;
}

export interface LayoutSettings {
  widgets: Record<WidgetId, WidgetLayout>;
  showDock: boolean;
  showDockLabels: boolean;
  showSearch: boolean;
  showQuotes: boolean;
  showMetrics: boolean;
  accent: 'sunrise' | 'slate' | 'sage' | 'sand' | 'monochrome';
  fontPair: 'sans' | 'serif' | 'mono' | 'rounded';
  contrastBoost: boolean;
  wallpaperQuickButton: boolean;
}

export interface WeatherSettings {
  enabled: boolean;
  provider: 'open-meteo' | 'openweathermap';
  city: string;
  lat: number | null;
  lon: number | null;
  apiKey: string;
  units: 'imperial' | 'metric';
  ttlMinutes: number;
}

export interface WeatherDay {
  date: string;
  code: number;
  high: number;
  low: number;
  precip?: number;
}

export interface WeatherCache {
  fetchedAt: number;
  locationLabel: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  code: number;
  isDay: boolean;
  sunrise: string;
  sunset: string;
  days: WeatherDay[];
  units: 'imperial' | 'metric';
  provider: string;
}

export interface BackupSettings {
  lastBackupAt: number | null;
  lastRestoreAt: number | null;
}

export interface AppSettings {
  profile: ProfileSettings;
  search: SearchSettings;
  focusGoal: FocusGoalSettings;
  timer: TimerSettings;
  blocker: BlockerSettings;
  sound: SoundSettings;
  quotes: QuotesSettings;
  wallpaper: WallpaperSettings;
  balance: BalanceSettings;
  layout: LayoutSettings;
  weather: WeatherSettings;
  weather_cache: WeatherCache | null;
  backup: BackupSettings;
  seeded: { v1: boolean };
}

export type SettingKey = keyof AppSettings;

/* ------------------------------------------------------------------ */
/* Timer                                                              */
/* ------------------------------------------------------------------ */

export type TimerPhase = 'focus' | 'shortBreak' | 'longBreak';

export interface TimerState {
  status: 'idle' | 'running' | 'paused';
  phase: TimerPhase;
  mode: 'pomodoro' | 'flowtime';
  durationSec: number;
  endsAt: number | null;
  startedAt: number | null;
  elapsedBeforePauseMs: number;
  cycleCount: number;
  sessionStartedAt: number | null;
  taskId: number | null;
  updatedAt: number;
}

/* ------------------------------------------------------------------ */
/* Database / RPC                                                      */
/* ------------------------------------------------------------------ */

export type SqlValue = string | number | null | Uint8Array;

export interface DbRequest {
  id: number;
  kind: 'db';
  method: string;
  params?: any;
}

export interface DbResponse {
  id: number;
  ok: boolean;
  result?: any;
  error?: string;
}

export interface TableStats {
  name: string;
  rows: number;
}

export interface DbStats {
  schemaVersion: number;
  sqliteVersion: string;
  vfs: string;
  journalMode: string;
  dbFileSize: number;
  tables: TableStats[];
}

export interface FocusStats {
  todaySeconds: number;
  weekSeconds: number;
  monthSeconds: number;
  totalSeconds: number;
  pomodoros: number;
  sessions: number;
  currentStreak: number;
  longestStreak: number;
  daily: { day: string; seconds: number; sessions: number }[];
  hourly: { dow: number; hour: number; seconds: number }[];
}

export interface SearchResult {
  kind: 'task' | 'note' | 'stash' | 'bookmark';
  id: string;
  title: string;
  subtitle: string;
  snippet?: string;
  url?: string;
  noteId?: number;
  stashId?: number;
}

export interface LocalSearchResults {
  tasks: { id: number; title: string; listName: string | null; snippet: string }[];
  notes: { id: number; title: string; snippet: string }[];
  stashes: { itemId: number; stashId: number; stashName: string; title: string; url: string }[];
}

export interface JsonBackup {
  format: 'nook-backup';
  version: 1;
  appVersion: string;
  exportedAt: number;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface Toast {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'danger';
}

export type ModalName =
  | 'tasks'
  | 'notes'
  | 'countdowns'
  | 'stash'
  | 'launchers'
  | 'sounds'
  | 'stats'
  | 'settings'
  | 'wallpapers'
  | 'quotes'
  | 'bookmarks'
  | 'timerSettings'
  | null;
