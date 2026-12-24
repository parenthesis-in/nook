import type { StateCreator } from 'zustand';
import { LIST_COLORS } from '../../shared/defaults';
import { getDateKey, nextRecurrenceDate, toLocalDateKey } from '../../shared/date';
import { findSystemList, resolveActiveListId } from '../../shared/selectors';
import type { DailyGoal, Task, TaskList } from '../../shared/types';
import { db } from '../rpc';
import { notifySync, persistNow, schedulePersist } from './helpers';
import type { AppStore, TasksSlice } from './types';

function maxSortOrder(tasks: Task[], listId: number): number {
  let max = -1;
  for (const t of tasks) {
    if (t.list_id === listId && t.sort_order > max) max = t.sort_order;
  }
  return max;
}

function collectDescendants(tasks: Task[], rootId: number): Task[] {
  const out: Task[] = [];
  const queue = [rootId];
  while (queue.length) {
    const pid = queue.shift()!;
    for (const t of tasks) {
      if (t.parent_task_id === pid) {
        out.push(t);
        queue.push(t.id);
      }
    }
  }
  return out;
}

export const createTasksSlice: StateCreator<AppStore, [], [], TasksSlice> = (set, get) => ({
  addList: async (name, color) => {
    const clean = name.trim();
    if (!clean) return null;
    const now = Date.now();
    const lists = get().lists;
    const sort = Math.max(-1, ...lists.map((l) => l.sort_order)) + 1;
    const finalColor = color ?? LIST_COLORS[lists.length % LIST_COLORS.length];
    try {
      const res = await db.run(
        'INSERT INTO task_lists (name, color, is_system, sort_order, created_at) VALUES (?, ?, 0, ?, ?)',
        [clean, finalColor, sort, now],
      );
      const list: TaskList = {
        id: res.lastInsertRowid,
        name: clean,
        color: finalColor,
        is_system: 0,
        sort_order: sort,
        created_at: now,
      };
      set({ lists: [...lists, list] });
      persistNow(get);
      notifySync('lists');
      return list;
    } catch (err: any) {
      get().toast(String(err?.message ?? err), 'danger');
      return null;
    }
  },

  updateList: async (id, patch) => {
    const list = get().lists.find((l) => l.id === id);
    if (!list) return;
    const next: Partial<TaskList> = {};
    if (patch.color !== undefined && patch.color !== list.color) next.color = patch.color;
    if (patch.name !== undefined) {
      const clean = patch.name.trim();
      if (clean && clean !== list.name) {
        if (list.is_system) {
          get().toast('System list names are fixed.', 'danger');
        } else {
          next.name = clean;
        }
      }
    }
    if (!Object.keys(next).length) return;
    set({ lists: get().lists.map((l) => (l.id === id ? { ...l, ...next } : l)) });
    const cols = Object.keys(next);
    const params = cols.map((c) => (next as any)[c]);
    await db.run(`UPDATE task_lists SET ${cols.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`, [...params, id]);
    persistNow(get);
    notifySync('lists');
  },

  deleteList: async (id) => {
    const { lists, tasks } = get();
    const list = lists.find((l) => l.id === id);
    if (!list) return;
    if (list.is_system) {
      get().toast('System lists cannot be deleted.', 'danger');
      return;
    }
    const inbox = findSystemList(lists, 'Inbox');
    const targetId = inbox?.id ?? findSystemList(lists, 'Today')?.id ?? lists[0]?.id;
    if (targetId == null || targetId === id) return;
    await db.batch([
      { sql: 'UPDATE tasks SET list_id = ? WHERE list_id = ?', params: [targetId, id] },
      { sql: 'DELETE FROM task_lists WHERE id = ?', params: [id] },
    ]);
    set({
      lists: lists.filter((l) => l.id !== id),
      tasks: tasks.map((t) => (t.list_id === id ? { ...t, list_id: targetId } : t)),
    });
    if (get().settings.focusGoal.activeListId === id) {
      await get().updateSetting('focusGoal', { activeListId: targetId });
    } else {
      await get().ensureGoal();
    }
    persistNow(get);
    notifySync('lists');
    get().toast(`${list.name} deleted. Its tasks moved to ${inbox?.name ?? 'another list'}.`);
  },

  addTask: async (input) => {
    const title = input.title.trim();
    if (!title) return null;
    const state = get();
    let listId: number;
    let parentId: number | null = input.parentTaskId ?? null;
    if (parentId != null) {
      const parent = state.tasks.find((t) => t.id === parentId);
      if (!parent) return null;
      listId = parent.list_id;
    } else {
      const fallback = resolveActiveListId(state.lists, state.settings.focusGoal.activeListId);
      listId = input.listId ?? fallback;
      if (!state.lists.some((l) => l.id === listId)) listId = fallback;
      if (!listId) {
        get().toast('No task list available.', 'danger');
        return null;
      }
    }
    const now = Date.now();
    const sort = maxSortOrder(state.tasks, listId) + 1;
    const priority = Math.max(0, Math.min(3, Math.round(input.priority ?? 0)));
    const due = input.dueDate ?? null;
    const recurrence = input.recurrenceRule ?? null;
    const notes = input.notes?.trim() ? input.notes.trim() : null;
    try {
      const res = await db.run(
        `INSERT INTO tasks (list_id, parent_task_id, title, notes, priority, due_date, recurrence_rule, is_completed, sort_order, created_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL)`,
        [listId, parentId, title, notes, priority, due, recurrence, sort, now],
      );
      const task: Task = {
        id: res.lastInsertRowid,
        list_id: listId,
        parent_task_id: parentId,
        title,
        notes,
        priority,
        due_date: due,
        recurrence_rule: recurrence,
        is_completed: 0,
        sort_order: sort,
        created_at: now,
        completed_at: null,
      };
      set({ tasks: [...get().tasks, task] });
      await get().ensureGoal();
      persistNow(get);
      notifySync('tasks');
      return task;
    } catch (err: any) {
      get().toast(String(err?.message ?? err), 'danger');
      return null;
    }
  },

  updateTask: async (id, patch) => {
    const state = get();
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const clean: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      const t = patch.title.trim();
      if (!t) return;
      if (t !== task.title) clean.title = t;
    }
    if (patch.notes !== undefined) {
      const n = patch.notes?.trim() ? patch.notes.trim() : null;
      if (n !== task.notes) clean.notes = n;
    }
    if (patch.priority !== undefined && patch.priority !== task.priority) {
      clean.priority = Math.max(0, Math.min(3, Math.round(patch.priority)));
    }
    if (patch.due_date !== undefined && patch.due_date !== task.due_date) clean.due_date = patch.due_date || null;
    if (patch.recurrence_rule !== undefined && patch.recurrence_rule !== task.recurrence_rule) {
      clean.recurrence_rule = patch.recurrence_rule || null;
    }
    if (patch.list_id !== undefined && patch.list_id !== task.list_id) {
      if (state.lists.some((l) => l.id === patch.list_id)) {
        clean.list_id = patch.list_id;
        if (patch.sort_order === undefined) clean.sort_order = maxSortOrder(state.tasks, patch.list_id) + 1;
      }
    }
    if (patch.parent_task_id !== undefined && patch.parent_task_id !== task.parent_task_id) {
      clean.parent_task_id = patch.parent_task_id;
    }
    if (patch.sort_order !== undefined && patch.sort_order !== task.sort_order) clean.sort_order = patch.sort_order;
    const keys = Object.keys(clean);
    if (!keys.length) return;
    const nextTask: Task = { ...task, ...(clean as Partial<Task>) };
    set({ tasks: state.tasks.map((t) => (t.id === id ? nextTask : t)) });
    await db.run(
      `UPDATE tasks SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`,
      [...keys.map((k) => (clean[k] === undefined ? null : clean[k])), id],
    );
    if (clean.title !== undefined || clean.list_id !== undefined || clean.sort_order !== undefined) {
      await get().ensureGoal();
    }
    persistNow(get);
    notifySync('tasks');
  },

  toggleTask: async (id) => {
    const state = get();
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const now = Date.now();
    const completing = task.is_completed === 0;
    const todayKey = toLocalDateKey(new Date(now));

    // Completing a parent completes its open subtasks too.
    const descendants = completing ? collectDescendants(state.tasks, id).filter((t) => t.is_completed === 0) : [];
    const toComplete = completing ? [task, ...descendants] : [task];
    const ids = new Set(toComplete.map((t) => t.id));

    const ops: { sql: string; params?: unknown[] }[] = [];
    for (const t of toComplete) {
      ops.push({
        sql: 'UPDATE tasks SET is_completed = ?, completed_at = ? WHERE id = ?',
        params: [completing ? 1 : 0, completing ? now : null, t.id],
      });
    }

    // Recurring tasks spawn their next occurrence when completed.
    let spawnIndex = -1;
    let nextDue: string | null = null;
    if (completing && task.recurrence_rule && task.parent_task_id == null) {
      const rule = task.recurrence_rule;
      nextDue = nextRecurrenceDate(task.due_date, rule);
      const sort = maxSortOrder(state.tasks, task.list_id) + 1;
      spawnIndex = ops.length;
      ops.push({
        sql: `INSERT INTO tasks (list_id, parent_task_id, title, notes, priority, due_date, recurrence_rule, is_completed, sort_order, created_at, completed_at)
              VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, NULL)`,
        params: [task.list_id, task.title, task.notes, task.priority, nextDue, rule, sort, now],
      });
    }

    // Keep today's focus goal in step with its linked task.
    const goal = state.goal;
    const goalLinked = goal && goal.linked_task_id != null && ids.has(goal.linked_task_id);
    if (goal && goalLinked) {
      const linkedTask = toComplete.find((t) => t.id === goal.linked_task_id)!;
      const goalCompleted = completing ? 1 : 0;
      ops.push({
        sql: 'UPDATE daily_goals SET is_completed = ?, completed_at = ? WHERE id = ?',
        params: [goalCompleted, completing ? now : null, goal.id],
      });
      void linkedTask;
    }

    let results: { changes: number; lastInsertRowid: number }[] = [];
    try {
      results = ops.length ? await db.batch(ops) : [];
    } catch (err: any) {
      get().toast(`Could not update task: ${String(err?.message ?? err)}`, 'danger');
      return;
    }

    let nextTasks = state.tasks.map((t) =>
      ids.has(t.id) ? { ...t, is_completed: completing ? 1 : 0, completed_at: completing ? now : null } : t,
    );
    if (spawnIndex >= 0 && nextDue) {
      const newId = results[spawnIndex]?.lastInsertRowid ?? 0;
      const spawned: Task = {
        id: newId,
        list_id: task.list_id,
        parent_task_id: null,
        title: task.title,
        notes: task.notes,
        priority: task.priority,
        due_date: nextDue,
        recurrence_rule: task.recurrence_rule,
        is_completed: 0,
        sort_order: maxSortOrder(state.tasks, task.list_id) + 1,
        created_at: now,
        completed_at: null,
      };
      nextTasks = [...nextTasks, spawned];
      get().toast(`Recurring task — next one added for ${nextDue === todayKey ? 'today' : formatDueShort(nextDue)}.`, 'success');
    }
    set({ tasks: nextTasks });

    if (goal && goalLinked) {
      set({
        goal: { ...goal, is_completed: completing ? 1 : 0, completed_at: completing ? now : null } as DailyGoal,
      });
    }
    await get().ensureGoal();

    if (completing && nextTasks.length !== state.tasks.length) {
      // When a recurring task is checked in the Today smart list it stays visible as the next occurrence, which is expected.
    }
    persistNow(get);
    notifySync('tasks');
  },

  deleteTask: async (id) => {
    const state = get();
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const descendants = collectDescendants(state.tasks, id);
    const removeIds = new Set([id, ...descendants.map((d) => d.id)]);
    try {
      await db.batch([
        { sql: 'UPDATE daily_goals SET linked_task_id = NULL WHERE linked_task_id = ?', params: [id] },
        { sql: 'DELETE FROM tasks WHERE parent_task_id = ?', params: [id] },
        { sql: 'DELETE FROM tasks WHERE id = ?', params: [id] },
      ]);
    } catch (err: any) {
      get().toast(`Could not delete task: ${String(err?.message ?? err)}`, 'danger');
      return;
    }
    set({
      tasks: state.tasks.filter((t) => !removeIds.has(t.id)),
      goal: state.goal && state.goal.linked_task_id === id ? { ...state.goal, linked_task_id: null } : state.goal,
    });
    await get().ensureGoal();
    persistNow(get);
    notifySync('tasks');
  },

  reorderTasks: async (orderedIds) => {
    if (!orderedIds.length) return;
    const indexById = new Map(orderedIds.map((tid, i) => [tid, i]));
    const ops = orderedIds.map((tid, i) => ({
      sql: 'UPDATE tasks SET sort_order = ? WHERE id = ?',
      params: [i, tid],
    }));
    set({
      tasks: get().tasks.map((t) => (indexById.has(t.id) ? { ...t, sort_order: indexById.get(t.id)! } : t)),
    });
    await db.batch(ops);
    await get().ensureGoal();
    persistNow(get);
    notifySync('tasks');
  },

  promoteToToday: async (id) => {
    const state = get();
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const today = findSystemList(state.lists, 'Today');
    if (!today) return;
    if (task.list_id === today.id) {
      get().toast('Already in Today.');
      return;
    }
    const sort = maxSortOrder(state.tasks, today.id) + 1;
    await db.run('UPDATE tasks SET list_id = ?, sort_order = ? WHERE id = ?', [today.id, sort, id]);
    set({
      tasks: state.tasks.map((t) => (t.id === id ? { ...t, list_id: today.id, sort_order: sort } : t)),
    });
    await get().ensureGoal();
    persistNow(get);
    notifySync('tasks');
    get().toast('Moved to Today.', 'success');
  },

  setActiveList: async (id) => {
    if (get().settings.focusGoal.activeListId === id) return;
    await get().updateSetting('focusGoal', { activeListId: id });
    notifySync('lists');
  },

  setGoalTitle: async (title) => {
    const clean = title.trim();
    const state = get();
    if (state.settings.focusGoal.pullTopTask) {
      // Typing a manual goal switches off top-task mode so the text is not overwritten.
      await get()
        .updateSetting('focusGoal', { pullTopTask: false })
        .catch(() => {});
    }
    const now = Date.now();
    const dateKey = getDateKey(now, get().settings.profile.rolloverHour);
    if (!clean) {
      await db.run('DELETE FROM daily_goals WHERE date_key = ?', [dateKey]);
      set({ goal: null });
      persistNow(get);
      notifySync('goal');
      return;
    }
    await db.run(
      `INSERT INTO daily_goals (date_key, title, is_completed, linked_task_id, completed_at, created_at)
       VALUES (?, ?, 0, NULL, NULL, ?)
       ON CONFLICT(date_key) DO UPDATE SET title = excluded.title, is_completed = 0, linked_task_id = NULL, completed_at = NULL`,
      [dateKey, clean, now],
    );
    const rows = await db.query<DailyGoal>('SELECT * FROM daily_goals WHERE date_key = ? LIMIT 1', [dateKey]);
    set({ goal: rows[0] ?? null });
    persistNow(get);
    notifySync('goal');
  },

  toggleGoal: async () => {
    const state = get();
    const goal = state.goal;
    if (!goal) {
      if (state.settings.focusGoal.pullTopTask) {
        const res = state.settings.focusGoal;
        if (!res.pullTopTask) {
          get().toast('Add a focus goal first.');
          return;
        }
      }
      get().toast('Add a focus goal first.');
      return;
    }
    const now = Date.now();
    const nextCompleted = goal.is_completed ? 0 : 1;
    await db.run('UPDATE daily_goals SET is_completed = ?, completed_at = ? WHERE id = ?', [
      nextCompleted,
      nextCompleted ? now : null,
      goal.id,
    ]);
    set({ goal: { ...goal, is_completed: nextCompleted, completed_at: nextCompleted ? now : null } });
    if (nextCompleted) get().toast('Daily focus complete. Lovely work.', 'success');
    persistNow(get);
    notifySync('goal');
  },
});

function formatDueShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
