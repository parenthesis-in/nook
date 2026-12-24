import { Fragment, useState, type ComponentType, type DragEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { useApp } from '../../app/store';
import type { WidgetId } from '../../shared/types';
import { TasksWidget } from './TasksWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import { NotesWidget } from './NotesWidget';
import { CountdownsWidget } from './CountdownsWidget';
import { SoundWidget } from './SoundWidget';
import { LaunchersWidget } from './LaunchersWidget';

const WIDGET_COMPONENTS: Record<WidgetId, ComponentType> = {
  tasks: TasksWidget,
  focusTimer: FocusTimerWidget,
  notes: NotesWidget,
  countdowns: CountdownsWidget,
  soundscapes: SoundWidget,
  tabGroups: LaunchersWidget,
};

type RailSide = 'left' | 'right';

interface DropTarget {
  rail: RailSide;
  /** Insertion index among the other widgets on that rail. */
  index: number;
}

export function WidgetRails() {
  const widgets = useApp((s) => s.settings.layout.widgets);
  const moveWidgetTo = useApp((s) => s.moveWidgetTo);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const listFor = (rail: RailSide): WidgetId[] =>
    (Object.keys(WIDGET_COMPONENTS) as WidgetId[])
      .filter((id) => {
        const w = widgets[id];
        return w && w.visible && w.rail === rail;
      })
      .sort((a, b) => widgets[a].order - widgets[b].order || a.localeCompare(b));

  const finishDrag = () => {
    setDragId(null);
    setDropTarget(null);
  };

  const handleDrop = async (rail: RailSide, index: number) => {
    const id = dragId;
    finishDrag();
    if (!id) return;
    await moveWidgetTo(id, rail, index);
  };

  const targetFromPointer = (event: DragEvent<HTMLDivElement>, rail: RailSide, overId: WidgetId): DropTarget => {
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    const base = listFor(rail).filter((id) => id !== dragId);
    const pos = base.indexOf(overId);
    return { rail, index: pos < 0 ? base.length : pos + (after ? 1 : 0) };
  };

  return (
    <>
      {(['left', 'right'] as RailSide[]).map((rail) => {
        const items = listFor(rail);
        const showDrop = dragId != null;
        if (!items.length && !showDrop) return null;

        const baseItems = showDrop ? items.filter((id) => id !== dragId) : items;
        const activeTarget = showDrop && dropTarget?.rail === rail ? dropTarget : null;
        const insertAt = activeTarget ? Math.max(0, Math.min(activeTarget.index, baseItems.length)) : -1;
        const lineBeforeId = insertAt >= 0 && insertAt < baseItems.length ? baseItems[insertAt] : null;
        const lineAtEnd = insertAt === baseItems.length;

        return (
          <div
            key={rail}
            className={`rail rail-${rail} ${showDrop ? 'is-dragging-active' : ''} ${activeTarget ? 'is-drop-target' : ''}`}
            data-rail={rail}
            onDragOver={(event) => {
              if (!dragId) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              // Gaps inside the rail bubble here with the rail as the target.
              // Keep the current insertion point so the indicator doesn't jump.
              if (event.target === event.currentTarget) {
                setDropTarget((prev) => (prev && prev.rail === rail ? prev : { rail, index: baseItems.length }));
              }
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              if (dropTarget?.rail === rail) setDropTarget(null);
            }}
            onDrop={(event) => {
              if (!dragId) return;
              event.preventDefault();
              const target = dropTarget?.rail === rail ? dropTarget : { rail, index: baseItems.length };
              void handleDrop(target.rail, target.index);
            }}
          >
            {items.map((id) => {
              const Widget = WIDGET_COMPONENTS[id];
              const indexInRail = items.indexOf(id);
              return (
                <Fragment key={id}>
                  {lineBeforeId === id && <div className="rail-drop-line" aria-hidden="true" />}
                  <RailWidget
                    id={id}
                    rail={rail}
                    indexInRail={indexInRail}
                    railCount={items.length}
                    dragging={dragId === id}
                    onDragStart={() => setDragId(id)}
                    onDragEnd={finishDrag}
                    onDragOverWidget={(event) => {
                      if (!dragId || dragId === id) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = 'move';
                      setDropTarget(targetFromPointer(event, rail, id));
                    }}
                    onDropOnWidget={(event) => {
                      if (!dragId) return;
                      event.preventDefault();
                      event.stopPropagation();
                      const target = targetFromPointer(event, rail, id);
                      void handleDrop(target.rail, target.index);
                    }}
                  >
                    <Widget />
                  </RailWidget>
                </Fragment>
              );
            })}
            {lineAtEnd && <div className="rail-drop-line is-end" aria-hidden="true" />}
            {showDrop && !items.length && (
              <div className={`rail-drop-hint ${activeTarget ? 'is-over' : ''}`}>Drop on the {rail} rail</div>
            )}
          </div>
        );
      })}
    </>
  );
}

function RailWidget({
  id,
  rail,
  indexInRail,
  railCount,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOverWidget,
  onDropOnWidget,
  children,
}: {
  id: WidgetId;
  rail: RailSide;
  indexInRail: number;
  railCount: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOverWidget: (event: DragEvent<HTMLDivElement>) => void;
  onDropOnWidget: (event: DragEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}) {
  const setWidgetRail = useApp((s) => s.setWidgetRail);
  const moveWidgetTo = useApp((s) => s.moveWidgetTo);

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    // The whole widget card is draggable, except its interactive controls
    // (buttons, inputs, switches, links) and the grip handle itself always works.
    const target = event.target as Element | null;
    // Let nested draggable items (e.g. task rows reordering inside the Tasks
    // widget) handle their own drag gesture.
    const nestedDraggable = target?.closest('[draggable="true"]');
    if (nestedDraggable && nestedDraggable !== event.currentTarget) return;
    const fromGrip = Boolean(target?.closest('.widget-grip'));
    const interactive = target?.closest(
      'button, a, input, textarea, select, option, label, [contenteditable="true"], [role="button"]:not(.widget-grip), [role="switch"], [role="slider"]',
    );
    if (interactive && !fromGrip) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `nook-widget:${id}`);
    onDragStart();
  };

  const moveWithinRail = (delta: number) => {
    const next = Math.max(0, Math.min(railCount - 1, indexInRail + delta));
    if (next !== indexInRail) void moveWidgetTo(id, rail, next);
  };

  return (
    <div
      className={`rail-widget ${dragging ? 'is-dragging' : ''}`}
      data-widget-id={id}
      draggable
      onDragStart={handleDragStart}
      onDragOver={onDragOverWidget}
      onDrop={onDropOnWidget}
      onDragEnd={onDragEnd}
    >
      {children}
      <span
        className="widget-grip"
        role="button"
        tabIndex={0}
        aria-label={`Drag to reorder or move this widget (${rail} rail, position ${indexInRail + 1} of ${railCount}). Arrow keys reorder, Enter switches rails.`}
        title="Drag to reorder or move to the other rail · ↑/↓ reorder · Enter switches rails"
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            void setWidgetRail(id, rail === 'left' ? 'right' : 'left');
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            moveWithinRail(-1);
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            moveWithinRail(1);
          }
        }}
      >
        <GripVertical size={13} />
      </span>
    </div>
  );
}

/** Small helper for the Settings widget manager. */
export function WidgetPreviewList() {
  return null;
}
