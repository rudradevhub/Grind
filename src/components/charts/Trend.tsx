'use client';

import { useId } from 'react';
import { cn } from '@/lib/cn';
import { formatShortDate } from '@/lib/domain/dates';
import type { TrendPoint } from '@/lib/domain/analytics';

/**
 * A small trend chart, drawn as inline SVG.
 *
 * No chart library: this is one polyline, one area fill and an optional goal
 * line. A library would add far more bytes than the whole page and would still
 * need overriding to match the theme. The `viewBox` does the scaling, so it
 * stays sharp at any width without a resize observer.
 */
export function Trend({
  points,
  goal,
  tone = 'accent',
  height = 72,
  format = (v: number) => String(Math.round(v)),
  label,
  className,
}: {
  points: TrendPoint[];
  /** Draws a dashed reference line, e.g. the water goal. */
  goal?: number | undefined;
  tone?: 'accent' | 'water' | 'success' | 'streak';
  height?: number;
  format?: (value: number) => string;
  label: string;
  className?: string;
}) {
  const gradientId = useId();

  if (points.length < 2) {
    return (
      <div
        className={cn('grid place-items-center text-[13px] text-ink-3', className)}
        style={{ height }}
      >
        Not enough history yet
      </div>
    );
  }

  const width = 300;
  const padY = 8;
  const values = points.map((p) => p.value);
  const rawMax = Math.max(...values, goal ?? 0);
  const max = rawMax > 0 ? rawMax : 1;

  const x = (i: number) => (i / (points.length - 1)) * width;
  const y = (v: number) => padY + (1 - v / max) * (height - padY * 2);

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${width},${height - padY} L0,${height - padY} Z`;
  const color = `var(--${tone === 'accent' ? 'accent' : tone})`;

  const last = points.at(-1);
  const first = points[0];

  return (
    <figure className={cn('w-full', className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full block"
        style={{ height }}
        role="img"
        aria-label={`${label}. ${points.length} days, from ${format(first?.value ?? 0)} to ${format(last?.value ?? 0)}.`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>

        {goal !== undefined && goal > 0 ? (
          <line
            x1="0"
            x2={width}
            y1={y(goal)}
            y2={y(goal)}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}

        <path d={area} fill={`url(#${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={x(points.length - 1)} cy={y(last?.value ?? 0)} r="3" fill={color} vectorEffect="non-scaling-stroke" />
      </svg>

      <figcaption className="flex justify-between text-[11px] text-ink-3 mt-1.5 tnum">
        <span>{first ? formatShortDate(first.date) : ''}</span>
        <span>{last ? formatShortDate(last.date) : ''}</span>
      </figcaption>
    </figure>
  );
}

/**
 * A weekday-by-weekday bar chart. Answers "which day of the week do I slip?",
 * which a time series cannot.
 */
export function WeekdayBars({
  values,
  labels,
  format = (v: number) => `${Math.round(v * 100)}%`,
  className,
  trackHeight = 76,
}: {
  /** Seven values, 0..1, starting from the user's week start. */
  values: number[];
  labels: string[];
  format?: (value: number) => string;
  className?: string;
  trackHeight?: number;
}) {
  // Two things matter here and both were got wrong once:
  //
  // 1. Bars are scaled against a full 0..1 axis, not against the tallest bar.
  //    Normalising to the max stretches a 48%-to-64% spread over the whole
  //    height and makes an ordinary week look dramatic.
  //
  // 2. The fill is a percentage of an explicitly sized track, not of the flex
  //    column. Sizing against the column let flexbox clamp every value above
  //    ~55% to the same pixel height, which silently flattened the data.
  return (
    <div className={cn('flex items-end gap-1.5', className)}>
      {values.map((value, i) => {
        const pct = Math.max(0, Math.min(1, value));
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
            <span className="text-[10px] text-ink-3 tnum">{format(value)}</span>
            <div
              className="relative w-full rounded-[4px] bg-surface-2 shrink-0 overflow-hidden"
              style={{ height: trackHeight }}
              title={`${labels[i]}: ${format(value)}`}
            >
              <div
                className="absolute inset-x-0 bottom-0 rounded-[4px] bg-accent/85"
                style={{
                  height: `${Math.max(3, pct * 100)}%`,
                  transition: 'height var(--dur-slow) var(--ease)',
                }}
              />
            </div>
            <span className="text-[11px] text-ink-3">{labels[i]}</span>
          </div>
        );
      })}
    </div>
  );
}
