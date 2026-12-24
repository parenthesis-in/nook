/**
 * Minimal Google Drive v3 client for Nook's encrypted vault.
 *
 * TODO(login + drive sync): account login and Google Drive sync are deferred to
 * a later release. This module is kept for that milestone and is not wired to
 * the UI or called automatically in this version.
 *
 * The vault lives in the hidden per-app `appDataFolder` (scope drive.appdata),
 * so it never clutters the user's regular Drive and other apps can't see it.
 * Only Google's REST API is contacted, and only when the user explicitly
 * connects/syncs. Requests carry the short-lived OAuth access token.
 */
import { VAULT_FILE_NAME } from '../shared/vault';

// `VITE_DRIVE_API_BASE` lets local tests point the client at a mock Drive API.
const API_BASE = ((import.meta.env.VITE_DRIVE_API_BASE as string | undefined) || 'https://www.googleapis.com').replace(/\/+$/, '');
const DRIVE_API = `${API_BASE}/drive/v3`;
const DRIVE_UPLOAD = `${API_BASE}/upload/drive/v3`;

export class DriveError extends Error {
  status: number;
  auth: boolean;
  constructor(message: string, status = 0, auth = false) {
    super(message);
    this.name = 'DriveError';
    this.status = status;
    this.auth = auth;
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime: string;
  size: number | null;
}

function normalizeMeta(raw: any): DriveFileMeta {
  return {
    id: String(raw?.id ?? ''),
    name: String(raw?.name ?? VAULT_FILE_NAME),
    modifiedTime: String(raw?.modifiedTime ?? new Date().toISOString()),
    size: raw?.size != null && Number.isFinite(Number(raw.size)) ? Number(raw.size) : null,
  };
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const data = await res.clone().json();
    const msg = data?.error?.message ?? data?.error_description ?? data?.message;
    return typeof msg === 'string' ? msg : '';
  } catch {
    return '';
  }
}

async function driveFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers ?? {}),
      },
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new DriveError('Could not reach Google Drive. Check your connection and try again.');
  }
  if (res.ok) return res;
  const detail = await errorDetail(res);
  if (res.status === 401) {
    throw new DriveError('Google Drive access expired. Reconnect Google Drive to continue.', 401, true);
  }
  if (res.status === 403 && /insufficient authentication scopes|invalid credentials|authError/i.test(detail)) {
    throw new DriveError('Google Drive access was revoked. Reconnect Google Drive to continue.', 403, true);
  }
  if (res.status === 404) {
    throw new DriveError('The encrypted vault file was not found in Google Drive.', 404);
  }
  throw new DriveError(`Google Drive request failed (${res.status})${detail ? `: ${detail}` : ''}`, res.status);
}

function parseMeta(data: any): DriveFileMeta {
  return normalizeMeta(data);
}

/** Find the existing Nook vault in the hidden app data folder. */
export async function findVaultFile(token: string): Promise<DriveFileMeta | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${VAULT_FILE_NAME}' and trashed = false`,
    fields: 'files(id,name,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '10',
  });
  const res = await driveFetch(token, `${DRIVE_API}/files?${params.toString()}`, { method: 'GET' });
  const data = await res.json().catch(() => ({}));
  const files = Array.isArray(data.files) ? data.files : [];
  const match = files.find((f: any) => f?.name === VAULT_FILE_NAME) ?? files[0] ?? null;
  return match ? parseMeta(match) : null;
}

/** Metadata for a remembered file id, falling back to a lookup by name. */
export async function getVaultFileMeta(token: string, fileId?: string | null): Promise<DriveFileMeta | null> {
  if (!fileId) return findVaultFile(token);
  try {
    const res = await driveFetch(
      token,
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name,modifiedTime,size,trashed`,
      { method: 'GET' },
    );
    const data = await res.json().catch(() => ({}));
    if (data?.trashed) return null;
    if (!data?.id) return findVaultFile(token);
    return parseMeta(data);
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) return findVaultFile(token);
    throw err;
  }
}

/** Download the encrypted vault envelope text. */
export async function downloadVaultFile(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, { method: 'GET' });
  return res.text();
}

async function createVaultFile(token: string, content: string): Promise<DriveFileMeta> {
  const boundary = `nook_vault_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const metadata = {
    name: VAULT_FILE_NAME,
    mimeType: 'application/json',
    parents: ['appDataFolder'],
    appProperties: { nook: 'encrypted-vault', formatVersion: '1' },
  };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;
  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime,size`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  return parseMeta(await res.json());
}

async function updateVaultFile(token: string, fileId: string, content: string): Promise<DriveFileMeta> {
  const res = await driveFetch(
    token,
    `${DRIVE_UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime,size`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    },
  );
  return parseMeta(await res.json());
}

/**
 * Upload the encrypted vault, updating the existing file when there is one.
 * If the remembered file disappeared remotely, a fresh file is created.
 */
export async function uploadVaultFile(token: string, content: string, fileId?: string | null): Promise<DriveFileMeta> {
  let targetId = fileId || null;
  if (!targetId) {
    const existing = await findVaultFile(token);
    targetId = existing?.id ?? null;
  }
  if (targetId) {
    try {
      return await updateVaultFile(token, targetId, content);
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw err;
    }
  }
  return createVaultFile(token, content);
}

/** Permanently delete the cloud vault (used only on explicit user request). */
export async function deleteVaultFile(token: string, fileId: string): Promise<void> {
  try {
    await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  } catch (err) {
    if (err instanceof DriveError && err.status === 404) return;
    throw err;
  }
}
