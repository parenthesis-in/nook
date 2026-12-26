import { describe, expect, it } from 'vitest';
import {
  buildStoppedSession,
  completeIfDue,
  createIdleTimer,
  displaySeconds,
  elapsedMs,
  isFlowtimeFocus,
  pauseTimer,
  phaseDurationSec,
  reconcileIdleTimer,
  resetToFocus,
  resumeTimer,
  sessionEventToRow,
  startPhase,
  timerProgress,
  type TimerConfig,
} from './timer';

const T0 = 1_800_000_000_000;

function makeConfig(overrides: Partial<TimerConfig> = {}): TimerConfig {
  return {
    mode: 'pomodoro',
    focusMin: 25,
    shortBreakMin: 5,
    longBreakMin: 15,
    cyclesBeforeLong: 4,
    autoStartBreaks: false,
    autoStartFocus: false,
    ...overrides,
  };
}

describe('timer durations & idle state', () => {
  it('computes phase durations for Pomodoro and Flowtime', () => {
    const pomodoro = makeConfig();
    expect(phaseDurationSec('focus', pomodoro)).toBe(1500);
    expect(phaseDurationSec('shortBreak', pomodoro)).toBe(300);
    expect(phaseDurationSec('longBreak', pomodoro)).toBe(900);

    const flow = makeConfig({ mode: 'flowtime' });
    expect(phaseDurationSec('focus', flow)).toBe(0);
    expect(phaseDurationSec('shortBreak', flow)).toBe(300);
  });

  it('clamps tiny/zero durations to at least one second', () => {
    const tiny = makeConfig({ focusMin: 0, shortBreakMin: 0, longBreakMin: 0 });
    expect(phaseDurationSec('focus', tiny)).toBe(1);
    expect(phaseDurationSec('shortBreak', tiny)).toBe(1);
    expect(phaseDurationSec('longBreak', tiny)).toBe(1);
  });

  it('creates idle timers with the right phase and mode', () => {
    const focus = createIdleTimer(makeConfig(), 'focus', T0);
    expect(focus).toMatchObject({
      status: 'idle',
      phase: 'focus',
      mode: 'pomodoro',
      durationSec: 1500,
      endsAt: null,
      startedAt: null,
      elapsedBeforePauseMs: 0,
    });

    const flow = createIdleTimer(makeConfig({ mode: 'flowtime' }), 'focus', T0);
    expect(flow.mode).toBe('flowtime');
    expect(flow.durationSec).toBe(0);

    const breakTimer = createIdleTimer(makeConfig({ mode: 'flowtime' }), 'shortBreak', T0);
    expect(breakTimer.phase).toBe('shortBreak');
    expect(breakTimer.mode).toBe('pomodoro');
    expect(breakTimer.durationSec).toBe(300);
  });

  it('reconciles idle timers after a config change, but never running timers', () => {
    const config = makeConfig();
    const idle = createIdleTimer(config, 'focus', T0);
    expect(reconcileIdleTimer(idle, config)).toBe(idle);

    const changed = reconcileIdleTimer(idle, makeConfig({ focusMin: 50 }));
    expect(changed.durationSec).toBe(3000);
    expect(changed.elapsedBeforePauseMs).toBe(0);

    const running = startPhase(idle, config, 'focus', T0);
    expect(reconcileIdleTimer(running, makeConfig({ focusMin: 50 }))).toBe(running);
  });
});

describe('start, pause, resume', () => {
  it('starts a Pomodoro focus block with an alarm deadline', () => {
    const config = makeConfig();
    const idle = createIdleTimer(config, 'focus', T0);
    const running = startPhase(idle, config, 'focus', T0, 42);
    expect(running.status).toBe('running');
    expect(running.startedAt).toBe(T0);
    expect(running.endsAt).toBe(T0 + 1500 * 1000);
    expect(running.sessionStartedAt).toBe(T0);
    expect(running.taskId).toBe(42);
    expect(running.elapsedBeforePauseMs).toBe(0);
  });

  it('starts Flowtime without an alarm deadline', () => {
    const config = makeConfig({ mode: 'flowtime' });
    const idle = createIdleTimer(config, 'focus', T0);
    const running = startPhase(idle, config, 'focus', T0);
    expect(isFlowtimeFocus(running)).toBe(true);
    expect(running.endsAt).toBeNull();
    expect(running.durationSec).toBe(0);
  });

  it('pauses and resumes a Pomodoro timer preserving elapsed time', () => {
    const config = makeConfig();
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const paused = pauseTimer(running, T0 + 10_000);
    expect(paused.status).toBe('paused');
    expect(paused.elapsedBeforePauseMs).toBe(10_000);
    expect(paused.startedAt).toBeNull();
    expect(paused.endsAt).toBeNull();

    // Time while paused must not count.
    expect(elapsedMs(paused, T0 + 40_000)).toBe(10_000);

    const resumed = resumeTimer(paused, T0 + 30_000);
    expect(resumed.status).toBe('running');
    expect(resumed.startedAt).toBe(T0 + 30_000);
    expect(resumed.endsAt).toBe(T0 + 30_000 + (1500 * 1000 - 10_000));
    expect(elapsedMs(resumed, T0 + 35_000)).toBe(15_000);
  });

  it('resumes Flowtime without a deadline', () => {
    const config = makeConfig({ mode: 'flowtime' });
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const paused = pauseTimer(running, T0 + 5_000);
    const resumed = resumeTimer(paused, T0 + 20_000);
    expect(resumed.endsAt).toBeNull();
    expect(resumed.startedAt).toBe(T0 + 20_000);
  });

  it('ignores pause/resume on the wrong state', () => {
    const config = makeConfig();
    const idle = createIdleTimer(config, 'focus', T0);
    expect(pauseTimer(idle, T0 + 1000)).toBe(idle);
    expect(resumeTimer(idle, T0 + 1000)).toBe(idle);
  });
});

describe('display & progress', () => {
  it('counts down for Pomodoro and clamps at zero', () => {
    const config = makeConfig({ focusMin: 1 });
    const idle = createIdleTimer(config, 'focus', T0);
    expect(displaySeconds(idle, T0)).toBe(60);
    const running = startPhase(idle, config, 'focus', T0);
    expect(displaySeconds(running, T0 + 200)).toBe(60);
    expect(displaySeconds(running, T0 + 1_200)).toBe(59);
    expect(displaySeconds(running, T0 + 120_000)).toBe(0);
  });

  it('counts up for Flowtime even while paused', () => {
    const config = makeConfig({ mode: 'flowtime' });
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    expect(displaySeconds(running, T0 + 2_700)).toBe(2);
    const paused = pauseTimer(running, T0 + 2_700);
    expect(displaySeconds(paused, T0 + 60_000)).toBe(2);
  });

  it('reports ring progress 0..1 for Pomodoro and minute wrap for Flowtime', () => {
    const config = makeConfig({ focusMin: 10 });
    const idle = createIdleTimer(config, 'focus', T0);
    expect(timerProgress(idle, T0)).toBe(0);
    const running = startPhase(idle, config, 'focus', T0);
    expect(timerProgress(running, T0 + 300_000)).toBeCloseTo(0.5, 5);
    expect(timerProgress(running, T0 + 900_000)).toBe(1);

    const flowConfig = makeConfig({ mode: 'flowtime' });
    const flow = startPhase(createIdleTimer(flowConfig, 'focus', T0), flowConfig, 'focus', T0);
    expect(timerProgress(flow, T0 + 90_000)).toBeCloseTo(0.5, 5);
    expect(timerProgress(flow, T0 + 60_000)).toBe(0);
  });
});

describe('completeIfDue', () => {
  it('does not complete before the deadline or for Flowtime', () => {
    const config = makeConfig();
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const early = completeIfDue(running, config, running.endsAt! - 500);
    expect(early.completed).toBe(false);
    expect(early.events).toEqual([]);
    expect(early.state).toBe(running);

    const flowConfig = makeConfig({ mode: 'flowtime' });
    const flow = startPhase(createIdleTimer(flowConfig, 'focus', T0), flowConfig, 'focus', T0);
    expect(completeIfDue(flow, flowConfig, T0 + 3_600_000).completed).toBe(false);
  });

  it('completes a due Pomodoro focus block and arms a short break', () => {
    const config = makeConfig();
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0, 7);
    const now = running.endsAt! + 50; // tolerance window accepts "now + 100 >= endsAt"
    const result = completeIfDue(running, config, now);
    expect(result.completed).toBe(true);
    expect(result.events.map((e) => e.kind)).toEqual(['session', 'notify', 'chime']);
    expect(result.events[0]).toMatchObject({
      kind: 'session',
      mode: 'pomodoro',
      plannedSeconds: 1500,
      actualSeconds: 1500,
      status: 'completed',
      taskId: 7,
      startedAt: T0,
      endedAt: running.endsAt,
    });
    expect(result.events[1]).toMatchObject({ kind: 'notify', reason: 'focusComplete' });
    expect(result.events[2]).toMatchObject({ kind: 'chime', chime: 'complete' });

    expect(result.state).toMatchObject({
      status: 'idle',
      phase: 'shortBreak',
      mode: 'pomodoro',
      durationSec: 300,
      endsAt: null,
      startedAt: null,
      cycleCount: 1,
      sessionStartedAt: null,
    });
  });

  it('uses a long break every cyclesBeforeLong focus blocks', () => {
    const config = makeConfig({ cyclesBeforeLong: 4 });
    const base = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const running = { ...base, cycleCount: 3 };
    const result = completeIfDue(running, config, base.endsAt!);
    expect(result.state.phase).toBe('longBreak');
    expect(result.state.durationSec).toBe(900);
    expect(result.state.cycleCount).toBe(4);
    expect(result.events[1]).toMatchObject({ message: expect.stringContaining('long break') });
  });

  it('starts breaks automatically when autoStartBreaks is enabled', () => {
    const config = makeConfig({ autoStartBreaks: true });
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const now = running.endsAt! + 500;
    const result = completeIfDue(running, config, now);
    expect(result.state.status).toBe('running');
    expect(result.state.phase).toBe('shortBreak');
    expect(result.state.startedAt).toBe(now);
    expect(result.state.endsAt).toBe(now + 300 * 1000);
  });

  it('completes a break and returns to focus (idle or auto-started)', () => {
    const config = makeConfig();
    const focus = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    const breakRunning = {
      ...focus,
      status: 'running' as const,
      phase: 'shortBreak' as const,
      durationSec: 300,
      startedAt: T0,
      endsAt: T0 + 300_000,
      cycleCount: 1,
      sessionStartedAt: null,
    };
    const result = completeIfDue(breakRunning, config, T0 + 300_000);
    expect(result.completed).toBe(true);
    expect(result.events.map((e) => e.kind)).toEqual(['notify', 'chime']);
    expect(result.events[0]).toMatchObject({ reason: 'breakOver' });
    expect(result.events[1]).toMatchObject({ chime: 'breakOver' });
    expect(result.state).toMatchObject({
      status: 'idle',
      phase: 'focus',
      mode: 'pomodoro',
      durationSec: 1500,
      endsAt: null,
      cycleCount: 1,
      sessionStartedAt: null,
    });

    const auto = completeIfDue(breakRunning, makeConfig({ autoStartFocus: true }), T0 + 300_000);
    expect(auto.state.status).toBe('running');
    expect(auto.state.phase).toBe('focus');
    expect(auto.state.endsAt).toBe(T0 + 300_000 + 1500 * 1000);
    expect(auto.state.sessionStartedAt).toBe(T0 + 300_000);
  });

  it('resets the cycle counter after a long break and handles Flowtime mode after a break', () => {
    const config = makeConfig({ mode: 'flowtime', autoStartFocus: true });
    const breakRunning = {
      ...createIdleTimer(config, 'focus', T0),
      status: 'running' as const,
      phase: 'longBreak' as const,
      durationSec: 900,
      startedAt: T0,
      endsAt: T0 + 900_000,
      cycleCount: 4,
    };
    const result = completeIfDue(breakRunning, config, T0 + 900_000);
    expect(result.state.phase).toBe('focus');
    expect(result.state.mode).toBe('flowtime');
    expect(result.state.durationSec).toBe(0);
    expect(result.state.status).toBe('idle');
    expect(result.state.cycleCount).toBe(0);
  });
});

describe('stopping & resetting sessions', () => {
  it('builds a stopped focus session row for completed or aborted sessions', () => {
    const config = makeConfig({ mode: 'flowtime' });
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0, 3);
    const stopped = buildStoppedSession(running, 'completed', T0 + 12_900);
    expect(stopped).toMatchObject({
      kind: 'session',
      mode: 'flowtime',
      plannedSeconds: 0,
      actualSeconds: 12,
      status: 'completed',
      taskId: 3,
      startedAt: T0,
      endedAt: T0 + 12_900,
    });
    expect(sessionEventToRow(stopped!)).toEqual(['flowtime', 0, 12, 'completed', 3, T0, T0 + 12_900]);
  });

  it('does not log sub-second or non-focus sessions', () => {
    const config = makeConfig();
    const running = startPhase(createIdleTimer(config, 'focus', T0), config, 'focus', T0);
    expect(buildStoppedSession(running, 'completed', T0 + 500)).toBeNull();
    expect(buildStoppedSession({ ...running, phase: 'shortBreak' }, 'completed', T0 + 5000)).toBeNull();
    expect(buildStoppedSession({ ...running, sessionStartedAt: null }, 'aborted', T0 + 5000)).toBeNull();
  });

  it('resets to focus and clears cycle count once the long-break threshold is reached', () => {
    const config = makeConfig({ cyclesBeforeLong: 4 });
    const base = createIdleTimer(config, 'focus', T0);
    const below = resetToFocus({ ...startPhase(base, config, 'shortBreak', T0), cycleCount: 2 }, config, T0 + 5000);
    expect(below.cycleCount).toBe(2);
    expect(below.status).toBe('idle');
    expect(below.phase).toBe('focus');
    expect(below.elapsedBeforePauseMs).toBe(0);
    expect(below.sessionStartedAt).toBeNull();

    const full = resetToFocus({ ...startPhase(base, config, 'longBreak', T0), cycleCount: 4 }, config, T0 + 5000);
    expect(full.cycleCount).toBe(0);
    expect(full.durationSec).toBe(1500);
  });
});
