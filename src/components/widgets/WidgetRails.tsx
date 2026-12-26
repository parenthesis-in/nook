import { Fragment, useEffect, useRef, useState, type ComponentType, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical } from 'lucide-react';
import { useApp } from '../../app/store';
import { WIDGET_META } from '../../shared/defaults';
import type { WidgetId } from '../../shared/types';
import { TasksWidget } from './TasksWidget';
import { FocusTimerWidget } from './FocusTimerWidget';
import { TopSitesWidget } from './TopSitesWidget';
import { NotesWidget } from './NotesWidget';
import { CountdownsWidget } from './CountdownsWidget';
import { SoundWidget } from './SoundWidget';
import { LaunchersWidget } from './LaunchersWidget';

const WIDGET_COMPONENTS: Record<WidgetId, ComponentType> = {
  tasks: TasksWidget,
  focusTimer: FocusTimerWidget,
  topSites: TopSitesWidget,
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

interface PendingDrag {
  id: WidgetId;
  pointerId: number;
  startX: number;
  startY: number;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, textarea, select, option, label, [contenteditable="true"], [role="button"]:not(.widget-grip), [role="switch"], [role="slider"]';
const DRAG_THRESHOLD_PX = 6;

/**
 * Pointer-driven drag for widget cards.
 *
 * Unlike native HTML5 drag-and-drop, this tracks the pointer on window, picks
 * the nearest rail and insertion point from real layout geometry, and commits
 * on pointerup anywhere on the page — so a drop can never be silently ignored
 * because the pointer left a small rail element. It also works for touch/pen
 * when dragging from the visible grip handle.
 */
function computeDropTarget(clientX: number, clientY: number, dragId: WidgetId): DropTarget | null {
  const rails = Array.from(document.querySelectorAll<HTMLElement>('.rail'));
  if (!rails.length) return null;

  let bestRail: HTMLElement | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const railEl of rails) {
    const rect = railEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const dx = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0;
    const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      bestRail = railEl;
    }
  }
  if (!bestRail) return null;
  const rail = bestRail.dataset.rail;
  if (rail !== 'left' && rail !== 'right') return null;

  const others = Array.from(bestRail.querySelectorAll<HTMLElement>('.rail-widget')).filter(
    (el) => el.dataset.widgetId !== dragId,
  );
  let index = others.length;
  for (let i = 0; i < others.length; i++) {
    const rect = others[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      index = i;
      break;
    }
  }
  return { rail, index };
}

export function WidgetRails() {
  const widgets = useApp((s) => s.settings.layout.widgets);
  const moveWidgetTo = useApp((s) => s.moveWidgetTo);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<PendingDrag | null>(null);
  const dragIdRef = useRef<WidgetId | null>(null);
  const ghostPosRef = useRef({ x: 0, y: 0 });
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      document.body.classList.remove('nook-widget-dragging');
    };
  }, []);

  const listFor = (rail: RailSide): WidgetId[] =>
    (Object.keys(WIDGET_COMPONENTS) as WidgetId[])
      .filter((id) => {
        const w = widgets[id];
        return w && w.visible && w.rail === rail;
      })
      .sort((a, b) => widgets[a].order - widgets[b].order || a.localeCompare(b));

  const finishDrag = () => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    pendingRef.current = null;
    dragIdRef.current = null;
    setDragId(null);
    setDropTarget(null);
    document.body.classList.remove('nook-widget-dragging');
  };

  const beginWidgetDrag = (id: WidgetId, event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragIdRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.target as Element | null;
    if (!target) return;

    // Touch and pen users drag from the (large) grip so the rest of the card
    // remains free for scrolling.
    const fromGrip = Boolean(target.closest('.widget-grip'));
    if (event.pointerType !== 'mouse' && !fromGrip) return;

    // Let nested draggables (e.g. task rows) and interactive controls keep
    // their own gestures.
    const nestedDraggable = target.closest('[draggable="true"]');
    if (nestedDraggable) return;
    if (target.closest(INTERACTIVE_SELECTOR) && !fromGrip) return;

    pendingRef.current = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
    ghostPosRef.current = { x: event.clientX + 14, y: event.clientY - 20 };

    const onPointerMove = (ev: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending || ev.pointerId !== pending.pointerId) return;
      if (!dragIdRef.current) {
        const dx = ev.clientX - pending.startX;
        const dy = ev.clientY - pending.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        dragIdRef.current = pending.id;
        setDragId(pending.id);
        document.body.classList.add('nook-widget-dragging');
      }
      ev.preventDefault();
      ghostPosRef.current = { x: ev.clientX + 14, y: ev.clientY - 20 };
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate3d(${ghostPosRef.current.x}px, ${ghostPosRef.current.y}px, 0)`;
      }
      const next = computeDropTarget(ev.clientX, ev.clientY, pending.id);
      setDropTarget((prev) => (prev && next && prev.rail === next.rail && prev.index === next.index ? prev : next));
    };

    const finish = async (ev: PointerEvent, cancelled: boolean) => {
      const pending = pendingRef.current;
      if (!pending || ev.pointerId !== pending.pointerId) return;
      const activeId = dragIdRef.current;
      const drop = activeId && !cancelled ? computeDropTarget(ev.clientX, ev.clientY, activeId) : null;
      finishDrag();
      if (activeId && drop) {
        await moveWidgetTo(activeId, drop.rail, drop.index);
      }
    };

    const onPointerUp = (ev: PointerEvent) => void finish(ev, false);
    const onPointerCancel = (ev: PointerEvent) => void finish(ev, true);
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && dragIdRef.current) {
        ev.preventDefault();
        finishDrag();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);

    cleanupRef.current = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
    };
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
                    onPointerDownWidget={(event) => beginWidgetDrag(id, event)}
                  >
                    <Widget />
                  </RailWidget>
                </Fragment>
              );
            })}
            {lineAtEnd && <div className="rail-drop-line is-end" aria-hidden="true" />}
            {showDrop && !items.length && <div className={`rail-drop-hint ${activeTarget ? 'is-over' : ''}`}>Drop on the {rail} rail</div>}
          </div>
        );
      })}
      {dragId && (
        <div
          ref={ghostRef}
          className="widget-drag-ghost"
          style={{ transform: `translate3d(${ghostPosRef.current.x}px, ${ghostPosRef.current.y}px, 0)` }}
          aria-hidden="true"
        >
          <GripVertical size={13} />
          <span>{WIDGET_META[dragId]?.name ?? 'Widget'}</span>
          <em>Drop on a rail</em>
        </div>
      )}
    </>
  );
}

function RailWidget({
  id,
  rail,
  indexInRail,
  railCount,
  dragging,
  onPointerDownWidget,
  children,
}: {
  id: WidgetId;
  rail: RailSide;
  indexInRail: number;
  railCount: number;
  dragging: boolean;
  onPointerDownWidget: (event: ReactPointerEvent<HTMLDivElement>) => void;
  children: React.ReactNode;
}) {
  const setWidgetRail = useApp((s) => s.setWidgetRail);
  const moveWidgetTo = useApp((s) => s.moveWidgetTo);

  const moveWithinRail = (delta: number) => {
    const next = Math.max(0, Math.min(railCount - 1, indexInRail + delta));
    if (next !== indexInRail) void moveWidgetTo(id, rail, next);
  };

  return (
    <div
      className={`rail-widget ${dragging ? 'is-dragging' : ''}`}
      data-widget-id={id}
      onPointerDown={onPointerDownWidget}
    >
      {children}
      <span
        className="widget-grip"
        role="button"
        tabIndex={0}
        aria-label={`Drag to reorder or move this widget (${rail} rail, position ${indexInRail + 1} of ${railCount}). Arrow keys reorder, Enter switches rails.`}
        title="Drag a widget to move or reorder it · ↑/↓ reorder · Enter switches rails"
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
