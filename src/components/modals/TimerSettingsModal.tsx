import { useEffect, useRef, useState } from 'react';
import { Bell, Coffee, Hourglass, Info, RotateCcw, Timer, Volume2, Zap } from 'lucide-react';
import { useApp } from '../../app/store';
import { Modal, Segmented, ToggleRow } from '../ui';

function NumberInput({
  id,
  value,
  min,
  max,
  suffix,
  onChange,
  label,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);

  const commit = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || draft.trim() === '') {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(n)));
    setDraft(String(clamped));
    if (clamped !== value) onChange(clamped);
  };

  return (
    <div className="num-field">
      <input
        id={id}
        className="input tnum"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft}
        aria-label={label}
        onFocus={() => {
          focused.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {suffix && <span className="num-suffix">{suffix}</span>}
    </div>
  );
}

export function TimerSettingsModal({ onClose }: { onClose: () => void }) {
  const timerSettings = useApp((s) => s.settings.timer);
  const updateTimerSettings = useApp((s) => s.updateTimerSettings);
  const timer = useApp((s) => s.timer);
  const isFlow = timerSettings.mode === 'flowtime';
  const running = timer?.status === 'running' || timer?.status === 'paused';

  return (
    <Modal
      title="Timer settings"
      subtitle="Shape focus blocks that fit the way you work. Changes save automatically."
      icon={<Timer />}
      onClose={onClose}
      size="md"
      bodyClass="pad scroll-y"
    >
      <div className="ts-wrap">
        <div className="ts-mode-cards" role="group" aria-label="Timer mode">
          <button
            type="button"
            className={`ts-mode-card ${!isFlow ? 'is-active' : ''}`}
            onClick={() => void updateTimerSettings({ mode: 'pomodoro' })}
            aria-pressed={!isFlow}
          >
            <span className="ts-mode-icon">
              <Timer />
            </span>
            <span className="ts-mode-name">Pomodoro</span>
            <span className="ts-mode-desc">Counts down a set focus length, then nudges you into a short or long break.</span>
          </button>
          <button
            type="button"
            className={`ts-mode-card ${isFlow ? 'is-active' : ''}`}
            onClick={() => void updateTimerSettings({ mode: 'flowtime' })}
            aria-pressed={isFlow}
          >
            <span className="ts-mode-icon">
              <Zap />
            </span>
            <span className="ts-mode-name">Flowtime</span>
            <span className="ts-mode-desc">Counts up while you work. Finish whenever you’re ready and log the session.</span>
          </button>
        </div>

        {isFlow && (
          <div className="ts-info">
            <Info size={13} />
            <span>
              Flowtime never interrupts you with an alarm. Press <strong>Finish &amp; log</strong> in the timer or Focus Mode to
              save the session. Breaks below are only used if you start one manually after a flow block.
            </span>
          </div>
        )}

        <div className={`ts-section card-inset ${isFlow ? 'is-dimmed-first' : ''}`}>
          <div className="ts-section-title">
            <Hourglass size={14} /> Intervals
          </div>
          <div className="ts-grid">
            <div className="field">
              <label htmlFor="ts-focus">Focus length</label>
              <NumberInput
                id="ts-focus"
                label="Focus length in minutes"
                value={timerSettings.focusMin}
                min={1}
                max={180}
                suffix="min"
                onChange={(v) => void updateTimerSettings({ focusMin: v })}
              />
              {isFlow && <div className="field-hint">Pomodoro only — ignored in Flowtime.</div>}
            </div>
            <div className="field">
              <label htmlFor="ts-short">Short break</label>
              <NumberInput
                id="ts-short"
                label="Short break in minutes"
                value={timerSettings.shortBreakMin}
                min={1}
                max={60}
                suffix="min"
                onChange={(v) => void updateTimerSettings({ shortBreakMin: v })}
              />
            </div>
            <div className="field">
              <label htmlFor="ts-long">Long break</label>
              <NumberInput
                id="ts-long"
                label="Long break in minutes"
                value={timerSettings.longBreakMin}
                min={1}
                max={120}
                suffix="min"
                onChange={(v) => void updateTimerSettings({ longBreakMin: v })}
              />
            </div>
            <div className="field">
              <label htmlFor="ts-cycles">Long break after</label>
              <NumberInput
                id="ts-cycles"
                label="Focus sessions before a long break"
                value={timerSettings.cyclesBeforeLong}
                min={2}
                max={12}
                suffix="focus blocks"
                onChange={(v) => void updateTimerSettings({ cyclesBeforeLong: v })}
              />
            </div>
          </div>
          <div className="ts-preset-row">
            <span className="tiny muted">Quick presets</span>
            <div className="row gap-6 wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void updateTimerSettings({ mode: 'pomodoro', focusMin: 25, shortBreakMin: 5, longBreakMin: 15, cyclesBeforeLong: 4 })}
              >
                Classic 25 / 5 / 15
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void updateTimerSettings({ mode: 'pomodoro', focusMin: 50, shortBreakMin: 10, longBreakMin: 25, cyclesBeforeLong: 2 })}
              >
                Deep 50 / 10 / 25
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void updateTimerSettings({ mode: 'pomodoro', focusMin: 90, shortBreakMin: 15, longBreakMin: 30, cyclesBeforeLong: 2 })}
              >
                Ultra 90 / 15 / 30
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void updateTimerSettings({ mode: 'flowtime' })}>
                <RotateCcw /> Defaults
              </button>
            </div>
          </div>
        </div>

        <div className="ts-section card-inset">
          <div className="ts-section-title">
            <Coffee size={14} /> Flow
          </div>
          <ToggleRow
            title="Start breaks automatically"
            desc="When a Pomodoro focus block finishes, start the break right away instead of waiting for a click."
            checked={timerSettings.autoStartBreaks}
            onChange={(v) => void updateTimerSettings({ autoStartBreaks: v })}
          />
          <div className="divider" style={{ margin: '2px 0' }} />
          <ToggleRow
            title="Start the next focus automatically"
            desc="When a break ends in Pomodoro mode, roll straight into the next focus block."
            checked={timerSettings.autoStartFocus}
            onChange={(v) => void updateTimerSettings({ autoStartFocus: v })}
          />
        </div>

        <div className="ts-section card-inset">
          <div className="ts-section-title">
            <Bell size={14} /> Alerts
          </div>
          <ToggleRow
            title="Desktop notifications"
            desc="Show a system notification when focus completes or a break ends — even if this tab is in the background."
            checked={timerSettings.notifications}
            onChange={(v) => void updateTimerSettings({ notifications: v })}
          />
          <div className="divider" style={{ margin: '2px 0' }} />
          <ToggleRow
            title="Completion chime"
            desc="Play a soft synthesized chime at the end of each block. No audio is downloaded."
            checked={timerSettings.chime}
            onChange={(v) => void updateTimerSettings({ chime: v })}
          />
        </div>

        {running && (
          <div className="ts-info is-warn">
            <Info size={13} />
            <span>
              A {timer?.phase === 'focus' ? 'focus' : 'break'} session is in progress. Duration changes apply the next time the
              timer resets; switch modes now and the next focus block will use the new mode.
            </span>
          </div>
        )}

        <div className="ts-foot">
          <span className="tiny muted">
            <Volume2 size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />
            Timers run on browser alarms, so they keep counting while Nook is closed and catch up when you return.
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
