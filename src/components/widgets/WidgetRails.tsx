import { useRef, useState, type ComponentType, type DragEvent } from 'react';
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

export function WidgetRails() {
  const widgets = useApp((s) => s.settings.layout.widgets);
  const setWidgetRail = useApp((s) => s.setWidgetRail);
  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [overRail, setOverRail] = useState<RailSide | null>(null);

  const listFor = (rail: RailSide): WidgetId[] =>
    (Object.keys(WIDGET_COMPONENTS) as WidgetId[])
      .filter((id) => {
        const w = widgets[id];
        return w && w.visible && w.rail === rail;
      })
      .sort((a, b) => widgets[a].order - widgets[b].order || a.localeCompare(b));

  const finishDrag = () => {
    setDragId(null);
    setOverRail(null);
  };

  const handleDrop = async (rail: RailSide) => {
    const id = dragId;
    finishDrag();
    if (!id) return;
    if (widgets[id]?.rail !== rail) await setWidgetRail(id, rail);
  };

  return (
    <>
      {(['left', 'right'] as RailSide[]).map((rail) => {
        const items = listFor(rail);
        const showDrop = dragId != null;
        if (!items.length && !showDrop) return null;
        return (
          <div
            key={rail}
            className={`rail rail-${rail} ${showDrop ? 'is-dragging-active' : ''} ${overRail === rail ? 'is-drop-target' : ''}`}
            data-rail={rail}
            onDragOver={(event) => {
              if (!dragId) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              if (overRail !== rail) setOverRail(rail);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              if (overRail === rail) setOverRail(null);
            }}
            onDrop={(event) => {
              if (!dragId) return;
              event.preventDefault();
              void handleDrop(rail);
            }}
          >
            {items.map((id) => {
              const Widget = WIDGET_COMPONENTS[id];
              return (
                <RailWidget
                  key={id}
                  id={id}
                  rail={rail}
                  dragging={dragId === id}
                  onDragStart={() => setDragId(id)}
                  onDragEnd={finishDrag}
                >
                  <Widget />
                </RailWidget>
              );
            })}
            {showDrop && (
              <div className={`rail-drop-hint ${overRail === rail ? 'is-over' : ''}`}>
                {items.length ? 'Drop to move here' : `Drop on the ${rail} rail`}
              </div>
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
  dragging,
  onDragStart,
  onDragEnd,
  children,
}: {
  id: WidgetId;
  rail: RailSide;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  children: React.ReactNode;
}) {
  const setWidgetRail = useApp((s) => s.setWidgetRail);
  const wrapRef = useRef<HTMLDivElement>(null);

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `nook-widget:${id}`);
    onDragStart();
  };

  return (
    <div
      ref={wrapRef}
      className={`rail-widget ${dragging ? 'is-dragging' : ''}`}
      data-widget-id={id}
      onMouseDown={(event) => {
        // Only allow dragging when the gesture begins on the grip handle.
        const grip = (event.target as HTMLElement).closest('.widget-grip');
        wrapRef.current!.draggable = Boolean(grip);
      }}
      onTouchStart={(event) => {
        const grip = (event.target as HTMLElement).closest('.widget-grip');
        wrapRef.current!.draggable = Boolean(grip);
      }}
      onDragStart={handleDragStart}
      onDragEnd={() => {
        if (wrapRef.current) wrapRef.current.draggable = false;
        onDragEnd();
      }}
    >
      {children}
      <span
        className="widget-grip"
        role="button"
        tabIndex={0}
        aria-label={`Move widget — currently on ${rail} rail. Drag, or press Enter to switch rails.`}
        title="Drag to the other rail (or press Enter)"
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            void setWidgetRail(id, rail === 'left' ? 'right' : 'left');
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
