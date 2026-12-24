import { Hourglass } from 'lucide-react';
import { useApp } from '../app/store';
import { useNow } from '../app/hooks';
import { formatCountdown } from '../shared/date';
import { pinnedCountdowns } from '../shared/selectors';

export function CountdownChips() {
  const countdowns = useApp((s) => s.countdowns);
  const setModal = useApp((s) => s.setModal);
  const now = useNow(1000);
  const pinned = pinnedCountdowns(countdowns).slice(0, 5);
  if (!pinned.length) return null;
  return (
    <div className="countdown-chips" aria-label="Pinned countdowns">
      {pinned.map((c) => (
        <button
          key={c.id}
          type="button"
          className="countdown-chip"
          onClick={() => setModal('countdowns')}
          title={`${c.title} — ${new Date(c.target_at).toLocaleString()}`}
        >
          <Hourglass />
          <span className="cc-title">{c.title}</span>
          <span className="cc-value">{formatCountdown(now, c.display_mode, c.target_at, c.created_at)}</span>
        </button>
      ))}
    </div>
  );
}
