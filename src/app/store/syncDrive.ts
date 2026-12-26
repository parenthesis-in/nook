/**
 * Dormant Google Drive sync actions.
 *
 * TODO(login + drive sync): account login and Google Drive sync are deferred to
 * a later release. These actions are kept out of `sync.ts` so the local vault
 * and .nookvault file flows stay small and easy to audit; the UI does not call
 * any of these methods yet.
 */
import type { JsonBackup } from '../../shared/types';
import { canonicalBackupHash, createKeyCheck, decryptVaultWithPassphrase } from '../../shared/vault';
import {
  DriveError,
  deleteVaultFile,
  downloadVaultFile,
  getVaultFileMeta,
} from '../drive';
import { authorizeGoogleDrive, googleSyncSupported, validateGoogleClientId, type GoogleToken } from '../googleAuth';
import { sessionSet } from '../platform';
import { db } from '../rpc';
import { errorMessage, remoteFromMeta, SYNC_TOKEN_KEY } from './syncShared';
import type {
  AppStore,
  SyncConflictState,
  SyncLocalSettings,
  SyncOutcome,
  SyncRemoteState,
  SyncRuntimeState,
  SyncSlice,
} from './types';

export interface DriveActionsContext {
  get: () => AppStore;
  setRuntime: (patch: Partial<SyncRuntimeState>) => void;
  patchLocal: (patch: Partial<SyncLocalSettings>) => Promise<SyncLocalSettings>;
  cacheKey: (key: CryptoKey, salt: string, iterations: number) => Promise<void>;
  restoreAfterCloudImport: () => Promise<void>;
  readToken: () => Promise<GoogleToken | null>;
  clearToken: () => Promise<void>;
  requireToken: () => Promise<string>;
  requireKey: () => Promise<{ key: CryptoKey; local: SyncLocalSettings }>;
  fail: (err: unknown) => Promise<void>;
  uploadLocal: (
    token: string,
    local: SyncLocalSettings,
    key: CryptoKey,
    backup: JsonBackup,
    hash: string,
    targetId: string | null,
  ) => Promise<SyncRemoteState>;
  restoreFromDrive: (
    token: string,
    local: SyncLocalSettings,
    key: CryptoKey,
    meta: { id: string; modifiedTime: string; size: number | null },
  ) => Promise<{ remote: SyncRemoteState; hash: string }>;
  runSync: (silent: boolean) => Promise<SyncOutcome>;
  scheduleSeamlessPush: (delay?: number) => void;
}

type DriveActionKeys =
  | 'connectGoogleDrive'
  | 'disconnectGoogleDrive'
  | 'refreshRemoteVault'
  | 'deleteCloudVault'
  | 'joinCloudVault'
  | 'pushToDrive'
  | 'pullFromDrive'
  | 'syncNow';

export function createDriveActions(ctx: DriveActionsContext): Pick<SyncSlice, DriveActionKeys> {
  const {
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
  } = ctx;

  return {
    connectGoogleDrive: async (clientId) => {
      setRuntime({ busy: 'connect', error: null });
      try {
        const normalizedId = clientId.trim();
        const idError = validateGoogleClientId(normalizedId);
        if (idError) throw new Error(idError);
        if (!googleSyncSupported()) {
          throw new Error('Google Drive sign-in is only available in the installed Nook extension.');
        }
        const token = await authorizeGoogleDrive(normalizedId);
        await sessionSet(SYNC_TOKEN_KEY, token);
        await patchLocal({ clientId: normalizedId });
        setRuntime({ busy: null, error: null, connected: true, tokenExpiresAt: token.expiresAt });
        get().toast('Google Drive connected. Encrypted vaults use the drive.appdata folder only.', 'success');
        // Populate the cloud status badge without blocking the Connect button.
        try {
          const remote = await getVaultFileMeta(token.accessToken, get().sync.fileId);
          setRuntime({ remote: remoteFromMeta(remote) });
        } catch (err) {
          if (err instanceof DriveError && err.auth) {
            await clearToken();
            setRuntime({ error: err.message });
          }
        }
        const afterConnect = get().syncRuntime;
        if (get().sync.seamlessSync && afterConnect.connected && afterConnect.unlocked) scheduleSeamlessPush(250);
        return true;
      } catch (err) {
        setRuntime({ busy: null, error: errorMessage(err) });
        get().toast(errorMessage(err), 'danger');
        return false;
      }
    },

    disconnectGoogleDrive: async () => {
      await clearToken();
      setRuntime({ connected: false, tokenExpiresAt: null, remote: null, conflict: null, error: null });
      get().toast('Google Drive disconnected. Your local vault key stays unlocked for this session.');
    },

    refreshRemoteVault: async () => {
      const token = await readToken();
      if (!token) {
        setRuntime({ connected: false, tokenExpiresAt: null, remote: null });
        return null;
      }
      try {
        const meta = await getVaultFileMeta(token.accessToken, get().sync.fileId);
        const remote = remoteFromMeta(meta);
        setRuntime({ connected: true, tokenExpiresAt: token.expiresAt, remote, error: null });
        return remote;
      } catch (err) {
        if (err instanceof DriveError && err.auth) await clearToken();
        setRuntime({ error: errorMessage(err) });
        return null;
      }
    },

    deleteCloudVault: async () => {
      setRuntime({ busy: 'delete-cloud', error: null });
      try {
        const token = await requireToken();
        const meta = await getVaultFileMeta(token, get().sync.fileId);
        if (meta) await deleteVaultFile(token, meta.id);
        await patchLocal({
          fileId: null,
          remoteModifiedTime: null,
          remoteSize: null,
          lastSyncAt: null,
          lastSyncHash: null,
          lastSyncDirection: null,
        });
        const remote: SyncRemoteState = { exists: false, fileId: null, modifiedTime: null, size: null };
        setRuntime({ busy: null, error: null, remote, conflict: null, lastResult: 'deleted' });
        get().toast(meta ? 'Encrypted vault deleted from Google Drive.' : 'There was no cloud vault to delete.', 'success');
        return true;
      } catch (err) {
        await fail(err);
        return false;
      }
    },

    joinCloudVault: async (passphrase) => {
      setRuntime({ busy: 'join', error: null });
      try {
        if (!passphrase) throw new Error('Enter the passphrase for the cloud vault.');
        const token = await requireToken();
        const local = get().sync;
        const meta = await getVaultFileMeta(token, local.fileId);
        if (!meta) throw new Error('No encrypted vault exists in Google Drive yet. Create one on your first device and push it.');
        const text = await downloadVaultFile(token, meta.id);
        const { vault, backup, key } = await decryptVaultWithPassphrase(text, passphrase);
        const salt = vault.kdf.salt;
        const iterations = vault.kdf.iterations;
        const keyCheck = await createKeyCheck(key);
        const backupHash = await canonicalBackupHash(backup);
        await db.importJson(backup);
        await patchLocal({
          salt,
          kdfIterations: iterations,
          keyCheck,
          hint: vault.hint ?? '',
          fileId: meta.id,
          remoteModifiedTime: meta.modifiedTime,
          remoteSize: meta.size,
          lastSyncAt: Date.now(),
          lastSyncDirection: 'pull',
          lastSyncHash: backupHash,
          localChangedAt: null,
        });
        await cacheKey(key, salt, iterations);
        await restoreAfterCloudImport();
        const postHash = await canonicalBackupHash(await db.exportJson());
        if (postHash !== backupHash) await patchLocal({ lastSyncHash: postHash });
        setRuntime({
          busy: null,
          error: null,
          unlocked: true,
          hasLocalVault: true,
          connected: true,
          remote: remoteFromMeta(meta),
          conflict: null,
          lastResult: 'pulled',
        });
        get().toast('Encrypted cloud vault decrypted and restored to this device.', 'success');
        return true;
      } catch (err) {
        await fail(err);
        return false;
      }
    },

    pushToDrive: async (force = false) => {
      setRuntime({ busy: 'push', error: null, conflict: null });
      try {
        const { key, local } = await requireKey();
        if (!local.salt) throw new Error('Create your encrypted vault first.');
        const token = await requireToken();
        const backup = await db.exportJson();
        const hash = await canonicalBackupHash(backup);
        const meta = await getVaultFileMeta(token, local.fileId);
        const remote = remoteFromMeta(meta);
        const remoteChanged = Boolean(meta && meta.modifiedTime !== local.remoteModifiedTime);
        if (!force && remoteChanged) {
          const conflict: SyncConflictState = {
            action: 'push',
            message: 'Google Drive already holds a vault that was changed since your last sync.',
            localChanged: local.lastSyncHash == null || hash !== local.lastSyncHash,
            remoteChanged: true,
            remoteModifiedTime: meta?.modifiedTime ?? null,
          };
          setRuntime({ busy: null, remote, conflict, lastResult: 'conflict' });
          return 'conflict';
        }
        const uploaded = await uploadLocal(token, local, key, backup, hash, meta?.id ?? local.fileId);
        setRuntime({ busy: null, error: null, remote: uploaded, lastResult: 'pushed', conflict: null });
        get().toast('Encrypted vault pushed to Google Drive.', 'success');
        return 'pushed';
      } catch (err) {
        await fail(err);
        return 'error';
      }
    },

    pullFromDrive: async (force = false) => {
      setRuntime({ busy: 'pull', error: null, conflict: null });
      try {
        const { key, local } = await requireKey();
        if (!local.salt) throw new Error('Create your encrypted vault first.');
        const token = await requireToken();
        const meta = await getVaultFileMeta(token, local.fileId);
        const remote = remoteFromMeta(meta);
        if (!meta) {
          setRuntime({ busy: null, remote });
          throw new Error('No encrypted vault exists in Google Drive yet. Push this device first.');
        }
        const localHash = await canonicalBackupHash(await db.exportJson());
        const localDirty = local.lastSyncHash == null ? true : localHash !== local.lastSyncHash;
        if (!force && local.lastSyncHash != null && localDirty) {
          const conflict: SyncConflictState = {
            action: 'pull',
            message: 'This device has local changes that have not been pushed to Google Drive.',
            localChanged: true,
            remoteChanged: meta.modifiedTime !== local.remoteModifiedTime,
            remoteModifiedTime: meta.modifiedTime,
          };
          setRuntime({ busy: null, remote, conflict, lastResult: 'conflict' });
          return 'conflict';
        }
        const result = await restoreFromDrive(token, local, key, meta);
        setRuntime({ busy: null, error: null, remote: result.remote, lastResult: 'pulled', conflict: null });
        get().toast('Cloud vault pulled and decrypted.', 'success');
        return 'pulled';
      } catch (err) {
        await fail(err);
        return 'error';
      }
    },

    syncNow: async () => runSync(false),
  };
}
