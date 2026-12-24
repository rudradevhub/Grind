/**
 * Analytics and the weekly review.
 *
 * Every number here is derived from raw rows on demand. The guiding rule is the
 * one from the brief: no vanity metrics. Each statistic exists because it
 * answers a question the user would actually ask — "am I drinking enough?",
 * "which habit is slipping?" — and anything that only existed to fill a card was
 * left out.
 */

import type { Dataset, Habit, ISODate, Profile } from '@/lib/types';
import {
  addDays,
  dateRange,
  daysBetween,
  startOfWeek,
  toISODate,
  weekDates,
} from './dates';
import { derivedTotalsFor, valueResolverFor, type DerivedIndex } from './derive';
import {
  activeHabits,
  consistencyLabel,
  entryKey,
  evaluateDay,
  evaluateHabitDay,
  type HabitDayState,
} from './habits';
import { computeStreak, consistencyOf, type StreakResult } from './streaks';
import { computeDailyScore, ratingFor, type DailyScore, type DayRating } from './score';

export interface DaySummary {
  date: ISODate;
  score: DailyScore;
  rating: DayRating;
  states: HabitDayState[];
  water: number;
  focusMinutes: number;
  readingPages: number;
  hasJournal: boolean;
  tasksDue: number;
  tasksDone: number;
}

export interface AnalyticsContext {
  today: ISODate;
  weekStartsOn: number;
  vacationUntil: ISODate | null;
}

export function contextFrom(profile: Profile | null, today: ISODate): AnalyticsContext {
  return {
    today,
    weekStartsOn: profile?.week_starts_on ?? 1,
    vacationUntil: profile?.vacation_until ?? null,
  };
}

/** Everything about a single day, in one pass. */
export function summariseDay(
  data: Dataset,
  index: DerivedIndex,
  date: ISODate,
  ctx: AnalyticsContext,
): DaySummary {
  const states = evaluateDay(data.habits, index.entriesByKey, date, {
    today: ctx.today,
    allEntries: data.habitEntries,
    weekStartsOn: ctx.weekStartsOn,
    vacationUntil: ctx.vacationUntil,
    derived: derivedTotalsFor(index, date),
  });

  const due = index.tasksByDueDate.get(date) ?? [];
  const score = computeDailyScore({ habitStates: states, tasks: data.tasks, date });
  const water = index.waterByDate.get(date) ?? 0;
  const tasksDone = due.filter((t) => t.completed_at !== null).length;
  const hasJournal = index.journalDates.has(date);

  const touched =
    score.completed > 0 ||
    water > 0 ||
    tasksDone > 0 ||
    hasJournal ||
    states.some((s) => s.value !== null || s.status === 'skipped');

  return {
    date,
    score,
    rating: ratingFor(score.overall, !touched),
    states,
    water,
    focusMinutes: Math.round(index.focusMinutesByDate.get(date) ?? 0),
    readingPages: index.readingPagesByDate.get(date) ?? 0,
    hasJournal,
    tasksDue: due.length,
    tasksDone,
  };
}

export function summariseRange(
  data: Dataset,
  index: DerivedIndex,
  from: ISODate,
  to: ISODate,
  ctx: AnalyticsContext,
): DaySummary[] {
  return dateRange(from, to).map((d) => summariseDay(data, index, d, ctx));
}

// -----------------------------------------------------------------------------
// Per-habit statistics
// -----------------------------------------------------------------------------

export interface HabitStats {
  habit: Habit;
  streak: StreakResult;
  /** Completion over the requested window. */
  rate: number;
  completed: number;
  missed: number;
  /** Last 7 days and last 30 days, for the "is this slipping?" question. */
  week: number;
  month: number;
  /** Chronological day states over the window, for the sparkline. */
  states: HabitDayState[];
}

export function habitStats(
  habit: Habit,
  data: Dataset,
  index: DerivedIndex,
  from: ISODate,
  to: ISODate,
  ctx: AnalyticsContext,
): HabitStats {
  const resolver = valueResolverFor(habit, index);

  const evaluate = (date: ISODate): HabitDayState => {
    const entry = index.entriesByKey.get(entryKey(habit.id, date)) ?? null;
    const override = resolver ? resolver(date) : undefined;
    return evaluateHabitDay(habit, date, entry, {
      today: ctx.today,
      allEntries: data.habitEntries,
      weekStartsOn: ctx.weekStartsOn,
      vacationUntil: ctx.vacationUntil,
      ...(override !== undefined ? { valueOverride: override } : {}),
    });
  };

  const states = dateRange(from, to).map(evaluate);
  const overall = consistencyOf(states);
  const week = consistencyOf(dateRange(addDays(ctx.today, -6), ctx.today).map(evaluate));
  const month = consistencyOf(dateRange(addDays(ctx.today, -29), ctx.today).map(evaluate));

  const streak = computeStreak(habit, {
    entriesByKey: index.entriesByKey,
    allEntries: data.habitEntries,
    today: ctx.today,
    weekStartsOn: ctx.weekStartsOn,
    ...(resolver ? { valueFor: resolver } : {}),
  });

  return {
    habit,
    streak,
    rate: overall.rate,
    completed: overall.completed,
    missed: overall.missed,
    week: week.rate,
    month: month.rate,
    states,
  };
}

export function allHabitStats(
  data: Dataset,
  index: DerivedIndex,
  from: ISODate,
  to: ISODate,
  ctx: AnalyticsContext,
): HabitStats[] {
  return activeHabits(data.habits).map((h) => habitStats(h, data, index, from, to, ctx));
}

// -----------------------------------------------------------------------------
// Tracker roll-ups
// -----------------------------------------------------------------------------

export interface TrendPoint {
  date: ISODate;
  value: number;
}

export interface TrackerSummary {
  /** Mean across days that had any data; 0 when there is none. */
  average: number;
  /** Mean across every day in the window, including empty ones. */
  averageAllDays: number;
  total: number;
  /** Share of days that reached the goal, 0..1. Null when no goal is set. */
  goalRate: number | null;
  daysWithData: number;
  days: number;
  trend: TrendPoint[];
  best: TrendPoint | null;
}

export function summariseSeries(
  series: Map<ISODate, number>,
  from: ISODate,
  to: ISODate,
  goal: { target: number; direction: 'at_least' | 'at_most' } | null,
): TrackerSummary {
  const dates = dateRange(from, to);
  const trend: TrendPoint[] = dates.map((date) => ({ date, value: series.get(date) ?? 0 }));

  let total = 0;
  let daysWithData = 0;
  let goalHits = 0;
  let best: TrendPoint | null = null;

  for (const point of trend) {
    total += point.value;
    if (point.value > 0) {
      daysWithData += 1;
      if (!best || point.value > best.value) best = point;
    }
    if (goal) {
      const hit =
        goal.direction === 'at_least'
          ? point.value >= goal.target
          : point.value > 0 && point.value <= goal.target;
      if (hit) goalHits += 1;
    }
  }

  return {
    average: daysWithData === 0 ? 0 : total / daysWithData,
    averageAllDays: dates.length === 0 ? 0 : total / dates.length,
    total,
    goalRate: goal ? (dates.length === 0 ? 0 : goalHits / dates.length) : null,
    daysWithData,
    days: dates.length,
    trend,
    best,
  };
}

/** Weekly aggregation of a daily series, for the "weekly trend" charts. */
export function weeklyAverages(
  series: Map<ISODate, number>,
  from: ISODate,
  to: ISODate,
  weekStartsOn: number,
): TrendPoint[] {
  const buckets = new Map<ISODate, { sum: number; count: number }>();
  for (const date of dateRange(from, to)) {
    const key = startOfWeek(date, weekStartsOn);
    const bucket = buckets.get(key) ?? { sum: 0, count: 0 };
    bucket.sum += series.get(date) ?? 0;
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({ date, value: b.count === 0 ? 0 : b.sum / b.count }));
}

// -----------------------------------------------------------------------------
// Overall
// -----------------------------------------------------------------------------

export interface OverallStats {
  /** Mean daily score across days that had activity. */
  consistency: number;
  bestDay: DaySummary | null;
  worstDay: DaySummary | null;
  activeDays: number;
  days: number;
  scoreTrend: TrendPoint[];
}

export function overallStats(summaries: readonly DaySummary[]): OverallStats {
  const active = summaries.filter((s) => s.rating !== 'empty' && s.date <= (summaries.at(-1)?.date ?? s.date));
  const scored = active.filter((s) => !s.score.empty);

  let bestDay: DaySummary | null = null;
  let worstDay: DaySummary | null = null;
  for (const s of scored) {
    if (!bestDay || s.score.overall > bestDay.score.overall) bestDay = s;
    if (!worstDay || s.score.overall < worstDay.score.overall) worstDay = s;
  }

  const consistency =
    scored.length === 0 ? 0 : scored.reduce((sum, s) => sum + s.score.overall, 0) / scored.length;

  return {
    consistency,
    bestDay,
    worstDay,
    activeDays: scored.length,
    days: summaries.length,
    scoreTrend: summaries.map((s) => ({ date: s.date, value: s.score.overall })),
  };
}

// -----------------------------------------------------------------------------
// Weekly review
// -----------------------------------------------------------------------------

export interface WeeklyReview {
  weekStart: ISODate;
  weekEnd: ISODate;
  /** Mean daily score across the week, 0..100. */
  consistency: number;
  daysLogged: number;
  wins: HabitStats[];
  needsWork: HabitStats[];
  bestHabit: HabitStats | null;
  weakestHabit: HabitStats | null;
  waterAverage: number;
  waterGoal: number | null;
  sleepAverageMinutes: number | null;
  focusMinutes: number;
  readingPages: number;
  booksFinished: number;
  tasksCompleted: number;
  summaries: DaySummary[];
  /** Score change against the previous week, in points. Null when there is no history. */
  delta: number | null;
}

const WIN_THRESHOLD = 0.8;
const NEEDS_WORK_THRESHOLD = 0.5;

export function weeklyReview(
  data: Dataset,
  index: DerivedIndex,
  anyDateInWeek: ISODate,
  ctx: AnalyticsContext,
): WeeklyReview {
  const dates = weekDates(anyDateInWeek, ctx.weekStartsOn);
  const weekStart = dates[0] as ISODate;
  const weekEnd = dates[6] as ISODate;

  const summaries = summariseRange(data, index, weekStart, weekEnd, ctx);
  const elapsed = summaries.filter((s) => s.date <= ctx.today);
  const scored = elapsed.filter((s) => !s.score.empty);

  const consistency =
    scored.length === 0 ? 0 : scored.reduce((sum, s) => sum + s.score.overall, 0) / scored.length;

  const stats = allHabitStats(data, index, weekStart, min(weekEnd, ctx.today), ctx)
    // A habit that was never expected this week says nothing either way.
    .filter((s) => s.completed + s.missed > 0);

  const ranked = stats.slice().sort((a, b) => b.rate - a.rate || b.completed - a.completed);

  const previous = summariseRange(
    data,
    index,
    addDays(weekStart, -7),
    addDays(weekStart, -1),
    ctx,
  ).filter((s) => !s.score.empty);
  const previousConsistency =
    previous.length === 0 ? null : previous.reduce((sum, s) => sum + s.score.overall, 0) / previous.length;

  const waterHabit = data.habits.find((h) => h.special_kind === 'water' && !h.is_archived);
  const sleepHabit = data.habits.find(
    (h) => h.kind === 'quantity' && h.unit === 'min' && h.direction === 'at_least' && !h.special_kind && !h.is_archived,
  );

  const water = summariseSeries(index.waterByDate, weekStart, min(weekEnd, ctx.today), null);

  let sleepTotal = 0;
  let sleepDays = 0;
  if (sleepHabit) {
    for (const date of dateRange(weekStart, min(weekEnd, ctx.today))) {
      const value = index.entriesByKey.get(entryKey(sleepHabit.id, date))?.value;
      if (value != null && value > 0) {
        sleepTotal += value;
        sleepDays += 1;
      }
    }
  }

  const inWeek = (d: ISODate) => d >= weekStart && d <= weekEnd;

  return {
    weekStart,
    weekEnd,
    consistency,
    daysLogged: scored.length,
    wins: ranked.filter((s) => s.rate >= WIN_THRESHOLD),
    needsWork: ranked.filter((s) => s.rate < NEEDS_WORK_THRESHOLD).reverse(),
    bestHabit: ranked[0] ?? null,
    weakestHabit: ranked.length > 1 ? (ranked.at(-1) ?? null) : null,
    waterAverage: water.averageAllDays,
    waterGoal: waterHabit?.target_value ?? null,
    sleepAverageMinutes: sleepDays === 0 ? null : sleepTotal / sleepDays,
    focusMinutes: elapsed.reduce((sum, s) => sum + s.focusMinutes, 0),
    readingPages: elapsed.reduce((sum, s) => sum + s.readingPages, 0),
    booksFinished: data.books.filter((b) => b.finished_at && inWeek(b.finished_at)).length,
    tasksCompleted: data.tasks.filter(
      (t) => t.completed_at !== null && inWeek(toISODate(new Date(t.completed_at))),
    ).length,
    summaries,
    delta: previousConsistency === null ? null : consistency - previousConsistency,
  };
}

function min(a: ISODate, b: ISODate): ISODate {
  return a < b ? a : b;
}

/** Days since the user first recorded anything — used to avoid empty-looking charts. */
export function trackingSince(data: Dataset, today: ISODate): number {
  const dates: ISODate[] = [];
  if (data.profile) dates.push(toISODate(new Date(data.profile.created_at)));
  for (const e of data.habitEntries) dates.push(e.date);
  for (const w of data.waterEntries) dates.push(w.date);
  if (dates.length === 0) return 0;
  const earliest = dates.reduce((a, b) => (a < b ? a : b));
  return Math.max(0, daysBetween(earliest, today));
}

export { consistencyLabel };
