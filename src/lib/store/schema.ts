/**
 * The mapping between database tables and the in-memory dataset.
 *
 * Everything the sync layer does — optimistic apply, realtime merge, outbox
 * replay, cache rehydration — is driven from this one table, so adding a new
 * synced table is a single entry here rather than a change in five files.
 */

import type { Dataset, SyncTable } from '@/lib/types';

type DatasetArrayKey = {
  [K in keyof Dataset]: Dataset[K] extends Array<unknown> ? K : never;
}[keyof Dataset];

export interface TableSpec {
  /** Where rows of this table live in the Dataset. */
  key: DatasetArrayKey;
  /**
   * The columns that make a row unique *apart from* its id.
   *
   * This is what makes cross-device writes safe. Two phones can both invent an
   * id for "water habit, 31 August" while offline; the database rejects the
   * second on this constraint and returns the surviving row, and the client
   * reconciles by natural key rather than ending up with two rows for one day.
   */
  conflict: string[] | null;
  /**
   * Columns Postgres owns, stripped before every write.
   *
   * `created_at` is deliberately NOT here. The device is the source of truth, so
   * history uploaded from it has to keep its real creation time — otherwise every
   * habit looks brand new on the server and streaks restart from the upload day.
   */
  serverOwned: string[];
}

export const TABLE_SPECS: Record<SyncTable, TableSpec> = {
  habits: { key: 'habits', conflict: null, serverOwned: ['updated_at'] },
  habit_entries: {
    key: 'habitEntries',
    conflict: ['habit_id', 'date'],
    serverOwned: ['updated_at'],
  },
  water_entries: { key: 'waterEntries', conflict: null, serverOwned: [] },
  task_categories: { key: 'taskCategories', conflict: null, serverOwned: [] },
  tasks: { key: 'tasks', conflict: null, serverOwned: ['updated_at'] },
  goals: { key: 'goals', conflict: null, serverOwned: ['updated_at'] },
  goal_links: { key: 'goalLinks', conflict: null, serverOwned: [] },
  journal_entries: {
    key: 'journalEntries',
    conflict: ['user_id', 'date'],
    serverOwned: ['updated_at'],
  },
  gratitude_entries: {
    key: 'gratitudeEntries',
    conflict: ['user_id', 'date', 'position'],
    serverOwned: ['updated_at'],
  },
  focus_sessions: { key: 'focusSessions', conflict: null, serverOwned: ['updated_at'] },
  books: { key: 'books', conflict: null, serverOwned: ['updated_at'] },
  reading_sessions: { key: 'readingSessions', conflict: null, serverOwned: [] },
  reminders: { key: 'reminders', conflict: null, serverOwned: ['updated_at'] },
};

export type Row = Record<string, unknown> & { id: string };

/**
 * A stable identity for a row that survives two devices choosing different ids.
 * Falls back to the primary key for tables with no natural key.
 */
export function naturalKey(table: SyncTable, row: Record<string, unknown>): string {
  const spec = TABLE_SPECS[table];
  if (!spec.conflict) return String(row['id']);
  return spec.conflict.map((c) => String(row[c] ?? '')).join('|');
}

/** Strips server-owned columns so a write never fights the database over them. */
export function forWrite(table: SyncTable, row: Row): Record<string, unknown> {
  const spec = TABLE_SPECS[table];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (spec.serverOwned.includes(k)) continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export function conflictTarget(table: SyncTable): string | undefined {
  const spec = TABLE_SPECS[table];
  return spec.conflict ? spec.conflict.join(',') : undefined;
}

/** Client-generated ids are what make every write idempotent. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for very old browsers: RFC-4122 v4 shape from getRandomValues.
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
