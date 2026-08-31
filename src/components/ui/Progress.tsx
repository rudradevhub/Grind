'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The daily completion ring.
 *
 * Drawn as inline SVG rather than a chart library: it is one arc, it has to
 * animate smoothly, and it must inherit the theme's colours. The arc is
 * animated via stroke-dashoffset so it sweeps rather than redrawing, and the
 * whole thing is `aria-hidden` with the real value exposed on a wrapping
 * progressbar role — a screen reader should hear "72 percent", not a path.
 */
export function Ring({
  value,
  size = 96,
  stroke = 8,
  label,
  sublabel,
  tone = 'accent',
  className,
}: {
  /** 0..1 */
  value: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  sublabel?: ReactNode;
  tone?: 'accent' | 'water' | 'success';
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped);
  const color =
    tone === 'water' ? 'var(--water)' : tone === 'success' ? 'var(--success)' : 'var(--accent)';

  return (
    <div
      className={cn('relative inline-grid place-items-center shrink-0', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={Math.round(clamped * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--border)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset var(--dur-slow) var(--ease)' }}
        />
      </svg>
      {label !== undefined ? (
        <div className="absolute inset-0 grid place-items-center text-center leading-none">
          <div>
            <div className="text-[22px] font-semibold tnum tracking-tight">{label}</div>
            {sublabel ? <div className="text-[11px] text-ink-3 mt-1">{sublabel}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Bar({
  value,
  tone = 'accent',
  className,
  height = 6,
  label,
}: {
  /** 0..1 */
  value: number;
  tone?: 'accent' | 'water' | 'success' | 'streak' | 'danger';
  className?: string;
  height?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const color = `var(--${tone === 'accent' ? 'accent' : tone})`;
  return (
    <div
      className={cn('w-full rounded-full bg-surface-3 overflow-hidden', className)}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(clamped * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(label ? { 'aria-label': label } : {})}
    >
      <div
        className="h-full rounded-full"
        style={{
          width: `${clamped * 100}%`,
          background: color,
          transition: 'width var(--dur-slow) var(--ease)',
        }}
      />
    </div>
  );
}

/**
 * A row of small bars — used for 7- and 30-day habit history. Preferred over a
 * line chart because the question being answered is "which days did I miss?",
 * which is categorical, not continuous.
 */
export function MiniBars({
  values,
  className,
  height = 28,
  labels,
}: {
  /** Each entry is 0..1, or null for a neutral (skipped / not-expected) day. */
  values: (number | null)[];
  className?: string;
  height?: number;
  labels?: string[];
}) {
  return (
    <div className={cn('flex items-end gap-[3px]', className)} style={{ height }} aria-hidden>
      {values.map((v, i) => {
        const neutral = v === null;
        const h = neutral ? 0.18 : Math.max(0.12, v);
        return (
          <div
            key={i}
            title={labels?.[i]}
            className="flex-1 rounded-[2px] min-w-[3px]"
            style={{
              height: `${h * 100}%`,
              background: neutral
                ? 'var(--border)'
                : (v ?? 0) >= 1
                  ? 'var(--success)'
                  : (v ?? 0) > 0
                    ? 'color-mix(in oklab, var(--success) 45%, var(--border))'
                    : 'var(--border-strong)',
              transition: 'height var(--dur) var(--ease)',
            }}
          />
        );
      })}
    </div>
  );
}
