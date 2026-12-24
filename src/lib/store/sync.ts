/**
 * Pure sync logic: no React, no network, no browser APIs.
 *
 * The device is the source of truth. The cloud is a copy that the device pushes
 * to and pulls from, so every rule here is written so that nothing the user
 * typed can be lost by a failed, rejected or partial sync.
 */

import { EMPTY_DATASET, SYNC_TABLES, type Dataset, type Habit, type SyncTable } from '@/lib/types';
import { applyDelete, applyProfile, applyUpsert } from './apply';
import { TABLE_SPECS, naturalKey, type Row } from './schema';
import type { Mutation } from './outbox';

/** A write the server refused. Kept (never discarded) so it can be retried. */
export interface FailedWrite {
  mutation: Mutation;
  message: string;
  at: number;
}

interface ServerError {
  code?: string;
  message?: string;
  status?: number;
  hint?: string | null;
  details?: string | null;
}

/** The human-readable reason a write failed, including Postgres's own code. */
export function describeError(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Unknown error';
  const e = error as ServerError;
  const message = e.message ?? 'Unknown error';
  return e.code ? `${message} (${e.code})` : message;
}

/**
 * Whether a failure should be retried later rather than set aside.
 *
 * supabase-js returns errors as plain objects without an HTTP status, so the
 * Postgres / PostgREST code is what actually decides. `42501` (permission
 * denied) is retryable on purpose: it means the session or the grants are wrong,
 * which is fixable, and it must never cause a user's data to be set aside.
 */
export function isRetryableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const e = error as ServerError;

  if (typeof e.status === 'number') {
    if (e.status >= 500 || e.status === 429 || e.status === 401 || e.status === 403) return true;
  }

  const code = e.code ?? '';
  if (code.startsWith('PGRST')) {
    // PGRST0xx: PostgREST cannot reach the database. PGRST3xx: token problems.
    return code.startsWith('PGRST0') || code.startsWith('PGRST3');
  }
  if (/^[0-9A-Z]{5}$/.test(code)) {
    return (
      code.startsWith('08') || code.startsWith('57') || code.startsWith('53') ||
      code === '40001' || code === '40P01' || code === '42501'
    );
  }
  if (typeof e.status === 'number' && e.status >= 400) return false;
  return true;
}

/** Re-applies local writes on top of a dataset (e.g. a fresh server snapshot). */
export function replay(data: Dataset, mutations: readonly Mutation[]): Dataset {
  let out = data;
  for (const m of mutations) {
    if (m.op === 'upsert') out = applyUpsert(out, m.table, m.row);
    else if (m.op === 'delete') out = applyDelete(out, m.table, m.rowId);
    else out = applyProfile(out, m.patch);
  }
  return out;
}

export function rowsOf(data: Dataset, table: SyncTable): Row[] {
  return data[TABLE_SPECS[table].key] as unknown as Row[];
}

function setRows(data: Dataset, table: SyncTable, rows: Row[]): Dataset {
  return { ...data, [TABLE_SPECS[table].key]: rows } as Dataset;
}

export function hasUserContent(data: Dataset): boolean {
  return SYNC_TABLES.some((t) => rowsOf(data, t).length > 0);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A server habit that means the same thing as a local one. */
function matchingHabit(local: Habit, remote: readonly Habit[]): Habit | undefined {
  if (local.special_kind) {
    const special = remote.find((r) => r.special_kind === local.special_kind && !r.is_archived);
    if (special) return special;
  }
  return remote.find((r) => sameName(r.name, local.name) && r.kind === local.kind);
}

/**
 * Prepares one dataset (`incoming`) to be merged into another (`base`) without
 * duplicating anything.
 *
 * Needed whenever two histories meet: a device that onboarded offline signing in
 * to an account that already has the same default habits, or restoring a backup
 * onto a device that already has some. Habits, categories and goals that mean
 * the same thing are folded onto `base`'s ids, and everything that pointed at
 * them follows.
 *
 * Returns only the rows that need adding, in foreign-key-safe order.
 */
export function planMerge(incoming: Dataset, base: Dataset): { table: SyncTable; row: Row }[] {
  const idMap = new Map<string, string>();
  const skip = new Set<string>();

  for (const habit of incoming.habits) {
    const match = matchingHabit(habit, base.habits);
    if (match) {
      idMap.set(habit.id, match.id);
      skip.add(habit.id);
    }
  }
  for (const category of incoming.taskCategories) {
    const match = base.taskCategories.find((c) => sameName(c.name, category.name));
    if (match) {
      idMap.set(category.id, match.id);
      skip.add(category.id);
    }
  }
  for (const goal of incoming.goals) {
    const match = base.goals.find((g) => sameName(g.name, goal.name));
    if (match) {
      idMap.set(goal.id, match.id);
      skip.add(goal.id);
    }
  }

  const remap = (v: unknown) => (typeof v === 'string' ? (idMap.get(v) ?? v) : v);

  // Keys already present in base, so links and dated rows are not duplicated.
  const baseLinks = new Set(
    base.goalLinks.map((l) => `${l.goal_id}|${l.habit_id ?? ''}|${l.task_id ?? ''}`),
  );
  const baseKeys = new Map<SyncTable, Set<string>>();
  const out: { table: SyncTable; row: Row }[] = [];

  for (const table of SYNC_TABLES) {
    const existingIds = new Set(rowsOf(base, table).map((r) => r.id));
    if (TABLE_SPECS[table].conflict) {
      baseKeys.set(table, new Set(rowsOf(base, table).map((r) => naturalKey(table, stripOwner(r)))));
    }
    let rows = rowsOf(incoming, table);
    // Parents before subtasks, so the server's parent check passes.
    if (table === 'tasks') {
      rows = [...rows].sort((a, b) => Number(a['parent_id'] != null) - Number(b['parent_id'] != null));
    }
    for (const original of rows) {
      if (skip.has(original.id) || existingIds.has(original.id)) continue;
      const row: Row = { ...original };
      for (const column of ['habit_id', 'category_id', 'goal_id'] as const) {
        if (column in row) row[column] = remap(row[column]);
      }
      // A day that base already has a record for keeps base's record unless ours
      // actually carries something.
      if (baseKeys.get(table)?.has(naturalKey(table, stripOwner(row))) && isBlank(table, row)) continue;
      if (table === 'goal_links') {
        const key = `${row['goal_id']}|${row['habit_id'] ?? ''}|${row['task_id'] ?? ''}`;
        if (baseLinks.has(key)) continue;
      }
      out.push({ table, row });
    }
  }
  return out;
}

/** Natural keys include user_id, which differs between a device and an account. */
function stripOwner(row: Row): Row {
  return { ...row, user_id: '' };
}

function isBlank(table: SyncTable, row: Row): boolean {
  if (table === 'gratitude_entries') return !String(row['text'] ?? '').trim();
  if (table === 'habit_entries') return row['value'] == null && !row['skipped'];
  if (table === 'journal_entries') {
    return !row['went_well'] && !row['improve'] && !row['feeling'] && row['mood'] == null;
  }
  return false;
}

/** `planMerge` applied locally: the combined dataset. */
export function mergeDatasets(incoming: Dataset, base: Dataset): Dataset {
  let out = base;
  for (const { table, row } of planMerge(incoming, base)) out = applyUpsert(out, table, row);
  if (!out.profile) out = { ...out, profile: incoming.profile };
  return out;
}

/** Consecutive upserts to one table, sent as a single request. */
export function nextBatch(queue: readonly Mutation[], max = 500): Mutation[] {
  const first = queue[0];
  if (!first) return [];
  if (first.op !== 'upsert') return [first];
  const batch: Mutation[] = [first];
  const keys = new Set([naturalKey(first.table, first.row)]);
  // Subtasks reference parents; keep tasks one-per-level by stopping at the
  // first child after a parent.
  for (let i = 1; i < queue.length && batch.length < max; i++) {
    const m = queue[i] as Mutation;
    if (m.op !== 'upsert' || m.table !== first.table) break;
    if (m.table === 'tasks' && (m.row['parent_id'] != null) !== (first.row['parent_id'] != null)) break;
    const key = naturalKey(m.table, m.row);
    // Postgres refuses to upsert the same conflict target twice in one statement.
    if (keys.has(key)) break;
    keys.add(key);
    batch.push(m);
  }
  return batch;
}

/** Empties every list, keeping the shape. */
export function emptyDataset(): Dataset {
  let out: Dataset = { ...EMPTY_DATASET };
  for (const table of SYNC_TABLES) out = setRows(out, table, []);
  return out;
}

/**
 * What to upload when taking over data left by an older build, which dropped
 * refused writes from its queue: everything the server lacks, plus rows edited
 * here more recently than the server's copy. Newer server rows are left alone.
 */
export function planAdoption(local: Dataset, remote: Dataset): { table: SyncTable; row: Row }[] {
  // Tables without `updated_at` compare as NaN, which is never newer.
  const newer = (mine: Row, theirs: Row) =>
    Date.parse(String(mine['updated_at'])) > Date.parse(String(theirs['updated_at']));
  const keyOf = (table: SyncTable, row: Row) => naturalKey(table, stripOwner(row));

  const plan = planMerge(local, remote).filter(({ table, row }) => {
    const theirs = rowsOf(remote, table).find((r) => keyOf(table, r) === keyOf(table, row));
    return !theirs || newer(row, theirs);
  });
  // planMerge skips ids the server already has; send those only if edited here since.
  for (const table of SYNC_TABLES) {
    const theirs = new Map(rowsOf(remote, table).map((r) => [r.id, r]));
    for (const mine of rowsOf(local, table)) {
      const match = theirs.get(mine.id);
      if (match && newer(mine, match)) plan.push({ table, row: mine });
    }
  }
  return plan;
}
