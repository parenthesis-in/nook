import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Flag,
  GripVertical,
  ListChecks,
  ListTodo,
  Pencil,
  Plus,
  Repeat,
  Star,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { onUi } from '../../app/uiBus';
import { UI_EVENTS } from '../../app/uiBus';
import { LIST_COLORS, PRIORITY_LABELS } from '../../shared/defaults';
import { formatDateShort, formatDueDate, toLocalDateKey } from '../../shared/date';
import { findSystemList, resolveActiveListId, tasksForList } from '../../shared/selectors';
import type { Task, TaskList } from '../../shared/types';
import { ConfirmDialog, Modal, Segmented } from '../ui';

function listRank(l: TaskList): number {
  if (l.is_system !== 1) return 99;
  return ['today', 'inbox', 'done'].indexOf(l.name.toLowerCase());
}

export function TasksModal({ onClose }: { onClose: () => void }) {
  const lists = useApp((s) => s.lists);
  const tasks = useApp((s) => s.tasks);
  const requestedList = useApp((s) => s.settings.focusGoal.activeListId);
  const setActiveList = useApp((s) => s.setActiveList);
  const addList = useApp((s) => s.addList);
  const updateList = useApp((s) => s.updateList);
  const deleteList = useApp((s) => s.deleteList);
  const toggleTask = useApp((s) => s.toggleTask);
  const deleteTask = useApp((s) => s.deleteTask);
  const addTask = useApp((s) => s.addTask);
  const updateTask = useApp((s) => s.updateTask);
  const reorderTasks = useApp((s) => s.reorderTasks);
  const promoteToToday = useApp((s) => s.promoteToToday);
  const addBlockedNotice = useApp((s) => s.toast);

  const todayKey = toLocalDateKey(new Date());
  const activeListId = resolveActiveListId(lists, requestedList);
  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  const isToday = activeList?.is_system === 1 && activeList.name.toLowerCase() === 'today';
  const isDone = activeList?.is_system === 1 && activeList.name.toLowerCase() === 'done';
  const isInbox = activeList?.is_system === 1 && activeList.name.toLowerCase() === 'inbox';

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newDue, setNewDue] = useState('');
  const [newPriority, setNewPriority] = useState(0);
  const [showAddDetails, setShowAddDetails] = useState(false);
  const [quickFilter, setQuickFilter] = useState<'all' | 'open' | 'done'>('all');
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);

  const [addingList, setAddingList] = useState(false);
  const [listName, setListName] = useState('');
  const [listColor, setListColor] = useState(LIST_COLORS[0]);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleteListTarget, setDeleteListTarget] = useState<TaskList | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const off = onUi<number>(UI_EVENTS.editTask, (taskId) => {
      const st = useApp.getState();
      const task = st.tasks.find((t) => t.id === taskId);
      if (!task) return;
      if (task.list_id !== resolveActiveListId(st.lists, st.settings.focusGoal.activeListId)) {
        // Jump to the list that owns the task so it is visible in the board.
        const owner = st.lists.find((l) => l.id === task.list_id);
        if (owner && !(owner.is_system === 1 && owner.name.toLowerCase() === 'done')) {
          void st.setActiveList(owner.id);
        }
      }
      setSelectedId(taskId);
    });
    return off;
  }, []);

  const orderedLists = useMemo(
    () => [...lists].sort((a, b) => listRank(a) - listRank(b) || a.sort_order - b.sort_order || a.id - b.id),
    [lists],
  );

  const counts = useMemo(() => {
    const map = new Map<number, number>();
    for (const l of lists) {
      if (l.is_system === 1 && l.name.toLowerCase() === 'done') {
        map.set(l.id, tasks.filter((t) => t.is_completed === 1).length);
      } else {
        map.set(l.id, tasksForList(tasks, lists, l.id, todayKey).filter((t) => t.parent_task_id == null).length);
      }
    }
    return map;
  }, [lists, tasks, todayKey]);

  const baseTasks = useMemo(() => {
    const all = tasksForList(tasks, lists, activeListId, todayKey).filter((t) => t.parent_task_id == null);
    if (isDone) return all;
    if (quickFilter === 'all') return all;
    return all;
  }, [tasks, lists, activeListId, todayKey, isDone, quickFilter]);

  const subtasksByParent = useMemo(() => {
    const map = new Map<number, Task[]>();
    for (const t of tasks) {
      if (t.parent_task_id == null) continue;
      const arr = map.get(t.parent_task_id) ?? [];
      arr.push(t);
      map.set(t.parent_task_id, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    return map;
  }, [tasks]);

  const selectedTask = selectedId != null ? tasks.find((t) => t.id === selectedId) ?? null : null;

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title || !activeList || isDone) return;
    setNewTitle('');
    await addTask({
      title,
      listId: activeList.id,
      dueDate: newDue || null,
      priority: newPriority,
    });
    setNewDue('');
    setNewPriority(0);
    setShowAddDetails(false);
    titleInputRef.current?.focus();
  };

  const handleDrop = async (event: DragEvent, targetId: number) => {
    event.preventDefault();
    const sourceId = dragId ?? Number(event.dataTransfer.getData('text/plain'));
    setDragId(null);
    setOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = baseTasks.map((t) => t.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    await reorderTasks(ids);
  };

  const submitList = async (event: FormEvent) => {
    event.preventDefault();
    const name = listName.trim();
    if (!name) return;
    const created = await addList(name, listColor);
    if (created) {
      setListName('');
      setAddingList(false);
      setListColor(LIST_COLORS[(lists.length + 1) % LIST_COLORS.length]);
      await setActiveList(created.id);
      setSelectedId(null);
    }
  };

  const commitRename = async (list: TaskList) => {
    const clean = renameDraft.trim();
    setRenamingId(null);
    if (clean && clean !== list.name) await updateList(list.id, { name: clean });
  };

  const confirmDeleteList = async () => {
    const target = deleteListTarget;
    setDeleteListTarget(null);
    if (!target) return;
    if (activeListId === target.id) {
      const today = findSystemList(lists, 'Today');
      if (today) await setActiveList(today.id);
    }
    await deleteList(target.id);
  };

  const doneCount = useMemo(
    () => tasks.filter((t) => t.is_completed === 1 && baseTasks.some((b) => b.id === t.id)).length,
    [tasks, baseTasks],
  );
  const openCount = baseTasks.length - doneCount;

  return (
    <Modal
      title="Task board"
      subtitle="Lists, subtasks, due dates, priorities and repeating tasks"
      icon={<ListChecks />}
      onClose={onClose}
      size="xl"
      bodyClass="tasks-body"
      headExtra={
        <div className="chip accent tasks-head-chip">
          <ListTodo /> {tasks.filter((t) => t.is_completed === 0 && t.parent_task_id == null).length} open
        </div>
      }
    >
      <div className="tm-layout">
        {/* ---------------- lists sidebar ---------------- */}
        <aside className="tm-side scroll-y">
          <div className="tm-side-label">Lists</div>
          {orderedLists.map((l) => {
            const system = l.is_system === 1;
            const active = l.id === activeListId;
            const renaming = renamingId === l.id;
            return (
              <div key={l.id} className={`tm-list ${active ? 'is-active' : ''}`}>
                {renaming ? (
                  <input
                    className="input sm"
                    value={renameDraft}
                    autoFocus
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => void commitRename(l)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void commitRename(l);
                      }
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setRenamingId(null);
                      }
                    }}
                    aria-label="Rename list"
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      className="tm-list-main"
                      onClick={() => {
                        void setActiveList(l.id);
                        setSelectedId(null);
                      }}
                    >
                      <span className="dot" style={{ background: l.color ?? 'var(--accent)' }} />
                      <span className="truncate grow">{l.name}</span>
                      {system && <span className="tm-list-sys">auto</span>}
                      <span className="tm-list-count">{counts.get(l.id) ?? 0}</span>
                    </button>
                    {!system && (
                      <span className="tm-list-actions">
                        <button
                          type="button"
                          className="icon-btn xs"
                          onClick={() => {
                            setRenamingId(l.id);
                            setRenameDraft(l.name);
                          }}
                          aria-label={`Rename ${l.name}`}
                          data-tip="Rename"
                        >
                          <Pencil />
                        </button>
                        <button
                          type="button"
                          className="icon-btn xs is-danger"
                          onClick={() => setDeleteListTarget(l)}
                          aria-label={`Delete ${l.name}`}
                          data-tip="Delete list"
                        >
                          <Trash2 />
                        </button>
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {addingList ? (
            <form className="tm-new-list" onSubmit={submitList}>
              <input
                className="input sm"
                placeholder="List name"
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                maxLength={40}
                autoFocus
                aria-label="New list name"
              />
              <div className="tm-swatches">
                {LIST_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`tm-swatch ${listColor === c ? 'is-active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setListColor(c)}
                    aria-label={`Choose color ${c}`}
                    aria-pressed={listColor === c}
                  />
                ))}
              </div>
              <div className="row">
                <button type="submit" className="btn btn-sm btn-primary grow" disabled={!listName.trim()}>
                  Create list
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => {
                    setAddingList(false);
                    setListName('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="tm-add-list-btn" onClick={() => setAddingList(true)}>
              <Plus /> New list
            </button>
          )}

          <div className="tm-side-tip">
            <Star size={12} />
            <span>
              Tasks in <strong>Today</strong> and anything due today or earlier appear together. Completing a repeating task
              schedules the next one automatically.
            </span>
          </div>
        </aside>

        {/* ---------------- main panel ---------------- */}
        <section className="tm-main">
          <div className="tm-main-head">
            <div className="row gap-10 grow">
              <span className="dot" style={{ width: 10, height: 10, background: activeList?.color ?? 'var(--accent)' }} />
              <h3 className="tm-list-title">{activeList?.name ?? 'Tasks'}</h3>
              {!isDone && (
                <div className="row gap-4 tm-filter-row">
                  {(
                    [
                      ['all', 'All'],
                      ['open', 'Open'],
                      ['done', 'Completed'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`tm-filter ${quickFilter === key ? 'is-active' : ''}`}
                      onClick={() => setQuickFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="tiny muted tnum">{isDone ? `${baseTasks.length} completed` : `${openCount} open`}</span>
          </div>

          {!isDone && (
            <form className={`tm-add ${showAddDetails ? 'is-expanded' : ''}`} onSubmit={submitAdd}>
              <div className="tm-add-row">
                <Plus className="tm-add-plus" />
                <input
                  ref={titleInputRef}
                  className="tm-add-title"
                  placeholder={
                    isToday
                      ? 'Add a task for today…'
                      : isInbox
                        ? 'Capture something for later…'
                        : `Add to ${activeList?.name ?? 'list'}…`
                  }
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  maxLength={200}
                  aria-label="New task title"
                />
                <button
                  type="button"
                  className={`btn btn-sm btn-ghost tm-add-toggle ${showAddDetails ? 'is-active' : ''}`}
                  onClick={() => setShowAddDetails((v) => !v)}
                  aria-expanded={showAddDetails}
                >
                  <CalendarDays /> Details
                </button>
                <button type="submit" className="btn btn-sm btn-primary" disabled={!newTitle.trim()}>
                  Add task
                </button>
              </div>
              {showAddDetails && (
                <div className="tm-add-details">
                  <label className="tm-inline-field">
                    <span>Due</span>
                    <input
                      type="date"
                      className="input sm"
                      value={newDue}
                      onChange={(e) => setNewDue(e.target.value)}
                      aria-label="Due date"
                    />
                  </label>
                  <label className="tm-inline-field">
                    <span>Priority</span>
                    <select
                      className="select sm"
                      value={newPriority}
                      onChange={(e) => setNewPriority(Number(e.target.value))}
                      aria-label="Priority"
                    >
                      {[0, 1, 2, 3].map((p) => (
                        <option key={p} value={p}>
                          {PRIORITY_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {newDue && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNewDue(todayKey)}>
                      Today
                    </button>
                  )}
                </div>
              )}
            </form>
          )}

          <div className="tm-list-scroll scroll-y">
            {baseTasks.length === 0 ? (
              <div className="empty">
                {isDone ? <Check /> : <ListTodo />}
                <div className="empty-title">
                  {isDone
                    ? 'No finished tasks yet'
                    : quickFilter === 'done'
                      ? 'Nothing completed here yet'
                      : activeList?.name === 'Inbox'
                        ? 'Inbox zero — nicely done'
                        : 'A clear list'}
                </div>
                <div className="empty-desc">
                  {isDone
                    ? 'Completed tasks collect here. You can reopen a task any time.'
                    : isToday
                      ? 'Add the smallest next step above, or give any task a due date of today to see it here.'
                      : 'Capture a task above. Drag rows by their handle to set the order.'}
                </div>
              </div>
            ) : (
              <div className="tm-rows">
                {baseTasks.map((task) => {
                  const selected = selectedId === task.id;
                  const subs = subtasksByParent.get(task.id) ?? [];
                  const subDone = subs.filter((s) => s.is_completed === 1).length;
                  return (
                    <div key={task.id} className="tm-item">
                      <div
                        className={`tm-row ${selected ? 'is-selected' : ''} ${dragId === task.id ? 'is-dragging' : ''} ${
                          overId === task.id && dragId !== task.id ? 'is-over' : ''
                        }`}
                        draggable={!isDone}
                        onDragStart={(e) => {
                          setDragId(task.id);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(task.id));
                        }}
                        onDragOver={(e) => {
                          if (isDone) return;
                          e.preventDefault();
                          if (overId !== task.id) setOverId(task.id);
                        }}
                        onDragLeave={() => {
                          if (overId === task.id) setOverId(null);
                        }}
                        onDrop={(e) => {
                          if (!isDone) void handleDrop(e, task.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOverId(null);
                        }}
                      >
                        {!isDone && <GripVertical className="tm-grip" aria-hidden="true" />}
                        <button
                          type="button"
                          className={`task-check ${task.is_completed ? 'is-checked' : ''}`}
                          onClick={() => void toggleTask(task.id)}
                          aria-label={task.is_completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          aria-pressed={task.is_completed === 1}
                        >
                          <Check />
                        </button>
                        <button
                          type="button"
                          className="tm-row-main"
                          onClick={() => setSelectedId(selected ? null : task.id)}
                          aria-expanded={selected}
                        >
                          <span className={`tm-row-title ${task.is_completed ? 'strike' : ''}`}>{task.title}</span>
                          <TaskMetaInline task={task} showList={false} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm"
                          onClick={() => setSelectedId(selected ? null : task.id)}
                          aria-label={selected ? 'Hide details' : 'Edit task'}
                          data-tip={selected ? 'Hide details' : 'Edit details'}
                        >
                          {selected ? <ChevronDown /> : <Pencil />}
                        </button>
                      </div>

                      {selected && (
                        <TaskDetails
                          key={task.id}
                          task={task}
                          lists={orderedLists}
                          subtasks={subs}
                          isToday={isToday}
                          onClose={() => setSelectedId(null)}
                          onPromote={
                            isToday || isDone
                              ? undefined
                              : async () => {
                                  await promoteToToday(task.id);
                                  addBlockedNotice(`Moved “${task.title}” to Today.`, 'success');
                                }
                          }
                          onDelete={async () => {
                            setSelectedId(null);
                            await deleteTask(task.id);
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {deleteListTarget && (
        <ConfirmDialog
          title={`Delete “${deleteListTarget.name}”?`}
          message={
            <>
              This removes the list and its <strong>{counts.get(deleteListTarget.id) ?? 0}</strong> open task
              {(counts.get(deleteListTarget.id) ?? 0) === 1 ? '' : 's'}. This can’t be undone (unless you have a backup).
            </>
          }
          confirmLabel="Delete list"
          danger
          onCancel={() => setDeleteListTarget(null)}
          onConfirm={() => void confirmDeleteList()}
        />
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Inline meta row                                                    */
/* ------------------------------------------------------------------ */

function TaskMetaInline({ task, showList }: { task: Task; showList: boolean }) {
  const lists = useApp((s) => s.lists);
  const due = task.is_completed ? null : formatDueDate(task.due_date);
  const list = lists.find((l) => l.id === task.list_id);
  const hasAny = due || task.priority > 0 || task.recurrence_rule || showList;
  if (!hasAny) return null;
  return (
    <span className="task-meta tm-meta">
      {showList && list && (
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
      {task.priority > 0 && <span className={`prio-dot p${task.priority}`} title={`${PRIORITY_LABELS[task.priority]} priority`} />}
      {task.recurrence_rule && (
        <span className="recur-icon" title={`Repeats ${task.recurrence_rule}`}>
          <Repeat />
        </span>
      )}
      {task.is_completed === 1 && task.completed_at && <span>Completed {formatDateShort(task.completed_at)}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Task details editor                                                */
/* ------------------------------------------------------------------ */

function TaskDetails({
  task,
  lists,
  subtasks,
  isToday,
  onPromote,
  onDelete,
  onClose,
}: {
  task: Task;
  lists: TaskList[];
  subtasks: Task[];
  isToday: boolean;
  onPromote?: () => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const updateTask = useApp((s) => s.updateTask);
  const addTask = useApp((s) => s.addTask);
  const toggleTask = useApp((s) => s.toggleTask);
  const deleteTask = useApp((s) => s.deleteTask);
  const setModal = useApp((s) => s.setModal);
  const timerSetTask = useApp((s) => s.timerSetTask);

  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [subDraft, setSubDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setNotes(task.notes ?? '');
  }, [task.id, task.title, task.notes]);

  const commitTitle = () => {
    const clean = title.trim();
    if (!clean) {
      setTitle(task.title);
      return;
    }
    if (clean !== task.title) void updateTask(task.id, { title: clean });
  };

  const commitNotes = () => {
    const clean = notes.trim() ? notes : null;
    if ((clean ?? '') !== (task.notes ?? '')) void updateTask(task.id, { notes: clean });
  };

  const submitSub = async (event: FormEvent) => {
    event.preventDefault();
    const clean = subDraft.trim();
    if (!clean) return;
    setSubDraft('');
    await addTask({ title: clean, listId: task.list_id, parentTaskId: task.id });
  };

  const assignableLists = lists.filter((l) => !(l.is_system === 1 && l.name.toLowerCase() === 'done'));

  return (
    <div className="tm-detail">
      <div className="tm-detail-grid">
        <div className="field tm-detail-title">
          <label htmlFor={`td-title-${task.id}`}>Title</label>
          <input
            id={`td-title-${task.id}`}
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            maxLength={200}
          />
        </div>

        <div className="tm-detail-row">
          <div className="field">
            <label>Priority</label>
            <Segmented
              value={String(task.priority)}
              label="Priority"
              options={[
                { value: '0', label: 'None' },
                { value: '1', label: 'Low' },
                { value: '2', label: 'Med' },
                { value: '3', label: 'High' },
              ]}
              onChange={(v) => void updateTask(task.id, { priority: Number(v) })}
            />
          </div>
          <div className="field">
            <label htmlFor={`td-due-${task.id}`}>Due date</label>
            <div className="row gap-4">
              <input
                id={`td-due-${task.id}`}
                type="date"
                className="input sm"
                value={task.due_date ?? ''}
                onChange={(e) => void updateTask(task.id, { due_date: e.target.value || null })}
              />
              {task.due_date && (
                <button
                  type="button"
                  className="icon-btn sm"
                  onClick={() => void updateTask(task.id, { due_date: null })}
                  aria-label="Clear due date"
                  data-tip="Clear due date"
                >
                  <X />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="tm-detail-row">
          <div className="field">
            <label htmlFor={`td-list-${task.id}`}>List</label>
            <select
              id={`td-list-${task.id}`}
              className="select sm"
              value={task.list_id}
              onChange={(e) => void updateTask(task.id, { list_id: Number(e.target.value) })}
            >
              {assignableLists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`td-repeat-${task.id}`}>Repeat after completion</label>
            <select
              id={`td-repeat-${task.id}`}
              className="select sm"
              value={task.recurrence_rule ?? ''}
              onChange={(e) => void updateTask(task.id, { recurrence_rule: e.target.value || null })}
            >
              <option value="">Does not repeat</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Every weekday</option>
              <option value="weekly">Every week</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor={`td-notes-${task.id}`}>Notes</label>
          <textarea
            id={`td-notes-${task.id}`}
            className="textarea tm-notes"
            rows={2}
            placeholder="Context, links, next steps…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={commitNotes}
          />
        </div>

        <div className="field">
          <label>
            Subtasks {subtasks.length > 0 && <span className="tm-sub-count">{subtasks.filter((s) => s.is_completed).length}/{subtasks.length}</span>}
          </label>
          {subtasks.length > 0 && (
            <div className="tm-subs">
              {subtasks.map((sub) => (
                <div key={sub.id} className="tm-sub">
                  <button
                    type="button"
                    className={`task-check tm-sub-check ${sub.is_completed ? 'is-done' : ''}`}
                    onClick={() => void toggleTask(sub.id)}
                    aria-label={sub.is_completed ? `Reopen subtask ${sub.title}` : `Complete subtask ${sub.title}`}
                  >
                    <Check />
                  </button>
                  <span className={`grow truncate ${sub.is_completed ? 'strike' : ''}`}>{sub.title}</span>
                  <button
                    type="button"
                    className="icon-btn xs is-danger"
                    onClick={() => void deleteTask(sub.id)}
                    aria-label={`Delete subtask ${sub.title}`}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
          <form className="tm-sub-add" onSubmit={submitSub}>
            <Plus />
            <input
              className="input sm"
              placeholder="Add a subtask…"
              value={subDraft}
              onChange={(e) => setSubDraft(e.target.value)}
              maxLength={160}
              aria-label="New subtask"
            />
            <button type="submit" className="btn btn-sm btn-ghost" disabled={!subDraft.trim()}>
              Add
            </button>
          </form>
        </div>
      </div>

      <div className="tm-detail-foot">
        <div className="row wrap gap-6">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void timerSetTask(task.id);
              onClose();
              setModal('timerSettings');
            }}
            title="Link this task to the focus timer and open timer settings"
          >
            <Target /> Focus on this
          </button>
          {onPromote && (
            <button type="button" className="btn btn-sm" onClick={() => void onPromote()}>
              <Flag /> Move to Today
            </button>
          )}
          {task.is_completed === 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void toggleTask(task.id)}>
              <Check /> Mark complete
            </button>
          )}
        </div>
        <div className="row gap-6">
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            Done
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 /> Delete
          </button>
        </div>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this task?"
          message={
            <>
              “{task.title}” and its {subtasks.length > 0 ? `${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'}` : 'details'} will be
              removed.
            </>
          }
          confirmLabel="Delete task"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            void onDelete();
          }}
        />
      )}
    </div>
  );
}

// Keep referenced icons intentional for future use in meta chips.
void Circle;
void ChevronRight;
