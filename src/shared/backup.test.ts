import { describe, expect, it } from 'vitest';
import {
  prepareBackupForImport,
  sanitizeBackupForExport,
  validateBackup,
} from './backup';
import type { JsonBackup } from './types';

function makeBackup(weatherOverrides: Record<string, unknown> = {}): JsonBackup {
  return {
    format: 'nook-backup',
    version: 1,
    appVersion: '1.2.6',
    exportedAt: 1_800_000_000_000,
    tables: {
      settings: [
        { key: 'profile', value_json: JSON.stringify({ name: 'Sagar' }) },
        {
          key: 'weather',
          value_json: JSON.stringify({
            enabled: true,
            provider: 'openweathermap',
            city: 'Lisbon',
            apiKey: 'super-secret-key',
            units: 'metric',
            ttlMinutes: 30,
            ...weatherOverrides,
          }),
        },
      ],
      tasks: [{ id: 1, title: 'Ship Nook', is_completed: 0 }],
    },
  };
}

function readWeather(backup: JsonBackup): Record<string, unknown> {
  const row = backup.tables.settings.find((r) => r.key === 'weather');
  return JSON.parse(String(row?.value_json));
}

describe('JSON backup export sanitization', () => {
  it('strips the weather API key and leaves the rest of the backup intact', () => {
    const original = makeBackup();
    const safe = sanitizeBackupForExport(original);

    expect(readWeather(safe).apiKey).toBe('');
    expect(readWeather(safe).city).toBe('Lisbon');
    expect(readWeather(safe).enabled).toBe(true);
    expect(safe.tables.tasks).toEqual(original.tables.tasks);
    expect(safe).toMatchObject({
      format: 'nook-backup',
      version: 1,
      appVersion: '1.2.6',
      exportedAt: original.exportedAt,
    });
  });

  it('does not mutate the backup passed in (the live database stays untouched)', () => {
    const original = makeBackup();
    const before = JSON.stringify(original);
    const safe = sanitizeBackupForExport(original);
    expect(JSON.stringify(original)).toBe(before);
    expect(readWeather(original).apiKey).toBe('super-secret-key');
    expect(readWeather(safe).apiKey).toBe('');
    expect(safe).not.toBe(original);
    expect(safe.tables).not.toBe(original.tables);
  });

  it('leaves backups with no settings table or malformed weather row unchanged', () => {
    const noSettings: JsonBackup = {
      ...makeBackup(),
      tables: { tasks: [{ id: 1 }] },
    };
    expect(sanitizeBackupForExport(noSettings).tables).toEqual({ tasks: [{ id: 1 }] });

    const malformed: JsonBackup = {
      ...makeBackup(),
      tables: {
        settings: [
          { key: 'weather', value_json: '{not json' },
          { key: 'profile', value_json: '{"name":"Sagar"}' },
        ],
      },
    };
    const safe = sanitizeBackupForExport(malformed);
    expect(safe.tables.settings[0].value_json).toBe('{not json');
    expect(safe.tables.settings[1].value_json).toBe('{"name":"Sagar"}');
  });
});

describe('JSON backup validation', () => {
  it('accepts a valid Nook archive and returns a defensive copy', () => {
    const raw = makeBackup();
    const validated = validateBackup(raw);
    expect(validated).toEqual(raw);
    expect(validated).not.toBe(raw);
    expect(validated.tables).not.toBe(raw.tables);
  });

  it('rejects non-objects, wrong format, wrong version, missing/non-array tables', () => {
    expect(() => validateBackup(null)).toThrow(/not a Nook JSON archive/i);
    expect(() => validateBackup([])).toThrow(/not a Nook JSON archive/i);
    expect(() => validateBackup({ ...makeBackup(), format: 'other' })).toThrow(/not a Nook JSON archive/i);
    expect(() => validateBackup({ ...makeBackup(), version: 2 })).toThrow(/Unsupported archive version/i);
    expect(() => validateBackup({ ...makeBackup(), tables: null })).toThrow(/missing its tables/i);
    expect(() => validateBackup({ ...makeBackup(), tables: [] })).toThrow(/missing its tables/i);
    expect(() =>
      validateBackup({ ...makeBackup(), tables: { settings: 'nope' } }),
    ).toThrow(/not an array/i);
  });
});

describe('JSON backup import preparation', () => {
  it('restores a sanitized backup using the local device key', () => {
    const exported = sanitizeBackupForExport(makeBackup());
    expect(readWeather(exported).apiKey).toBe('');

    const restored = prepareBackupForImport(exported, 'super-secret-key');
    expect(readWeather(restored).apiKey).toBe('super-secret-key');
    expect(readWeather(restored).city).toBe('Lisbon');
    expect(restored.tables.tasks).toEqual(exported.tables.tasks);
  });

  it('leaves the incoming key empty when the local device has no key', () => {
    const restored = prepareBackupForImport(makeBackup({ apiKey: '' }), '');
    expect(readWeather(restored).apiKey).toBe('');

    const restoredNull = prepareBackupForImport(makeBackup({ apiKey: '' }), null);
    expect(readWeather(restoredNull).apiKey).toBe('');
  });

  it('does not overwrite a key already present in an archive', () => {
    const restored = prepareBackupForImport(makeBackup({ apiKey: 'archive-key' }), 'local-key');
    expect(readWeather(restored).apiKey).toBe('archive-key');
  });

  it('keeps the local key when the archive has no apiKey field at all', () => {
    const backup = makeBackup();
    const row = backup.tables.settings.find((r) => r.key === 'weather');
    const weather = JSON.parse(String(row!.value_json));
    delete weather.apiKey;
    row!.value_json = JSON.stringify(weather);
    const restored = prepareBackupForImport(backup, 'local-key');
    expect(readWeather(restored).apiKey).toBe('local-key');
  });

  it('rejects invalid archives before touching local data', () => {
    expect(() => prepareBackupForImport({ format: 'nook-backup', version: 1 }, 'local-key')).toThrow(
      /missing its tables/i,
    );
  });
});
