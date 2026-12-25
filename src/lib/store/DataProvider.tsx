'use client';

/**
 * The store: device first, cloud optional.
 *
 * Every change is applied in memory and saved to this device immediately. If the
 * device backs up to an account, the change is also queued and uploaded when
 * possible. Three rules keep that honest:
 *
 *   1. Nothing is ever uploaded without a live session. An expired session means
 *      "wait", never "send it anonymously and let the server refuse it".
 *   2. A change the server refuses is set aside and shown to the user, never
 *      deleted.
 *   3. A download from the server is always merged with whatever this device has
 *      not uploaded yet.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { SYNC_TABLES, type Dataset, type Profile, type SyncTable } from '@/lib/types';
import { applyDelete, applyUpsert } from './apply';
import { coalesce, type Mutation } from './outbox';
import { keepCopy } from './history';
import {
  describeError,
  emptyDataset,
  hasUserContent,
  isRetryableError,
  nextBatch,
  planAdoption,
  planMerge,
  replay,
  rowsOf,
  type FailedWrite,
} from './sync';
import {
  CHANNEL,
  eraseState,
  loadState,
  requestPersistence,
  saveState,
  type DeviceState,
} from './device';
import { TABLE_SPECS, conflictTarget, forWrite, naturalKey, newId, type Row } from './schema';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';

/**
 * off        — device only, no account
 * on         — signed in and backing up
 * signed_out — has an account, but no session right now; changes are queued
 */
export type CloudStatus = 'off' | 'on' | 'signed_out';

export interface StoreApi {
  data: Dataset;
  userId: string;
  email: string | null;
  loading: boolean;
  cloud: CloudStatus;
  configured: boolean;
  sync: SyncState;
  syncError: string | null;
  pending: number;
  failed: FailedWrite[];
  online: boolean;
  persisted: boolean | null;
  lastBackupAt: string | null;
  lastSyncedAt: string | null;
  /** Set when a different account signs in on a device that holds other data. */
  conflict: { email: string | null } | null;
  resolveConflict: (choice: 'merge' | 'replace') => Promise<void>;
  refresh: () => Promise<void>;
  retryFailed: () => void;
  upsert: (table: SyncTable, row: Row) => void;
  upsertMany: (table: SyncTable, rows: Row[]) => void;
  remove: (table: SyncTable, id: string) => void;
  updateProfile: (patch: Partial<Profile>) => void;
  restore: (incoming: Dataset) => number;
  markBackedUp: () => void;
  signOut: () => Promise<void>;
  eraseDevice: () => Promise<void>;
  onWriteError: (handler: (message: string) => void) => () => void;
}

const StoreContext = createContext<StoreApi | null>(null);

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside <DataProvider>');
  return ctx;
}

export function useData(): Dataset {
  return useStore().data;
}

interface Account {
  id: string;
  email: string | null;
}

const PAGE = 1000;

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [sync, setSync] = useState<SyncState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [conflict, setConflict] = useState<Account | null>(null);
  const [restoring, setRestoring] = useState(false);

  const stateRef = useRef<DeviceState | null>(null);
  const accountRef = useRef<Account | null>(null);
  const flushingRef = useRef(false);
  const refreshingRef = useRef(false);
  const linkingRef = useRef(false);
  const erasedRef = useRef(false);
  /** Writes made while a download is in flight, replayed on top of it. */
  const journalRef = useRef<Mutation[] | null>(null);
  /** Uploads that finished while a download was in flight and may be missing from it. */
  const sentRef = useRef<Mutation[] | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const errorHandlers = useRef<Set<(m: string) => void>>(new Set());

  const supabase = useMemo<SupabaseClient | null>(
    // Never during static prerendering, which has no cookies to read.
    () => (isSupabaseConfigured && typeof window !== 'undefined' ? getSupabase() : null),
    [],
  );

  const report = useCallback((message: string) => {
    for (const handler of errorHandlers.current) handler(message);
  }, []);

  const onWriteError = useCallback((handler: (m: string) => void) => {
    errorHandlers.current.add(handler);
    return () => {
      errorHandlers.current.delete(handler);
    };
  }, []);

  /** The only way state changes: update memory, then persist. */
  const commit = useCallback(
    (update: (s: DeviceState) => DeviceState) => {
      const current = stateRef.current;
      if (!current || erasedRef.current) return;
      const next = update(current);
      stateRef.current = next;
      setState(next);
      void saveState(next, () => report('This device could not save. Free up some storage.')).then(() =>
        channelRef.current?.postMessage('changed'),
      );
    },
    [report],
  );

  /** The session to sync with, or null if syncing is not currently possible. */
  const liveAccount = useCallback((): Account | null => {
    const acc = accountRef.current;
    return acc && stateRef.current?.meta.accountId === acc.id ? acc : null;
  }, []);

  const fail = useCallback((error: unknown) => {
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    setSync(offline ? 'offline' : 'error');
    setSyncError(offline ? null : describeError(error));
  }, []);

  // ---------------------------------------------------------------------------
  // Upload
  // ---------------------------------------------------------------------------
  const flush = useCallback(async () => {
    const acc = liveAccount();
    if (!supabase || !acc || flushingRef.current) return;
    if (!navigator.onLine) {
      setSync('offline');
      return;
    }
    flushingRef.current = true;
    let rejected = 0;
    try {
      // Without a session supabase-js falls back to the anon key; never do that.
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id !== acc.id) return;

      let oneByOne = false;
      while (liveAccount()) {
        commit((s) => (s.queue.length > 1 ? { ...s, queue: coalesce(s.queue) } : s));
        const queue = stateRef.current?.queue ?? [];
        if (queue.length === 0) break;
        const batch = oneByOne ? queue.slice(0, 1) : nextBatch(queue);
        const ids = new Set(batch.map((m) => m.id));
        setSync('syncing');
        try {
          const stored = await send(supabase, batch, acc.id);
          sentRef.current?.push(...batch);
          commit((s) => {
            const rest = s.queue.filter((m) => !ids.has(m.id));
            let data = s.data;
            // Adopt the server's copy unless a newer local edit is waiting.
            const first = batch[0];
            if (first?.op === 'upsert') {
              for (const row of stored) {
                const key = naturalKey(first.table, row);
                const shadowed = rest.some(
                  (m) => m.op === 'upsert' && m.table === first.table && naturalKey(m.table, m.row) === key,
                );
                if (!shadowed) data = applyUpsert(data, first.table, row);
              }
            }
            return { ...s, data, queue: rest, meta: { ...s.meta, lastSyncedAt: new Date().toISOString() } };
          });
        } catch (error) {
          if (isRetryableError(error)) {
            fail(error);
            return;
          }
          if (batch.length > 1) {
            oneByOne = true;
            continue;
          }
          rejected += 1;
          commit((s) => ({
            ...s,
            queue: s.queue.filter((m) => !ids.has(m.id)),
            failed: [
              ...s.failed,
              { mutation: batch[0] as Mutation, message: describeError(error), at: Date.now() },
            ],
          }));
        }
      }
      setSync('idle');
      setSyncError(null);
    } catch (error) {
      fail(error);
    } finally {
      flushingRef.current = false;
      if (rejected > 0) {
        report(
          `${rejected} change${rejected === 1 ? '' : 's'} could not be backed up. ` +
            'It is safe on this device — see Settings.',
        );
      }
    }
  }, [commit, fail, liveAccount, report, supabase]);

  // ---------------------------------------------------------------------------
  // Download
  // ---------------------------------------------------------------------------
  const refresh = useCallback(async () => {
    const acc = liveAccount();
    if (!supabase || !acc || refreshingRef.current) return;
    refreshingRef.current = true;
    try {
      // Data from an older build is compared with the server before anything moves.
      if (!stateRef.current?.meta.needsAdoption) await flush();
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id !== acc.id) return;
      journalRef.current = [];
      sentRef.current = [];
      const remote = await fetchRemote(supabase, acc.id);
      const journal = journalRef.current ?? [];
      const sent = sentRef.current ?? [];
      const adopting = Boolean(stateRef.current?.meta.needsAdoption);
      commit((s) => {
        const adopted: Mutation[] = [];
        if (s.meta.needsAdoption) {
          adopted.push(...asUploads(planAdoption(s.data, remote), acc.id));
          if (s.data.profile?.onboarded_at && !remote.profile?.onboarded_at) {
            adopted.push(profileUpload(s.data.profile));
          }
        }
        const queue = [...adopted, ...s.queue];
        const merged = replay({ ...remote, profile: remote.profile ?? s.data.profile }, [
          ...s.failed.map((f) => f.mutation),
          ...sent,
          ...queue,
          ...journal,
        ]);
        return {
          ...s,
          data: merged,
          queue,
          meta: { ...s.meta, needsAdoption: false, lastSyncedAt: new Date().toISOString() },
        };
      });
      if (adopting) await flush();
      if ((stateRef.current?.queue.length ?? 0) === 0) {
        setSync('idle');
        setSyncError(null);
      }
    } catch (error) {
      fail(error);
    } finally {
      journalRef.current = null;
      sentRef.current = null;
      refreshingRef.current = false;
    }
  }, [commit, fail, flush, liveAccount, supabase]);

  // ---------------------------------------------------------------------------
  // Linking a device to an account
  // ---------------------------------------------------------------------------
  const link = useCallback(
    async (acc: Account, choice: 'merge' | 'replace') => {
      if (!supabase || linkingRef.current) return;
      linkingRef.current = true;
      setSync('syncing');
      try {
        const remote = await fetchRemote(supabase, acc.id);
        const before = stateRef.current?.data;
        if (before) await keepCopy(before, { evenIfTakenToday: true });
        commit((s) => {
          const local = s.data;
          const uploads = choice === 'merge' ? asUploads(planMerge(local, remote), acc.id) : [];
          const mine = local.profile;
          if (choice === 'merge' && mine?.onboarded_at && !remote.profile?.onboarded_at) {
            uploads.push(profileUpload(mine));
          }
          const profile = remote.profile ?? (mine ? { ...mine, id: acc.id } : null);
          return {
            ...s,
            data: replay({ ...remote, profile }, uploads),
            queue: uploads,
            failed: [],
            meta: { ...s.meta, accountId: acc.id, accountEmail: acc.email, needsAdoption: false },
          };
        });
        setConflict(null);
        await flush();
        setSync((current) => (current === 'syncing' ? 'idle' : current));
      } catch (error) {
        fail(error);
      } finally {
        linkingRef.current = false;
      }
    },
    [commit, fail, flush, supabase],
  );

  const onAccount = useCallback(
    async (next: Account | null) => {
      accountRef.current = next;
      setAccount(next);
      const current = stateRef.current;
      if (!next || !current) {
        setConflict(null);
        setRestoring(false);
        return;
      }
      const linked = current.meta.accountId;
      if (linked === next.id) {
        commit((s) => ({ ...s, meta: { ...s.meta, accountEmail: next.email } }));
        await refresh();
      } else if (linked === null || !hasUserContent(current.data)) {
        await link(next, 'merge');
      } else {
        setConflict(next);
      }
      setRestoring(false);
    },
    [commit, link, refresh],
  );

  // ---------------------------------------------------------------------------
  // Boot: load from the device first; the network is never in the way.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await loadState();
      if (cancelled) return;
      stateRef.current = loaded;
      void keepCopy(loaded.data);
      // A signed-in browser on an empty device is restoring, not onboarding.
      if (
        supabase &&
        !loaded.data.profile?.onboarded_at &&
        !hasUserContent(loaded.data) &&
        document.cookie.includes('sb-')
      ) {
        setRestoring(true);
        setTimeout(() => setRestoring(false), 8000);
      }
      setState(loaded);
      void saveState(loaded);
      setOnline(navigator.onLine);
      setPersisted(await requestPersistence());
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const ready = state !== null;

  useEffect(() => {
    if (!supabase || !ready) return;
    let healed = false;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Calling back into the auth client from here deadlocks it; defer.
      setTimeout(() => {
        const user = session?.user;
        if (user) {
          if (accountRef.current?.id === user.id && event !== 'USER_UPDATED') return;
          void onAccount({ id: user.id, email: user.email ?? null });
          return;
        }
        void onAccount(null);
        // Older builds stored the session in cookies the page could not read.
        if (!healed && event === 'INITIAL_SESSION') {
          healed = true;
          void healSession().then(async (count) => {
            if (!count) return;
            const { data: again } = await supabase.auth.getSession();
            const u = again.session?.user;
            if (u) void onAccount({ id: u.id, email: u.email ?? null });
          });
        }
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [onAccount, ready, supabase]);

  // Keep several open tabs in step.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    channel.onmessage = () => {
      void loadState().then((next) => {
        stateRef.current = next;
        setState(next);
      });
    };
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, []);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void refresh();
      else setSync('offline');
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      // An app left open for days still gets its daily copy, before any download.
      const data = stateRef.current?.data;
      void (data ? keepCopy(data) : Promise.resolve()).then(refresh);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(() => {
      if ((stateRef.current?.queue.length ?? 0) > 0) void flush();
    }, 20_000);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, [flush, refresh]);

  // Live updates from the user's other devices.
  const liveId = account && state?.meta.accountId === account.id ? account.id : null;
  useEffect(() => {
    if (!supabase || !liveId) return;
    let channel: RealtimeChannel = supabase.channel(`grind:${liveId}`);
    for (const table of SYNC_TABLES) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `user_id=eq.${liveId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string } | null)?.id;
            if (id) commit((s) => ({ ...s, data: applyDelete(s.data, table, id) }));
            return;
          }
          const row = payload.new as Row | null;
          if (!row?.id) return;
          commit((s) => {
            const key = naturalKey(table, row);
            const shadowed = s.queue.some(
              (m) => m.op === 'upsert' && m.table === table && (m.row.id === row.id || naturalKey(table, m.row) === key),
            );
            return shadowed ? s : { ...s, data: applyUpsert(s.data, table, row) };
          });
        },
      );
    }
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [commit, liveId, supabase]);

  // ---------------------------------------------------------------------------
  // Mutations
  // ---------------------------------------------------------------------------
  const apply = useCallback(
    (mutations: Mutation[]) => {
      if (mutations.length === 0) return;
      journalRef.current?.push(...mutations);
      commit((s) => {
        let queue = s.queue;
        for (const m of mutations) {
          if (m.op === 'delete') {
            // Queued rows that pointed at a deleted parent can never upload.
            queue = queue.filter(
              (q) =>
                !(q.op === 'upsert' &&
                  ['habit_id', 'task_id', 'goal_id', 'parent_id'].some((c) => q.row[c] === m.rowId)),
            );
          }
          if (s.meta.accountId) queue = [...queue, m];
        }
        return { ...s, data: replay(s.data, mutations), queue };
      });
      void flush();
    },
    [commit, flush],
  );

  const toUpsert = useCallback((table: SyncTable, row: Row): Mutation => {
    const current = stateRef.current as DeviceState;
    const now = new Date().toISOString();
    const existing = rowsOf(current.data, table).find((r) => r.id === row.id);
    const complete: Row = { ...row, user_id: current.meta.accountId ?? current.meta.deviceId };
    complete['created_at'] ??= existing?.['created_at'] ?? now;
    if (TABLE_SPECS[table].serverOwned.includes('updated_at')) complete['updated_at'] = now;
    return { id: newId(), at: Date.now(), op: 'upsert', table, row: complete };
  }, []);

  const upsert = useCallback(
    (table: SyncTable, row: Row) => apply([toUpsert(table, row)]),
    [apply, toUpsert],
  );

  const upsertMany = useCallback(
    (table: SyncTable, rows: Row[]) => apply(rows.map((row) => toUpsert(table, row))),
    [apply, toUpsert],
  );

  const remove = useCallback(
    (table: SyncTable, id: string) => apply([{ id: newId(), at: Date.now(), op: 'delete', table, rowId: id }]),
    [apply],
  );

  const updateProfile = useCallback(
    (patch: Partial<Profile>) =>
      apply([{ id: newId(), at: Date.now(), op: 'profile', patch: patch as Record<string, unknown> }]),
    [apply],
  );

  const restore = useCallback(
    (incoming: Dataset): number => {
      const current = stateRef.current;
      if (!current) return 0;
      const owner = current.meta.accountId ?? current.meta.deviceId;
      const mutations = asUploads(planMerge(incoming, current.data), owner);
      const added = mutations.length;
      if (incoming.profile?.onboarded_at && !current.data.profile?.onboarded_at) {
        mutations.push(profileUpload(incoming.profile));
      }
      apply(mutations);
      return added;
    },
    [apply],
  );

  const retryFailed = useCallback(() => {
    commit((s) => ({ ...s, queue: [...s.queue, ...s.failed.map((f) => f.mutation)], failed: [] }));
    void flush();
  }, [commit, flush]);

  const markBackedUp = useCallback(() => {
    commit((s) => ({ ...s, meta: { ...s.meta, lastBackupAt: new Date().toISOString() } }));
  }, [commit]);

  const resolveConflict = useCallback(
    async (choice: 'merge' | 'replace') => {
      if (conflict) await link(conflict, choice);
    },
    [conflict, link],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut({ scope: 'local' });
    accountRef.current = null;
    setAccount(null);
    setConflict(null);
    setSync('idle');
    setSyncError(null);
  }, [supabase]);

  const eraseDevice = useCallback(async () => {
    erasedRef.current = true;
    try {
      await supabase?.auth.signOut({ scope: 'local' });
    } finally {
      await eraseState();
      window.location.assign('/onboarding');
    }
  }, [supabase]);

  const cloud: CloudStatus = !state?.meta.accountId ? 'off' : liveId ? 'on' : 'signed_out';

  const api = useMemo<StoreApi | null>(() => {
    if (!state) return null;
    return {
      data: state.data,
      userId: state.meta.accountId ?? state.meta.deviceId,
      email: account?.email ?? state.meta.accountEmail,
      loading: false,
      cloud,
      configured: isSupabaseConfigured,
      sync,
      syncError,
      pending: state.queue.length,
      failed: state.failed,
      online,
      persisted,
      lastBackupAt: state.meta.lastBackupAt,
      lastSyncedAt: state.meta.lastSyncedAt,
      conflict: conflict ? { email: conflict.email } : null,
      resolveConflict,
      refresh,
      retryFailed,
      upsert,
      upsertMany,
      remove,
      updateProfile,
      restore,
      markBackedUp,
      signOut,
      eraseDevice,
      onWriteError,
    };
  }, [
    state, account, cloud, sync, syncError, online, persisted, conflict, resolveConflict, refresh,
    retryFailed, upsert, upsertMany, remove, updateProfile, restore, markBackedUp, signOut,
    eraseDevice, onWriteError,
  ]);

  if (!api || restoring) return <Splash label={restoring ? 'Restoring your data…' : null} />;

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

function Splash({ label }: { label: string | null }) {
  return (
    <div className="min-h-[100dvh] grid place-items-center px-6" aria-busy>
      <div className="flex flex-col items-center gap-3">
        <div className="size-9 rounded-full border-[3px] border-line-strong border-t-ink animate-spin" />
        <p className="text-[13px] text-ink-3">{label ?? 'Opening your day…'}</p>
      </div>
    </div>
  );
}

/** The profile fields that are the user's choices (not server bookkeeping). */
function asUploads(plan: { table: SyncTable; row: Row }[], owner: string): Mutation[] {
  return plan.map(({ table, row }) => ({
    id: newId(),
    at: Date.now(),
    op: 'upsert',
    table,
    row: { ...row, user_id: owner },
  }));
}

function profileUpload(profile: Profile): Mutation {
  return { id: newId(), at: Date.now(), op: 'profile', patch: profileSettings(profile) };
}

function profileSettings(p: Profile): Record<string, unknown> {
  const { display_name, theme, week_starts_on, show_daily_score, reduce_motion, onboarded_at, vacation_until, timezone } = p;
  return { display_name, theme, week_starts_on, show_daily_score, reduce_motion, onboarded_at, vacation_until, timezone };
}

/** Re-issues auth cookies an older build marked httpOnly. Returns how many. */
async function healSession(): Promise<number> {
  try {
    const res = await fetch('/auth/heal', { method: 'POST' });
    if (!res.ok) return 0;
    const body = (await res.json()) as { healed?: number };
    return body.healed ?? 0;
  } catch {
    return 0;
  }
}

/** Every row the account has, paged past Supabase's 1000-row cap. */
async function fetchRemote(supabase: SupabaseClient, accountId: string): Promise<Dataset> {
  const profile = await supabase.from('profiles').select('*').eq('id', accountId).maybeSingle();
  if (profile.error) throw profile.error;

  let data: Dataset = { ...emptyDataset(), profile: (profile.data as Profile | null) ?? null };
  await Promise.all(
    SYNC_TABLES.map(async (table) => {
      const rows: unknown[] = [];
      for (let from = 0; ; from += PAGE) {
        const page = await supabase
          .from(table)
          .select('*')
          .eq('user_id', accountId)
          .order('id')
          .range(from, from + PAGE - 1);
        if (page.error) throw page.error;
        rows.push(...(page.data ?? []));
        if ((page.data?.length ?? 0) < PAGE) break;
      }
      data = { ...data, [TABLE_SPECS[table].key]: rows } as Dataset;
    }),
  );
  return data;
}

/** Sends one batch. Returns the rows the server stored. */
async function send(supabase: SupabaseClient, batch: Mutation[], accountId: string): Promise<Row[]> {
  const first = batch[0] as Mutation;

  if (first.op === 'profile') {
    const { error } = await supabase.from('profiles').update(first.patch).eq('id', accountId);
    if (error) throw error;
    return [];
  }

  if (first.op === 'delete') {
    const { error } = await supabase.from(first.table).delete().eq('id', first.rowId);
    if (error) throw error;
    return [];
  }

  const payload = batch.map((m) =>
    forWrite(first.table, { ...(m as Extract<Mutation, { op: 'upsert' }>).row, user_id: accountId }),
  );
  const target = conflictTarget(first.table);
  const { data, error } = await supabase
    .from(first.table)
    .upsert(payload, target ? { onConflict: target } : undefined)
    .select();
  if (error) throw error;
  return (data ?? []) as Row[];
}
