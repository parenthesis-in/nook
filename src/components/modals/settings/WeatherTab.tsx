import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudSun,
  Droplets,
  Eye,
  EyeOff,
  KeyRound,
  LocateFixed,
  MapPin,
  RefreshCw,
  Sunrise,
  Sunset,
  Thermometer,
  Unplug,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { relativeTime } from '../../../shared/date';
import type { WeatherSettings } from '../../../shared/types';
import { formatClockTime, formatTemp, weatherInfo } from '../../../shared/weather';
import { isExtension, requestHostPermission } from '../../../app/platform';
import { Spinner, Switch, WeatherGlyph } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

type Draft = Pick<WeatherSettings, 'provider' | 'city' | 'units' | 'apiKey' | 'ttlMinutes'>;

const TTL_OPTIONS = [10, 15, 30, 60, 120, 240];

export function WeatherTab() {
  const weather = useApp((s) => s.settings.weather);
  const cache = useApp((s) => s.settings.weather_cache);
  const loading = useApp((s) => s.weatherLoading);
  const error = useApp((s) => s.weatherError);
  const updateSetting = useApp((s) => s.updateSetting);
  const refreshWeather = useApp((s) => s.refreshWeather);
  const toast = useApp((s) => s.toast);

  const [draft, setDraft] = useState<Draft>({
    provider: weather.provider,
    city: weather.city,
    units: weather.units,
    apiKey: weather.apiKey,
    ttlMinutes: weather.ttlMinutes,
  });
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showKey, setShowKey] = useState(false);

  // Adopt server-side changes (e.g. geocoded coordinates, restored backup) when they settle.
  useEffect(() => {
    setDraft({
      provider: weather.provider,
      city: weather.city,
      units: weather.units,
      apiKey: weather.apiKey,
      ttlMinutes: weather.ttlMinutes,
    });
  }, [weather.provider, weather.city, weather.units, weather.apiKey, weather.ttlMinutes]);

  const busy = saving || loading || locating;
  const dirty =
    draft.provider !== weather.provider ||
    draft.city.trim() !== weather.city.trim() ||
    draft.units !== weather.units ||
    draft.ttlMinutes !== weather.ttlMinutes ||
    (draft.provider === 'openweathermap' && draft.apiKey.trim() !== weather.apiKey.trim());

  const info = cache ? weatherInfo(cache.code, cache.isDay) : null;

  const providerOrigins =
    draft.provider === 'open-meteo'
      ? ['https://api.open-meteo.com/*', 'https://geocoding-api.open-meteo.com/*']
      : ['https://api.openweathermap.org/*'];

  /**
   * Auto-detect the device's current coordinates (only after an explicit user
   * click), store them locally and fetch weather straight from those
   * coordinates — skipping manual city entry and forward geocoding.
   */
  const detectLocation = async () => {
    if (busy) return;
    if (draft.provider === 'openweathermap' && !draft.apiKey.trim()) {
      toast('OpenWeatherMap needs an API key. Add one below, or switch to Open-Meteo.', 'danger');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast('Location detection isn’t available in this browser. Enter a city manually instead.', 'danger');
      return;
    }
    setLocating(true);
    try {
      // Ask for weather-host access first while the click gesture is fresh.
      if (isExtension) {
        const granted = await requestHostPermission(providerOrigins);
        if (!granted) {
          toast('Access wasn’t granted, so Nook won’t contact the weather service.', 'danger');
          return;
        }
      }
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 12000,
          // Always ask for a fresh fix: the user explicitly clicked locate.
          maximumAge: 0,
        });
      });
      const lat = Math.round(position.coords.latitude * 10000) / 10000;
      const lon = Math.round(position.coords.longitude * 10000) / 10000;
      const prev = useApp.getState().settings.weather;
      await updateSetting('weather', {
        enabled: true,
        provider: draft.provider,
        city: 'Current location',
        units: draft.units,
        apiKey: draft.provider === 'openweathermap' ? draft.apiKey.trim() : prev.apiKey,
        ttlMinutes: draft.ttlMinutes,
        lat,
        lon,
      });
      toast(`Location detected (${lat.toFixed(2)}, ${lon.toFixed(2)}) — fetching local weather.`, 'success');
    } catch (err: any) {
      const code = Number(err?.code);
      const message =
        code === 1
          ? 'Location access was denied. Allow location access for Nook in your browser settings, or enter a city manually.'
          : code === 2
            ? 'Your current location couldn’t be determined. Enter a city manually instead.'
            : code === 3
              ? 'Location lookup timed out. Try again or enter a city manually.'
              : String(err?.message ?? err);
      toast(message, 'danger');
    } finally {
      setLocating(false);
    }
  };

  const connect = async () => {
    if (busy) return;
    const city = draft.city.trim();
    // Enabling weather with no city auto-detects the current location.
    if (!city) {
      await detectLocation();
      return;
    }
    if (draft.provider === 'openweathermap' && !draft.apiKey.trim()) {
      toast('OpenWeatherMap needs an API key. Add one below, or switch to Open-Meteo.', 'danger');
      return;
    }
    setSaving(true);
    try {
      if (isExtension) {
        const granted = await requestHostPermission(providerOrigins);
        if (!granted) {
          toast('Access wasn’t granted, so Nook won’t contact the weather service.', 'danger');
          return;
        }
      }
      const prev = useApp.getState().settings.weather;
      const cityChanged = draft.provider !== prev.provider || city !== prev.city.trim();
      await updateSetting('weather', {
        enabled: true,
        provider: draft.provider,
        city,
        units: draft.units,
        apiKey: draft.provider === 'openweathermap' ? draft.apiKey.trim() : prev.apiKey,
        ttlMinutes: draft.ttlMinutes,
        lat: cityChanged ? null : prev.lat,
        lon: cityChanged ? null : prev.lon,
      });
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    await updateSetting('weather', { enabled: false });
    toast('Weather disconnected. Cached conditions stay on this device.');
  };

  const refreshNow = async () => {
    await refreshWeather(true);
  };

  const ttlChoices = TTL_OPTIONS.includes(draft.ttlMinutes) ? TTL_OPTIONS : [...TTL_OPTIONS, draft.ttlMinutes].sort((a, b) => a - b);
  const providerHost = draft.provider === 'open-meteo' ? 'api.open-meteo.com' : 'api.openweathermap.org';

  return (
    <SettingsPage
      title="Weather"
      desc="An optional conditions pill in the top bar. Nook makes zero network requests by default; weather stays completely off until you read the note below and press Connect."
    >
      {/* Current state / preview */}
      {cache && info ? (
        <div className={`wx-preview card-inset ${weather.enabled ? 'is-on' : 'is-off'}`}>
          <div className="wx-preview-top">
            <div className="wx-preview-main">
              <span className="wx-preview-icon">
                <WeatherGlyph icon={info.icon} size={34} strokeWidth={1.6} />
              </span>
              <div>
                <div className="wx-preview-temp tnum">{formatTemp(cache.temp, cache.units)}</div>
                <div className="wx-preview-cond">
                  {info.label} · {cache.locationLabel}
                </div>
              </div>
            </div>
            <div className="wx-preview-chip">
              <span className={`chip ${weather.enabled ? 'accent' : ''}`}>
                {weather.enabled ? <Check size={11} /> : <WifiOff size={11} />}
                {weather.enabled ? 'Connected' : 'Disconnected'}
              </span>
              <span className="tiny muted">
                {cache.provider === 'open-meteo' ? 'Open-Meteo' : 'OpenWeatherMap'} · fetched {relativeTime(cache.fetchedAt)}
              </span>
            </div>
          </div>

          <div className="wx-preview-facts">
            <span>
              <Thermometer size={13} /> Feels like {formatTemp(cache.feelsLike, cache.units)}
            </span>
            <span>
              <Droplets size={13} /> {Math.round(cache.humidity)}% humidity
            </span>
            {cache.sunrise && (
              <span>
                <Sunrise size={13} /> {formatClockTime(cache.sunrise)}
              </span>
            )}
            {cache.sunset && (
              <span>
                <Sunset size={13} /> {formatClockTime(cache.sunset)}
              </span>
            )}
          </div>

          {cache.days.length > 0 && (
            <div className="wx-forecast">
              {cache.days.map((day) => {
                const di = weatherInfo(day.code, true);
                const d = new Date(`${day.date}T12:00:00`);
                return (
                  <div key={day.date} className="wx-day">
                    <span className="wx-day-name">{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                    <WeatherGlyph icon={di.icon} size={18} />
                    <span className="wx-day-temps tnum">
                      <strong>{Math.round(day.high)}°</strong> {Math.round(day.low)}°
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {weather.enabled && (
            <div className="wx-preview-actions">
              <button type="button" className="btn btn-sm" onClick={() => void refreshNow()} disabled={loading}>
                {loading ? <Spinner size={12} /> : <RefreshCw />} Refresh now
              </button>
              <span className="tiny muted">
                Auto-refreshes every {weather.ttlMinutes} min while Nook is open
              </span>
              <button type="button" className="btn btn-sm btn-ghost wx-disconnect" onClick={() => void disconnect()}>
                <Unplug /> Disconnect
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="wx-empty card-inset">
          <span className="wx-empty-icon">
            <CloudSun size={22} />
          </span>
          <div className="grow">
            <div className="switch-title">No weather data yet</div>
            <div className="switch-desc">
              Choose a provider, then enter a city or press <strong>Use my current location</strong>. Nothing is fetched until you
              press <strong>Connect &amp; fetch</strong>, and your browser will ask permission for the provider’s domain first.
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="blk-alert is-warn wx-error" role="alert">
          <AlertTriangle size={17} />
          <div className="grow">
            <div className="blk-alert-title">Couldn’t update the weather</div>
            <div className="blk-alert-desc">{error}</div>
          </div>
          {weather.enabled && (
            <button type="button" className="btn btn-sm" onClick={() => void refreshNow()} disabled={loading}>
              {loading ? <Spinner size={12} /> : <RefreshCw />} Try again
            </button>
          )}
        </div>
      )}

      <SettingsSection title="Provider & location" icon={<MapPin size={15} />}>
        <div className="wx-providers" role="group" aria-label="Weather provider">
          <button
            type="button"
            className={`wx-provider ${draft.provider === 'open-meteo' ? 'is-active' : ''}`}
            onClick={() => setDraft((d) => ({ ...d, provider: 'open-meteo' }))}
            aria-pressed={draft.provider === 'open-meteo'}
          >
            <span className="wx-provider-head">
              <span className="wx-provider-name">Open-Meteo</span>
              {draft.provider === 'open-meteo' && <Check size={14} />}
            </span>
            <span className="wx-provider-desc">Free, no account and no API key. City lookup plus current conditions and a 3-day outlook.</span>
            <span className="wx-provider-tag">No key needed</span>
          </button>
          <button
            type="button"
            className={`wx-provider ${draft.provider === 'openweathermap' ? 'is-active' : ''}`}
            onClick={() => setDraft((d) => ({ ...d, provider: 'openweathermap' }))}
            aria-pressed={draft.provider === 'openweathermap'}
          >
            <span className="wx-provider-head">
              <span className="wx-provider-name">OpenWeatherMap</span>
              {draft.provider === 'openweathermap' && <Check size={14} />}
            </span>
            <span className="wx-provider-desc">Bring your own API key from openweathermap.org. Current conditions plus a 3-day forecast.</span>
            <span className="wx-provider-tag">
              <KeyRound size={10} /> API key required
            </span>
          </button>
        </div>

        <div className="wx-fields">
          <div className="field">
            <label htmlFor="wx-city">City</label>
            <input
              id="wx-city"
              className="input"
              placeholder="Lisbon, Portland OR, Kyoto…"
              value={draft.city}
              onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void connect();
                }
              }}
              maxLength={80}
              autoComplete="off"
            />
            <div className="field-hint">
              {weather.lat != null && weather.lon != null
                ? `Last resolved to ${weather.lat.toFixed(2)}, ${weather.lon.toFixed(2)}. Editing the city looks it up again when you connect.`
                : 'The city name is sent to the provider’s geocoder once to find coordinates, then coordinates are used for forecasts.'}
            </div>
            <div className="wx-geo-row">
              <button type="button" className="btn btn-sm wx-geo-btn" onClick={() => void detectLocation()} disabled={busy}>
                {locating ? <Spinner size={12} /> : <LocateFixed size={14} />}{' '}
                {locating ? 'Detecting location…' : 'Use my current location'}
              </button>
              <span className="tiny muted">Detects coordinates once on this device — no city typing needed.</span>
            </div>
          </div>

          <div className="field">
            <label htmlFor="wx-units">Temperature units</label>
            <select
              id="wx-units"
              className="select"
              value={draft.units}
              onChange={(e) => setDraft((d) => ({ ...d, units: e.target.value as 'imperial' | 'metric' }))}
            >
              <option value="imperial">Fahrenheit (°F)</option>
              <option value="metric">Celsius (°C)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="wx-ttl">Refresh interval</label>
            <select
              id="wx-ttl"
              className="select"
              value={draft.ttlMinutes}
              onChange={(e) => setDraft((d) => ({ ...d, ttlMinutes: Number(e.target.value) }))}
            >
              {ttlChoices.map((m) => (
                <option key={m} value={m}>
                  Every {m} minute{m === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <div className="field-hint">Cached in SQLite until the interval passes, so reopening tabs doesn’t re-fetch.</div>
          </div>
        </div>

        {draft.provider === 'openweathermap' && (
          <div className="field">
            <label htmlFor="wx-key">OpenWeatherMap API key</label>
            <div className="wx-key-row">
              <input
                id="wx-key"
                className="input mono grow"
                type={showKey ? 'text' : 'password'}
                placeholder="Paste your API key"
                value={draft.apiKey}
                onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                data-tip={showKey ? 'Hide' : 'Show'}
              >
                {showKey ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <div className="field-hint">Stored only in your local SQLite settings. It is sent only to api.openweathermap.org as part of each forecast request.</div>
          </div>
        )}

        <div className="wx-consent">
          <div className="grow">
            <div className="switch-title">Weather enabled</div>
            <div className="switch-desc">
              Use the button below to turn weather on — it asks for permission for <code>{providerHost}</code> and then fetches once.
              Switching this off disconnects weather immediately and stops all future requests.
            </div>
          </div>
          <Switch
            checked={weather.enabled}
            onChange={(next) => {
              if (next) void connect();
              else void disconnect();
            }}
            label="Weather enabled"
            disabled={busy}
          />
        </div>

        <div className="wx-actions">
          <button type="button" className="btn btn-primary" onClick={() => void connect()} disabled={busy}>
            {busy ? <Spinner size={12} /> : <CloudSun />}
            {busy
              ? locating
                ? 'Detecting location…'
                : 'Contacting provider…'
              : weather.enabled
                ? dirty
                  ? 'Save & fetch'
                  : 'Fetch fresh weather'
                : 'Connect & fetch'}
          </button>
          {dirty && weather.enabled && <span className="chip accent">Unsaved changes</span>}
          {!weather.enabled && (
            <span className="tiny muted">
              {isExtension ? 'Your browser will show a permission prompt for the weather host.' : 'Web preview: permission prompts are skipped.'}
            </span>
          )}
        </div>
      </SettingsSection>

      <div className="wx-privacy card-inset">
        <div className="wx-privacy-title">What leaves your device</div>
        <ul className="stg-list">
          <li>
            <strong>Nothing, until you press Connect.</strong> Weather is off by default and Nook never contacts a weather service in the
            background on its own.
          </li>
          <li>
            <strong>Only the minimum.</strong> With {draft.provider === 'open-meteo' ? 'Open-Meteo' : 'OpenWeatherMap'}, Nook sends the
            city name once to look up coordinates (or uses the saved coordinates), then requests the forecast from{' '}
            <code>{providerHost}</code>. No identifiers, browsing data or Nook data are attached.
          </li>
          <li>
            <strong>Permission can be revoked.</strong> Access is requested through Chrome’s optional host permissions. Disconnecting
            stops requests; removing the extension removes everything.
          </li>
        </ul>
      </div>

      {weather.enabled && (
        <div className="stg-inline-note">
          <WifiOff size={12} /> Offline or on a plane? Nook keeps showing the last cached conditions and notes how long ago they were
          fetched.
        </div>
      )}
    </SettingsPage>
  );
}
