import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Card({
  className,
  inset = false,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { inset?: boolean }) {
  return (
    <div
      className={cn(
        'bg-surface border border-line rounded-card',
        'shadow-[var(--shadow-card)]',
        inset && 'p-4 sm:p-5',
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-tight truncate">{title}</h2>
        {subtitle ? <p className="text-[13px] text-ink-2 mt-0.5 truncate">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0 -mt-1 -mr-1">{action}</div> : null}
    </div>
  );
}

/** A section heading used between cards, not inside them. */
export function SectionTitle({
  children,
  action,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3 mb-2.5', className)}>
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{children}</h2>
      {action}
    </div>
  );
}
