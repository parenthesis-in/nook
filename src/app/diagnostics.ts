/**
 * Lightweight, session-only diagnostic log for the "Report a bug" flow.
 * Nothing is persisted to disk and nothing is sent anywhere automatically.
 */
import { APP_VERSION } from '../shared/defaults';

export type LogLevel = 'error' | 'warn' | 'info';

export interface AppLogEntry {
  t: number;
  level: LogLevel;
  scope: string;
  message: string;
}

const MAX_LOGS = 120;
const entries: AppLogEntry[] = [];
let installed = false;

function sanitize(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***')
    .replace(/((?:access_token|refresh_token|id_token|api_key|apikey|key)=)[^&\s"']+/gi, '$1***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

function formatArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) {
    const stack = arg.stack
      ? arg.stack
          .split('\n')
          .slice(1, 4)
          .map((line) => line.trim())
          .join(' | ')
      : '';
    return `${arg.name}: ${arg.message}${stack ? ` | ${stack}` : ''}`;
  }
  if (arg === null) return 'null';
  if (typeof arg === 'undefined') return 'undefined';
  if (typeof arg === 'object') {
    try {
      return JSON.stringify(arg);
    } catch {
      return Object.prototype.toString.call(arg);
    }
  }
  return String(arg);
}

export function addLog(level: LogLevel, scope: string, ...args: unknown[]): void {
  const message = sanitize(args.map(formatArg).join(' '));
  if (!message) return;
  entries.push({ t: Date.now(), level, scope, message });
  if (entries.length > MAX_LOGS) entries.splice(0, entries.length - MAX_LOGS);
}

export function getRecentLogs(): AppLogEntry[] {
  return entries.slice();
}

export function logCount(): number {
  return entries.length;
}

export function formatLogsForReport(maxEntries = 80, maxLineLength = 300): string {
  const recent = entries.slice(-maxEntries);
  if (!recent.length) return '(no logs recorded this session)';
  return recent
    .map((entry) => {
      const line = `[${new Date(entry.t).toISOString()}] ${entry.level.toUpperCase()} ${entry.scope}: ${entry.message}`;
      return line.length > maxLineLength ? `${line.slice(0, maxLineLength - 1)}…` : line;
    })
    .join('\n');
}

/** Wrap console.error/warn and global error handlers once per page. */
export function installLogCapture(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const originalError = console.error.bind(console);
  const originalWarn = console.warn.bind(console);
  console.error = (...args: unknown[]) => {
    addLog('error', 'console', ...args);
    originalError(...args);
  };
  console.warn = (...args: unknown[]) => {
    addLog('warn', 'console', ...args);
    originalWarn(...args);
  };
  window.addEventListener('error', (event) => {
    const where = event.filename ? ` (${event.filename}:${event.lineno}:${event.colno})` : '';
    addLog('error', 'window', `${event.message || 'Unknown error'}${where}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    addLog('error', 'promise', formatArg(event.reason));
  });
  addLog('info', 'app', `Nook ${APP_VERSION} started · ${navigator.userAgent}`);
}
