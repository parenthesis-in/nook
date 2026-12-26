import { describe, expect, it } from 'vitest';
import {
  isBlockScheduleActive,
  isBlockedDomainHostStillNeeded,
  sanitizeBlockedDomain,
} from './blocker';
import type { BlockerSettings, WeatherSettings } from './types';

// Local-time helper. January 5, 2026 is a Monday.
function localDate(day: number, hour: number, minute = 0): number {
  return new Date(2026, 0, day, hour, minute, 0, 0).getTime();
}

function schedule(overrides: Partial<BlockerSettings> = {}): BlockerSettings {
  return {
    enabled: true,
    scheduleStart: '09:00',
    scheduleEnd: '17:00',
    scheduleDays: [1, 2, 3, 4, 5], // Mon–Fri
    pauseMinutes: 5,
    ...overrides,
  };
}

describe('isBlockScheduleActive', () => {
  it('matches a daytime window only inside [start, end) on selected days', () => {
    const s = schedule();
    expect(isBlockScheduleActive(localDate(5, 8, 59), s)).toBe(false);
    expect(isBlockScheduleActive(localDate(5, 9, 0), s)).toBe(true);
    expect(isBlockScheduleActive(localDate(5, 16, 59), s)).toBe(true);
    expect(isBlockScheduleActive(localDate(5, 17, 0), s)).toBe(false);
    // Saturday is not selected.
    expect(isBlockScheduleActive(localDate(10, 12, 0), s)).toBe(false);
  });

  it('treats an overnight window as belonging to the day it starts', () => {
    const mondayNight = schedule({
      scheduleStart: '22:00',
      scheduleEnd: '06:00',
      scheduleDays: [1], // Monday only
    });
    // Monday 22:00–23:59.
    expect(isBlockScheduleActive(localDate(5, 21, 59), mondayNight)).toBe(false);
    expect(isBlockScheduleActive(localDate(5, 22, 0), mondayNight)).toBe(true);
    expect(isBlockScheduleActive(localDate(5, 23, 59), mondayNight)).toBe(true);
    // Tuesday 00:00–05:59 is still Monday's window.
    expect(isBlockScheduleActive(localDate(6, 0, 0), mondayNight)).toBe(true);
    expect(isBlockScheduleActive(localDate(6, 5, 59), mondayNight)).toBe(true);
    expect(isBlockScheduleActive(localDate(6, 6, 0), mondayNight)).toBe(false);
    // Tuesday night is not selected.
    expect(isBlockScheduleActive(localDate(6, 22, 30), mondayNight)).toBe(false);
    // Monday early morning belongs to Sunday, which is not selected.
    expect(isBlockScheduleActive(localDate(5, 2, 0), mondayNight)).toBe(false);
  });

  it('supports Sunday as day 0 across an overnight boundary into Monday', () => {
    const sundayNight = schedule({
      scheduleStart: '23:30',
      scheduleEnd: '07:15',
      scheduleDays: [0, 6], // Sun + Sat
    });
    expect(isBlockScheduleActive(localDate(4, 23, 45), sundayNight)).toBe(true); // Sunday night
    expect(isBlockScheduleActive(localDate(5, 3, 0), sundayNight)).toBe(true); // Monday early morning
    expect(isBlockScheduleActive(localDate(5, 7, 15), sundayNight)).toBe(false);
    expect(isBlockScheduleActive(localDate(5, 23, 45), sundayNight)).toBe(false); // Monday night
    expect(isBlockScheduleActive(localDate(3, 23, 45), sundayNight)).toBe(true); // Saturday night
    expect(isBlockScheduleActive(localDate(4, 1, 0), sundayNight)).toBe(true); // Sunday early morning belongs to Saturday
    expect(isBlockScheduleActive(localDate(7, 23, 45), sundayNight)).toBe(false); // Wednesday night
    expect(isBlockScheduleActive(localDate(8, 1, 0), sundayNight)).toBe(false); // Thursday early morning belongs to Wednesday
  });

  it('is inactive when start and end are equal or scheduleDays is empty', () => {
    expect(isBlockScheduleActive(localDate(5, 12, 0), schedule({ scheduleStart: '12:00', scheduleEnd: '12:00' }))).toBe(false);
    expect(isBlockScheduleActive(localDate(5, 12, 0), schedule({ scheduleDays: [] }))).toBe(false);
  });
});

describe('sanitizeBlockedDomain', () => {
  it('normalizes URLs, www, wildcards, paths and case', () => {
    expect(sanitizeBlockedDomain('  https://WWW.Example.com/path?q=1  ')).toBe('example.com');
    expect(sanitizeBlockedDomain('*.news.ycombinator.com')).toBe('news.ycombinator.com');
    expect(sanitizeBlockedDomain('example.com.')).toBe('example.com');
  });

  it('rejects empty, malformed, and single-label inputs', () => {
    expect(sanitizeBlockedDomain('')).toBeNull();
    expect(sanitizeBlockedDomain('   ')).toBeNull();
    expect(sanitizeBlockedDomain('not a domain')).toBeNull();
    expect(sanitizeBlockedDomain('localhost')).toBeNull();
  });
});

describe('isBlockedDomainHostStillNeeded', () => {
  const weather = (overrides: Partial<WeatherSettings> = {}): WeatherSettings => ({
    enabled: false,
    provider: 'open-meteo',
    city: '',
    lat: null,
    lon: null,
    apiKey: '',
    units: 'metric',
    ttlMinutes: 30,
    ...overrides,
  });

  it('keeps the permission while another blocked entry overlaps', () => {
    expect(
      isBlockedDomainHostStillNeeded('example.com', { remainingBlockedDomains: ['example.com'] }),
    ).toBe(true);
    expect(
      isBlockedDomainHostStillNeeded('example.com', { remainingBlockedDomains: ['news.example.com'] }),
    ).toBe(true);
    expect(
      isBlockedDomainHostStillNeeded('news.example.com', { remainingBlockedDomains: ['example.com'] }),
    ).toBe(true);
    expect(
      isBlockedDomainHostStillNeeded('example.com', { remainingBlockedDomains: ['notexample.com'] }),
    ).toBe(false);
  });

  it('keeps the permission only for an actively configured weather provider host', () => {
    // Unconfigured weather never holds a host permission.
    expect(isBlockedDomainHostStillNeeded('api.open-meteo.com', { remainingBlockedDomains: [], weather: weather() })).toBe(
      false,
    );
    // Open-Meteo needs both API and geocoding hosts while configured.
    expect(
      isBlockedDomainHostStillNeeded('api.open-meteo.com', {
        remainingBlockedDomains: [],
        weather: weather({ enabled: true }),
      }),
    ).toBe(true);
    expect(
      isBlockedDomainHostStillNeeded('geocoding-api.open-meteo.com', {
        remainingBlockedDomains: [],
        weather: weather({ city: 'Lisbon' }),
      }),
    ).toBe(true);
    // OpenWeatherMap is unrelated to Open-Meteo hosts.
    expect(
      isBlockedDomainHostStillNeeded('api.open-meteo.com', {
        remainingBlockedDomains: [],
        weather: weather({ enabled: true, provider: 'openweathermap' }),
      }),
    ).toBe(false);
    expect(
      isBlockedDomainHostStillNeeded('api.openweathermap.org', {
        remainingBlockedDomains: [],
        weather: weather({ provider: 'openweathermap', apiKey: 'secret' }),
      }),
    ).toBe(true);
  });

  it('keeps the permission when a metric endpoint uses the host or a subdomain', () => {
    expect(
      isBlockedDomainHostStillNeeded('example.com', {
        remainingBlockedDomains: [],
        weather: weather(),
        metricEndpoints: ['https://api.example.com/metrics'],
      }),
    ).toBe(true);
    expect(
      isBlockedDomainHostStillNeeded('example.com', {
        remainingBlockedDomains: [],
        weather: weather(),
        metricEndpoints: ['https://other.example.net/metrics', null, 'not a url', 'file:///tmp/x'],
      }),
    ).toBe(false);
  });

  it('releases the permission once nothing needs the domain', () => {
    expect(
      isBlockedDomainHostStillNeeded('example.com', {
        remainingBlockedDomains: ['other.com'],
        weather: weather({ enabled: true }),
        metricEndpoints: ['https://metrics.other.com/value'],
      }),
    ).toBe(false);
    expect(isBlockedDomainHostStillNeeded('   ', { remainingBlockedDomains: [] })).toBe(false);
  });
});
