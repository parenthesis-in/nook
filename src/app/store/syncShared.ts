import { DEFAULT_VAULT_ITERATIONS } from '../../shared/vault';
import type { SyncLocalSettings, SyncRemoteState, SyncRuntimeState } from './types';

export const SYNC_SETTINGS_KEY = 'nook_sync_settings_v1';
export const SYNC_TOKEN_KEY = 'nook_sync_token_v1';
export const SYNC_KEY_KEY = 'nook_sync_key_v1';

export const DEFAULT_SYNC_SETTINGS: SyncLocalSettings = {
  clientId: '',
  autoSync: false,
  seamlessSync: false,
  conflictPolicy: 'ask',
  localChangedAt: null,
  deviceName: '',
  fileId: null,
  remoteModifiedTime: null,
  remoteSize: null,
  lastSyncAt: null,
  lastSyncHash: null,
  lastSyncDirection: null,
  salt: null,
  kdfIterations: DEFAULT_VAULT_ITERATIONS,
  keyCheck: null,
  hint: '',
};

export const INITIAL_SYNC_RUNTIME: SyncRuntimeState = {
  loaded: false,
  unlocked: false,
  hasLocalVault: false,
  connected: false,
  tokenExpiresAt: null,
  busy: null,
  error: null,
  remote: null,
  conflict: null,
  lastResult: null,
};

export interface CachedSessionKey {
  keyB64: string;
  salt: string;
  iterations: number;
}

export function normalizeLocal(raw: unknown): SyncLocalSettings {
  const src = raw && typeof raw === 'object' ? (raw as Partial<SyncLocalSettings>) : {};
  return {
    ...DEFAULT_SYNC_SETTINGS,
    ...src,
    clientId: typeof src.clientId === 'string' ? src.clientId : '',
    autoSync: Boolean(src.autoSync),
    seamlessSync: Boolean(src.seamlessSync),
    conflictPolicy: ['ask', 'newest', 'local', 'cloud'].includes(String(src.conflictPolicy))
      ? (src.conflictPolicy as SyncLocalSettings['conflictPolicy'])
      : 'ask',
    localChangedAt: typeof src.localChangedAt === 'number' && Number.isFinite(src.localChangedAt) ? src.localChangedAt : null,
    deviceName: typeof src.deviceName === 'string' ? src.deviceName : '',
    hint: typeof src.hint === 'string' ? src.hint : '',
    kdfIterations:
      typeof src.kdfIterations === 'number' && Number.isFinite(src.kdfIterations)
        ? src.kdfIterations
        : DEFAULT_VAULT_ITERATIONS,
  };
}

export function fileStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function remoteFromMeta(meta: { id: string; modifiedTime: string; size: number | null } | null): SyncRemoteState {
  return meta
    ? { exists: true, fileId: meta.id, modifiedTime: meta.modifiedTime, size: meta.size }
    : { exists: false, fileId: null, modifiedTime: null, size: null };
}

/** Reasons broadcast through notifySync that don't represent synced data changes. */
export function isIgnoredMutationReason(reason: string): boolean {
  if (!reason) return true;
  if (reason === 'restore' || reason === 'reset') return true;
  if (reason === 'setting:backup' || reason === 'setting:weather_cache') return true;
  return false;
}

/* Seamless sync runtime (one set of watchers per extension page). */
export const SEAMLESS_PUSH_DEBOUNCE_MS = 2600;
export const SEAMLESS_REMOTE_INTERVAL_MS = 30_000;
export const SEAMLESS_EVENT_THROTTLE_MS = 8_000;
