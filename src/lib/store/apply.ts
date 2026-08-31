/**
 * Pure reducers over the dataset.
 *
 * Kept free of React and of Supabase so the same functions serve the optimistic
 * path, the realtime path and the outbox replay — and so they can be tested
 * without a browser or a database.
 */

import type { Dataset, Profile, SyncTable } from '@/lib/types';
import { TABLE_SPECS, naturalKey, type Row } from './schema';

function rowsOf(data: Dataset, table: SyncTable): Row[] {
  return data[TABLE_SPECS[table].key] as unknown as Row[];
}

function withRows(data: Dataset, table: SyncTable, rows: Row[]): Dataset {
  return { ...data, [TABLE_SPECS[table].key]: rows } as Dataset;
}

/**
 * Insert or replace a row.
 *
 * Matching is by primary key *or* natural key. The natural-key arm is what
 * prevents a duplicate when the server returns a row whose id differs from the
 * one this device optimistically invented — two offline devices logging the same
 * habit on the same day converge on one row rather than two.
 */
export function applyUpsert(data: Dataset, table: SyncTable, row: Row): Dataset {
  const rows = rowsOf(data, table);
  const key = naturalKey(table, row);
  const index = rows.findIndex((r) => r.id === row.id || naturalKey(table, r) === key);

  if (index === -1) return withRows(data, table, [...rows, row]);

  const next = rows.slice();
  next[index] = { ...next[index], ...row } as Row;
  return withRows(data, table, next);
}

export function applyUpsertMany(data: Dataset, table: SyncTable, rows: Row[]): Dataset {
  return rows.reduce((acc, row) => applyUpsert(acc, table, row), data);
}

export function applyDelete(data: Dataset, table: SyncTable, id: string): Dataset {
  const rows = rowsOf(data, table);
  const next = rows.filter((r) => r.id !== id);
  if (next.length === rows.length) return data;

  let result = withRows(data, table, next);

  // Deleting a parent must take its dependents with it, mirroring the database's
  // ON DELETE CASCADE. Without this the UI would show orphans until the next
  // full reload.
  if (table === 'habits') {
    result = {
      ...result,
      habitEntries: result.habitEntries.filter((e) => e.habit_id !== id),
      goalLinks: result.goalLinks.filter((l) => l.habit_id !== id),
      reminders: result.reminders.filter((r) => r.habit_id !== id),
    };
  } else if (table === 'tasks') {
    result = {
      ...result,
      tasks: result.tasks.filter((t) => t.parent_id !== id),
      goalLinks: result.goalLinks.filter((l) => l.task_id !== id),
    };
  } else if (table === 'goals') {
    result = { ...result, goalLinks: result.goalLinks.filter((l) => l.goal_id !== id) };
  } else if (table === 'books') {
    // reading_sessions.book_id is ON DELETE SET NULL, so the sessions survive.
    result = {
      ...result,
      readingSessions: result.readingSessions.map((s) =>
        s.book_id === id ? { ...s, book_id: null } : s,
      ),
    };
  } else if (table === 'task_categories') {
    result = {
      ...result,
      tasks: result.tasks.map((t) => (t.category_id === id ? { ...t, category_id: null } : t)),
    };
  }

  return result;
}

export function applyProfile(data: Dataset, patch: Partial<Profile>): Dataset {
  if (!data.profile) return data;
  return { ...data, profile: { ...data.profile, ...patch } };
}

/** Total row count — used to decide whether a cached dataset is worth showing. */
export function datasetSize(data: Dataset): number {
  let n = data.profile ? 1 : 0;
  for (const spec of Object.values(TABLE_SPECS)) {
    n += (data[spec.key] as unknown as unknown[]).length;
  }
  return n;
}
