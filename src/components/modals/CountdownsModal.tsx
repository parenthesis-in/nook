import { useMemo, useState, type FormEvent } from 'react';
import { CalendarClock, Check, Hourglass, Pencil, Pin, PinOff, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../app/store';
import { useNow } from '../../app/hooks';
import {
  countdownProgress,
  formatCountdown,
  formatDateTime,
  parseDateTimeLocal,
  toDateTimeLocal,
} from '../../shared/date';
import type { Countdown, CountdownMode } from '../../shared/types';
import { ConfirmDialog, Modal, Segmented, Switch } from '../ui';

function defaultTarget(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  d.setHours(9, 0, 0, 0);
  return toDateTimeLocal(d.getTime());
}

export function CountdownsModal({ onClose }: { onClose: () => void }) {
  const countdowns = useApp((s) => s.countdowns);
  const addCountdown = useApp((s) => s.addCountdown);
  const updateCountdown = useApp((s) => s.updateCountdown);
  const deleteCountdown = useApp((s) => s.deleteCountdown);
  const togglePinCountdown = useApp((s) => s.togglePinCountdown);
  const now = useNow(1000);

  const [title, setTitle] = useState('');
  const [target, setTarget] = useState(defaultTarget);
  const [mode, setMode] = useState<CountdownMode>('days');
  const [pinned, setPinned] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Countdown | null>(null);

  const ordered = useMemo(
    () =>
      [...countdowns].sort(
        (a, b) =>
          b.is_pinned - a.is_pinned ||
          Number(a.target_at <= now) - Number(b.target_at <= now) ||
          a.target_at - b.target_at,
      ),
    [countdowns, now],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) {
      setError('Give this countdown a name.');
      return;
    }
    const ms = parseDateTimeLocal(target);
    if (ms == null) {
      setError('Pick a valid date and time.');
      return;
    }
    setError('');
    await addCountdown({ title: clean, targetAt: ms, mode, pinned });
    setTitle('');
    setTarget(defaultTarget());
    setMode('days');
    setPinned(true);
  };

  const pinnedCount = countdowns.filter((c) => c.is_pinned === 1).length;

  return (
    <Modal
      title="Countdowns"
      subtitle="Keep milestones in view above the clock — days, hours or percent progress"
      icon={<Hourglass />}
      onClose={onClose}
      size="lg"
      bodyClass="pad"
      headExtra={<span className="chip"><Pin size={11} /> {pinnedCount} pinned</span>}
    >
      <div className="cd-modal">
        <form className="cd-add card-inset" onSubmit={submit}>
          <div className="cd-add-grid">
            <div className="field">
              <label htmlFor="cd-title">Milestone</label>
              <input
                id="cd-title"
                className="input"
                placeholder="Trip to the coast, Launch day, Birthday…"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                maxLength={80}
              />
            </div>
            <div className="field">
              <label htmlFor="cd-target">Target date &amp; time</label>
              <input
                id="cd-target"
                type="datetime-local"
                className="input"
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>
          </div>
          <div className="cd-add-row">
            <div className="field">
              <label>Display</label>
              <Segmented<CountdownMode>
                value={mode}
                label="Display mode"
                options={[
                  { value: 'days', label: 'Days + hours' },
                  { value: 'hms', label: 'D · H · M · S' },
                  { value: 'progress', label: 'Progress %' },
                ]}
                onChange={setMode}
              />
            </div>
            <label className="cd-pin-toggle">
              <Switch checked={pinned} onChange={setPinned} label="Pin to home screen" />
              <span>Show on home screen</span>
            </label>
            <button type="submit" className="btn btn-primary cd-add-submit" disabled={!title.trim()}>
              <Plus /> Add countdown
            </button>
          </div>
          {error && <div className="field-error">{error}</div>}
        </form>

        <div className="cd-list">
          {ordered.length === 0 ? (
            <div className="empty">
              <Hourglass />
              <div className="empty-title">Nothing ticking yet</div>
              <div className="empty-desc">
                Add a launch day, a holiday, a birthday or a deadline. Pin your favorites to see them at a glance on the home
                screen.
              </div>
            </div>
          ) : (
            ordered.map((c) => (
              <CountdownRow
                key={c.id}
                item={c}
                now={now}
                editing={editingId === c.id}
                onEdit={() => setEditingId(editingId === c.id ? null : c.id)}
                onStopEdit={() => setEditingId(null)}
                onPin={() => void togglePinCountdown(c.id)}
                onDelete={() => setDeleteTarget(c)}
                onSave={async (patch) => {
                  await updateCountdown(c.id, patch);
                  setEditingId(null);
                }}
              />
            ))
          )}
        </div>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete countdown?"
          message={
            <>
              “{deleteTarget.title}” will be removed from your home screen and library.
            </>
          }
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const t = deleteTarget;
            setDeleteTarget(null);
            if (t) void deleteCountdown(t.id);
          }}
        />
      )}
    </Modal>
  );
}

function CountdownRow({
  item,
  now,
  editing,
  onEdit,
  onStopEdit,
  onPin,
  onDelete,
  onSave,
}: {
  item: Countdown;
  now: number;
  editing: boolean;
  onEdit: () => void;
  onStopEdit: () => void;
  onPin: () => void;
  onDelete: () => void;
  onSave: (patch: { title?: string; target_at?: number; display_mode?: CountdownMode }) => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title);
  const [target, setTarget] = useState(() => toDateTimeLocal(item.target_at));
  const [mode, setMode] = useState<CountdownMode>(item.display_mode);
  const past = item.target_at <= now;
  const pct = countdownProgress(now, item.target_at, item.created_at);
  const elapsedPct = past ? 100 : pct;

  const begin = () => {
    setTitle(item.title);
    setTarget(toDateTimeLocal(item.target_at));
    setMode(item.display_mode);
    onEdit();
  };

  const save = async () => {
    const clean = title.trim();
    const ms = parseDateTimeLocal(target);
    if (!clean || ms == null) return;
    await onSave({ title: clean, target_at: ms, display_mode: mode });
  };

  return (
    <div className={`cd-row card-inset ${past ? 'is-past' : ''} ${editing ? 'is-editing' : ''}`}>
      <div className="cd-row-main">
        <div className="cd-row-icon">
          <Hourglass />
        </div>
        <div className="grow">
          {editing ? (
            <div className="cd-edit">
              <div className="cd-edit-grid">
                <input
                  className="input sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  aria-label="Countdown title"
                />
                <input
                  type="datetime-local"
                  className="input sm"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  aria-label="Target date and time"
                />
              </div>
              <div className="row-between wrap gap-8">
                <Segmented<CountdownMode>
                  value={mode}
                  label="Display mode"
                  options={[
                    { value: 'days', label: 'Days' },
                    { value: 'hms', label: 'D H M S' },
                    { value: 'progress', label: '%' },
                  ]}
                  onChange={setMode}
                />
                <div className="row gap-6">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={onStopEdit}>
                    <X /> Cancel
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => void save()} disabled={!title.trim()}>
                    <Check /> Save
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="row gap-8 wrap">
                <span className="cd-row-title">{item.title}</span>
                {item.is_pinned === 1 && (
                  <span className="chip accent">
                    <Pin size={10} /> pinned
                  </span>
                )}
                {past && <span className="chip">passed</span>}
              </div>
              <div className="cd-row-meta">
                <CalendarClock size={12} /> {formatDateTime(item.target_at)}
                <span className="cd-meta-sep">·</span>
                {item.display_mode === 'days' ? 'days & hours' : item.display_mode === 'hms' ? 'days · hrs · min · sec' : 'progress bar'}
              </div>
            </>
          )}
        </div>
        {!editing && (
          <>
            <div className="cd-row-value">
              <span className="cd-big tnum" style={past ? { color: 'var(--text-3)' } : undefined}>
                {formatCountdown(now, item.display_mode, item.target_at, item.created_at)}
              </span>
              {item.display_mode === 'progress' && (
                <span className="cd-progress" aria-hidden="true">
                  <span style={{ width: `${elapsedPct}%` }} />
                </span>
              )}
            </div>
            <div className="cd-row-actions">
              <button
                type="button"
                className={`icon-btn sm ${item.is_pinned ? 'is-active' : ''}`}
                onClick={onPin}
                aria-label={item.is_pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                aria-pressed={item.is_pinned === 1}
                data-tip={item.is_pinned ? 'Unpin' : 'Pin to home'}
              >
                {item.is_pinned ? <PinOff /> : <Pin />}
              </button>
              <button type="button" className="icon-btn sm" onClick={begin} aria-label={`Edit ${item.title}`} data-tip="Edit">
                <Pencil />
              </button>
              <button
                type="button"
                className="icon-btn sm is-danger"
                onClick={onDelete}
                aria-label={`Delete ${item.title}`}
                data-tip="Delete"
              >
                <Trash2 />
              </button>
            </div>
          </>
        )}
      </div>
      {!editing && (
        <div className="cd-row-bar" aria-hidden="true">
          <span style={{ width: `${Math.max(elapsedPct, 0.5)}%` }} />
        </div>
      )}
    </div>
  );
}
