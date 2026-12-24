import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Clock,
  Coffee,
  Leaf,
  Moon,
  Play,
  Power,
  Rocket,
  Sunrise,
  Timer,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { useNow } from '../../../app/hooks';
import { isBalanceActive } from '../../BalanceOverlay';
import { GROUP_COLORS } from '../../../shared/defaults';
import { Spinner, Switch, ToggleRow } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

function formatOverride(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BalanceTab() {
  const balance = useApp((s) => s.settings.balance);
  const groups = useApp((s) => s.groups);
  const groupLinks = useApp((s) => s.groupLinks);
  const toggleBalanceManual = useApp((s) => s.toggleBalanceManual);
  const overrideBalance = useApp((s) => s.overrideBalance);
  const resetBalanceOverride = useApp((s) => s.resetBalanceOverride);
  const updateSetting = useApp((s) => s.updateSetting);
  const setModal = useApp((s) => s.setModal);

  const now = useNow(1000);
  const active = isBalanceActive(now, balance);
  const overrideActive = Boolean(balance.overrideUntil && balance.overrideUntil > now);
  const scheduledNow = balance.scheduleEnabled && !balance.manual && active;
  const [busy, setBusy] = useState(false);

  const sortedGroups = useMemo(() => [...groups].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id), [groups]);
  const overnight = balance.start > balance.end && balance.start !== balance.end;

  const setBalance = (patch: Partial<typeof balance>) => void updateSetting('balance', patch);

  const toggleWorkGroup = (id: number) => {
    const has = balance.workGroupIds.includes(id);
    setBalance({
      workGroupIds: has ? balance.workGroupIds.filter((x) => x !== id) : [...balance.workGroupIds, id],
    });
  };

  const handleManualToggle = async () => {
    setBusy(true);
    try {
      const next = !balance.manual;
      await toggleBalanceManual(next);
      // Entering the calm screen from Settings closes the dialog so it can take over.
      if (next) setModal(null);
    } finally {
      setTimeout(() => setBusy(false), 250);
    }
  };

  const statusLabel = balance.manual ? 'On · manual' : scheduledNow ? 'On · scheduled quiet hours' : overrideActive ? 'Paused · temporary override' : 'Off';

  return (
    <SettingsPage
      title="Balance Mode"
      desc="A gentle boundary for the end of the day. When Balance Mode is on, Nook trades your busy home screen for a calm breathing space, with honest ways back in when you truly need them."
    >
      <div className={`bal-hero card-inset ${active ? 'is-active' : ''}`}>
        <div className="bal-orb-mini" aria-hidden="true">
          <span />
        </div>
        <div className="grow">
          <div className="bal-hero-eyebrow">
            <Leaf size={13} /> Balance Mode · <span>{statusLabel}</span>
          </div>
          <div className="bal-hero-title">
            {balance.manual
              ? 'You’re taking a break right now.'
              : scheduledNow
                ? 'Quiet hours are on. The home screen is resting.'
                : overrideActive && balance.overrideUntil
                  ? `Temporarily paused — ${formatOverride(balance.overrideUntil - now)} left.`
                  : 'A calmer evening starts here.'}
          </div>
          <div className="bal-hero-desc">
            {balance.manual
              ? 'Your new tab shows a breathing guide and a quiet quote instead of tasks, widgets and the dock.'
              : scheduledNow
                ? `Balance Mode runs from ${balance.start} to ${balance.end}. Use “Give me 15 minutes” on the Balance screen if you need to step back in.`
                : overrideActive
                  ? 'Balance Mode will return on its own when the override ends, if quiet hours are still open.'
                  : 'Turn it on below for tonight, or schedule evening quiet hours that switch on automatically.'}
          </div>
          <div className="bal-hero-actions">
            {balance.manual ? (
              <button type="button" className="btn btn-primary" onClick={() => void handleManualToggle()} disabled={busy}>
                {busy ? <Spinner size={12} /> : <Sunrise />} Turn off Balance Mode
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => void handleManualToggle()} disabled={busy || scheduledNow}>
                {busy ? <Spinner size={12} /> : <Moon />} Enter Balance Mode now
              </button>
            )}
            {overrideActive && (
              <button type="button" className="btn" onClick={() => void resetBalanceOverride()}>
                <Timer /> End override early
              </button>
            )}
            {!overrideActive && !balance.manual && (
              <button type="button" className="btn btn-ghost" onClick={() => void overrideBalance(15)}>
                <Coffee /> Preview a 15-min override
              </button>
            )}
          </div>
          {scheduledNow && (
            <div className="tiny muted" style={{ marginTop: 10 }}>
              Scheduled quiet hours are active. You can end the whole schedule below, or use a temporary override from the Balance
              screen.
            </div>
          )}
        </div>
      </div>

      <SettingsSection title="Quiet hours schedule" icon={<CalendarClock size={15} />}>
        <ToggleRow
          title="Enable scheduled quiet hours"
          desc="Automatically enter Balance Mode during the window below. A new tab opened inside the window shows the calm screen; leaving Balance early pauses it with an override."
          checked={balance.scheduleEnabled}
          onChange={(v) => setBalance({ scheduleEnabled: v })}
        />
        <div className="divider" style={{ margin: '2px 0' }} />
        <div className="bal-time-grid">
          <div className="field">
            <label htmlFor="bal-start">Starts at</label>
            <input
              id="bal-start"
              type="time"
              className="input"
              value={balance.start}
              onChange={(e) => {
                if (e.target.value) setBalance({ start: e.target.value });
              }}
            />
          </div>
          <div className="bal-time-arrow" aria-hidden="true">
            <Clock size={16} />
          </div>
          <div className="field">
            <label htmlFor="bal-end">Ends at</label>
            <input
              id="bal-end"
              type="time"
              className="input"
              value={balance.end}
              onChange={(e) => {
                if (e.target.value) setBalance({ end: e.target.value });
              }}
            />
          </div>
        </div>
        {overnight && (
          <div className="stg-inline-note">
            <Moon size={12} /> Overnight window: quiet hours begin at {balance.start} and lift at {balance.end} the next morning.
          </div>
        )}
        {balance.start === balance.end && (
          <div className="field-error" style={{ marginTop: 8 }}>
            Start and end are the same, so the schedule would never activate. Pick a different end time.
          </div>
        )}
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow
          title="Include weekends"
          desc="When off, the schedule only applies to weekday evenings (Mon–Fri). For overnight windows, the evening a window starts counts."
          checked={balance.weekends}
          onChange={(v) => setBalance({ weekends: v })}
        />
        <div className="field-hint" style={{ marginTop: 8 }}>
          The schedule is evaluated locally every few seconds — no alarms or network requests needed. Day rollover hour from General
          doesn’t affect quiet hours.
        </div>
      </SettingsSection>

      <SettingsSection
        title="Work launchers"
        icon={<Rocket size={15} />}
        desc="Choose launcher groups that count as work. When Balance Mode is active, they appear as one-click “Start a work session” shortcuts that grant a 15-minute override and open the group."
        action={
          <button type="button" className="btn btn-sm" onClick={() => setModal('launchers')}>
            <Rocket /> Manage launchers
          </button>
        }
      >
        {sortedGroups.length === 0 ? (
          <div className="stg-inline-note">
            You don’t have any launcher groups yet. Create one (for example “On-call” or “Writing”) and it will show up here.
          </div>
        ) : (
          <div className="bal-groups">
            {sortedGroups.map((g) => {
              const on = balance.workGroupIds.includes(g.id);
              const count = groupLinks.filter((l) => l.group_id === g.id).length;
              return (
                <div key={g.id} className={`bal-group ${on ? 'is-on' : ''}`}>
                  <span className="bal-group-dot" style={{ background: (g.color && GROUP_COLORS[g.color]) || 'var(--accent)' }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="switch-title truncate">{g.name}</div>
                    <div className="switch-desc">
                      {count} link{count === 1 ? '' : 's'}
                    </div>
                  </div>
                  <Switch checked={on} onChange={() => toggleWorkGroup(g.id)} label={`Use ${g.name} as a work launcher in Balance Mode`} />
                </div>
              );
            })}
          </div>
        )}
        {balance.workGroupIds.length > 0 && (
          <div className="stg-inline-note">
            <Play size={12} /> {balance.workGroupIds.length} work launcher{balance.workGroupIds.length === 1 ? '' : 's'} will be offered on
            the Balance screen.
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="What changes in Balance Mode" icon={<Power size={15} />}>
        <ul className="stg-list">
          <li>
            <strong>The home screen rests.</strong> Your wallpaper dims into a soft breathing orb with a short quote. Tasks, metrics,
            widgets and the dock are hidden until Balance ends.
          </li>
          <li>
            <strong>Overrides are finite.</strong> “Give me 15 minutes” and “30 minutes” let you back in for a set time, then return you
            to the calm screen automatically. Nothing is blocked or locked.
          </li>
          <li>
            <strong>Access stays close.</strong> Settings are one click away on the Balance screen — a gentle nudge, never a trap.
          </li>
        </ul>
      </SettingsSection>
    </SettingsPage>
  );
}
