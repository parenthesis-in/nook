import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Check,
  Clock,
  Globe,
  Info,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { useNow } from '../../../app/hooks';
import { requestHostPermission } from '../../../app/platform';
import { formatTimeOfDay } from '../../../shared/date';
import type { BlockMode } from '../../../shared/types';
import { Segmented, Spinner, Switch, ToggleRow } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MODE_OPTIONS: { value: BlockMode; label: string; short: string; desc: string }[] = [
  { value: 'focus_only', label: 'During focus sessions', short: 'During focus', desc: 'Blocks only while a Focus timer or Focus Mode session is running.' },
  { value: 'always', label: 'Always', short: 'Always', desc: 'Blocks whenever the Focus Blocker is switched on.' },
  { value: 'schedule', label: 'On schedule', short: 'On schedule', desc: 'Blocks during the scheduled window below.' },
];

function modeLabel(mode: BlockMode): string {
  return MODE_OPTIONS.find((m) => m.value === mode)?.label ?? mode;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BlockerTab() {
  const blocker = useApp((s) => s.settings.blocker);
  const blocked = useApp((s) => s.blocked);
  const blockStatus = useApp((s) => s.blockStatus);
  const updateBlockerSettings = useApp((s) => s.updateBlockerSettings);
  const refreshBlockStatus = useApp((s) => s.refreshBlockStatus);
  const addBlockedDomain = useApp((s) => s.addBlockedDomain);
  const toggleBlockedDomain = useApp((s) => s.toggleBlockedDomain);
  const setBlockedMode = useApp((s) => s.setBlockedMode);
  const deleteBlockedDomain = useApp((s) => s.deleteBlockedDomain);
  const pauseBlockingNow = useApp((s) => s.pauseBlockingNow);
  const resumeBlockingNow = useApp((s) => s.resumeBlockingNow);
  const toast = useApp((s) => s.toast);

  const now = useNow(1000);
  const [domainInput, setDomainInput] = useState('');
  const [domainMode, setDomainMode] = useState<BlockMode>('focus_only');
  const [adding, setAdding] = useState(false);
  const [grantBusy, setGrantBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pauseBusy, setPauseBusy] = useState(false);
  const [scheduleError, setScheduleError] = useState('');

  useEffect(() => {
    void refreshBlockStatus(true);
  }, [refreshBlockStatus]);

  const enabledDomains = useMemo(() => blocked.filter((b) => b.is_enabled === 1), [blocked]);
  const status = blockStatus;
  const paused = Boolean(status?.paused && status.pauseUntil && status.pauseUntil > now);
  const pauseUntil = paused ? status?.pauseUntil ?? null : null;
  const permissionMissing = Boolean(status && status.permissionGranted === false && enabledDomains.length > 0);
  const webPreview = Boolean(status?.webPreview);
  const activeCount = status?.activeCount ?? 0;

  const headline = !blocker.enabled
    ? 'Focus Blocker is off'
    : paused
      ? 'Blocking is paused'
      : activeCount > 0
        ? `Blocking ${activeCount} site${activeCount === 1 ? '' : 's'} right now`
        : enabledDomains.length === 0
          ? 'Switched on — add a site to block'
          : 'Armed and waiting';

  const subline = !blocker.enabled
    ? 'Turn it on and choose which sites to redirect when you’re supposed to be focusing.'
    : paused && pauseUntil
      ? `Blocking resumes in ${formatRemaining(pauseUntil - now)}. Blocked sites open normally until then.`
      : activeCount > 0
        ? 'Blocked sites redirect to Nook’s calm pause page, where you can take a breath or return to your work.'
        : 'Sites will start redirecting as soon as their mode’s condition is met — a focus session, the schedule, or “always”.';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBlockStatus(true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleGrant = async () => {
    const patterns = enabledDomains.map((b) => `*://*.${b.domain}/*`);
    if (!patterns.length) return;
    setGrantBusy(true);
    const granted = await requestHostPermission(patterns);
    if (granted) {
      await refreshBlockStatus(true);
      toast('Site access granted. Blocking rules are active.', 'success');
    } else {
      toast('Access wasn’t granted. Chrome requires host access for each blocked site.', 'danger');
    }
    setGrantBusy(false);
  };

  const handlePause = async () => {
    setPauseBusy(true);
    try {
      await pauseBlockingNow(blocker.pauseMinutes);
    } finally {
      setPauseBusy(false);
    }
  };

  const handleResume = async () => {
    setPauseBusy(true);
    try {
      await resumeBlockingNow();
      toast('Blocking resumed.');
    } finally {
      setPauseBusy(false);
    }
  };

  const submitDomain = async (event: FormEvent) => {
    event.preventDefault();
    if (adding || !domainInput.trim()) return;
    setAdding(true);
    try {
      const ok = await addBlockedDomain(domainInput, domainMode);
      if (ok) setDomainInput('');
    } finally {
      setAdding(false);
    }
  };

  const toggleDay = (d: number) => {
    const has = blocker.scheduleDays.includes(d);
    const next = has ? blocker.scheduleDays.filter((x) => x !== d) : [...blocker.scheduleDays, d].sort((a, b) => a - b);
    setScheduleError('');
    void updateBlockerSettings({ scheduleDays: next });
  };

  const overnight = blocker.scheduleStart > blocker.scheduleEnd && blocker.scheduleStart !== blocker.scheduleEnd;

  return (
    <SettingsPage
      title="Focus Blocker"
      desc="Redirect distracting sites to a calm pause page using Chrome’s declarativeNetRequest rules. Rules sync instantly and are only as broad as the domains you add."
    >
      {/* Status hero */}
      <div className={`blk-hero card-inset ${!blocker.enabled ? 'is-off' : paused ? 'is-paused' : activeCount > 0 ? 'is-active' : 'is-armed'}`}>
        <div className="blk-hero-top">
          <div className="blk-hero-icon">
            {!blocker.enabled ? <Shield size={22} /> : activeCount > 0 && !paused ? <ShieldCheck size={22} /> : paused ? <Pause size={22} /> : <ShieldAlert size={22} />}
          </div>
          <div className="grow">
            <div className="blk-hero-title">{headline}</div>
            <div className="blk-hero-sub">{subline}</div>
          </div>
          <div className="blk-hero-toggle">
            <span className="tiny muted">{blocker.enabled ? 'On' : 'Off'}</span>
            <Switch
              checked={blocker.enabled}
              onChange={(next) => void updateBlockerSettings({ enabled: next })}
              label="Enable Focus Blocker"
            />
          </div>
        </div>

        <div className="blk-facts">
          <div className="blk-fact">
            <span className="blk-fact-label">Sites on list</span>
            <span className="blk-fact-value tnum">{blocked.length}</span>
          </div>
          <div className="blk-fact">
            <span className="blk-fact-label">Enabled</span>
            <span className="blk-fact-value tnum">{enabledDomains.length}</span>
          </div>
          <div className="blk-fact">
            <span className="blk-fact-label">Blocking now</span>
            <span className="blk-fact-value tnum">{activeCount}</span>
          </div>
          <div className="blk-fact">
            <span className="blk-fact-label">Focus session</span>
            <span className="blk-fact-value">{status?.focusActive ? 'Active' : 'Idle'}</span>
          </div>
          <div className="blk-fact">
            <span className="blk-fact-label">Schedule window</span>
            <span className="blk-fact-value">{status?.scheduleActive ? 'Open' : 'Closed'}</span>
          </div>
          <div className="blk-fact">
            <span className="blk-fact-label">Host access</span>
            <span className={`blk-fact-value ${permissionMissing ? 'is-bad' : 'is-good'}`}>
              {enabledDomains.length === 0 ? '—' : permissionMissing ? 'Needed' : 'Granted'}
            </span>
          </div>
        </div>

        {paused && pauseUntil && (
          <div className="blk-pause-banner">
            <span className="row gap-8 grow">
              <Clock size={15} />
              <span>
                Paused — <strong className="tnum">{formatRemaining(pauseUntil - now)}</strong> remaining (until{' '}
                {formatTimeOfDay(pauseUntil)})
              </span>
            </span>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleResume()} disabled={pauseBusy}>
              {pauseBusy ? <Spinner size={12} /> : <Play />} Resume now
            </button>
          </div>
        )}
      </div>

      {permissionMissing && (
        <div className="blk-alert is-warn">
          <AlertTriangle size={17} />
          <div className="grow">
            <div className="blk-alert-title">Site access is needed for {enabledDomains.length} enabled domain{enabledDomains.length === 1 ? '' : 's'}</div>
            <div className="blk-alert-desc">
              Rules were saved, but Chrome won’t let Nook redirect a site until you grant host access for it. You can grant all listed
              domains at once or re-add them individually.
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleGrant()} disabled={grantBusy}>
            {grantBusy ? <Spinner size={12} /> : <Globe />} Grant access
          </button>
        </div>
      )}

      {status?.error && (
        <div className="blk-alert is-warn" role="status">
          <AlertTriangle size={17} />
          <div className="grow">
            <div className="blk-alert-title">Blocking rules couldn’t be refreshed</div>
            <div className="blk-alert-desc">
              {status.error} Your current rules are still active. Nook retries automatically on the next heartbeat.
            </div>
          </div>
        </div>
      )}

      {webPreview && (
        <div className="blk-alert is-info">
          <Info size={16} />
          <div className="grow">
            <div className="blk-alert-title">Web preview mode</div>
            <div className="blk-alert-desc">
              You’re viewing Nook outside the browser extension, so site redirection can’t run. Load the unpacked extension to use the
              Focus Blocker for real.
            </div>
          </div>
        </div>
      )}

      <div className="blk-pause-row">
        <div className="grow">
          <div className="switch-title">Need a breather?</div>
          <div className="switch-desc">
            Pause all blocking for {blocker.pauseMinutes} minute{blocker.pauseMinutes === 1 ? '' : 's'} without changing any rules or
            switching the blocker off. Pauses also work from the blocked page itself.
          </div>
        </div>
        {!paused && (
          <button type="button" className="btn btn-sm" onClick={() => void handlePause()} disabled={!blocker.enabled || pauseBusy}>
            {pauseBusy ? <Spinner size={12} /> : <Pause />} Pause for {blocker.pauseMinutes} min
          </button>
        )}
      </div>

      <SettingsSection
        title="Blocked sites"
        icon={<Ban size={15} />}
        desc="Add a domain like twitter.com or news.ycombinator.com. Nook asks for access to that site only when you add it."
      >
        <form className="blk-add" onSubmit={submitDomain}>
          <div className="blk-add-input">
            <Globe size={15} />
            <input
              className="input"
              placeholder="example.com or https://example.com/feed"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              aria-label="Domain to block"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <select
            className="select blk-add-mode"
            value={domainMode}
            onChange={(e) => setDomainMode(e.target.value as BlockMode)}
            aria-label="When to block this domain"
          >
            {MODE_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary" disabled={adding || !domainInput.trim()}>
            {adding ? <Spinner size={12} /> : <Plus />} Block site
          </button>
        </form>
        <div className="field-hint blk-add-hint">{modeLabel(domainMode)}: {MODE_OPTIONS.find((m) => m.value === domainMode)?.desc}</div>

        {blocked.length === 0 ? (
          <div className="empty blk-empty">
            <Shield size={26} />
            <div className="empty-title">No blocked sites yet</div>
            <div className="empty-desc">
              Start with the one site that usually pulls you away — social feeds, video, or news. You can always pause for{' '}
              {blocker.pauseMinutes} minutes when something genuine comes up.
            </div>
            <div className="row gap-6 wrap blk-suggest">
              {['x.com', 'youtube.com', 'reddit.com', 'news.ycombinator.com'].map((d) => (
                <button key={d} type="button" className="chip blk-suggest-chip" onClick={() => setDomainInput(d)}>
                  <Plus size={11} /> {d}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="blk-list">
            {blocked.map((b) => (
              <div key={b.id} className={`blk-row ${b.is_enabled ? '' : 'is-disabled'}`}>
                <Switch
                  checked={b.is_enabled === 1}
                  onChange={() => void toggleBlockedDomain(b.id)}
                  label={`${b.is_enabled ? 'Disable' : 'Enable'} blocking for ${b.domain}`}
                />
                <div className="blk-row-domain grow">
                  <Globe size={13} />
                  <span className="truncate">{b.domain}</span>
                </div>
                <select
                  className="select sm blk-row-mode"
                  value={b.block_mode}
                  onChange={(e) => void setBlockedMode(b.id, e.target.value as BlockMode)}
                  aria-label={`Blocking mode for ${b.domain}`}
                >
                  {MODE_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.short}
                    </option>
                  ))}
                </select>
                <span className="blk-row-status tiny muted">
                  {!blocker.enabled || !b.is_enabled ? 'Off' : activeCount > 0 && !paused ? 'Blocking' : 'Ready'}
                </span>
                <button
                  type="button"
                  className="icon-btn sm is-danger"
                  onClick={() => void deleteBlockedDomain(b.id)}
                  aria-label={`Remove ${b.domain}`}
                  data-tip="Remove site"
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Blocking schedule" icon={<CalendarClock size={15} />} desc="Used by domains set to “On schedule”. Windows may cross midnight — for example 22:00 to 06:00.">
        <div className="blk-schedule-grid">
          <div className="field">
            <label htmlFor="blk-start">Start time</label>
            <input
              id="blk-start"
              type="time"
              className="input"
              value={blocker.scheduleStart}
              onChange={(e) => {
                if (e.target.value) void updateBlockerSettings({ scheduleStart: e.target.value });
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="blk-end">End time</label>
            <input
              id="blk-end"
              type="time"
              className="input"
              value={blocker.scheduleEnd}
              onChange={(e) => {
                if (e.target.value) void updateBlockerSettings({ scheduleEnd: e.target.value });
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="blk-pause-min">Pause length</label>
            <select
              id="blk-pause-min"
              className="select"
              value={blocker.pauseMinutes}
              onChange={(e) => void updateBlockerSettings({ pauseMinutes: Number(e.target.value) })}
            >
              {[1, 3, 5, 10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} minute{m === 1 ? '' : 's'}
                </option>
              ))}
              {![1, 3, 5, 10, 15, 30, 60].includes(blocker.pauseMinutes) && (
                <option value={blocker.pauseMinutes}>{blocker.pauseMinutes} minutes</option>
              )}
            </select>
          </div>
        </div>
        {overnight && (
          <div className="stg-inline-note">
            Overnight schedule: blocking starts at {blocker.scheduleStart} and carries through to {blocker.scheduleEnd} the next morning.
          </div>
        )}
        <div className="field" style={{ marginTop: 14 }}>
          <label>Days</label>
          <div className="blk-days" role="group" aria-label="Schedule days">
            {DAY_LABELS.map((label, d) => {
              const on = blocker.scheduleDays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  className={`blk-day ${on ? 'is-on' : ''}`}
                  onClick={() => toggleDay(d)}
                  aria-pressed={on}
                >
                  {on && <Check size={12} />}
                  {label}
                </button>
              );
            })}
          </div>
          {blocker.scheduleDays.length === 0 && (
            <div className="field-error" style={{ marginTop: 6 }}>
              No days selected, so “On schedule” domains will never block. Pick at least one day.
            </div>
          )}
          {scheduleError && <div className="field-error">{scheduleError}</div>}
        </div>
        <div className="stg-inline-note">
          <Zap size={12} /> Schedule rules only activate when the Focus Blocker is switched on. Need to check a blocked site? Use the
          pause button above — everything resumes automatically.
        </div>
      </SettingsSection>

      <SettingsSection title="How it works" icon={<Info size={15} />}>
        <ul className="stg-list">
          <li>
            <strong>declarativeNetRequest redirects.</strong> When a site matches an active rule, Chrome navigates the tab to Nook’s calm
            blocked page, passing only the original address along.
          </li>
          <li>
            <strong>Per-site host access.</strong> Domains are matched as <code>*://*.example.com/*</code>. Nook only asks for access
            to domains you add, and blocks are enforced by the browser, not by a background script watching your history.
          </li>
          <li>
            <strong>Built for honesty.</strong> Blocking is a commitment device, not a lock — pausing takes one click, and the blocked
            page offers a short breathing pause before you decide.
          </li>
        </ul>
      </SettingsSection>

      <div className="blk-foot">
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleRefresh()} disabled={refreshing}>
          {refreshing ? <Spinner size={12} /> : <RefreshCw />} Refresh status
        </button>
        <span className="tiny muted">
          {status?.updatedAt ? `Status updated ${new Date(status.updatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : 'Waiting for background sync…'}
        </span>
      </div>
    </SettingsPage>
  );
}
