import type { FocusSession, TimerPhase, TimerSettings, TimerState } from './types';

export const TIMER_STORAGE_KEY = 'nook_timer';
export const TIMER_PAUSE_KEY = 'nook_block_pause_until';

export type TimerConfig = Pick<
  TimerSettings,
  | 'mode'
  | 'focusMin'
  | 'shortBreakMin'
  | 'longBreakMin'
  | 'cyclesBeforeLong'
  | 'autoStartBreaks'
  | 'autoStartFocus'
>;

export interface TimerSessionEvent {
  kind: 'session';
  mode: 'pomodoro' | 'flowtime';
  plannedSeconds: number;
  actualSeconds: number;
  status: 'completed' | 'aborted';
  taskId: number | null;
  startedAt: number;
  endedAt: number;
}

export interface TimerNotifyEvent {
  kind: 'notify';
  reason: 'focusComplete' | 'breakOver';
  title: string;
  message: string;
}

export interface TimerChimeEvent {
  kind: 'chime';
  chime: 'complete' | 'break' | 'breakOver';
}

export type TimerEvent = TimerSessionEvent | TimerNotifyEvent | TimerChimeEvent;

export function phaseDurationSec(phase: TimerPhase, config: TimerConfig): number {
  if (phase === 'focus') return config.mode === 'flowtime' ? 0 : Math.max(1, Math.round(config.focusMin * 60));
  if (phase === 'shortBreak') return Math.max(1, Math.round(config.shortBreakMin * 60));
  return Math.max(1, Math.round(config.longBreakMin * 60));
}

export function createIdleTimer(config: TimerConfig, phase: TimerPhase = 'focus', now = Date.now()): TimerState {
  const durationSec = phaseDurationSec(phase, config);
  return {
    status: 'idle',
    phase,
    mode: phase === 'focus' ? config.mode : 'pomodoro',
    durationSec,
    endsAt: null,
    startedAt: null,
    elapsedBeforePauseMs: 0,
    cycleCount: 0,
    sessionStartedAt: null,
    taskId: null,
    updatedAt: now,
  };
}

/** Normalizes a persisted state against current config (e.g. after duration edits). */
export function reconcileIdleTimer(state: TimerState, config: TimerConfig): TimerState {
  if (state.status !== 'idle') return state;
  const durationSec = phaseDurationSec(state.phase, config);
  const mode = state.phase === 'focus' ? config.mode : 'pomodoro';
  if (durationSec === state.durationSec && mode === state.mode) return state;
  return { ...state, durationSec, mode, elapsedBeforePauseMs: 0 };
}

export function startPhase(
  state: TimerState,
  config: TimerConfig,
  phase: TimerPhase,
  now: number,
  taskId?: number | null,
): TimerState {
  const durationSec = phaseDurationSec(phase, config);
  const isFlowtime = phase === 'focus' && config.mode === 'flowtime';
  const mode = phase === 'focus' ? config.mode : 'pomodoro';
  const cycleCount = phase === 'focus' ? state.cycleCount : state.cycleCount;
  return {
    ...state,
    status: 'running',
    phase,
    mode,
    durationSec,
    endsAt: isFlowtime ? null : now + durationSec * 1000,
    startedAt: now,
    elapsedBeforePauseMs: 0,
    cycleCount,
    sessionStartedAt: phase === 'focus' ? now : null,
    taskId: taskId !== undefined ? taskId : state.taskId,
    updatedAt: now,
  };
}

export function pauseTimer(state: TimerState, now: number): TimerState {
  if (state.status !== 'running') return state;
  const elapsed = state.elapsedBeforePauseMs + Math.max(0, now - (state.startedAt ?? now));
  return {
    ...state,
    status: 'paused',
    elapsedBeforePauseMs: elapsed,
    startedAt: null,
    endsAt: null,
    updatedAt: now,
  };
}

export function resumeTimer(state: TimerState, now: number): TimerState {
  if (state.status !== 'paused') return state;
  const isFlowtime = state.phase === 'focus' && state.mode === 'flowtime';
  const remainingMs = Math.max(0, state.durationSec * 1000 - state.elapsedBeforePauseMs);
  return {
    ...state,
    status: 'running',
    startedAt: now,
    endsAt: isFlowtime ? null : now + remainingMs,
    updatedAt: now,
  };
}

export function elapsedMs(state: TimerState, now: number): number {
  if (state.status === 'running' && state.startedAt != null) {
    return state.elapsedBeforePauseMs + Math.max(0, now - state.startedAt);
  }
  return state.elapsedBeforePauseMs;
}

export function isFlowtimeFocus(state: TimerState): boolean {
  return state.phase === 'focus' && state.mode === 'flowtime';
}

/** Seconds shown on the timer: counts down for Pomodoro, counts up for Flowtime. */
export function displaySeconds(state: TimerState, now: number): number {
  if (isFlowtimeFocus(state)) return Math.floor(elapsedMs(state, now) / 1000);
  const elapsed = elapsedMs(state, now);
  const remaining = state.durationSec * 1000 - elapsed;
  if (state.status === 'idle') return state.durationSec;
  return Math.max(0, Math.ceil(remaining / 1000));
}

/** 0..1 progress around the ring. */
export function timerProgress(state: TimerState, now: number): number {
  if (isFlowtimeFocus(state)) {
    const mins = elapsedMs(state, now) / 60000;
    return (mins % 1 + 1) % 1;
  }
  if (state.status === 'idle') return 0;
  const elapsed = elapsedMs(state, now);
  return Math.max(0, Math.min(1, elapsed / Math.max(1, state.durationSec * 1000)));
}

export function resetToFocus(state: TimerState, config: TimerConfig, now: number): TimerState {
  const safeCycle =
    config.cyclesBeforeLong > 0 && state.cycleCount >= config.cyclesBeforeLong ? 0 : state.cycleCount;
  return {
    ...state,
    status: 'idle',
    phase: 'focus',
    mode: config.mode,
    durationSec: phaseDurationSec('focus', config),
    endsAt: null,
    startedAt: null,
    elapsedBeforePauseMs: 0,
    cycleCount: safeCycle,
    sessionStartedAt: null,
    updatedAt: now,
  };
}

/** Builds a focus_session row when a focus session is stopped early or saved. */
export function buildStoppedSession(
  state: TimerState,
  status: 'completed' | 'aborted',
  now: number,
): TimerSessionEvent | null {
  if (state.phase !== 'focus' || !state.sessionStartedAt) return null;
  const actual = Math.floor(elapsedMs(state, now) / 1000);
  if (actual < 1) return null;
  return {
    kind: 'session',
    mode: state.mode,
    plannedSeconds: state.durationSec,
    actualSeconds: actual,
    status,
    taskId: state.taskId,
    startedAt: state.sessionStartedAt,
    endedAt: now,
  };
}

/** Advances a phase that has reached its deadline. Flowtime never auto-completes. */
export function completeIfDue(
  state: TimerState,
  config: TimerConfig,
  now: number,
): { state: TimerState; events: TimerEvent[]; completed: boolean } {
  if (
    state.status !== 'running' ||
    state.endsAt == null ||
    isFlowtimeFocus(state) ||
    now + 100 < state.endsAt
  ) {
    return { state, events: [], completed: false };
  }

  const events: TimerEvent[] = [];
  const endedAt = state.endsAt;

  if (state.phase === 'focus') {
    const startedAt = state.sessionStartedAt ?? endedAt - state.durationSec * 1000;
    events.push({
      kind: 'session',
      mode: 'pomodoro',
      plannedSeconds: state.durationSec,
      actualSeconds: state.durationSec,
      status: 'completed',
      taskId: state.taskId,
      startedAt,
      endedAt,
    });
    const nextCycle = state.cycleCount + 1;
    const isLong =
      config.cyclesBeforeLong > 0 && nextCycle % Math.max(1, config.cyclesBeforeLong) === 0;
    const nextPhase: TimerPhase = isLong ? 'longBreak' : 'shortBreak';
    const nextDuration = phaseDurationSec(nextPhase, config);
    const autoStart = config.autoStartBreaks;
    events.push({
      kind: 'notify',
      reason: 'focusComplete',
      title: 'Focus complete',
      message: isLong
        ? `Beautiful work. Take a long break — ${config.longBreakMin} min.`
        : `Beautiful work. Take a short break — ${config.shortBreakMin} min.`,
    });
    events.push({ kind: 'chime', chime: 'complete' });
    return {
      completed: true,
      events,
      state: {
        ...state,
        status: autoStart ? 'running' : 'idle',
        phase: nextPhase,
        mode: 'pomodoro',
        durationSec: nextDuration,
        endsAt: autoStart ? now + nextDuration * 1000 : null,
        startedAt: autoStart ? now : null,
        elapsedBeforePauseMs: 0,
        cycleCount: nextCycle,
        sessionStartedAt: null,
        updatedAt: now,
      },
    };
  }

  // A break finished: arm (or start) the next focus session.
  const nextDuration = phaseDurationSec('focus', config);
  const nextMode = config.mode;
  const autoStart = config.autoStartFocus && nextMode === 'pomodoro';
  const nextCycle = state.phase === 'longBreak' ? 0 : state.cycleCount;
  events.push({
    kind: 'notify',
    reason: 'breakOver',
    title: 'Break is over',
    message: nextMode === 'flowtime' ? 'Ready for a flow session whenever you are.' : 'Ready when you are. Your next focus is waiting.',
  });
  events.push({ kind: 'chime', chime: 'breakOver' });
  return {
    completed: true,
    events,
    state: {
      ...state,
      status: autoStart ? 'running' : 'idle',
      phase: 'focus',
      mode: nextMode,
      durationSec: nextDuration,
      endsAt: autoStart ? now + nextDuration * 1000 : null,
      startedAt: autoStart ? now : null,
      elapsedBeforePauseMs: 0,
      cycleCount: nextCycle,
      sessionStartedAt: autoStart ? now : null,
      updatedAt: now,
    },
  };
}

export function sessionEventToRow(event: TimerSessionEvent) {
  return [event.mode, event.plannedSeconds, event.actualSeconds, event.status, event.taskId, event.startedAt, event.endedAt];
}

export type { FocusSession };
