import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  Folder,
  Hourglass,
  Image,
  ListChecks,
  Maximize2,
  NotebookPen,
  Plus,
  Quote,
  Rocket,
  Settings,
  StickyNote,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useApp } from '../app/store';
import { hueForString, monogramFor } from '../app/browser';
import { normalizeUrlInput } from '../app/platform';
import type { ModalName, QuickLink } from '../shared/types';
import { Popover } from './Popover';

interface DockTool {
  id: string;
  label: string;
  icon: React.ReactNode;
  action: () => void;
}

export function Dock() {
  const showDock = useApp((s) => s.settings.layout.showDock);
  const showLabels = useApp((s) => s.settings.layout.showDockLabels);
  const quickLinks = useApp((s) => s.quickLinks);
  const setModal = useApp((s) => s.setModal);
  const setFocusOverlay = useApp((s) => s.setFocusOverlay);
  const addQuickLink = useApp((s) => s.addQuickLink);
  const deleteQuickLink = useApp((s) => s.deleteQuickLink);
  const reorderQuickLinks = useApp((s) => s.reorderQuickLinks);
  const openUrl = useApp((s) => s.openUrl);

  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const [folderOpen, setFolderOpen] = useState<string | null>(null);
  const folderRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [dragLinkId, setDragLinkId] = useState<number | null>(null);
  const [linkDrop, setLinkDrop] = useState<{ id: number; after: boolean } | null>(null);

  const links = useMemo(() => [...quickLinks].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id), [quickLinks]);
  const loose = links.filter((l) => !l.folder);
  const folders = useMemo(() => {
    const map = new Map<string, QuickLink[]>();
    for (const l of links) {
      if (!l.folder) continue;
      const arr = map.get(l.folder) ?? [];
      arr.push(l);
      map.set(l.folder, arr);
    }
    return Array.from(map.entries());
  }, [links]);

  if (!showDock) return null;

  const finishLinkDrag = () => {
    setDragLinkId(null);
    setLinkDrop(null);
  };

  const nearestLooseLink = (clientX: number, clientY: number, nav: HTMLElement): { id: number; after: boolean } | null => {
    const els = Array.from(nav.querySelectorAll<HTMLElement>('.dock-item[draggable="true"]')).filter(
      (el) => Number(el.dataset.linkId) !== dragLinkId,
    );
    let best: { id: number; rect: DOMRect } | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(clientX - (rect.left + rect.width / 2)) + Math.abs(clientY - (rect.top + rect.height / 2)) * 0.3;
      if (dist < bestDist) {
        bestDist = dist;
        best = { id: Number(el.dataset.linkId), rect };
      }
    }
    if (!best) return null;
    return { id: best.id, after: looseDropAfter(best.id) };
  };

  /** Dragging toward a later link inserts after it; dragging back inserts before it. */
  const looseDropAfter = (targetId: number): boolean => {
    const sourceIdx = loose.findIndex((l) => l.id === dragLinkId);
    const targetIdx = loose.findIndex((l) => l.id === targetId);
    return sourceIdx >= 0 && targetIdx >= 0 ? sourceIdx < targetIdx : true;
  };

  const handleLooseDrop = async (target?: { id: number; after: boolean }) => {
    const sourceId = dragLinkId;
    const drop = target ?? linkDrop;
    finishLinkDrag();
    if (!sourceId || !drop || drop.id === sourceId) return;
    const looseIds = loose.map((l) => l.id);
    const from = looseIds.indexOf(sourceId);
    if (from < 0) return;
    looseIds.splice(from, 1);
    const targetPos = looseIds.indexOf(drop.id);
    if (targetPos < 0) return;
    looseIds.splice(targetPos + (drop.after ? 1 : 0), 0, sourceId);
    // Keep folder-assigned links in their existing order slots; only the loose links move.
    const queue = [...looseIds];
    const fullOrder = links.map((l) => (l.folder ? l.id : (queue.shift() as number)));
    await reorderQuickLinks(fullOrder);
  };

  const tools: DockTool[] = [
    { id: 'focus', label: 'Focus mode', icon: <Maximize2 />, action: () => setFocusOverlay(true) },
    { id: 'notes', label: 'Notes', icon: <StickyNote />, action: () => setModal('notes') },
    { id: 'tasks', label: 'Task board', icon: <ListChecks />, action: () => setModal('tasks') },
    { id: 'countdowns', label: 'Countdowns', icon: <Hourglass />, action: () => setModal('countdowns') },
    { id: 'stash', label: 'Tab stash', icon: <Archive />, action: () => setModal('stash') },
    { id: 'launchers', label: 'Launchers', icon: <Rocket />, action: () => setModal('launchers') },
    { id: 'sounds', label: 'Sound mixer', icon: <Volume2 />, action: () => setModal('sounds') },
    { id: 'stats', label: 'Focus stats', icon: <BarChart3 />, action: () => setModal('stats') },
    { id: 'wallpapers', label: 'Wallpapers', icon: <Image />, action: () => setModal('wallpapers') },
    { id: 'quotes', label: 'Quotes & mantras', icon: <Quote />, action: () => setModal('quotes') },
    { id: 'bookmarks', label: 'Bookmarks', icon: <Bookmark />, action: () => setModal('bookmarks') },
    { id: 'settings', label: 'Settings', icon: <Settings />, action: () => setModal('settings') },
  ];

  const closeAdd = () => setAddOpen(false);

  return (
    <div className="dock-wrap">
      <nav
        className={`dock glass-strong ${showLabels ? 'has-labels' : ''}`}
        aria-label="Dock"
        onDragOver={(event) => {
          if (dragLinkId == null) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          const next = nearestLooseLink(event.clientX, event.clientY, event.currentTarget);
          if (next) setLinkDrop((prev) => (prev && prev.id === next.id && prev.after === next.after ? prev : next));
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setLinkDrop(null);
        }}
        onDrop={(event) => {
          if (dragLinkId == null) return;
          event.preventDefault();
          const target = nearestLooseLink(event.clientX, event.clientY, event.currentTarget);
          void handleLooseDrop(target ?? undefined);
        }}
      >
        {loose.map((link) => (
          <DockLinkButton
            key={link.id}
            link={link}
            showLabels={showLabels}
            onOpen={() => void openUrl(link.url)}
            dragging={dragLinkId === link.id}
            dropPosition={
              dragLinkId != null && dragLinkId !== link.id && linkDrop?.id === link.id
                ? linkDrop.after
                  ? 'after'
                  : 'before'
                : null
            }
            onDragStart={() => {
              setDragLinkId(link.id);
              setLinkDrop(null);
            }}
            onDragOver={(event) => {
              if (dragLinkId == null || dragLinkId === link.id) return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = 'move';
              const after = looseDropAfter(link.id);
              setLinkDrop((prev) => (prev && prev.id === link.id && prev.after === after ? prev : { id: link.id, after }));
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void handleLooseDrop({ id: link.id, after: looseDropAfter(link.id) });
            }}
            onDragEnd={finishLinkDrag}
          />
        ))}
        {folders.map(([folder, items]) => (
          <button
            key={folder}
            ref={(el) => {
              folderRefs.current[folder] = el;
            }}
            type="button"
            className={`dock-item dock-folder-btn ${folderOpen === folder ? 'is-open' : ''}`}
            onClick={() => setFolderOpen((cur) => (cur === folder ? null : folder))}
            aria-label={`Folder ${folder} (${items.length} links)`}
            aria-expanded={folderOpen === folder}
            data-tip={showLabels ? undefined : folder}
          >
            <Folder />
            {showLabels && <span className="dock-label">{folder}</span>}
          </button>
        ))}

        <button
          ref={addRef}
          type="button"
          className="dock-item dock-add-btn"
          onClick={() => setAddOpen((v) => !v)}
          aria-label="Add quick link"
          aria-expanded={addOpen}
          data-tip={showLabels ? undefined : 'Add a quick link'}
        >
          <Plus />
          {showLabels && <span className="dock-label">Add</span>}
        </button>

        <span className="dock-sep" aria-hidden="true" />

        {tools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className="dock-item"
            onClick={tool.action}
            aria-label={tool.label}
            data-tip={showLabels ? undefined : tool.label}
          >
            {tool.icon}
            {showLabels && <span className="dock-label">{tool.label.split(' ')[0]}</span>}
          </button>
        ))}
      </nav>

      {folders.map(([folder, items]) => (
        <Popover
          key={folder}
          open={folderOpen === folder}
          anchorRef={{ current: folderRefs.current[folder] ?? null }}
          onClose={() => setFolderOpen(null)}
          align="center"
          side="top"
          width={236}
          className="dock-folder-pop"
        >
          <div className="menu-label">{folder}</div>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="menu-item"
              onClick={() => {
                setFolderOpen(null);
                void openUrl(item.url);
              }}
            >
              <span className="dock-mono" style={{ background: `hsl(${hueForString(item.url)} 34% 42%)`, width: 20, height: 20, fontSize: 10 }}>
                {monogramFor(item.title, item.url)}
              </span>
              <span className="grow truncate">{item.title}</span>
            </button>
          ))}
        </Popover>
      ))}

      <Popover open={addOpen} anchorRef={addRef} onClose={closeAdd} align="center" side="top" width={336} className="dock-pop">
        <DockAddForm
          existingFolders={folders.map(([f]) => f)}
          onAdd={async (title, url, folder) => {
            const before = useApp.getState().quickLinks.length;
            await addQuickLink({ title, url, folder });
            if (useApp.getState().quickLinks.length > before) return true;
            return false;
          }}
        />
        {links.length > 0 && (
          <div className="dp-list">
            <div className="menu-label" style={{ padding: '0 4px 4px' }}>
              Quick links · drag to reorder
            </div>
            <DockLinkManager
              links={links}
              onDelete={(id) => void deleteQuickLink(id)}
              onOpen={(url) => {
                closeAdd();
                void openUrl(url);
              }}
              onReorder={(ids) => void reorderQuickLinks(ids)}
            />
          </div>
        )}
        <div className="dp-hint">
          Everything opens in a new tab. Tip: folders group links into a single dock button.
        </div>
      </Popover>
    </div>
  );
}

function DockLinkButton({
  link,
  showLabels,
  onOpen,
  dragging,
  dropPosition,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  link: QuickLink;
  showLabels: boolean;
  onOpen: () => void;
  dragging: boolean;
  dropPosition: 'before' | 'after' | null;
  onDragStart: () => void;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void;
  onDrop: (event: DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
}) {
  const hasIcon = link.icon && /^(https?:|data:image\/)/.test(link.icon);
  return (
    <button
      type="button"
      className={`dock-item ${dragging ? 'is-dragging' : ''} ${dropPosition === 'before' ? 'is-drop-before' : ''} ${
        dropPosition === 'after' ? 'is-drop-after' : ''
      }`}
      data-link-id={link.id}
      draggable
      onClick={onOpen}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', `nook-quicklink:${link.id}`);
        onDragStart();
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      aria-label={`Open ${link.title}`}
      title="Drag to reorder"
      data-tip={showLabels ? undefined : link.title}
    >
      {hasIcon ? (
        <img
          src={link.icon!}
          alt=""
          width={26}
          height={26}
          style={{ borderRadius: 8, objectFit: 'cover' }}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      ) : (
        <span
          className="dock-mono fav-mono"
          style={{ background: `hsl(${hueForString(link.url)} 34% 42%)` }}
          aria-hidden="true"
        >
          {link.icon && link.icon.length <= 2 ? link.icon : monogramFor(link.title, link.url)}
        </span>
      )}
      {showLabels && <span className="dock-label">{link.title}</span>}
    </button>
  );
}

function DockAddForm({
  existingFolders,
  onAdd,
}: {
  existingFolders: string[];
  onAdd: (title: string, url: string, folder: string | null) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folder, setFolder] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!normalizeUrlInput(url)) {
      setError('That doesn’t look like a valid link.');
      return;
    }
    setBusy(true);
    const ok = await onAdd(title.trim(), url.trim(), folder.trim() || null);
    setBusy(false);
    if (ok) {
      setTitle('');
      setUrl('');
      setError('');
    }
  };

  return (
    <form className="dp-form" onSubmit={submit}>
      <h4>Add a quick link</h4>
      <div className="dp-row">
        <input
          className="input sm"
          placeholder="Title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Link title"
          maxLength={40}
        />
      </div>
      <div className="dp-row">
        <input
          className="input sm"
          placeholder="example.com or full URL"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError('');
          }}
          aria-label="Link URL"
          autoFocus
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !url.trim()}>
          Add
        </button>
      </div>
      <div className="dp-row">
        <input
          className="input sm"
          placeholder="Folder (optional)"
          value={folder}
          onChange={(e) => setFolder(e.target.value)}
          aria-label="Folder name"
          list="nook-dock-folders"
          maxLength={24}
        />
        <datalist id="nook-dock-folders">
          {existingFolders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </div>
      {error && <div className="field-error">{error}</div>}
    </form>
  );
}

function DockLinkManager({
  links,
  onDelete,
  onOpen,
  onReorder,
}: {
  links: QuickLink[];
  onDelete: (id: number) => void;
  onOpen: (url: string) => void;
  onReorder: (orderedIds: number[]) => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [overId, setOverId] = useState<number | null>(null);

  const handleDrop = (event: DragEvent, targetId: number) => {
    event.preventDefault();
    const sourceId = dragId ?? Number(event.dataTransfer.getData('text/plain'));
    setDragId(null);
    setOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const ids = links.map((l) => l.id);
    const from = ids.indexOf(sourceId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    onReorder(ids);
  };

  return (
    <>
      {links.map((l) => (
        <div
          key={l.id}
          className={`dp-item ${dragId === l.id ? 'is-dragging' : ''}`}
          draggable
          onDragStart={(e) => {
            setDragId(l.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(l.id));
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (overId !== l.id) setOverId(l.id);
          }}
          onDrop={(e) => handleDrop(e, l.id)}
          onDragEnd={() => {
            setDragId(null);
            setOverId(null);
          }}
          style={overId === l.id && dragId !== l.id ? { boxShadow: 'inset 0 2px 0 var(--accent)' } : undefined}
        >
          <span
            className="dock-mono fav-mono"
            style={{ background: `hsl(${hueForString(l.url)} 34% 42%)`, width: 20, height: 20, fontSize: 10, borderRadius: 6 }}
            aria-hidden="true"
          >
            {monogramFor(l.title, l.url)}
          </span>
          <button type="button" className="dp-title grow truncate" style={{ textAlign: 'left' }} onClick={() => onOpen(l.url)}>
            {l.title}
          </button>
          {l.folder && <span className="dp-folder">{l.folder}</span>}
          <button type="button" className="icon-btn xs is-danger" onClick={() => onDelete(l.id)} aria-label={`Delete ${l.title}`}>
            <Trash2 />
          </button>
        </div>
      ))}
    </>
  );
}

export type { ModalName };
