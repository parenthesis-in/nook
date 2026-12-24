import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CloudDownload,
  Info,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Unplug,
  X,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { relativeTime } from '../../../shared/date';
import type { Metric, MetricSource } from '../../../shared/types';
import { Sparkline } from '../../Sparkline';
import { ConfirmDialog, Spinner, Switch } from '../../ui';
import { SettingsPage, SettingsSection, formatNumber } from './parts';

function trimNum(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

function lastValueLabel(metric: Metric): string {
  return `${trimNum(metric.current_value)}${metric.unit ? ` ${metric.unit}` : ''}`;
}

export function MetricsTab() {
  const metrics = useApp((s) => s.metrics);
  const history = useApp((s) => s.metricHistory);
  const sources = useApp((s) => s.metricSources);
  const addMetric = useApp((s) => s.addMetric);
  const updateMetric = useApp((s) => s.updateMetric);
  const deleteMetric = useApp((s) => s.deleteMetric);
  const logMetricValue = useApp((s) => s.logMetricValue);
  const pollMetricsNow = useApp((s) => s.pollMetricsNow);
  const reloadMetrics = useApp((s) => s.reloadMetrics);

  const [label, setLabel] = useState('');
  const [unit, setUnit] = useState('');
  const [value, setValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [polling, setPolling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Metric | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [logDrafts, setLogDrafts] = useState<Record<number, string>>({});
  const [expandedSourceId, setExpandedSourceId] = useState<number | null>(null);

  useEffect(() => {
    void reloadMetrics();
  }, [reloadMetrics]);

  const historyByMetric = useMemo(() => {
    const map = new Map<number, { values: number[]; lastAt: number }>();
    for (const h of history) {
      const entry = map.get(h.metric_id) ?? { values: [], lastAt: 0 };
      entry.values.push(h.value);
      entry.lastAt = Math.max(entry.lastAt, h.recorded_at);
      map.set(h.metric_id, entry);
    }
    return map;
  }, [history]);

  const sourceByMetric = useMemo(() => {
    const map = new Map<number, MetricSource>();
    for (const s of sources) map.set(s.metric_id, s);
    return map;
  }, [sources]);

  const enabledSources = sources.filter((s) => s.is_enabled === 1).length;

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    const clean = label.trim();
    if (!clean || adding) return;
    const parsed = value.trim() === '' ? 0 : Number(value);
    if (!Number.isFinite(parsed)) return;
    setAdding(true);
    try {
      const created = await addMetric(clean, unit.trim() || null, parsed);
      if (created) {
        setLabel('');
        setUnit('');
        setValue('');
      }
    } finally {
      setAdding(false);
    }
  };

  const beginEdit = (m: Metric) => {
    setEditingId(m.id);
    setEditLabel(m.label);
    setEditUnit(m.unit ?? '');
  };

  const saveEdit = async (m: Metric) => {
    const clean = editLabel.trim();
    if (!clean) return;
    await updateMetric(m.id, { label: clean, unit: editUnit.trim() || null });
    setEditingId(null);
  };

  const submitLog = async (m: Metric) => {
    const draft = logDrafts[m.id];
    if (draft === undefined || draft.trim() === '') return;
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) return;
    await logMetricValue(m.id, parsed);
    setLogDrafts((d) => {
      const next = { ...d };
      delete next[m.id];
      return next;
    });
  };

  const handlePoll = async () => {
    setPolling(true);
    try {
      await pollMetricsNow();
    } finally {
      setPolling(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await reloadMetrics();
    } finally {
      setRefreshing(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (target) await deleteMetric(target.id);
  };

  return (
    <SettingsPage
      title="Metrics"
      desc="Small numbers worth watching — sleep, reading, workouts, weight, revenue. Track them by hand, or opt in to polling a JSON endpoint you control."
    >
      <SettingsSection
        title="Your metrics"
        icon={<Activity size={15} />}
        action={
          <div className="row gap-6">
            <span className="chip">{metrics.length} tracked</span>
            <button type="button" className="btn btn-sm" onClick={() => void handleRefresh()} disabled={refreshing}>
              {refreshing ? <Spinner size={12} /> : <RefreshCw />} Refresh
            </button>
          </div>
        }
      >
        {metrics.length === 0 ? (
          <div className="empty met-empty">
            <TrendingUp size={28} />
            <div className="empty-title">No metrics yet</div>
            <div className="empty-desc">
              Add your first metric below. It appears as a pill in the top bar with a sparkline of its recent history — click the pill to
              log a new value.
            </div>
          </div>
        ) : (
          <div className="met-list">
            {metrics.map((m) => {
              const hist = historyByMetric.get(m.id);
              const src = sourceByMetric.get(m.id);
              const values = hist?.values.slice(-30) ?? [];
              const editing = editingId === m.id;
              const sourceOpen = expandedSourceId === m.id;
              return (
                <div key={m.id} className="met-card">
                  <div className="met-card-main">
                    {editing ? (
                      <div className="met-edit-row">
                        <div className="field">
                          <label htmlFor={`met-label-${m.id}`}>Label</label>
                          <input
                            id={`met-label-${m.id}`}
                            className="input sm"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            maxLength={40}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void saveEdit(m);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                          />
                        </div>
                        <div className="field met-edit-unit">
                          <label htmlFor={`met-unit-${m.id}`}>Unit</label>
                          <input
                            id={`met-unit-${m.id}`}
                            className="input sm"
                            placeholder="optional"
                            value={editUnit}
                            onChange={(e) => setEditUnit(e.target.value)}
                            maxLength={16}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void saveEdit(m);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                          />
                        </div>
                        <div className="row gap-6 met-edit-actions">
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveEdit(m)} disabled={!editLabel.trim()}>
                            <Check /> Save
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingId(null)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="met-card-head">
                          <div className="met-card-title-wrap">
                            <span className="met-card-label truncate">{m.label}</span>
                            {m.unit && <span className="chip met-unit-chip">{m.unit}</span>}
                            {src?.is_enabled === 1 && (
                              <span className="chip accent met-src-chip">
                                <Link2 size={10} /> JSON feed
                              </span>
                            )}
                          </div>
                          <div className="met-card-value tnum">
                            {formatNumber(m.current_value)}
                            {m.unit && <span className="met-card-unit">{m.unit}</span>}
                          </div>
                        </div>
                        <div className="met-card-meta">
                          <span className="tiny muted">
                            {hist?.lastAt ? `Updated ${relativeTime(hist.lastAt)}` : `Added ${relativeTime(m.updated_at)}`}
                          </span>
                          {values.length > 1 && (
                            <span className="tiny muted">
                              {values.length} recent points
                            </span>
                          )}
                        </div>
                        <div className="met-spark">
                          {values.length > 0 ? (
                            <Sparkline values={values} width={360} height={44} />
                          ) : (
                            <span className="tiny muted">No history yet</span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {!editing && (
                    <div className="met-card-side">
                      <div className="met-log-row">
                        <input
                          className="input sm tnum met-log-input"
                          inputMode="decimal"
                          placeholder="Log value…"
                          aria-label={`Log a new value for ${m.label}`}
                          value={logDrafts[m.id] ?? ''}
                          onChange={(e) => setLogDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void submitLog(m);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => void submitLog(m)}
                          disabled={logDrafts[m.id] === undefined || logDrafts[m.id].trim() === '' || !Number.isFinite(Number(logDrafts[m.id]))}
                          title="Add a value to the history and make it current"
                        >
                          <Plus /> Log
                        </button>
                      </div>
                      <div className="met-card-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${src ? 'is-on-soft' : ''} met-source-btn`}
                          onClick={() => setExpandedSourceId(sourceOpen ? null : m.id)}
                          aria-expanded={sourceOpen}
                        >
                          <Link2 /> {src ? 'JSON source' : 'Connect JSON'}
                        </button>
                        <button type="button" className="icon-btn sm" onClick={() => beginEdit(m)} aria-label={`Edit ${m.label}`} data-tip="Rename">
                          <Pencil />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm is-danger"
                          onClick={() => setDeleteTarget(m)}
                          aria-label={`Delete ${m.label}`}
                          data-tip="Delete metric"
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                  )}

                  {sourceOpen && !editing && (
                    <SourceEditor metric={m} source={src} onClose={() => setExpandedSourceId(null)} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Add a metric" icon={<Plus size={15} />}>
        <form className="met-add" onSubmit={submitAdd}>
          <div className="field met-add-label">
            <label htmlFor="met-new-label">Label</label>
            <input
              id="met-new-label"
              className="input"
              placeholder="e.g. Sleep, Pages read, Weight"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={40}
              autoComplete="off"
            />
          </div>
          <div className="field met-add-value">
            <label htmlFor="met-new-value">Starting value</label>
            <input
              id="met-new-value"
              className="input tnum"
              inputMode="decimal"
              placeholder="0"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <div className="field met-add-unit">
            <label htmlFor="met-new-unit">Unit</label>
            <input
              id="met-new-unit"
              className="input"
              placeholder="hrs, kg, pages…"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              maxLength={16}
              autoComplete="off"
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary met-add-submit"
            disabled={!label.trim() || adding || (value.trim() !== '' && !Number.isFinite(Number(value)))}
          >
            {adding ? <Spinner size={12} /> : <Plus />} Add metric
          </button>
        </form>
        <div className="stg-inline-note">
          Starting value is logged as the first history point. You can log a new value any time from the card above or from the pill’s
          popover in the top bar.
        </div>
      </SettingsSection>

      <SettingsSection
        title="JSON endpoint polling (optional)"
        icon={<CloudDownload size={15} />}
        action={
          <button type="button" className="btn btn-sm" onClick={() => void handlePoll()} disabled={polling || enabledSources === 0}>
            {polling ? <Spinner size={12} /> : <RefreshCw />} Poll now
          </button>
        }
        desc="Point a metric at a JSON URL — your own server, a home-automation bridge, a serverless function. Nook sends a plain GET with no cookies or identifiers, reads one number from the response, and appends it to that metric’s history."
      >
        <div className="met-poll-summary">
          <span className={`chip ${enabledSources > 0 ? 'accent' : ''}`}>
            <Link2 size={11} /> {enabledSources} enabled feed{enabledSources === 1 ? '' : 's'}
          </span>
          <span className="tiny muted">
            Polling runs only while your browser is open, at most once per minute. Sources are fetched directly from your machine.
          </span>
        </div>
        <div className="stg-inline-note">
          <Info size={12} /> Before a source can be polled, Chrome asks for permission to contact that single endpoint’s origin. You can
          remove a source at any time to stop polling it.
        </div>
      </SettingsSection>

      <div className="wx-privacy card-inset met-privacy">
        <div className="wx-privacy-title">
          <ShieldCheck size={14} /> Local by default
        </div>
        <ul className="stg-list">
          <li>
            <strong>No metric ever leaves your device.</strong> Manual metrics live entirely in your local SQLite database and cached
            snapshots.
          </li>
          <li>
            <strong>Endpoints are strictly opt-in.</strong> Nook contacts nothing unless you save an enabled JSON source and grant access
            to that origin. Even then it only performs a GET and reads a numeric field.
          </li>
          <li>
            <strong>You’re in control.</strong> Disable a source, delete it, or poll manually with “Poll now.” Failures are recorded
            locally and shown on the source card.
          </li>
        </ul>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete “${deleteTarget.label}”?`}
          message="The metric, its full value history and any JSON source attached to it will be removed from this device."
          confirmLabel="Delete metric"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </SettingsPage>
  );
}

/* ------------------------------------------------------------------ */
/* Inline JSON source editor                                           */
/* ------------------------------------------------------------------ */

function SourceEditor({ metric, source, onClose }: { metric: Metric; source?: MetricSource; onClose: () => void }) {
  const saveMetricSource = useApp((s) => s.saveMetricSource);
  const deleteMetricSource = useApp((s) => s.deleteMetricSource);
  const toast = useApp((s) => s.toast);
  const pollMetricsNow = useApp((s) => s.pollMetricsNow);

  const [endpoint, setEndpoint] = useState(source?.endpoint ?? '');
  const [valuePath, setValuePath] = useState(source?.value_path ?? '');
  const [interval, setIntervalMin] = useState(String(source?.interval_minutes ?? 15));
  const [enabled, setEnabled] = useState(source ? source.is_enabled === 1 : true);
  const [saving, setSaving] = useState(false);
  const [polling, setPolling] = useState(false);
  const endpointRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endpointRef.current?.focus();
  }, []);

  const endpointTrim = endpoint.trim();
  const urlValid = (() => {
    if (!endpointTrim) return false;
    try {
      const u = new URL(endpointTrim);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  })();
  const intervalNum = Number(interval);
  const intervalValid = Number.isFinite(intervalNum) && intervalNum >= 1;
  const dirty =
    !source ||
    endpointTrim !== source.endpoint ||
    valuePath.trim() !== (source.value_path ?? '') ||
    Math.round(intervalNum) !== source.interval_minutes ||
    (enabled ? 1 : 0) !== source.is_enabled;

  const save = async () => {
    if (!urlValid || !intervalValid || saving) return;
    setSaving(true);
    try {
      const ok = await saveMetricSource(metric.id, {
        endpoint: endpointTrim,
        value_path: valuePath.trim() || null,
        interval_minutes: Math.max(1, Math.round(intervalNum)),
        is_enabled: enabled ? 1 : 0,
      });
      if (ok) {
        // Keep the card open so the user can see the saved feed or poll immediately.
        if (!enabled) onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    await deleteMetricSource(metric.id);
    toast('JSON source removed. Manual logging still works.');
    onClose();
  };

  const pollNow = async () => {
    setPolling(true);
    try {
      await pollMetricsNow();
    } finally {
      setPolling(false);
    }
  };

  return (
    <div className="met-source">
      <div className="met-source-head">
        <span className="met-source-title">
          <Link2 size={13} /> JSON source for {metric.label}
        </span>
        <button type="button" className="icon-btn xs" onClick={onClose} aria-label="Close source editor">
          <X />
        </button>
      </div>

      {source && (
        <div className="met-source-status">
          {source.is_enabled === 1 ? (
            <span className="chip accent">
              <Check size={11} /> Enabled
            </span>
          ) : (
            <span className="chip">Disabled</span>
          )}
          <span className="tiny muted">
            {source.last_polled_at ? `Last polled ${relativeTime(source.last_polled_at)}` : 'Not polled yet'}
          </span>
          {source.last_error && (
            <span className="met-source-error">
              <AlertTriangle size={12} /> {source.last_error}
            </span>
          )}
          {source.is_enabled === 1 && (
            <button type="button" className="btn btn-sm btn-ghost met-source-poll" onClick={() => void pollNow()} disabled={polling}>
              {polling ? <Spinner size={12} /> : <RefreshCw />} Poll now
            </button>
          )}
        </div>
      )}

      <div className="met-source-grid">
        <div className="field met-source-endpoint">
          <label htmlFor={`met-src-url-${metric.id}`}>Endpoint URL</label>
          <input
            ref={endpointRef}
            id={`met-src-url-${metric.id}`}
            className="input mono"
            placeholder="https://example.com/api/stats.json"
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {endpointTrim && !urlValid && <div className="field-error">Enter a full http:// or https:// URL.</div>}
        </div>
        <div className="field met-source-path">
          <label htmlFor={`met-src-path-${metric.id}`}>Value path (optional)</label>
          <input
            id={`met-src-path-${metric.id}`}
            className="input mono"
            placeholder="e.g. data.steps"
            value={valuePath}
            onChange={(e) => setValuePath(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          <div className="field-hint">
            Dot notation into the JSON response (arrays use numbers, like <code>items.0.value</code>). Leave blank if the response is a
            plain number or the value sits at <code>value</code>.
          </div>
        </div>
        <div className="field met-source-interval">
          <label htmlFor={`met-src-interval-${metric.id}`}>Every</label>
          <div className="num-field">
            <input
              id={`met-src-interval-${metric.id}`}
              className="input tnum"
              type="number"
              min={1}
              max={1440}
              step={1}
              value={interval}
              onChange={(e) => setIntervalMin(e.target.value)}
            />
            <span className="num-suffix">min</span>
          </div>
        </div>
        <div className="met-source-toggle">
          <div className="grow">
            <div className="switch-title">Enabled</div>
            <div className="switch-desc">Poll at the interval above while the browser is open.</div>
          </div>
          <Switch checked={enabled} onChange={setEnabled} label={`Enable polling for ${metric.label}`} />
        </div>
      </div>

      <div className="met-source-foot">
        <span className="tiny muted">
          <Unplug size={11} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 4 }} />
          Nook sends a plain GET without credentials. Only numeric JSON values are accepted.
        </span>
        <div className="row gap-6">
          {source && (
            <button type="button" className="btn btn-sm btn-ghost is-danger-text" onClick={() => void remove()}>
              <Trash2 /> Remove source
            </button>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void save()} disabled={!urlValid || !intervalValid || saving}>
            {saving ? <Spinner size={12} /> : <Check />} {source ? 'Save source' : 'Connect endpoint'}
          </button>
        </div>
      </div>
      {source && dirty && !saving && <div className="met-source-unsaved tiny">Unsaved changes — press “Save source” to apply.</div>}
      <div className="sr-only" aria-live="polite">
        {source?.last_polled_at ? `Last polled ${relativeTime(source.last_polled_at)}` : ''}
      </div>
    </div>
  );
}
