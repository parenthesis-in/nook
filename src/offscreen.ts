/**
 * Nook's offscreen document. It owns the single SQLite worker (OPFS requires a
 * dedicated worker thread) and acts as the audio helper for chimes. Every
 * extension context talks to this document through the service worker.
 */

const worker = new Worker(new URL('./worker/sqlite.worker.ts', import.meta.url), {
  type: 'module',
  name: 'nook-sqlite',
});

let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

worker.onmessage = (event: MessageEvent) => {
  const res = event.data;
  if (!res || typeof res !== 'object') return;
  const entry = pending.get(res.id);
  if (!entry) return;
  pending.delete(res.id);
  if (res.ok) entry.resolve(res.result);
  else entry.reject(new Error(res.error || 'Database request failed'));
};

worker.onerror = (event) => {
  console.error('[nook-offscreen] worker error', event.message, event.filename, event.lineno);
  for (const [, entry] of pending) entry.reject(new Error(`SQLite worker error: ${event.message}`));
  pending.clear();
};

function callWorker(method: string, params?: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    worker.postMessage({ kind: 'db', id, method, params });
  });
}

/** Soft two-note chime synthesized locally, no bundled audio needed. */
async function playChime(kind: 'complete' | 'break' | 'breakOver' = 'complete'): Promise<void> {
  try {
    const AudioCtor = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx: AudioContext = new AudioCtor();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const now = ctx.currentTime + 0.04;
    const notes = kind === 'breakOver' ? [392, 523.25] : kind === 'break' ? [523.25, 659.25] : [523.25, 783.99, 1046.5];
    const master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
    notes.forEach((freq, i) => {
      const start = now + i * 0.19;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.9, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);
      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(start + 1.35);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 2600);
  } catch (err) {
    console.warn('[nook-offscreen] chime failed', err);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return;
  if (message.target !== 'nook-offscreen') return;

  if (message.kind === 'db') {
    callWorker(message.method, message.params)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message ?? err) }));
    return true;
  }

  if (message.kind === 'chime') {
    playChime(message.chime ?? 'complete')
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.kind === 'ping') {
    sendResponse({ ok: true, ready: true });
    return false;
  }
});

// Start the SQLite worker immediately so the first new tab pays no cold-start cost.
void callWorker('ping').catch((err) => console.warn('[nook-offscreen] prewarm failed', err));
