/**
 * Encrypted vault primitives for Nook's optional cloud sync.
 *
 * Plaintext JSON backups are sealed with AES-256-GCM using a key derived from
 * the user's passphrase with PBKDF2-HMAC-SHA256. The passphrase and the derived
 * key never leave the device; Google Drive (or an exported .nookvault file)
 * only ever sees the opaque vault envelope below.
 */
import type { JsonBackup } from './types';

export const VAULT_FORMAT = 'nook-vault';
export const VAULT_VERSION = 1;
export const VAULT_FILE_NAME = 'nook-vault.json';
export const VAULT_KEY_CHECK_TEXT = 'nook-vault-check:v1';
export const MIN_PASSPHRASE_LENGTH = 8;
export const DEFAULT_VAULT_ITERATIONS = 600_000;
const MIN_ITERATIONS = 10_000;
const MAX_ITERATIONS = 2_000_000;

export interface VaultKdf {
  name: 'PBKDF2';
  hash: 'SHA-256';
  iterations: number;
  /** base64-encoded 16-byte random salt */
  salt: string;
}

export interface VaultCipher {
  name: 'AES-GCM';
  /** base64-encoded 12-byte IV */
  iv: string;
}

export interface VaultFile {
  format: typeof VAULT_FORMAT;
  version: typeof VAULT_VERSION;
  app: 'nook';
  createdAt: number;
  updatedAt: number;
  hint?: string;
  deviceName?: string;
  kdf: VaultKdf;
  cipher: VaultCipher;
  /** base64-encoded AES-GCM ciphertext of the JSON backup */
  data: string;
}

/* ------------------------------------------------------------------ */
/* Encoding helpers                                                    */
/* ------------------------------------------------------------------ */

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

export function randomBase64(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

function isBase64(value: unknown, expectedBytes?: number): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  if (expectedBytes == null) return true;
  try {
    return base64ToBytes(value).byteLength === expectedBytes;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Key derivation & key check                                          */
/* ------------------------------------------------------------------ */

export function newVaultSalt(): string {
  return randomBase64(16);
}

export function validatePassphrase(passphrase: string): string | null {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) return `Use at least ${MIN_PASSPHRASE_LENGTH} characters for your passphrase.`;
  if (passphrase.length > 256) return 'That passphrase is too long — keep it under 256 characters.';
  return null;
}

export async function deriveVaultKey(passphrase: string, saltB64: string, iterations: number): Promise<CryptoKey> {
  if (typeof passphrase !== 'string' || passphrase.length === 0) throw new Error('Enter your vault passphrase.');
  const salt = base64ToBytes(saltB64);
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function exportVaultKey(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', key);
  return bytesToBase64(new Uint8Array(raw));
}

export async function importVaultKey(rawB64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(rawB64);
  if (raw.byteLength !== 32) throw new Error('That vault key is invalid.');
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

/** Small encrypted verifier so a wrong passphrase can be rejected before any sync. */
export async function createKeyCheck(key: CryptoKey): Promise<string> {
  const iv = base64ToBytes(randomBase64(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(VAULT_KEY_CHECK_TEXT),
  );
  return `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(ciphertext))}`;
}

export async function verifyKeyCheck(key: CryptoKey, check: string): Promise<boolean> {
  try {
    const [ivB64, ctB64] = check.split('.');
    if (!ivB64 || !ctB64) return false;
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(ivB64) as BufferSource },
      key,
      base64ToBytes(ctB64) as BufferSource,
    );
    return new TextDecoder().decode(plain) === VAULT_KEY_CHECK_TEXT;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Vault envelope                                                      */
/* ------------------------------------------------------------------ */

function headerAad(format: string, version: number, kdf: VaultKdf, cipher: VaultCipher): Uint8Array {
  return new TextEncoder().encode(
    `${format}|${version}|${kdf.name}|${kdf.hash}|${kdf.iterations}|${kdf.salt}|${cipher.name}|${cipher.iv}`,
  );
}

export async function encryptBackupToVault(
  backup: JsonBackup,
  opts: {
    key: CryptoKey;
    salt: string;
    iterations: number;
    hint?: string;
    deviceName?: string;
    createdAt?: number;
    now?: number;
  },
): Promise<VaultFile> {
  const now = opts.now ?? Date.now();
  const kdf: VaultKdf = { name: 'PBKDF2', hash: 'SHA-256', iterations: opts.iterations, salt: opts.salt };
  const cipher: VaultCipher = { name: 'AES-GCM', iv: randomBase64(12) };
  const plaintext = new TextEncoder().encode(JSON.stringify(backup));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: base64ToBytes(cipher.iv) as BufferSource, additionalData: headerAad(VAULT_FORMAT, VAULT_VERSION, kdf, cipher) as BufferSource },
    opts.key,
    plaintext,
  );
  const hint = opts.hint?.trim();
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    app: 'nook',
    createdAt: opts.createdAt ?? now,
    updatedAt: now,
    ...(hint ? { hint } : {}),
    ...(opts.deviceName ? { deviceName: opts.deviceName } : {}),
    kdf,
    cipher,
    data: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

export function validateVaultFile(value: unknown): VaultFile {
  const v = value as Partial<VaultFile> | null;
  if (!v || typeof v !== 'object') throw new Error('That file is not a Nook encrypted vault.');
  if (v.format !== VAULT_FORMAT) throw new Error('That file is not a Nook encrypted vault.');
  if (v.version !== VAULT_VERSION) throw new Error('This vault was created by a newer version of Nook.');
  if (v.app !== 'nook') throw new Error('That file is not a Nook encrypted vault.');
  const kdf = v.kdf as Partial<VaultKdf> | undefined;
  const cipher = v.cipher as Partial<VaultCipher> | undefined;
  if (!kdf || kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256') throw new Error('Unsupported vault key derivation.');
  if (!Number.isInteger(kdf.iterations) || kdf.iterations! < MIN_ITERATIONS || kdf.iterations! > MAX_ITERATIONS) {
    throw new Error('The vault uses unsupported key-derivation settings.');
  }
  if (!isBase64(kdf.salt, 16)) throw new Error('The vault salt is missing or corrupted.');
  if (!cipher || cipher.name !== 'AES-GCM') throw new Error('Unsupported vault cipher.');
  if (!isBase64(cipher.iv, 12)) throw new Error('The vault IV is missing or corrupted.');
  if (!isBase64(v.data)) throw new Error('The encrypted vault payload is missing or corrupted.');
  if (typeof v.createdAt !== 'number' || typeof v.updatedAt !== 'number') throw new Error('The vault metadata is incomplete.');
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    app: 'nook',
    createdAt: v.createdAt,
    updatedAt: v.updatedAt,
    ...(typeof v.hint === 'string' && v.hint.trim() ? { hint: v.hint.trim() } : {}),
    ...(typeof v.deviceName === 'string' && v.deviceName.trim() ? { deviceName: v.deviceName.trim() } : {}),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: kdf.iterations!, salt: kdf.salt as string },
    cipher: { name: 'AES-GCM', iv: cipher.iv as string },
    data: v.data as string,
  };
}

export function parseVaultFile(text: string): VaultFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file isn’t valid JSON — it doesn’t look like a Nook vault.');
  }
  return validateVaultFile(parsed);
}

export async function decryptVault(vault: VaultFile, key: CryptoKey): Promise<JsonBackup> {
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(vault.cipher.iv) as BufferSource,
        additionalData: headerAad(vault.format, vault.version, vault.kdf, vault.cipher) as BufferSource,
      },
      key,
      base64ToBytes(vault.data) as BufferSource,
    );
  } catch {
    throw new Error('Wrong passphrase, or the encrypted vault was altered.');
  }
  let backup: any;
  try {
    backup = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('The decrypted vault could not be read.');
  }
  if (!backup || backup.format !== 'nook-backup' || !backup.tables || typeof backup.tables !== 'object') {
    throw new Error('The decrypted vault does not contain a Nook backup.');
  }
  return backup as JsonBackup;
}

/** Parse a vault, derive the key from its own KDF header and decrypt it. */
export async function decryptVaultWithPassphrase(
  text: string,
  passphrase: string,
): Promise<{ vault: VaultFile; backup: JsonBackup; key: CryptoKey }> {
  const vault = parseVaultFile(text);
  const key = await deriveVaultKey(passphrase, vault.kdf.salt, vault.kdf.iterations);
  const backup = await decryptVault(vault, key);
  return { vault, backup, key };
}

/* ------------------------------------------------------------------ */
/* Stable content hash for change detection / conflict detection       */
/* ------------------------------------------------------------------ */

const IGNORED_SETTINGS_KEYS = new Set(['backup', 'weather_cache']);

/** Deterministic JSON stringify with sorted keys (used only for hashing). */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/**
 * Strip fields that are intentionally device-local or volatile (exportedAt,
 * backup timestamps, cached weather) and canonicalise order so two devices can
 * compare their local snapshot with the last synced one reliably.
 */
export function canonicalizeBackup(backup: JsonBackup): unknown {
  const clone = JSON.parse(JSON.stringify(backup)) as any;
  delete clone.exportedAt;
  delete clone.appVersion;
  const tables = (clone.tables ?? {}) as Record<string, unknown>;
  clone.tables = tables;
  for (const [name, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows)) continue;
    if (name === 'settings') {
      const kept: any[] = [];
      for (const row of rows as any[]) {
        if (!row || typeof row.key !== 'string' || IGNORED_SETTINGS_KEYS.has(row.key)) continue;
        if (typeof row.value_json === 'string') {
          try {
            row.value_json = stableStringify(JSON.parse(row.value_json));
          } catch {
            /* leave malformed JSON as-is */
          }
        }
        kept.push(row);
      }
      kept.sort((a, b) => String(a.key).localeCompare(String(b.key)));
      tables[name] = kept;
    } else if ((rows as any[]).every((r) => r && typeof r === 'object' && 'id' in r)) {
      (rows as any[]).sort((a, b) => Number(a.id) - Number(b.id));
    }
  }
  return clone;
}

export async function canonicalBackupHash(backup: JsonBackup): Promise<string> {
  const text = stableStringify(canonicalizeBackup(backup));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

/** Short non-secret fingerprint of a vault salt, shown in the UI to recognise a vault. */
export async function vaultFingerprint(saltB64: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nook-vault:${saltB64}`));
  return bytesToHex(new Uint8Array(digest)).slice(0, 8).toUpperCase();
}
