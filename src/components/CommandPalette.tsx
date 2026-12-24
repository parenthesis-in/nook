import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  CheckSquare,
  Clock,
  Command,
  CornerDownLeft,
  FolderPlus,
  Globe,
  Hourglass,
  Image,
  Leaf,
  Link2,
  ListChecks,
  Moon,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Quote,
  Rocket,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Sunrise,
  Timer,
  Volume2,
  Wallpaper,
} from 'lucide-react';
import { useApp } from '../app/store';
import { useDebouncedValue } from '../app/hooks';
import { looksLikeUrl, searchUrlFor } from '../app/browser';
import { db } from '../app/rpc';
import { prettyHost } from '../app/platform';
import { SEARCH_ENGINES } from '../shared/defaults';
import { UI_EVENTS, emitUi } from '../app/uiBus';
import type { LocalSearchResults } from '../shared/types';
import { Spinner } from './ui';
import { hueForString, monogramFor } from '../app/browser';

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  snippet?: string;
  icon: ReactNode;
  tag?: string;
  run: () => void | Promise<void>;
}

function renderSnippet(text: string): ReactNode {
  const parts = text.split(/(<mark>[\s\S]*?<\/mark>)/g);
  return parts.map((part, i) => {
    if (part.startsWith('<mark>') && part.endsWith('</mark>')) {
      return <mark key={i}>{part.slice(6, -7)}</mark>;
    }
    return <span key={i}>{part}</span>;
  });
}

function buildActions(): PaletteItem[] {
  const s = () => useApp.getState();
  const open = (modal: Parameters<ReturnType<typeof s>['setModal']>[0], tab?: string | null): (() => void) => () => s().setModal(modal, tab);

  return [
    {
      id: 'act-start-focus',
      group: 'Quick actions',
      title: 'Start focus session',
      subtitle: 'Begin a Pomodoro in one keystroke',
      icon: <Play />,
      tag: 'Focus',
      run: () => {
        void s().timerStart('focus');
      },
    },
    {
      id: 'act-focus-mode',
      group: 'Quick actions',
      title: 'Enter Focus Mode',
      subtitle: 'Full-screen timer with calm ambience',
      icon: <Sunrise />,
      tag: 'Focus',
      run: () => s().setFocusOverlay(true),
    },
    {
      id: 'act-new-note',
      group: 'Quick actions',
      title: 'New note',
      subtitle: 'Capture a thought with Markdown-lite',
      icon: <NotebookPen />,
      tag: 'Notes',
      run: async () => {
        const id = await s().createNote();
        s().setModal('notes');
        if (id != null) emitUi(UI_EVENTS.openNote, id);
      },
    },
    {
      id: 'act-new-task',
      group: 'Quick actions',
      title: 'Add a task',
      subtitle: 'Open the task board',
      icon: <Plus />,
      tag: 'Tasks',
      run: open('tasks'),
    },
    {
      id: 'act-capture-tabs',
      group: 'Quick actions',
      title: 'Stash all tabs in this window',
      subtitle: 'Save the current window as a restorable workspace',
      icon: <Archive />,
      tag: 'Stash',
      run: () => {
        void s().captureCurrentWindow();
      },
    },
    {
      id: 'act-cycle-quote',
      group: 'Quick actions',
      title: 'Show another quote',
      subtitle: 'Cycle the daily quote and mantra',
      icon: <Quote />,
      tag: 'Quotes',
      run: () => {
        void s().cycleQuote();
      },
    },
    {
      id: 'act-rotate-wallpaper',
      group: 'Quick actions',
      title: 'Rotate wallpaper',
      subtitle: 'Move to the next visible wallpaper',
      icon: <Image />,
      tag: 'Wallpaper',
      run: () => {
        void s().rotateWallpaper();
      },
    },
    {
      id: 'act-balance',
      group: 'Quick actions',
      title: 'Toggle Balance Mode',
      subtitle: 'Wind down and step away from the screen',
      icon: <Leaf />,
      tag: 'Balance',
      run: () => {
        void s().toggleBalanceManual();
      },
    },
    {
      id: 'nav-notes',
      group: 'Go to',
      title: 'Notes',
      subtitle: 'Notes, Markdown preview and revision history',
      icon: <StickyNote />,
      run: open('notes'),
    },
    {
      id: 'nav-tasks',
      group: 'Go to',
      title: 'Task board',
      subtitle: 'Lists, subtasks, due dates and priorities',
      icon: <ListChecks />,
      run: open('tasks'),
    },
    {
      id: 'nav-countdowns',
      group: 'Go to',
      title: 'Countdowns',
      subtitle: 'Days, hours and progress toward milestones',
      icon: <Hourglass />,
      run: open('countdowns'),
    },
    {
      id: 'nav-stash',
      group: 'Go to',
      title: 'Tab stash',
      subtitle: 'Capture and restore windows of tabs',
      icon: <Archive />,
      run: open('stash'),
    },
    {
      id: 'nav-launchers',
      group: 'Go to',
      title: 'Launchers',
      subtitle: 'Tab groups you can open in one click',
      icon: <Rocket />,
      run: open('launchers'),
    },
    {
      id: 'nav-sounds',
      group: 'Go to',
      title: 'Sound mixer',
      subtitle: 'Rain, campfire, forest, café and noise generators',
      icon: <Volume2 />,
      run: open('sounds'),
    },
    {
      id: 'nav-stats',
      group: 'Go to',
      title: 'Focus stats',
      subtitle: 'Heatmap, streaks and time focused',
      icon: <BarChart3 />,
      run: open('stats'),
    },
    {
      id: 'nav-wallpapers',
      group: 'Go to',
      title: 'Wallpaper gallery',
      subtitle: 'Upload, favorite, hide and adjust wallpapers',
      icon: <Wallpaper />,
      run: open('wallpapers'),
    },
    {
      id: 'nav-quotes',
      group: 'Go to',
      title: 'Quotes & mantras',
      subtitle: 'Manage your daily inspiration',
      icon: <Quote />,
      run: open('quotes'),
    },
    {
      id: 'nav-bookmarks',
      group: 'Go to',
      title: 'Bookmarks',
      subtitle: 'Browse the browser’s bookmarks',
      icon: <Bookmark />,
      run: open('bookmarks'),
    },
    {
      id: 'nav-timer-settings',
      group: 'Go to',
      title: 'Timer settings',
      subtitle: 'Pomodoro, Flowtime, chimes and auto-start',
      icon: <Timer />,
      run: open('timerSettings'),
    },
    {
      id: 'nav-settings',
      group: 'Go to',
      title: 'Settings',
      subtitle: 'Appearance, focus, privacy and data',
      icon: <Settings />,
      run: open('settings', 'general'),
    },
    {
      id: 'nav-settings-blocker',
      group: 'Go to',
      title: 'Focus Blocker settings',
      subtitle: 'Block distracting sites with declarativeNetRequest',
      icon: <Moon />,
      run: open('settings', 'blocker'),
    },
    {
      id: 'nav-settings-data',
      group: 'Go to',
      title: 'Data & privacy',
      subtitle: 'Backups, imports, SQLite inspector and reset',
      icon: <Settings />,
      run: open('settings', 'data'),
    },
  ];
}

export function CommandPalette() {
  const open = useApp((s) => s.paletteOpen);
  const setPaletteOpen = useApp((s) => s.setPaletteOpen);
  const settings = useApp((s) => s.settings);
  const quickLinks = useApp((s) => s.quickLinks);
  const openUrl = useApp((s) => s.openUrl);
  const openStash = useApp((s) => s.setModal);

  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [fts, setFts] = useState<{ q: string; res: LocalSearchResults } | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const debounced = useDebouncedValue(query, 130);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      setFts(null);
      setLoading(false);
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  useEffect(() => {
    const q = debounced.trim();
    if (!open || !q) {
      setFts(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    db.searchLocal(q)
      .then((res) => {
        if (cancelled) return;
        setFts({ q, res });
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFts({ q, res: { tasks: [], notes: [], stashes: [] } });
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim();
    const qLower = q.toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);
    const actions = buildActions();

    if (!q) {
      return actions.filter((a) => a.group === 'Quick actions' || ['nav-notes', 'nav-tasks', 'nav-stats', 'nav-settings'].includes(a.id));
    }

    const result: PaletteItem[] = [];
    const url = looksLikeUrl(q);
    if (url) {
      result.push({
        id: 'go-url',
        group: 'Open',
        title: `Go to ${prettyHost(url)}`,
        subtitle: url,
        icon: <Link2 />,
        tag: 'Open',
        run: async () => {
          await useApp.getState().openUrl(url);
        },
      });
    }

    const engineName = SEARCH_ENGINES[settings.search.engine]?.name ?? 'Google';
    const searchUrl = searchUrlFor(settings.search, q);
    result.push({
      id: 'web-search',
      group: 'Web',
      title: `Search ${engineName} for “${q}”`,
      subtitle: 'Leaves Nook — only happens when you choose it',
      icon: <Globe />,
      tag: 'Web',
      run: async () => {
        await useApp.getState().openUrl(searchUrl);
      },
    });

    const matchedActions = actions
      .filter((a) => {
        const hay = `${a.title} ${a.subtitle ?? ''} ${a.tag ?? ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 5);
    result.push(...matchedActions);

    const matchedLinks = quickLinks
      .filter((l) => tokens.every((t) => `${l.title} ${l.url} ${l.folder ?? ''}`.toLowerCase().includes(t)))
      .slice(0, 5);
    for (const link of matchedLinks) {
      result.push({
        id: `link-${link.id}`,
        group: 'Quick links',
        title: link.title,
        subtitle: prettyHost(link.url),
        icon: (
          <span
            className="dock-mono fav-mono"
            style={{ background: `hsl(${hueForString(link.url)} 34% 42%)`, width: 22, height: 22, fontSize: 10, borderRadius: 7 }}
          >
            {monogramFor(link.title, link.url)}
          </span>
        ),
        tag: 'Link',
        run: async () => {
          await useApp.getState().openUrl(link.url);
        },
      });
    }

    if (fts && fts.q === q) {
      for (const t of fts.res.tasks) {
        result.push({
          id: `task-${t.id}`,
          group: 'Tasks',
          title: t.title,
          subtitle: t.listName ?? 'Tasks',
          snippet: t.snippet,
          icon: <CheckSquare />,
          tag: 'Task',
          run: () => {
            openStash('tasks');
            window.setTimeout(() => emitUi(UI_EVENTS.editTask, t.id), 70);
          },
        });
      }
      for (const n of fts.res.notes) {
        result.push({
          id: `note-${n.id}`,
          group: 'Notes',
          title: n.title || 'Untitled note',
          subtitle: n.snippet ? undefined : 'Note',
          snippet: n.snippet,
          icon: <NotebookPen />,
          tag: 'Note',
          run: async () => {
            await useApp.getState().setActiveNote(n.id);
            openStash('notes');
            window.setTimeout(() => emitUi(UI_EVENTS.openNote, n.id), 70);
          },
        });
      }
      for (const st of fts.res.stashes) {
        result.push({
          id: `stash-${st.itemId}`,
          group: 'Stashed tabs',
          title: st.title,
          subtitle: `${st.stashName} · ${prettyHost(st.url)}`,
          icon: <Archive />,
          tag: 'Stash',
          run: () => {
            openStash('stash');
            window.setTimeout(() => emitUi(UI_EVENTS.openStash, st.stashId), 70);
          },
        });
      }
    }

    // Recent notes & quick links can also be jumped to by title fragment even before FTS resolves.
    if (!fts || fts.q !== q) {
      const { notes } = useApp.getState();
      for (const n of notes.filter((n) => tokens.every((t) => `${n.title} ${n.body_md}`.toLowerCase().includes(t))).slice(0, 3)) {
        result.push({
          id: `note-recent-${n.id}`,
          group: 'Notes',
          title: n.title || 'Untitled note',
          subtitle: 'Note',
          icon: <NotebookPen />,
          tag: 'Note',
          run: async () => {
            await useApp.getState().setActiveNote(n.id);
            openStash('notes');
          },
        });
      }
    }

    return result;
  }, [query, settings.search, quickLinks, fts, openStash]);

  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    setActive(0);
  }, [query, fts]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const close = () => setPaletteOpen(false);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    close();
    // Let the palette unmount before running navigation-ish actions.
    window.setTimeout(() => {
      void item.run();
    }, 0);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => (items.length ? (Math.min(i, items.length - 1) + 1) % items.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => (items.length ? (Math.min(i, items.length - 1) - 1 + items.length) % items.length : 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      execute(items[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  const q = query.trim();
  const showLoading = q.length > 0 && loading && !fts;
  let lastGroup = '';
  const rows: ReactNode[] = [];

  items.forEach((item, idx) => {
    if (item.group !== lastGroup) {
      lastGroup = item.group;
      rows.push(
        <div className="palette-group" key={`g-${item.group}-${idx}`}>
          {item.group}
        </div>,
      );
    }
    rows.push(
      <button
        key={item.id}
        type="button"
        data-idx={idx}
        className={`palette-item ${idx === activeIndex ? 'is-active' : ''}`}
        onMouseMove={() => {
          if (activeIndex !== idx) setActive(idx);
        }}
        onClick={() => execute(item)}
        role="option"
        aria-selected={idx === activeIndex}
      >
        <span className="palette-item-icon">{item.icon}</span>
        <span className="palette-item-main">
          <span className="palette-item-title">{item.title}</span>
          {item.snippet ? (
            <span className="palette-item-sub">{renderSnippet(item.snippet)}</span>
          ) : item.subtitle ? (
            <span className="palette-item-sub">{item.subtitle}</span>
          ) : null}
        </span>
        {item.tag && <span className="palette-item-tag">{item.tag}</span>}
        <CornerDownLeft size={13} className="enter-hint" />
      </button>,
    );
  });

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="palette glass-strong" onKeyDown={onKeyDown}>
        <div className="palette-input-row">
          <Search />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Search the web, jump to notes, tasks or stashed tabs…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            aria-label="Search or run a command"
            role="combobox"
            aria-expanded="true"
            aria-controls="nook-palette-results"
          />
          {showLoading ? <Spinner size={14} /> : <span className="kbd palette-esc" onClick={close}>Esc</span>}
        </div>

        <div className="palette-results scroll-y" ref={listRef} id="nook-palette-results" role="listbox">
          {rows.length ? (
            rows
          ) : (
            <div className="palette-empty">
              {showLoading ? (
                'Searching your local notes, tasks and stashes…'
              ) : (
                <>
                  No local matches for “{q}”.
                  <br />
                  Press <span className="kbd">↵</span> to search the web.
                </>
              )}
            </div>
          )}
        </div>

        <div className="palette-foot">
          <div className="pf-keys">
            <span>
              <span className="kbd">↑</span>
              <span className="kbd">↓</span> navigate
            </span>
            <span>
              <span className="kbd">↵</span> open
            </span>
            <span>
              <span className="kbd">esc</span> close
            </span>
          </div>
          <span className="row" style={{ gap: 5 }}>
            <Command size={12} /> local full-text search · FTS5
          </span>
        </div>
      </div>
    </div>
  );
}

// keep referenced icon imports intentional
void Clock;
void Pause;
void Sparkles;
void NotebookPen;
void FolderPlus;
