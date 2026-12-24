import {
  Bell,
  Check,
  CloudSun,
  Coffee,
  Hourglass,
  Leaf,
  ListTodo,
  Shield,
  Target,
  Timer,
  Volume2,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { resolveActiveListId, topTaskForList } from '../../../shared/selectors';
import { toLocalDateKey } from '../../../shared/date';
import { ToggleRow } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

export function FocusTab({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const focusGoal = useApp((s) => s.settings.focusGoal);
  const rolloverHour = useApp((s) => s.settings.profile.rolloverHour);
  const timerSettings = useApp((s) => s.settings.timer);
  const lists = useApp((s) => s.lists);
  const tasks = useApp((s) => s.tasks);
  const goal = useApp((s) => s.goal);
  const blocker = useApp((s) => s.settings.blocker);
  const balance = useApp((s) => s.settings.balance);
  const sound = useApp((s) => s.settings.sound);
  const updateSetting = useApp((s) => s.updateSetting);
  const setActiveList = useApp((s) => s.setActiveList);
  const setModal = useApp((s) => s.setModal);

  const selectableLists = lists.filter((l) => !(l.is_system === 1 && l.name.toLowerCase() === 'done'));
  const activeListId = resolveActiveListId(lists, focusGoal.activeListId);
  const todayKey = toLocalDateKey(new Date());
  const topTask = topTaskForList(tasks, lists, activeListId, todayKey);
  const activeList = lists.find((l) => l.id === activeListId);
  const activeLayers = Object.values(sound.volumes).filter((v) => v > 0.001).length;
  const warnings: string[] = [];
  if (!timerSettings.chime && !timerSettings.notifications) {
    warnings.push('Both chimes and desktop notifications are off, so Nook can’t get your attention when a block ends.');
  }

  return (
    <SettingsPage
      title="Focus"
      desc="Tune the daily focus goal, the Pomodoro/Flowtime timer and the helpers that protect your attention."
    >
      <SettingsSection title="Daily focus goal" icon={<Target size={15} />}>
        <ToggleRow
          title="Pull my top task into the goal"
          desc="Instead of typing a goal each morning, Nook features the first open task from your chosen list. Complete that task and the goal checks itself off."
          checked={focusGoal.pullTopTask}
          onChange={(v) => void updateSetting('focusGoal', { pullTopTask: v })}
        />

        {focusGoal.pullTopTask ? (
          <>
            <div className="divider" style={{ margin: '2px 0' }} />
            <div className="stg-row-2">
              <div className="field">
                <label htmlFor="stg-goal-list">Pull the top task from</label>
                <select
                  id="stg-goal-list"
                  className="select"
                  value={activeListId}
                  onChange={(e) => void setActiveList(Number(e.target.value))}
                >
                  {selectableLists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <div className="field-hint">
                  The same active list drives the <strong>Today’s Tasks</strong> widget. Changing it here changes both.
                </div>
              </div>
              <div className="stg-goal-preview">
                <span className="tiny muted">Top task right now</span>
                {topTask ? (
                  <span className="stg-goal-task">
                    <ListTodo size={13} /> {topTask.title}
                  </span>
                ) : (
                  <span className="stg-goal-empty">
                    <Check size={13} /> Nothing open in {activeList?.name ?? 'this list'}
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="divider" style={{ margin: '2px 0' }} />
            <div className="stg-inline-note">
              You’re writing the goal by hand for now. Click the goal line beneath the clock on your new tab to edit it. Turn on
              top-task mode above to let your task list decide instead.
            </div>
          </>
        )}

        <div className="stg-goal-status">
          <span className={`stg-status-pill ${goal?.is_completed ? 'is-ok' : goal ? 'is-neutral' : 'is-muted'}`}>
            {goal ? (
              <>
                {goal.is_completed ? <Check size={11} /> : <Target size={11} />}
                Today’s goal: {goal.is_completed ? 'complete' : 'in progress'} — “{goal.title}”
              </>
            ) : (
              <>No goal set for today yet</>
            )}
          </span>
          <span className="tiny muted">
            <Hourglass size={11} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 3 }} />
            A new day starts at {String(rolloverHour).padStart(2, '0')}:00 ·{' '}
            <button type="button" className="link-btn" onClick={() => onNavigate('general')}>
              Change rollover
            </button>
          </span>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Focus timer"
        icon={<Timer size={15} />}
        action={
          <button type="button" className="btn btn-sm" onClick={() => setModal('timerSettings')}>
            <Timer /> Edit timer…
          </button>
        }
      >
        <div className="stg-timer-summary">
          <div className="stg-timer-main">
            <span className="stg-timer-mode">{timerSettings.mode === 'flowtime' ? 'Flowtime' : 'Pomodoro'}</span>
            <span className="tiny muted">
              {timerSettings.mode === 'flowtime'
                ? 'Counts up — finish whenever you’re ready.'
                : `${timerSettings.focusMin} min focus, then a break.`}
            </span>
          </div>
          <div className="stg-timer-stats">
            <div>
              <span className="stg-timer-num tnum">{timerSettings.focusMin}</span>
              <span className="tiny muted">min focus</span>
            </div>
            <div>
              <span className="stg-timer-num tnum">{timerSettings.shortBreakMin}</span>
              <span className="tiny muted">short break</span>
            </div>
            <div>
              <span className="stg-timer-num tnum">{timerSettings.longBreakMin}</span>
              <span className="tiny muted">long break</span>
            </div>
            <div>
              <span className="stg-timer-num tnum">{timerSettings.cyclesBeforeLong}</span>
              <span className="tiny muted">blocks → long</span>
            </div>
          </div>
        </div>
        <div className="stg-chips">
          {timerSettings.autoStartBreaks && (
            <span className="chip">
              <Coffee size={11} /> Auto-start breaks
            </span>
          )}
          {timerSettings.autoStartFocus && (
            <span className="chip">
              <Timer size={11} /> Auto-start next focus
            </span>
          )}
          {timerSettings.notifications && (
            <span className="chip">
              <Bell size={11} /> Desktop notifications
            </span>
          )}
          {timerSettings.chime && (
            <span className="chip">
              <Volume2 size={11} /> Chime
            </span>
          )}
        </div>
        {warnings.map((w) => (
          <div key={w} className="stg-inline-note is-warn">
            {w}
          </div>
        ))}
      </SettingsSection>

      <SettingsSection title="Deep-work aids" icon={<Leaf size={15} />} desc="Everything that helps you settle in and protects your attention while a session runs.">
        <div className="stg-aids">
          <button type="button" className="stg-aid" onClick={() => onNavigate('blocker')}>
            <span className={`stg-aid-icon ${blocker.enabled ? 'is-on' : ''}`}>
              <Shield size={17} />
            </span>
            <span className="grow">
              <span className="stg-aid-title">Focus blocker</span>
              <span className="stg-aid-desc">
                {blocker.enabled ? 'On — distracting sites redirect to a calm pause page.' : 'Off — block sites during focus, on a schedule or always.'}
              </span>
            </span>
            <span className={`chip ${blocker.enabled ? 'accent' : ''}`}>{blocker.enabled ? 'Active' : 'Configure'}</span>
          </button>

          <button type="button" className="stg-aid" onClick={() => setModal('sounds')}>
            <span className={`stg-aid-icon ${activeLayers > 0 ? 'is-on' : ''}`}>
              <Volume2 size={17} />
            </span>
            <span className="grow">
              <span className="stg-aid-title">Ambient sound</span>
              <span className="stg-aid-desc">
                {activeLayers > 0
                  ? `${activeLayers} layer${activeLayers === 1 ? '' : 's'} in your mix${sound.autoPlayOnFocus ? ' · auto-plays on focus' : ''}.`
                  : 'Mix rain, fire, forest and noise — or auto-play a light rain when focus starts.'}
              </span>
            </span>
            <span className="chip">Open mixer</span>
          </button>

          <button type="button" className="stg-aid" onClick={() => onNavigate('balance')}>
            <span className={`stg-aid-icon ${balance.manual || balance.scheduleEnabled ? 'is-on' : ''}`}>
              <Leaf size={17} />
            </span>
            <span className="grow">
              <span className="stg-aid-title">Balance Mode</span>
              <span className="stg-aid-desc">
                {balance.manual
                  ? 'On right now — the home screen is resting.'
                  : balance.scheduleEnabled
                    ? `Scheduled quiet hours ${balance.start}–${balance.end}.`
                    : 'A gentle evening boundary with breathing and an optional override.'}
              </span>
            </span>
            <span className="chip">{balance.manual || balance.scheduleEnabled ? 'Active' : 'Configure'}</span>
          </button>

          <button type="button" className="stg-aid" onClick={() => onNavigate('weather')}>
            <span className="stg-aid-icon">
              <CloudSun size={17} />
            </span>
            <span className="grow">
              <span className="stg-aid-title">Weather</span>
              <span className="stg-aid-desc">
                Optional conditions in the top bar. Off by default — no network request is ever made without your consent.
              </span>
            </span>
            <span className="chip">Configure</span>
          </button>
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}
