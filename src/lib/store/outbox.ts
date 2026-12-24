/**
 * The upload queue.
 *
 * Every change is applied to the device first. When the device backs up to an
 * account, the change is also queued here and removed only once the server has
 * accepted it. The queue is saved in the same record as the data (see
 * device.ts), so closing the app mid-upload loses nothing.
 *
 * Replay is safe because every write is an upsert on a client-generated id (or a
 * natural key): sending one twice produces the same row.
 */

import type { SyncTable } from '@/lib/types';
import type { Row } from './schema';

export type Mutation =
  | { id: string; at: number; op: 'upsert'; table: SyncTable; row: Row }
  | { id: string; at: number; op: 'delete'; table: SyncTable; rowId: string }
  | { id: string; at: number; op: 'profile'; patch: Record<string, unknown> };

/**
 * Collapses redundant work before sending.
 *
 * Tapping "+250ml" six times queues a burst of writes where only the last state
 * of each row matters. A later upsert replaces the earlier one **in its original
 * position**: moving it to the back would send a child (today's entry) before
 * its parent (the habit that was edited afterwards) and fail a foreign key.
 * A delete supersedes any earlier upsert and keeps its own, later position.
 */
export function coalesce(mutations: Mutation[]): Mutation[] {
  const out: (Mutation | null)[] = [];
  const at = new Map<string, number>();

  for (const m of mutations) {
    const key = m.op === 'profile' ? 'profile' : `${m.table}:${m.op === 'upsert' ? m.row.id : m.rowId}`;
    const index = at.get(key);
    const previous = index === undefined ? null : (out[index] ?? null);

    if (previous && index !== undefined) {
      if (m.op === 'profile' && previous.op === 'profile') {
        // Merge, so a superseded patch does not drop the fields it alone set.
        out[index] = { ...m, patch: { ...previous.patch, ...m.patch } };
        continue;
      }
      if (m.op === 'upsert' && previous.op === 'upsert') {
        out[index] = m;
        continue;
      }
      out[index] = null;
    }
    at.set(key, out.length);
    out.push(m);
  }
  return out.filter((m): m is Mutation => m !== null);
}
