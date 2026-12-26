import type { JsonBackup } from './types';

/**
 * JSON backup helpers shared by the SQLite worker and unit tests.
 *
 * Secrets that live in the settings table (currently weather.apiKey) are
 * stripped from JSON exports. When such a backup is restored on the same
 * device, the locally stored API key is preserved so restoring a backup does
 * not force the user to re-enter it.
 */

function cloneBackup<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function patchWeatherSettingRow(
  backup: JsonBackup,
  patch: (weather: Record<string, unknown>) => void,
): void {
  const rows = backup.tables?.settings;
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (!row || row.key !== 'weather' || typeof row.value_json !== 'string') continue;
    try {
      const weather = JSON.parse(row.value_json);
      if (weather && typeof weather === 'object' && !Array.isArray(weather)) {
        patch(weather as Record<string, unknown>);
        row.value_json = JSON.stringify(weather);
      }
    } catch {
      /* leave malformed rows untouched */
    }
  }
}

export function sanitizeBackupForExport(backup: JsonBackup): JsonBackup {
  const safe = cloneBackup(backup);
  patchWeatherSettingRow(safe, (weather) => {
    if ('apiKey' in weather) weather.apiKey = '';
  });
  return safe;
}

export function validateBackup(raw: unknown): JsonBackup {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('This is not a Nook JSON archive.');
  }
  const candidate = raw as Partial<JsonBackup>;
  if (candidate.format !== 'nook-backup') {
    throw new Error('This is not a Nook JSON archive.');
  }
  if (candidate.version !== 1) {
    throw new Error(`Unsupported archive version: ${String(candidate.version)}`);
  }
  if (!candidate.tables || typeof candidate.tables !== 'object' || Array.isArray(candidate.tables)) {
    throw new Error('This archive is missing its tables.');
  }
  const backup = cloneBackup(candidate) as JsonBackup;
  for (const [name, rows] of Object.entries(backup.tables)) {
    if (!Array.isArray(rows)) {
      throw new Error(`Archive table "${name}" is not an array.`);
    }
  }
  return backup;
}

/**
 * Validate an incoming JSON archive and, if it was exported without a weather
 * API key, carry over the local device's key without ever reading it from the
 * backup file.
 */
export function prepareBackupForImport(raw: unknown, localWeatherApiKey?: string | null): JsonBackup {
  const backup = validateBackup(raw);
  const key = typeof localWeatherApiKey === 'string' ? localWeatherApiKey : '';
  if (key) {
    patchWeatherSettingRow(backup, (weather) => {
      const incoming = typeof weather.apiKey === 'string' ? weather.apiKey : '';
      if (!incoming) weather.apiKey = key;
    });
  }
  return backup;
}
