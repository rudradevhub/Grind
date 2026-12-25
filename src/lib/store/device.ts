/**
 * Where the data lives: on this device.
 *
 * IndexedDB holds one record containing the whole dataset, the upload queue and
 * anything the server refused. One record means one atomic write: a crash can
 * never leave the data and the queue disagreeing. localStorage is only a
 * fallback for the rare browser that refuses IndexedDB (some private modes).
 */

import { EMPTY_DATASET, type Dataset, type Profile } from '@/lib/types';
import type { Mutation } from './outbox';
import type { FailedWrite } from './sync';
import { newId } from './schema';

export interface DeviceMeta {
  /** Owner of locally-created rows before any account exists. */
  deviceId: string;
  /** The cloud account this device backs up to, or null for device-only. */
  accountId: string | null;
  accountEmail: string | null;
  lastBackupAt: string | null;
  lastSyncedAt: string | null;
  /**
   * Set when this data came from an older build's cache, which can hold rows the
   * server never received. The first sync uploads them before anything is replaced.
   */
  needsAdoption?: boolean;
}

export interface DeviceState {
  version: 2;
  data: Dataset;
  queue: Mutation[];
  failed: FailedWrite[];
  meta: DeviceMeta;
}

const DB_NAME = 'grind';
const STORE = 'state';
const KEY = 'device';
const FALLBACK_KEY = 'grind.state.v2';
const LEGACY_CACHE = 'grind.cache.v1.';
const LEGACY_OUTBOX = 'grind.outbox.v1.';
export const CHANNEL = 'grind-state';

export function freshProfile(deviceId: string): Profile {
  const now = new Date().toISOString();
  return {
    id: deviceId,
    display_name: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    theme: 'system',
    week_starts_on: 1,
    show_daily_score: true,
    reduce_motion: false,
    onboarded_at: null,
    vacation_until: null,
    created_at: now,
    updated_at: now,
  };
}

export function freshState(): DeviceState {
  const deviceId = newId();
  return {
    version: 2,
    data: { ...EMPTY_DATASET, profile: freshProfile(deviceId) },
    queue: [],
    failed: [],
    meta: { deviceId, accountId: null, accountEmail: null, lastBackupAt: null, lastSyncedAt: null },
  };
}

/** Fills in anything a state written by an older build is missing. */
export function normalizeState(raw: Partial<DeviceState> | null | undefined): DeviceState | null {
  if (!raw || typeof raw !== 'object' || !raw.data) return null;
  const base = freshState();
  const data: Dataset = { ...EMPTY_DATASET, ...raw.data };
  const meta = { ...base.meta, ...(raw.meta ?? {}) };
  if (!data.profile) data.profile = freshProfile(meta.deviceId);
  return {
    version: 2,
    data,
    queue: Array.isArray(raw.queue) ? raw.queue : [],
    failed: Array.isArray(raw.failed) ? raw.failed : [],
    meta,
  };
}

/**
 * Recovers data left by the previous version of the app, which cached each
 * account in localStorage. Those caches are often the only surviving copy, so
 * they are copied (not removed) and become this device's data.
 */
export function readLegacyState(storage: Storage): DeviceState | null {
  let best: { userId: string; savedAt: number; data: Dataset } | null = null;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(LEGACY_CACHE)) continue;
    try {
      const parsed = JSON.parse(storage.getItem(key) ?? '') as { savedAt?: number; data?: Dataset };
      if (parsed.data && (!best || (parsed.savedAt ?? 0) > best.savedAt)) {
        best = { userId: key.slice(LEGACY_CACHE.length), savedAt: parsed.savedAt ?? 0, data: parsed.data };
      }
    } catch {
      /* a corrupt cache is simply skipped */
    }
  }
  if (!best) return null;

  let queue: Mutation[] = [];
  try {
    const parsed = JSON.parse(storage.getItem(LEGACY_OUTBOX + best.userId) ?? '[]');
    if (Array.isArray(parsed)) queue = parsed as Mutation[];
  } catch {
    /* ignore */
  }

  return normalizeState({
    data: best.data,
    queue,
    meta: { deviceId: best.userId, accountId: best.userId, accountEmail: null, lastBackupAt: null, lastSyncedAt: null, needsAdoption: true },
  });
}

// ---------------------------------------------------------------------------
// IndexedDB
// ---------------------------------------------------------------------------

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export function idb<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode, { durability: 'strict' });
        const request = run(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export async function loadState(): Promise<DeviceState> {
  // A screen that just unmounted may still be saving; read after it lands.
  await writing;
  try {
    const stored = normalizeState((await idb('readonly', (s) => s.get(KEY))) as DeviceState | undefined);
    if (stored) return stored;
  } catch {
    /* fall through to the fallback copy */
  }
  try {
    const fallback = normalizeState(JSON.parse(localStorage.getItem(FALLBACK_KEY) ?? 'null'));
    if (fallback) return fallback;
    const legacy = readLegacyState(localStorage);
    if (legacy) return legacy;
  } catch {
    /* storage unavailable */
  }
  return freshState();
}

let pending: DeviceState | null = null;
let writing: Promise<void> | null = null;

async function write(state: DeviceState): Promise<void> {
  try {
    await idb('readwrite', (s) => s.put(state, KEY));
  } catch {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
  }
}

/**
 * Persists the latest state. Bursts of taps collapse into as few writes as
 * possible, and the last one always lands.
 */
export function saveState(state: DeviceState, onError?: () => void): Promise<void> {
  pending = state;
  writing ??= (async () => {
    while (pending) {
      const next = pending;
      pending = null;
      try {
        await write(next);
      } catch {
        onError?.();
      }
    }
    writing = null;
  })();
  return writing;
}

/** Removes every trace of Grind data from this device. */
export async function eraseState(): Promise<void> {
  pending = null;
  await writing;
  try {
    // Clears the earlier copies and the chosen backup file along with the data.
    await idb('readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key === FALLBACK_KEY || key.startsWith('grind.cache.') || key.startsWith('grind.outbox.') ||
        key.startsWith('grind.timer') || key.startsWith('grind.notified'))) doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Storage durability
// ---------------------------------------------------------------------------

/**
 * Asks the browser not to evict this data when space runs low. Browsers grant it
 * freely to installed apps and may refuse otherwise.
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}
