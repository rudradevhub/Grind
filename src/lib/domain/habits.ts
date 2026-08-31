/**
 * Habit evaluation.
 *
 * Three habit kinds cover every habit in the product:
 *
 *   binary    done / not done
 *   quantity  a number measured against a target, in one of two directions
 *   avoid     kept / broken
 *
 * and three schedules cover every cadence:
 *
 *   daily         expected every day
 *   days_of_week  expected on specific weekdays
 *   weekly        expected N times a week, on whichever days suit
 *
 * Sleep ("at least 7h") and Instagram ("under 25 min") are not special cases —
 * they are quantity habits whose direction differs. That is the whole reason the
 * model has a `direction` field instead of a `kind` per tracker.
 */

import type { DerivedKind, Habit, HabitEntry, ISODate } from '@/lib/types';
import { dateRange, dayOfWeek, daysBetween, startOfWeek, endOfWeek } from './dates';

export type HabitStatus =
  /** Target met, or an avoid-habit kept. */
  | 'done'
  /** Quantity logged but short of an at_least target. */
  | 'partial'
  /** An avoid habit was broken, or an at_most limit was exceeded. */
  | 'broken'
  /** Rest day, vacation or explicit skip. Excluded from every statistic. */
  | 'skipped'
  /** Nothing logged yet and the day has not finished. */
  | 'pending'
  /** Nothing logged and the day is gone. */
  | 'missed';

export interface HabitDayState {
  habit: Habit;
  date: ISODate;
  /** Logged amount, or null when untouched. Water reads through from its own log. */
  value: number | null;
  status: HabitStatus;
  /** 0..1 attainment of the goal, used for rings and scoring. */
  progress: number;
  /** Whether this habit is expected on this date at all. */
  scheduled: boolean;
  /** Whether this habit should be counted in this day's score. */
  countsToday: boolean;
  entry: HabitEntry | null;
}

export const STATUS_IS_SUCCESS: Record<HabitStatus, boolean> = {
  done: true,
  partial: false,
  broken: false,
  skipped: false,
  pending: false,
  missed: false,
};

/** Statuses that are deliberately excluded from rates and streaks. */
export const STATUS_IS_NEUTRAL: Record<HabitStatus, boolean> = {
  done: false,
  partial: false,
  broken: false,
  skipped: true,
  pending: false,
  missed: false,
};

/** Is this habit expected on this date, ignoring how much was done? */
export function isScheduledOn(habit: Habit, date: ISODate): boolean {
  if (habit.is_archived || habit.is_paused) return false;
  switch (habit.schedule) {
    case 'daily':
      return true;
    case 'days_of_week':
      return habit.days_of_week.includes(dayOfWeek(date));
    case 'weekly':
      // A weekly habit is always *available*; whether it is *required today* is
      // decided by weeklyProgress, which knows how much of the quota is left.
      return true;
    default:
      return true;
  }
}

export interface WeeklyProgress {
  /** Times completed so far this week. */
  done: number;
  /** Times required across the week. */
  target: number;
  /** Days left in the week, including today. */
  daysLeft: number;
  /** True when skipping today makes the weekly target unreachable. */
  mustDoToday: boolean;
  /** True when the target for the week has already been reached. */
  satisfied: boolean;
}

export function weeklyProgress(
  habit: Habit,
  date: ISODate,
  entries: readonly HabitEntry[],
  weekStartsOn = 1,
): WeeklyProgress {
  const target = habit.weekly_target ?? 1;
  const start = startOfWeek(date, weekStartsOn);
  const end = endOfWeek(date, weekStartsOn);

  let done = 0;
  for (const e of entries) {
    if (e.habit_id !== habit.id) continue;
    if (e.date < start || e.date > end) continue;
    if (e.skipped) continue;
    if ((e.value ?? 0) >= 1) done += 1;
  }

  const daysLeft = daysBetween(date, end) + 1;
  const remaining = Math.max(0, target - done);
  return {
    done,
    target,
    daysLeft,
    satisfied: remaining === 0,
    mustDoToday: remaining > 0 && remaining >= daysLeft,
  };
}

export interface EvaluateContext {
  /** Today in the user's local timezone; anything later is in the future. */
  today: ISODate;
  /** Overrides the entry value — used for the water habit, whose truth lives in water_entries. */
  valueOverride?: number | null;
  /** Entries for the same habit, needed only for weekly schedules. */
  allEntries?: readonly HabitEntry[];
  weekStartsOn?: number;
  /** Vacation end date from the profile; days on or before it are treated as skipped. */
  vacationUntil?: ISODate | null;
}

/**
 * Resolve one habit on one day into everything the UI and the analytics need.
 */
export function evaluateHabitDay(
  habit: Habit,
  date: ISODate,
  entry: HabitEntry | null,
  ctx: EvaluateContext,
): HabitDayState {
  const scheduled = isScheduledOn(habit, date);
  const isPast = date < ctx.today;
  const isFuture = date > ctx.today;

  const value = ctx.valueOverride !== undefined ? ctx.valueOverride : (entry?.value ?? null);

  const onVacation = Boolean(ctx.vacationUntil && date <= ctx.vacationUntil && date >= ctx.today);
  const skipped = Boolean(entry?.skipped) || onVacation;

  const base = { habit, date, value, entry } as const;

  if (skipped) {
    return { ...base, status: 'skipped', progress: 0, scheduled, countsToday: false };
  }

  if (!scheduled) {
    // Not expected today: neutral, never a failure.
    return { ...base, status: 'skipped', progress: 0, scheduled: false, countsToday: false };
  }

  const progress = attainment(habit, value);
  const met = progress >= 1;

  // Weekly habits only join today's score when today actually matters.
  let countsToday = true;
  if (habit.schedule === 'weekly') {
    const wp = weeklyProgress(habit, date, ctx.allEntries ?? [], ctx.weekStartsOn ?? 1);
    countsToday = met || wp.mustDoToday;
  }

  if (isFuture) {
    return { ...base, status: 'pending', progress, scheduled, countsToday: false };
  }

  if (met) {
    return { ...base, status: 'done', progress: 1, scheduled, countsToday };
  }

  // Nothing logged at all.
  if (value === null) {
    return {
      ...base,
      status: isPast ? 'missed' : 'pending',
      progress: 0,
      scheduled,
      countsToday,
    };
  }

  // Something was logged but the goal was not reached.
  if (habit.kind === 'avoid' || (habit.kind === 'quantity' && habit.direction === 'at_most')) {
    return { ...base, status: 'broken', progress: 0, scheduled, countsToday };
  }

  return { ...base, status: 'partial', progress, scheduled, countsToday };
}

/**
 * How close a logged value is to the habit's goal, clamped to 0..1.
 *
 * For `at_most` habits this is deliberately binary: being 1 minute over the
 * Instagram limit is a miss, and pretending it is "96% of a success" would make
 * the number meaningless.
 */
export function attainment(habit: Habit, value: number | null): number {
  if (value === null) return 0;
  switch (habit.kind) {
    case 'binary':
      return value >= 1 ? 1 : 0;
    case 'avoid':
      // 1 = kept, 0 = broken.
      return value >= 1 ? 1 : 0;
    case 'quantity': {
      const target = habit.target_value ?? 0;
      if (target <= 0) return value > 0 ? 1 : 0;
      if (habit.direction === 'at_most') return value <= target ? 1 : 0;
      return Math.max(0, Math.min(1, value / target));
    }
    default:
      return 0;
  }
}

/** The value that marks a habit complete in one tap. */
export function completionValue(habit: Habit): number {
  if (habit.kind === 'quantity') {
    if (habit.direction === 'at_most') return 0;
    return habit.target_value ?? 1;
  }
  return 1;
}

/** The increment a "+" press should apply to a quantity habit. */
export function stepValue(habit: Habit): number {
  if (habit.step && habit.step > 0) return habit.step;
  const target = habit.target_value ?? 0;
  if (target >= 1000) return 250;
  if (target >= 100) return 10;
  if (target >= 60) return 15;
  if (target >= 10) return 1;
  return 1;
}

/** Human-readable value, e.g. `2.5L`, `7h 30m`, `18 pages`. */
export function formatHabitValue(habit: Habit, value: number | null): string {
  if (value === null) return '—';
  const unit = habit.unit ?? '';
  switch (unit) {
    case 'ml':
      return value >= 1000
        ? `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 2).replace(/\.?0+$/, '')}L`
        : `${Math.round(value)}ml`;
    case 'min': {
      const m = Math.round(value);
      if (m < 60) return `${m}m`;
      const h = Math.floor(m / 60);
      const r = m % 60;
      return r ? `${h}h ${r}m` : `${h}h`;
    }
    case 'pages':
      return `${Math.round(value)} ${Math.round(value) === 1 ? 'page' : 'pages'}`;
    case '':
      return String(round2(value));
    default:
      return `${round2(value)} ${unit}`;
  }
}

/** The goal rendered the same way as the value, e.g. `4L`, `7h`. */
export function formatHabitTarget(habit: Habit): string {
  if (habit.kind !== 'quantity' || habit.target_value === null) return '';
  return formatHabitValue(habit, habit.target_value);
}

/**
 * "Progress against target" as a person would say it.
 *
 * Naively joining two formatted values gives "18 pages of 20 pages", so units
 * that trail their number are factored out and stated once.
 */
export function formatProgressPair(habit: Habit, value: number | null): string {
  if (habit.kind !== 'quantity' || habit.target_value === null) return '';
  const current = value ?? 0;
  const target = habit.target_value;

  if (habit.unit === 'pages') {
    const n = Math.round(target);
    return `${Math.round(current)} of ${n} ${n === 1 ? 'page' : 'pages'}`;
  }
  if (habit.unit === '' || habit.unit === null) {
    return `${round2(current)} of ${round2(target)}`;
  }
  return `${formatHabitValue(habit, current)} of ${formatHabitValue(habit, target)}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A plain-language reading of a 0..1 completion rate. */
export function consistencyLabel(rate: number): string {
  if (rate >= 0.95) return 'Locked in';
  if (rate >= 0.8) return 'Strong';
  if (rate >= 0.6) return 'Steady';
  if (rate >= 0.35) return 'Patchy';
  return 'Slipping';
}

/** Index entries by `habitId|date` for O(1) lookup during a range scan. */
export function indexEntries(entries: readonly HabitEntry[]): Map<string, HabitEntry> {
  const map = new Map<string, HabitEntry>();
  for (const e of entries) map.set(`${e.habit_id}|${e.date}`, e);
  return map;
}

export function entryKey(habitId: string, date: ISODate): string {
  return `${habitId}|${date}`;
}

/** Active (non-archived) habits in display order. */
export function activeHabits(habits: readonly Habit[]): Habit[] {
  return habits
    .filter((h) => !h.is_archived)
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/** Totals contributed by the sub-trackers for a single day. */
export type DerivedTotals = Partial<Record<DerivedKind, number>>;

/**
 * The value a derived habit shows for a day.
 *
 * The sub-tracker and any manually typed value are combined with `max` rather
 * than one overriding the other: reading 18 pages through the reading tracker
 * and then typing 25 because you also read offline should show 25, and neither
 * source is ever silently discarded.
 */
/**
 * Trackers whose habit CANNOT be satisfied by typing a number.
 *
 * Gratitude is the whole point of the exercise: the value of the habit is the
 * writing, so accepting a typed "3" would let the user tick it without doing
 * the thing. Water, reading and focus are different — you can genuinely drink
 * or read away from the app, so a manual figure there is a legitimate record
 * rather than a way around the work.
 */
export const TRACKER_ONLY_KINDS: readonly DerivedKind[] = ['gratitude'];

export function isTrackerOnly(habit: Habit): boolean {
  return Boolean(habit.special_kind && TRACKER_ONLY_KINDS.includes(habit.special_kind));
}

export function resolveDerivedValue(
  habit: Habit,
  entry: HabitEntry | null,
  derived: DerivedTotals,
): number | null {
  if (!habit.special_kind) return entry?.value ?? null;
  const fromTracker = derived[habit.special_kind] ?? 0;

  if (isTrackerOnly(habit)) return fromTracker > 0 ? fromTracker : null;

  const manual = entry?.value ?? null;
  if (fromTracker <= 0 && manual === null) return null;
  return Math.max(fromTracker, manual ?? 0);
}

/**
 * Evaluate every habit for a given day. `derived` supplies sub-tracker totals so
 * callers never have to special-case water, reading, focus or gratitude.
 */
export function evaluateDay(
  habits: readonly Habit[],
  entriesByKey: Map<string, HabitEntry>,
  date: ISODate,
  ctx: Omit<EvaluateContext, 'valueOverride'> & { derived?: DerivedTotals },
): HabitDayState[] {
  const derived = ctx.derived ?? {};
  return activeHabits(habits).map((habit) => {
    const entry = entriesByKey.get(entryKey(habit.id, date)) ?? null;
    const override = habit.special_kind ? resolveDerivedValue(habit, entry, derived) : undefined;
    return evaluateHabitDay(habit, date, entry, {
      ...ctx,
      ...(override !== undefined ? { valueOverride: override } : {}),
    });
  });
}

/** Habits with at least one day in `range` that was expected but not met. */
export function habitDaysInRange(
  habit: Habit,
  from: ISODate,
  to: ISODate,
  entriesByKey: Map<string, HabitEntry>,
  ctx: EvaluateContext,
): HabitDayState[] {
  return dateRange(from, to).map((date) =>
    evaluateHabitDay(habit, date, entriesByKey.get(entryKey(habit.id, date)) ?? null, ctx),
  );
}
