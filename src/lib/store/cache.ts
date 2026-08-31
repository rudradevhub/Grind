/**
 * Local snapshot cache.
 *
 * The whole dataset for one user is small — a year of daily tracking is a few
 * hundred kilobytes of JSON — so it is written to localStorage as a single blob
 * and read back synchronously on boot. That is what makes the app paint real
 * data instantly on a cold start and keeps it usable with no connection, without
 * the ceremony of IndexedDB.
 *
 * The cache is a *convenience*, never a source of truth. It is namespaced per
 * user id and cleared on sign-out so a shared device cannot leak one account's
 * data into another's session.
 */

import { EMPTY_DATASET, type Dataset } from '@/lib/types';

const KEY = 'grind.cache.v1';
const VERSION = 1;

interface Envelope {
  version: number;
  savedAt: number;
  data: Dataset;
}

function keyFor(userId: string): string {
  return `${KEY}.${userId}`;
}

export function readCache(userId: string): { data: Dataset; savedAt: number } | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Envelope;
    if (parsed.version !== VERSION || !parsed.data) return null;
    // Merge onto EMPTY_DATASET so a cache written by an older build that lacked
    // a table rehydrates with an empty array rather than `undefined`.
    return { data: { ...EMPTY_DATASET, ...parsed.data }, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

export function writeCache(userId: string, data: Dataset): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const envelope: Envelope = { version: VERSION, savedAt: Date.now(), data };
    localStorage.setItem(keyFor(userId), JSON.stringify(envelope));
  } catch {
    // Over quota: drop the cache rather than leaving a half-written value that
    // would fail to parse on the next boot.
    try {
      localStorage.removeItem(keyFor(userId));
    } catch {
      /* ignore */
    }
  }
}

export function clearCache(userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(keyFor(userId));
  } catch {
    /* ignore */
  }
}

/** Removes every cached account. Used on sign-out and on account deletion. */
export function clearAllCaches(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(KEY) || k.startsWith('grind.outbox'))) doomed.push(k);
    }
    for (const k of doomed) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}
