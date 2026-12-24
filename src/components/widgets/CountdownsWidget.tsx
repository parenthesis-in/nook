import { Hourglass, Maximize2, Plus } from 'lucide-react';
import { useApp } from '../../app/store';
import { useNow } from '../../app/hooks';
import { formatCountdown, formatDateShort } from '../../shared/date';
import { pinnedCountdowns } from '../../shared/selectors';

export function CountdownsWidget() {
  const countdowns = useApp((s) => s.countdowns);
  const setModal = useApp((s) => s.setModal);
  const now = useNow(1000);
  const ordered = [...pinnedCountdowns(countdowns), ...countdowns.filter((c) => !c.is_pinned).sort((a, b) => a.target_at - b.target_at)];
  const shown = ordered.slice(0, 5);

  return (
    <section className="widget glass" aria-label="Countdowns" data-widget="countdowns">
      <div className="widget-head">
        <span className="widget-icon">
          <Hourglass />
        </span>
        <div className="grow">
          <div className="widget-title">Countdowns</div>
          <div className="widget-sub">Milestones worth waiting for</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('countdowns')}
          aria-label="Add a countdown"
          data-tip="Add"
        >
          <Plus />
        </button>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('countdowns')}
          aria-label="Manage countdowns"
          data-tip="Manage"
        >
          <Maximize2 />
        </button>
      </div>

      {shown.length ? (
        <div className="widget-cd-list">
          {shown.map((c) => {
            const past = c.target_at <= now;
            return (
              <button key={c.id} type="button" className="widget-cd-row" onClick={() => setModal('countdowns')}>
                <span className="cd-icon">
                  <Hourglass />
                </span>
                <span className="cd-main">
                  <span className="cd-title truncate" style={{ display: 'block' }}>
                    {c.title}
                  </span>
                  <span className="cd-date">{formatDateShort(c.target_at)}</span>
                </span>
                <span className="cd-value" style={past ? { color: 'var(--text-3)' } : undefined}>
                  {formatCountdown(now, c.display_mode, c.target_at, c.created_at)}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="widget-empty">
          <Hourglass />
          No milestones yet. Add a launch day, a trip, a birthday.
        </div>
      )}

      <div className="widget-foot">
        <span>{countdowns.length > 0 ? `${countdowns.length} saved` : 'Nothing ticking yet'}</span>
        <button type="button" className="link-btn" onClick={() => setModal('countdowns')}>
          Manage <Maximize2 size={11} />
        </button>
      </div>
    </section>
  );
}
