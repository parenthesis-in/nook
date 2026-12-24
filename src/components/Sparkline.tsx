import { useId } from 'react';

export function Sparkline({
  values,
  width = 220,
  height = 46,
  stroke = 'var(--accent-soft)',
  strokeWidth = 1.8,
  showArea = true,
  showDot = true,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
  strokeWidth?: number;
  showArea?: boolean;
  showDot?: boolean;
  className?: string;
}) {
  const gradientId = useId().replace(/[:]/g, '');
  if (!values.length) return null;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const points = values.map((v, i) => {
    const x = values.length === 1 ? width / 2 : pad + (i / (values.length - 1)) * innerW;
    const y = span === 0 ? height / 2 : pad + innerH - ((v - min) / span) * innerH;
    return { x, y };
  });
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const area = `${line} L${points[points.length - 1].x.toFixed(2)},${height - 1} L${points[0].x.toFixed(2)},${height - 1} Z`;
  const last = points[points.length - 1];
  return (
    <svg
      className={className ?? 'sparkline'}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Trend from ${Math.round(min)} to ${Math.round(max)}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.32" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {showArea && <path d={area} fill={`url(#${gradientId})`} />}
      <path d={line} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {showDot && <circle cx={last.x} cy={last.y} r={2.6} fill={stroke} />}
    </svg>
  );
}
