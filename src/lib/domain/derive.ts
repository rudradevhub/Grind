/**
 * Turns the raw dataset into the indexed views every screen reads from.
 *
 * All of this is recomputed from raw rows rather than stored. For one person the
 * volumes are tiny — a year of daily habits is a few thousand rows — and keeping
 * derivation in one pure module means the calendar, the dashboard and the
 * analytics page can never disagree about what a day was worth.
 */

import type {
  Dataset,
  DerivedKind,
  Habit,
  HabitEntry,
  ISODate,
  Task,
} from '@/lib/types';
import { indexEntries, isTrackerOnly, type DerivedTotals } from './habits';

export interface DerivedIndex {
  entriesByKey: Map<string, HabitEntry>;
  /** ml drunk, by local date. */
  waterByDate: Map<ISODate, number>;
  /** Non-empty gratitude lines, by local date. */
  gratitudeByDate: Map<ISODate, number>;
  /** Pages read, by local date. */
  readingPagesByDate: Map<ISODate, number>;
  /** Focus minutes, by local date. */
  focusMinutesByDate: Map<ISODate, number>;
  /** Root tasks due on a date. */
  tasksByDueDate: Map<ISODate, Task[]>;
  /** Dates that have a journal entry with any content. */
  journalDates: Set<ISODate>;
}

function bump<K>(map: Map<K, number>, key: K, amount: number): void {
  map.set(key, (map.get(key) ?? 0) + amount);
}

export function buildIndex(data: Dataset): DerivedIndex {
  const waterByDate = new Map<ISODate, number>();
  for (const w of data.waterEntries) bump(waterByDate, w.date, w.amount_ml);

  const gratitudeByDate = new Map<ISODate, number>();
  for (const g of data.gratitudeEntries) {
    if (g.text.trim().length > 0) bump(gratitudeByDate, g.date, 1);
  }

  const readingPagesByDate = new Map<ISODate, number>();
  for (const r of data.readingSessions) bump(readingPagesByDate, r.date, r.pages);

  const focusMinutesByDate = new Map<ISODate, number>();
  for (const f of data.focusSessions) {
    if (f.duration_seconds > 0) bump(focusMinutesByDate, f.date, f.duration_seconds / 60);
  }

  const tasksByDueDate = new Map<ISODate, Task[]>();
  for (const t of data.tasks) {
    if (t.parent_id !== null || !t.due_date) continue;
    const list = tasksByDueDate.get(t.due_date);
    if (list) list.push(t);
    else tasksByDueDate.set(t.due_date, [t]);
  }

  const journalDates = new Set<ISODate>();
  for (const j of data.journalEntries) {
    const hasText =
      (j.went_well ?? '').trim() !== '' ||
      (j.improve ?? '').trim() !== '' ||
      (j.feeling ?? '').trim() !== '';
    if (hasText || j.mood !== null || j.energy !== null) journalDates.add(j.date);
  }

  return {
    entriesByKey: indexEntries(data.habitEntries),
    waterByDate,
    gratitudeByDate,
    readingPagesByDate,
    focusMinutesByDate,
    tasksByDueDate,
    journalDates,
  };
}

/** Sub-tracker totals for one day, in each habit's own unit. */
export function derivedTotalsFor(index: DerivedIndex, date: ISODate): DerivedTotals {
  return {
    water: index.waterByDate.get(date) ?? 0,
    gratitude: index.gratitudeByDate.get(date) ?? 0,
    reading: index.readingPagesByDate.get(date) ?? 0,
    focus: Math.round(index.focusMinutesByDate.get(date) ?? 0),
  };
}

/** Resolves a single derived series by date, for streaks over derived habits. */
export function derivedSeries(index: DerivedIndex, kind: DerivedKind): Map<ISODate, number> {
  switch (kind) {
    case 'water':
      return index.waterByDate;
    case 'gratitude':
      return index.gratitudeByDate;
    case 'reading':
      return index.readingPagesByDate;
    case 'focus':
      return index.focusMinutesByDate;
    default:
      return new Map();
  }
}

/**
 * A value resolver suitable for `computeStreak`, honouring the same
 * "sub-tracker or manual, whichever is larger" rule as the dashboard.
 */
export function valueResolverFor(
  habit: Habit,
  index: DerivedIndex,
): ((date: ISODate) => number | null) | undefined {
  if (!habit.special_kind) return undefined;
  const series = derivedSeries(index, habit.special_kind);
  const rounded = habit.special_kind === 'focus';
  const trackerOnly = isTrackerOnly(habit);
  return (date: ISODate) => {
    const raw = series.get(date) ?? 0;
    const tracked = rounded ? Math.round(raw) : raw;
    if (trackerOnly) return tracked > 0 ? tracked : null;
    const manual = index.entriesByKey.get(`${habit.id}|${date}`)?.value ?? null;
    if (tracked <= 0 && manual === null) return null;
    return Math.max(tracked, manual ?? 0);
  };
}

/** Root tasks (no parent) that are not completed and are due on or before `date`. */
export function openTasksDueBy(data: Dataset, date: ISODate): Task[] {
  return data.tasks.filter(
    (t) => t.parent_id === null && t.completed_at === null && t.due_date !== null && t.due_date <= date,
  );
}

export function subtasksOf(data: Dataset, taskId: string): Task[] {
  return data.tasks
    .filter((t) => t.parent_id === taskId)
    .sort((a, b) => a.sort_order - b.sort_order);
}
