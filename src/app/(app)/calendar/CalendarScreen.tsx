'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookOpen, ChevronLeft, ChevronRight, Droplets, NotebookPen, Timer } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { HabitRow } from '@/components/habits/HabitRow';
import { HabitValueSheet, useHabitSheet } from '@/components/habits/HabitValueSheet';
import { JournalCard } from '@/components/journal/JournalCard';
import { Ring } from '@/components/ui/Progress';
import { Badge } from '@/components/ui/Bits';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useAnalyticsContext, useIndex, useStreaks, useToday } from '@/lib/store/hooks';
import { summariseDay } from '@/lib/domain/analytics';
import { RATING_LABEL, type DayRating } from '@/lib/domain/score';
import {
  addMonths,
  formatLongDate,
  isISODate,
  monthGrid,
  monthName,
  parseISODate,
  startOfMonth,
  weekdayNarrow,
  weekdayOrder,
} from '@/lib/domain/dates';
import { formatDuration } from '@/lib/domain/dates';
import type { ISODate } from '@/lib/types';

const RATING_STYLE: Record<DayRating, string> = {
  excellent: 'bg-success text-white',
  good: 'bg-success/35 text-ink',
  average: 'bg-streak/35 text-ink',
  poor: 'bg-danger/25 text-ink',
  empty: 'bg-transparent text-ink-3',
};

/**
 * History.
 *
 * Colour encodes how a day went, but an untouched day is left blank rather than
 * painted red. A calendar that shows a wall of failures for the weeks before you
 * installed the app is the fastest way to make someone delete it.
 */
export function CalendarScreen() {
  const { data } = useStore();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  const today = useToday();
  const streaks = useStreaks();
  const params = useSearchParams();

  const requested = params.get('date');
  const initial = requested && isISODate(requested) ? requested : today;

  const [selected, setSelected] = useState<ISODate>(initial);
  const [cursor, setCursor] = useState<ISODate>(startOfMonth(initial));

  const weekStartsOn = ctx.weekStartsOn;
  const grid = useMemo(() => monthGrid(cursor, weekStartsOn), [cursor, weekStartsOn]);
  const cursorMonth = parseISODate(cursor).getMonth();

  const summaries = useMemo(() => {
    const map = new Map<ISODate, ReturnType<typeof summariseDay>>();
    for (const date of grid) {
      if (date > today) continue;
      map.set(date, summariseDay(data, index, date, ctx));
    }
    return map;
  }, [grid, data, index, ctx, today]);

  const day = useMemo(() => summariseDay(data, index, selected, ctx), [data, index, selected, ctx]);
  const isFuture = selected > today;
  const sheet = useHabitSheet(day.states);

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader title="Calendar" subtitle="Every day you have tracked." />

      <div className="lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-7 lg:items-start">
        {/* ---- Month grid ---- */}
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, -1))}
              aria-label="Previous month"
              className="size-9 rounded-full grid place-items-center text-ink-2 hover:bg-surface-2 press"
            >
              <ChevronLeft aria-hidden className="size-[18px]" />
            </button>
            <h2 className="text-[15px] font-semibold tnum">
              {monthName(cursor)} {parseISODate(cursor).getFullYear()}
            </h2>
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, 1))}
              aria-label="Next month"
              className="size-9 rounded-full grid place-items-center text-ink-2 hover:bg-surface-2 press"
            >
              <ChevronRight aria-hidden className="size-[18px]" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {weekdayOrder(weekStartsOn).map((dow) => (
              <div key={dow} className="text-center text-[11px] font-medium text-ink-3 py-1" aria-hidden>
                {weekdayNarrow(dow)}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {grid.map((date) => {
              const inMonth = parseISODate(date).getMonth() === cursorMonth;
              const summary = summaries.get(date);
              const rating: DayRating = date > today ? 'empty' : (summary?.rating ?? 'empty');
              const isSelected = date === selected;
              const isToday = date === today;

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelected(date)}
                  disabled={date > today}
                  aria-label={`${formatLongDate(date)}. ${RATING_LABEL[rating]}${
                    summary && !summary.score.empty ? `, ${summary.score.overall} percent` : ''
                  }`}
                  aria-current={isToday ? 'date' : undefined}
                  className={cn(
                    'aspect-square rounded-[9px] grid place-items-center text-[13px] tnum relative',
                    'transition-colors duration-[160ms] press',
                    RATING_STYLE[rating],
                    !inMonth && 'opacity-35',
                    date > today && 'opacity-25 cursor-default',
                    isSelected && 'ring-2 ring-[var(--ring)] ring-offset-2 ring-offset-[var(--surface)]',
                  )}
                >
                  {parseISODate(date).getDate()}
                  {isToday ? (
                    <span
                      aria-hidden
                      className={cn(
                        'absolute bottom-1 size-1 rounded-full',
                        rating === 'excellent' ? 'bg-white' : 'bg-ink',
                      )}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-4 pt-4 border-t border-line">
            {(['excellent', 'good', 'average', 'poor'] as DayRating[]).map((rating) => (
              <span key={rating} className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-3">
                <span aria-hidden className={cn('size-2.5 rounded-[3px]', RATING_STYLE[rating])} />
                {RATING_LABEL[rating]}
              </span>
            ))}
          </div>
        </Card>

        {/* ---- Selected day ---- */}
        <div className="mt-5 lg:mt-0 space-y-5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-4">
              <Ring
                value={day.score.overall / 100}
                size={72}
                stroke={7}
                label={day.score.empty ? '—' : `${day.score.overall}%`}
                tone={day.score.overall >= 80 ? 'success' : 'accent'}
              />
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold leading-tight">{formatLongDate(selected)}</h2>
                <p className="text-[13px] text-ink-2 mt-1">
                  {isFuture ? 'Still to come' : RATING_LABEL[day.rating]}
                  {day.score.expected > 0 && !isFuture
                    ? ` · ${day.score.completed} of ${day.score.expected} habits`
                    : ''}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {day.water > 0 ? (
                    <Badge tone="water">
                      <Droplets aria-hidden className="size-3" />
                      {day.water >= 1000 ? `${(day.water / 1000).toFixed(1)}L` : `${day.water}ml`}
                    </Badge>
                  ) : null}
                  {day.focusMinutes > 0 ? (
                    <Badge>
                      <Timer aria-hidden className="size-3" />
                      {formatDuration(day.focusMinutes * 60)}
                    </Badge>
                  ) : null}
                  {day.readingPages > 0 ? (
                    <Badge>
                      <BookOpen aria-hidden className="size-3" />
                      {day.readingPages}p
                    </Badge>
                  ) : null}
                  {day.hasJournal ? (
                    <Badge>
                      <NotebookPen aria-hidden className="size-3" />
                      Journal
                    </Badge>
                  ) : null}
                  {day.tasksDue > 0 ? (
                    <Badge>
                      {day.tasksDone}/{day.tasksDue} tasks
                    </Badge>
                  ) : null}
                </div>
              </div>
            </div>
          </Card>

          <section aria-label="Habits on this day">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2.5">
              Habits
            </h3>
            <Card className="overflow-hidden">
              {day.states.length === 0 ? (
                <p className="px-4 py-8 text-center text-[14px] text-ink-2">No habits set up yet.</p>
              ) : (
                day.states.map((state) => (
                  <HabitRow
                    key={state.habit.id}
                    state={state}
                    date={selected}
                    streak={streaks.get(state.habit.id)}
                    readOnly={isFuture}
                    onOpen={sheet.onOpen}
                  />
                ))
              )}
            </Card>
            {!isFuture && selected !== today ? (
              <p className="text-[12.5px] text-ink-3 mt-2">
                You can still fill in a past day — nothing is locked.
              </p>
            ) : null}
          </section>

          <section aria-label="Journal for this day">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3 mb-2.5">
              Journal
            </h3>
            <JournalCard date={selected} readOnly={isFuture} />
          </section>
        </div>
      </div>

      <div className="h-8" />

      {sheet.openState ? (
        <HabitValueSheet
          open
          onClose={sheet.onClose}
          state={sheet.openState}
          date={selected}
          {...(streaks.get(sheet.openState.habit.id)
            ? { streak: streaks.get(sheet.openState.habit.id)! }
            : {})}
        />
      ) : null}
    </div>
  );
}
