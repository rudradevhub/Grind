/**
 * Streaks and consistency.
 *
 * A streak is a motivating number, not a scoreboard, so the rules here are
 * deliberately forgiving:
 *
 *   * A day the habit was not scheduled on never breaks a streak.
 *   * An explicitly skipped day (rest day, vacation) never breaks a streak.
 *   * Today counts when it is done, but an unfinished today never breaks one —
 *     otherwise every streak would read zero until the user is done for the day.
 *
 * Consistency is reported alongside every streak on purpose. A single missed
 * Tuesday resets a streak to zero but barely moves consistency, and showing both
 * is what keeps one bad day from making the whole app feel like a failure.
 */

import type { Habit, HabitEntry, ISODate } from '@/lib/types';
import { addDays, daysBetween, startOfWeek, toISODate } from './dates';
import {
  attainment,
  entryKey,
  isScheduledOn,
  weeklyProgress,
  type HabitDayState,
} from './habits';

export interface StreakOptions {
  entriesByKey: Map<string, HabitEntry>;
  allEntries: readonly HabitEntry[];
  today: ISODate;
  weekStartsOn?: number;
  /** Resolves the day value when it does not live in habit_entries (water). */
  valueFor?: (date: ISODate) => number | null;
  /** How far back to scan. Defaults to the habit creation date, capped at 2 years. */
  since?: ISODate;
}

export interface StreakResult {
  current: number;
  best: number;
  /** Weekly-scheduled habits count in weeks, everything else in days. */
  unit: 'day' | 'week';
}

/**
 * Matches HISTORY_DAYS in the store. Scanning further back than the client
 * actually loads would report a broken streak simply because the rows that
 * would have continued it were never fetched.
 */
const MAX_SCAN_DAYS = 400;

function scanStart(habit: Habit, opts: StreakOptions): ISODate {
  const floor = addDays(opts.today, -MAX_SCAN_DAYS);
  // A row created optimistically may not carry a server timestamp yet, and an
  // unparseable one would otherwise become "NaN-NaN-NaN" and throw further down.
  // Falling back to the scan floor is always safe: it can only widen the window.
  let created = safeISODate(habit.created_at) ?? floor;
  // Days filled in from the calendar, before the habit existed here, count too.
  for (const e of opts.allEntries) {
    if (e.habit_id === habit.id && e.date < created) created = e.date;
  }
  const explicit = opts.since;
  const candidate = explicit && explicit > created ? explicit : created;
  return candidate > floor ? candidate : floor;
}

/** Parses a timestamp to a local ISO date, or null if it is not a real date. */
function safeISODate(value: string | null | undefined): ISODate | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : toISODate(date);
}

function dayValue(habit: Habit, date: ISODate, opts: StreakOptions): number | null {
  if (opts.valueFor) return opts.valueFor(date);
  return opts.entriesByKey.get(entryKey(habit.id, date))?.value ?? null;
}

function isSkipped(habit: Habit, date: ISODate, opts: StreakOptions): boolean {
  return opts.entriesByKey.get(entryKey(habit.id, date))?.skipped === true;
}

function isMet(habit: Habit, date: ISODate, opts: StreakOptions): boolean {
  return attainment(habit, dayValue(habit, date, opts)) >= 1;
}

export function computeStreak(habit: Habit, opts: StreakOptions): StreakResult {
  if (habit.schedule === 'weekly') return weeklyStreak(habit, opts);
  return dailyStreak(habit, opts);
}

function dailyStreak(habit: Habit, opts: StreakOptions): StreakResult {
  const start = scanStart(habit, opts);
  const total = daysBetween(start, opts.today);
  if (total < 0) return { current: 0, best: 0, unit: 'day' };

  // ---- current: walk backwards from today ----
  let current = 0;
  let cursor = opts.today;
  let first = true;
  while (cursor >= start) {
    const scheduled = isScheduledOn(habit, cursor);
    const skipped = isSkipped(habit, cursor, opts);

    if (!scheduled || skipped) {
      cursor = addDays(cursor, -1);
      first = false;
      continue;
    }
    if (isMet(habit, cursor, opts)) {
      current += 1;
    } else if (first) {
      // An unfinished today is not a failure — just keep looking backwards.
    } else {
      break;
    }
    cursor = addDays(cursor, -1);
    first = false;
  }

  // ---- best: forward sweep over the whole history ----
  let best = 0;
  let run = 0;
  for (let i = 0; i <= total; i++) {
    const date = addDays(start, i);
    if (!isScheduledOn(habit, date) || isSkipped(habit, date, opts)) continue;
    if (isMet(habit, date, opts)) {
      run += 1;
      if (run > best) best = run;
    } else if (date < opts.today) {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current), unit: 'day' };
}

function weeklyStreak(habit: Habit, opts: StreakOptions): StreakResult {
  const weekStartsOn = opts.weekStartsOn ?? 1;
  const start = scanStart(habit, opts);
  const firstWeek = startOfWeek(start, weekStartsOn);
  const thisWeek = startOfWeek(opts.today, weekStartsOn);
  const weeks = Math.max(0, Math.round(daysBetween(firstWeek, thisWeek) / 7));

  const satisfied = (weekStart: ISODate): boolean =>
    weeklyProgress(habit, weekStart, opts.allEntries, weekStartsOn).satisfied;

  let current = 0;
  for (let i = 0; i <= weeks; i++) {
    const weekStart = addDays(thisWeek, -7 * i);
    if (satisfied(weekStart)) {
      current += 1;
    } else if (i === 0) {
      // The current week is still in progress; do not count it, do not break.
    } else {
      break;
    }
  }

  let best = 0;
  let run = 0;
  for (let i = 0; i <= weeks; i++) {
    const weekStart = addDays(firstWeek, 7 * i);
    if (satisfied(weekStart)) {
      run += 1;
      if (run > best) best = run;
    } else if (weekStart < thisWeek) {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current), unit: 'week' };
}

export interface ConsistencyResult {
  /** Days the habit was met. */
  completed: number;
  /** Days it was expected and not met. */
  missed: number;
  /** Days excluded from the calculation (not scheduled, skipped, future). */
  neutral: number;
  /** completed / (completed + missed); 1 when nothing was ever expected. */
  rate: number;
}

/**
 * Completion rate across an already-evaluated span of days.
 * Neutral days are removed from the denominator, not counted as failures.
 */
export function consistencyOf(states: readonly HabitDayState[]): ConsistencyResult {
  let completed = 0;
  let missed = 0;
  let neutral = 0;

  for (const s of states) {
    if (s.status === 'skipped' || s.status === 'pending') {
      neutral += 1;
    } else if (s.status === 'done') {
      completed += 1;
    } else {
      missed += 1;
    }
  }

  const denom = completed + missed;
  return { completed, missed, neutral, rate: denom === 0 ? 1 : completed / denom };
}
