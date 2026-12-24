import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AudioLines,
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Coffee,
  Flame,
  Moon,
  Radio,
  Sun,
  Sunrise,
  Sunset,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { SOUND_DEFS } from '../shared/defaults';
import type { SoundId } from '../shared/types';
import type { WeatherIconName } from '../shared/weather';

/* ------------------------------------------------------------------ */
/* Brand logo (arched sunrise mark recreated as SVG)                   */
/* ------------------------------------------------------------------ */

export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nook-logo-arch" x1="14" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F9D3A2" />
          <stop offset="0.5" stopColor="#E7A76C" />
          <stop offset="1" stopColor="#B8763F" />
        </linearGradient>
        <linearGradient id="nook-logo-sun" x1="32" y1="22" x2="32" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF1DC" />
          <stop offset="1" stopColor="#F3B677" />
        </linearGradient>
        <clipPath id="nook-logo-arch-clip">
          <path d="M12 52V34C12 22.954 20.954 14 32 14C43.046 14 52 22.954 52 34V52H12Z" />
        </clipPath>
      </defs>
      <path
        d="M10 54V34C10 21.85 19.85 12 32 12C44.15 12 54 21.85 54 34V54"
        stroke="url(#nook-logo-arch)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <g clipPath="url(#nook-logo-arch-clip)">
        <circle cx="32" cy="42" r="11" fill="url(#nook-logo-sun)" />
        <rect x="10" y="44" width="44" height="12" fill="#141B22" />
        <path d="M14 46.5C20 43.6 25.4 43.6 32 46.5C38.6 43.6 44 43.6 50 46.5" stroke="#E7A76C" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M18 51C23 49 27 49 32 51C37 49 41 49 46 51" stroke="#9DB4C8" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
      </g>
      <circle cx="32" cy="12" r="2.2" fill="#FBE6CB" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Weather + sound glyphs                                              */
/* ------------------------------------------------------------------ */

const WEATHER_ICON_MAP: Record<WeatherIconName, typeof Sun> = {
  sun: Sun,
  sunrise: Sunrise,
  sunset: Sunset,
  moon: Moon,
  'cloud-sun': CloudSun,
  'cloud-moon': CloudMoon,
  cloud: Cloud,
  'cloud-fog': CloudFog,
  'cloud-drizzle': CloudDrizzle,
  'cloud-rain': CloudRain,
  'cloud-snow': CloudSnow,
  'cloud-lightning': CloudLightning,
  thermometer: CloudSun,
};

export function WeatherGlyph({ icon, size = 16, strokeWidth = 1.9 }: { icon: WeatherIconName; size?: number; strokeWidth?: number }) {
  const Icon = WEATHER_ICON_MAP[icon] ?? Cloud;
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}

const SOUND_ICON_MAP: Record<SoundId, typeof Sun> = {
  rain: CloudRain,
  campfire: Flame,
  forest: Trees,
  cafe: Coffee,
  brown: Waves,
  white: AudioLines,
  pink: Radio,
};

export function SoundGlyph({ id, size = 16 }: { id: SoundId; size?: number }) {
  const Icon = SOUND_ICON_MAP[id] ?? AudioLines;
  return <Icon size={size} aria-hidden="true" />;
}

export { SOUND_DEFS };

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

export interface ModalProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: ReactNode;
  footer?: ReactNode;
  headExtra?: ReactNode;
  bodyClass?: string;
  panelStyle?: CSSProperties;
}

export function Modal({ title, subtitle, icon, onClose, size = 'lg', children, footer, headExtra, bodyClass, panelStyle }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prevActive = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }
    const isTopmost = (): boolean => {
      const own = panel?.closest('.modal-backdrop');
      if (!own) return true;
      const all = document.querySelectorAll('.modal-backdrop');
      // Nested dialogs (e.g. a confirm inside a modal) are portaled later and
      // sit on top — only the topmost dialog should react to Escape and Tab.
      return all.length === 0 || all[all.length - 1] === own;
    };
    const onKey = (event: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
      if (event.key === 'Tab' && panel) {
        const focusables = panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prevActive && document.contains(prevActive)) prevActive.focus({ preventScroll: true });
    };
  }, []);

  const body = (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`modal-panel glass-strong ${size === 'full' ? 'is-xl' : `is-${size}`}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={panelStyle}
      >
        <div className="modal-head">
          {icon && <div className="modal-head-icon">{icon}</div>}
          <div className="grow">
            <h2 className="modal-title" id={titleId}>
              {title}
            </h2>
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
          {headExtra}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" data-tip="Close (Esc)" data-tip-pos="bottom">
            <X />
          </button>
        </div>
        <div className={`modal-body ${bodyClass ?? ''}`}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
  return createPortal(body, document.body);
}

/* ------------------------------------------------------------------ */
/* Form primitives                                                     */
/* ------------------------------------------------------------------ */

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function ToggleRow({
  title,
  desc,
  checked,
  onChange,
  disabled,
}: {
  title: ReactNode;
  desc?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="switch-row">
      <div className="switch-text">
        <span className="switch-title">{title}</span>
        {desc && <span className="switch-desc">{desc}</span>}
      </div>
      <Switch checked={checked} onChange={onChange} label={typeof title === 'string' ? title : 'Toggle'} disabled={disabled} />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: string; icon?: ReactNode; disabled?: boolean }[];
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`seg ${className ?? ''}`} role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`seg-btn ${opt.value === value ? 'is-active' : ''}`}
          aria-pressed={opt.value === value}
          disabled={opt.disabled}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function RangeField({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
  disabled,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: ReactNode;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const fill = max === min ? 0 : Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="range-field">
      <div className="row-between">
        <span className="field-label">{label}</span>
        <span className="range-value tnum">{display ?? value}</span>
      </div>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ ['--fill' as any]: `${fill}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={typeof label === 'string' ? label : undefined}
      />
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field ${className ?? ''}`}>
      {label && <label>{label}</label>}
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger,
  onConfirm,
  onCancel,
  children,
  typedWord,
}: {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
  typedWord?: string;
}) {
  return (
    <Modal
      title={title}
      icon={danger ? <AlertTriangle /> : undefined}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={Boolean(typedWord)}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="modal-body pad">
        {message && <div className="confirm-msg">{message}</div>}
        {children}
      </div>
    </Modal>
  );
}

/* Small helpers */

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spinner-dot" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function CheckMark() {
  return <Check aria-hidden="true" />;
}
