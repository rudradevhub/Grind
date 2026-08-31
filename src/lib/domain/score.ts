/**
 * The daily score.
 *
 * Two rules shaped this file:
 *
 * 1. It must be explainable. Every score exposes the components that produced
 *    it, so the number on the dashboard can always be unfolded into "habits 80%,
 *    tasks 70%" rather than being an opaque verdict.
 *
 * 2. One miss must not wreck the day. Quantity habits contribute partial credit
 *    (3L of a 4L goal is 75%, not zero), and a component with nothing in it —
 *    no tasks due today — is dropped from the average entirely rather than
 *    scored as a zero.
 */

import type { HabitEntry, ISODate, Task } from '@/lib/types';
import type { HabitDayState } from './habits';

export interface ScoreComponent {
  key: 'habits' | 'tasks';
  label: string;
  /** 0..1 */
  value: number;
  weight: number;
  detail: string;
}

export interface DailyScore {
  /** 0..100, rounded. */
  overall: number;
  components: ScoreComponent[];
  /** Habits met today. */
  completed: number;
  /** Habits that counted toward today. */
  expected: number;
  /** True when nothing was expected and nothing logged — an untouched day. */
  empty: boolean;
}

export interface ScoreInput {
  habitStates: readonly HabitDayState[];
  tasks: readonly Task[];
  date: ISODate;
}

const HABIT_WEIGHT = 3;
const TASK_WEIGHT = 1;

export function computeDailyScore({ habitStates, tasks, date }: ScoreInput): DailyScore {
  const counted = habitStates.filter((s) => s.countsToday);
  const completed = counted.filter((s) => s.status === 'done').length;
  const expected = counted.length;

  const habitValue =
    expected === 0 ? null : counted.reduce((sum, s) => sum + s.progress, 0) / expected;

  const dueToday = tasks.filter((t) => t.parent_id === null && t.due_date === date);
  const doneToday = dueToday.filter((t) => t.completed_at !== null).length;
  const taskValue = dueToday.length === 0 ? null : doneToday / dueToday.length;

  const components: ScoreComponent[] = [];
  if (habitValue !== null) {
    components.push({
      key: 'habits',
      label: 'Habits',
      value: habitValue,
      weight: HABIT_WEIGHT,
      detail: `${completed} of ${expected} complete`,
    });
  }
  if (taskValue !== null) {
    components.push({
      key: 'tasks',
      label: 'Tasks',
      value: taskValue,
      weight: TASK_WEIGHT,
      detail: `${doneToday} of ${dueToday.length} done`,
    });
  }

  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const overall =
    totalWeight === 0
      ? 0
      : Math.round((components.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight) * 100);

  return {
    overall,
    components,
    completed,
    expected,
    empty: components.length === 0,
  };
}

export type DayRating = 'excellent' | 'good' | 'average' | 'poor' | 'empty';

/**
 * Calendar colouring. The bands are wide at the top so a genuinely good day
 * reads as good even when one habit slipped.
 */
export function ratingFor(score: number | null, empty: boolean): DayRating {
  if (empty || score === null) return 'empty';
  if (score >= 80) return 'excellent';
  if (score >= 60) return 'good';
  if (score >= 35) return 'average';
  return 'poor';
}

export const RATING_LABEL: Record<DayRating, string> = {
  excellent: 'Excellent',
  good: 'Good',
  average: 'Mixed',
  poor: 'Tough day',
  empty: 'Nothing logged',
};

/**
 * Was anything at all recorded on this date? Used to distinguish "a bad day"
 * from "a day before you started using the app", which should never be red.
 */
export function dayHasActivity(
  date: ISODate,
  entries: readonly HabitEntry[],
  extras: { water: number; tasksDone: number; journal: boolean },
): boolean {
  if (extras.water > 0 || extras.tasksDone > 0 || extras.journal) return true;
  return entries.some((e) => e.date === date && (e.value !== null || e.skipped));
}

/** A short, non-judgemental sentence for the dashboard. */
export function encouragementFor(score: DailyScore, partOfDay: 'morning' | 'afternoon' | 'evening'): string {
  if (score.empty) {
    return partOfDay === 'evening' ? 'Nothing logged yet — a minute is enough.' : 'A clean slate. Start anywhere.';
  }
  if (score.overall >= 90) return 'Outstanding day. Keep it light tomorrow.';
  if (score.overall >= 70) return 'Strong day. The important things are done.';
  if (score.overall >= 40) {
    return partOfDay === 'evening' ? 'Partial is still progress.' : 'Good start — plenty of day left.';
  }
  return partOfDay === 'evening' ? 'Tomorrow is a fresh page.' : 'Pick one thing and begin.';
}
