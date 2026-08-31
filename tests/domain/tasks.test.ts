import { describe, expect, it } from 'vitest';
import {
  bucketFor,
  compareTasks,
  groupTasks,
  nextDueDate,
  reorder,
  sortOrderForTop,
  subtaskProgress,
  todayTasks,
} from '@/lib/domain/tasks';
import { task } from '../factories';

const TODAY = '2026-08-31'; // Monday

describe('buckets', () => {
  it('sorts a task into the list a person expects', () => {
    expect(bucketFor(task({ due_date: '2026-08-30' }), TODAY)).toBe('overdue');
    expect(bucketFor(task({ due_date: TODAY }), TODAY)).toBe('today');
    expect(bucketFor(task({ due_date: '2026-09-01' }), TODAY)).toBe('tomorrow');
    expect(bucketFor(task({ due_date: '2026-09-10' }), TODAY)).toBe('upcoming');
    expect(bucketFor(task({ due_date: null }), TODAY)).toBe('someday');
    expect(bucketFor(task({ completed_at: '2026-08-31T10:00:00Z' }), TODAY)).toBe('completed');
  });

  it('hides completed tasks unless asked for', () => {
    const tasks = [task({ due_date: TODAY }), task({ completed_at: '2026-08-31T10:00:00Z' })];
    expect(groupTasks(tasks, TODAY).map((g) => g.key)).toEqual(['today']);
    expect(groupTasks(tasks, TODAY, { includeCompleted: true }).map((g) => g.key)).toEqual([
      'today',
      'completed',
    ]);
  });

  it('puts overdue first so nothing quietly rots at the bottom', () => {
    const tasks = [
      task({ due_date: '2026-09-10' }),
      task({ due_date: '2026-08-20' }),
      task({ due_date: TODAY }),
    ];
    expect(groupTasks(tasks, TODAY).map((g) => g.key)).toEqual(['overdue', 'today', 'upcoming']);
  });

  it('rolls overdue work into today on the dashboard', () => {
    const tasks = [
      task({ due_date: '2026-08-20', title: 'old' }),
      task({ due_date: TODAY, title: 'now' }),
      task({ due_date: '2026-09-05', title: 'later' }),
      task({ due_date: TODAY, completed_at: '2026-08-31T09:00:00Z', title: 'done' }),
    ];
    expect(todayTasks(tasks, TODAY).map((t) => t.title)).toEqual(['old', 'now']);
  });

  it('leaves subtasks out of the top-level groups', () => {
    const parent = task({ due_date: TODAY });
    const child = task({ parent_id: parent.id, due_date: TODAY });
    const groups = groupTasks([parent, child], TODAY);
    expect(groups[0]?.tasks).toHaveLength(1);
  });
});

describe('ordering', () => {
  it('honours manual order above everything else', () => {
    const a = task({ sort_order: 0, priority: 0 });
    const b = task({ sort_order: 1000, priority: 3 });
    expect([b, a].sort(compareTasks)[0]).toBe(a);
  });

  it('falls back to priority when order ties', () => {
    const low = task({ sort_order: 0, priority: 1 });
    const high = task({ sort_order: 0, priority: 3 });
    expect([low, high].sort(compareTasks)[0]).toBe(high);
  });

  it('places a new task above the existing ones', () => {
    expect(sortOrderForTop([{ sort_order: 0 }, { sort_order: 1000 }])).toBe(-1000);
    expect(sortOrderForTop([])).toBe(0);
  });

  it('renumbers only what actually moved', () => {
    const items = [
      { id: 'a', sort_order: 0 },
      { id: 'b', sort_order: 1000 },
      { id: 'c', sort_order: 2000 },
    ];
    const changes = reorder(items, 2, 0);
    expect(changes).toEqual([
      { id: 'c', sort_order: 0 },
      { id: 'a', sort_order: 1000 },
      { id: 'b', sort_order: 2000 },
    ]);
  });

  it('is a no-op when the item does not move', () => {
    const items = [{ id: 'a', sort_order: 0 }, { id: 'b', sort_order: 1000 }];
    expect(reorder(items, 1, 1)).toEqual([]);
    expect(reorder(items, 5, 0)).toEqual([]);
  });
});

describe('recurrence', () => {
  it('advances daily tasks from the due date, not the completion date', () => {
    // Completing Monday's task on Thursday must not drag the series to Friday.
    const t = task({ due_date: '2026-08-31', recur_kind: 'daily' });
    expect(nextDueDate(t, '2026-08-31')).toBe('2026-09-01');
  });

  it('skips forward past a long neglect rather than piling up', () => {
    const t = task({ due_date: '2026-08-01', recur_kind: 'daily' });
    // Three weeks late: it should reappear once, tomorrow.
    expect(nextDueDate(t, '2026-08-31')).toBe('2026-09-01');
  });

  it('handles weekly intervals', () => {
    const t = task({ due_date: '2026-08-31', recur_kind: 'weekly' });
    expect(nextDueDate(t, '2026-08-31')).toBe('2026-09-07');
  });

  it('handles every-N-weeks', () => {
    const t = task({ due_date: '2026-08-31', recur_kind: 'weekly', recur_interval: 2 });
    expect(nextDueDate(t, '2026-08-31')).toBe('2026-09-14');
  });

  it('walks through selected weekdays', () => {
    // Mon/Wed/Fri, currently Monday.
    const t = task({ due_date: '2026-08-31', recur_kind: 'weekly', recur_days: [1, 3, 5] });
    expect(nextDueDate(t, '2026-08-31')).toBe('2026-09-02');
    const wed = task({ due_date: '2026-09-02', recur_kind: 'weekly', recur_days: [1, 3, 5] });
    expect(nextDueDate(wed, '2026-09-02')).toBe('2026-09-04');
    const fri = task({ due_date: '2026-09-04', recur_kind: 'weekly', recur_days: [1, 3, 5] });
    expect(nextDueDate(fri, '2026-09-04')).toBe('2026-09-07');
  });

  it('clamps monthly recurrence instead of overflowing', () => {
    const t = task({ due_date: '2026-01-31', recur_kind: 'monthly' });
    expect(nextDueDate(t, '2026-01-31')).toBe('2026-02-28');
  });

  it('returns nothing for a one-off task', () => {
    expect(nextDueDate(task({ due_date: TODAY }), TODAY)).toBeNull();
  });
});

describe('subtasks', () => {
  it('summarises progress', () => {
    const parent = task();
    const all = [
      parent,
      task({ parent_id: parent.id, completed_at: '2026-08-31T10:00:00Z' }),
      task({ parent_id: parent.id }),
    ];
    expect(subtaskProgress(parent, all)).toEqual({ done: 1, total: 2 });
  });

  it('reports null when there are none, so the UI can hide the row', () => {
    const parent = task();
    expect(subtaskProgress(parent, [parent])).toBeNull();
  });
});
