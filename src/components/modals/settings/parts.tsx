import type { ReactNode } from 'react';

export function SettingsPage({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="stg-page">
      <div className="stg-page-head">
        <h2 className="stg-page-title">{title}</h2>
        {desc && <p className="stg-page-desc">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

export function SettingsSection({
  title,
  desc,
  icon,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  desc?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`stg-section card-inset ${className ?? ''}`}>
      {(title || action) && (
        <div className="stg-section-head">
          <div className="grow">
            {title && (
              <h3 className="stg-section-title">
                {icon}
                {title}
              </h3>
            )}
            {desc && <div className="stg-section-desc">{desc}</div>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** i;
  return `${val >= 100 || i === 0 ? Math.round(val) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`;
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}
