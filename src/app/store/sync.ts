/**
 * Encrypted sync slice: local vault key management + encrypted .nookvault file
 * transfer. Dormant Google Drive cloud actions live in ./syncDrive.ts.
 * Device-specific sync metadata lives in chrome.storage.local (never inside
 * the synced backup), derived keys and OAuth tokens live in
 * chrome.storage.session (memory only).
 */
import type { StateCreator } from 'zustand';
import type { JsonBackup } from '../../shared/types';
import {
  DEFAULT_VAULT_ITERATIONS,
  canonicalBackupHash,
  createKeyCheck,
  decryptVault,
  decryptVaultWithPassphrase,
  deriveVaultKey,
  encryptBackupToVault,
  exportVaultKey,
  importVaultKey,
  newVaultSalt,
  parseVaultFile,
  validatePassphrase,
  verifyKeyCheck,
} from '../../shared/vault';
import { getAmbientEngine } from '../audio';
import {
  DriveError,
  downloadVaultFile,
  getVaultFileMeta,
  uploadVaultFile,
} from '../drive';
import type { GoogleToken } from '../googleAuth';
import {
  downloadText,
  sessionGet,
  sessionRemove,
  sessionSet,
  storageGet,
  storageRemove,
  storageSet,
} from '../platform';
import { blockerSync as blockerSyncRpc, db } from '../rpc';
import { createDriveActions } from './syncDrive';
import {
  DEFAULT_SYNC_SETTINGS,
  INITIAL_SYNC_RUNTIME,
  SEAMLESS_EVENT_THROTTLE_MS,
  SEAMLESS_PUSH_DEBOUNCE_MS,
  SEAMLESS_REMOTE_INTERVAL_MS,
  SYNC_KEY_KEY,
  SYNC_SETTINGS_KEY,
  SYNC_TOKEN_KEY,
  errorMessage,
  fileStamp,
  isIgnoredMutationReason,
  normalizeLocal,
  remoteFromMeta,
  type CachedSessionKey,
} from './syncShared';
import { notifySync, onLocalMutation } from './helpers';
import type {
  AppStore,
  SyncConflictState,
  SyncLocalSettings,
  SyncOutcome,
  SyncRemoteState,
  SyncRuntimeState,
  SyncSlice,
} from './types';

export {
  DEFAULT_SYNC_SETTINGS,
  INITIAL_SYNC_RUNTIME,
  SYNC_KEY_KEY,
  SYNC_SETTINGS_KEY,
  SYNC_TOKEN_KEY,
} from './syncShared';

/* Module-level cache of the imported CryptoKey for this page (raw key also in session storage). */
let keyCache: { raw: string; key: CryptoKey } | null = null;

/* Seamless sync runtime (one set of watchers per extension page). */
let watchersInstalled = false;
let seamlessPushTimer: ReturnType<typeof setTimeout> | null = null;
let seamlessRemoteTimer: ReturnType<typeof setInterval> | null = null;
let localStampTimer: ReturnType<typeof setTimeout> | null = null;
let lastSeamlessEventAt = 0;
let suppressLocalSignals = false;

export const createSyncSlice: StateCreator<AppStore, [], [], SyncSlice> = (set, get) => {
  const setRuntime = (patch: Partial<SyncRuntimeState>) => {
    set({ syncRuntime: { ...get().syncRuntime, ...patch } });
  };

  const readLocal = async (): Promise<SyncLocalSettings> => normalizeLocal(await storageGet(SYNC_SETTINGS_KEY, null));

  const persistLocal = async (next: SyncLocalSettings): Promise<SyncLocalSettings> => {
    await storageSet(SYNC_SETTINGS_KEY, next);
    set({ sync: next });
    return next;
  };

  const patchLocal = async (patch: Partial<SyncLocalSettings>): Promise<SyncLocalSettings> => {
    return persistLocal({ ...get().sync, ...patch });
  };

  /* ------------------------------ tokens ------------------------------ */

  // TODO(login + drive sync): account login and Google Drive sync are deferred
  // to a later release. The Drive token helpers are kept for when login and
  // cloud sync return; the UI no longer exposes them.
  const readToken = async (): Promise<GoogleToken | null> => {
    const token = await sessionGet<GoogleToken>(SYNC_TOKEN_KEY, undefined as unknown as GoogleToken);
    if (!token?.accessToken || !token.expiresAt || token.expiresAt <= Date.now() + 5_000) return null;
    return token;
  };

  const clearToken = async () => {
    await sessionRemove(SYNC_TOKEN_KEY);
    setRuntime({ connected: false, tokenExpiresAt: null });
  };

  const requireToken = async (): Promise<string> => {
    const token = await readToken();
    if (!token) {
      setRuntime({ connected: false, tokenExpiresAt: null });
      throw new Error('Google Drive session expired. Reconnect to sync.');
    }
    return token.accessToken;
  };

  /* ----------------------------- vault key ---------------------------- */

  const readCachedKey = async (local: SyncLocalSettings): Promise<CryptoKey | null> => {
    if (!local.salt) return null;
    const saved = await sessionGet<CachedSessionKey>(SYNC_KEY_KEY, undefined as unknown as CachedSessionKey);
    if (!saved?.keyB64 || saved.salt !== local.salt) return null;
    if (keyCache && keyCache.raw === saved.keyB64) return keyCache.key;
    try {
      const key = await importVaultKey(saved.keyB64);
      keyCache = { raw: saved.keyB64, key };
      return key;
    } catch {
      return null;
    }
  };

  const cacheKey = async (key: CryptoKey, salt: string, iterations: number) => {
    const raw = await exportVaultKey(key);
    await sessionSet(SYNC_KEY_KEY, { keyB64: raw, salt, iterations } satisfies CachedSessionKey);
    keyCache = { raw, key };
  };

  const clearCachedKey = async () => {
    keyCache = null;
    await sessionRemove(SYNC_KEY_KEY);
  };

  const requireKey = async (): Promise<{ key: CryptoKey; local: SyncLocalSettings }> => {
    const local = get().sync;
    if (!local.salt || !local.keyCheck) {
      throw new Error('Create your encrypted vault or join your cloud vault first.');
    }
    const key = await readCachedKey(local);
    if (!key) throw new Error('Unlock your vault with its passphrase first.');
    return { key, local };
  };

  /* ------------------------------- errors ----------------------------- */

  const fail = async (err: unknown): Promise<void> => {
    if (err instanceof DriveError && err.auth) await clearToken();
    const message = errorMessage(err);
    console.warn('[nook] sync error', err);
    setRuntime({ busy: null, error: message });
    get().toast(message, 'danger');
  };

  /* --------------------------- restore helper -------------------------- */

  const restoreAfterCloudImport = async (): Promise<void> => {
    suppressLocalSignals = true;
    try {
      await get().refreshAll({ firstLoad: false });
      await get().ensureQuote(true);
      const state = get();
      const active = state.activeNoteId != null ? state.notes.find((n) => n.id === state.activeNoteId) ?? null : null;
      if (!active) await get().setActiveNote(state.notes[0]?.id ?? null);
      else await get().loadRevisions(active.id);
      await get().updateSetting('backup', { lastRestoreAt: Date.now() });
      await get().timerSyncConfig();
      try {
        set({ blockStatus: await blockerSyncRpc() });
      } catch {
        /* non-critical */
      }
      getAmbientEngine().updateSettings(get().settings.sound);
      await get().refreshFocusStats();
      await get().refreshDbTools();
      await get().refreshWeather(false);
      notifySync('restore');
    } finally {
      suppressLocalSignals = false;
    }
  };

  /* --------------------------- drive operations ------------------------ */

  const buildVault = async (
    backup: JsonBackup,
    key: CryptoKey,
    local: SyncLocalSettings,
  ): Promise<string> => {
    const vault = await encryptBackupToVault(backup, {
      key,
      salt: local.salt as string,
      iterations: local.kdfIterations,
      hint: local.hint.trim() || undefined,
      deviceName: local.deviceName.trim() || undefined,
    });
    return JSON.stringify(vault);
  };

  const uploadLocal = async (
    token: string,
    local: SyncLocalSettings,
    key: CryptoKey,
    backup: JsonBackup,
    hash: string,
    targetId: string | null,
  ): Promise<SyncRemoteState> => {
    const content = await buildVault(backup, key, local);
    const meta = await uploadVaultFile(token, content, targetId);
    const remote = remoteFromMeta(meta);
    await patchLocal({
      fileId: meta.id,
      remoteModifiedTime: meta.modifiedTime,
      remoteSize: meta.size,
      lastSyncAt: Date.now(),
      lastSyncHash: hash,
      lastSyncDirection: 'push',
      localChangedAt: null,
    });
    return remote;
  };

  const restoreFromDrive = async (
    token: string,
    local: SyncLocalSettings,
    key: CryptoKey,
    meta: { id: string; modifiedTime: string; size: number | null },
  ): Promise<{ remote: SyncRemoteState; hash: string }> => {
    const text = await downloadVaultFile(token, meta.id);
    const vault = parseVaultFile(text);
    if (vault.kdf.salt !== local.salt) {
      throw new Error(
        'This cloud vault was sealed with a different encryption key. Forget this device’s vault key, then join the cloud vault with its passphrase.',
      );
    }
    const backup = await decryptVault(vault, key);
    const backupHash = await canonicalBackupHash(backup);
    await db.importJson(backup);
    await patchLocal({
      fileId: meta.id,
      remoteModifiedTime: meta.modifiedTime,
      remoteSize: meta.size,
      lastSyncAt: Date.now(),
      lastSyncDirection: 'pull',
      lastSyncHash: backupHash,
      localChangedAt: null,
    });
    await restoreAfterCloudImport();
    // Restoring updates a few device-local settings (backup timestamp, weather
    // cache). They are excluded from the canonical hash, but recompute anyway
    // so this device is considered clean right after a pull.
    const postHash = await canonicalBackupHash(await db.exportJson());
    if (postHash !== backupHash) await patchLocal({ lastSyncHash: postHash });
    return { remote: remoteFromMeta(meta), hash: postHash };
  };

  /* ----------------------------- sync engine --------------------------- */

  const runSync = async (silent: boolean): Promise<SyncOutcome> => {
    const hadConflict = Boolean(get().syncRuntime.conflict);
    setRuntime({ busy: 'sync', error: null, conflict: null });
    try {
      const { key, local } = await requireKey();
      if (!local.salt) throw new Error('Create your encrypted vault first.');
      const token = await requireToken();
      const backup = await db.exportJson();
      const hash = await canonicalBackupHash(backup);
      const meta = await getVaultFileMeta(token, local.fileId);
      const remote = remoteFromMeta(meta);
      setRuntime({ remote });

      if (!meta) {
        const uploaded = await uploadLocal(token, local, key, backup, hash, null);
        setRuntime({ busy: null, error: null, remote: uploaded, lastResult: 'pushed', conflict: null });
        if (!silent) get().toast('Encrypted vault uploaded to Google Drive.', 'success');
        return 'pushed';
      }

      const remoteChanged = meta.modifiedTime !== local.remoteModifiedTime;
      const localDirty = local.lastSyncHash == null ? true : hash !== local.lastSyncHash;

      if (!remoteChanged && !localDirty) {
        setRuntime({ busy: null, error: null, remote, lastResult: 'up-to-date', conflict: null });
        if (!silent) get().toast('Already up to date with Google Drive.');
        return 'up-to-date';
      }

      if (localDirty && !remoteChanged) {
        const uploaded = await uploadLocal(token, local, key, backup, hash, meta.id);
        setRuntime({ busy: null, error: null, remote: uploaded, lastResult: 'pushed', conflict: null });
        if (!silent) get().toast('Changes pushed to Google Drive.', 'success');
        return 'pushed';
      }

      if (!localDirty && remoteChanged) {
        const result = await restoreFromDrive(token, local, key, meta);
        setRuntime({ busy: null, error: null, remote: result.remote, lastResult: 'pulled', conflict: null });
        if (!silent) get().toast('New changes pulled from Google Drive.', 'success');
        return 'pulled';
      }

      // Optional seamless conflict policy: auto-resolve only when the user
      // explicitly opted in to a policy other than "ask".
      if (local.seamlessSync && local.conflictPolicy !== 'ask') {
        const remoteMs = Date.parse(meta.modifiedTime) || 0;
        const localMs = local.localChangedAt ?? 0;
        const useCloud =
          local.conflictPolicy === 'cloud' ||
          (local.conflictPolicy === 'newest' && remoteMs > localMs);
        if (useCloud) {
          const result = await restoreFromDrive(token, local, key, meta);
          setRuntime({ busy: null, error: null, remote: result.remote, lastResult: 'pulled', conflict: null });
          get().toast('Sync conflict auto-resolved using the cloud version.', 'success');
          return 'pulled';
        }
        const uploaded = await uploadLocal(token, local, key, backup, hash, meta.id);
        setRuntime({ busy: null, error: null, remote: uploaded, lastResult: 'pushed', conflict: null });
        get().toast('Sync conflict auto-resolved — this device’s version was pushed to Google Drive.', 'success');
        return 'pushed';
      }

      const conflict: SyncConflictState = {
        action: 'sync',
        message: 'Both this device and Google Drive have changes since your last sync.',
        localChanged: true,
        remoteChanged: true,
        remoteModifiedTime: meta.modifiedTime,
      };
      setRuntime({ busy: null, remote, conflict, lastResult: 'conflict' });
      if (!hadConflict) {
        get().toast('Sync conflict — open Settings → Encrypted Sync to choose which version to keep.');
      }
      return 'conflict';
    } catch (err) {
      if (silent) {
        if (err instanceof DriveError && err.auth) await clearToken();
        setRuntime({ busy: null, error: errorMessage(err) });
      } else {
        await fail(err);
      }
      return 'error';
    }
  };

  /* --------------------------- seamless sync logic --------------------- */

  const persistLocalStampSoon = () => {
    if (localStampTimer) return;
    localStampTimer = setTimeout(() => {
      localStampTimer = null;
      void storageSet(SYNC_SETTINGS_KEY, get().sync).catch(() => {});
    }, 500);
  };

  const scheduleSeamlessPush = (delay = SEAMLESS_PUSH_DEBOUNCE_MS) => {
    if (seamlessPushTimer) clearTimeout(seamlessPushTimer);
    seamlessPushTimer = setTimeout(() => {
      seamlessPushTimer = null;
      void seamlessTick('change');
    }, delay);
  };

  const seamlessTick = async (source: 'change' | 'poll' | 'event' | 'init'): Promise<void> => {
    const state = get();
    const local = state.sync;
    const rt = state.syncRuntime;
    if (!local.seamlessSync) return;
    if (!rt.loaded || !rt.connected || !rt.unlocked || rt.busy || rt.conflict) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible' && source !== 'init') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (source === 'event') {
      const now = Date.now();
      if (now - lastSeamlessEventAt < SEAMLESS_EVENT_THROTTLE_MS) return;
      lastSeamlessEventAt = now;
    }
    await runSync(true);
  };

  const handleLocalMutation = (reason: string): void => {
    if (suppressLocalSignals || isIgnoredMutationReason(reason)) return;
    const local = get().sync;
    if (!local.seamlessSync || !local.salt || !local.keyCheck) return;
    // Remember *when* the local edit happened so "newest change wins" can
    // compare it with the cloud file's modifiedTime if a conflict arises.
    set({ sync: { ...local, localChangedAt: Date.now() } });
    persistLocalStampSoon();
    const rt = get().syncRuntime;
    if (rt.loaded && rt.connected && rt.unlocked) scheduleSeamlessPush();
  };

  const installSeamlessWatchers = (): void => {
    if (watchersInstalled) return;
    watchersInstalled = true;
    onLocalMutation(handleLocalMutation);
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void seamlessTick('event');
      });
      window.addEventListener('focus', () => void seamlessTick('event'));
      window.addEventListener('online', () => void seamlessTick('event'));
    }
    if (!seamlessRemoteTimer) {
      seamlessRemoteTimer = setInterval(() => {
        void seamlessTick('poll');
      }, SEAMLESS_REMOTE_INTERVAL_MS);
    }
  };

  const driveActions = createDriveActions({
    get,
    setRuntime,
    patchLocal,
    cacheKey,
    restoreAfterCloudImport,
    readToken,
    clearToken,
    requireToken,
    requireKey,
    fail,
    uploadLocal,
    restoreFromDrive,
    runSync,
    scheduleSeamlessPush,
  });

  return {
    ...driveActions,
    sync: { ...DEFAULT_SYNC_SETTINGS },
    syncRuntime: { ...INITIAL_SYNC_RUNTIME },

    initSync: async () => {
      try {
        const local = await readLocal();
        const key = await readCachedKey(local);
        set({
          sync: local,
          syncRuntime: {
            ...get().syncRuntime,
            loaded: true,
            unlocked: Boolean(key),
            hasLocalVault: Boolean(local.salt && local.keyCheck),
            // TODO(login + drive sync): Google account login and Google Drive
            // sync will be added later. Until then the UI exposes only local
            // encrypted vault files and never starts cloud connections.
            connected: false,
            tokenExpiresAt: null,
            busy: null,
            error: null,
            remote: null,
            conflict: null,
          },
        });
        // TODO(login + drive sync): re-enable automatic cloud sync + seamless
        // watchers when account login and Drive sync return:
        // installSeamlessWatchers();
        // const token = await readToken();
        // if ((local.autoSync || local.seamlessSync) && token && key) await runSync(true);
      } catch (err) {
        console.warn('[nook] sync init failed', err);
        setRuntime({ loaded: true });
      }
    },

    saveSyncSettings: async (patch) => {
      const next = await patchLocal(patch);
      if (patch.seamlessSync === false && seamlessPushTimer) {
        clearTimeout(seamlessPushTimer);
        seamlessPushTimer = null;
      }
      if (next.seamlessSync && (patch.seamlessSync !== undefined || patch.conflictPolicy !== undefined)) {
        const rt = get().syncRuntime;
        if (rt.loaded && rt.connected && rt.unlocked) scheduleSeamlessPush(250);
      }
    },

    createVault: async (passphrase, hint) => {
      setRuntime({ busy: 'create', error: null });
      try {
        const local = get().sync;
        if (local.salt && local.keyCheck) {
          throw new Error('This device already has a vault. Unlock it, or forget the local vault key first.');
        }
        const pError = validatePassphrase(passphrase);
        if (pError) throw new Error(pError);
        const salt = newVaultSalt();
        const iterations = DEFAULT_VAULT_ITERATIONS;
        const key = await deriveVaultKey(passphrase, salt, iterations);
        const keyCheck = await createKeyCheck(key);
        await patchLocal({
          salt,
          kdfIterations: iterations,
          keyCheck,
          hint: (hint ?? '').trim(),
          fileId: null,
          remoteModifiedTime: null,
          remoteSize: null,
          lastSyncHash: null,
          lastSyncAt: null,
          lastSyncDirection: null,
          localChangedAt: Date.now(),
        });
        await cacheKey(key, salt, iterations);
        setRuntime({
          busy: null,
          error: null,
          unlocked: true,
          hasLocalVault: true,
          conflict: null,
          lastResult: null,
        });
        const afterCreate = get().syncRuntime;
        if (get().sync.seamlessSync && afterCreate.connected) scheduleSeamlessPush(350);
        get().toast('Encrypted vault created. It stays on this device until you push it to Google Drive or export a vault file.', 'success');
        return true;
      } catch (err) {
        setRuntime({ busy: null, error: errorMessage(err) });
        get().toast(errorMessage(err), 'danger');
        return false;
      }
    },

    unlockVault: async (passphrase) => {
      setRuntime({ busy: 'unlock', error: null });
      try {
        const local = get().sync;
        if (!local.salt || !local.keyCheck) {
          throw new Error('No encrypted vault exists on this device yet. Create one or join your cloud vault.');
        }
        const key = await deriveVaultKey(passphrase, local.salt, local.kdfIterations);
        const valid = await verifyKeyCheck(key, local.keyCheck);
        if (!valid) throw new Error('That passphrase doesn’t unlock this vault.');
        await cacheKey(key, local.salt, local.kdfIterations);
        setRuntime({ busy: null, error: null, unlocked: true, conflict: null });
        if (local.seamlessSync && get().syncRuntime.connected) scheduleSeamlessPush(250);
        get().toast('Vault unlocked for this browser session.', 'success');
        return true;
      } catch (err) {
        setRuntime({ busy: null, error: errorMessage(err) });
        get().toast(errorMessage(err), 'danger');
        return false;
      }
    },

    lockVault: async () => {
      await clearCachedKey();
      setRuntime({ unlocked: false, conflict: null, error: null });
      get().toast('Vault locked. Your passphrase is needed again to sync.');
    },

    exportVaultFile: async () => {
      try {
        const { key, local } = await requireKey();
        if (!local.salt) throw new Error('Create your encrypted vault first.');
        const backup = await db.exportJson();
        const content = await buildVault(backup, key, local);
        downloadText(`nook-vault-${fileStamp()}.nookvault`, content, 'application/json');
        get().toast('Encrypted vault file downloaded. It needs your passphrase to open.', 'success');
      } catch (err) {
        setRuntime({ error: errorMessage(err) });
        get().toast(errorMessage(err), 'danger');
      }
    },

    importVaultFile: async (text, passphrase) => {
      setRuntime({ busy: 'import', error: null });
      try {
        if (!passphrase) throw new Error('Enter the passphrase for this vault file.');
        const { vault, backup, key } = await decryptVaultWithPassphrase(text, passphrase);
        const salt = vault.kdf.salt;
        const iterations = vault.kdf.iterations;
        const keyCheck = await createKeyCheck(key);
        await db.importJson(backup);
        await patchLocal({
          salt,
          kdfIterations: iterations,
          keyCheck,
          hint: vault.hint ?? '',
          fileId: null,
          remoteModifiedTime: null,
          remoteSize: null,
          lastSyncAt: null,
          lastSyncHash: null,
          lastSyncDirection: null,
          localChangedAt: Date.now(),
        });
        await cacheKey(key, salt, iterations);
        await restoreAfterCloudImport();
        setRuntime({
          busy: null,
          error: null,
          unlocked: true,
          hasLocalVault: true,
          remote: null,
          conflict: null,
          lastResult: null,
        });
        const afterImport = get().syncRuntime;
        if (get().sync.seamlessSync && afterImport.connected) scheduleSeamlessPush(400);
        get().toast('Encrypted vault file imported and restored to this device.', 'success');
        return true;
      } catch (err) {
        await fail(err);
        return false;
      }
    },

    clearSyncConflict: () => setRuntime({ conflict: null }),

    forgetLocalVault: async () => {
      await clearCachedKey();
      await patchLocal({
        salt: null,
        kdfIterations: DEFAULT_VAULT_ITERATIONS,
        keyCheck: null,
        hint: '',
        fileId: null,
        remoteModifiedTime: null,
        remoteSize: null,
        lastSyncAt: null,
        lastSyncHash: null,
        lastSyncDirection: null,
        localChangedAt: null,
      });
      if (seamlessPushTimer) {
        clearTimeout(seamlessPushTimer);
        seamlessPushTimer = null;
      }
      setRuntime({ unlocked: false, hasLocalVault: false, remote: null, conflict: null, error: null, lastResult: null });
      get().toast('Local vault key forgotten. You can now create or join a vault.', 'success');
    },

    resetSyncForFactoryReset: async () => {
      keyCache = null;
      if (seamlessPushTimer) {
        clearTimeout(seamlessPushTimer);
        seamlessPushTimer = null;
      }
      if (localStampTimer) {
        clearTimeout(localStampTimer);
        localStampTimer = null;
      }
      await storageRemove(SYNC_SETTINGS_KEY).catch(() => {});
      await sessionRemove(SYNC_TOKEN_KEY).catch(() => {});
      await sessionRemove(SYNC_KEY_KEY).catch(() => {});
      set({ sync: { ...DEFAULT_SYNC_SETTINGS }, syncRuntime: { ...INITIAL_SYNC_RUNTIME, loaded: true } });
    },
  };
};
