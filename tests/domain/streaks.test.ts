import { describe, expect, it } from 'vitest';
import { computeStreak, consistencyOf } from '@/lib/domain/streaks';
import { evaluateHabitDay, indexEntries } from '@/lib/domain/habits';
import { dateRange } from '@/lib/domain/dates';
import { entry, habit } from '../factories';
import type { HabitEntry, ISODate } from '@/lib/types';

const TODAY = '2026-08-31'; // Monday

function streakOf(h: ReturnType<typeof habit>, entries: HabitEntry[], today = TODAY) {
  return computeStreak(h, {
    entriesByKey: indexEntries(entries),
    allEntries: entries,
    today,
    weekStartsOn: 1,
  });
}

const done = (h: { id: string }, dates: string[]): HabitEntry[] =>
  dates.map((d) => entry(h.id, d, { value: 1 }));

describe('daily streaks', () => {
  const pray = habit({ name: 'Pray' });

  it('counts consecutive completed days up to today', () => {
    const entries = done(pray, ['2026-08-29', '2026-08-30', '2026-08-31']);
    expect(streakOf(pray, entries).current).toBe(3);
  });

  it('an unfinished today does not zero the streak', () => {
    // The whole app would read "0 days" every morning if it did.
    const entries = done(pray, ['2026-08-28', '2026-08-29', '2026-08-30']);
    expect(streakOf(pray, entries).current).toBe(3);
  });

  it('a missed day in the past does break it', () => {
    const entries = done(pray, ['2026-08-28', '2026-08-30', '2026-08-31']);
    expect(streakOf(pray, entries).current).toBe(2);
  });

  it('a skipped day is neutral and bridges the streak', () => {
    const entries = [
      ...done(pray, ['2026-08-28', '2026-08-29', '2026-08-31']),
      entry(pray.id, '2026-08-30', { value: null, skipped: true }),
    ];
    expect(streakOf(pray, entries).current).toBe(3);
  });

  it('remembers the best run even after it is broken', () => {
    const entries = done(pray, [
      '2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04', '2026-08-05',
      // gap
      '2026-08-30', '2026-08-31',
    ]);
    const result = streakOf(pray, entries);
    expect(result.current).toBe(2);
    expect(result.best).toBe(5);
  });

  it('best is never smaller than current', () => {
    const entries = done(pray, ['2026-08-29', '2026-08-30', '2026-08-31']);
    const result = streakOf(pray, entries);
    expect(result.best).toBeGreaterThanOrEqual(result.current);
  });

  it('is zero with no history at all', () => {
    expect(streakOf(pray, [])).toEqual({ current: 0, best: 0, unit: 'day' });
  });
});

describe('scheduled-day streaks', () => {
  const weekdays = habit({ schedule: 'days_of_week', days_of_week: [1, 2, 3, 4, 5] });

  it('weekends do not break a weekday habit', () => {
    // Fri 28, Mon 31 done; Sat 29 + Sun 30 are simply not expected.
    const entries = done(weekdays, ['2026-08-27', '2026-08-28', '2026-08-31']);
    expect(streakOf(weekdays, entries).current).toBe(3);
  });
});

describe('quantity streaks', () => {
  const drink = habit({ kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml' });

  it('only full days count toward a streak', () => {
    const entries = [
      entry(drink.id, '2026-08-29', { value: 4000 }),
      entry(drink.id, '2026-08-30', { value: 3000 }),
      entry(drink.id, '2026-08-31', { value: 4200 }),
    ];
    expect(streakOf(drink, entries).current).toBe(1);
  });

  it('resolves derived values through valueFor', () => {
    const waterHabit = habit({
      kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml', special_kind: 'water',
    });
    const totals = new Map<ISODate, number>([
      ['2026-08-29', 4100],
      ['2026-08-30', 4000],
      ['2026-08-31', 500],
    ]);
    const result = computeStreak(waterHabit, {
      entriesByKey: new Map(),
      allEntries: [],
      today: TODAY,
      weekStartsOn: 1,
      valueFor: (d) => totals.get(d) ?? null,
    });
    // Today is short but unfinished, so the streak still reads 2.
    expect(result.current).toBe(2);
  });
});

describe('weekly streaks', () => {
  const gym = habit({ schedule: 'weekly', weekly_target: 3 });

  it('counts whole weeks, not days', () => {
    const entries = done(gym, [
      // week of 17 Aug
      '2026-08-17', '2026-08-19', '2026-08-21',
      // week of 24 Aug
      '2026-08-24', '2026-08-26', '2026-08-28',
    ]);
    const result = streakOf(gym, entries);
    expect(result.unit).toBe('week');
    expect(result.current).toBe(2);
  });

  it('an incomplete current week does not break the streak', () => {
    const entries = done(gym, [
      '2026-08-17', '2026-08-19', '2026-08-21',
      '2026-08-24', '2026-08-26', '2026-08-28',
      '2026-08-31', // only 1 of 3 so far this week
    ]);
    expect(streakOf(gym, entries).current).toBe(2);
  });

  it('the current week counts as soon as it is satisfied', () => {
    const entries = done(gym, [
      '2026-08-24', '2026-08-26', '2026-08-28',
      '2026-08-31', '2026-09-01', '2026-09-02',
    ]);
    expect(streakOf(gym, entries, '2026-09-02').current).toBe(2);
  });

  it('a missed week breaks it', () => {
    const entries = done(gym, [
      '2026-08-17', '2026-08-19', '2026-08-21',
      // week of 24 Aug skipped entirely
      '2026-08-31', '2026-09-01', '2026-09-02',
    ]);
    expect(streakOf(gym, entries, '2026-09-02').current).toBe(1);
  });
});

describe('consistency', () => {
  const pray = habit();
  const ctx = { today: TODAY, weekStartsOn: 1 };

  const statesFor = (entries: HabitEntry[], from: string, to: string) => {
    const byKey = indexEntries(entries);
    return dateRange(from, to).map((d) =>
      evaluateHabitDay(pray, d, byKey.get(`${pray.id}|${d}`) ?? null, ctx),
    );
  };

  it('reports the share of expected days that were met', () => {
    const entries = done(pray, ['2026-08-25', '2026-08-26', '2026-08-28', '2026-08-29']);
    const result = consistencyOf(statesFor(entries, '2026-08-25', '2026-08-30'));
    expect(result.completed).toBe(4);
    expect(result.missed).toBe(2);
    expect(result.rate).toBeCloseTo(4 / 6);
  });

  it('removes skipped days from the denominator instead of failing them', () => {
    const entries = [
      ...done(pray, ['2026-08-25', '2026-08-26']),
      entry(pray.id, '2026-08-27', { value: null, skipped: true }),
    ];
    const result = consistencyOf(statesFor(entries, '2026-08-25', '2026-08-27'));
    expect(result.neutral).toBe(1);
    expect(result.rate).toBe(1);
  });

  it('an unfinished today is neutral, not a miss', () => {
    const entries = done(pray, ['2026-08-30']);
    const result = consistencyOf(statesFor(entries, '2026-08-30', '2026-08-31'));
    expect(result.rate).toBe(1);
    expect(result.neutral).toBe(1);
  });

  it('a window with nothing expected reads as 1, not 0', () => {
    expect(consistencyOf([]).rate).toBe(1);
  });
});
