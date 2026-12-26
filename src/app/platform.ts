export const isExtension: boolean =
  typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id) && typeof chrome.runtime.sendMessage === 'function';

export const extensionUrl = (path: string): string => {
  if (isExtension) return chrome.runtime.getURL(path.replace(/^\//, ''));
  return `/${path.replace(/^\//, '')}`;
};

/* ------------------------------------------------------------------ */
/* chrome.storage.local with a localStorage fallback for web preview    */
/* ------------------------------------------------------------------ */

const LOCAL_PREFIX = 'nook_kv_';

export async function storageGet<T = unknown>(key: string, fallback?: T): Promise<T> {
  if (isExtension) {
    try {
      const res = await chrome.storage.local.get(key);
      return (res[key] as T) ?? (fallback as T);
    } catch {
      return fallback as T;
    }
  }
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + key);
    return raw != null ? (JSON.parse(raw) as T) : (fallback as T);
  } catch {
    return fallback as T;
  }
}

export async function storageSet(key: string, value: unknown): Promise<void> {
  if (isExtension) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  try {
    localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore quota */
  }
  window.dispatchEvent(new CustomEvent('nook-storage', { detail: { key, value } }));
}

export async function storageRemove(key: string): Promise<void> {
  if (isExtension) {
    await chrome.storage.local.remove(key);
    return;
  }
  localStorage.removeItem(LOCAL_PREFIX + key);
  window.dispatchEvent(new CustomEvent('nook-storage', { detail: { key, value: undefined } }));
}

/* ------------------------------------------------------------------ */
/* Ephemeral session storage (keys, OAuth tokens — never written to disk) */
/* ------------------------------------------------------------------ */

const SESSION_STORAGE_PREFIX = 'nook_session_';

export async function sessionGet<T = unknown>(key: string, fallback?: T): Promise<T> {
  if (isExtension) {
    try {
      const session = (chrome.storage as any).session;
      if (session?.get) {
        const res = await session.get(key);
        return (res?.[key] as T) ?? (fallback as T);
      }
    } catch {
      return fallback as T;
    }
  }
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_PREFIX + key);
    return raw != null ? (JSON.parse(raw) as T) : (fallback as T);
  } catch {
    return fallback as T;
  }
}

export async function sessionSet(key: string, value: unknown): Promise<void> {
  if (isExtension) {
    try {
      const session = (chrome.storage as any).session;
      if (session?.set) {
        await session.set({ [key]: value });
        return;
      }
    } catch {
      /* fall through to sessionStorage */
    }
  }
  try {
    sessionStorage.setItem(SESSION_STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore quota / privacy mode */
  }
}

export async function sessionRemove(key: string): Promise<void> {
  if (isExtension) {
    try {
      const session = (chrome.storage as any).session;
      if (session?.remove) {
        await session.remove(key);
        return;
      }
    } catch {
      /* ignore */
    }
  }
  try {
    sessionStorage.removeItem(SESSION_STORAGE_PREFIX + key);
  } catch {
    /* ignore */
  }
}

/** Subscribe to changes of a storage key across extension contexts. */
export function onStorageKeyChange(key: string, callback: (value: any) => void): () => void {
  if (isExtension) {
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && key in changes) callback(changes[key].newValue);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }
  const listener = (event: Event) => {
    const detail = (event as CustomEvent).detail as { key: string; value: any } | undefined;
    if (detail && detail.key === key) callback(detail.value);
  };
  window.addEventListener('nook-storage', listener);
  return () => window.removeEventListener('nook-storage', listener);
}

/* ------------------------------------------------------------------ */
/* Background messaging                                                */
/* ------------------------------------------------------------------ */

export interface BgResponse<T = any> {
  ok: boolean;
  result?: T;
  error?: string;
}

export async function bgRequest<T = any>(message: Record<string, unknown>): Promise<T> {
  if (!isExtension) throw new Error('Background features are only available in the extension.');
  const res = (await chrome.runtime.sendMessage({ target: 'nook-bg', ...message })) as BgResponse<T> | undefined;
  if (!res) throw new Error('No response from Nook background worker.');
  if (!res.ok) throw new Error(res.error || 'Background request failed.');
  return res.result as T;
}

/* ------------------------------------------------------------------ */
/* Downloads                                                           */
/* ------------------------------------------------------------------ */

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

/* ------------------------------------------------------------------ */
/* Optional host permissions                                           */
/* ------------------------------------------------------------------ */

export async function requestHostPermission(origins: string[]): Promise<boolean> {
  if (!isExtension || !chrome.permissions?.request) return true;
  try {
    const granted = await chrome.permissions.request({ origins });
    return Boolean(granted);
  } catch (err) {
    console.warn('[nook] permission request failed', err);
    return false;
  }
}

export async function removeHostPermission(origins: string[]): Promise<boolean> {
  if (!isExtension || !chrome.permissions?.remove || !origins.length) return false;
  try {
    return await chrome.permissions.remove({ origins });
  } catch (err) {
    console.warn('[nook] permission removal failed', err);
    return false;
  }
}

export async function hasHostPermission(origins: string[]): Promise<boolean> {
  if (!isExtension || !chrome.permissions?.contains) return true;
  try {
    return await chrome.permissions.contains({ origins });
  } catch {
    return false;
  }
}

export function originPatternForUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.protocol}//${url.hostname}/*`;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function uid(prefix = 'n'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function copyText(text: string): Promise<void> {
  try {
    return navigator.clipboard.writeText(text);
  } catch {
    return Promise.reject(new Error('Clipboard unavailable'));
  }
}

export function prettyHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function normalizeUrlInput(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).toString();
    } catch {
      return null;
    }
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(value)) {
    try {
      return new URL(`https://${value}`).toString();
    } catch {
      return null;
    }
  }
  return null;
}
