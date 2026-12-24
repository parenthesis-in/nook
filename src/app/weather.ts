import type { WeatherCache, WeatherDay, WeatherSettings } from '../shared/types';
import { owmToWmo } from '../shared/weather';

export interface WeatherFetchResult {
  cache: WeatherCache;
  coords?: { lat: number; lon: number; label: string };
}

async function fetchJson(url: string, timeoutMs = 12000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.message) detail = String(body.message);
      } catch {
        /* ignore */
      }
      throw new Error(detail);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOpenMeteo(settings: WeatherSettings): Promise<WeatherFetchResult> {
  let { lat, lon } = settings;
  let label = settings.city?.trim() || 'Your location';
  let coords: WeatherFetchResult['coords'];

  if (lat == null || lon == null) {
    const city = settings.city.trim();
    if (!city) throw new Error('Add a city or coordinates first.');
    const geo = await fetchJson(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
    );
    const hit = geo?.results?.[0];
    if (!hit) throw new Error(`Could not find "${city}". Try a nearby city or enter coordinates.`);
    lat = Number(hit.latitude);
    lon = Number(hit.longitude);
    label = [hit.name, hit.admin1, hit.country_code].filter(Boolean).slice(0, 2).join(', ');
    coords = { lat, lon, label };
  }

  const tempUnit = settings.units === 'imperial' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' : '';
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max` +
    `&timezone=auto&forecast_days=4${tempUnit}`;
  const data = await fetchJson(url);
  const cur = data.current;
  const daily = data.daily;
  if (!cur || !daily) throw new Error('Unexpected weather response.');

  const days: WeatherDay[] = [];
  for (let i = 1; i < Math.min(4, daily.time?.length ?? 0); i++) {
    days.push({
      date: daily.time[i],
      code: Number(daily.weather_code?.[i] ?? 0),
      high: Number(daily.temperature_2m_max?.[i] ?? 0),
      low: Number(daily.temperature_2m_min?.[i] ?? 0),
      precip: daily.precipitation_probability_max?.[i] ?? undefined,
    });
  }

  return {
    coords,
    cache: {
      fetchedAt: Date.now(),
      locationLabel: label,
      temp: Number(cur.temperature_2m),
      feelsLike: Number(cur.apparent_temperature),
      humidity: Number(cur.relative_humidity_2m),
      code: Number(cur.weather_code ?? 0),
      isDay: cur.is_day === 1 || cur.is_day === true,
      sunrise: String(daily.sunrise?.[0] ?? ''),
      sunset: String(daily.sunset?.[0] ?? ''),
      days,
      units: settings.units,
      provider: 'open-meteo',
    },
  };
}

async function fetchOpenWeatherMap(settings: WeatherSettings): Promise<WeatherFetchResult> {
  const key = settings.apiKey.trim();
  if (!key) throw new Error('OpenWeatherMap needs an API key.');
  let { lat, lon } = settings;
  let label = settings.city?.trim() || 'Your location';
  let coords: WeatherFetchResult['coords'];

  if (lat == null || lon == null) {
    const city = settings.city.trim();
    if (!city) throw new Error('Add a city or coordinates first.');
    const geo = await fetchJson(
      `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(city)}&limit=1&appid=${encodeURIComponent(key)}`,
    );
    const hit = geo?.[0];
    if (!hit) throw new Error(`Could not find "${city}". Try a nearby city or enter coordinates.`);
    lat = Number(hit.lat);
    lon = Number(hit.lon);
    label = [hit.name, hit.state, hit.country].filter(Boolean).slice(0, 2).join(', ');
    coords = { lat, lon, label };
  }

  const unitParam = settings.units === 'imperial' ? 'imperial' : 'metric';
  const base = `https://api.openweathermap.org/data/2.5`;
  const [cur, forecast] = await Promise.all([
    fetchJson(`${base}/weather?lat=${lat}&lon=${lon}&units=${unitParam}&appid=${encodeURIComponent(key)}`),
    fetchJson(`${base}/forecast?lat=${lat}&lon=${lon}&units=${unitParam}&appid=${encodeURIComponent(key)}`),
  ]);

  const condition = cur.weather?.[0] ?? {};
  const wmo = owmToWmo(Number(condition.id ?? 800));
  const isDay = String(condition.icon ?? '01d').endsWith('d');

  // Build 3 upcoming daily summaries from the 3-hour forecast feed.
  const byDay = new Map<string, { high: number; low: number; codes: number[]; precip: number }>();
  for (const item of forecast.list ?? []) {
    const d = new Date(Number(item.dt) * 1000);
    const keyStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const entry = byDay.get(keyStr) ?? { high: -Infinity, low: Infinity, codes: [], precip: 0 };
    entry.high = Math.max(entry.high, Number(item.main?.temp_max ?? item.main?.temp ?? 0));
    entry.low = Math.min(entry.low, Number(item.main?.temp_min ?? item.main?.temp ?? 0));
    entry.codes.push(owmToWmo(Number(item.weather?.[0]?.id ?? 800)));
    entry.precip = Math.max(entry.precip, Math.round(Number(item.pop ?? 0) * 100));
    byDay.set(keyStr, entry);
  }
  const todayKey = new Date().toISOString().slice(0, 10);
  const days: WeatherDay[] = Array.from(byDay.entries())
    .filter(([date]) => date > todayKey)
    .slice(0, 3)
    .map(([date, v]) => ({
      date,
      code: v.codes[Math.floor(v.codes.length / 2)] ?? 0,
      high: v.high,
      low: v.low,
      precip: v.precip,
    }));

  return {
    coords,
    cache: {
      fetchedAt: Date.now(),
      locationLabel: label,
      temp: Number(cur.main?.temp ?? 0),
      feelsLike: Number(cur.main?.feels_like ?? 0),
      humidity: Number(cur.main?.humidity ?? 0),
      code: wmo,
      isDay,
      sunrise: new Date(Number(cur.sys?.sunrise ?? 0) * 1000).toISOString(),
      sunset: new Date(Number(cur.sys?.sunset ?? 0) * 1000).toISOString(),
      days,
      units: settings.units,
      provider: 'openweathermap',
    },
  };
}

export async function fetchWeather(settings: WeatherSettings): Promise<WeatherFetchResult> {
  if (settings.provider === 'openweathermap') return fetchOpenWeatherMap(settings);
  return fetchOpenMeteo(settings);
}
