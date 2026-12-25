/**
 * Earlier copies kept on this device, so a deletion or a bad merge can be
 * undone. They share the browser's storage with the live data, so they do not
 * protect against a lost phone or cleared browser data.
 */

import { toISODate } from '@/lib/domain/dates';
import type { Dataset } from '@/lib/types';
import { idb } from './device';
import { hasUserContent } from './sync';

export const KEEP = 7;
const PREFIX = 'snapshot:';

export interface Copy {
  key: string;
  at: number;
  data: Dataset;
}

const timeOf = (key: string) => Number(key.slice(PREFIX.length));

/** Which copies to drop: everything past the newest `KEEP`. */
export function surplus(keys: string[]): string[] {
  return [...keys].sort((a, b) => timeOf(b) - timeOf(a)).slice(KEEP);
}

export function takenOn(keys: string[], day: string): boolean {
  return keys.some((k) => toISODate(new Date(timeOf(k))) === day);
}

export const copyKey = (at: number) => `${PREFIX}${at}`;

async function copyKeys(): Promise<string[]> {
  const keys = await idb('readonly', (s) => s.getAllKeys());
  return keys.filter((k): k is string => typeof k === 'string' && k.startsWith(PREFIX));
}

// The copy being written, so a screen that opens meanwhile does not list without it.
let pending: Promise<void> = Promise.resolve();

/** At most one a day, unless something is about to replace the data. */
export function keepCopy(data: Dataset, { evenIfTakenToday = false } = {}): Promise<void> {
  pending = pending.then(() => write(data, evenIfTakenToday));
  return pending;
}

async function write(data: Dataset, evenIfTakenToday: boolean): Promise<void> {
  // An empty dataset must never push a good copy out.
  if (!hasUserContent(data)) return;
  try {
    const keys = await copyKeys();
    const now = Date.now();
    if (!evenIfTakenToday && takenOn(keys, toISODate(new Date(now)))) return;
    await idb('readwrite', (s) => s.put({ data }, copyKey(now)));
    for (const old of surplus([...keys, copyKey(now)])) await idb('readwrite', (s) => s.delete(old));
  } catch {
    /* no IndexedDB: the live data is still saved, just without history */
  }
}

/** Newest first. */
export async function listCopies(): Promise<Copy[]> {
  await pending;
  try {
    const keys = await copyKeys();
    const copies = await Promise.all(
      keys.map(async (key) => {
        const stored = (await idb('readonly', (s) => s.get(key))) as { data: Dataset };
        return { key, at: timeOf(key), data: stored.data };
      }),
    );
    return copies.sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}
