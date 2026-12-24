import { useCallback, useEffect } from 'react';
import { useApp } from './store';
import { ACCENTS, FONT_PAIRS } from '../shared/defaults';
import { WallpaperLayer } from '../components/WallpaperLayer';
import { TopBar } from '../components/TopBar';
import { CountdownChips } from '../components/CountdownChips';
import { WidgetRails } from '../components/widgets/WidgetRails';
import { Hero } from '../components/Hero';
import { QuoteBlock } from '../components/QuoteBlock';
import { Dock } from '../components/Dock';
import { CommandPalette } from '../components/CommandPalette';
import { FocusOverlay } from '../components/FocusOverlay';
import { BalanceOverlay, useBalanceActive } from '../components/BalanceOverlay';
import { Toasts } from '../components/Toasts';
import { Logo } from '../components/ui';
import { TasksModal } from '../components/modals/TasksModal';
import { NotesModal } from '../components/modals/NotesModal';
import { CountdownsModal } from '../components/modals/CountdownsModal';
import { StashModal } from '../components/modals/StashModal';
import { LaunchersModal } from '../components/modals/LaunchersModal';
import { SoundsModal } from '../components/modals/SoundsModal';
import { StatsModal } from '../components/modals/StatsModal';
import { SettingsModal } from '../components/modals/SettingsModal';
import { WallpapersModal } from '../components/modals/WallpapersModal';
import { QuotesModal } from '../components/modals/QuotesModal';
import { BookmarksModal } from '../components/modals/BookmarksModal';
import { TimerSettingsModal } from '../components/modals/TimerSettingsModal';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(231, 167, 108, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Applies accent palette, font pairing and contrast mode to the document root. */
function useTheme() {
  const accent = useApp((s) => s.settings.layout.accent);
  const fontPair = useApp((s) => s.settings.layout.fontPair);
  const contrastBoost = useApp((s) => s.settings.layout.contrastBoost);

  useEffect(() => {
    const root = document.documentElement;
    const a = ACCENTS[accent] ?? ACCENTS.sunrise;
    root.style.setProperty('--accent', a.accent);
    root.style.setProperty('--accent-soft', a.accentSoft);
    root.style.setProperty('--accent-deep', a.accentDeep);
    root.style.setProperty('--accent-10', hexToRgba(a.accent, 0.12));
    root.style.setProperty('--accent-20', hexToRgba(a.accent, 0.24));
    root.style.setProperty('--accent-35', hexToRgba(a.accent, 0.36));
    root.style.setProperty('--accent-ink', '#1c1610');
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    const f = FONT_PAIRS[fontPair] ?? FONT_PAIRS.sans;
    root.style.setProperty('--font-ui', f.ui);
    root.style.setProperty('--font-display', f.display);
    root.style.setProperty('--font-quote', f.quote);
    root.style.setProperty('--font-mono', f.mono);
    root.dataset.fontPair = fontPair;
  }, [fontPair]);

  useEffect(() => {
    document.documentElement.dataset.contrast = contrastBoost ? 'boost' : 'normal';
  }, [contrastBoost]);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest('[contenteditable="true"]')) return true;
  return false;
}

function useGlobalHotkeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.altKey) return;
      const key = event.key.toLowerCase();
      const state = useApp.getState();

      // ⌘/Ctrl+K — command palette
      if (key === 'k' && !event.shiftKey && !event.isComposing) {
        if (state.modal) return; // modal dialogs own the keyboard
        event.preventDefault();
        event.stopPropagation();
        state.setPaletteOpen(!state.paletteOpen);
        return;
      }

      // ⌘/Ctrl+Shift+F — toggle Focus Mode
      if (key === 'f' && event.shiftKey) {
        if (state.modal || state.paletteOpen || isEditableTarget(event.target)) return;
        event.preventDefault();
        event.stopPropagation();
        state.setFocusOverlay(!state.focusOverlay);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function BootScreen() {
  return (
    <div className="boot-screen" role="status" aria-live="polite">
      <Logo size={56} className="boot-logo" />
      <div className="boot-title">Nook</div>
      <div className="boot-sub">Preparing your quiet corner…</div>
    </div>
  );
}

function DbErrorBanner({ message }: { message: string }) {
  const init = useApp((s) => s.init);
  return (
    <div className="db-error-banner" role="alert">
      <div className="db-error-inner glass-strong">
        <strong>Nook couldn’t open its local database.</strong>
        <span>{message}</span>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => {
            useApp.setState({ initStarted: false, dbError: null });
            void init();
          }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}

export function App() {
  useTheme();
  useGlobalHotkeys();

  const booted = useApp((s) => s.booted);
  const dbError = useApp((s) => s.dbError);
  const modal = useApp((s) => s.modal);
  // Snapshot data lets the home screen render immediately on cached opens.
  const hasCachedData = useApp(
    (s) => s.lists.length > 0 || s.tasks.length > 0 || s.quotes.length > 0 || s.wallpapers.length > 0,
  );
  const balanceActive = useBalanceActive();

  const closeModal = useCallback(() => useApp.getState().setModal(null), []);

  useEffect(() => {
    void useApp.getState().init();
  }, []);

  if (!booted && !hasCachedData) {
    return (
      <div className="app app-booting">
        <div className="wallpaper-layer wallpaper-fallback" aria-hidden="true" />
        <BootScreen />
      </div>
    );
  }

  return (
    <div className={`app ${balanceActive ? 'is-balance' : ''}`}>
      <WallpaperLayer />
      {dbError && <DbErrorBanner message={dbError} />}

      {!balanceActive && (
        <div className="home">
          <TopBar />
          <CountdownChips />
          <main className="stage">
            <WidgetRails />
            <Hero />
            <QuoteBlock />
          </main>
          <Dock />
        </div>
      )}

      {balanceActive && <BalanceOverlay />}

      <CommandPalette />
      <FocusOverlay />

      {modal === 'tasks' && <TasksModal onClose={closeModal} />}
      {modal === 'notes' && <NotesModal onClose={closeModal} />}
      {modal === 'countdowns' && <CountdownsModal onClose={closeModal} />}
      {modal === 'stash' && <StashModal onClose={closeModal} />}
      {modal === 'launchers' && <LaunchersModal onClose={closeModal} />}
      {modal === 'sounds' && <SoundsModal onClose={closeModal} />}
      {modal === 'stats' && <StatsModal onClose={closeModal} />}
      {modal === 'settings' && <SettingsModal onClose={closeModal} />}
      {modal === 'wallpapers' && <WallpapersModal onClose={closeModal} />}
      {modal === 'quotes' && <QuotesModal onClose={closeModal} />}
      {modal === 'bookmarks' && <BookmarksModal onClose={closeModal} />}
      {modal === 'timerSettings' && <TimerSettingsModal onClose={closeModal} />}

      <Toasts />
    </div>
  );
}
