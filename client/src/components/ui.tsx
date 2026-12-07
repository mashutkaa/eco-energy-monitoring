import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertCircle, Loader2, type LucideIcon } from 'lucide-react';

export const ICON = { size: 18, strokeWidth: 1.75 } as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'default' | 'ghost';
  size?: 'md' | 'sm';
  icon?: LucideIcon;
  loading?: boolean;
}

/** Кнопка зі спінером замість іконки під час дії. */
export function Button({ variant = 'default', size = 'md', icon: Icon, loading, children, className, disabled, ...rest }: ButtonProps) {
  const cls = ['btn', variant !== 'default' && `btn-${variant}`, size === 'sm' && 'btn-sm', className].filter(Boolean).join(' ');
  return (
    <button className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 {...ICON} className="spin" aria-hidden /> : Icon ? <Icon {...ICON} aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Skeleton({ width, height = 12, className }: { width?: number | string; height?: number; className?: string }) {
  return <span className={['sk', className].filter(Boolean).join(' ')} style={{ width, height }} aria-hidden />;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={['card', className].filter(Boolean).join(' ')}>{children}</section>;
}

export function CardHeader({ title, aside, sub }: { title: string; aside?: ReactNode; sub?: string }) {
  return (
    <div className="card-head">
      <div className="card-head-text">
        <h2>{title}</h2>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {aside}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state" role="alert">
      <AlertCircle {...ICON} className="state-icon err" aria-hidden />
      <p className="state-title">Не вдалося завантажити дані</p>
      <p className="muted">{message}</p>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Спробувати ще раз
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="state">
      <Icon {...ICON} className="state-icon" aria-hidden />
      <p className="state-title">{title}</p>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p className="form-error" role="alert">
      {message}
    </p>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
