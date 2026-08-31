import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function PageHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex items-end justify-between gap-4 mb-5 sm:mb-6', className)}>
      <div className="min-w-0">
        <h1 className="text-[24px] sm:text-[28px] font-semibold tracking-tight leading-tight">{title}</h1>
        {subtitle ? <p className="text-[13.5px] text-ink-2 mt-1 tnum">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
