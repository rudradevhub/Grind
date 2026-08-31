'use client';

import { useMemo, useState } from 'react';
import { Flame } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, SectionTitle } from '@/components/ui/Card';
import { Badge, EmptyState, Segmented, Stat } from '@/components/ui/Bits';
import { Bar, MiniBars } from '@/components/ui/Progress';
import { Trend, WeekdayBars } from '@/components/charts/Trend';
import { useStore } from '@/lib/store/DataProvider';
import { useAnalyticsContext, useIndex, useStreaks, useToday } from '@/lib/store/hooks';
import {
  allHabitStats,
  overallStats,
  summariseRange,
  summariseSeries,
} from '@/lib/domain/analytics';
import { consistencyLabel } from '@/lib/domain/habits';
import { addDays, dayOfWeek, formatDuration, formatShortDate, weekdayShort, weekdayOrder } from '@/lib/domain/dates';
import type { Habit } from '@/lib/types';

type Window = '7' | '30' | '90';

const WINDOWS: { value: Window; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

/**
 * Insights.
 *
 * Every card here answers a question the user would actually ask. There is no
 * "total taps" or "days since install" — a number that cannot change a decision
 * does not earn a place on the page.
 */
export function InsightsScreen() {
  const { data, loading } = useStore();
  const index = useIndex();
  const ctx = useAnalyticsContext();
  const today = useToday();
  const streaks = useStreaks();
  const [window, setWindow] = useState<Window>('30');

  const days = Number(window);
  const from = addDays(today, -(days - 1));

  const summaries = useMemo(
    () => summariseRange(data, index, from, today, ctx),
    [data, index, from, today, ctx],
  );

  const overall = useMemo(() => overallStats(summaries), [summaries]);

  const habits = useMemo(
    () =>
      allHabitStats(data, index, from, today, ctx).sort(
        (a, b) => b.rate - a.rate || a.habit.sort_order - b.habit.sort_order,
      ),
    [data, index, from, today, ctx],
  );

  // Trackers get their own cards because they answer different questions from
  // "did I do it" — how much, and how that is trending.
  const waterHabit = data.habits.find((h) => h.special_kind === 'water' && !h.is_archived);
  const water = useMemo(
    () =>
      summariseSeries(
        index.waterByDate,
        from,
        today,
        waterHabit?.target_value ? { target: waterHabit.target_value, direction: 'at_least' } : null,
      ),
    [index.waterByDate, from, today, waterHabit],
  );

  const sleepHabit = useMemo(() => findSleepHabit(data.habits), [data.habits]);
  const sleep = useMemo(() => {
    if (!sleepHabit) return null;
    const series = new Map<string, number>();
    for (const entry of data.habitEntries) {
      if (entry.habit_id === sleepHabit.id && entry.value != null) series.set(entry.date, entry.value);
    }
    return summariseSeries(series, from, today, {
      target: sleepHabit.target_value ?? 420,
      direction: 'at_least',
    });
  }, [data.habitEntries, sleepHabit, from, today]);

  const screenHabit = useMemo(() => findScreenTimeHabit(data.habits), [data.habits]);
  const screen = useMemo(() => {
    if (!screenHabit) return null;
    const series = new Map<string, number>();
    for (const entry of data.habitEntries) {
      if (entry.habit_id === screenHabit.id && entry.value != null) series.set(entry.date, entry.value);
    }
    return summariseSeries(series, from, today, {
      target: screenHabit.target_value ?? 25,
      direction: 'at_most',
    });
  }, [data.habitEntries, screenHabit, from, today]);

  const focus = useMemo(
    () => summariseSeries(index.focusMinutesByDate, from, today, null),
    [index.focusMinutesByDate, from, today],
  );
  const reading = useMemo(
    () => summariseSeries(index.readingPagesByDate, from, today, null),
    [index.readingPagesByDate, from, today],
  );

  const booksFinished = data.books.filter((b) => b.status === 'completed' && b.finished_at && b.finished_at >= from).length;

  // Consistency by weekday, over the same window.
  const weekdayRates = useMemo(() => {
    const order = weekdayOrder(ctx.weekStartsOn);
    const buckets = new Map<number, { done: number; expected: number }>();
    for (const summary of summaries) {
      if (summary.date > today) continue;
      const dow = dayOfWeek(summary.date);
      const bucket = buckets.get(dow) ?? { done: 0, expected: 0 };
      for (const state of summary.states) {
        if (state.status === 'skipped' || state.status === 'pending') continue;
        bucket.expected += 1;
        if (state.status === 'done') bucket.done += 1;
      }
      buckets.set(dow, bucket);
    }
    return order.map((dow) => {
      const bucket = buckets.get(dow);
      return bucket && bucket.expected > 0 ? bucket.done / bucket.expected : 0;
    });
  }, [summaries, ctx.weekStartsOn, today]);

  const hasHistory = overall.activeDays > 0;

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1000px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
        <div className="skeleton h-8 w-40" />
        <div className="skeleton h-[420px] w-full mt-6 rounded-card" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1000px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8">
      <PageHeader
        title="Insights"
        subtitle={hasHistory ? `${overall.activeDays} days with activity` : 'Numbers appear as you log.'}
      />

      <Segmented label="Time range" value={window} onChange={setWindow} options={WINDOWS} className="mb-5" />

      {!hasHistory ? (
        <Card>
          <EmptyState
            title="Nothing to show yet"
            message="Log a few days and this page fills up with your completion rates, streaks and trends."
          />
        </Card>
      ) : (
        <div className="space-y-7">
          {/* ---- Overall ---- */}
          <section aria-labelledby="overall">
            <SectionTitle>
              <span id="overall">Overall</span>
            </SectionTitle>
            <Card className="p-4 sm:p-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Stat
                  value={`${Math.round(overall.consistency)}%`}
                  label="Consistency score"
                  hint={consistencyLabel(overall.consistency / 100)}
                />
                <Stat
                  value={overall.bestDay ? `${overall.bestDay.score.overall}%` : '—'}
                  label="Best day"
                  hint={overall.bestDay ? formatShortDate(overall.bestDay.date) : undefined}
                  tone="success"
                />
                <Stat
                  value={overall.worstDay ? `${overall.worstDay.score.overall}%` : '—'}
                  label="Toughest day"
                  hint={overall.worstDay ? formatShortDate(overall.worstDay.date) : undefined}
                />
                <Stat value={`${overall.activeDays}/${overall.days}`} label="Days logged" />
              </div>

              <div className="mt-5 pt-5 border-t border-line">
                <Trend
                  points={overall.scoreTrend}
                  label="Daily score over time"
                  tone="accent"
                  height={80}
                  format={(v) => `${Math.round(v)}%`}
                />
              </div>
            </Card>
          </section>

          {/* ---- Weekday pattern ---- */}
          <section aria-labelledby="weekday">
            <SectionTitle>
              <span id="weekday">Which days you slip</span>
            </SectionTitle>
            <Card className="p-4 sm:p-5">
              <WeekdayBars
                values={weekdayRates}
                labels={weekdayOrder(ctx.weekStartsOn).map((d) => weekdayShort(d).slice(0, 1))}
              />
              <p className="text-[12.5px] text-ink-3 mt-3">
                Habit completion by day of the week, over the last {days} days.
              </p>
            </Card>
          </section>

          {/* ---- Trackers ---- */}
          <section aria-labelledby="trackers">
            <SectionTitle>
              <span id="trackers">Trackers</span>
            </SectionTitle>
            <div className="grid sm:grid-cols-2 gap-4">
              {waterHabit ? (
                <Card className="p-4 sm:p-5">
                  <h3 className="text-[15px] font-semibold">Water</h3>
                  <div className="flex gap-6 mt-3">
                    <Stat
                      value={formatMl(water.averageAllDays)}
                      label="Daily average"
                      tone="water"
                    />
                    <Stat
                      value={`${Math.round((water.goalRate ?? 0) * 100)}%`}
                      label="Days at goal"
                    />
                  </div>
                  <Trend
                    className="mt-4"
                    points={water.trend}
                    goal={waterHabit.target_value ?? undefined}
                    tone="water"
                    label="Water per day"
                    format={formatMl}
                  />
                </Card>
              ) : null}

              {sleepHabit && sleep ? (
                <Card className="p-4 sm:p-5">
                  <h3 className="text-[15px] font-semibold">Sleep</h3>
                  <div className="flex gap-6 mt-3">
                    <Stat value={formatDuration(sleep.average * 60)} label="Average night" />
                    <Stat
                      value={`${sleep.trend.filter((p) => p.value >= (sleepHabit.target_value ?? 420)).length}`}
                      label={`Nights over ${formatDuration((sleepHabit.target_value ?? 420) * 60)}`}
                    />
                  </div>
                  <Trend
                    className="mt-4"
                    points={sleep.trend}
                    goal={sleepHabit.target_value ?? undefined}
                    tone="accent"
                    label="Sleep per night"
                    format={(v) => formatDuration(v * 60)}
                  />
                </Card>
              ) : null}

              {screenHabit && screen ? (
                <Card className="p-4 sm:p-5">
                  <h3 className="text-[15px] font-semibold">{screenHabit.name}</h3>
                  <div className="flex gap-6 mt-3">
                    <Stat value={`${Math.round(screen.average)}m`} label="Daily average" />
                    <Stat
                      value={`${Math.round((screen.goalRate ?? 0) * 100)}%`}
                      label="Days under limit"
                      tone="success"
                    />
                  </div>
                  <Trend
                    className="mt-4"
                    points={screen.trend}
                    goal={screenHabit.target_value ?? undefined}
                    tone="streak"
                    label="Screen time per day"
                    format={(v) => `${Math.round(v)}m`}
                  />
                </Card>
              ) : null}

              <Card className="p-4 sm:p-5">
                <h3 className="text-[15px] font-semibold">Productivity</h3>
                <div className="flex gap-6 mt-3">
                  <Stat value={formatDuration(focus.total * 60)} label="Total focus" />
                  <Stat value={formatDuration(focus.averageAllDays * 60)} label="Daily average" />
                </div>
                <Trend
                  className="mt-4"
                  points={focus.trend}
                  tone="accent"
                  label="Focus minutes per day"
                  format={(v) => `${Math.round(v)}m`}
                />
              </Card>

              <Card className="p-4 sm:p-5">
                <h3 className="text-[15px] font-semibold">Reading</h3>
                <div className="flex gap-6 mt-3">
                  <Stat value={Math.round(reading.total)} label="Pages read" />
                  <Stat value={booksFinished} label="Books finished" />
                </div>
                <Trend
                  className="mt-4"
                  points={reading.trend}
                  tone="success"
                  label="Pages per day"
                />
              </Card>
            </div>
          </section>

          {/* ---- Per habit ---- */}
          <section aria-labelledby="per-habit">
            <SectionTitle>
              <span id="per-habit">Habit by habit</span>
            </SectionTitle>
            <Card className="overflow-hidden">
              {habits.length === 0 ? (
                <EmptyState title="No habits yet" />
              ) : (
                habits.map((stat) => {
                  const streak = streaks.get(stat.habit.id);
                  const tracked = stat.completed + stat.missed;
                  return (
                    <div key={stat.habit.id} className="px-4 py-3.5 border-b border-line last:border-b-0">
                      <div className="flex items-center gap-3">
                        <span className="min-w-0 grow">
                          <span className="flex items-center gap-2">
                            <span className="text-[15px] truncate">{stat.habit.name}</span>
                            {(streak?.current ?? 0) >= 2 ? (
                              <Badge tone="streak">
                                <Flame aria-hidden className="size-3" />
                                {streak?.current}
                                {streak?.unit === 'week' ? 'w' : 'd'}
                              </Badge>
                            ) : null}
                          </span>
                          <span className="block text-[12.5px] text-ink-3 mt-0.5 tnum">
                            {tracked === 0
                              ? 'Not expected in this window'
                              : `${stat.completed}/${tracked} · best ${streak?.best ?? 0}${streak?.unit === 'week' ? 'w' : 'd'}`}
                          </span>
                        </span>

                        <MiniBars
                          className="hidden sm:flex w-[120px] shrink-0"
                          values={stat.states
                            .slice(-21)
                            .map((s) => (s.status === 'skipped' || s.status === 'pending' ? null : s.progress))}
                        />

                        <span className="text-[15px] font-semibold tnum w-12 text-right shrink-0">
                          {tracked === 0 ? '—' : `${Math.round(stat.rate * 100)}%`}
                        </span>
                      </div>
                      {tracked > 0 ? <Bar value={stat.rate} className="mt-2.5 sm:hidden" tone="success" /> : null}
                    </div>
                  );
                })
              )}
            </Card>
          </section>
        </div>
      )}

      <div className="h-8" />
    </div>
  );
}

/** Sleep: the at_least duration habit that is not driven by a tracker. */
function findSleepHabit(habits: Habit[]): Habit | undefined {
  return habits.find(
    (h) =>
      !h.is_archived &&
      h.kind === 'quantity' &&
      h.unit === 'min' &&
      h.direction === 'at_least' &&
      !h.special_kind,
  );
}

/** Screen time: any at_most minute-based habit. */
function findScreenTimeHabit(habits: Habit[]): Habit | undefined {
  return habits.find(
    (h) => !h.is_archived && h.kind === 'quantity' && h.unit === 'min' && h.direction === 'at_most',
  );
}

function formatMl(ml: number): string {
  if (ml >= 1000) return `${(ml / 1000).toFixed(1)}L`;
  return `${Math.round(ml)}ml`;
}
