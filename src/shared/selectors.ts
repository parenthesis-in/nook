import type { Countdown, DailyGoal, Note, Quote, Task, TaskList, WidgetId } from './types';
import { getDateKey, toLocalDateKey } from './date';

export function findSystemList(lists: TaskList[], name: 'Inbox' | 'Today' | 'Done'): TaskList | null {
  return lists.find((l) => l.is_system === 1 && l.name.toLowerCase() === name.toLowerCase()) ?? null;
}

export function sortTasks(a: Task, b: Task): number {
  return a.sort_order - b.sort_order || a.id - b.id;
}

/**
 * Resolves the tasks shown for a given list view.
 *  - Done: every completed task, newest first.
 *  - Today (system): incomplete tasks in Today, plus anything due today/overdue.
 *  - Inbox / custom: incomplete tasks belonging to that list.
 */
export function tasksForList(
  tasks: Task[],
  lists: TaskList[],
  listId: number,
  todayKey = toLocalDateKey(new Date()),
): Task[] {
  const list = lists.find((l) => l.id === listId);
  if (!list) return [];
  const systemName = list.is_system ? list.name.toLowerCase() : '';
  if (systemName === 'done') {
    return tasks
      .filter((t) => t.is_completed === 1)
      .sort((a, b) => (b.completed_at ?? 0) - (a.completed_at ?? 0) || b.id - a.id);
  }
  if (systemName === 'today') {
    const todayList = findSystemList(lists, 'Today');
    return tasks
      .filter((t) => {
        if (t.is_completed) return false;
        if (todayList && t.list_id === todayList.id) return true;
        return Boolean(t.due_date && t.due_date <= todayKey);
      })
      .sort(sortTasks);
  }
  return tasks
    .filter((t) => t.is_completed === 0 && t.list_id === listId)
    .sort(sortTasks);
}

/** Top-level uncompleted task for a list, used by "Top task in center". */
export function topTaskForList(
  tasks: Task[],
  lists: TaskList[],
  listId: number,
  todayKey = toLocalDateKey(new Date()),
): Task | null {
  const visible = tasksForList(tasks, lists, listId, todayKey).filter((t) => t.parent_task_id == null);
  return visible[0] ?? null;
}

/** Resolves the active list id, falling back to Today when needed. */
export function resolveActiveListId(lists: TaskList[], requested: number | null | undefined): number {
  const today = findSystemList(lists, 'Today');
  const done = findSystemList(lists, 'Done');
  const found = lists.find((l) => l.id === requested);
  if (found && (!done || found.id !== done.id)) return found.id;
  return today?.id ?? lists[0]?.id ?? 0;
}

export interface GoalSyncResult {
  goal: DailyGoal | null;
  /** Operation needed to make SQLite match. */
  action: 'none' | 'upsert' | 'delete';
  payload?: { dateKey: string; title: string; linkedTaskId: number | null };
}

/**
 * Pure calculation of today's focus goal given current data. Used both after
 * hydration and after task mutations so rollover behaves identically.
 */
export function computeGoalSync(args: {
  settings: { profile: { rolloverHour: number }; focusGoal: { pullTopTask: boolean; activeListId: number | null } };
  lists: TaskList[];
  tasks: Task[];
  currentGoal: DailyGoal | null;
  now?: number;
}): GoalSyncResult {
  const now = args.now ?? Date.now();
  const dateKey = getDateKey(now, args.settings.profile.rolloverHour ?? 0);
  const current = args.currentGoal && args.currentGoal.date_key === dateKey ? args.currentGoal : null;

  if (!args.settings.focusGoal.pullTopTask) {
    // Manual mode: a stale-day goal simply stops being today's goal; SQLite keeps it as history.
    return { goal: current, action: 'none' };
  }

  const listId = resolveActiveListId(args.lists, args.settings.focusGoal.activeListId);
  const top = topTaskForList(args.tasks, args.lists, listId, toLocalDateKey(new Date(now)));

  if (!top) {
    // No uncompleted tasks left: clear today's auto goal so the prompt resets.
    if (current) return { goal: null, action: 'delete' };
    return { goal: null, action: 'none' };
  }

  if (
    current &&
    current.linked_task_id === top.id &&
    current.title === top.title &&
    current.is_completed === 0
  ) {
    return { goal: current, action: 'none' };
  }

  const goal: DailyGoal = {
    id: current?.id ?? 0,
    date_key: dateKey,
    title: top.title,
    is_completed: 0,
    linked_task_id: top.id,
    completed_at: null,
    created_at: current?.created_at ?? now,
  };
  return {
    goal,
    action: 'upsert',
    payload: { dateKey, title: top.title, linkedTaskId: top.id },
  };
}

export function pinnedCountdowns(countdowns: Countdown[]): Countdown[] {
  return countdowns.filter((c) => c.is_pinned === 1).sort((a, b) => a.target_at - b.target_at);
}

export function sortedNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.is_pinned - a.is_pinned || b.updated_at - a.updated_at || b.id - a.id);
}

export function pickQuote(quotes: Quote[], type: 'quote' | 'mantra', preferredId: number | null): Quote | null {
  const pool = quotes.filter((q) => q.type === type);
  if (!pool.length) return null;
  const preferred = preferredId != null ? pool.find((q) => q.id === preferredId) : null;
  return preferred ?? pool[Math.floor(Math.random() * pool.length)] ?? null;
}

export function pickNextInPool(pool: Quote[], currentId: number | null): Quote | null {
  if (!pool.length) return null;
  if (pool.length === 1) return pool[0];
  const candidates = pool.filter((q) => q.id !== currentId);
  return candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
}

export function widgetOrder<T extends { visible: boolean; rail: 'left' | 'right'; order: number }>(
  widgets: Record<WidgetId, T>,
  rail: 'left' | 'right',
  id: WidgetId,
): { visible: boolean; rail: 'left' | 'right'; order: number } {
  return widgets[id] ?? { visible: false, rail, order: 99 };
}

export function sumFocus(secondsByDay: Map<string, number>, fromKey: string): number {
  let total = 0;
  for (const [key, val] of secondsByDay) if (key >= fromKey) total += val;
  return total;
}
