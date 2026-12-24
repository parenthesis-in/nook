import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  Cloud,
  Droplets,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sunrise,
  Sunset,
  Thermometer,
} from 'lucide-react';
import { useApp } from '../app/store';
import { SEARCH_ENGINES } from '../shared/defaults';
import { relativeTime } from '../shared/date';
import type { Metric } from '../shared/types';
import { formatClockTime, formatTemp, weatherInfo } from '../shared/weather';
import { useNow } from '../app/hooks';
import { Popover } from './Popover';
import { Sparkline } from './Sparkline';
import { Logo, WeatherGlyph } from './ui';
import { modKeyLabel } from '../app/hooks';

function formatMetricValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 10_000) return `${(value / 1000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  if (Number.isInteger(value)) return value.toLocaleString('en-US');
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function TopBar() {
  const showSearch = useApp((s) => s.settings.layout.showSearch);
  const showMetrics = useApp((s) => s.settings.layout.showMetrics);
  const showWallpaperQuick = useApp((s) => s.settings.layout.wallpaperQuickButton);
  const engine = useApp((s) => s.settings.search.engine);
  const weatherEnabled = useApp((s) => s.settings.weather.enabled);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);
  const setModal = useApp((s) => s.setModal);
  const engineName = SEARCH_ENGINES[engine]?.name ?? 'Google';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="brand"
          onClick={() => setPaletteOpen(true)}
          aria-label="Open Nook command palette"
          data-tip={`Nook — press ${modKeyLabel()}+K for commands`}
          data-tip-pos="bottom"
        >
          <span className="brand-logo">
            <Logo size={30} />
          </span>
          <span className="brand-name">Nook</span>
        </button>
      </div>
      <div className="topbar-right">
        {showMetrics && <MetricsRow />}
        {weatherEnabled && <WeatherPill />}
        {showSearch && (
          <button
            type="button"
            className="pill search-pill"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search or jump to"
          >
            <Search />
            <span className="search-pill-label">Search with {engineName}</span>
            <span className="kbd">{modKeyLabel()} K</span>
          </button>
        )}
        {showWallpaperQuick && (
          <button
            type="button"
            className="pill pill-icon wallpaper-quick-btn"
            onClick={() => setModal('wallpapers')}
            aria-label="Change wallpaper"
            data-tip="Wallpapers"
            data-tip-pos="bottom"
          >
            <ImageIcon />
          </button>
        )}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Weather pill                                                        */
/* ------------------------------------------------------------------ */

function WeatherPill() {
  const cache = useApp((s) => s.settings.weather_cache);
  const loading = useApp((s) => s.weatherLoading);
  const error = useApp((s) => s.weatherError);
  const refreshWeather = useApp((s) => s.refreshWeather);
  const setModal = useApp((s) => s.setModal);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const now = useNow(30000);

  const info = cache ? weatherInfo(cache.code, cache.isDay) : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`pill weather-pill ${open ? 'is-active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="Weather details"
        aria-expanded={open}
      >
        {loading && !cache ? (
          <>
            <span className="spinner-dot" />
            <span className="weather-label">Loading weather…</span>
          </>
        ) : cache && info ? (
          <>
            <WeatherGlyph icon={info.icon} size={17} />
            <span className="weather-temp">{formatTemp(cache.temp, cache.units)}</span>
            <span className="weather-label">{info.label}</span>
          </>
        ) : (
          <>
            <Cloud />
            <span className="weather-label">{error ? 'Weather unavailable' : 'Set up weather'}</span>
          </>
        )}
      </button>
      <Popover open={open} anchorRef={btnRef} onClose={() => setOpen(false)} align="end" width={304} className="weather-pop">
        {cache && info ? (
          <>
            <div className="wp-head">
              <div>
                <div className="wp-loc">{cache.locationLabel}</div>
                <div className="wp-updated">
                  Updated {relativeTime(cache.fetchedAt, now)}
                  {loading ? ' · refreshing…' : ''}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn sm"
                onClick={() => void refreshWeather(true)}
                disabled={loading}
                aria-label="Refresh weather"
                data-tip="Refresh"
              >
                <RefreshCw className={loading ? 'spin' : ''} />
              </button>
            </div>
            <div className="wp-main">
              <div className="wp-icon">
                <WeatherGlyph icon={info.icon} size={26} />
              </div>
              <div>
                <div className="wp-temp">{formatTemp(cache.temp, cache.units)}</div>
                <div className="wp-cond">
                  {info.label} · Feels like {formatTemp(cache.feelsLike, cache.units)}
                </div>
              </div>
            </div>
            <div className="wp-facts">
              <div className="wp-fact">
                <Droplets />
                <span>Humidity {Math.round(cache.humidity)}%</span>
              </div>
              <div className="wp-fact">
                <Thermometer />
                <span>
                  H {formatTemp(Math.max(...cache.days.map((d) => d.high), cache.temp), cache.units)} · L{' '}
                  {formatTemp(Math.min(...cache.days.map((d) => d.low), cache.temp), cache.units)}
                </span>
              </div>
              <div className="wp-fact">
                <Sunrise />
                <span>Rise {formatClockTime(cache.sunrise)}</span>
              </div>
              <div className="wp-fact">
                <Sunset />
                <span>Set {formatClockTime(cache.sunset)}</span>
              </div>
            </div>
            {cache.days.length > 0 && (
              <div className="wp-days">
                {cache.days.slice(0, 5).map((day, idx) => {
                  const dInfo = weatherInfo(day.code, true);
                  const [y, m, d] = day.date.split('-').map(Number);
                  const label = idx === 0 ? 'Today' : new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
                  return (
                    <div className="wp-day" key={day.date}>
                      <WeatherGlyph icon={dInfo.icon} size={15} />
                      <span className="wp-day-name">{label}</span>
                      <span className="wp-day-cond">{dInfo.label}</span>
                      <span className="wp-day-temp">
                        {Math.round(day.high)}° / {Math.round(day.low)}°
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {error && <div className="wp-error">{error}</div>}
          </>
        ) : (
          <>
            <div className="wp-head">
              <div className="wp-loc">Weather is off the grid</div>
            </div>
            <div className="wp-empty">
              {error
                ? error
                : 'Nook makes zero network requests by default. Turn on weather in Settings and connect a provider to see current conditions here.'}
            </div>
          </>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setOpen(false);
              setModal('settings', 'weather');
            }}
          >
            <Settings /> Weather settings
          </button>
          {cache && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => void refreshWeather(true)}
              disabled={loading}
            >
              <RefreshCw className={loading ? 'spin' : ''} /> Refresh
            </button>
          )}
        </div>
      </Popover>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Metric pills                                                        */
/* ------------------------------------------------------------------ */

function MetricsRow() {
  const metrics = useApp((s) => s.metrics);
  const history = useApp((s) => s.metricHistory);
  const setModal = useApp((s) => s.setModal);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const byMetric = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const h of history) {
      const arr = map.get(h.metric_id) ?? [];
      arr.push(h.value);
      map.set(h.metric_id, arr);
    }
    return map;
  }, [history]);

  if (!metrics.length) {
    return (
      <div className="metrics-row">
        <button
          type="button"
          className="pill metric-pill metric-add-pill"
          onClick={() => setModal('settings', 'metrics')}
          data-tip="Add a metric to track"
          data-tip-pos="bottom"
        >
          <Activity />
          <span className="metric-name">Track a metric</span>
        </button>
      </div>
    );
  }

  const capped = metrics.slice(0, 4);
  return (
    <div className="metrics-row">
      {capped.map((metric) => (
        <MetricPill
          key={metric.id}
          metric={metric}
          values={byMetric.get(metric.id) ?? []}
          open={selectedId === metric.id}
          onToggle={() => setSelectedId((cur) => (cur === metric.id ? null : metric.id))}
          onClose={() => setSelectedId(null)}
        />
      ))}
      {metrics.length > 4 && (
        <button
          type="button"
          className="pill pill-icon"
          onClick={() => setModal('settings', 'metrics')}
          aria-label="All metrics"
          data-tip="All metrics"
          data-tip-pos="bottom"
        >
          <Plus />
        </button>
      )}
    </div>
  );
}

function MetricPill({
  metric,
  values,
  open,
  onToggle,
  onClose,
}: {
  metric: Metric;
  values: number[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const recent = values.slice(-12);
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`pill metric-pill ${open ? 'is-active' : ''}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${metric.label}: ${formatMetricValue(metric.current_value)}${metric.unit ? ` ${metric.unit}` : ''}`}
      >
        <span className="metric-dot" />
        <span className="metric-name">{metric.label}</span>
        <span className="metric-val">{formatMetricValue(metric.current_value)}</span>
        {metric.unit && <span className="metric-unit">{metric.unit}</span>}
        {recent.length > 1 && (
          <span className="metric-spark" aria-hidden="true">
            {recent.slice(-9).map((v, i) => {
              const min = Math.min(...recent);
              const max = Math.max(...recent);
              const pct = max === min ? 0.5 : (v - min) / (max - min);
              return <i key={i} style={{ height: `${3 + pct * 11}px` }} />;
            })}
          </span>
        )}
      </button>
      <Popover open={open} anchorRef={ref} onClose={onClose} align="end" width={284} className="metric-pop">
        <MetricPopoverBody metric={metric} values={values} onClose={onClose} />
      </Popover>
    </>
  );
}

function MetricPopoverBody({ metric, values, onClose }: { metric: Metric; values: number[]; onClose: () => void }) {
  const logMetricValue = useApp((s) => s.logMetricValue);
  const setModal = useApp((s) => s.setModal);
  const sources = useApp((s) => s.metricSources);
  const [draft, setDraft] = useState('');
  const source = sources.find((s) => s.metric_id === metric.id);
  const recent = values.slice(-30);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const num = Number(draft);
    if (!Number.isFinite(num) || draft.trim() === '') return;
    void logMetricValue(metric.id, num);
    setDraft('');
  };

  return (
    <>
      <div className="row-between">
        <div className="row">
          <span className="metric-dot" style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)' }} />
          <span className="eyebrow" style={{ letterSpacing: '0.1em' }}>
            {metric.label}
          </span>
        </div>
        {source?.is_enabled ? (
          <span className="chip accent" data-tip={source.last_error ? source.last_error : `Polls every ${source.interval_minutes} min`}>
            <Activity /> live
          </span>
        ) : null}
      </div>
      <div className="mp-value" style={{ marginTop: 8 }}>
        {formatMetricValue(metric.current_value)}
        {metric.unit && <span className="mp-unit">{metric.unit}</span>}
      </div>
      {recent.length > 1 ? (
        <div style={{ marginTop: 8 }}>
          <Sparkline values={recent} width={252} height={54} />
          <div className="row-between tiny muted" style={{ marginTop: 2 }}>
            <span>{recent.length} recent entries</span>
            <span>
              min {formatMetricValue(Math.min(...recent))} · max {formatMetricValue(Math.max(...recent))}
            </span>
          </div>
        </div>
      ) : (
        <div className="sparkline-empty">Log a few values to see a trend here.</div>
      )}
      <form className="mp-log" onSubmit={submit}>
        <input
          className="input sm"
          type="number"
          step="any"
          inputMode="decimal"
          placeholder={`Log new value${metric.unit ? ` (${metric.unit})` : ''}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="New metric value"
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={draft.trim() === ''}>
          Log
        </button>
      </form>
      <div className="divider" />
      <div className="row-between">
        <span className="tiny muted">
          {source ? (source.is_enabled ? `JSON · every ${source.interval_minutes}m` : 'JSON source paused') : 'Manual metric'}
        </span>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            onClose();
            setModal('settings', 'metrics');
          }}
        >
          Edit &amp; sources
        </button>
      </div>
    </>
  );
}
