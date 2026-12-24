import { describe, expect, it } from 'vitest';
import { coalesce, type Mutation } from '@/lib/store/outbox';
import { describeError, isRetryableError, mergeDatasets, nextBatch, planAdoption, planMerge, replay } from '@/lib/store/sync';
import { normalizeState, readLegacyState } from '@/lib/store/device';
import { BackupError, PasswordRequired, createBackup, readBackup } from '@/lib/domain/backup';
import { dueReminders } from '@/lib/domain/reminders';
import type { Row } from '@/lib/store/schema';
import { dataset, entry, gratitude, habit, task } from '../factories';

const upsert = (id: string, table: Extract<Mutation, { op: 'upsert' }>['table'], row: object): Mutation => ({
  id,
  at: 0,
  op: 'upsert',
  table,
  row: row as Row,
});

describe('upload queue', () => {
  it('keeps a re-edited parent ahead of the child that depends on it', () => {
    const h = habit({ id: 'h' });
    const queue = coalesce([
      upsert('1', 'habits', h),
      upsert('2', 'habit_entries', entry('h', '2026-08-31', { id: 'e' })),
      upsert('3', 'habits', { ...h, name: 'Renamed' }),
    ]);
    expect(queue.map((m) => m.id)).toEqual(['3', '2']);
  });

  it('a delete supersedes an earlier write of the same row', () => {
    const queue = coalesce([
      upsert('1', 'habits', habit({ id: 'h' })),
      { id: '2', at: 0, op: 'delete', table: 'habits', rowId: 'h' },
    ]);
    expect(queue.map((m) => m.op)).toEqual(['delete']);
  });

  it('merges profile patches instead of dropping fields', () => {
    const queue = coalesce([
      { id: '1', at: 0, op: 'profile', patch: { theme: 'dark' } },
      { id: '2', at: 0, op: 'profile', patch: { display_name: 'A' } },
    ]);
    expect(queue).toEqual([{ id: '2', at: 0, op: 'profile', patch: { theme: 'dark', display_name: 'A' } }]);
  });

  it('batches one table at a time and never repeats a conflict target', () => {
    const queue = [
      upsert('1', 'habit_entries', entry('h', '2026-08-30')),
      upsert('2', 'habit_entries', entry('h', '2026-08-31', { id: 'a' })),
      upsert('3', 'habit_entries', entry('h', '2026-08-31', { id: 'b' })),
      upsert('4', 'habits', habit()),
    ];
    expect(nextBatch(queue).map((m) => m.id)).toEqual(['1', '2']);
  });
});

describe('errors', () => {
  it('never sets data aside for a permission or session problem', () => {
    expect(isRetryableError({ code: '42501', message: 'permission denied for table habits' })).toBe(true);
    expect(isRetryableError({ code: 'PGRST301', message: 'JWT expired' })).toBe(true);
    expect(isRetryableError(new TypeError('Failed to fetch'))).toBe(true);
  });

  it('sets aside writes the database can never accept', () => {
    expect(isRetryableError({ code: '23505', message: 'duplicate key' })).toBe(false);
    expect(isRetryableError({ code: 'PGRST204', message: 'no such column' })).toBe(false);
  });

  it('reports the server reason, which plain error objects carry', () => {
    expect(describeError({ code: '42501', message: 'permission denied' })).toBe('permission denied (42501)');
  });
});

describe('merging two histories', () => {
  it('folds the same default habit into one and re-points its history', () => {
    const mine = habit({ id: 'mine', name: 'Pray' });
    const theirs = habit({ id: 'theirs', name: 'pray ' });
    const local = dataset({ habits: [mine], habitEntries: [entry('mine', '2026-08-31')] });
    const merged = mergeDatasets(local, dataset({ habits: [theirs] }));
    expect(merged.habits).toHaveLength(1);
    expect(merged.habitEntries[0]?.habit_id).toBe('theirs');
  });

  it('does not let an empty local line overwrite a written one', () => {
    const local = dataset({ gratitudeEntries: [gratitude('2026-08-31', 1, '')] });
    const remote = dataset({ gratitudeEntries: [{ ...gratitude('2026-08-31', 1, 'Coffee'), id: 'r' }] });
    expect(planMerge(local, remote)).toEqual([]);
  });

  it('sends parent tasks before their subtasks', () => {
    const child = task({ id: 'c', parent_id: 'p' });
    const plan = planMerge(dataset({ tasks: [child, task({ id: 'p' })] }), dataset());
    expect(plan.map((p) => p.row.id)).toEqual(['p', 'c']);
  });

  it('replays unsent changes over a fresh download, so none disappear', () => {
    const h = habit({ id: 'h' });
    const merged = replay(dataset(), [upsert('1', 'habits', h)]);
    expect(merged.habits.map((x) => x.id)).toEqual(['h']);
  });
});

describe('taking over an older build', () => {
  it('uploads rows the server never got, and newer local edits', () => {
    const h = habit({ id: 'h' });
    const at = (hour: number) => `2026-08-31T0${hour}:00:00.000Z`;
    const local = dataset({
      habits: [h],
      habitEntries: [
        entry('h', '2026-08-30', { id: 'never-sent' }),
        entry('h', '2026-08-31', { id: 'local', value: 8, updated_at: at(9) }),
      ],
    });
    const remote = dataset({
      habits: [h],
      habitEntries: [entry('h', '2026-08-31', { id: 'server', value: 1, updated_at: at(1) })],
    });
    const plan = planAdoption(local, remote);
    expect(plan.map((p) => [p.row.id, p.row['value']])).toEqual([
      ['never-sent', 1],
      ['local', 8],
    ]);
  });

  it('leaves newer server rows alone', () => {
    const at = (hour: number) => `2026-08-31T0${hour}:00:00.000Z`;
    const local = dataset({
      habits: [habit({ id: 'h', updated_at: at(1) })],
      habitEntries: [entry('h', '2026-08-31', { id: 'stale', updated_at: at(1) })],
    });
    const remote = dataset({
      habits: [habit({ id: 'h', updated_at: at(9) })],
      habitEntries: [entry('h', '2026-08-31', { id: 'server', updated_at: at(9) })],
    });
    expect(planAdoption(local, remote)).toEqual([]);
  });
});

describe('device storage', () => {
  it('adopts the newest cache left by the previous version', () => {
    const items = new Map([
      ['grind.cache.v1.old', JSON.stringify({ savedAt: 1, data: dataset() })],
      ['grind.cache.v1.new', JSON.stringify({ savedAt: 2, data: dataset({ habits: [habit({ id: 'kept' })] }) })],
    ]);
    const storage = {
      get length() {
        return items.size;
      },
      key: (i: number) => [...items.keys()][i] ?? null,
      getItem: (k: string) => items.get(k) ?? null,
    } as Storage;
    const state = readLegacyState(storage);
    expect(state?.meta.accountId).toBe('new');
    expect(state?.meta.needsAdoption).toBe(true);
    expect(state?.data.habits[0]?.id).toBe('kept');
  });

  it('fills tables an older state never had', () => {
    const state = normalizeState({ data: { habits: [] } as never });
    expect(state?.data.reminders).toEqual([]);
    expect(state?.data.profile).not.toBeNull();
  });
});

describe('backup files', () => {
  const data = dataset({ habits: [habit({ id: 'h', name: 'Read' })] });

  it('round-trips a protected backup', async () => {
    const file = await createBackup(data, 'correct horse');
    expect(file).not.toContain('Read');
    await expect(readBackup(file)).rejects.toBeInstanceOf(PasswordRequired);
    await expect(readBackup(file, 'wrong')).rejects.toBeInstanceOf(BackupError);
    expect((await readBackup(file, 'correct horse')).habits[0]?.name).toBe('Read');
  });

  it('refuses a file that is not a backup, and drops malformed rows', async () => {
    await expect(readBackup('not json')).rejects.toBeInstanceOf(BackupError);
    await expect(readBackup('{"a":1}')).rejects.toBeInstanceOf(BackupError);
    const odd = JSON.stringify({ format: 'grind-export', data: { habits: [null, { id: 5 }], tasks: 'x' } });
    const read = await readBackup(odd);
    expect(read.habits).toEqual([]);
    expect(read.tasks).toEqual([]);
  });
});

describe('reminders', () => {
  const h = habit({ id: 'h', reminder_on: true, reminder_time: '09:00:00' });

  it('is due for an hour after its time, only while still open', () => {
    const open = dataset({ habits: [h] });
    expect(dueReminders(open, '2026-08-31', '09:10').map((x) => x.id)).toEqual(['h']);
    expect(dueReminders(open, '2026-08-31', '08:59')).toEqual([]);
    expect(dueReminders(open, '2026-08-31', '10:00')).toEqual([]);
    const done = dataset({ habits: [h], habitEntries: [entry('h', '2026-08-31')] });
    expect(dueReminders(done, '2026-08-31', '09:10')).toEqual([]);
  });
});
