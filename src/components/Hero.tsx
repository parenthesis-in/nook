import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, Target } from 'lucide-react';
import { useApp } from '../app/store';
import { useNow } from '../app/hooks';
import { formatClockParts, getWeekNumber, greetingForHour } from '../shared/date';

export function Hero() {
  const now = useNow(1000);
  const profile = useApp((s) => s.settings.profile);
  const goal = useApp((s) => s.goal);
  const pullTopTask = useApp((s) => s.settings.focusGoal.pullTopTask);
  const toggleGoal = useApp((s) => s.toggleGoal);
  const setGoalTitle = useApp((s) => s.setGoalTitle);

  const date = new Date(now);
  const { time, suffix } = formatClockParts(now, profile.use24h, profile.showSeconds);
  const hour = date.getHours();
  const greeting = greetingForHour(hour);
  const name = profile.displayName.trim();
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' });
  const monthDay = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    }
  }, [editing]);

  const beginEdit = () => {
    setDraft(goal?.title ?? '');
    setEditing(true);
  };

  const commit = async (event?: FormEvent) => {
    event?.preventDefault();
    setEditing(false);
    const clean = draft.trim();
    if (clean === (goal?.title ?? '')) return;
    await setGoalTitle(clean);
  };

  return (
    <section className="hero" aria-label="Clock and daily focus">
      <div className="clock-row">
        <div className={`clock ${profile.clockWeight === 'thin' ? 'is-thin' : ''}`} aria-label={`${time} ${suffix}`.trim()}>
          {time}
        </div>
        {!profile.use24h && <div className="clock-suffix">{suffix}</div>}
      </div>

      <div className="date-row">
        <span>{weekday}</span>
        <span className="date-sep">·</span>
        <span>{monthDay}</span>
        {profile.showWeekNumber && (
          <>
            <span className="date-sep">·</span>
            <span className="week-no">Week {getWeekNumber(date)}</span>
          </>
        )}
      </div>

      <h1 className="greeting">
        {greeting}
        {name ? `, ${name}` : ''}.
      </h1>

      <div className="goal-line">
        {editing ? (
          <form className="goal-form" onSubmit={commit}>
            <Target aria-hidden="true" />
            <input
              ref={inputRef}
              className="goal-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => void commit()}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setEditing(false);
                }
              }}
              placeholder="What's one thing that would make today feel complete?"
              maxLength={140}
              aria-label="Today's focus goal"
            />
            <span className="goal-save-hint">Enter to save</span>
          </form>
        ) : goal ? (
          <div className={`goal-display ${goal.is_completed ? 'is-done' : ''}`}>
            <button
              type="button"
              className="goal-check"
              onClick={() => void toggleGoal()}
              aria-label={goal.is_completed ? 'Mark focus goal as not done' : 'Mark focus goal as done'}
              aria-pressed={Boolean(goal.is_completed)}
            >
              <Check />
            </button>
            <button type="button" className="goal-text" onClick={beginEdit} title="Edit today's focus">
              {goal.title}
            </button>
            {pullTopTask && goal.linked_task_id != null && (
              <span className="goal-badge" title="Pulled from the top task in your active list">
                <Target /> top task
              </span>
            )}
            <button type="button" className="icon-btn goal-edit-btn" onClick={beginEdit} aria-label="Edit focus goal">
              <Pencil />
            </button>
          </div>
        ) : (
          <button type="button" className="goal-form goal-placeholder" onClick={beginEdit}>
            <Target aria-hidden="true" />
            <span className="goal-input goal-input-btn">What's one thing that would make today feel complete?</span>
          </button>
        )}
      </div>
    </section>
  );
}
