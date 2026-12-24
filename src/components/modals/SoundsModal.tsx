import { CloudRain, Volume2, VolumeX, Waves } from 'lucide-react';
import { useApp } from '../../app/store';
import { getAmbientEngine } from '../../app/audio';
import { SOUND_DEFS } from '../../shared/defaults';
import type { SoundId } from '../../shared/types';
import { Modal, RangeField, SoundGlyph, ToggleRow } from '../ui';

export function SoundsModal({ onClose }: { onClose: () => void }) {
  const sound = useApp((s) => s.settings.sound);
  const updateSetting = useApp((s) => s.updateSetting);

  const activeIds = SOUND_DEFS.filter((d) => (sound.volumes[d.id] ?? 0) > 0.001).map((d) => d.id);

  const setVolume = (id: SoundId, value: number) => {
    if (value > 0.001) getAmbientEngine().unlock();
    void updateSetting('sound', { volumes: { ...sound.volumes, [id]: value }, muted: value > 0.001 ? false : sound.muted });
  };

  const toggleTrack = (id: SoundId) => {
    const current = sound.volumes[id] ?? 0;
    setVolume(id, current > 0.001 ? 0 : 0.45);
  };

  const stopAll = () => {
    const zero = Object.fromEntries(SOUND_DEFS.map((d) => [d.id, 0])) as Record<SoundId, number>;
    void updateSetting('sound', { volumes: zero });
  };

  return (
    <Modal
      title="Sound mixer"
      subtitle="Layer ambient soundscapes synthesized live — no audio files, no streaming"
      icon={<Waves />}
      onClose={onClose}
      size="lg"
      bodyClass="pad"
      headExtra={
        <div className="row gap-8">
          <span className="chip accent">
            <Volume2 size={11} /> {activeIds.length} layer{activeIds.length === 1 ? '' : 's'} on
          </span>
          <button type="button" className="btn btn-sm" onClick={stopAll} disabled={activeIds.length === 0}>
            Stop all
          </button>
        </div>
      }
    >
      <div className="snd-modal">
        <div className="snd-master card-inset">
          <button
            type="button"
            className={`snd-mute-btn ${sound.muted ? 'is-muted' : ''}`}
            onClick={() => void updateSetting('sound', { muted: !sound.muted })}
            aria-label={sound.muted ? 'Unmute all sounds' : 'Mute all sounds'}
            aria-pressed={sound.muted}
          >
            {sound.muted ? <VolumeX /> : <Volume2 />}
          </button>
          <div className="grow">
            <RangeField
              label="Master volume"
              value={Math.round(sound.masterVolume * 100)}
              min={0}
              max={100}
              step={1}
              display={`${Math.round(sound.masterVolume * 100)}%`}
              onChange={(v) => void updateSetting('sound', { masterVolume: v / 100, muted: false })}
            />
          </div>
          <div className="snd-preset">
            <span className="tiny muted">Quick mixes</span>
            <div className="row gap-6 wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  getAmbientEngine().unlock();
                  void updateSetting('sound', {
                    volumes: { rain: 0.4, campfire: 0.12, forest: 0, cafe: 0, brown: 0, white: 0, pink: 0 },
                    muted: false,
                  });
                }}
              >
                <CloudRain /> Rainy desk
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  getAmbientEngine().unlock();
                  void updateSetting('sound', {
                    volumes: { rain: 0, campfire: 0.32, forest: 0.18, cafe: 0, brown: 0, white: 0, pink: 0 },
                    muted: false,
                  });
                }}
              >
                Forest fire
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  getAmbientEngine().unlock();
                  void updateSetting('sound', {
                    volumes: { rain: 0, campfire: 0, forest: 0, cafe: 0.3, brown: 0.2, white: 0, pink: 0 },
                    muted: false,
                  });
                }}
              >
                Café hush
              </button>
            </div>
          </div>
        </div>

        <div className="snd-grid">
          {SOUND_DEFS.map((def) => {
            const vol = sound.volumes[def.id] ?? 0;
            const on = vol > 0.001;
            return (
              <div key={def.id} className={`snd-card ${on ? 'is-on' : ''}`}>
                <div className="snd-card-head">
                  <span className="snd-card-icon">
                    <SoundGlyph id={def.id} size={17} />
                  </span>
                  <div className="grow">
                    <div className="snd-card-name">{def.name}</div>
                    <div className="snd-card-blurb">{def.blurb}</div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                    onClick={() => toggleTrack(def.id)}
                    aria-pressed={on}
                    aria-label={on ? `Turn off ${def.name}` : `Play ${def.name}`}
                  >
                    {on ? 'On' : 'Play'}
                  </button>
                </div>
                <RangeField
                  label={`${def.name} volume`}
                  value={Math.round(vol * 100)}
                  min={0}
                  max={100}
                  step={1}
                  display={`${Math.round(vol * 100)}%`}
                  onChange={(v) => setVolume(def.id, v / 100)}
                />
              </div>
            );
          })}
        </div>

        <div className="snd-options card-inset">
          <ToggleRow
            title="Auto-play during focus sessions"
            desc="Starting a focus session turns your mix back on. If nothing is mixed yet, a light rain starts automatically."
            checked={sound.autoPlayOnFocus}
            onChange={(next) => void updateSetting('sound', { autoPlayOnFocus: next })}
          />
          <div className="divider" style={{ margin: '2px 0' }} />
          <ToggleRow
            title="Fade out on breaks"
            desc="Ambient sound softens while you rest and returns when the next focus block begins."
            checked={sound.fadeOnBreak}
            onChange={(next) => void updateSetting('sound', { fadeOnBreak: next })}
          />
          <div className="snd-note">
            <CloudRain size={13} />
            <span>
              Sounds are generated in real time with the Web Audio API and fade smoothly when you adjust them. Browsers only allow
              audio after a click or key press, so press play once to unlock it.
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
