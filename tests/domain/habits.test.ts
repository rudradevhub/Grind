import { describe, expect, it } from 'vitest';
import {
  attainment,
  completionValue,
  evaluateDay,
  evaluateHabitDay,
  formatHabitValue,
  indexEntries,
  isScheduledOn,
  resolveDerivedValue,
  weeklyProgress,
} from '@/lib/domain/habits';
import { buildIndex, derivedTotalsFor } from '@/lib/domain/derive';
import { dataset, entry, focus, gratitude, habit, reading, water } from '../factories';

const TODAY = '2026-08-31'; // a Monday
const YESTERDAY = '2026-08-30';
const TOMORROW = '2026-09-01';

const ctx = { today: TODAY, weekStartsOn: 1 };

describe('binary habits', () => {
  const pray = habit({ name: 'Pray', kind: 'binary' });

  it('is pending before anything is logged today', () => {
    expect(evaluateHabitDay(pray, TODAY, null, ctx).status).toBe('pending');
  });

  it('is done once logged', () => {
    const state = evaluateHabitDay(pray, TODAY, entry(pray.id, TODAY, { value: 1 }), ctx);
    expect(state.status).toBe('done');
    expect(state.progress).toBe(1);
  });

  it('is missed when a past day was never logged', () => {
    expect(evaluateHabitDay(pray, YESTERDAY, null, ctx).status).toBe('missed');
  });

  it('never marks a future day as missed', () => {
    expect(evaluateHabitDay(pray, TOMORROW, null, ctx).status).toBe('pending');
  });
});

describe('quantity habits, at_least', () => {
  const drink = habit({ kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml' });

  it('awards partial credit rather than zero', () => {
    const state = evaluateHabitDay(drink, TODAY, entry(drink.id, TODAY, { value: 3000 }), ctx);
    expect(state.status).toBe('partial');
    expect(state.progress).toBeCloseTo(0.75);
  });

  it('completes on reaching the target', () => {
    expect(evaluateHabitDay(drink, TODAY, entry(drink.id, TODAY, { value: 4000 }), ctx).status).toBe('done');
  });

  it('caps progress at 1 when the target is exceeded', () => {
    const state = evaluateHabitDay(drink, TODAY, entry(drink.id, TODAY, { value: 6000 }), ctx);
    expect(state.status).toBe('done');
    expect(state.progress).toBe(1);
  });
});

describe('quantity habits, at_most', () => {
  const insta = habit({ kind: 'quantity', direction: 'at_most', target_value: 25, unit: 'min' });

  it('succeeds when under the limit', () => {
    expect(evaluateHabitDay(insta, TODAY, entry(insta.id, TODAY, { value: 23 }), ctx).status).toBe('done');
  });

  it('succeeds exactly at the limit', () => {
    expect(evaluateHabitDay(insta, TODAY, entry(insta.id, TODAY, { value: 25 }), ctx).status).toBe('done');
  });

  it('is broken, not partial, when over the limit', () => {
    const state = evaluateHabitDay(insta, TODAY, entry(insta.id, TODAY, { value: 26 }), ctx);
    expect(state.status).toBe('broken');
    // Being one minute over is a miss, not "96% of a success".
    expect(state.progress).toBe(0);
  });

  it('treats zero usage as a success, not as untouched', () => {
    expect(evaluateHabitDay(insta, TODAY, entry(insta.id, TODAY, { value: 0 }), ctx).status).toBe('done');
  });
});

describe('avoid habits', () => {
  const junk = habit({ kind: 'avoid', name: 'No junk food' });

  it('is kept when marked 1', () => {
    expect(evaluateHabitDay(junk, TODAY, entry(junk.id, TODAY, { value: 1 }), ctx).status).toBe('done');
  });

  it('is broken when marked 0', () => {
    expect(evaluateHabitDay(junk, TODAY, entry(junk.id, TODAY, { value: 0 }), ctx).status).toBe('broken');
  });
});

describe('skips and rest days', () => {
  const gym = habit({ name: 'Gym' });

  it('a skipped day is neutral, never a failure', () => {
    const state = evaluateHabitDay(gym, YESTERDAY, entry(gym.id, YESTERDAY, { value: null, skipped: true }), ctx);
    expect(state.status).toBe('skipped');
    expect(state.countsToday).toBe(false);
  });

  it('vacation days are treated as skipped', () => {
    const state = evaluateHabitDay(gym, TODAY, null, { ...ctx, vacationUntil: '2026-09-05' });
    expect(state.status).toBe('skipped');
  });

  it('a paused habit drops out of the day entirely', () => {
    const paused = habit({ is_paused: true });
    expect(evaluateHabitDay(paused, TODAY, null, ctx).scheduled).toBe(false);
    expect(evaluateHabitDay(paused, TODAY, null, ctx).countsToday).toBe(false);
  });
});

describe('day-of-week schedules', () => {
  const weekdays = habit({ schedule: 'days_of_week', days_of_week: [1, 2, 3, 4, 5] });

  it('is expected on a scheduled weekday', () => {
    expect(isScheduledOn(weekdays, '2026-08-31')).toBe(true); // Monday
  });

  it('is not expected at the weekend', () => {
    expect(isScheduledOn(weekdays, '2026-09-05')).toBe(false); // Saturday
    expect(evaluateHabitDay(weekdays, '2026-09-05', null, ctx).status).toBe('skipped');
  });
});

describe('weekly frequency habits', () => {
  const gym = habit({ name: 'Gym', schedule: 'weekly', weekly_target: 6 });
  // Week of Mon 2026-08-31 .. Sun 2026-09-06.
  const doneOn = (dates: string[]) => dates.map((d) => entry(gym.id, d, { value: 1 }));

  it('counts completions within the week only', () => {
    const entries = doneOn(['2026-08-31', '2026-09-01', '2026-08-30']);
    const wp = weeklyProgress(gym, '2026-09-01', entries, 1);
    expect(wp.done).toBe(2); // 30 Aug belongs to the previous week
    expect(wp.target).toBe(6);
  });

  it('leaves slack while the target is still comfortably reachable', () => {
    // Tuesday: 1 done, 5 to go, 6 days left including today -> one spare day.
    const wp = weeklyProgress(gym, '2026-09-01', doneOn(['2026-08-31']), 1);
    expect(wp.daysLeft).toBe(6);
    expect(wp.mustDoToday).toBe(false);
  });

  it('knows when today is the last chance to hit the target', () => {
    // Wednesday: 1 done, 5 to go, only 5 days left -> every remaining day counts.
    const wp = weeklyProgress(gym, '2026-09-02', doneOn(['2026-08-31']), 1);
    expect(wp.daysLeft).toBe(5);
    expect(wp.mustDoToday).toBe(true);
  });

  it('stops demanding attention once the weekly target is met', () => {
    const entries = doneOn(['2026-08-31', '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05']);
    const wp = weeklyProgress(gym, '2026-09-06', entries, 1);
    expect(wp.satisfied).toBe(true);
    expect(wp.mustDoToday).toBe(false);
  });

  it('a satisfied weekly habit stops counting against today', () => {
    const entries = doneOn(['2026-08-31', '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05']);
    const state = evaluateHabitDay(gym, '2026-09-06', null, {
      today: '2026-09-06',
      weekStartsOn: 1,
      allEntries: entries,
    });
    expect(state.countsToday).toBe(false);
  });

  it('but doing it anyway still reads as done', () => {
    const entries = doneOn(['2026-08-31', '2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06']);
    const state = evaluateHabitDay(gym, '2026-09-06', entries[6] ?? null, {
      today: '2026-09-06',
      weekStartsOn: 1,
      allEntries: entries,
    });
    expect(state.status).toBe('done');
    expect(state.countsToday).toBe(true);
  });

  it('skipped days do not consume the weekly quota', () => {
    const entries = [entry(gym.id, '2026-08-31', { value: null, skipped: true })];
    expect(weeklyProgress(gym, '2026-09-01', entries, 1).done).toBe(0);
  });
});

describe('derived habits', () => {
  it('water reads through from the water log', () => {
    const drink = habit({
      kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml', special_kind: 'water',
    });
    const data = dataset({
      habits: [drink],
      waterEntries: [water(TODAY, 500), water(TODAY, 750), water(TODAY, 2750)],
    });
    const index = buildIndex(data);
    const [state] = evaluateDay(data.habits, index.entriesByKey, TODAY, {
      ...ctx,
      derived: derivedTotalsFor(index, TODAY),
    });
    expect(state?.value).toBe(4000);
    expect(state?.status).toBe('done');
  });

  it('gratitude completes itself once three lines are written', () => {
    const grat = habit({
      kind: 'quantity', direction: 'at_least', target_value: 3, unit: '', special_kind: 'gratitude',
    });
    const data = dataset({
      habits: [grat],
      gratitudeEntries: [gratitude(TODAY, 1, 'coffee'), gratitude(TODAY, 2, 'family'), gratitude(TODAY, 3, '  ')],
    });
    const index = buildIndex(data);
    const [state] = evaluateDay(data.habits, index.entriesByKey, TODAY, {
      ...ctx,
      derived: derivedTotalsFor(index, TODAY),
    });
    // Blank lines do not count.
    expect(state?.value).toBe(2);
    expect(state?.status).toBe('partial');
  });

  it('focus minutes flow into the productive-work habit', () => {
    const work = habit({
      kind: 'quantity', direction: 'at_least', target_value: 120, unit: 'min', special_kind: 'focus',
    });
    const data = dataset({ habits: [work], focusSessions: [focus(TODAY, 50), focus(TODAY, 70)] });
    const index = buildIndex(data);
    const [state] = evaluateDay(data.habits, index.entriesByKey, TODAY, {
      ...ctx,
      derived: derivedTotalsFor(index, TODAY),
    });
    expect(state?.value).toBe(120);
    expect(state?.status).toBe('done');
  });

  it('keeps the larger of tracked and manually typed values', () => {
    const read = habit({
      kind: 'quantity', direction: 'at_least', target_value: 20, unit: 'pages', special_kind: 'reading',
    });
    const data = dataset({ habits: [read], readingSessions: [reading(TODAY, 12)] });
    const index = buildIndex(data);
    const manual = entry(read.id, TODAY, { value: 25 });
    expect(resolveDerivedValue(read, manual, derivedTotalsFor(index, TODAY))).toBe(25);
    expect(resolveDerivedValue(read, null, derivedTotalsFor(index, TODAY))).toBe(12);
  });

  it('is untouched when neither source has anything', () => {
    const read = habit({
      kind: 'quantity', direction: 'at_least', target_value: 20, unit: 'pages', special_kind: 'reading',
    });
    expect(resolveDerivedValue(read, null, {})).toBeNull();
  });
});

describe('helpers', () => {
  it('completes an at_most habit by logging zero, not the target', () => {
    const insta = habit({ kind: 'quantity', direction: 'at_most', target_value: 25, unit: 'min' });
    expect(completionValue(insta)).toBe(0);
  });

  it('completes an at_least habit by jumping to the target', () => {
    const drink = habit({ kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml' });
    expect(completionValue(drink)).toBe(4000);
  });

  it('formats values in the unit a person would speak', () => {
    const ml = habit({ kind: 'quantity', unit: 'ml', target_value: 4000 });
    expect(formatHabitValue(ml, 4000)).toBe('4L');
    expect(formatHabitValue(ml, 2500)).toBe('2.5L');
    expect(formatHabitValue(ml, 750)).toBe('750ml');

    const min = habit({ kind: 'quantity', unit: 'min', target_value: 420 });
    expect(formatHabitValue(min, 420)).toBe('7h');
    expect(formatHabitValue(min, 80)).toBe('1h 20m');
    expect(formatHabitValue(min, 45)).toBe('45m');

    const pages = habit({ kind: 'quantity', unit: 'pages', target_value: 20 });
    expect(formatHabitValue(pages, 1)).toBe('1 page');
    expect(formatHabitValue(pages, 18)).toBe('18 pages');
  });

  it('indexes entries by habit and date', () => {
    const h = habit();
    const map = indexEntries([entry(h.id, TODAY), entry(h.id, YESTERDAY)]);
    expect(map.get(`${h.id}|${TODAY}`)).toBeDefined();
    expect(map.get(`${h.id}|2020-01-01`)).toBeUndefined();
  });

  it('attainment of an untouched habit is zero, never negative', () => {
    expect(attainment(habit(), null)).toBe(0);
  });
});
