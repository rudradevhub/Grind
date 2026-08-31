'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Skeleton block used while the first payload loads. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={cn('skeleton', className)} style={style} />;
}

export function EmptyState({
  icon,
  title,
  message,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  message?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('text-center px-6 py-10 sm:py-12', className)}>
      {icon ? (
        <div className="mx-auto mb-3 size-11 grid place-items-center rounded-full bg-surface-2 text-ink-3">
          {icon}
        </div>
      ) : null}
      <p className="text-[15px] font-medium">{title}</p>
      {message ? <p className="text-[13px] text-ink-2 mt-1.5 max-w-[34ch] mx-auto leading-relaxed">{message}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('text-center px-6 py-10', className)} role="alert">
      <p className="text-[15px] font-medium">Something went wrong</p>
      <p className="text-[13px] text-ink-2 mt-1.5 max-w-[36ch] mx-auto leading-relaxed">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 h-10 px-4 rounded-[12px] bg-accent text-accent-fg text-[14px] font-medium press"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex items-center justify-between gap-4 py-1 cursor-pointer select-none',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      <span className="min-w-0">
        <span className="block text-[15px]">{label}</span>
        {description ? <span className="block text-[13px] text-ink-2 mt-0.5">{description}</span> : null}
      </span>
      <span className="relative shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={cn(
            'block h-[28px] w-[46px] rounded-full transition-colors duration-[160ms]',
            'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2',
            'peer-focus-visible:outline-[var(--ring)]',
            checked ? 'bg-accent' : 'bg-surface-3',
          )}
        />
        <span
          aria-hidden
          className={cn(
            'absolute top-[3px] left-[3px] size-[22px] rounded-full bg-surface shadow-sm',
            'transition-transform duration-[160ms] ease-[var(--ease)]',
            checked && 'translate-x-[18px]',
          )}
          style={checked ? { background: 'var(--accent-fg)' } : undefined}
        />
      </span>
    </label>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Announced to screen readers when `label` is only an icon or glyph. */
  srLabel?: string;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = 'md',
}: {
  value: T;
  onChange: (next: T) => void;
  options: SegmentedOption<T>[];
  label: string;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex bg-surface-2 rounded-[12px] p-1 gap-1 max-w-full', className)}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.srLabel}
            onClick={() => onChange(opt.value)}
            className={cn(
              'rounded-[9px] font-medium transition-colors duration-[160ms] whitespace-nowrap',
              size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5 text-[14px]',
              active ? 'bg-segment text-ink shadow-[var(--shadow-card)]' : 'text-ink-2 hover:text-ink',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'streak' | 'water' | 'danger';
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-surface-2 text-ink-2',
    success: 'bg-success-soft text-success',
    streak: 'bg-streak-soft text-streak',
    water: 'bg-water-soft text-water',
    danger: 'bg-danger-soft text-danger',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 h-[22px] px-2 rounded-full text-[12px] font-medium tnum',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A labelled statistic. The number leads, the label supports it. */
export function Stat({
  value,
  label,
  hint,
  tone,
  className,
}: {
  value: ReactNode;
  label: string;
  hint?: ReactNode;
  tone?: 'success' | 'danger' | 'water' | 'streak';
  className?: string;
}) {
  // Written out rather than interpolated: Tailwind extracts class names
  // statically, so `text-${tone}` would compile to nothing at all.
  const TONE: Record<string, string> = {
    success: 'text-success',
    danger: 'text-danger',
    water: 'text-water',
    streak: 'text-streak',
  };
  const color = tone ? TONE[tone] : '';
  return (
    <div className={cn('min-w-0', className)}>
      <div className={cn('text-[22px] font-semibold tnum tracking-tight leading-none truncate', color)}>
        {value}
      </div>
      <div className="text-[12px] text-ink-2 mt-1.5 truncate">{label}</div>
      {hint ? <div className="text-[11px] text-ink-3 mt-0.5 truncate">{hint}</div> : null}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn('h-px bg-line', className)} />;
}
