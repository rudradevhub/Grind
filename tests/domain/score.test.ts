import { describe, expect, it } from 'vitest';
import { computeDailyScore, ratingFor } from '@/lib/domain/score';
import { evaluateDay, indexEntries } from '@/lib/domain/habits';
import { entry, habit, task } from '../factories';
import type { HabitEntry } from '@/lib/types';

const TODAY = '2026-08-31';
const ctx = { today: TODAY, weekStartsOn: 1 };

function statesFor(habits: ReturnType<typeof habit>[], entries: HabitEntry[]) {
  return evaluateDay(habits, indexEntries(entries), TODAY, ctx);
}

describe('daily score', () => {
  it('is 100 when every habit is done and nothing else is due', () => {
    const a = habit();
    const b = habit();
    const states = statesFor([a, b], [entry(a.id, TODAY), entry(b.id, TODAY)]);
    const score = computeDailyScore({ habitStates: states, tasks: [], date: TODAY });
    expect(score.overall).toBe(100);
    expect(score.completed).toBe(2);
    expect(score.expected).toBe(2);
  });

  it('gives partial credit so one shortfall does not wreck the day', () => {
    const drink = habit({ kind: 'quantity', direction: 'at_least', target_value: 4000, unit: 'ml' });
    const pray = habit();
    const states = statesFor([drink, pray], [
      entry(drink.id, TODAY, { value: 3000 }),
      entry(pray.id, TODAY, { value: 1 }),
    ]);
    const score = computeDailyScore({ habitStates: states, tasks: [], date: TODAY });
    // (0.75 + 1) / 2 = 87.5 -> 88, not 50.
    expect(score.overall).toBe(88);
  });

  it('drops the task component entirely when nothing is due', () => {
    const a = habit();
    const states = statesFor([a], [entry(a.id, TODAY)]);
    const score = computeDailyScore({ habitStates: states, tasks: [], date: TODAY });
    expect(score.components.map((c) => c.key)).toEqual(['habits']);
    expect(score.overall).toBe(100);
  });

  it('includes tasks due today, weighted below habits', () => {
    const a = habit();
    const states = statesFor([a], [entry(a.id, TODAY)]);
    const score = computeDailyScore({
      habitStates: states,
      tasks: [task({ due_date: TODAY }), task({ due_date: TODAY })],
      date: TODAY,
    });
    // habits 1.0 * 3 + tasks 0.0 * 1, over weight 4 -> 75.
    expect(score.overall).toBe(75);
    expect(score.components).toHaveLength(2);
  });

  it('ignores tasks due on other days', () => {
    const a = habit();
    const states = statesFor([a], [entry(a.id, TODAY)]);
    const score = computeDailyScore({
      habitStates: states,
      tasks: [task({ due_date: '2026-09-05' }), task({ due_date: null })],
      date: TODAY,
    });
    expect(score.components).toHaveLength(1);
  });

  it('ignores subtasks so a checklist cannot skew the day', () => {
    const parent = task({ due_date: TODAY });
    const child = task({ parent_id: parent.id, due_date: TODAY });
    const a = habit();
    const states = statesFor([a], [entry(a.id, TODAY)]);
    const score = computeDailyScore({ habitStates: states, tasks: [parent, child], date: TODAY });
    expect(score.components.find((c) => c.key === 'tasks')?.detail).toBe('0 of 1 done');
  });

  it('excludes skipped habits from the denominator', () => {
    const a = habit();
    const b = habit();
    const states = statesFor([a, b], [
      entry(a.id, TODAY, { value: 1 }),
      entry(b.id, TODAY, { value: null, skipped: true }),
    ]);
    const score = computeDailyScore({ habitStates: states, tasks: [], date: TODAY });
    expect(score.expected).toBe(1);
    expect(score.overall).toBe(100);
  });

  it('reports an empty day rather than a zero', () => {
    const score = computeDailyScore({ habitStates: [], tasks: [], date: TODAY });
    expect(score.empty).toBe(true);
    expect(score.components).toHaveLength(0);
  });

  it('exposes a readable breakdown of how it was reached', () => {
    const a = habit();
    const b = habit();
    const states = statesFor([a, b], [entry(a.id, TODAY)]);
    const score = computeDailyScore({ habitStates: states, tasks: [], date: TODAY });
    expect(score.components[0]?.detail).toBe('1 of 2 complete');
  });
});

describe('day rating', () => {
  it('bands scores generously at the top', () => {
    expect(ratingFor(95, false)).toBe('excellent');
    expect(ratingFor(80, false)).toBe('excellent');
    expect(ratingFor(79, false)).toBe('good');
    expect(ratingFor(60, false)).toBe('good');
    expect(ratingFor(45, false)).toBe('average');
    expect(ratingFor(20, false)).toBe('poor');
  });

  it('never paints an untouched day as a failure', () => {
    // A day before the user signed up must not show up red on the calendar.
    expect(ratingFor(0, true)).toBe('empty');
    expect(ratingFor(null, false)).toBe('empty');
  });
});
