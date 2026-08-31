/**
 * The offline write queue.
 *
 * Mutations are appended here before they are sent, and only removed once the
 * server has accepted them. The queue survives a reload because it is mirrored
 * into localStorage on every change, so closing the tab mid-flight loses
 * nothing.
 *
 * The one property that makes this safe to replay is idempotence: every write is
 * an upsert on a client-generated id (or on a natural key), so sending the same
 * mutation twice produces the same row. Without that, a replay after a flaky
 * connection would duplicate every glass of water logged offline.
 */

import type { SyncTable } from '@/lib/types';
import type { Row } from './schema';

export type Mutation =
  | { id: string; at: number; op: 'upsert'; table: SyncTable; row: Row }
  | { id: string; at: number; op: 'delete'; table: SyncTable; rowId: string }
  | { id: string; at: number; op: 'profile'; patch: Record<string, unknown> };

const STORAGE_KEY = 'grind.outbox.v1';
const MAX_QUEUE = 2000;

export function loadOutbox(userId: string): Mutation[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}.${userId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Mutation[]) : [];
  } catch {
    // A corrupt queue must not brick the app; drop it and carry on.
    return [];
  }
}

export function saveOutbox(userId: string, mutations: Mutation[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = mutations.slice(-MAX_QUEUE);
    localStorage.setItem(`${STORAGE_KEY}.${userId}`, JSON.stringify(trimmed));
  } catch {
    // Quota exhausted. The in-memory queue still flushes; only durability is lost.
  }
}

export function clearOutbox(userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${STORAGE_KEY}.${userId}`);
  } catch {
    /* ignore */
  }
}

/**
 * Collapses redundant work before sending.
 *
 * Tapping "+250ml" six times, or dragging a slider, queues a burst of writes to
 * the same row where only the last one matters. Sending all of them wastes a
 * round trip each and briefly shows stale values on other devices. Deletes win
 * over earlier upserts of the same row, since the row is going away regardless.
 */
export function coalesce(mutations: Mutation[]): Mutation[] {
  const lastIndex = new Map<string, number>();
  const keep = new Array<boolean>(mutations.length).fill(true);

  mutations.forEach((m, i) => {
    if (m.op === 'profile') {
      const prev = lastIndex.get('profile');
      if (prev !== undefined) keep[prev] = false;
      lastIndex.set('profile', i);
      return;
    }
    const rowId = m.op === 'upsert' ? m.row.id : m.rowId;
    const key = `${m.table}:${rowId}`;
    const prev = lastIndex.get(key);
    if (prev !== undefined) keep[prev] = false;
    lastIndex.set(key, i);
  });

  const out = mutations.filter((_, i) => keep[i]);

  // Merge the surviving profile patches so a coalesced profile write does not
  // drop fields set by an earlier, superseded patch.
  const profilePatches = mutations.filter((m): m is Extract<Mutation, { op: 'profile' }> => m.op === 'profile');
  if (profilePatches.length > 1) {
    const merged = Object.assign({}, ...profilePatches.map((p) => p.patch)) as Record<string, unknown>;
    return out.map((m) => (m.op === 'profile' ? { ...m, patch: merged } : m));
  }
  return out;
}

/**
 * Whether a failure is worth retrying.
 *
 * A dropped connection should retry forever; a constraint violation or an RLS
 * denial never will, and leaving it at the head of the queue would wedge every
 * later write behind it. Postgres error codes are five characters, so their
 * presence is the signal that the server actually processed the request.
 */
export function isRetryable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return true;
  const err = error as { code?: string; message?: string; status?: number };

  if (typeof err.status === 'number') {
    // 5xx and 429 are transient; 4xx means the request itself is wrong.
    if (err.status >= 500 || err.status === 429) return true;
    if (err.status >= 400) return false;
  }

  const code = err.code ?? '';
  if (/^[0-9A-Z]{5}$/.test(code)) {
    // PostgREST surfaces its own connection failures as PGRST-prefixed codes.
    return code.startsWith('08') || code === '57014' || code === '53300';
  }

  const message = (err.message ?? '').toLowerCase();
  if (message.includes('failed to fetch') || message.includes('network') || message.includes('timeout')) {
    return true;
  }
  return true;
}
