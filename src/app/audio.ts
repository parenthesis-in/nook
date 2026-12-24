/**
 * Ambient soundscapes, synthesized locally with WebAudio. No audio files, no
 * network requests: every texture is generated from noise and soft oscillators.
 * Multiple tracks can run at once with independent volume and a master mute.
 */
import { DEFAULT_SETTINGS } from '../shared/defaults';
import type { SoundId, SoundSettings } from '../shared/types';

const TRIM: Record<SoundId, number> = {
  rain: 0.62,
  campfire: 0.72,
  forest: 0.58,
  cafe: 0.58,
  brown: 0.62,
  white: 0.22,
  pink: 0.44,
};

interface TrackNode {
  gain: GainNode;
  sources: AudioScheduledSourceNode[];
  stopTimer: ReturnType<typeof setTimeout> | null;
}

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

class AmbientEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private tracks = new Map<SoundId, TrackNode>();
  private buffers = new Map<string, AudioBuffer>();
  private settings: SoundSettings = DEFAULT_SETTINGS.sound;
  private faded = false;
  private muted = false;
  private unlocked = false;

  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx: AudioContext = new Ctor({ latencyHint: 'playback' });
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    return ctx;
  }

  /** Call from a user gesture so the browser lets audio start. */
  unlock(): void {
    try {
      const ctx = this.ensureContext();
      this.unlocked = true;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch (err) {
      console.warn('[nook-audio] unlock failed', err);
    }
  }

  updateSettings(next: SoundSettings): void {
    this.settings = next;
    this.muted = next.muted;
    const anyAudible = Object.values(next.volumes).some((v) => v > 0.001);
    if (anyAudible && !next.muted) {
      try {
        const ctx = this.ensureContext();
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      } catch {
        return;
      }
    }
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const masterTarget = next.muted || this.faded ? 0 : Math.max(0, Math.min(1, next.masterVolume));
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(masterTarget, now, 0.08);

    (Object.keys(next.volumes) as SoundId[]).forEach((id) => {
      const target = next.volumes[id] ?? 0;
      const existing = this.tracks.get(id);
      if (target > 0.001) {
        if (!existing) this.startTrack(id, target);
        else {
          if (existing.stopTimer) {
            clearTimeout(existing.stopTimer);
            existing.stopTimer = null;
          }
          existing.gain.gain.setTargetAtTime(target * TRIM[id], now, 0.08);
        }
      } else if (existing) {
        existing.gain.gain.setTargetAtTime(0, now, 0.06);
        if (!existing.stopTimer) {
          existing.stopTimer = setTimeout(() => this.stopTrack(id), 350);
        }
      }
    });
  }

  fadeForBreak(): void {
    if (!this.ctx || !this.master) {
      this.faded = true;
      return;
    }
    this.faded = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 2.2);
  }

  restoreFromBreak(): void {
    this.faded = false;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const target = this.settings.muted ? 0 : this.settings.masterVolume;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(target, now + 1.2);
  }

  get isFaded(): boolean {
    return this.faded;
  }

  private stopTrack(id: SoundId): void {
    const node = this.tracks.get(id);
    if (!node) return;
    for (const src of node.sources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
    }
    try {
      node.gain.disconnect();
    } catch {
      /* ignore */
    }
    if (node.stopTimer) clearTimeout(node.stopTimer);
    this.tracks.delete(id);
  }

  private startTrack(id: SoundId, volume: number): void {
    const ctx = this.ensureContext();
    if (!this.master) return;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.master);
    const sources: AudioScheduledSourceNode[] = [];

    const addNoise = (
      bufferKey: string,
      factory: () => AudioBuffer,
      filters: { type: BiquadFilterType; frequency: number; q?: number; gain?: number }[],
      level: number,
      lfo?: { rate: number; depth: number; target: 'gain' | 'frequency'; filterIndex?: number; base?: number },
    ) => {
      const buffer = this.getBuffer(bufferKey, factory);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      let node: AudioNode = src;
      const filterNodes: BiquadFilterNode[] = [];
      for (const f of filters) {
        const biquad = ctx.createBiquadFilter();
        biquad.type = f.type;
        biquad.frequency.value = f.frequency;
        if (f.q != null) biquad.Q.value = f.q;
        if (f.gain != null) biquad.gain.value = f.gain;
        node.connect(biquad);
        node = biquad;
        filterNodes.push(biquad);
      }
      const sub = ctx.createGain();
      sub.gain.value = level;
      node.connect(sub);
      sub.connect(gain);
      src.start();
      sources.push(src);
      if (lfo) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = lfo.rate;
        const depth = ctx.createGain();
        depth.gain.value = lfo.depth;
        osc.connect(depth);
        if (lfo.target === 'gain') depth.connect(sub.gain);
        else {
          const targetFilter = filterNodes[lfo.filterIndex ?? 0];
          if (targetFilter) depth.connect(targetFilter.frequency);
        }
        osc.start();
        sources.push(osc);
      }
      void lfo?.base;
    };

    switch (id) {
      case 'rain': {
        addNoise('pink-8', () => makeNoise(ctx, 'pink', 8), [
          { type: 'highpass', frequency: 620, q: 0.5 },
          { type: 'lowpass', frequency: 6800, q: 0.4 },
        ], 0.9, { rate: 0.09, depth: 0.12, target: 'gain' });
        addNoise('brown-8', () => makeNoise(ctx, 'brown', 8), [
          { type: 'lowpass', frequency: 420, q: 0.5 },
        ], 0.22);
        addNoise('rain-drops', () => makeDrops(ctx, 9, 'rain'), [
          { type: 'bandpass', frequency: 2600, q: 0.6 },
        ], 0.28);
        break;
      }
      case 'campfire': {
        addNoise('brown-8', () => makeNoise(ctx, 'brown', 8), [
          { type: 'lowpass', frequency: 520, q: 0.4 },
        ], 0.75, { rate: 0.21, depth: 0.16, target: 'gain' });
        addNoise('campfire-crackle', () => makeDrops(ctx, 7, 'campfire'), [
          { type: 'highpass', frequency: 500, q: 0.5 },
          { type: 'lowpass', frequency: 5200, q: 0.5 },
        ], 0.7, { rate: 0.13, depth: 0.12, target: 'gain' });
        break;
      }
      case 'forest': {
        addNoise('pink-8', () => makeNoise(ctx, 'pink', 8), [
          { type: 'lowpass', frequency: 760, q: 0.6 },
        ], 0.7, { rate: 0.06, depth: 220, target: 'frequency', filterIndex: 0 });
        addNoise('leaf-6', () => makeNoise(ctx, 'white', 6), [
          { type: 'bandpass', frequency: 3800, q: 0.7 },
        ], 0.055, { rate: 0.17, depth: 0.025, target: 'gain' });
        addNoise('forest-birds', () => makeBirds(ctx, 13), [], 0.5);
        break;
      }
      case 'cafe': {
        addNoise('pink-8', () => makeNoise(ctx, 'pink', 8), [
          { type: 'lowpass', frequency: 880, q: 0.5 },
          { type: 'peaking', frequency: 380, q: 0.8, gain: 4 },
        ], 0.8, { rate: 0.37, depth: 0.07, target: 'gain' });
        addNoise('brown-8', () => makeNoise(ctx, 'brown', 8), [
          { type: 'lowpass', frequency: 260, q: 0.5 },
        ], 0.38);
        addNoise('cafe-room', () => makeDrops(ctx, 11, 'cafe'), [
          { type: 'bandpass', frequency: 1900, q: 1.1 },
        ], 0.2);
        break;
      }
      case 'brown': {
        addNoise('brown-8', () => makeNoise(ctx, 'brown', 8), [
          { type: 'lowpass', frequency: 1400, q: 0.4 },
        ], 0.95);
        break;
      }
      case 'white': {
        addNoise('white-6', () => makeNoise(ctx, 'white', 6), [
          { type: 'lowpass', frequency: 11000, q: 0.4 },
        ], 0.85);
        break;
      }
      case 'pink': {
        addNoise('pink-8', () => makeNoise(ctx, 'pink', 8), [
          { type: 'lowpass', frequency: 9000, q: 0.4 },
        ], 0.95);
        break;
      }
    }

    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(volume * TRIM[id], now, 0.12);
    this.tracks.set(id, { gain, sources, stopTimer: null });
  }

  private getBuffer(key: string, factory: () => AudioBuffer): AudioBuffer {
    const existing = this.buffers.get(key);
    if (existing) return existing;
    const buf = factory();
    this.buffers.set(key, buf);
    return buf;
  }
}

function makeBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  return ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
}

function makeNoise(ctx: AudioContext, kind: 'white' | 'pink' | 'brown', seconds: number): AudioBuffer {
  const buffer = makeBuffer(ctx, seconds);
  const len = buffer.length;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    if (kind === 'white') {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } else if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
      normalize(data, 0.9);
    } else {
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
      normalize(data, 0.85);
    }
  }
  return buffer;
}

function normalize(data: Float32Array, peak = 0.9) {
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max > peak) {
    const k = peak / max;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
}

/** Sparse transient textures: rain drops, campfire crackles, glass clinks. */
function makeDrops(ctx: AudioContext, seconds: number, kind: 'rain' | 'campfire' | 'cafe'): AudioBuffer {
  const buffer = makeBuffer(ctx, seconds);
  const sr = ctx.sampleRate;
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const count = kind === 'rain' ? Math.floor(seconds * 26) : kind === 'campfire' ? Math.floor(seconds * 11) : Math.floor(seconds * 2.2);
    for (let n = 0; n < count; n++) {
      const start = Math.floor(Math.random() * (data.length - sr * 0.05));
      let amp: number;
      let dur: number;
      let freq: number;
      if (kind === 'rain') {
        amp = rand(0.08, 0.42);
        dur = rand(0.004, 0.018);
        freq = rand(1400, 5200);
      } else if (kind === 'campfire') {
        amp = rand(0.25, 0.95);
        dur = rand(0.002, 0.012);
        freq = rand(500, 2600);
      } else {
        amp = rand(0.06, 0.16);
        dur = rand(0.18, 0.5);
        freq = rand(1700, 3200);
      }
      const len = Math.floor(dur * sr);
      for (let i = 0; i < len && start + i < data.length; i++) {
        const t = i / sr;
        const env = Math.exp(-t / (dur * 0.28));
        const tone = Math.sin(2 * Math.PI * freq * t * (kind === 'cafe' ? 1 : 0.7 + 0.6 * t / dur));
        const noise = (Math.random() * 2 - 1) * (kind === 'cafe' ? 0.05 : 0.6);
        data[start + i] += (tone * 0.55 + noise * 0.35) * amp * env;
      }
    }
  }
  return buffer;
}

function makeBirds(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = makeBuffer(ctx, seconds);
  const sr = ctx.sampleRate;
  const chirpCount = 6;
  for (let n = 0; n < chirpCount; n++) {
    const ch = n % 2;
    const data = buffer.getChannelData(ch);
    const startSec = rand(0.4, seconds - 1.2);
    const base = rand(2300, 3600);
    const notes = Math.floor(rand(2, 5));
    let t0 = startSec;
    for (let note = 0; note < notes; note++) {
      const dur = rand(0.055, 0.11);
      const len = Math.floor(dur * sr);
      const start = Math.floor(t0 * sr);
      const fStart = base + rand(-180, 260);
      const fPeak = fStart + rand(350, 850);
      const amp = rand(0.08, 0.2) * (ch === 0 ? 0.8 : 1);
      for (let i = 0; i < len && start + i < data.length; i++) {
        const p = i / len;
        const freq = fStart + (fPeak - fStart) * Math.sin(Math.PI * p);
        const env = Math.sin(Math.PI * p) ** 1.4;
        data[start + i] += Math.sin(2 * Math.PI * freq * (i / sr)) * env * amp;
      }
      t0 += rand(0.12, 0.22);
    }
  }
  return buffer;
}

let engineSingleton: AmbientEngine | null = null;

export function getAmbientEngine(): AmbientEngine {
  if (!engineSingleton) engineSingleton = new AmbientEngine();
  return engineSingleton;
}

export type { AmbientEngine };
