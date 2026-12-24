import { useEffect, useMemo, useState } from 'react';
import { BarChart3, CalendarDays, Clock, Flame, RefreshCw, Target, Timer, TrendingUp } from 'lucide-react';
import { useApp } from '../../app/store';
import { addDaysToDateKey, formatFocusLong, toLocalDateKey, weekdayShort } from '../../shared/date';
import { Modal, Spinner } from '../ui';

const DAY_MS = 86400000;

function heatLevel(seconds: number): number {
  if (seconds <= 0) return 0;
  if (seconds < 15 * 60) return 1;
  if (seconds < 45 * 60) return 2;
  if (seconds < 90 * 60) return 3;
  return 4;
}

function prettyDayKey(key: string): string {
  const d = new Date(`${key}T12:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function StatsModal({ onClose }: { onClose: () => void }) {
  const stats = useApp((s) => s.focusStats);
  const refreshFocusStats = useApp((s) => s.refreshFocusStats);
  const rolloverHour = useApp((s) => s.settings.profile.rolloverHour);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void refreshFocusStats();
  }, [refreshFocusStats]);

  const todayKey = toLocalDateKey(new Date());

  const heat = useMemo(() => {
    const byDay = new Map<string, { seconds: number; sessions: number }>();
    for (const row of stats?.daily ?? []) byDay.set(row.day, { seconds: row.seconds, sessions: row.sessions });
    const first = addDaysToDateKey(todayKey, -364);
    const firstDow = new Date(`${first}T12:00:00`).getDay(); // 0 = Sun
    const cells: { key: string | null; seconds: number; sessions: number; level: number }[] = [];
    for (let i = 0; i < firstDow; i++) cells.push({ key: null, seconds: 0, sessions: 0, level: -1 });
    for (let i = 0; i < 365; i++) {
      const key = addDaysToDateKey(first, i);
      const entry = byDay.get(key);
      const seconds = entry?.seconds ?? 0;
      cells.push({ key, seconds, sessions: entry?.sessions ?? 0, level: heatLevel(seconds) });
    }
    // Pad to complete the final week column.
    while (cells.length % 7 !== 0) cells.push({ key: null, seconds: 0, sessions: 0, level: -1 });
    const weeks: (typeof cells)[] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    // Month markers at the first week where the month changes.
    const months: { index: number; label: string }[] = [];
    let lastMonth = '';
    weeks.forEach((week, wi) => {
      const firstReal = week.find((c) => c.key);
      if (!firstReal?.key) return;
      const d = new Date(`${firstReal.key}T12:00:00`);
      const label = d.toLocaleDateString('en-US', { month: 'short' });
      const m = `${d.getFullYear()}-${d.getMonth()}`;
      if (m !== lastMonth) {
        lastMonth = m;
        // Only label if there's room from previous label (avoid crowding).
        if (!months.length || wi - months[months.length - 1].index >= 4) months.push({ index: wi, label });
      }
    });
    return { weeks, months, activeDays: cells.filter((c) => c.seconds > 0).length };
  }, [stats, todayKey]);

  const hourGrid = useMemo(() => {
    const map = new Map<string, number>();
    let max = 0;
    for (const row of stats?.hourly ?? []) {
      map.set(`${row.dow}-${row.hour}`, row.seconds);
      if (row.seconds > max) max = row.seconds;
    }
    // Display Monday-first weeks, matching the heatmap's Monday-start feel.
    const order = [1, 2, 3, 4, 5, 6, 0];
    const rows = order.map((dow) => ({
      dow,
      label: dow === 0 ? 'Sun' : weekdayShort(dow),
      cells: Array.from({ length: 24 }, (_, hour) => {
        const seconds = map.get(`${dow}-${hour}`) ?? 0;
        const level = seconds <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((seconds / Math.max(max, 1)) * 4)));
        return { hour, seconds, level };
      }),
    }));
    const peak = (stats?.hourly ?? []).reduce<{ dow: number; hour: number; seconds: number } | null>(
      (best, row) => (!best || row.seconds > best.seconds ? row : best),
      null,
    );
    return { rows, peak: peak && peak.seconds > 0 ? peak : null };
  }, [stats]);

  const recentDays = useMemo(() => {
    const rows = (stats?.daily ?? []).filter((d) => d.seconds > 0);
    return [...rows].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8);
  }, [stats]);

  const hasData = Boolean(stats && (stats.sessions > 0 || stats.totalSeconds > 0));
  const weekMax = Math.max(1, ...(stats?.daily ?? []).filter((d) => d.day >= addDaysToDateKey(todayKey, -6)).map((d) => d.seconds));

  const weekBars = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const key = addDaysToDateKey(todayKey, -(6 - i));
      const hit = stats?.daily.find((d) => d.day === key);
      return { key, seconds: hit?.seconds ?? 0, sessions: hit?.sessions ?? 0 };
    });
  }, [stats, todayKey]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshFocusStats();
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

  const streakHint =
    stats && stats.currentStreak > 0
      ? `${stats.currentStreak}-day streak — longest ${stats.longestStreak} day${stats.longestStreak === 1 ? '' : 's'}`
      : 'Complete a focus session to start a streak';

  return (
    <Modal
      title="Focus stats"
      subtitle="Computed locally from your completed focus sessions in SQLite"
      icon={<BarChart3 />}
      onClose={onClose}
      size="xl"
      bodyClass="pad scroll-y stats-body"
      headExtra={
        <button type="button" className="btn btn-sm" onClick={() => void handleRefresh()} disabled={refreshing}>
          {refreshing ? <Spinner size={12} /> : <RefreshCw />} Refresh
        </button>
      }
    >
      {!stats ? (
        <div className="empty" style={{ minHeight: 320 }}>
          <Spinner size={22} />
          <div className="empty-title">Reading your focus history…</div>
        </div>
      ) : (
        <div className="stats-wrap">
          {/* Summary cards */}
          <div className="stats-cards">
            <StatCard icon={<Clock />} label="Today" value={formatFocusLong(stats.todaySeconds)} sub={`${stats.todaySeconds > 0 ? 'Focused' : 'No sessions yet'} · resets at ${rolloverHour}:00`} accent />
            <StatCard icon={<CalendarDays />} label="This week" value={formatFocusLong(stats.weekSeconds)} sub="Since Monday" />
            <StatCard icon={<TrendingUp />} label="This month" value={formatFocusLong(stats.monthSeconds)} sub="Since the 1st" />
            <StatCard icon={<Timer />} label="All time" value={formatFocusLong(stats.totalSeconds)} sub={`${stats.sessions} session${stats.sessions === 1 ? '' : 's'} · ${stats.pomodoros} pomodoro${stats.pomodoros === 1 ? '' : 's'}`} />
            <StatCard icon={<Flame />} label="Current streak" value={`${stats.currentStreak} day${stats.currentStreak === 1 ? '' : 's'}`} sub={streakHint} />
            <StatCard icon={<Target />} label="Longest streak" value={`${stats.longestStreak} day${stats.longestStreak === 1 ? '' : 's'}`} sub={`${heat.activeDays} active day${heat.activeDays === 1 ? '' : 's'} in the last year`} />
          </div>

          {!hasData && (
            <div className="stats-empty card-inset">
              <div className="stats-empty-icon">
                <Timer />
              </div>
              <div className="grow">
                <div className="stats-empty-title">Your focus history will grow here</div>
                <div className="stats-empty-desc">
                  Finish a focus block from the timer card or Focus Mode and Nook records it locally — no account, no cloud. Every
                  heatmap square, hour and streak is calculated from your own SQLite database.
                </div>
              </div>
            </div>
          )}

          <div className="stats-grid">
            {/* Heatmap */}
            <section className="stats-panel card-inset stats-heat-panel">
              <div className="stats-panel-head">
                <div>
                  <h3 className="stats-panel-title">Focus heatmap</h3>
                  <div className="tiny muted">Last 12 months · darker means deeper focus</div>
                </div>
                <div className="stats-legend" aria-hidden="true">
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((l) => (
                    <span key={l} className={`stats-cell level-${l}`} />
                  ))}
                  <span>More</span>
                </div>
              </div>
              <div className="heat-wrap">
                <div className="heat-days" aria-hidden="true">
                  <span />
                  <span>Mon</span>
                  <span />
                  <span>Wed</span>
                  <span />
                  <span>Fri</span>
                  <span />
                </div>
                <div className="heat-scroll">
                  <div className="heat-months" aria-hidden="true">
                    {heat.months.map((m) => (
                      <span key={`${m.index}-${m.label}`} style={{ gridColumnStart: m.index + 1 }}>
                        {m.label}
                      </span>
                    ))}
                  </div>
                  <div className="heat-weeks" role="img" aria-label={`Focus heatmap, ${heat.activeDays} active days in the last year`}>
                    {heat.weeks.map((week, wi) => (
                      <div key={wi} className="heat-week">
                        {week.map((cell, di) =>
                          cell.key ? (
                            <span
                              key={cell.key}
                              className={`stats-cell level-${cell.level} ${cell.key === todayKey ? 'is-today' : ''}`}
                              title={`${prettyDayKey(cell.key)} — ${cell.seconds > 0 ? formatFocusLong(cell.seconds) : 'No focus'}${cell.sessions ? ` (${cell.sessions} session${cell.sessions === 1 ? '' : 's'})` : ''}`}
                            />
                          ) : (
                            <span key={`b-${di}`} className="stats-cell is-blank" />
                          ),
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* This week bars */}
            <section className="stats-panel card-inset">
              <div className="stats-panel-head">
                <div>
                  <h3 className="stats-panel-title">Last 7 days</h3>
                  <div className="tiny muted">{formatFocusLong(weekBars.reduce((sum, b) => sum + b.seconds, 0))} total</div>
                </div>
              </div>
              <div className="stats-week" role="img" aria-label="Focus time over the last seven days">
                {weekBars.map((b) => {
                  const pct = Math.round((b.seconds / weekMax) * 100);
                  const d = new Date(`${b.key}T12:00:00`);
                  return (
                    <div key={b.key} className="stats-week-col" title={`${prettyDayKey(b.key)} — ${b.seconds > 0 ? formatFocusLong(b.seconds) : 'No focus'}`}>
                      <span className="stats-week-val tnum">{b.seconds > 0 ? formatFocusLong(b.seconds).replace(' ', '') : '–'}</span>
                      <div className="stats-week-track">
                        <span className={`stats-week-bar ${b.key === todayKey ? 'is-today' : ''}`} style={{ height: `${Math.max(b.seconds > 0 ? 8 : 0, pct)}%` }} />
                      </div>
                      <span className={`stats-week-day ${b.key === todayKey ? 'is-today' : ''}`}>
                        {d.toLocaleDateString('en-US', { weekday: 'narrow' })}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Best hours */}
            <section className="stats-panel card-inset stats-hours-panel">
              <div className="stats-panel-head">
                <div>
                  <h3 className="stats-panel-title">When you focus best</h3>
                  <div className="tiny muted">
                    {hourGrid.peak
                      ? `Peak: ${weekdayShort(hourGrid.peak.dow) === 'Sun' ? 'Sunday' : new Date(2024, 0, 7 + hourGrid.peak.dow).toLocaleDateString('en-US', { weekday: 'long' })} around ${hourGrid.peak.hour}:00`
                      : 'Your strongest hours appear once you log a few sessions'}
                  </div>
                </div>
              </div>
              <div className="hour-grid" role="img" aria-label="Focus time by weekday and hour">
                <div className="hour-row hour-labels">
                  <span />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className="hour-label">
                      {h % 6 === 0 ? `${h}:00` : h % 3 === 0 ? String(h) : ''}
                    </span>
                  ))}
                </div>
                {hourGrid.rows.map((row) => (
                  <div key={row.dow} className="hour-row">
                    <span className="hour-day">{row.label}</span>
                    {row.cells.map((c) => (
                      <span
                        key={c.hour}
                        className={`stats-cell hour-cell level-${c.level}`}
                        title={`${row.label} ${String(c.hour).padStart(2, '0')}:00 — ${c.seconds > 0 ? formatFocusLong(c.seconds) : 'No focus'}`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </section>

            {/* Recent active days */}
            <section className="stats-panel card-inset">
              <div className="stats-panel-head">
                <div>
                  <h3 className="stats-panel-title">Recent focus days</h3>
                  <div className="tiny muted">Your latest active days</div>
                </div>
              </div>
              {recentDays.length === 0 ? (
                <div className="stats-recent-empty">No completed sessions yet.</div>
              ) : (
                <div className="stats-recent">
                  {recentDays.map((d) => (
                    <div key={d.day} className="stats-recent-row">
                      <span className="stats-recent-dot" data-level={heatLevel(d.seconds)} />
                      <span className="grow">{prettyDayKey(d.day)}</span>
                      <span className="tiny muted tnum">
                        {d.sessions} session{d.sessions === 1 ? '' : 's'}
                      </span>
                      <span className="stats-recent-time tnum">{formatFocusLong(d.seconds)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="tiny muted stats-foot">
            Only completed sessions count toward stats. Abandoned sessions are discarded, and everything stays on this device.
          </div>
        </div>
      )}
    </Modal>
  );
}

function StatCard({ icon, label, value, sub, accent }: { icon: React.ReactNode; label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={`stats-card card-inset ${accent ? 'is-accent' : ''}`}>
      <div className="stats-card-top">
        <span className="stats-card-icon">{icon}</span>
        <span className="stats-card-label">{label}</span>
      </div>
      <div className="stats-card-value tnum">{value}</div>
      <div className="stats-card-sub">{sub}</div>
    </div>
  );
}
