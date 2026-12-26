import { useEffect, useState } from 'react';
import {
  Bug,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  HardDrive,
  Info,
  ListChecks,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { formatLogsForReport, logCount } from '../../../app/diagnostics';
import { downloadText, isExtension } from '../../../app/platform';
import { Modal, Spinner } from '../../ui';
import { Logo } from '../../ui';
import { SettingsPage, SettingsSection, formatBytes, formatNumber } from './parts';

const APP_VERSION = '1.2.7';
const BUG_REPORT_EMAIL = 'parenthesis.in@gmail.com';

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
  const toast = useApp((s) => s.toast);

  const [refreshing, setRefreshing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [bugOpen, setBugOpen] = useState(false);
  const [bugDesc, setBugDesc] = useState('');
  const [bugSteps, setBugSteps] = useState('');
  const [bugCopied, setBugCopied] = useState(false);
  const [bugIncludeLogs, setBugIncludeLogs] = useState(true);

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

  const buildBugReport = (forEmail = false): string => {
    const environment = isExtension ? 'Browser extension' : 'Web preview';
    const storageLine = storageInfo
      ? `${formatBytes(storageInfo.usage)} used of ${formatBytes(storageInfo.quota)} quota · ${storageInfo.assetCount} wallpaper file${
          storageInfo.assetCount === 1 ? '' : 's'
        } (${formatBytes(storageInfo.assetBytes)})`
      : 'unavailable';
    const sqliteLine = dbStats
      ? `${dbStats.sqliteVersion} · VFS ${dbStats.vfs} · schema v${dbStats.schemaVersion} · journal ${dbStats.journalMode} · ${formatNumber(totalRows)} rows`
      : 'unavailable';
    const maxLen = forEmail ? 1400 : 4000;
    const logsText = bugIncludeLogs
      ? formatLogsForReport(forEmail ? 35 : 80, forEmail ? 220 : 300)
      : '(logs excluded by user)';
    const report = [
      'Nook bug report',
      '================',
      `Version: ${APP_VERSION}`,
      `Environment: ${environment}`,
      `Browser: ${navigator.userAgent}`,
      `Platform: ${navigator.platform || 'unknown'}`,
      `Viewport: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`,
      `SQLite: ${sqliteLine}`,
      `Storage: ${storageLine}`,
      `Integrity: ${integrity ? (integrity.ok ? 'last check passed' : 'last check reported issues') : 'not run this session'}`,
      `Timestamp: ${new Date().toISOString()}`,
      '',
      'What happened:',
      (bugDesc.trim() || '(not provided)').slice(0, maxLen),
      '',
      'Steps to reproduce:',
      (bugSteps.trim() || '(not provided)').slice(0, maxLen),
      '',
      `Recent session logs (${bugIncludeLogs ? 'memory-only, last entries' : 'excluded'}):`,
      logsText,
    ].join('\n');
    // Keep mailto URLs within a safe length for desktop mail clients.
    return forEmail && report.length > 5600 ? `${report.slice(0, 5580)}\n…(truncated — use Copy report or Download .txt for the full log)` : report;
  };

  const reportText = bugOpen ? buildBugReport(false) : '';
  const mailtoUrl = bugOpen
    ? `mailto:${BUG_REPORT_EMAIL}?subject=${encodeURIComponent(`Nook bug report — v${APP_VERSION}`)}&body=${encodeURIComponent(buildBugReport(true))}`
    : '#';

  const handleCopyBug = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setBugCopied(true);
      toast('Bug report copied to clipboard. Paste it into your issue tracker or message.', 'success');
      setTimeout(() => setBugCopied(false), 2000);
    } catch {
      toast('Couldn’t copy automatically — select the report preview and copy it manually.', 'danger');
    }
  };

  const handleDownloadBug = () => {
    downloadText(`nook-bug-report-${new Date().toISOString().slice(0, 10)}.txt`, reportText, 'text/plain;charset=utf-8');
    toast('Bug report downloaded.', 'success');
  };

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
        <div className="ab-brand-actions">
          <button type="button" className="btn btn-sm" onClick={() => setBugOpen(true)}>
            <Bug size={13} /> Report a bug
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleRefresh()} disabled={refreshing}>
            {refreshing ? <Spinner size={12} /> : <RefreshCw />} Refresh
          </button>
        </div>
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

      {bugOpen && (
        <Modal
          title="Report a bug"
          subtitle="Send by email, copy or download a diagnostic report — Nook never sends it automatically"
          icon={<Bug />}
          size="md"
          bodyClass="pad"
          onClose={() => setBugOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setBugOpen(false)}>
                Close
              </button>
              <button type="button" className="btn" onClick={handleDownloadBug}>
                <Download size={14} /> Download .txt
              </button>
              <button type="button" className="btn" onClick={() => void handleCopyBug()}>
                {bugCopied ? <Check size={14} /> : <Copy size={14} />} {bugCopied ? 'Copied' : 'Copy report'}
              </button>
              <a
                className="btn btn-primary bug-email-btn"
                href={mailtoUrl}
                title={`Open your email app with this report addressed to ${BUG_REPORT_EMAIL}`}
              >
                <Mail size={14} /> Email report
              </a>
            </>
          }
        >
          <div className="bug-form">
            <div className="stg-inline-note">
              <Info size={12} />
              <span className="grow">
                Describe the problem below, then send the formatted report to <strong>{BUG_REPORT_EMAIL}</strong> using your email
                app, or copy/download it. Only diagnostics and recent session logs are included — never your task, note or password
                contents.
              </span>
            </div>
            <div className="field">
              <label htmlFor="bug-desc">What went wrong?</label>
              <textarea
                id="bug-desc"
                className="textarea"
                rows={3}
                value={bugDesc}
                onChange={(e) => setBugDesc(e.target.value)}
                placeholder="A short description of what happened…"
              />
            </div>
            <div className="field">
              <label htmlFor="bug-steps">Steps to reproduce (optional)</label>
              <textarea
                id="bug-steps"
                className="textarea"
                rows={3}
                value={bugSteps}
                onChange={(e) => setBugSteps(e.target.value)}
                placeholder={'1. Open Settings\n2. Click…\n3. See…'}
              />
            </div>
            <label className="bug-include-logs">
              <input
                type="checkbox"
                checked={bugIncludeLogs}
                onChange={(e) => setBugIncludeLogs(e.target.checked)}
              />
              <span>
                Include recent session logs
                <span className="tiny muted">
                  {' '}
                  · {logCount()} captured in memory (errors, warnings and boot events; no data persisted)
                </span>
              </span>
            </label>
            <div className="bug-preview-wrap">
              <div className="row-between gap-8 wrap">
                <span className="field-label">Report preview</span>
                <span className="tiny muted">
                  Email goes to {BUG_REPORT_EMAIL} via your default mail app · opens a draft to review before sending
                </span>
              </div>
              <pre className="bug-preview" tabIndex={0}>
                {reportText}
              </pre>
            </div>
          </div>
        </Modal>
      )}
    </SettingsPage>
  );
}
