/** Regions that conventionally use Fahrenheit for everyday weather. */
const FAHRENHEIT_REGIONS = new Set(['US', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH']);

/**
 * Pick a sensible default temperature unit from a BCP-47 locale (or the
 * browser's current language when omitted). US-style locales default to
 * Fahrenheit; everything else defaults to Celsius.
 */
export function defaultWeatherUnitsForLocale(locale?: string | null): 'imperial' | 'metric' {
  const candidates: string[] = [];
  if (locale) candidates.push(locale);
  if (typeof navigator !== 'undefined') {
    if (navigator.language) candidates.push(navigator.language);
    if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages);
  }
  for (const candidate of candidates) {
    try {
      const loc = new Intl.Locale(candidate);
      const region = (loc.region || loc.maximize().region || '').toUpperCase();
      if (region) return FAHRENHEIT_REGIONS.has(region) ? 'imperial' : 'metric';
    } catch {
      /* try the next candidate */
    }
  }
  return 'metric';
}

export type WeatherIconName =
  | 'sun'
  | 'sunrise'
  | 'sunset'
  | 'moon'
  | 'cloud-sun'
  | 'cloud-moon'
  | 'cloud'
  | 'cloud-fog'
  | 'cloud-drizzle'
  | 'cloud-rain'
  | 'cloud-snow'
  | 'cloud-lightning'
  | 'thermometer';

export function weatherInfo(code: number, isDay = true): { label: string; icon: WeatherIconName } {
  if (code === 0) return { label: 'Clear', icon: isDay ? 'sun' : 'moon' };
  if (code === 1) return { label: 'Mostly clear', icon: isDay ? 'sun' : 'moon' };
  if (code === 2) return { label: 'Partly cloudy', icon: isDay ? 'cloud-sun' : 'cloud-moon' };
  if (code === 3) return { label: 'Overcast', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: 'cloud-fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: 'cloud-drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: 'cloud-rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', icon: 'cloud-snow' };
  if (code >= 95) return { label: 'Thunderstorm', icon: 'cloud-lightning' };
  return { label: 'Calm', icon: 'cloud' };
}

/** Maps OpenWeatherMap condition ids to WMO-style codes used above. */
export function owmToWmo(id: number): number {
  if (id >= 200 && id < 300) return 95;
  if (id >= 300 && id < 400) return 53;
  if (id >= 500 && id < 600) {
    if (id === 500 || id === 501) return 61;
    if (id === 511) return 66;
    if (id >= 502 && id <= 504) return 65;
    if (id >= 520) return 80;
  }
  if (id >= 600 && id < 700) return id === 600 || id === 601 ? 73 : 71;
  if (id >= 700 && id < 800) return 45;
  if (id === 800) return 0;
  if (id === 801) return 1;
  if (id === 802) return 2;
  if (id === 803 || id === 804) return 3;
  return 3;
}

export function formatTemp(value: number, units: 'imperial' | 'metric'): string {
  return `${Math.round(value)}°${units === 'imperial' ? 'F' : 'C'}`;
}

export function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function formatUnixTime(seconds: number): string {
  return new Date(seconds * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
