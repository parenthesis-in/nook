export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Nook's day starts at the rollover hour (default 04:00). A focus set at
 * 01:30 still belongs to the previous calendar day.
 */
export function getDateKey(now: number | Date = Date.now(), rolloverHour = 0): string {
  const d = new Date(now);
  d.setHours(d.getHours() - rolloverHour);
  return toLocalDateKey(d);
}

export function getDayBounds(dateKey: string): { start: number; end: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  return { start, end: start + 24 * 60 * 60 * 1000 };
}

export function getWeekNumber(date: Date = new Date()): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function formatDateLong(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export function formatDateShort(ts: number): string {
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatTimeOfDay(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatClockParts(
  now: number,
  use24h: boolean,
  showSeconds: boolean,
): { time: string; suffix: string } {
  const d = new Date(now);
  let h = d.getHours();
  const m = pad2(d.getMinutes());
  const s = pad2(d.getSeconds());
  let suffix = '';
  if (!use24h) {
    suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
  }
  const base = use24h ? `${pad2(h)}:${m}` : `${h}:${m}`;
  return { time: showSeconds ? `${base}:${s}` : base, suffix };
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

export function formatTimer(seconds: number, forceHours = false): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0 || forceHours) return `${h}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatMinutes(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatFocusLong(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatCountdown(ms: number, mode: 'days' | 'hms' | 'progress', targetAt: number, createdAt: number): string {
  const diff = targetAt - ms;
  const abs = Math.abs(diff);
  if (mode === 'days') {
    const days = Math.floor(abs / 86400000);
    const hours = Math.floor((abs % 86400000) / 3600000);
    if (diff >= 0) {
      if (days === 0) return hours <= 0 ? 'Today' : `${hours}h`;
      return `${days}d ${hours}h`;
    }
    if (days === 0) return hours <= 0 ? 'Just now' : `${hours}h ago`;
    return `${days}d ago`;
  }
  if (mode === 'progress') {
    const span = Math.max(1, targetAt - createdAt);
    const pct = Math.max(0, Math.min(100, ((ms - createdAt) / span) * 100));
    return `${Math.floor(pct)}%`;
  }
  const d = Math.floor(abs / 86400000);
  const h = Math.floor((abs % 86400000) / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const s = Math.floor((abs % 60000) / 1000);
  if (d > 0) return `${diff < 0 ? '-' : ''}${d}d ${pad2(h)}h ${pad2(m)}m`;
  if (h > 0) return `${diff < 0 ? '-' : ''}${h}h ${pad2(m)}m ${pad2(s)}s`;
  return `${diff < 0 ? '-' : ''}${m}m ${pad2(s)}s`;
}

export function countdownProgress(now: number, targetAt: number, createdAt: number): number {
  const span = Math.max(1, targetAt - createdAt);
  return Math.max(0, Math.min(100, ((now - createdAt) / span) * 100));
}

export function formatDueDate(due: string | null): { label: string; tone: 'overdue' | 'today' | 'soon' | 'normal' } | null {
  if (!due) return null;
  const today = toLocalDateKey(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = toLocalDateKey(tomorrowDate);
  if (due < today) return { label: due === today ? 'Today' : formatShortDue(due), tone: 'overdue' };
  if (due === today) return { label: 'Today', tone: 'today' };
  if (due === tomorrow) return { label: 'Tomorrow', tone: 'soon' };
  return { label: formatShortDue(due), tone: 'normal' };
}

function formatShortDue(due: string): string {
  const [y, m, d] = due.split('-').map(Number);
  if (!y || !m || !d) return due;
  const date = new Date(y, m - 1, d);
  const now = new Date();
  const opts: Intl.DateTimeFormatOptions =
    y === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' };
  return date.toLocaleDateString('en-US', opts);
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Whether `now` falls inside a possibly-overnight window [start, end). */
export function isInTimeWindow(nowMinutes: number, start: number, end: number): boolean {
  if (start === end) return false;
  if (start < end) return nowMinutes >= start && nowMinutes < end;
  return nowMinutes >= start || nowMinutes < end;
}

/** The next timestamp at which the given window ends, starting from `now`. */
export function nextWindowEnd(now: number, start: number, end: number): number {
  const d = new Date(now);
  const cur = d.getHours() * 60 + d.getMinutes();
  const result = new Date(now);
  result.setSeconds(0, 0);
  if (start < end) {
    result.setHours(Math.floor(end / 60), end % 60, 0, 0);
  } else if (cur >= start) {
    result.setDate(result.getDate() + 1);
    result.setHours(Math.floor(end / 60), end % 60, 0, 0);
  } else {
    result.setHours(Math.floor(end / 60), end % 60, 0, 0);
  }
  return result.getTime();
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = now - ts;
  if (diff < 45000) return 'just now';
  if (diff < 3600000) return `${Math.round(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.round(diff / 3600000)}h ago`;
  if (diff < 7 * 86400000) return `${Math.round(diff / 86400000)}d ago`;
  return formatDateShort(ts);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

export function nextRecurrenceDate(dueDate: string | null, rule: string): string {
  const baseKey = dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : toLocalDateKey(new Date());
  if (rule === 'weekly') return addDaysToDateKey(baseKey, 7);
  if (rule === 'weekdays') {
    let [y, m, d] = baseKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + 1);
    while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() + 1);
    return toLocalDateKey(dt);
  }
  return addDaysToDateKey(baseKey, 1);
}

/** Converts a datetime-local input value to ms. */
export function parseDateTimeLocal(value: string): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function toDateTimeLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function weekdayShort(dow: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow] ?? '';
}
