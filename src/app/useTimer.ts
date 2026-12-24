import { useApp } from './store';
import { useNow } from './hooks';
import { displaySeconds, timerProgress } from '../shared/timer';
import type { TimerState } from '../shared/types';

export interface TimerTick {
  timer: TimerState;
  seconds: number;
  progress: number;
  now: number;
}

/** Live-updating timer view state derived from the shared pure timer engine. */
export function useTimerTick(intervalMs = 250): TimerTick | null {
  const timer = useApp((s) => s.timer);
  const now = useNow(intervalMs);
  if (!timer) return null;
  return {
    timer,
    seconds: displaySeconds(timer, now),
    progress: timerProgress(timer, now),
    now,
  };
}
