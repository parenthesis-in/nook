import { useEffect, useId, useMemo } from 'react';
import {
  Check,
  Clock,
  CloudRain,
  Flame,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipForward,
  Sunrise,
  Target,
  Trees,
  Volume2,
} from 'lucide-react';
import { useApp } from '../app/store';
import { useNow } from '../app/hooks';
import { useDisplayTimer } from './widgets/FocusTimerWidget';
import { getAmbientEngine } from '../app/audio';
import { formatMinutes, formatTimer } from '../shared/date';
import { craftedBreakLines } from '../shared/breakLines';
import { elapsedMs } from '../shared/timer';
import { Logo } from './ui';

export function FocusOverlay() {
  const open = useApp((s) => s.focusOverlay);
  if (!open) return null;
  return <FocusOverlayInner />;
}

function FocusOverlayInner() {
  const { timer, seconds, progress, now } = useDisplayTimer();
  const timerSettings = useApp((s) => s.settings.timer);
  const focusStats = useApp((s) => s.focusStats);
  const tasks = useApp((s) => s.tasks);
  const sound = useApp((s) => s.settings.sound);
  const updateSetting = useApp((s) => s.updateSetting);
  const timerStart = useApp((s) => s.timerStart);
  const timerPause = useApp((s) => s.timerPause);
  const timerResume = useApp((s) => s.timerResume);
  const timerReset = useApp((s) => s.timerReset);
  const timerSkip = useApp((s) => s.timerSkip);
  const setFocusOverlay = useApp((s) => s.setFocusOverlay);
  const setModal = useApp((s) => s.setModal);

  const gradId = useId().replace(/:/g, '');
  const isBreak = timer.phase !== 'focus';
  const isFlow = timer.phase === 'focus' && timer.mode === 'flowtime';
  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const idle = timer.status === 'idle';
  const linkedTask = timer.taskId != null ? tasks.find((t) => t.id === timer.taskId) ?? null : null;
  const elapsedSec = Math.floor(elapsedMs(timer, now) / 1000);
  const canFinishFlow = isFlow && !idle && elapsedSec >= 1;
  const canReset = !(idle && timer.phase === 'focus');
  const canSkip = !idle;

  const radius = 118;
  const circumference = 2 * Math.PI * radius;
  const shown = isFlow ? Math.max(0.012, progress) : Math.max(0, Math.min(1, progress));
  const dashOffset = circumference * (1 - shown);

  const breakLine = useMemo(() => {
    const lines = craftedBreakLines(isBreak);
    return lines[Math.floor(Math.random() * lines.length)];
  }, [isBreak, timer.updatedAt]);

  const cycleGoal = Math.max(1, timerSettings.cyclesBeforeLong || 4);
  const cycleFilled = timer.cycleCount % cycleGoal;

  const primaryLabel = running
    ? 'Pause'
    : paused
      ? 'Resume'
      : timer.phase === 'focus'
        ? isFlow
          ? 'Start flow'
          : 'Begin focus'
        : 'Start break';

  const primary = () => {
    if (running) void timerPause();
    else if (paused) void timerResume();
    else void timerStart();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const state = useApp.getState();
      if (event.key === 'Escape' && state.modal == null && !state.paletteOpen) {
        event.preventDefault();
        state.setFocusOverlay(false);
        return;
      }
      if (typing || state.modal != null || state.paletteOpen) return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        primary();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.status, timer.phase, timer.mode]);

  const toggleAmbience = (id: 'rain' | 'forest' | 'campfire') => {
    const current = sound.volumes[id] ?? 0;
    getAmbientEngine().unlock();
    void updateSetting('sound', { volumes: { ...sound.volumes, [id]: current > 0.001 ? 0 : 0.4 } });
  };

  return (
    <div className="focus-overlay" role="dialog" aria-modal="true" aria-label="Focus Mode">
      <div className="focus-topbar">
        <span className="focus-brand">
          <Logo size={28} /> Nook
        </span>
        <div className="row">
          <span className="focus-mode-chip">
            <Sunrise size={12} /> Focus mode
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setFocusOverlay(false)}
            aria-label="Leave Focus Mode view"
            data-tip="Leave focus view (Esc)"
            data-tip-pos="bottom"
          >
            <Minimize2 />
          </button>
        </div>
      </div>

      <div className="focus-stage">
        <div className="focus-ring-wrap">
          <svg className="focus-ring" viewBox="0 0 260 260" aria-hidden="true">
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isBreak ? '#c9e2d0' : 'var(--accent-soft)'} />
                <stop offset="100%" stopColor={isBreak ? '#86b399' : 'var(--accent)'} />
              </linearGradient>
            </defs>
            <circle className="ring-track" cx="130" cy="130" r={radius} />
            <circle
              className="ring-progress"
              cx="130"
              cy="130"
              r={radius}
              stroke={`url(#${gradId})`}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="focus-ring-center">
            <span className="focus-phase">
              {idle && isBreak ? 'Break ready' : timer.phase === 'focus' ? 'Focus' : timer.phase === 'shortBreak' ? 'Short break' : 'Long break'}
            </span>
            <span className="focus-time">{formatTimer(seconds)}</span>
            <span className="focus-mode-label">
              {isFlow ? (
                <>
                  <Clock size={12} /> Flowtime — counting up
                </>
              ) : (
                <>
                  <Clock size={12} /> {timer.mode === 'flowtime' ? 'Flowtime' : 'Pomodoro'} · {timerSettings.focusMin} / {timerSettings.shortBreakMin} /{' '}
                  {timerSettings.longBreakMin} min
                </>
              )}
            </span>
          </div>
        </div>

        {linkedTask ? (
          <div className="focus-task">
            <Target /> <span className="truncate">{linkedTask.title}</span>
          </div>
        ) : isBreak ? (
          <div className="focus-break-msg">{breakLine}</div>
        ) : null}

        <div className="focus-controls">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void timerReset()}
            disabled={!canReset}
            aria-label="Reset timer"
            data-tip="Reset"
          >
            <RotateCcw />
          </button>
          <button type="button" className="btn btn-primary" onClick={primary}>
            {running ? <Pause /> : <Play />}
            {primaryLabel}
          </button>
          {isFlow && isBreak === false ? (
            <button
              type="button"
              className="icon-btn"
              onClick={() => void timerReset('completed')}
              disabled={!canFinishFlow}
              aria-label="Finish flow session"
              data-tip="Finish & log session"
            >
              <Check />
            </button>
          ) : (
            <button
              type="button"
              className="icon-btn"
              onClick={() => void timerSkip()}
              disabled={!canSkip}
              aria-label={isBreak ? 'Skip break' : 'Skip focus session'}
              data-tip={isBreak ? 'Skip break' : 'Skip (logs partial)'}
            >
              <SkipForward />
            </button>
          )}
        </div>

        {(timer.mode === 'pomodoro' || isBreak) && (
          <div className="focus-cycles">
            {Array.from({ length: cycleGoal }).map((_, i) => (
              <span key={i} className={`cycle-dot ${i < cycleFilled ? 'is-filled' : ''}`} />
            ))}
            <span style={{ marginLeft: 4 }}>
              Round {cycleFilled}/{cycleGoal}
            </span>
            <span style={{ opacity: 0.4 }}>·</span>
            <span className="row" style={{ gap: 4 }}>
              <Flame size={12} /> {formatMinutes(focusStats?.todaySeconds ?? 0)} today
            </span>
          </div>
        )}

        <div className="focus-ambience">
          <button
            type="button"
            className={`btn btn-sm ${(sound.volumes.rain ?? 0) > 0.001 ? 'is-on' : 'btn-ghost'}`}
            onClick={() => toggleAmbience('rain')}
            aria-pressed={(sound.volumes.rain ?? 0) > 0.001}
          >
            <CloudRain /> Rain
          </button>
          <button
            type="button"
            className={`btn btn-sm ${(sound.volumes.forest ?? 0) > 0.001 ? 'is-on' : 'btn-ghost'}`}
            onClick={() => toggleAmbience('forest')}
            aria-pressed={(sound.volumes.forest ?? 0) > 0.001}
          >
            <Trees /> Forest
          </button>
          <button
            type="button"
            className={`btn btn-sm ${(sound.volumes.campfire ?? 0) > 0.001 ? 'is-on' : 'btn-ghost'}`}
            onClick={() => toggleAmbience('campfire')}
            aria-pressed={(sound.volumes.campfire ?? 0) > 0.001}
          >
            <Flame /> Fire
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModal('sounds')} aria-label="Open sound mixer">
            <Volume2 /> Mixer
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModal('timerSettings')} aria-label="Timer settings">
            <Settings2 />
          </button>
        </div>
      </div>

      <div className="focus-hint">
        <span className="kbd">Space</span> start / pause · <span className="kbd">Esc</span> leave focus view · your timer keeps running in the background
      </div>
    </div>
  );
}
