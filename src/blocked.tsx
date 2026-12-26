import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft,
  Check,
  Clock,
  Home,
  Leaf,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Wind,
} from 'lucide-react';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource-variable/fraunces/index.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './styles/base.css';
import './styles/blocked.css';
import { Logo } from './components/ui';
import {
  extensionUrl,
  isExtension,
  prettyHost,
  storageGet,
  storageSet,
} from './app/platform';
import { blockerPause, blockerStatus } from './app/rpc';
import { TIMER_PAUSE_KEY } from './shared/timer';

interface BlockStatusLite {
  paused?: boolean;
  pauseUntil?: number | null;
  blockerEnabled?: boolean;
  focusActive?: boolean;
  activeCount?: number;
  pauseMinutes?: number;
  error?: string | null;
}

interface TargetInfo {
  url: string | null;
  host: string | null;
}

function normalizeCandidate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      return u.href;
    }
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed)) {
      const u = new URL(`https://${trimmed}`);
      return u.href;
    }
  } catch {
    return null;
  }
  return null;
}

function readTarget(): TargetInfo {
  let raw: string | null = null;
  try {
    // The DNR redirect rule uses regexSubstitution to append the original URL
    // as `#url=<full url>` so it survives typed addresses and link clicks
    // without relying on document.referrer.
    if (window.location.hash.startsWith('#url=')) {
      raw = window.location.hash.slice(5);
    }
    if (!raw) {
      const params = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      raw =
        params.get('url') ||
        params.get('u') ||
        params.get('from') ||
        params.get('domain') ||
        hashParams.get('url') ||
        hashParams.get('u') ||
        hashParams.get('domain') ||
        null;
    }
  } catch {
    raw = null;
  }
  let normalized = normalizeCandidate(raw);
  if (!normalized && document.referrer) normalized = normalizeCandidate(document.referrer);
  if (!normalized) return { url: null, host: raw && raw.trim() ? prettyHost(raw.trim()) : null };
  try {
    return { url: normalized, host: prettyHost(new URL(normalized).hostname) };
  } catch {
    return { url: normalized, host: null };
  }
}

const BREATH_STEPS = [
  { label: 'Breathe in slowly…', sub: 'Through your nose, four counts', ms: 4000 },
  { label: 'Hold it gently…', sub: 'Two counts', ms: 2000 },
  { label: 'Breathe out…', sub: 'Slow and complete, four counts', ms: 4000 },
];

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function BlockedPage() {
  const target = useMemo(readTarget, []);
  const [now, setNow] = useState(() => Date.now());
  const [pauseUntil, setPauseUntil] = useState<number | null>(null);
  const [status, setStatus] = useState<BlockStatusLite | null>(null);
  const [busy, setBusy] = useState<'pause' | 'resume' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [breathing, setBreathing] = useState(false);
  const [breathStep, setBreathStep] = useState(0);
  const [breathCycles, setBreathCycles] = useState(0);
  const breathTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    const until = await storageGet<number>(TIMER_PAUSE_KEY, 0);
    const numeric = Number(until) || 0;
    setPauseUntil(numeric > Date.now() ? numeric : null);
    try {
      const res = (await blockerStatus(false)) as BlockStatusLite | null;
      if (res) {
        setStatus(res);
        if (res.paused && res.pauseUntil && res.pauseUntil > Date.now()) setPauseUntil(res.pauseUntil);
      }
    } catch {
      /* storage fallback is enough */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const paused = Boolean(pauseUntil && pauseUntil > now);
  const pauseMinutes = Math.max(1, Math.min(60, Math.round(Number(status?.pauseMinutes) || 5)));

  // When the pause expires while this page is still open, leave the pause state visually.
  useEffect(() => {
    if (pauseUntil && pauseUntil <= now) {
      setPauseUntil(null);
      void refresh();
    }
  }, [now, pauseUntil, refresh]);

  // Breathing guide timer (a single self-rearming timeout chain)
  useEffect(() => {
    if (!breathing) {
      setBreathStep(0);
      return;
    }
    setBreathStep(0);
    let cancelled = false;
    const schedule = (idx: number) => {
      breathTimer.current = window.setTimeout(() => {
        if (cancelled) return;
        const next = (idx + 1) % BREATH_STEPS.length;
        setBreathStep(next);
        if (next === 0) setBreathCycles((c) => c + 1);
        schedule(next);
      }, BREATH_STEPS[idx].ms);
    };
    schedule(0);
    return () => {
      cancelled = true;
      if (breathTimer.current) window.clearTimeout(breathTimer.current);
    };
  }, [breathing]);

  const goToNook = () => {
    if (isExtension) {
      window.location.href = extensionUrl('newtab.html');
    } else {
      window.location.href = '/';
    }
  };

  const leaveTo = (url: string | null) => {
    if (url) {
      window.location.href = url;
      return;
    }
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    setMessage('Blocking is paused. You can close this tab and try your site again.');
  };

  const handlePause = async () => {
    if (busy) return;
    setBusy('pause');
    setMessage(null);
    try {
      const minutes = pauseMinutes;
      const localUntil = Date.now() + minutes * 60000;
      // Optimistically reflect pause immediately; background confirms and lifts the DNR rule.
      setPauseUntil(localUntil);
      await storageSet(TIMER_PAUSE_KEY, localUntil).catch(() => {});
      try {
        const res = (await blockerPause(minutes)) as BlockStatusLite | null;
        if (res?.pauseUntil) setPauseUntil(res.pauseUntil);
        setStatus((s) => (s && res ? { ...s, ...res } : s));
      } catch {
        /* web preview / background unavailable: keep local pause */
      }
      // Give declarativeNetRequest a beat to drop the rule before navigating.
      window.setTimeout(() => leaveTo(target.url), 180);
    } finally {
      setBusy(null);
    }
  };

  const handleResume = async () => {
    if (busy) return;
    setBusy('resume');
    try {
      await storageSet(TIMER_PAUSE_KEY, 0).catch(() => {});
      setPauseUntil(null);
      setMessage('Blocking is back on.');
      const res = (await blockerStatus(true)) as BlockStatusLite | null;
      if (res) setStatus((s) => (s ? { ...s, ...res } : res));
    } catch {
      setMessage(null);
    } finally {
      setBusy(null);
    }
  };

  const domainLabel = target.host || 'this site';
  const step = BREATH_STEPS[breathStep];
  const headline = paused ? 'Blocking is paused.' : 'This page can wait.';
  const desc = paused
    ? `You stepped away for a moment. Blocked sites open normally again in ${formatRemaining((pauseUntil ?? now) - now)}.`
    : target.host
      ? `${domainLabel} is on your Focus Blocker list. You don’t need it right now — take a breath, then decide if it’s truly worth it.`
      : 'You’re on a site from your Focus Blocker list. You don’t need it right now — take a breath, then decide if it’s truly worth it.';

  return (
    <div className="blocked-page">
      <div className="blocked-bg" aria-hidden="true">
        <div className="blocked-glow g1" />
        <div className="blocked-glow g2" />
        <div className="blocked-stars" />
      </div>

      <header className="blocked-top">
        <div className="blocked-brand">
          <Logo size={28} />
          <span>Nook</span>
        </div>
        <button type="button" className="blocked-top-btn" onClick={goToNook}>
          <Home size={14} /> Open Nook
        </button>
      </header>

      <main className="blocked-main">
        <div className={`blocked-orb-wrap ${paused ? 'is-paused' : ''} ${breathing ? 'is-breathing' : ''}`}>
          <div className="blocked-orb-ring r1" />
          <div className="blocked-orb-ring r2" />
          <div className="blocked-orb">
            {paused ? <Pause size={30} /> : <Wind size={30} />}
          </div>
          <span className="blocked-orb-dot d1" />
          <span className="blocked-orb-dot d2" />
          <span className="blocked-orb-dot d3" />
        </div>

        <div className="blocked-kicker">
          {paused ? (
            <>
              <Pause size={12} /> Paused for {formatRemaining((pauseUntil ?? now) - now)}
            </>
          ) : (
            <>
              <ShieldCheck size={12} /> Quiet hours shield
            </>
          )}
        </div>

        <h1 className="blocked-title">{headline}</h1>
        {target.host && !paused && <div className="blocked-domain">{target.host}</div>}
        <p className="blocked-desc">{desc}</p>

        {message && (
          <div className="blocked-message" role="status">
            <Check size={14} /> {message}
          </div>
        )}

        {breathing && (
          <div className="blocked-breath" aria-live="polite">
            <div className="blocked-breath-stage" data-phase={breathStep}>
              <div className="blocked-breath-ring" />
              <div className="blocked-breath-circle" />
              <div className="blocked-breath-text">
                <strong>{step.label}</strong>
                <span>{step.sub}</span>
              </div>
            </div>
            <div className="blocked-breath-meta">
              <span>
                {breathCycles === 0 ? 'Follow the circle — no rush.' : `${breathCycles} breath${breathCycles === 1 ? '' : 's'} complete`}
              </span>
              <button type="button" className="blocked-link-btn" onClick={() => setBreathing(false)}>
                I’m done breathing
              </button>
            </div>
          </div>
        )}

        <div className="blocked-actions">
          {paused ? (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => leaveTo(target.url)}>
                <Play /> Continue browsing
              </button>
              <button type="button" className="btn btn-lg" onClick={() => void handleResume()} disabled={busy !== null}>
                {busy === 'resume' ? 'Resuming…' : 'Resume blocking now'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary btn-lg" onClick={goToNook}>
                <Home /> Take me to Nook
              </button>
              <button type="button" className="btn btn-lg" onClick={() => void handlePause()} disabled={busy !== null}>
                <Clock size={15} /> {busy === 'pause' ? 'Pausing…' : `Pause blocking for ${pauseMinutes} minute${pauseMinutes === 1 ? '' : 's'}`}
              </button>
              <button
                type="button"
                className={`btn btn-ghost btn-lg blocked-breathe-btn ${breathing ? 'is-active' : ''}`}
                onClick={() => setBreathing((v) => !v)}
                aria-pressed={breathing}
              >
                {breathing ? <RotateCcw /> : <Leaf />} {breathing ? 'Reset breathing' : 'Breathe for a moment'}
              </button>
            </>
          )}
        </div>

        {!paused && (
          <div className="blocked-foot">
            <span>
              <ShieldCheck size={12} /> Blocking is running locally in your browser. Your pause lasts {pauseMinutes} minute
              {pauseMinutes === 1 ? '' : 's'} and resumes on its own.
            </span>
            {window.history.length > 1 && (
              <button type="button" className="blocked-link-btn" onClick={() => window.history.back()}>
                <ArrowLeft size={12} /> Go back
              </button>
            )}
          </div>
        )}
      </main>

      <footer className="blocked-bottom">
        <span>A gentle nudge, not a lock.</span>
        <span className="blocked-bottom-dot">·</span>
        <span>Nook Focus Blocker</span>
      </footer>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Nook: #root element is missing');

createRoot(container).render(<BlockedPage />);
