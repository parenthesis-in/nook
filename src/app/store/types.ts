import type {
  AppSettings,
  BlockMode,
  BlockedDomain,
  Countdown,
  CountdownMode,
  DailyGoal,
  DbStats,
  FocusStats,
  JsonBackup,
  Metric,
  MetricHistory,
  MetricSource,
  ModalName,
  Note,
  NoteRevision,
  QuickLink,
  Quote,
  SettingKey,
  TabGroup,
  TabGroupLink,
  TabStash,
  TabStashItem,
  Task,
  TaskList,
  TimerPhase,
  TimerState,
  Toast,
  Wallpaper,
  WallpaperAdjustments,
  WallpaperRotation,
  WidgetId,
} from '../../shared/types';

export interface BlockStatusInfo {
  blockerEnabled: boolean;
  focusActive: boolean;
  scheduleActive: boolean;
  paused: boolean;
  pauseUntil: number | null;
  activeCount: number;
  enabledCount: number;
  permissionGranted: boolean;
  pauseMinutes?: number;
  error?: string | null;
  updatedAt: number;
  webPreview?: boolean;
}

export interface StorageInfo {
  usage: number;
  quota: number;
  assetCount: number;
  assetBytes: number;
}

export type SettingsPatch<K extends SettingKey> = Partial<AppSettings[K]>;

export interface CoreSlice {
  /* lifecycle */
  booted: boolean;
  initStarted: boolean;
  dbError: string | null;
  syncing: boolean;

  /* data */
  settings: AppSettings;
  lists: TaskList[];
  tasks: Task[];
  goal: DailyGoal | null;
  quotes: Quote[];
  displayQuote: Quote | null;
  displayMantra: Quote | null;
  quoteDayKey: string;
  wallpapers: Wallpaper[];
  activeWallpaper: Wallpaper | null;
  wallpaperUrl: string;
  notes: Note[];
  activeNoteId: number | null;
  noteRevisions: NoteRevision[];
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
  timer: TimerState | null;
  blockStatus: BlockStatusInfo | null;
  focusStats: FocusStats | null;
  dbStats: DbStats | null;
  integrity: { ok: boolean; messages: string[]; foreignKeyIssues: number } | null;
  storageInfo: StorageInfo | null;
  weatherLoading: boolean;
  weatherError: string | null;

  /* ui */
  modal: ModalName;
  modalTab: string | null;
  paletteOpen: boolean;
  focusOverlay: boolean;
  toasts: Toast[];

  /* core actions */
  init: () => Promise<void>;
  refreshAll: (opts?: { firstLoad?: boolean; rotate?: boolean }) => Promise<void>;
  updateSetting: <K extends SettingKey>(key: K, patch: Partial<AppSettings[K]>) => Promise<void>;
  setModal: (modal: ModalName, tab?: string | null) => void;
  setPaletteOpen: (open: boolean) => void;
  setFocusOverlay: (open: boolean) => void;
  toast: (message: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
  setActiveNote: (id: number | null) => Promise<void>;
  ensureGoal: () => Promise<void>;
  ensureQuote: (force?: boolean) => Promise<void>;
  cycleQuote: () => Promise<void>;
  ensureWallpaper: (rotateForNewTab?: boolean, forceRotate?: boolean) => Promise<void>;
  rotateWallpaper: () => Promise<void>;
  setWallpaper: (id: number) => Promise<void>;
  addCustomWallpaper: (file: File, title?: string) => Promise<boolean>;
  /** Fetch a direct image URL (with the user's permission for that site) and save it locally. */
  addWallpaperFromUrl: (url: string, title?: string) => Promise<boolean>;
  toggleFavoriteWallpaper: (id: number) => Promise<void>;
  toggleHideWallpaper: (id: number) => Promise<void>;
  deleteWallpaper: (id: number) => Promise<void>;
  updateWallpaperAdjustments: (patch: Partial<WallpaperAdjustments>) => Promise<void>;
  setWallpaperRotation: (rotation: WallpaperRotation) => Promise<void>;
  refreshFocusStats: () => Promise<void>;
  refreshWeather: (force?: boolean) => Promise<void>;
  toggleBalanceManual: (manual?: boolean) => Promise<void>;
  overrideBalance: (minutes: number) => Promise<void>;
  resetBalanceOverride: () => Promise<void>;
  toggleWidgetVisible: (id: WidgetId) => Promise<void>;
  setWidgetRail: (id: WidgetId, rail: 'left' | 'right') => Promise<void>;
  /** Move a widget to a rail at a specific position (index counts the other widgets on that rail). */
  moveWidgetTo: (id: WidgetId, rail: 'left' | 'right', index: number) => Promise<void>;
  moveWidgetOrder: (id: WidgetId, dir: -1 | 1) => Promise<void>;
}

export interface TasksSlice {
  addList: (name: string, color: string | null) => Promise<TaskList | null>;
  updateList: (id: number, patch: { name?: string; color?: string | null }) => Promise<void>;
  deleteList: (id: number) => Promise<void>;
  addTask: (input: {
    title: string;
    listId?: number | null;
    dueDate?: string | null;
    priority?: number;
    notes?: string | null;
    recurrenceRule?: string | null;
    parentTaskId?: number | null;
  }) => Promise<Task | null>;
  updateTask: (
    id: number,
    patch: Partial<
      Pick<Task, 'title' | 'notes' | 'priority' | 'due_date' | 'recurrence_rule' | 'list_id' | 'parent_task_id' | 'sort_order'>
    >,
  ) => Promise<void>;
  toggleTask: (id: number) => Promise<void>;
  deleteTask: (id: number) => Promise<void>;
  reorderTasks: (orderedIds: number[]) => Promise<void>;
  promoteToToday: (id: number) => Promise<void>;
  setActiveList: (id: number) => Promise<void>;
  setGoalTitle: (title: string) => Promise<void>;
  toggleGoal: () => Promise<void>;
}

export interface NotesSlice {
  createNote: (initial?: { title?: string; body_md?: string }) => Promise<number | null>;
  saveNote: (id: number, patch: { title?: string; body_md?: string }, opts?: { touchRevision?: boolean }) => Promise<void>;
  deleteNote: (id: number) => Promise<void>;
  togglePinNote: (id: number) => Promise<void>;
  loadRevisions: (noteId: number) => Promise<void>;
  restoreRevision: (noteId: number, revisionId: number) => Promise<void>;
  deleteRevision: (revisionId: number) => Promise<void>;
  addCountdown: (input: { title: string; targetAt: number; mode: CountdownMode; pinned?: boolean }) => Promise<void>;
  updateCountdown: (
    id: number,
    patch: Partial<Pick<Countdown, 'title' | 'target_at' | 'display_mode' | 'is_pinned'>>,
  ) => Promise<void>;
  deleteCountdown: (id: number) => Promise<void>;
  togglePinCountdown: (id: number) => Promise<void>;
  addQuote: (type: 'quote' | 'mantra', text: string, author?: string | null) => Promise<void>;
  updateQuote: (id: number, patch: { text?: string; author?: string | null; type?: 'quote' | 'mantra' }) => Promise<void>;
  deleteQuote: (id: number) => Promise<void>;
  toggleFavoriteQuote: (id: number) => Promise<void>;
}

export interface TimerSlice {
  timerStart: (phase?: TimerPhase, taskId?: number | null) => Promise<void>;
  timerPause: () => Promise<void>;
  timerResume: () => Promise<void>;
  timerReset: (record?: 'completed' | 'aborted') => Promise<void>;
  timerSkip: () => Promise<void>;
  timerSetTask: (taskId: number | null) => Promise<void>;
  timerSyncConfig: () => Promise<void>;
  updateTimerSettings: (patch: Partial<AppSettings['timer']>) => Promise<void>;
  addBlockedDomain: (domain: string, mode: BlockMode) => Promise<boolean>;
  toggleBlockedDomain: (id: number) => Promise<void>;
  setBlockedMode: (id: number, mode: BlockMode) => Promise<void>;
  deleteBlockedDomain: (id: number) => Promise<void>;
  updateBlockerSettings: (patch: Partial<AppSettings['blocker']>) => Promise<void>;
  pauseBlockingNow: (minutes?: number) => Promise<void>;
  resumeBlockingNow: () => Promise<void>;
  refreshBlockStatus: (force?: boolean) => Promise<void>;
}

export interface WorkspaceSlice {
  /* tab stash */
  captureCurrentWindow: (name?: string) => Promise<void>;
  createStash: (name: string, tabs: { title: string; url: string; favicon_url?: string | null }[]) => Promise<number | null>;
  renameStash: (id: number, name: string) => Promise<void>;
  deleteStash: (id: number) => Promise<void>;
  deleteStashItem: (id: number) => Promise<void>;
  addStashItem: (stashId: number, title: string, url: string) => Promise<void>;
  restoreStash: (id: number) => Promise<void>;
  openUrl: (url: string) => Promise<void>;

  /* launchers */
  addGroup: (name: string, color: string | null) => Promise<TabGroup | null>;
  updateGroup: (id: number, patch: { name?: string; color?: string | null }) => Promise<void>;
  deleteGroup: (id: number) => Promise<void>;
  addGroupLink: (groupId: number, title: string, url: string) => Promise<void>;
  updateGroupLink: (id: number, patch: { title?: string; url?: string; group_id?: number }) => Promise<void>;
  deleteGroupLink: (id: number) => Promise<void>;
  launchGroup: (id: number) => Promise<void>;

  /* quick links */
  addQuickLink: (input: { title: string; url: string; icon?: string | null; folder?: string | null }) => Promise<void>;
  updateQuickLink: (
    id: number,
    patch: Partial<Pick<QuickLink, 'title' | 'url' | 'icon' | 'folder' | 'sort_order'>>,
  ) => Promise<void>;
  deleteQuickLink: (id: number) => Promise<void>;
  reorderQuickLinks: (orderedIds: number[]) => Promise<void>;

  /* metrics */
  reloadMetrics: () => Promise<void>;
  addMetric: (label: string, unit: string | null, currentValue: number) => Promise<Metric | null>;
  updateMetric: (id: number, patch: { label?: string; unit?: string | null; current_value?: number }) => Promise<void>;
  deleteMetric: (id: number) => Promise<void>;
  logMetricValue: (id: number, value: number) => Promise<void>;
  saveMetricSource: (
    metricId: number,
    source: { endpoint: string; value_path: string | null; interval_minutes: number; is_enabled: number },
  ) => Promise<boolean>;
  deleteMetricSource: (metricId: number) => Promise<void>;
  pollMetricsNow: () => Promise<void>;

  /* data / backups */
  exportJsonDownload: () => Promise<void>;
  exportSqliteDownload: () => Promise<void>;
  importJsonText: (text: string) => Promise<void>;
  importSqliteBytes: (bytes: ArrayBuffer) => Promise<void>;
  importTasksCsv: (text: string) => Promise<{ added: number; errors: string[] }>;
  importQuotesText: (text: string) => Promise<number>;
  factoryReset: () => Promise<void>;
  refreshDbTools: () => Promise<void>;
  runIntegrityCheck: () => Promise<void>;
  rebuildSearchIndex: () => Promise<void>;
}

/* ------------------------------------------------------------------ */
/* Encrypted sync (Google Drive / vault files)                         */
/* ------------------------------------------------------------------ */

export type SyncConflictPolicy = 'ask' | 'newest' | 'local' | 'cloud';

export interface SyncLocalSettings {
  clientId: string;
  autoSync: boolean;
  seamlessSync: boolean;
  conflictPolicy: SyncConflictPolicy;
  localChangedAt: number | null;
  deviceName: string;
  fileId: string | null;
  remoteModifiedTime: string | null;
  remoteSize: number | null;
  lastSyncAt: number | null;
  lastSyncHash: string | null;
  lastSyncDirection: 'push' | 'pull' | null;
  salt: string | null;
  kdfIterations: number;
  keyCheck: string | null;
  hint: string;
}

export interface SyncRemoteState {
  exists: boolean;
  fileId: string | null;
  modifiedTime: string | null;
  size: number | null;
}

export interface SyncConflictState {
  action: 'sync' | 'push' | 'pull';
  message: string;
  localChanged: boolean;
  remoteChanged: boolean;
  remoteModifiedTime: string | null;
}

export type SyncOutcome = 'pushed' | 'pulled' | 'up-to-date' | 'conflict' | 'error';

export interface SyncRuntimeState {
  loaded: boolean;
  unlocked: boolean;
  hasLocalVault: boolean;
  connected: boolean;
  tokenExpiresAt: number | null;
  busy: string | null;
  error: string | null;
  remote: SyncRemoteState | null;
  conflict: SyncConflictState | null;
  lastResult: string | null;
}

export interface SyncSlice {
  sync: SyncLocalSettings;
  syncRuntime: SyncRuntimeState;

  initSync: () => Promise<void>;
  saveSyncSettings: (patch: Partial<SyncLocalSettings>) => Promise<void>;
  connectGoogleDrive: (clientId: string) => Promise<boolean>;
  disconnectGoogleDrive: () => Promise<void>;
  refreshRemoteVault: () => Promise<SyncRemoteState | null>;
  deleteCloudVault: () => Promise<boolean>;
  createVault: (passphrase: string, hint?: string) => Promise<boolean>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  lockVault: () => Promise<void>;
  joinCloudVault: (passphrase: string) => Promise<boolean>;
  pushToDrive: (force?: boolean) => Promise<SyncOutcome>;
  pullFromDrive: (force?: boolean) => Promise<SyncOutcome>;
  syncNow: () => Promise<SyncOutcome>;
  exportVaultFile: () => Promise<void>;
  importVaultFile: (text: string, passphrase: string) => Promise<boolean>;
  clearSyncConflict: () => void;
  forgetLocalVault: () => Promise<void>;
  resetSyncForFactoryReset: () => Promise<void>;
}

export type AppStore = CoreSlice & TasksSlice & NotesSlice & TimerSlice & WorkspaceSlice & SyncSlice;

export interface BackupSnapshot {
  v: 1;
  settings: AppSettings;
  lists: TaskList[];
  tasks: Task[];
  goal: DailyGoal | null;
  quotes: Quote[];
  displayQuote: Quote | null;
  displayMantra: Quote | null;
  quoteDayKey: string;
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
  timer: TimerState | null;
  focusStats: FocusStats | null;
}

export type { JsonBackup, SettingKey };
