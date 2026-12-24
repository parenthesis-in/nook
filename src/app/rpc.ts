import { isExtension, bgRequest } from './platform';
import type { DbStats, FocusStats, JsonBackup, LocalSearchResults, TimerState } from '../shared/types';
import { handleWebBackground } from './web-bg';

/* ------------------------------------------------------------------ */
/* Direct SQLite worker (web preview fallback / extension offscreen)   */
/* ------------------------------------------------------------------ */

interface PendingCall {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
}

let worker: Worker | null = null;
const pending = new Map<number, PendingCall>();
let seq = 0;

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('../worker/sqlite.worker.ts', import.meta.url), {
    type: 'module',
    name: 'nook-sqlite-direct',
  });
  worker.onmessage = (event: MessageEvent) => {
    const res = event.data;
    if (!res || typeof res !== 'object') return;
    const entry = pending.get(res.id);
    if (!entry) return;
    pending.delete(res.id);
    if (res.ok) entry.resolve(res.result);
    else entry.reject(new Error(res.error || 'Database request failed'));
  };
  worker.onerror = (event) => {
    console.error('[nook] sqlite worker error', event);
    for (const [, entry] of pending) entry.reject(new Error(event.message || 'SQLite worker crashed'));
    pending.clear();
    worker = null;
  };
  return worker;
}

async function callWorkerDirect(method: string, params?: unknown): Promise<any> {
  if (isExtension) {
    // In the extension, pages proxy through the service worker → offscreen worker.
    return bgRequest({ kind: 'db-rpc', method, params });
  }
  const w = getWorker();
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    w.postMessage({ kind: 'db', id, method, params });
  });
}

/**
 * Direct DB call that skips the UI-facing Web Lock. Used by the web-preview
 * background emulation, which itself plays the role of the offscreen owner.
 */
export async function directDbCall<T = any>(method: string, params?: unknown): Promise<T> {
  return callWorkerDirect(method, params) as Promise<T>;
}

/* ------------------------------------------------------------------ */
/* Locked DB RPC (Web Locks coordinate across tabs + offscreen)        */
/* ------------------------------------------------------------------ */

export async function dbCall<T = any>(
  method: string,
  params?: unknown,
  mode: 'read' | 'write' = 'read',
): Promise<T> {
  const run = () => callWorkerDirect(method, params) as Promise<T>;
  const locks = typeof navigator !== 'undefined' ? (navigator as any).locks : null;
  if (locks?.request) {
    return locks.request('nook-db', { mode: mode === 'write' ? 'exclusive' : 'shared' }, run);
  }
  return run();
}

/* Raw SQLite bytes travel as base64 strings because chrome.runtime messaging
   serializes JSON and would drop ArrayBuffers. */
function encodeBase64(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function decodeBase64(encoded: string): ArrayBuffer {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out.buffer;
}

export const db = {
  query<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return dbCall<T[]>('query', { sql, params }, 'read');
  },
  run(sql: string, params: unknown[] = []): Promise<{ changes: number; lastInsertRowid: number }> {
    return dbCall('run', { sql, params }, 'write');
  },
  batch(operations: { sql: string; params?: unknown[] }[]): Promise<{ changes: number; lastInsertRowid: number }[]> {
    return dbCall('batch', { operations }, 'write');
  },
  async exportDb(): Promise<ArrayBuffer> {
    const res = await dbCall<string | ArrayBuffer | Uint8Array>('exportDb', undefined, 'read');
    if (typeof res === 'string') return decodeBase64(res);
    if (res instanceof ArrayBuffer) return res;
    if (res instanceof Uint8Array) return new Uint8Array(res).buffer;
    throw new Error('The database export came back in an unexpected format.');
  },
  importDb(bytes: ArrayBuffer | Uint8Array): Promise<{ ok: true }> {
    return dbCall('importDb', { bytesBase64: encodeBase64(bytes) }, 'write');
  },
  exportJson(): Promise<JsonBackup> {
    return dbCall<JsonBackup>('exportJson', undefined, 'read');
  },
  importJson(backup: JsonBackup): Promise<{ ok: true }> {
    return dbCall('importJson', { backup }, 'write');
  },
  reset(): Promise<{ ok: true }> {
    return dbCall('reset', undefined, 'write');
  },
  stats(): Promise<DbStats> {
    return dbCall<DbStats>('stats', undefined, 'read');
  },
  integrityCheck(): Promise<{ ok: boolean; messages: string[]; foreignKeyIssues: number }> {
    return dbCall('integrityCheck', undefined, 'read');
  },
  searchLocal(query: string): Promise<LocalSearchResults> {
    return dbCall<LocalSearchResults>('searchLocal', { query }, 'read');
  },
  focusStats(now: number, rolloverHour: number): Promise<FocusStats> {
    return dbCall<FocusStats>('focusStats', { now, rolloverHour }, 'read');
  },
};

/* ------------------------------------------------------------------ */
/* Background feature calls (timer, blocker, etc.)                     */
/* ------------------------------------------------------------------ */

export async function ensureBackground(): Promise<void> {
  if (!isExtension) return;
  await bgRequest({ kind: 'ensure' }).catch(() => {});
}

export async function timerCommand(action: string, payload?: Record<string, unknown>): Promise<TimerState> {
  if (isExtension) return bgRequest<TimerState>({ kind: 'timer', action, payload });
  return handleWebBackground({ kind: 'timer', action, payload }, directDbCall);
}

export async function timerGet(): Promise<TimerState> {
  if (isExtension) return bgRequest<TimerState>({ kind: 'timer-get' });
  return handleWebBackground({ kind: 'timer-get' }, directDbCall);
}

export async function blockerSync(): Promise<any> {
  if (isExtension) return bgRequest({ kind: 'blocker-sync' });
  return handleWebBackground({ kind: 'blocker-sync' }, directDbCall);
}

export async function blockerStatus(force = false): Promise<any> {
  if (isExtension) return bgRequest({ kind: 'blocker-status', force });
  return handleWebBackground({ kind: 'blocker-status', force }, directDbCall);
}

export async function blockerPause(minutes?: number): Promise<any> {
  if (isExtension) return bgRequest({ kind: 'blocker-pause', minutes });
  return handleWebBackground({ kind: 'blocker-pause', minutes }, directDbCall);
}

export async function metricsPoll(force = true): Promise<{ polled: number; failed: number }> {
  if (isExtension) return bgRequest({ kind: 'metrics-poll', force });
  return handleWebBackground({ kind: 'metrics-poll', force }, directDbCall);
}

export async function playChimeRequest(chime: 'complete' | 'break' | 'breakOver' = 'complete'): Promise<void> {
  if (isExtension) {
    await bgRequest({ kind: 'chime', chime }).catch(() => {});
  }
}
