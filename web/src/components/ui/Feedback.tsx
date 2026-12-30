import type { ReactNode } from 'react';
import type { DisplayError } from '../format.js';
import { Icon, type IconName } from './icons.js';

export function Notice({
  icon = 'low',
  title,
  children,
  action,
  alert = false,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="notice" role={alert ? 'alert' : undefined}>
      <Icon name={icon} />
      <div className="notice__body">
        <p className="notice__title">{title}</p>
        {children}
      </div>
      {action}
    </div>
  );
}

export function ErrorNotice({
  title,
  error,
  action,
}: {
  title: string;
  error: DisplayError;
  action?: ReactNode;
}) {
  return (
    <Notice icon="failed" title={title} action={action} alert>
      <p>{error.message}</p>
      {error.details.length > 0 && (
        <ul>
          {error.details.map((detail, index) => (
            <li key={index}>{detail}</li>
          ))}
        </ul>
      )}
    </Notice>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <p className="empty__title">{title}</p>
      {children}
    </div>
  );
}

export function Skeleton({ label, rows }: { label: string; rows: number }) {
  return (
    <div className="skeleton" role="status">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton__row" aria-hidden="true">
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
