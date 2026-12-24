/**
 * Tiny typed event bus for cross-component UI intents (e.g. "open the task
 * board with this task selected") without bloating the global store.
 */

const listeners = new Map<string, Set<(detail: any) => void>>();

export function emitUi(event: string, detail?: unknown): void {
  const set = listeners.get(event);
  if (!set) return;
  for (const fn of [...set]) {
    try {
      fn(detail);
    } catch (err) {
      console.warn('[nook] ui listener failed', event, err);
    }
  }
}

export function onUi<T = unknown>(event: string, handler: (detail: T) => void): () => void {
  let set = listeners.get(event);
  if (!set) {
    set = new Set();
    listeners.set(event, set);
  }
  set.add(handler as (detail: any) => void);
  return () => {
    set?.delete(handler as (detail: any) => void);
  };
}

export const UI_EVENTS = {
  editTask: 'nook:edit-task',
  openNote: 'nook:open-note',
  openStash: 'nook:open-stash',
  focusPalette: 'nook:focus-palette',
} as const;
