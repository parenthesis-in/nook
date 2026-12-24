import { Maximize2, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../app/store';
import { getAmbientEngine } from '../../app/audio';
import { SOUND_DEFS } from '../../shared/defaults';
import type { SoundId } from '../../shared/types';
import { SoundGlyph } from '../ui';

export function SoundWidget() {
  const sound = useApp((s) => s.settings.sound);
  const updateSetting = useApp((s) => s.updateSetting);
  const setModal = useApp((s) => s.setModal);

  const activeCount = Object.values(sound.volumes).filter((v) => v > 0.001).length;

  const toggleSound = (id: SoundId) => {
    const current = sound.volumes[id] ?? 0;
    const next = current > 0.001 ? 0 : 0.45;
    getAmbientEngine().unlock();
    void updateSetting('sound', { volumes: { ...sound.volumes, [id]: next } });
  };

  return (
    <section className="widget glass" aria-label="Sound mixer" data-widget="soundscapes">
      <div className="widget-head">
        <span className="widget-icon">
          <SoundGlyph id="rain" size={14.5} />
        </span>
        <div className="grow">
          <div className="widget-title">Sound Mixer</div>
          <div className="widget-sub">{activeCount ? `${activeCount} layer${activeCount === 1 ? '' : 's'} playing locally` : 'Synthesized here — no downloads'}</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('sounds')}
          aria-label="Open sound mixer"
          data-tip="Mixer"
        >
          <Maximize2 />
        </button>
      </div>

      <div className="sound-quick-grid">
        {SOUND_DEFS.slice(0, 7).map((def) => {
          const vol = sound.volumes[def.id] ?? 0;
          return (
            <button
              key={def.id}
              type="button"
              className={`sound-quick ${vol > 0.001 ? 'is-on' : ''}`}
              onClick={() => toggleSound(def.id)}
              aria-pressed={vol > 0.001}
              title={`${def.name} — ${def.blurb}`}
            >
              <SoundGlyph id={def.id} size={16} />
              <span>{def.name.replace(' Noise', '')}</span>
            </button>
          );
        })}
      </div>

      <div className="sound-master-row">
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => void updateSetting('sound', { muted: !sound.muted })}
          aria-label={sound.muted ? 'Unmute' : 'Mute'}
        >
          {sound.muted ? <VolumeX /> : <Volume2 />}
        </button>
        <input
          type="range"
          className="range"
          min={0}
          max={1}
          step={0.01}
          value={sound.masterVolume}
          style={{ ['--fill' as any]: `${Math.round(sound.masterVolume * 100)}%` }}
          onChange={(e) => void updateSetting('sound', { masterVolume: Number(e.target.value) })}
          aria-label="Master volume"
        />
        <span className="tiny muted tnum" style={{ width: 30, textAlign: 'right' }}>
          {Math.round(sound.masterVolume * 100)}%
        </span>
      </div>

      <div className="widget-foot">
        <span>{sound.autoPlayOnFocus ? 'Auto-plays on focus' : 'Starts when you press play'}</span>
        <button type="button" className="link-btn" onClick={() => setModal('sounds')}>
          Open mixer <Maximize2 size={11} />
        </button>
      </div>
    </section>
  );
}
