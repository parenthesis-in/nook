import { useApp } from '../app/store';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`toast ${t.tone === 'success' ? 'success' : t.tone === 'danger' ? 'danger' : ''}`}
          onClick={() => dismiss(t.id)}
          title="Dismiss"
        >
          <span>{t.message}</span>
        </button>
      ))}
    </div>
  );
}
