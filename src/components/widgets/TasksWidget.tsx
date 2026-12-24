import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ListChecks,
  ListTodo,
  Maximize2,
  Pencil,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { Popover } from '../Popover';
import { formatDueDate, toLocalDateKey } from '../../shared/date';
import { findSystemList, resolveActiveListId, tasksForList } from '../../shared/selectors';
import type { Task, TaskList } from '../../shared/types';
import { UI_EVENTS, emitUi } from '../../app/uiBus';

const MAX_VISIBLE = 7;

function listColor(list: TaskList | undefined): string {
  return list?.color || 'var(--accent)';
}

export function TasksWidget() {
  const lists = useApp((s) => s.lists);
  const tasks = useApp((s) => s.tasks);
  const requestedList = useApp((s) => s.settings.focusGoal.activeListId);
  const addTask = useApp((s) => s.addTask);
  const toggleTask = useApp((s) => s.toggleTask);
  const deleteTask = useApp((s) => s.deleteTask);
  const updateTask = useApp((s) => s.updateTask);
  const reorderTasks = useApp((s) => s.reorderTasks);
  const setActiveList = useApp((s) => s.setActiveList);
  const setModal = useApp((s) => s.setModal);

  const [listMenuOpen, setListMenuOpen] = useState(false);
  const listBtnRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);
  const dragMovedRef = useRef(false);

  const todayKey = toLocalDateKey(new Date());
  const activeListId = resolveActiveListId(lists, requestedList);
  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  const isToday = activeList?.is_system === 1 && activeList.name.toLowerCase() === 'today';
  const isDone = activeList?.is_system === 1 && activeList.name.toLowerCase() === 'done';
  const todayList = findSystemList(lists, 'Today');

  const visibleAll = useMemo(
    () => tasksForList(tasks, lists, activeListId, todayKey).filter((t) => t.parent_task_id == null),
    [tasks, lists, activeListId, todayKey],
  );
  const visible = showAll ? visibleAll : visibleAll.slice(0, MAX_VISIBLE);

  const subtaskCounts = useMemo(() => {
    const counts = new Map<number, { total: number; done: number }>();
    for (const t of tasks) {
      if (t.parent_task_id == null) continue;
      const c = counts.get(t.parent_task_id) ?? { total: 0, done: 0 };
      c.total++;
      if (t.is_completed) c.done++;
      counts.set(t.parent_task_id, c);
    }
    return counts;
  }, [tasks]);

  const doneToday = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return tasks.filter((t) => t.is_completed === 1 && (t.completed_at ?? 0) >= start.getTime() && t.parent_task_id == null).length;
  }, [tasks]);

  const countsForList = (listId: number): number => {
    const list = lists.find((l) => l.id === listId);
    if (list?.is_system === 1 && list.name.toLowerCase() === 'done') return tasks.filter((t) => t.is_completed === 1).length;
    return tasksForList(tasks, lists, listId, todayKey).filter((t) => t.parent_task_id == null).length;
  };

  const orderedLists: TaskList[] = useMemo(() => {
    const rank = (l: TaskList) => (l.is_system === 1 ? ['today', 'inbox', 'done'].indexOf(l.name.toLowerCase()) : 99);
    return [...lists].sort((a, b) => rank(a) - rank(b) || a.sort_order - b.sort_order || a.id - b.id);
  }, [lists]);

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title || isDone) return;
    setDraft('');
    await addTask({ title, listId: activeListId });
  };

  const openBoardWithTask = (taskId: number) => {
    setModal('tasks');
    window.setTimeout(() => emitUi(UI_EVENTS.editTask, taskId), 60);
  };

  const handleDrop = async (event: DragEvent, targetId: number) => {
    event.preventDefault();
    const sourceId = dragId ?? Number(event.dataTransfer.getData('text/plain'));
    setOverId(null);
    setDragId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = visibleAll.map((t) => t.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    await reorderTasks(ids);
  };

  return (
    <section className="widget glass" aria-label="Today's tasks" data-widget="tasks">
      <div className="widget-head">
        <span className="widget-icon">
          <ListChecks />
        </span>
        <button
          ref={listBtnRef}
          type="button"
          className="list-switch"
          onClick={() => setListMenuOpen((v) => !v)}
          aria-expanded={listMenuOpen}
          aria-label={`Switch task list (current: ${activeList?.name ?? 'Today'})`}
        >
          <span className="dot" style={{ background: listColor(activeList ?? undefined) }} />
          <span className="widget-title">{activeList?.name ?? "Today's Tasks"}</span>
          <ChevronsUpDown />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('tasks')}
          aria-label="Open full task board"
          data-tip="Open board"
        >
          <Maximize2 />
        </button>
      </div>

      <Popover open={listMenuOpen} anchorRef={listBtnRef} onClose={() => setListMenuOpen(false)} align="start" width={244} className="side-pop">
        <div className="menu-label">Lists</div>
        {orderedLists.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`menu-item ${l.id === activeListId ? 'is-active' : ''}`}
            onClick={() => {
              setListMenuOpen(false);
              void setActiveList(l.id);
            }}
          >
            <span className="dot" style={{ background: listColor(l) }} />
            <span className="grow truncate">{l.name}</span>
            <span className="menu-count">{countsForList(l.id)}</span>
          </button>
        ))}
        <div className="menu-sep" />
        <button
          type="button"
          className="menu-item"
          onClick={() => {
            setListMenuOpen(false);
            setModal('tasks');
          }}
        >
          <Pencil /> Manage lists
        </button>
      </Popover>

      {visible.length > 0 ? (
        <div className="task-rows" role="list">
          {visible.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              list={lists.find((l) => l.id === task.list_id)}
              sub={subtaskCounts.get(task.id)}
              showListChip={isToday && todayList != null && task.list_id !== todayList.id}
              isDragging={dragId === task.id}
              isOver={overId === task.id && dragId !== task.id}
              onToggle={() => void toggleTask(task.id)}
              onEdit={() => openBoardWithTask(task.id)}
              onDelete={() => void deleteTask(task.id)}
              onPromote={
                isToday
                  ? undefined
                  : () => {
                      void updateTask(task.id, { due_date: todayKey });
                    }
              }
              onDragStart={(e) => {
                dragMovedRef.current = false;
                setDragId(task.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(task.id));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (overId !== task.id) setOverId(task.id);
              }}
              onDragLeave={() => {
                if (overId === task.id) setOverId(null);
              }}
              onDrop={(e) => {
                dragMovedRef.current = true;
                void handleDrop(e, task.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
            />
          ))}
        </div>
      ) : (
        <div className="widget-empty">
          {isDone ? (
            <>
              <Check />
              Finished tasks will collect here.
            </>
          ) : (
            <>
              <ListTodo />
              {isToday ? 'Nothing on the list. Add a small next step.' : 'This list is clear. Add a task below.'}
            </>
          )}
        </div>
      )}

      {!isDone && (
        <form className="task-add-row" onSubmit={submitAdd}>
          <Plus />
          <input
            className="task-add-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isToday ? 'Add a task for today…' : `Add to ${activeList?.name ?? 'list'}…`}
            aria-label="Add a task"
            maxLength={200}
          />
          {draft.trim() && <button type="submit" className="task-add-submit">Enter ↵</button>}
        </form>
      )}

      <div className="widget-foot">
        <span>
          {doneToday > 0 ? `${doneToday} completed today` : visibleAll.length > 0 ? `${visibleAll.length} open` : 'A quiet slate'}
        </span>
        {visibleAll.length > MAX_VISIBLE ? (
          <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show less' : `View all ${visibleAll.length}`}
            <ChevronDown style={{ transform: showAll ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
          </button>
        ) : (
          <button type="button" className="link-btn" onClick={() => setModal('tasks')}>
            Open board <ArrowUpRight />
          </button>
        )}
      </div>
    </section>
  );
}

function TaskRow({
  task,
  list,
  sub,
  showListChip,
  isDragging,
  isOver,
  onToggle,
  onEdit,
  onDelete,
  onPromote,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: {
  task: Task;
  list?: TaskList;
  sub?: { total: number; done: number };
  showListChip?: boolean;
  isDragging: boolean;
  isOver: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onPromote?: () => void;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}) {
  const due = task.is_completed ? null : formatDueDate(task.due_date);
  const done = task.is_completed === 1;
  return (
    <div
      className={`task-row ${done ? 'is-done' : ''} ${isDragging ? 'is-dragging' : ''} ${isOver ? 'is-drop-target' : ''}`}
      role="listitem"
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <button
        type="button"
        className="task-check"
        onClick={onToggle}
        aria-label={done ? `Mark "${task.title}" as not done` : `Complete "${task.title}"`}
        aria-pressed={done}
      >
        <Check />
      </button>
      <div className="task-main">
        <button type="button" className="task-title-btn" onClick={onEdit} title={task.title}>
          {task.title}
        </button>
        {(due || task.priority > 0 || task.recurrence_rule || (sub && sub.total > 0) || showListChip) && (
          <div className="task-meta">
            {showListChip && list && (
              <span className="chip" style={{ height: 18, padding: '0 6px' }}>
                <span className="dot" style={{ width: 5, height: 5, background: list.color ?? 'var(--accent)' }} />
                {list.name}
              </span>
            )}
            {due && (
              <span className={`due-chip tone-${due.tone}`}>
                <CalendarDays /> {due.label}
              </span>
            )}
            {task.priority > 0 && (
              <span className={`prio-dot p${task.priority}`} title={`${['', 'Low', 'Medium', 'High'][task.priority]} priority`} />
            )}
            {sub && sub.total > 0 && (
              <span className="sub-count" title="Subtasks">
                <ListTodo /> {sub.done}/{sub.total}
              </span>
            )}
            {task.recurrence_rule && (
              <span className="recur-icon" title={`Repeats ${task.recurrence_rule}`}>
                <Repeat />
              </span>
            )}
          </div>
        )}
      </div>
      <div className="row-actions">
        {onPromote && (
          <button type="button" className="icon-btn xs" onClick={onPromote} aria-label="Move to Today" data-tip="Today">
            <ArrowUpRight />
          </button>
        )}
        <button type="button" className="icon-btn xs" onClick={onEdit} aria-label="Edit task" data-tip="Edit">
          <Pencil />
        </button>
        <button type="button" className="icon-btn xs is-danger" onClick={onDelete} aria-label="Delete task" data-tip="Delete">
          <Trash2 />
        </button>
      </div>
    </div>
  );
}
