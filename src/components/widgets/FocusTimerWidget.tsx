import { useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Clock,
  Flame,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipForward,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { useNow } from '../../app/hooks';
import { useTimerTick } from '../../app/useTimer';
import { Popover } from '../Popover';
import { formatMinutes, formatTimer } from '../../shared/date';
import { createIdleTimer, displaySeconds, elapsedMs, timerProgress } from '../../shared/timer';
import { resolveActiveListId, tasksForList } from '../../shared/selectors';
import { toLocalDateKey } from '../../shared/date';
import type { TimerState } from '../../shared/types';

export function phaseLabel(phase: TimerState['phase']): string {
  if (phase === 'focus') return 'Focus';
  if (phase === 'shortBreak') return 'Short break';
  return 'Long break';
}

export function useDisplayTimer(): { timer: TimerState; seconds: number; progress: number; now: number } {
  const tick = useTimerTick(250);
  const timerConfig = useApp((s) => s.settings.timer);
  const fallback = useMemo(() => createIdleTimer(timerConfig, 'focus'), [timerConfig]);
  const now = useNow(500);
  if (tick) return tick;
  return {
    timer: fallback,
    seconds: displaySeconds(fallback, now),
    progress: timerProgress(fallback, now),
    now,
  };
}

export function FocusTimerWidget() {
  const { timer, seconds, progress, now } = useDisplayTimer();
  const timerSettings = useApp((s) => s.settings.timer);
  const focusStats = useApp((s) => s.focusStats);
  const tasks = useApp((s) => s.tasks);
  const lists = useApp((s) => s.lists);
  const requestedList = useApp((s) => s.settings.focusGoal.activeListId);
  const timerStart = useApp((s) => s.timerStart);
  const timerPause = useApp((s) => s.timerPause);
  const timerResume = useApp((s) => s.timerResume);
  const timerReset = useApp((s) => s.timerReset);
  const timerSkip = useApp((s) => s.timerSkip);
  const timerSetTask = useApp((s) => s.timerSetTask);
  const setFocusOverlay = useApp((s) => s.setFocusOverlay);
  const setModal = useApp((s) => s.setModal);
  const focusOverlayOpen = useApp((s) => s.focusOverlay);

  const [pickerOpen, setPickerOpen] = useState(false);
  const taskBtnRef = useRef<HTMLButtonElement>(null);
  const [taskFilter, setTaskFilter] = useState('');

  const gradId = useId().replace(/:/g, '');
  const isBreak = timer.phase !== 'focus';
  const isFlow = timer.phase === 'focus' && timer.mode === 'flowtime';
  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const idle = timer.status === 'idle';

  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const shownProgress = isFlow
    ? Math.max(0.012, progress)
    : Math.max(0, Math.min(1, progress));
  const dashOffset = circumference * (1 - shownProgress);

  const linkedTask = timer.taskId != null ? tasks.find((t) => t.id === timer.taskId) ?? null : null;

  const activeListId = resolveActiveListId(lists, requestedList);
  const candidateTasks = useMemo(() => {
    const pool = tasksForList(tasks, lists, activeListId, toLocalDateKey(new Date())).filter((t) => t.parent_task_id == null);
    const others = tasks
      .filter((t) => t.is_completed === 0 && t.parent_task_id == null && !pool.some((p) => p.id === t.id))
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    return [...pool, ...others].slice(0, 40);
  }, [tasks, lists, activeListId]);
  const filteredTasks = taskFilter.trim()
    ? candidateTasks.filter((t) => t.title.toLowerCase().includes(taskFilter.trim().toLowerCase()))
    : candidateTasks;

  const primaryLabel = running ? 'Pause' : paused ? 'Resume' : timer.phase === 'focus' ? (isFlow ? 'Start flow' : 'Start focus') : `Start break`;
  const onPrimary = () => {
    if (running) void timerPause();
    else if (paused) void timerResume();
    else void timerStart();
  };

  const secondsElapsed = Math.floor(elapsedMs(timer, now) / 1000);
  const canFinishFlow = isFlow && !idle && secondsElapsed >= 1;
  const canReset = !(idle && timer.phase === 'focus');
  const canSkip = !idle;

  const cycleGoal = Math.max(1, timerSettings.cyclesBeforeLong || 4);
  const cycleFilled = timer.cycleCount % cycleGoal;
  const showCycles = timer.mode === 'pomodoro' || timer.phase !== 'focus';

  const taskLabel = linkedTask
    ? linkedTask.title
    : timer.taskId != null
      ? 'Linked task is done'
      : isBreak
        ? 'Link a task to the next focus'
        : 'Link a task to this session';
  const taskIsEmpty = !linkedTask;

  return (
    <section
      className={`widget glass timer-widget ${isBreak ? 'timer-is-break' : ''}`}
      aria-label="Focus timer"
      data-widget="focusTimer"
    >
      <div className="widget-head">
        <span className="widget-icon">
          <Timer />
        </span>
        <div className="grow">
          <div className="widget-title">Focus Timer</div>
          <div className="widget-sub">
            {isFlow ? 'Flowtime · counts up' : `Pomodoro · ${timerSettings.focusMin} min`}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('timerSettings')}
          aria-label="Timer settings"
          data-tip="Timer settings"
        >
          <Settings2 />
        </button>
        {!focusOverlayOpen && (
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => setFocusOverlay(true)}
            aria-label="Enter Focus Mode"
            data-tip="Focus Mode"
          >
            <Maximize2 />
          </button>
        )}
      </div>

      <div className="timer-ring-wrap">
        <svg className="timer-ring" viewBox="0 0 164 164" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={isBreak ? '#c3dfcb' : 'var(--accent-soft)'} />
              <stop offset="100%" stopColor={isBreak ? '#8fb9a0' : 'var(--accent)'} />
            </linearGradient>
          </defs>
          <circle className="ring-track" cx="82" cy="82" r={radius} />
          <circle
            className="ring-progress"
            cx="82"
            cy="82"
            r={radius}
            stroke={`url(#${gradId})`}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            opacity={idle && timer.phase === 'focus' && !isFlow ? 0.35 : 1}
          />
        </svg>
        <div className="timer-center">
          <span className="timer-phase-label">{idle && isBreak ? 'Break ready' : phaseLabel(timer.phase)}</span>
          <span className="timer-time" aria-live="off">
            {formatTimer(seconds)}
          </span>
          <span className="timer-mode-sub">
            {isFlow ? (
              <>
                <Clock /> Flowtime
              </>
            ) : (
              <>
                <Circle size={10} /> {timer.phase === 'focus' ? `${timer.durationSec / 60} min` : `${timer.durationSec / 60} min break`}
              </>
            )}
          </span>
        </div>
      </div>

      <div className="timer-task-wrap">
        <button
          ref={taskBtnRef}
          type="button"
          className={`timer-task-btn ${taskIsEmpty ? 'is-empty' : ''}`}
          onClick={() => setPickerOpen((v) => !v)}
          aria-expanded={pickerOpen}
          aria-label="Link a task to this session"
        >
          {taskIsEmpty ? <Circle /> : <Target />}
          <span className="truncate">{taskLabel}</span>
          {linkedTask && (
            <X
              size={12}
              style={{ marginLeft: 2, opacity: 0.7 }}
              onClick={(event) => {
                event.stopPropagation();
                void timerSetTask(null);
              }}
              aria-label="Unlink task"
            />
          )}
        </button>
      </div>

      <Popover open={pickerOpen} anchorRef={taskBtnRef} onClose={() => setPickerOpen(false)} align="center" width={276} className="task-picker-pop">
        <input
          className="input sm"
          placeholder="Filter tasks…"
          value={taskFilter}
          onChange={(e) => setTaskFilter(e.target.value)}
          aria-label="Filter tasks"
          autoFocus
        />
        <div className="tp-list">
          <button
            type="button"
            className={`tp-item ${timer.taskId == null ? 'is-current' : ''}`}
            onClick={() => {
              void timerSetTask(null);
              setPickerOpen(false);
            }}
          >
            <Circle size={13} /> No task linked
          </button>
          {filteredTasks.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tp-item ${timer.taskId === t.id ? 'is-current' : ''}`}
              onClick={() => {
                void timerSetTask(t.id);
                setPickerOpen(false);
              }}
            >
              <span className="dot" style={{ background: lists.find((l) => l.id === t.list_id)?.color ?? 'var(--accent)' }} />
              <span className="truncate">{t.title}</span>
            </button>
          ))}
          {filteredTasks.length === 0 && <div className="tp-empty">No open tasks match. Add one in your task board first.</div>}
        </div>
      </Popover>

      <div className="timer-controls">
        <button
          type="button"
          className="timer-round-btn"
          onClick={() => void timerReset()}
          disabled={!canReset}
          aria-label="Reset timer"
          data-tip="Reset"
        >
          <RotateCcw />
        </button>
        <button type="button" className="btn btn-primary timer-main-btn" onClick={onPrimary}>
          {running ? <Pause /> : <Play />}
          {primaryLabel}
        </button>
        {isFlow && isBreak === false ? (
          <button
            type="button"
            className="timer-round-btn"
            onClick={() => void timerReset('completed')}
            disabled={!canFinishFlow}
            aria-label="Finish flow session"
            data-tip="Finish & log"
          >
            <Check />
          </button>
        ) : (
          <button
            type="button"
            className="timer-round-btn"
            onClick={() => void timerSkip()}
            disabled={!canSkip}
            aria-label={isBreak ? 'Skip break' : 'Skip focus session'}
            data-tip={isBreak ? 'Skip break' : 'Skip (logs partial)'}
          >
            <SkipForward />
          </button>
        )}
      </div>

      {showCycles && (
        <div className="timer-cycles" aria-label={`Cycle ${cycleFilled} of ${cycleGoal}`}>
          {Array.from({ length: cycleGoal }).map((_, i) => (
            <span key={i} className={`cycle-dot ${i < cycleFilled ? 'is-filled' : ''}`} />
          ))}
          <span style={{ marginLeft: 4 }}>
            {cycleFilled}/{cycleGoal} {cycleGoal === 1 ? 'round' : 'rounds'}
          </span>
        </div>
      )}

      <div className="timer-foot">
        <span className="tf-item" title="Focused today">
          <Flame /> Today <strong>{formatMinutes(focusStats?.todaySeconds ?? 0)}</strong>
        </span>
        <button
          type="button"
          className="link-btn muted-link"
          onClick={() => setModal('stats')}
          title="View focus stats"
        >
          {focusStats && focusStats.currentStreak > 0 ? `${focusStats.currentStreak}-day streak` : 'Stats'}
        </button>
      </div>
    </section>
  );
}
