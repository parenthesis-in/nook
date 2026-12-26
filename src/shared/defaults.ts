import type {
  AppSettings,
  SearchEngineId,
  SoundId,
  WallpaperAdjustments,
  WidgetId,
  WidgetLayout,
} from './types';
import { defaultWeatherUnitsForLocale } from './weather';

export const APP_VERSION = '1.2.5';

export const SEARCH_ENGINES: Record<
  SearchEngineId,
  { name: string; url: string; home: string }
> = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s', home: 'https://www.google.com' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', home: 'https://duckduckgo.com' },
  brave: { name: 'Brave', url: 'https://search.brave.com/search?q=%s', home: 'https://search.brave.com' },
  kagi: { name: 'Kagi', url: 'https://kagi.com/search?q=%s', home: 'https://kagi.com' },
  perplexity: { name: 'Perplexity', url: 'https://www.perplexity.ai/search?q=%s', home: 'https://www.perplexity.ai' },
  custom: { name: 'Custom', url: 'https://www.google.com/search?q=%s', home: 'https://www.google.com' },
};

export const WALLPAPER_ADJUSTMENTS_DEFAULT: WallpaperAdjustments = {
  blur: 0,
  dim: -8,
  contrast: 104,
  vignette: 28,
};

export const DEFAULT_WIDGETS: Record<WidgetId, WidgetLayout> = {
  tasks: { visible: true, rail: 'left', order: 0 },
  focusTimer: { visible: true, rail: 'right', order: 0 },
  topSites: { visible: true, rail: 'left', order: 1 },
  notes: { visible: false, rail: 'right', order: 1 },
  countdowns: { visible: false, rail: 'left', order: 2 },
  soundscapes: { visible: false, rail: 'right', order: 2 },
  tabGroups: { visible: false, rail: 'left', order: 3 },
};

export const DEFAULT_SETTINGS: AppSettings = {
  profile: {
    displayName: '',
    rolloverHour: 4,
    use24h: false,
    showSeconds: false,
    clockWeight: 'bold',
    showWeekNumber: false,
  },
  search: { engine: 'google', customUrl: 'https://www.google.com/search?q=%s' },
  focusGoal: { pullTopTask: false, activeListId: null },
  timer: {
    mode: 'pomodoro',
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    cyclesBeforeLong: 4,
    autoStartBreaks: false,
    autoStartFocus: false,
    notifications: true,
    chime: true,
  },
  blocker: {
    enabled: false,
    scheduleStart: '09:00',
    scheduleEnd: '18:00',
    scheduleDays: [1, 2, 3, 4, 5],
    pauseMinutes: 5,
  },
  sound: {
    masterVolume: 0.8,
    muted: false,
    volumes: { rain: 0, campfire: 0, forest: 0, cafe: 0, brown: 0, white: 0, pink: 0 },
    autoPlayOnFocus: false,
    fadeOnBreak: true,
  },
  quotes: { mode: 'both', lastQuoteId: null, lastMantraId: null, lastBothId: null },
  wallpaper: {
    activeId: null,
    rotation: 'daily',
    lastRotationKey: null,
    lastRotationAt: null,
    adjustments: WALLPAPER_ADJUSTMENTS_DEFAULT,
  },
  balance: {
    manual: false,
    scheduleEnabled: false,
    start: '19:00',
    end: '07:00',
    weekends: true,
    overrideUntil: null,
    workGroupIds: [],
  },
  layout: {
    widgets: DEFAULT_WIDGETS,
    showDock: true,
    showDockLabels: false,
    showSearch: true,
    showQuotes: true,
    showMetrics: true,
    accent: 'sunrise',
    fontPair: 'sans',
    contrastBoost: false,
    wallpaperQuickButton: true,
  },
  weather: {
    enabled: false,
    provider: 'open-meteo',
    city: '',
    lat: null,
    lon: null,
    apiKey: '',
    units: defaultWeatherUnitsForLocale(),
    ttlMinutes: 30,
  },
  weather_cache: null,
  backup: { lastBackupAt: null, lastRestoreAt: null },
  seeded: { v1: false },
};

export function cloneDefaults(): AppSettings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as AppSettings;
}

export interface StarterWallpaper {
  title: string;
  file: string;
  opfsPath: string;
  favorite?: boolean;
}

export const STARTER_WALLPAPERS: StarterWallpaper[] = [
  {
    title: 'First Light',
    file: 'first-light.webp',
    opfsPath: '/assets/wallpapers/bundled/first-light.webp',
    favorite: true,
  },
  {
    title: 'Sea of Clouds',
    file: 'sea-of-clouds.webp',
    opfsPath: '/assets/wallpapers/bundled/sea-of-clouds.webp',
  },
  {
    title: 'Aurora Ridge',
    file: 'aurora-ridge.webp',
    opfsPath: '/assets/wallpapers/bundled/aurora-ridge.webp',
  },
  {
    title: 'Cathedral Pines',
    file: 'cathedral-pines.webp',
    opfsPath: '/assets/wallpapers/bundled/cathedral-pines.webp',
  },
  {
    title: 'Quiet Woods',
    file: 'quiet-woods.webp',
    opfsPath: '/assets/wallpapers/bundled/quiet-woods.webp',
  },
  {
    title: 'High Pass',
    file: 'high-pass.webp',
    opfsPath: '/assets/wallpapers/bundled/high-pass.webp',
  },
];

export const STARTER_BY_PATH: Record<string, StarterWallpaper> = Object.fromEntries(
  STARTER_WALLPAPERS.map((w) => [w.opfsPath, w]),
);

export function isBundledWallpaperPath(path: string): boolean {
  return Boolean(STARTER_BY_PATH[path]);
}

export const ACCENTS: Record<
  AppSettings['layout']['accent'],
  { name: string; accent: string; accentSoft: string; accentDeep: string; swatch: string[] }
> = {
  sunrise: {
    name: 'Arched Sunrise',
    accent: '#e7a76c',
    accentSoft: '#f6c896',
    accentDeep: '#b8763f',
    swatch: ['#e7a76c', '#f6c896', '#1e262e'],
  },
  slate: {
    name: 'Slate',
    accent: '#9db4c8',
    accentSoft: '#c9d8e4',
    accentDeep: '#647d92',
    swatch: ['#9db4c8', '#c9d8e4', '#1e262e'],
  },
  sage: {
    name: 'Sage',
    accent: '#9db38f',
    accentSoft: '#c9d8bd',
    accentDeep: '#677e5c',
    swatch: ['#9db38f', '#c9d8bd', '#1e262e'],
  },
  sand: {
    name: 'Sand',
    accent: '#d8c19a',
    accentSoft: '#efe0c1',
    accentDeep: '#a58a5e',
    swatch: ['#d8c19a', '#efe0c1', '#1e262e'],
  },
  monochrome: {
    name: 'Monochrome',
    accent: '#e9e5dd',
    accentSoft: '#ffffff',
    accentDeep: '#a29d94',
    swatch: ['#e9e5dd', '#ffffff', '#1e262e'],
  },
};

export const FONT_PAIRS: Record<
  AppSettings['layout']['fontPair'],
  { name: string; ui: string; display: string; quote: string; mono: string; description: string }
> = {
  sans: {
    name: 'Sans',
    ui: "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
    display: "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
    quote: "'Fraunces Variable', 'Fraunces', Georgia, serif",
    mono: "'JetBrains Mono Variable', ui-monospace, monospace",
    description: 'Clean and quiet',
  },
  serif: {
    name: 'Serif',
    ui: "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
    display: "'Fraunces Variable', 'Fraunces', Georgia, serif",
    quote: "'Fraunces Variable', 'Fraunces', Georgia, serif",
    mono: "'JetBrains Mono Variable', ui-monospace, monospace",
    description: 'Editorial warmth',
  },
  mono: {
    name: 'Mono',
    ui: "'DM Sans Variable', 'DM Sans', system-ui, sans-serif",
    display: "'JetBrains Mono Variable', ui-monospace, monospace",
    quote: "'JetBrains Mono Variable', ui-monospace, monospace",
    mono: "'JetBrains Mono Variable', ui-monospace, monospace",
    description: 'Precise and technical',
  },
  rounded: {
    name: 'Rounded',
    ui: "'Nunito Variable', 'Nunito', system-ui, sans-serif",
    display: "'Nunito Variable', 'Nunito', system-ui, sans-serif",
    quote: "'Fraunces Variable', 'Fraunces', Georgia, serif",
    mono: "'JetBrains Mono Variable', ui-monospace, monospace",
    description: 'Soft and friendly',
  },
};

export interface SoundDef {
  id: SoundId;
  name: string;
  blurb: string;
  icon: string;
}

export const SOUND_DEFS: SoundDef[] = [
  { id: 'rain', name: 'Rain', blurb: 'Steady rain on a window', icon: 'cloud-rain' },
  { id: 'campfire', name: 'Campfire', blurb: 'Soft crackle and embers', icon: 'flame' },
  { id: 'forest', name: 'Forest', blurb: 'Wind through tall pines', icon: 'trees' },
  { id: 'cafe', name: 'Café', blurb: 'Warm room, distant murmur', icon: 'coffee' },
  { id: 'brown', name: 'Brown Noise', blurb: 'Deep, even low rumble', icon: 'waves' },
  { id: 'white', name: 'White Noise', blurb: 'Bright, uniform hush', icon: 'audio-lines' },
  { id: 'pink', name: 'Pink Noise', blurb: 'Balanced natural static', icon: 'radio' },
];

export const WIDGET_META: Record<WidgetId, { name: string; description: string }> = {
  tasks: { name: "Today's Tasks", description: 'Active list, quick add and check-offs' },
  focusTimer: { name: 'Focus Timer', description: 'Pomodoro or Flowtime at a glance' },
  topSites: { name: 'Frequently visited', description: 'Chrome’s top sites, read locally' },
  notes: { name: 'Scratchpad', description: 'Quick capture into your most recent note' },
  countdowns: { name: 'Countdowns', description: 'Upcoming milestones with a live count' },
  soundscapes: { name: 'Sound Mixer', description: 'Quick controls for your ambient mix' },
  tabGroups: { name: 'Launchers', description: 'One-click tab group shortcuts' },
};

export const PRIORITY_LABELS: Record<number, string> = {
  0: 'None',
  1: 'Low',
  2: 'Medium',
  3: 'High',
};

export const LIST_COLORS = [
  '#e7a76c',
  '#9db38f',
  '#9db4c8',
  '#d8c19a',
  '#d59b9b',
  '#b7a5d6',
  '#7fb8b0',
  '#c2a57a',
];

export const GROUP_COLORS: Record<string, string> = {
  slate: '#8c9aa8',
  amber: '#e7a76c',
  sage: '#9db38f',
  sky: '#8fb4d0',
  rose: '#d59b9b',
  violet: '#b7a5d6',
  sand: '#d8c19a',
  teal: '#7fb8b0',
};

export const STARTER_QUOTES: { type: 'quote' | 'mantra'; text: string; author: string | null; favorite?: boolean }[] = [
  { type: 'quote', text: 'Simplicity is the ultimate sophistication.', author: 'Leonardo da Vinci', favorite: true },
  { type: 'quote', text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { type: 'quote', text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { type: 'quote', text: 'Amateurs sit and wait for inspiration, the rest of us just get up and go to work.', author: 'Stephen King' },
  { type: 'quote', text: 'You do not rise to the level of your goals. You fall to the level of your systems.', author: 'James Clear' },
  { type: 'quote', text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  { type: 'quote', text: "Focus is a matter of deciding what things you're not going to do.", author: 'John Carmack' },
  { type: 'quote', text: 'The best way to predict the future is to invent it.', author: 'Alan Kay' },
  { type: 'quote', text: 'Nothing in life is to be feared, it is only to be understood.', author: 'Marie Curie' },
  { type: 'quote', text: "Whether you think you can, or you think you can't — you're right.", author: 'Henry Ford' },
  { type: 'quote', text: 'It is not that we have a short time to live, but that we waste a lot of it.', author: 'Seneca' },
  { type: 'quote', text: 'The main thing is to keep the main thing the main thing.', author: 'Stephen Covey' },
  { type: 'quote', text: 'Order and simplification are the first steps toward the mastery of a subject.', author: 'Thomas Mann' },
  { type: 'quote', text: 'Do the hard jobs first. The easy jobs will take care of themselves.', author: 'Dale Carnegie' },
  { type: 'quote', text: 'A year from now you may wish you had started today.', author: 'Karen Lamb' },
  { type: 'quote', text: 'Inspiration exists, but it has to find you working.', author: 'Pablo Picasso' },
  { type: 'quote', text: 'How we spend our days is, of course, how we spend our lives.', author: 'Annie Dillard' },
  { type: 'quote', text: 'A journey of a thousand miles begins with a single step.', author: 'Lao Tzu' },
  { type: 'quote', text: 'Quality is not an act, it is a habit.', author: 'Aristotle' },
  { type: 'quote', text: 'The only way to do great work is to love what you do.', author: 'Steve Jobs' },
  { type: 'quote', text: 'He who has a why to live can bear almost any how.', author: 'Friedrich Nietzsche' },
  { type: 'quote', text: 'Almost everything will work again if you unplug it for a few minutes, including you.', author: 'Anne Lamott' },
  { type: 'quote', text: 'The quieter you become, the more you can hear.', author: 'Ram Dass' },
  { type: 'quote', text: 'What you do every day matters more than what you do once in a while.', author: 'Gretchen Rubin' },
  { type: 'quote', text: 'Muddy water is best cleared by leaving it alone.', author: 'Alan Watts' },
  { type: 'quote', text: 'Slow is smooth, and smooth is fast.', author: 'Navy SEAL adage' },
  { type: 'mantra', text: 'One thing at a time.', author: null, favorite: true },
  { type: 'mantra', text: 'Begin before you feel ready.', author: null },
  { type: 'mantra', text: 'Breathe in. Begin again.', author: null },
  { type: 'mantra', text: 'Small steps still move the mountain.', author: null },
  { type: 'mantra', text: 'Done is better than perfect.', author: null },
  { type: 'mantra', text: 'Protect your attention.', author: null },
  { type: 'mantra', text: 'This moment is enough.', author: null },
  { type: 'mantra', text: 'Make it simple, then make it work.', author: null },
  { type: 'mantra', text: 'Quiet mind, clear work.', author: null },
  { type: 'mantra', text: 'Progress, not perfection.', author: null },
  { type: 'mantra', text: 'Stay with the next step.', author: null },
  { type: 'mantra', text: 'Less noise, more signal.', author: null },
  { type: 'mantra', text: 'Slow down to go further.', author: null },
  { type: 'mantra', text: 'Finish one thing today.', author: null },
  { type: 'mantra', text: 'Your pace is enough.', author: null },
  { type: 'mantra', text: 'Show up, then let go.', author: null },
];
