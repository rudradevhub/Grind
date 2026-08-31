'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/client';
import { EMPTY_DATASET, SYNC_TABLES, type Dataset, type Profile, type SyncTable } from '@/lib/types';
import { addDays, todayISO } from '@/lib/domain/dates';
import { applyDelete, applyProfile, applyUpsert, applyUpsertMany } from './apply';
import { clearAllCaches, readCache, writeCache } from './cache';
import { coalesce, isRetryable, loadOutbox, saveOutbox, type Mutation } from './outbox';
import { TABLE_SPECS, conflictTarget, forWrite, naturalKey, newId, type Row } from './schema';

/**
 * How much history is loaded on boot.
 *
 * Deliberately bounded. Pulling a user's entire history would grow the first
 * paint forever; 400 days covers every window the app displays (year calendar,
 * monthly analytics, streaks) with a payload that stays in the low hundreds of
 * kilobytes. Streak scanning is capped to match, so the two can never disagree.
 */
export const HISTORY_DAYS = 400;

/** Tables whose rows are dated and therefore windowed on load. */
const DATED_TABLES: Partial<Record<SyncTable, string>> = {
  habit_entries: 'date',
  water_entries: 'date',
  journal_entries: 'date',
  gratitude_entries: 'date',
  focus_sessions: 'date',
  reading_sessions: 'date',
};

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

export interface StoreApi {
  data: Dataset;
  userId: string | null;
  email: string | null;
  /** True until the first payload (cached or fetched) is available. */
  loading: boolean;
  /** Set when the initial load failed and there was no cache to fall back on. */
  loadError: string | null;
  sync: SyncState;
  /** Number of writes waiting to reach the server. */
  pending: number;
  online: boolean;
  refresh: () => Promise<void>;
  upsert: (table: SyncTable, row: Row) => void;
  upsertMany: (table: SyncTable, rows: Row[]) => void;
  remove: (table: SyncTable, id: string) => void;
  updateProfile: (patch: Partial<Profile>) => void;
  signOut: () => Promise<void>;
  onWriteError: (handler: (message: string) => void) => () => void;
}

const StoreContext = createContext<StoreApi | null>(null);

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <DataProvider>');
  return ctx;
}

/** The dataset alone — the common case, and it avoids re-render churn. */
export function useData(): Dataset {
  return useStore().data;
}

export function DataProvider({
  children,
  userId,
  email,
}: {
  children: ReactNode;
  userId: string;
  email: string | null;
}) {
  const supabase = useMemo(() => getSupabase(), []);
  const [data, setData] = useState<Dataset>(EMPTY_DATASET);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncState>('idle');
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);

  // Mutable mirrors so the flush loop never closes over stale React state.
  const queueRef = useRef<Mutation[]>([]);
  const dataRef = useRef<Dataset>(EMPTY_DATASET);
  const flushingRef = useRef(false);
  const inFlightIds = useRef<Set<string>>(new Set());
  const errorHandlers = useRef<Set<(m: string) => void>>(new Set());

  const setDataBoth = useCallback(
    (updater: (prev: Dataset) => Dataset) => {
      setData((prev) => {
        const next = updater(prev);
        dataRef.current = next;
        return next;
      });
    },
    [],
  );

  const reportWriteError = useCallback((message: string) => {
    for (const handler of errorHandlers.current) handler(message);
  }, []);

  const onWriteError = useCallback((handler: (message: string) => void) => {
    errorHandlers.current.add(handler);
    return () => {
      errorHandlers.current.delete(handler);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Initial load: cache first (instant paint), then the network.
  // ---------------------------------------------------------------------------
  const fetchAll = useCallback(
    async (client: SupabaseClient): Promise<Dataset> => {
      const since = addDays(todayISO(), -HISTORY_DAYS);

      const [profileResult, ...tableResults] = await Promise.all([
        client.from('profiles').select('*').eq('id', userId).maybeSingle(),
        ...SYNC_TABLES.map((table) => {
          const dateColumn = DATED_TABLES[table];
          const query = client.from(table).select('*').eq('user_id', userId);
          return dateColumn ? query.gte(dateColumn, since) : query;
        }),
      ]);

      if (profileResult.error) throw profileResult.error;

      let next: Dataset = { ...EMPTY_DATASET, profile: (profileResult.data as Profile | null) ?? null };
      SYNC_TABLES.forEach((table, i) => {
        const result = tableResults[i];
        if (!result) return;
        if (result.error) throw result.error;
        next = { ...next, [TABLE_SPECS[table].key]: (result.data ?? []) as unknown[] } as Dataset;
      });
      return next;
    },
    [userId],
  );

  const refresh = useCallback(async () => {
    try {
      setSync('syncing');
      const fresh = await fetchAll(supabase);
      // Replay anything still queued on top of the server truth so an offline
      // edit is not visually undone by a refresh that has not yet included it.
      let merged = fresh;
      for (const mutation of queueRef.current) {
        if (mutation.op === 'upsert') merged = applyUpsert(merged, mutation.table, mutation.row);
        else if (mutation.op === 'delete') merged = applyDelete(merged, mutation.table, mutation.rowId);
        else merged = applyProfile(merged, mutation.patch as Partial<Profile>);
      }
      setDataBoth(() => merged);
      writeCache(userId, merged);
      setLoadError(null);
      setSync('idle');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not reach the server.';
      setSync(navigator.onLine === false ? 'offline' : 'error');
      // Only a hard failure with nothing cached is fatal to the screen.
      if (dataRef.current === EMPTY_DATASET) setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [fetchAll, setDataBoth, supabase, userId]);

  useEffect(() => {
    queueRef.current = loadOutbox(userId);
    setPending(queueRef.current.length);

    const cached = readCache(userId);
    if (cached) {
      setDataBoth(() => cached.data);
      setLoading(false);
    }
    void refresh();
    // `refresh` is stable for a given userId.
  }, [refresh, setDataBoth, userId]);

  // ---------------------------------------------------------------------------
  // Outbox
  // ---------------------------------------------------------------------------
  const persistQueue = useCallback(() => {
    saveOutbox(userId, queueRef.current);
    setPending(queueRef.current.length);
  }, [userId]);

  const flush = useCallback(async () => {
    if (flushingRef.current) return;
    if (queueRef.current.length === 0) {
      setSync((s) => (s === 'syncing' ? 'idle' : s));
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSync('offline');
      return;
    }

    flushingRef.current = true;
    setSync('syncing');

    try {
      queueRef.current = coalesce(queueRef.current);
      persistQueue();

      while (queueRef.current.length > 0) {
        const mutation = queueRef.current[0] as Mutation;
        inFlightIds.current.add(mutation.id);

        try {
          await send(supabase, mutation, userId, (table, rows) => {
            // Reconcile with what the server actually stored — its ids and
            // server-side defaults win over the optimistic guess.
            setDataBoth((prev) => applyUpsertMany(prev, table, rows));
          });
          queueRef.current = queueRef.current.slice(1);
          persistQueue();
        } catch (error) {
          if (isRetryable(error)) {
            // Leave it at the head of the queue and try again later.
            setSync(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
            return;
          }
          // Permanent failure: drop it so it cannot wedge everything behind it,
          // tell the user, and resynchronise from the server.
          queueRef.current = queueRef.current.slice(1);
          persistQueue();
          const message = error instanceof Error ? error.message : 'A change could not be saved.';
          reportWriteError(message);
          void refresh();
        } finally {
          inFlightIds.current.delete(mutation.id);
        }
      }

      writeCache(userId, dataRef.current);
      setSync('idle');
    } finally {
      flushingRef.current = false;
    }
  }, [persistQueue, refresh, reportWriteError, setDataBoth, supabase, userId]);

  const enqueue = useCallback(
    (mutation: Mutation) => {
      queueRef.current = [...queueRef.current, mutation];
      persistQueue();
      writeCache(userId, dataRef.current);
      void flush();
    },
    [flush, persistQueue, userId],
  );

  // ---------------------------------------------------------------------------
  // Public mutation API — every call applies locally first, then queues.
  // ---------------------------------------------------------------------------
  const upsert = useCallback(
    (table: SyncTable, row: Row) => {
      /**
       * Timestamps are stamped locally even though Postgres owns them.
       *
       * They are stripped again by forWrite() before the row is sent, so the
       * database still decides the real values. But the row lives in local state
       * from the instant it is created, and code that reads it — streak scanning
       * from created_at, task ordering by created_at — must not be handed
       * `undefined`. Leaving them unset crashed the dashboard the moment
       * onboarding created its first habit.
       */
      const now = new Date().toISOString();
      const spec = TABLE_SPECS[table];
      const complete = { ...row, user_id: userId } as Row;
      for (const column of spec.serverOwned) {
        if (complete[column] === undefined || complete[column] === null) {
          complete[column] = now;
        }
      }

      setDataBoth((prev) => applyUpsert(prev, table, complete));
      enqueue({ id: newId(), at: Date.now(), op: 'upsert', table, row: complete });
    },
    [enqueue, setDataBoth, userId],
  );

  const upsertMany = useCallback(
    (table: SyncTable, rows: Row[]) => {
      for (const row of rows) upsert(table, row);
    },
    [upsert],
  );

  const remove = useCallback(
    (table: SyncTable, id: string) => {
      setDataBoth((prev) => applyDelete(prev, table, id));
      enqueue({ id: newId(), at: Date.now(), op: 'delete', table, rowId: id });
    },
    [enqueue, setDataBoth],
  );

  const updateProfile = useCallback(
    (patch: Partial<Profile>) => {
      setDataBoth((prev) => applyProfile(prev, patch));
      enqueue({ id: newId(), at: Date.now(), op: 'profile', patch: patch as Record<string, unknown> });
    },
    [enqueue, setDataBoth],
  );

  // ---------------------------------------------------------------------------
  // Connectivity
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const update = () => {
      const next = navigator.onLine;
      setOnline(next);
      if (next) {
        void flush();
        void refresh();
      } else {
        setSync('offline');
      }
    };
    setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [flush, refresh]);

  // Returning to the tab is the moment a stale dashboard is most obvious, and
  // it is also when a phone that slept through a flush needs to catch up.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void flush();
      void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [flush, refresh]);

  // A slow retry for writes stranded by a connection that came back without
  // firing an `online` event (common on mobile).
  useEffect(() => {
    const timer = setInterval(() => {
      if (queueRef.current.length > 0) void flush();
    }, 20_000);
    return () => clearInterval(timer);
  }, [flush]);

  // ---------------------------------------------------------------------------
  // Realtime — the other half of cross-device sync.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let channel: RealtimeChannel | null = null;

    channel = supabase.channel(`grind:${userId}`);

    for (const table of SYNC_TABLES) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string } | null)?.id;
            if (id) setDataBoth((prev) => applyDelete(prev, table, id));
            return;
          }
          const row = payload.new as Row | null;
          if (!row?.id) return;
          // Do not let an echo of our own write overwrite a newer local edit
          // that is still queued behind it.
          const key = naturalKey(table, row);
          const shadowed = queueRef.current.some(
            (m) =>
              m.op === 'upsert' && m.table === table && (m.row.id === row.id || naturalKey(table, m.row) === key),
          );
          if (shadowed) return;
          setDataBoth((prev) => applyUpsert(prev, table, row));
        },
      );
    }

    channel = channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` },
      (payload) => {
        const row = payload.new as Profile | null;
        if (!row) return;
        if (queueRef.current.some((m) => m.op === 'profile')) return;
        setDataBoth((prev) => ({ ...prev, profile: row }));
      },
    );

    channel.subscribe();

    return () => {
      if (channel) void supabase.removeChannel(channel);
    };
  }, [setDataBoth, supabase, userId]);

  // Persist the cache on the way out so a hard close loses nothing.
  useEffect(() => {
    const save = () => writeCache(userId, dataRef.current);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [userId]);

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } finally {
      // Clear last: a shared laptop must not keep one account's data readable
      // to whoever signs in next.
      clearAllCaches();
      window.location.assign('/login');
    }
  }, [supabase]);

  const api = useMemo<StoreApi>(
    () => ({
      data,
      userId,
      email,
      loading,
      loadError,
      sync,
      pending,
      online,
      refresh,
      upsert,
      upsertMany,
      remove,
      updateProfile,
      signOut,
      onWriteError,
    }),
    [
      data, userId, email, loading, loadError, sync, pending, online,
      refresh, upsert, upsertMany, remove, updateProfile, signOut, onWriteError,
    ],
  );

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

/** Performs one mutation against Supabase. */
async function send(
  supabase: SupabaseClient,
  mutation: Mutation,
  userId: string,
  reconcile: (table: SyncTable, rows: Row[]) => void,
): Promise<void> {
  if (mutation.op === 'profile') {
    const { error } = await supabase.from('profiles').update(mutation.patch).eq('id', userId);
    if (error) throw error;
    return;
  }

  if (mutation.op === 'delete') {
    const { error } = await supabase.from(mutation.table).delete().eq('id', mutation.rowId);
    if (error) throw error;
    return;
  }

  const target = conflictTarget(mutation.table);
  const payload = forWrite(mutation.table, mutation.row);
  const { data, error } = await supabase
    .from(mutation.table)
    .upsert(payload, target ? { onConflict: target } : undefined)
    .select();

  if (error) throw error;
  if (data && data.length > 0) reconcile(mutation.table, data as Row[]);
}
