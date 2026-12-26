import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  HardDriveDownload,
  HardDriveUpload,
  History,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { formatDateTime, relativeTime } from '../../../shared/date';
import { ConfirmDialog, Spinner } from '../../ui';
import { SettingsPage, SettingsSection, formatBytes } from './parts';

type PendingImport =
  | { kind: 'json'; name: string; text: string }
  | { kind: 'sqlite'; name: string; bytes: ArrayBuffer }
  | null;

function downloadSampleCsv(): void {
  const sample = [
    'title,notes,priority,due_date,list,recurrence,completed',
    'Draft project outline,One page summary of goals,high,2026-01-05,Today,,false',
    'Read twenty pages,Before bed,low,,Reading,daily,false',
    'Water the plants,,medium,2026-01-03,Inbox,weekly,false',
    'Morning stretch,,none,,Inbox,weekdays,true',
  ].join('\n');
  const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nook-tasks-sample.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function DataTab() {
  const backup = useApp((s) => s.settings.backup);
  const dbStats = useApp((s) => s.dbStats);
  const exportJsonDownload = useApp((s) => s.exportJsonDownload);
  const exportSqliteDownload = useApp((s) => s.exportSqliteDownload);
  const importJsonText = useApp((s) => s.importJsonText);
  const importSqliteBytes = useApp((s) => s.importSqliteBytes);
  const importTasksCsv = useApp((s) => s.importTasksCsv);
  const importQuotesText = useApp((s) => s.importQuotesText);
  const factoryReset = useApp((s) => s.factoryReset);
  const toast = useApp((s) => s.toast);

  const [busy, setBusy] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport>(null);

  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvResult, setCsvResult] = useState<{ added: number; errors: string[] } | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const [quotesText, setQuotesText] = useState('');
  const [quotesBusy, setQuotesBusy] = useState(false);
  const [quotesAdded, setQuotesAdded] = useState<number | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetInput, setResetInput] = useState('');
  const [resetting, setResetting] = useState(false);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const sqliteInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const lastActivity = useMemo(() => {
    const times = [backup.lastBackupAt, backup.lastRestoreAt].filter((t): t is number => typeof t === 'number');
    return times.length ? Math.max(...times) : null;
  }, [backup]);

  const handleJsonFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setPendingImport({ kind: 'json', name: file.name, text });
    } catch (err: any) {
      toast(`Could not read that file: ${String(err?.message ?? err)}`, 'danger');
    }
  };

  const handleSqliteFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const bytes = await file.arrayBuffer();
      setPendingImport({ kind: 'sqlite', name: file.name, bytes });
    } catch (err: any) {
      toast(`Could not read that file: ${String(err?.message ?? err)}`, 'danger');
    }
  };

  const confirmImport = async () => {
    const pending = pendingImport;
    if (!pending) return;
    setPendingImport(null);
    setBusy(pending.kind);
    try {
      if (pending.kind === 'json') await importJsonText(pending.text);
      else await importSqliteBytes(pending.bytes);
    } catch {
      /* toast already shown by store */
    } finally {
      setBusy(null);
    }
  };

  const runExport = async (kind: 'json' | 'sqlite') => {
    setBusy(kind);
    try {
      if (kind === 'json') await exportJsonDownload();
      else await exportSqliteDownload();
    } finally {
      setBusy(null);
    }
  };

  const handleCsvFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      setCsvFileName(file.name);
      setCsvResult(null);
    } catch (err: any) {
      toast(`Could not read that file: ${String(err?.message ?? err)}`, 'danger');
    }
  };

  const runCsvImport = async () => {
    if (!csvText.trim() || csvBusy) return;
    setCsvBusy(true);
    setCsvResult(null);
    try {
      const res = await importTasksCsv(csvText);
      setCsvResult(res);
      if (res.added > 0) {
        toast(`Imported ${res.added} task${res.added === 1 ? '' : 's'} from CSV.`, res.errors.length ? 'default' : 'success');
        setCsvText('');
        setCsvFileName(null);
      }
    } catch (err: any) {
      toast(`CSV import failed: ${String(err?.message ?? err)}`, 'danger');
    } finally {
      setCsvBusy(false);
    }
  };

  const runQuotesImport = async () => {
    if (!quotesText.trim() || quotesBusy) return;
    setQuotesBusy(true);
    setQuotesAdded(null);
    try {
      const count = await importQuotesText(quotesText);
      setQuotesAdded(count);
      if (count > 0) {
        toast(`Imported ${count} quote${count === 1 ? '' : 's'} and mantras.`, 'success');
        setQuotesText('');
      } else {
        toast('No quotes or mantras were found in that text.', 'danger');
      }
    } catch (err: any) {
      toast(`Quote import failed: ${String(err?.message ?? err)}`, 'danger');
    } finally {
      setQuotesBusy(false);
    }
  };

  const confirmReset = async () => {
    setResetting(true);
    try {
      await factoryReset();
      setResetOpen(false);
      setResetInput('');
    } finally {
      setResetting(false);
    }
  };

  return (
    <SettingsPage
      title="Data & backups"
      desc="Everything Nook knows lives in one local SQLite database inside your browser profile. Take a portable copy whenever you like, move it to another browser, or start over cleanly."
    >
      {/* Backup status */}
      <div className="dat-status card-inset">
        <div className="dat-status-item">
          <span className="dat-status-icon">
            <History size={17} />
          </span>
          <div>
            <div className="tiny muted">Last backup</div>
            <div className="dat-status-value">{backup.lastBackupAt ? relativeTime(backup.lastBackupAt) : 'Never'}</div>
            {backup.lastBackupAt && <div className="tiny muted">{formatDateTime(backup.lastBackupAt)}</div>}
          </div>
        </div>
        <div className="dat-status-sep" />
        <div className="dat-status-item">
          <span className="dat-status-icon">
            <HardDriveDownload size={17} />
          </span>
          <div>
            <div className="tiny muted">Last restore</div>
            <div className="dat-status-value">{backup.lastRestoreAt ? relativeTime(backup.lastRestoreAt) : 'Never'}</div>
            {backup.lastRestoreAt && <div className="tiny muted">{formatDateTime(backup.lastRestoreAt)}</div>}
          </div>
        </div>
        <div className="dat-status-sep" />
        <div className="dat-status-item">
          <span className="dat-status-icon">
            <Database size={17} />
          </span>
          <div>
            <div className="tiny muted">Database file</div>
            <div className="dat-status-value tnum">{dbStats ? formatBytes(dbStats.dbFileSize) : 'Local SQLite'}</div>
            <div className="tiny muted">
              {dbStats ? `${dbStats.tables.reduce((sum, t) => sum + t.rows, 0).toLocaleString('en-US')} rows across ${dbStats.tables.length} tables` : 'OPFS storage'}
            </div>
          </div>
        </div>
      </div>

      <SettingsSection
        title="Export a backup"
        icon={<Download size={15} />}
        desc={
          lastActivity
            ? `Last data activity ${relativeTime(lastActivity)}. Backups are written directly to your Downloads folder — nothing is uploaded.`
            : 'Backups are written directly to your Downloads folder — nothing is uploaded.'
        }
      >
        <div className="dat-export-grid">
          <div className="dat-export-card">
            <span className="dat-export-icon">
              <FileJson size={20} />
            </span>
            <div className="grow">
              <div className="dat-export-title">JSON backup</div>
              <div className="dat-export-desc">
                Human-readable snapshot of every table — settings, tasks, notes, quotes, wallpapers metadata, metrics and more. API
                keys (such as your OpenWeatherMap key) are omitted from JSON exports. Best for safekeeping and migrating between
                browsers.
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => void runExport('json')} disabled={busy !== null}>
              {busy === 'json' ? <Spinner size={12} /> : <FileJson />} Export JSON
            </button>
          </div>
          <div className="dat-export-card">
            <span className="dat-export-icon">
              <Database size={20} />
            </span>
            <div className="grow">
              <div className="dat-export-title">Raw SQLite database</div>
              <div className="dat-export-desc">
                The exact <code>nook.sqlite3</code> file, including full-text indexes. Open it in any SQLite tool or restore it here later.
                Custom wallpaper images stay in OPFS and aren’t included.
              </div>
            </div>
            <button type="button" className="btn" onClick={() => void runExport('sqlite')} disabled={busy !== null}>
              {busy === 'sqlite' ? <Spinner size={12} /> : <Database />} Export .sqlite3
            </button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Restore from a backup"
        icon={<Upload size={15} />}
        desc="Restoring replaces everything currently in Nook — settings, lists, tasks, notes, quotes, wallpapers metadata and metrics — with the contents of the backup. Export first if you’re unsure."
      >
        <div className="dat-import-grid">
          <div className="dat-import-card">
            <div className="row gap-8">
              <FileJson size={16} />
              <span className="dat-import-title">Restore from JSON</span>
            </div>
            <div className="dat-import-desc">Choose a <code>nook-backup-….json</code> file you exported earlier.</div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => jsonInputRef.current?.click()}
              disabled={busy !== null}
            >
              {busy === 'json' ? <Spinner size={12} /> : <Upload />} Choose JSON file…
            </button>
            <input ref={jsonInputRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void handleJsonFile(e)} />
          </div>
          <div className="dat-import-card">
            <div className="row gap-8">
              <Database size={16} />
              <span className="dat-import-title">Restore from SQLite</span>
            </div>
            <div className="dat-import-desc">Choose a <code>nook-….sqlite3</code> file. Nook validates it and reloads instantly.</div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => sqliteInputRef.current?.click()}
              disabled={busy !== null}
            >
              {busy === 'sqlite' ? <Spinner size={12} /> : <HardDriveUpload />} Choose .sqlite3 file…
            </button>
            <input ref={sqliteInputRef} type="file" accept=".sqlite3,.sqlite,.db,application/vnd.sqlite3,application/octet-stream" className="sr-only" onChange={(e) => void handleSqliteFile(e)} />
          </div>
        </div>
        <div className="stg-inline-note is-warn">
          <AlertTriangle size={12} /> Restoring can’t be undone. Your current database is overwritten in place, and the page refreshes its
          view immediately.
        </div>
      </SettingsSection>

      <SettingsSection
        title="Import tasks from CSV"
        icon={<FileSpreadsheet size={15} />}
        desc={
          <>
            Columns: <code>title</code> (required), <code>notes</code>, <code>priority</code> (none/low/medium/high or 0–3), <code>due_date</code>{' '}
            (YYYY-MM-DD), <code>list</code>, <code>recurrence</code> (daily/weekly/weekdays), <code>completed</code> (true/false). Missing lists
            are created automatically.
          </>
        }
        action={
          <button type="button" className="link-btn" onClick={downloadSampleCsv}>
            <Download size={12} /> Sample CSV
          </button>
        }
      >
        <div className="dat-csv-row">
          <button type="button" className="btn btn-sm" onClick={() => csvInputRef.current?.click()}>
            <Upload /> Load CSV file…
          </button>
          <input ref={csvInputRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => void handleCsvFile(e)} />
          {csvFileName && <span className="chip">{csvFileName}</span>}
          <span className="tiny muted">or paste rows below</span>
        </div>
        <textarea
          className="textarea mono dat-csv-text"
          rows={6}
          placeholder={'title,priority,due_date,list\nPlan the week,high,2026-01-05,Today\nRead twenty pages,low,,Reading'}
          value={csvText}
          onChange={(e) => {
            setCsvText(e.target.value);
            setCsvFileName(null);
          }}
          spellCheck={false}
          aria-label="CSV text to import"
        />
        {csvResult && (
          <div className={`dat-result ${csvResult.errors.length ? 'is-warn' : 'is-ok'}`} role="status">
            <div className="row gap-6">
              {csvResult.errors.length ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
              <strong>
                {csvResult.added > 0
                  ? `Imported ${csvResult.added} task${csvResult.added === 1 ? '' : 's'}.`
                  : 'No tasks were imported.'}
              </strong>
            </div>
            {csvResult.errors.length > 0 && (
              <ul className="dat-result-list">
                {csvResult.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="row-between dat-action-row">
          <span className="tiny muted">Imported tasks are added to existing lists — nothing is overwritten.</span>
          <div className="row gap-6">
            {csvText && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  setCsvText('');
                  setCsvFileName(null);
                  setCsvResult(null);
                }}
              >
                Clear
              </button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void runCsvImport()} disabled={!csvText.trim() || csvBusy}>
              {csvBusy ? <Spinner size={12} /> : <FileSpreadsheet />} Import tasks
            </button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Import quotes & mantras"
        icon={<FileText size={15} />}
        desc={
          <>
            One item per line. Write <code>“Quote text” — Author</code> for quotes, or place lines under a <code># Mantras</code> heading for
            affirmations. Lines without an author become mantras.
          </>
        }
      >
        <textarea
          className="textarea mono dat-csv-text"
          rows={5}
          placeholder={'# Quotes\n“The best way out is always through.” — Robert Frost\n\n# Mantras\nOne thing at a time.'}
          value={quotesText}
          onChange={(e) => {
            setQuotesText(e.target.value);
            setQuotesAdded(null);
          }}
          spellCheck={false}
          aria-label="Quotes and mantras text to import"
        />
        {quotesAdded !== null && (
          <div className={`dat-result ${quotesAdded > 0 ? 'is-ok' : 'is-warn'}`} role="status">
            {quotesAdded > 0 ? `Added ${quotesAdded} item${quotesAdded === 1 ? '' : 's'} to your library.` : 'No quotes or mantras were found in that text.'}
          </div>
        )}
        <div className="row-between dat-action-row">
          <span className="tiny muted">New items are appended to your existing library and never replace what’s there.</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void runQuotesImport()} disabled={!quotesText.trim() || quotesBusy}>
            {quotesBusy ? <Spinner size={12} /> : <FileText />} Import quotes
          </button>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Start fresh"
        icon={<RotateCcw size={15} />}
        className="dat-danger-zone"
      >
        <div className="dat-reset-row">
          <span className="dat-reset-icon">
            <ShieldAlert size={20} />
          </span>
          <div className="grow">
            <div className="dat-export-title">Factory reset Nook</div>
            <div className="dat-export-desc">
              Permanently erases your SQLite database, every custom wallpaper in OPFS, cached weather, backups metadata and all settings,
              then restores the original starter quotes, wallpapers and default lists. Export a backup first if there’s anything you want to
              keep.
            </div>
          </div>
          <button type="button" className="btn btn-danger" onClick={() => setResetOpen(true)}>
            <Trash2 /> Reset everything…
          </button>
        </div>
      </SettingsSection>

      {pendingImport && (
        <ConfirmDialog
          title={pendingImport.kind === 'json' ? 'Restore from JSON backup?' : 'Restore from SQLite file?'}
          message={
            <>
              <strong>{pendingImport.name}</strong> will replace everything currently in Nook — tasks, notes, quotes, history, settings and
              wallpapers metadata. This can’t be undone.
            </>
          }
          confirmLabel="Replace my data"
          danger
          onCancel={() => setPendingImport(null)}
          onConfirm={() => void confirmImport()}
        />
      )}

      {resetOpen && (
        <ConfirmDialog
          title="Factory reset Nook?"
          message={
            <>
              This permanently deletes all of your tasks, notes, quotes, metrics, timer history, wallpaper uploads and settings, and restores
              the defaults. It cannot be undone.
            </>
          }
          confirmLabel={resetting ? 'Resetting…' : 'Reset everything'}
          danger
          typedWord={resetInput === 'RESET' ? undefined : 'RESET'}
          onCancel={() => {
            setResetOpen(false);
            setResetInput('');
          }}
          onConfirm={() => void confirmReset()}
        >
          <div className="dat-reset-confirm">
            <label htmlFor="dat-reset-input" className="field-label">
              Type <code>RESET</code> to confirm
            </label>
            <input
              id="dat-reset-input"
              className="input mono"
              placeholder="RESET"
              value={resetInput}
              onChange={(e) => setResetInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              autoFocus
              disabled={resetting}
            />
          </div>
        </ConfirmDialog>
      )}
    </SettingsPage>
  );
}
