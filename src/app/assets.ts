import { STARTER_BY_PATH, STARTER_WALLPAPERS } from '../shared/defaults';
import type { Wallpaper } from '../shared/types';
import { extensionUrl } from './platform';

/* ------------------------------------------------------------------ */
/* Low-level OPFS helpers                                              */
/* ------------------------------------------------------------------ */

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean);
}

async function getRoot(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await navigator.storage.getDirectory();
  } catch {
    return null;
  }
}

async function getDirectory(path: string, create = true, rootOverride?: FileSystemDirectoryHandle): Promise<FileSystemDirectoryHandle | null> {
  const root = rootOverride ?? (await getRoot());
  if (!root) return null;
  let dir: FileSystemDirectoryHandle = root;
  for (const part of splitPath(path)) {
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch {
      return null;
    }
  }
  return dir;
}

export async function writeOpfsFile(path: string, data: Blob | ArrayBuffer | Uint8Array | string): Promise<boolean> {
  try {
    const parts = splitPath(path);
    const fileName = parts.pop();
    if (!fileName) return false;
    const dir = await getDirectory(parts.join('/'));
    if (!dir) return false;
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    if (typeof data === 'string') await writable.write(new Blob([data]));
    else if (data instanceof Blob) await writable.write(data);
    else if (data instanceof Uint8Array) await writable.write(new Uint8Array(data).buffer as ArrayBuffer);
    else await writable.write(data);
    await writable.close();
    return true;
  } catch (err) {
    console.warn('[nook-assets] write failed', path, err);
    return false;
  }
}

export async function readOpfsFile(path: string): Promise<File | null> {
  try {
    const parts = splitPath(path);
    const fileName = parts.pop();
    if (!fileName) return null;
    const dir = await getDirectory(parts.join('/'), false);
    if (!dir) return null;
    const handle = await dir.getFileHandle(fileName);
    return await handle.getFile();
  } catch {
    return null;
  }
}

export async function opfsFileExists(path: string): Promise<boolean> {
  try {
    const parts = splitPath(path);
    const fileName = parts.pop();
    if (!fileName) return false;
    const dir = await getDirectory(parts.join('/'), false);
    if (!dir) return false;
    await dir.getFileHandle(fileName);
    return true;
  } catch {
    return false;
  }
}

export async function removeOpfsFile(path: string): Promise<boolean> {
  try {
    const parts = splitPath(path);
    const fileName = parts.pop();
    if (!fileName) return false;
    const dir = await getDirectory(parts.join('/'), false);
    if (!dir) return false;
    await dir.removeEntry(fileName);
    return true;
  } catch {
    return false;
  }
}

export async function removeOpfsDirectory(path: string): Promise<boolean> {
  try {
    const parts = splitPath(path);
    const name = parts.pop();
    if (!name) return false;
    const parent = await getDirectory(parts.join('/'), false);
    if (!parent) return true;
    await parent.removeEntry(name, { recursive: true });
    return true;
  } catch {
    return true;
  }
}

export async function listOpfsFiles(path: string): Promise<{ name: string; size: number; path: string }[]> {
  const result: { name: string; size: number; path: string }[] = [];
  try {
    const dir = await getDirectory(path, false);
    if (!dir) return result;
    for await (const [name, handle] of (dir as any).entries()) {
      if (handle.kind === 'file') {
        let size = 0;
        try {
          const file = await (handle as FileSystemFileHandle).getFile();
          size = file.size;
        } catch {
          /* ignore */
        }
        result.push({ name, size, path: `${path.replace(/\/$/, '')}/${name}` });
      }
    }
  } catch {
    /* directory missing */
  }
  return result;
}

export async function opfsUsage(): Promise<{ usage: number; quota: number }> {
  try {
    if (navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
    }
  } catch {
    /* ignore */
  }
  return { usage: 0, quota: 0 };
}

/* ------------------------------------------------------------------ */
/* Wallpapers                                                          */
/* ------------------------------------------------------------------ */

const ASSETS_ROOT = 'assets';
const WALLPAPERS_DIR = 'assets/wallpapers';
const SOUNDS_DIR = 'assets/sounds';

export function bundledStaticUrl(opfsPath: string): string | null {
  const entry = STARTER_BY_PATH[opfsPath];
  if (!entry) return null;
  return extensionUrl(`wallpapers/${entry.file}`);
}

export function defaultWallpaperUrl(): string {
  return extensionUrl(`wallpapers/${STARTER_WALLPAPERS[0].file}`);
}

export function opfsPathForStarter(file: string): string {
  return `/assets/wallpapers/bundled/${file}`;
}

/**
 * Copies Nook's bundled starter wallpapers into OPFS (once). The bundled
 * copies remain as fast static fallbacks, so first paint is never blocked.
 */
export async function ensureBundledWallpapersInOpfs(): Promise<void> {
  try {
    for (const starter of STARTER_WALLPAPERS) {
      const exists = await opfsFileExists(starter.opfsPath);
      if (exists) continue;
      const res = await fetch(extensionUrl(`wallpapers/${starter.file}`));
      if (!res.ok) continue;
      const blob = await res.blob();
      await writeOpfsFile(starter.opfsPath, blob);
    }
  } catch (err) {
    console.warn('[nook-assets] starter wallpaper copy skipped', err);
  }
}

const blobUrlCache = new Map<string, string>();

export async function loadWallpaperUrl(wp: Wallpaper | null | undefined): Promise<string | null> {
  if (!wp) return null;
  const bundled = bundledStaticUrl(wp.opfs_path);
  if (bundled && !wp.is_custom) return bundled;
  const cached = blobUrlCache.get(wp.opfs_path);
  if (cached) return cached;
  const file = await readOpfsFile(wp.opfs_path);
  if (!file) return null;
  const url = URL.createObjectURL(file);
  blobUrlCache.set(wp.opfs_path, url);
  return url;
}

const MAX_WALLPAPER_BYTES = 40 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/jpg'];

export interface SavedWallpaperAsset {
  opfsPath: string;
  title: string;
  url: string;
  size: number;
}

export async function saveCustomWallpaper(file: File, titleOverride?: string): Promise<SavedWallpaperAsset> {
  const type = (file.type || '').toLowerCase();
  const extOk = /\.(jpe?g|png|webp|avif)$/i.test(file.name);
  if (!ALLOWED_TYPES.includes(type) && !extOk) {
    throw new Error('Please choose a JPG, PNG, WebP or AVIF image.');
  }
  if (file.size > MAX_WALLPAPER_BYTES) {
    throw new Error('That image is larger than 40 MB. Try compressing it first.');
  }
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const safeBase = file.name
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'wallpaper';
  const fileName = `${Date.now()}-${safeBase}.${ext}`;
  const opfsPath = `/${WALLPAPERS_DIR}/custom/${fileName}`;
  const ok = await writeOpfsFile(opfsPath, file);
  if (!ok) throw new Error('Could not save the image to local storage.');
  const url = URL.createObjectURL(file);
  blobUrlCache.set(opfsPath, url);
  const derivedTitle = safeBase
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  const cleanOverride = (titleOverride ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const title = cleanOverride || derivedTitle;
  return { opfsPath, title, url, size: file.size };
}

export async function deleteWallpaperAsset(opfsPath: string): Promise<void> {
  if (STARTER_BY_PATH[opfsPath]) return; // bundled starters are never deleted from disk
  const url = blobUrlCache.get(opfsPath);
  if (url) {
    URL.revokeObjectURL(url);
    blobUrlCache.delete(opfsPath);
  }
  await removeOpfsFile(opfsPath);
}

export async function clearAllAssets(): Promise<void> {
  await removeOpfsDirectory(ASSETS_ROOT);
  await removeOpfsDirectory('backups');
  for (const url of blobUrlCache.values()) URL.revokeObjectURL(url);
  blobUrlCache.clear();
}

export async function wallpaperAssetUsage(): Promise<{ count: number; bytes: number }> {
  const [bundled, custom] = await Promise.all([
    listOpfsFiles(`${WALLPAPERS_DIR}/bundled`),
    listOpfsFiles(`${WALLPAPERS_DIR}/custom`),
  ]);
  const sounds = await listOpfsFiles(SOUNDS_DIR);
  const all = [...bundled, ...custom, ...sounds];
  return { count: all.length, bytes: all.reduce((sum, f) => sum + f.size, 0) };
}

/* ------------------------------------------------------------------ */
/* Automatic SQLite backups                                            */
/* ------------------------------------------------------------------ */

export async function saveAutoBackup(bytes: ArrayBuffer): Promise<{ path: string; size: number } | null> {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(
    2,
    '0',
  )}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(
    d.getSeconds(),
  ).padStart(2, '0')}`;
  const path = `backups/nook-auto-${stamp}.sqlite3`;
  const ok = await writeOpfsFile(path, bytes);
  return ok ? { path, size: bytes.byteLength } : null;
}

export async function latestAutoBackup(): Promise<{ name: string; size: number; path: string } | null> {
  const files = await listOpfsFiles('backups');
  if (!files.length) return null;
  files.sort((a, b) => b.name.localeCompare(a.name));
  return files[0];
}
