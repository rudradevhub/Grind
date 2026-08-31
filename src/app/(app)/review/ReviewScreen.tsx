'use client';

import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Ring } from '@/components/ui/Progress';
import { Badge, EmptyState, Stat } from '@/components/ui/Bits';
import { Textarea } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { useStore } from '@/lib/store/DataProvider';
import { useActions } from '@/lib/store/actions';
import { useAnalyticsContext, useIndex, useStreaks, useToday } from '@/lib/store/hooks';
import { weeklyReview } from '@/lib/domain/analytics';
import { consistencyLabel } from '@/lib/domain/habits';
import { addDays, formatDuration, formatShortDate, weekdayNarrow, dayOfWeek } from '@/lib/domain/dates';

/**
 * The weekly review.
 *
 * Written to be read on a Sunday evening. Wins come before shortfalls, the
 * shortfall list is capped at three so it never becomes a wall of failure, and
 * the closing prompt is forward-looking. The point is to make the next week more
 * likely, not to grade the last one.
 */
export function ReviewScreen() {
  const { data } = useStore();
  const actions = useActions();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  const today = useToday();
  const streaks = useStreaks();
  const [offset, setOffset] = useState(0);

  const anchor = addDays(today, offset * 7);
  const review = useMemo(() => weeklyReview(data, index, anchor, ctx), [data, index, anchor, ctx]);

  // The reflection is stored on the journal entry for the last day of the week,
  // which is where it belongs chronologically and keeps the schema honest.
  const reflectionDate = review.weekEnd < today ? review.weekEnd : today;
  const reflection = data.journalEntries.find((j) => j.date === reflectionDate)?.improve ?? '';
  const [draft, setDraft] = useState<string | null>(null);

  const isCurrentWeek = offset === 0;
  const hasData = review.daysLogged > 0;

  return (
    <div className="mx-auto w-full max-w-[860px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Your week"
        subtitle={`${formatShortDate(review.weekStart)} – ${formatShortDate(review.weekEnd)}`}
        action={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setOffset((o) => o - 1)}
              aria-label="Previous week"
              className="size-9 rounded-full grid place-items-center text-ink-2 hover:bg-surface-2 press"
            >
              <ChevronLeft aria-hidden className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setOffset((o) => Math.min(0, o + 1))}
              disabled={isCurrentWeek}
              aria-label="Next week"
              className="size-9 rounded-full grid place-items-center text-ink-2 hover:bg-surface-2 press disabled:opacity-30"
            >
              <ChevronRight aria-hidden className="size-[18px]" />
            </button>
          </div>
        }
      />

      {!hasData ? (
        <Card>
          <EmptyState
            title={isCurrentWeek ? 'This week is just getting started' : 'Nothing logged this week'}
            message="Your review fills in as you track. Come back at the end of the week."
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {/* ---- Headline ---- */}
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-5">
              <Ring
                value={review.consistency / 100}
                size={104}
                stroke={10}
                label={`${Math.round(review.consistency)}%`}
                sublabel="consistency"
                tone={review.consistency >= 80 ? 'success' : 'accent'}
              />
              <div className="min-w-0">
                <p className="text-[19px] font-semibold tracking-tight">
                  {consistencyLabel(review.consistency / 100)}
                </p>
                <p className="text-[14px] text-ink-2 mt-1 leading-relaxed">
                  {review.daysLogged} {review.daysLogged === 1 ? 'day' : 'days'} logged
                  {isCurrentWeek ? ' so far' : ''}.
                </p>
                {review.delta !== null ? (
                  <p
                    className={cn(
                      'inline-flex items-center gap-1 text-[13px] font-medium mt-2 tnum',
                      review.delta >= 0 ? 'text-success' : 'text-ink-2',
                    )}
                  >
                    {review.delta >= 0 ? (
                      <ArrowUp aria-hidden className="size-3.5" />
                    ) : (
                      <ArrowDown aria-hidden className="size-3.5" />
                    )}
                    {Math.abs(Math.round(review.delta))} points vs last week
                  </p>
                ) : null}
              </div>
            </div>

            {/* Seven days at a glance. */}
            <div className="flex gap-1.5 mt-5">
              {review.summaries.map((summary) => {
                const future = summary.date > today;
                return (
                  <div key={summary.date} className="flex-1 text-center min-w-0">
                    <div
                      className={cn(
                        'h-12 rounded-[8px] grid place-items-center text-[12px] font-medium tnum',
                        future
                          ? 'bg-surface-2 text-ink-3 opacity-40'
                          : summary.rating === 'excellent'
                            ? 'bg-success text-white'
                            : summary.rating === 'good'
                              ? 'bg-success/35'
                              : summary.rating === 'average'
                                ? 'bg-streak/35'
                                : summary.rating === 'poor'
                                  ? 'bg-danger/25'
                                  : 'bg-surface-2 text-ink-3',
                      )}
                      title={`${formatShortDate(summary.date)}: ${summary.score.empty ? 'nothing logged' : `${summary.score.overall}%`}`}
                    >
                      {future || summary.score.empty ? '' : summary.score.overall}
                    </div>
                    <span className="block text-[11px] text-ink-3 mt-1">
                      {weekdayNarrow(dayOfWeek(summary.date))}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* ---- Numbers ---- */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card inset>
              <Stat
                value={review.waterAverage >= 1000 ? `${(review.waterAverage / 1000).toFixed(1)}L` : `${Math.round(review.waterAverage)}ml`}
                label="Water average"
                tone="water"
                hint={review.waterGoal ? `goal ${(review.waterGoal / 1000).toFixed(1)}L` : undefined}
              />
            </Card>
            <Card inset>
              <Stat
                value={review.sleepAverageMinutes === null ? '—' : formatDuration(review.sleepAverageMinutes * 60)}
                label="Sleep average"
              />
            </Card>
            <Card inset>
              <Stat value={formatDuration(review.focusMinutes * 60)} label="Productive time" />
            </Card>
            <Card inset>
              <Stat
                value={review.readingPages}
                label="Pages read"
                hint={review.booksFinished > 0 ? `${review.booksFinished} finished` : undefined}
              />
            </Card>
          </div>

          {/* ---- Wins ---- */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Wins</h2>
            {review.wins.length === 0 ? (
              <p className="text-[14px] text-ink-2 mt-2 leading-relaxed">
                Nothing hit 80% this week — that just means next week has room. Pick one habit to
                protect.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {review.wins.slice(0, 5).map((stat) => {
                  const streak = streaks.get(stat.habit.id);
                  return (
                    <li key={stat.habit.id} className="flex items-center gap-3">
                      <span className="grow min-w-0 text-[15px] truncate">{stat.habit.name}</span>
                      {(streak?.current ?? 0) >= 2 ? (
                        <Badge tone="streak">
                          <Flame aria-hidden className="size-3" />
                          {streak?.current}
                        </Badge>
                      ) : null}
                      <span className="text-[14px] font-semibold text-success tnum shrink-0">
                        {Math.round(stat.rate * 100)}%
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* ---- Needs work ---- */}
          {review.needsWork.length > 0 ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                Worth a look
              </h2>
              <ul className="mt-3 space-y-2.5">
                {/* Capped at three: a longer list stops being a nudge and starts
                    being a lecture. */}
                {review.needsWork.slice(0, 3).map((stat) => (
                  <li key={stat.habit.id} className="flex items-center gap-3">
                    <span className="grow min-w-0 text-[15px] truncate">{stat.habit.name}</span>
                    <span className="text-[14px] font-semibold text-ink-2 tnum shrink-0">
                      {Math.round(stat.rate * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[12.5px] text-ink-3 mt-3 leading-relaxed">
                One of these is usually enough to focus on. Trying to fix all three at once is how
                weeks go sideways.
              </p>
            </Card>
          ) : null}

          {/* ---- Best / weakest ---- */}
          {review.bestHabit || review.weakestHabit ? (
            <div className="grid sm:grid-cols-2 gap-3">
              {review.bestHabit ? (
                <Card inset>
                  <p className="text-[12px] text-ink-3 uppercase tracking-[0.06em] font-semibold">
                    Strongest habit
                  </p>
                  <p className="text-[17px] font-semibold mt-1.5 truncate">{review.bestHabit.habit.name}</p>
                  <p className="text-[13px] text-ink-2 mt-0.5 tnum">
                    {Math.round(review.bestHabit.rate * 100)}% this week
                  </p>
                </Card>
              ) : null}
              {review.weakestHabit ? (
                <Card inset>
                  <p className="text-[12px] text-ink-3 uppercase tracking-[0.06em] font-semibold">
                    Needs the most attention
                  </p>
                  <p className="text-[17px] font-semibold mt-1.5 truncate">{review.weakestHabit.habit.name}</p>
                  <p className="text-[13px] text-ink-2 mt-0.5 tnum">
                    {Math.round(review.weakestHabit.rate * 100)}% this week
                  </p>
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* ---- Reflection ---- */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-semibold">What will you do better next week?</h2>
            <p className="text-[13px] text-ink-2 mt-1">One sentence is plenty.</p>
            <Textarea
              className="mt-3"
              rows={3}
              value={draft ?? reflection}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                if (draft !== null && draft !== reflection) {
                  actions.saveJournal(reflectionDate, { improve: draft.trim() || null });
                }
                setDraft(null);
              }}
              placeholder="Next week I will…"
              aria-label="Reflection for next week"
            />
          </Card>
        </div>
      )}

      <div className="h-8" />
    </div>
  );
}
