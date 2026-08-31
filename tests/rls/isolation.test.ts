/**
 * Data isolation, proven against a real database.
 *
 * These are the most important tests in the repository. Every other guarantee in
 * the app is a convenience; this one is the actual security boundary. The suite
 * creates two disposable accounts, has each write a full set of rows, and then
 * tries — as user A, holding a genuine signed JWT — to read, modify and delete
 * user B's data through the same public API the browser uses.
 *
 * Running them
 * ------------
 *   NEXT_PUBLIC_SUPABASE_URL=...        (your project URL)
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY=...   (anon public key)
 *   SUPABASE_SERVICE_ROLE_KEY=...       (service role — used ONLY to create and
 *                                        delete the two throwaway users)
 *   npm test
 *
 * Without SUPABASE_SERVICE_ROLE_KEY the whole file skips loudly rather than
 * passing vacuously — a security suite that silently no-ops is worse than none.
 *
 * Point these at a development project, never production: the suite creates and
 * deletes users.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const URL = process.env['NEXT_PUBLIC_SUPABASE_URL'] ?? '';
const ANON = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] ?? '';
const SERVICE = process.env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';

const CONFIGURED =
  URL.startsWith('http') && !URL.includes('your-project-ref') && ANON.length > 20 && SERVICE.length > 20;

const uid = () => globalThis.crypto.randomUUID();

interface Actor {
  id: string;
  email: string;
  client: SupabaseClient;
  habitId: string;
  taskId: string;
  waterId: string;
  goalId: string;
  bookId: string;
  journalId: string;
}

const suite = CONFIGURED ? describe : describe.skip;

if (!CONFIGURED) {
  // Written straight to stderr: Vitest intercepts console output and would hide
  // this, and a silently skipped security suite is exactly the failure mode
  // these tests exist to prevent.
  process.stderr.write(
    '\n\x1b[33m┌─────────────────────────────────────────────────────────────────┐\n' +
      '│  DATA-ISOLATION TESTS SKIPPED                                   │\n' +
      '│                                                                 │\n' +
      '│  45 tests proving one user cannot read another did NOT run.     │\n' +
      '│  Set these against a DEV Supabase project and re-run:           │\n' +
      '│    NEXT_PUBLIC_SUPABASE_URL                                     │\n' +
      '│    NEXT_PUBLIC_SUPABASE_ANON_KEY                                │\n' +
      '│    SUPABASE_SERVICE_ROLE_KEY                                    │\n' +
      '│                                                                 │\n' +
      '│  Run them before letting anyone else sign up.                   │\n' +
      '└─────────────────────────────────────────────────────────────────┘\x1b[0m\n\n',
  );
}

suite('row level security', () => {
  let admin: SupabaseClient;
  let alice: Actor;
  let bob: Actor;
  const password = `Test-${uid()}`;

  async function makeActor(label: string): Promise<Actor> {
    const email = `grind-rls-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createError || !created.user) throw createError ?? new Error('could not create user');

    const client = createClient(URL, ANON, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signInError } = await client.auth.signInWithPassword({ email, password });
    if (signInError) throw signInError;

    const id = created.user.id;
    const actor: Actor = {
      id,
      email,
      client,
      habitId: uid(),
      taskId: uid(),
      waterId: uid(),
      goalId: uid(),
      bookId: uid(),
      journalId: uid(),
    };

    // Seed one row in every table this user owns.
    const today = new Date().toISOString().slice(0, 10);

    const writes = [
      client.from('habits').insert({
        id: actor.habitId, user_id: id, name: `${label} secret habit`, kind: 'binary',
      }),
      client.from('tasks').insert({
        id: actor.taskId, user_id: id, title: `${label} secret task`,
      }),
      client.from('water_entries').insert({
        id: actor.waterId, user_id: id, date: today, amount_ml: 500,
      }),
      client.from('goals').insert({ id: actor.goalId, user_id: id, name: `${label} secret goal` }),
      client.from('books').insert({ id: actor.bookId, user_id: id, title: `${label} secret book` }),
      client.from('journal_entries').insert({
        id: actor.journalId, user_id: id, date: today, went_well: `${label} private thoughts`,
      }),
    ];

    for (const write of writes) {
      const { error } = await write;
      if (error) throw new Error(`seeding ${label}: ${error.message}`);
    }

    return actor;
  }

  beforeAll(async () => {
    admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    alice = await makeActor('alice');
    bob = await makeActor('bob');
  }, 60_000);

  afterAll(async () => {
    // Cascades remove every row these users created.
    for (const actor of [alice, bob]) {
      if (actor?.id) await admin.auth.admin.deleteUser(actor.id).catch(() => undefined);
    }
  }, 30_000);

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  describe('user A cannot read user B', () => {
    const tables = [
      'habits', 'habit_entries', 'water_entries', 'tasks', 'task_categories',
      'goals', 'goal_links', 'journal_entries', 'gratitude_entries',
      'focus_sessions', 'books', 'reading_sessions', 'reminders',
    ] as const;

    for (const table of tables) {
      it(`${table}: an unfiltered select returns only own rows`, async () => {
        const { data, error } = await alice.client.from(table).select('*');
        expect(error).toBeNull();
        // Whatever comes back, every row must belong to Alice.
        for (const row of data ?? []) {
          expect((row as { user_id: string }).user_id).toBe(alice.id);
        }
      });

      it(`${table}: explicitly asking for B's rows returns nothing`, async () => {
        const { data, error } = await alice.client.from(table).select('*').eq('user_id', bob.id);
        expect(error).toBeNull();
        expect(data).toEqual([]);
      });
    }

    it('fetching B habit by its exact id returns nothing', async () => {
      const { data, error } = await alice.client.from('habits').select('*').eq('id', bob.habitId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it('B private journal text is not readable', async () => {
      const { data } = await alice.client.from('journal_entries').select('*').eq('id', bob.journalId);
      expect(data).toEqual([]);
    });

    it('B profile is not readable', async () => {
      const { data } = await alice.client.from('profiles').select('*').eq('id', bob.id);
      expect(data).toEqual([]);
    });

    it('own profile IS readable', async () => {
      const { data } = await alice.client.from('profiles').select('*').eq('id', alice.id);
      expect(data).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Writes
  // ---------------------------------------------------------------------------

  describe('user A cannot modify user B', () => {
    it('updating B habit affects nothing', async () => {
      const { error } = await alice.client
        .from('habits')
        .update({ name: 'hacked' })
        .eq('id', bob.habitId);
      // RLS filters the row out, so the update succeeds against zero rows.
      expect(error).toBeNull();

      const { data } = await bob.client.from('habits').select('name').eq('id', bob.habitId).single();
      expect(data?.name).toBe('bob secret habit');
    });

    it('deleting B task affects nothing', async () => {
      await alice.client.from('tasks').delete().eq('id', bob.taskId);
      const { data } = await bob.client.from('tasks').select('id').eq('id', bob.taskId);
      expect(data).toHaveLength(1);
    });

    it('deleting B water entry affects nothing', async () => {
      await alice.client.from('water_entries').delete().eq('id', bob.waterId);
      const { data } = await bob.client.from('water_entries').select('id').eq('id', bob.waterId);
      expect(data).toHaveLength(1);
    });

    it('inserting a row owned by B is rejected', async () => {
      const { error } = await alice.client
        .from('habits')
        .insert({ id: uid(), user_id: bob.id, name: 'planted', kind: 'binary' });
      expect(error).not.toBeNull();
    });

    it('re-assigning own row to B is rejected', async () => {
      const { error } = await alice.client
        .from('habits')
        .update({ user_id: bob.id })
        .eq('id', alice.habitId);
      expect(error).not.toBeNull();
    });

    it('editing B profile is rejected or a no-op', async () => {
      await alice.client.from('profiles').update({ display_name: 'hacked' }).eq('id', bob.id);
      const { data } = await bob.client.from('profiles').select('display_name').eq('id', bob.id).single();
      expect(data?.display_name).not.toBe('hacked');
    });
  });

  // ---------------------------------------------------------------------------
  // Cross-parent writes: owning the row is not enough if the parent is someone else's
  // ---------------------------------------------------------------------------

  describe('a row A owns cannot point at a row B owns', () => {
    it('habit_entries cannot reference B habit', async () => {
      // Without the ownership check in the policy this would succeed, and the
      // unique (habit_id, date) constraint would then block Bob from ever
      // logging that habit on that day.
      const { error } = await alice.client.from('habit_entries').insert({
        id: uid(),
        user_id: alice.id,
        habit_id: bob.habitId,
        date: new Date().toISOString().slice(0, 10),
        value: 1,
      });
      expect(error).not.toBeNull();
    });

    it('goal_links cannot reference B goal', async () => {
      const { error } = await alice.client.from('goal_links').insert({
        id: uid(),
        user_id: alice.id,
        goal_id: bob.goalId,
        habit_id: alice.habitId,
      });
      expect(error).not.toBeNull();
    });

    it('goal_links cannot reference B habit', async () => {
      const { error } = await alice.client.from('goal_links').insert({
        id: uid(),
        user_id: alice.id,
        goal_id: alice.goalId,
        habit_id: bob.habitId,
      });
      expect(error).not.toBeNull();
    });

    it('reading_sessions cannot reference B book', async () => {
      const { error } = await alice.client.from('reading_sessions').insert({
        id: uid(),
        user_id: alice.id,
        book_id: bob.bookId,
        date: new Date().toISOString().slice(0, 10),
        pages: 10,
      });
      expect(error).not.toBeNull();
    });

    it('a subtask cannot be parented to B task', async () => {
      const { error } = await alice.client.from('tasks').insert({
        id: uid(),
        user_id: alice.id,
        parent_id: bob.taskId,
        title: 'sneaky subtask',
      });
      expect(error).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Anonymous access
  // ---------------------------------------------------------------------------

  describe('signed-out visitors', () => {
    it('cannot read any table', async () => {
      const anon = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
      for (const table of ['habits', 'tasks', 'journal_entries', 'profiles', 'water_entries']) {
        const { data } = await anon.from(table).select('*');
        expect(data ?? []).toEqual([]);
      }
    });

    it('cannot insert', async () => {
      const anon = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await anon.from('habits').insert({ id: uid(), user_id: bob.id, name: 'x', kind: 'binary' });
      expect(error).not.toBeNull();
    });

    it('cannot call delete_own_account', async () => {
      const anon = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await anon.rpc('delete_own_account');
      expect(error).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Account deletion
  // ---------------------------------------------------------------------------

  describe('delete_own_account', () => {
    it('deletes only the caller, and takes their rows with them', async () => {
      const victim = await makeActor('victim');

      const { error } = await victim.client.rpc('delete_own_account');
      expect(error).toBeNull();

      // The auth user is gone.
      const { data: lookup } = await admin.auth.admin.getUserById(victim.id);
      expect(lookup.user).toBeNull();

      // Their rows cascaded away.
      const { data: leftovers } = await admin.from('habits').select('id').eq('user_id', victim.id);
      expect(leftovers ?? []).toEqual([]);

      // Everyone else is untouched.
      const { data: bobStillThere } = await bob.client.from('habits').select('id').eq('id', bob.habitId);
      expect(bobStillThere).toHaveLength(1);
    }, 30_000);
  });
});
