'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useAnalyticsContext, useIndex } from '@/lib/store/hooks';
import { summariseDay } from '@/lib/domain/analytics';
import { dayOfWeek, formatLongDate, lastNDays, parseISODate, weekdayNarrow } from '@/lib/domain/dates';

/**
 * The last seven days, each column filled to that day's score. It answers "how
 * has my week gone?" without opening another screen. A day with nothing logged
 * stays empty rather than reading as a failure.
 */
export function WeekStrip() {
  const { data } = useStore();
  const index = useIndex();
  const ctx = useAnalyticsContext();

  const days = useMemo(
    () => lastNDays(ctx.today, 7).map((date) => summariseDay(data, index, date, ctx)),
    [data, index, ctx],
  );

  return (
    <nav aria-label="Last seven days" className="grid grid-cols-7 gap-1.5">
      {days.map((day) => {
        const today = day.date === ctx.today;
        const logged = day.rating !== 'empty';
        const fill = logged ? Math.max(6, day.score.overall) : 0;
        return (
          <Link
            key={day.date}
            href={`/calendar?date=${day.date}` as never}
            aria-label={`${formatLongDate(day.date)}: ${logged ? `${day.score.overall} percent` : 'nothing logged'}`}
            aria-current={today ? 'date' : undefined}
            className="group flex flex-col items-center gap-1.5 press"
          >
            <span
              className={cn(
                'relative h-14 w-full rounded-[10px] bg-surface-2 overflow-hidden',
                today && 'ring-2 ring-[var(--ring)] ring-offset-2 ring-offset-[var(--canvas)]',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'absolute inset-x-0 bottom-0',
                  day.score.overall >= 80 ? 'bg-success' : day.score.overall >= 50 ? 'bg-success/55' : 'bg-success/30',
                )}
                style={{ height: `${fill}%`, transition: 'height var(--dur-slow) var(--ease)' }}
              />
            </span>
            <span className={cn('text-[11.5px] tnum', today ? 'text-ink font-semibold' : 'text-ink-3')}>
              {weekdayNarrow(dayOfWeek(day.date))} {parseISODate(day.date).getDate()}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
