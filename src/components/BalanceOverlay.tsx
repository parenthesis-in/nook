import { useEffect, useMemo, useState } from 'react';
import { Clock, Leaf, Moon, Settings, Sunrise } from 'lucide-react';
import { useApp } from '../app/store';
import { useNow } from '../app/hooks';
import { nextWindowEnd, parseTimeToMinutes } from '../shared/date';

const BREATH_STEPS = [
  { label: 'Breathe in…', ms: 4000 },
  { label: 'Hold gently', ms: 2000 },
  { label: 'Breathe out…', ms: 4000 },
];

export function isBalanceActive(now: number, balance: ReturnType<typeof useApp.getState>['settings']['balance']): boolean {
  if (balance.manual) return true;
  if (balance.overrideUntil && balance.overrideUntil > now) return false;
  if (!balance.scheduleEnabled) return false;
  const d = new Date(now);
  const dow = d.getDay();
  const weekend = dow === 0 || dow === 6;
  if (weekend && !balance.weekends) return false;
  const cur = d.getHours() * 60 + d.getMinutes();
  const start = parseTimeToMinutes(balance.start);
  const end = parseTimeToMinutes(balance.end);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  // Overnight window: the effective day is the day the window began.
  const effDay = cur >= start ? dow : (dow + 6) % 7;
  const effWeekend = effDay === 0 || effDay === 6;
  if (effWeekend && !balance.weekends) return false;
  return cur >= start || cur < end;
}

export function useBalanceActive(): boolean {
  const balance = useApp((s) => s.settings.balance);
  const now = useNow(15000);
  return isBalanceActive(now, balance);
}

export function BalanceOverlay() {
  const balance = useApp((s) => s.settings.balance);
  const active = useBalanceActive();
  const overrideBalance = useApp((s) => s.overrideBalance);
  const toggleBalanceManual = useApp((s) => s.toggleBalanceManual);
  const setModal = useApp((s) => s.setModal);
  const displayQuote = useApp((s) => s.displayQuote);
  const quotes = useApp((s) => s.quotes);
  const now = useNow(1000);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setStepIndex((i) => (i + 1) % BREATH_STEPS.length), 4000);
    return () => clearInterval(id);
  }, [active]);

  const quote = useMemo(() => {
    if (displayQuote) return quotes.find((q) => q.id === displayQuote.id)?.text ?? displayQuote.text;
    const q = quotes.find((x) => x.type === 'quote');
    return q?.text ?? null;
  }, [displayQuote, quotes]);

  if (!active) return null;

  const scheduled = balance.scheduleEnabled && !balance.manual;
  const windowEnd = scheduled
    ? nextWindowEnd(now, parseTimeToMinutes(balance.start), parseTimeToMinutes(balance.end))
    : null;
  const untilLabel = windowEnd
    ? new Date(windowEnd).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : null;

  return (
    <div className="balance-overlay" role="dialog" aria-modal="true" aria-label="Balance Mode">
      <div className="balance-orb" />
      <div className="balance-orb b2" />
      <div className="balance-inner">
        <span className="balance-eyebrow">
          {scheduled ? <Moon size={13} /> : <Leaf size={13} />} Balance Mode
        </span>
        <h2 className="balance-title">{scheduled ? 'The day is winding down.' : 'Time to step away for a bit.'}</h2>
        <p className="balance-desc">
          {scheduled
            ? `Quiet hours are on until ${untilLabel}. Nook is dimming the noise so you can rest — your tabs, tasks and notes will be right here when you return.`
            : 'You asked Nook to help you disconnect. Take a breath. The internet will still be here in a minute.'}
        </p>

        <div className="balance-breath-wrap" aria-live="polite">
          <div className="balance-breath-ring" />
          <div className="balance-breath" />
          <span className="balance-breath-text">{BREATH_STEPS[stepIndex].label}</span>
        </div>

        {quote && <div className="balance-quote">“{quote}”</div>}

        <div className="balance-when">
          {scheduled ? (
            <span className="row" style={{ gap: 6, justifyContent: 'center' }}>
              <Clock size={12} /> Scheduled quiet hours {balance.start} – {balance.end}
            </span>
          ) : (
            <span>Balance Mode was turned on manually.</span>
          )}
        </div>

        <div className="balance-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => void overrideBalance(15)}>
            <Sunrise /> Give me 15 minutes
          </button>
          <button type="button" className="btn btn-lg" onClick={() => void overrideBalance(30)}>
            <Clock /> 30 minutes
          </button>
          {balance.manual ? (
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => void toggleBalanceManual(false)}>
              Turn off Balance Mode
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-lg"
              onClick={() => setModal('settings', 'balance')}
            >
              <Settings /> Balance settings
            </button>
          )}
        </div>
      </div>
      <div className="balance-foot">
        <span>A gentle nudge, not a lock. Open settings any time to adjust quiet hours.</span>
      </div>
    </div>
  );
}
