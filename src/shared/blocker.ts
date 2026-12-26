import type { BlockerSettings, WeatherSettings } from './types';
import { isInTimeWindow, parseTimeToMinutes } from './date';

export type BlockSchedule = Pick<BlockerSettings, 'scheduleStart' | 'scheduleEnd' | 'scheduleDays'>;

/**
 * Whether the blocker schedule window is active at `now` (local time).
 *
 * Overnight windows (start > end) belong to the day they start: a Monday
 * 22:00–06:00 schedule is active Monday 22:00–23:59 and Tuesday 00:00–06:00,
 * but not Tuesday 22:00 unless Tuesday is also selected.
 */
export function isBlockScheduleActive(now: number, blocker: BlockSchedule): boolean {
  const d = new Date(now);
  const cur = d.getHours() * 60 + d.getMinutes();
  const start = parseTimeToMinutes(blocker.scheduleStart);
  const end = parseTimeToMinutes(blocker.scheduleEnd);
  if (start === end) return false;
  if (start < end) {
    return blocker.scheduleDays.includes(d.getDay()) && isInTimeWindow(cur, start, end);
  }
  // Overnight: the "day" is the day the window started.
  const effDay = cur >= start ? d.getDay() : (d.getDay() + 6) % 7;
  return blocker.scheduleDays.includes(effDay) && isInTimeWindow(cur, start, end);
}

export function sanitizeBlockedDomain(raw: string): string | null {
  let d = (raw ?? '').trim().toLowerCase();
  if (!d) return null;
  d = d
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')
    .replace(/^\*\./, '')
    .replace(/\.+$/, '');
  if (
    !/^[a-z0-9\u00a1-\uffff]([a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?(\.[a-z0-9\u00a1-\uffff]([a-z0-9\u00a1-\uffff-]*[a-z0-9\u00a1-\uffff])?)+$/i.test(
      d,
    )
  ) {
    return null;
  }
  try {
    const url = new URL(`https://${d}/`);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return d;
  }
}

function hostCoveredByDomain(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, '');
  const d = domain.toLowerCase().replace(/^www\./, '');
  return h === d || h.endsWith(`.${d}`);
}

export interface HostPermissionContext {
  /** Domains still in the user's block list after the deletion. */
  remainingBlockedDomains: string[];
  weather?: WeatherSettings | null;
  metricEndpoints?: Array<string | null | undefined>;
}

/**
 * Decide whether the optional host permission for a just-deleted blocked
 * domain can be revoked: only when no remaining blocker entry, configured
 * weather provider, or configured metric endpoint still needs that host.
 */
export function isBlockedDomainHostStillNeeded(domain: string, ctx: HostPermissionContext): boolean {
  const d = domain.trim().toLowerCase().replace(/^www\./, '');
  if (!d) return false;

  // Keep access if another blocked entry overlaps (same host, a subdomain of
  // it, or one of its parent domains).
  for (const otherRaw of ctx.remainingBlockedDomains) {
    const other = otherRaw.trim().toLowerCase().replace(/^www\./, '');
    if (!other) continue;
    if (other === d || other.endsWith(`.${d}`) || d.endsWith(`.${other}`)) return true;
  }

  const weather = ctx.weather;
  if (weather) {
    const weatherConfigured = Boolean(
      weather.enabled || weather.city?.trim() || weather.apiKey?.trim() || (weather.lat != null && weather.lon != null),
    );
    if (weatherConfigured) {
      const weatherHosts =
        weather.provider === 'open-meteo'
          ? ['api.open-meteo.com', 'geocoding-api.open-meteo.com']
          : ['api.openweathermap.org'];
      if (weatherHosts.some((host) => hostCoveredByDomain(host, d))) return true;
    }
  }

  for (const endpoint of ctx.metricEndpoints ?? []) {
    if (!endpoint) continue;
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      if (hostCoveredByDomain(url.hostname, d)) return true;
    } catch {
      /* ignore malformed metric endpoints */
    }
  }

  return false;
}
