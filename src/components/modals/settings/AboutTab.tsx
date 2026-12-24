import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  HardDrive,
  Info,
  ListChecks,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { Spinner } from '../../ui';
import { Logo } from '../../ui';
import { SettingsPage, SettingsSection, formatBytes, formatNumber } from './parts';

const APP_VERSION = '1.1.0';

const PRIVACY_POINTS = [
  {
    title: 'No accounts, no telemetry, no analytics',
    desc: 'Nook has no server and no sign-in. It never phones home, never tracks what you open and never includes ads or affiliate links.',
  },
  {
    title: 'Data stays in your browser profile',
    desc: 'Tasks, notes, quotes, focus history, settings and wallpaper images live in OPFS and localStorage inside this browser. Clearing site data or removing the extension removes them.',
  },
  {
    title: 'Network access is opt-in and narrow',
    desc: 'By default Nook makes zero outbound requests (other than navigating when you search or open a link). Weather and JSON metric feeds only contact hosts you explicitly connect, after Chrome asks for permission.',
  },
  {
    title: 'Backups are yours to hold',
    desc: 'JSON and raw SQLite exports are generated locally and downloaded directly. You decide where they go.',
  },
];

export function AboutTab() {
  const dbStats = useApp((s) => s.dbStats);
  const storageInfo = useApp((s) => s.storageInfo);
  const integrity = useApp((s) => s.integrity);
  const refreshDbTools = useApp((s) => s.refreshDbTools);
  const runIntegrityCheck = useApp((s) => s.runIntegrityCheck);
  const rebuildSearchIndex = useApp((s) => s.rebuildSearchIndex);

  const [refreshing, setRefreshing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);

  useEffect(() => {
    void refreshDbTools();
  }, [refreshDbTools]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshDbTools();
    } finally {
      setRefreshing(false);
    }
  };

  const handleIntegrity = async () => {
    setChecking(true);
    try {
      await runIntegrityCheck();
    } finally {
      setChecking(false);
    }
  };

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      await rebuildSearchIndex();
    } finally {
      setRebuilding(false);
    }
  };

  const totalRows = dbStats?.tables.reduce((sum, t) => sum + t.rows, 0) ?? 0;
  const usagePct = storageInfo && storageInfo.quota > 0 ? Math.min(100, (storageInfo.usage / storageInfo.quota) * 100) : 0;

  return (
    <SettingsPage title="About Nook" desc="Engine details, storage usage, database health tools and the privacy promise behind Nook.">
      {/* Brand card */}
      <div className="ab-brand card-inset">
        <span className="ab-brand-logo">
          <Logo size={46} />
        </span>
        <div className="grow">
          <div className="ab-brand-name">Nook</div>
          <div className="ab-brand-tag">A quiet corner for deep focus.</div>
          <div className="row gap-6 wrap" style={{ marginTop: 8 }}>
            <span className="chip accent">Version {APP_VERSION}</span>
            <span className="chip">Manifest V3</span>
            <span className="chip">
              <WifiOff size={11} /> Local-first
            </span>
            <span className="chip">
              <ShieldCheck size={11} /> Zero tracking
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void handleRefresh()} disabled={refreshing}>
          {refreshing ? <Spinner size={12} /> : <RefreshCw />} Refresh
        </button>
      </div>

      <SettingsSection
        title="SQLite engine"
        icon={<Database size={15} />}
        desc="Nook stores everything in a real SQLite database running in a dedicated worker inside an offscreen document, persisted to the Origin Private File System."
        action={
          <span className="chip">
            schema v{dbStats?.schemaVersion ?? '—'}
          </span>
        }
      >
        <div className="ab-facts">
          <div className="ab-fact">
            <span className="tiny muted">SQLite version</span>
            <span className="ab-fact-value mono">{dbStats?.sqliteVersion ?? '—'}</span>
          </div>
          <div className="ab-fact">
            <span className="tiny muted">Virtual file system</span>
            <span className="ab-fact-value mono">{dbStats?.vfs ?? '—'}</span>
          </div>
          <div className="ab-fact">
            <span className="tiny muted">Journal mode</span>
            <span className="ab-fact-value mono">{dbStats?.journalMode ?? '—'}</span>
          </div>
          <div className="ab-fact">
            <span className="tiny muted">Database file size</span>
            <span className="ab-fact-value tnum">{dbStats ? formatBytes(dbStats.dbFileSize) : '—'}</span>
          </div>
          <div className="ab-fact">
            <span className="tiny muted">Schema version</span>
            <span className="ab-fact-value tnum">v{dbStats?.schemaVersion ?? '—'}</span>
          </div>
          <div className="ab-fact">
            <span className="tiny muted">Total rows</span>
            <span className="ab-fact-value tnum">{formatNumber(totalRows)}</span>
          </div>
        </div>

        {dbStats && dbStats.tables.length > 0 ? (
          <div className="ab-tables scroll-y">
            <div className="ab-table-row ab-table-head">
              <span>Table</span>
              <span>Rows</span>
            </div>
            {dbStats.tables.map((t) => (
              <div key={t.name} className="ab-table-row">
                <span className="mono truncate">{t.name}</span>
                <span className="tnum">{formatNumber(t.rows)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="stg-inline-note">Table statistics will appear once the database finishes loading.</div>
        )}
      </SettingsSection>

      <SettingsSection title="Storage" icon={<HardDrive size={15} />} desc="Origin Private File System usage for this extension: database, full-text indexes and wallpaper images.">
        {storageInfo ? (
          <>
            <div className="ab-storage-bar" role="presentation">
              <span style={{ width: `${Math.max(usagePct, usagePct > 0 ? 2 : 0)}%` }} />
            </div>
            <div className="ab-facts ab-facts-3">
              <div className="ab-fact">
                <span className="tiny muted">Used</span>
                <span className="ab-fact-value tnum">{formatBytes(storageInfo.usage)}</span>
              </div>
              <div className="ab-fact">
                <span className="tiny muted">Available quota</span>
                <span className="ab-fact-value tnum">{formatBytes(storageInfo.quota)}</span>
              </div>
              <div className="ab-fact">
                <span className="tiny muted">Wallpaper images</span>
                <span className="ab-fact-value tnum">
                  {storageInfo.assetCount} file{storageInfo.assetCount === 1 ? '' : 's'} · {formatBytes(storageInfo.assetBytes)}
                </span>
              </div>
            </div>
            <div className="stg-inline-note">
              <Sparkles size={12} /> Nook requests <code>unlimitedStorage</code> so your notes and wallpapers aren’t evicted under pressure.
              Quota shown is what the browser reports for this profile.
            </div>
          </>
        ) : (
          <div className="stg-inline-note">Gathering storage estimates…</div>
        )}
      </SettingsSection>

      <SettingsSection title="Database health" icon={<ListChecks size={15} />} desc="Run SQLite’s integrity check or rebuild the FTS5 full-text search index used by the command palette.">
        <div className="ab-health-actions">
          <button type="button" className="btn btn-sm" onClick={() => void handleIntegrity()} disabled={checking}>
            {checking ? <Spinner size={12} /> : <CheckCircle2 />} Run integrity check
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleRebuild()} disabled={rebuilding}>
            {rebuilding ? <Spinner size={12} /> : <Search />} Rebuild search index
          </button>
          <span className="tiny muted">
            {integrity
              ? integrity.ok
                ? 'Last check passed.'
                : 'Last check found problems.'
              : 'Integrity check has not been run in this session.'}
          </span>
        </div>

        {integrity && (
          <div className={`ab-integrity ${integrity.ok ? 'is-ok' : 'is-bad'}`} role="status">
            <div className="row gap-8">
              {integrity.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              <strong>{integrity.ok ? 'Database is healthy' : 'Integrity check reported issues'}</strong>
            </div>
            <div className="ab-integrity-meta tiny">
              {integrity.messages.length === 0 ? (
                <span>All SQLite integrity and foreign-key checks returned “ok”.</span>
              ) : (
                <ul className="dat-result-list">
                  {integrity.messages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              )}
              <span>
                Foreign-key violations: <strong className="tnum">{integrity.foreignKeyIssues}</strong>
              </span>
            </div>
          </div>
        )}

        <div className="stg-inline-note">
          <Info size={12} /> Both tools work on the live database. If an integrity check fails, export anything you can and restore from a
          known-good backup. Rebuilding the search index only recreates FTS5 shadow rows — your notes and tasks are untouched.
        </div>
      </SettingsSection>

      <SettingsSection title="Privacy promise" icon={<ShieldCheck size={15} />}>
        <div className="ab-privacy">
          {PRIVACY_POINTS.map((p) => (
            <div key={p.title} className="ab-privacy-item">
              <span className="ab-privacy-dot" aria-hidden="true" />
              <div>
                <div className="switch-title">{p.title}</div>
                <div className="switch-desc">{p.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </SettingsSection>

      <div className="ab-foot tiny muted">
        <span>Nook {APP_VERSION}</span>
        <span>·</span>
        <span>Built for Chrome, Edge, Brave and Arc</span>
        <span>·</span>
        <span>Made to be calm</span>
      </div>
    </SettingsPage>
  );
}
