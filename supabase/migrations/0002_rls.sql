-- =============================================================================
-- GRIND — Migration 0002: Row Level Security
--
-- This file is the entire authorization layer of the application. The browser
-- talks to Postgres directly with the anon key, so these policies — not any
-- JavaScript — are what stop user A from reading user B's rows.
--
-- Two conventions are used throughout:
--
-- 1. `(select auth.uid())` rather than a bare `auth.uid()`. Postgres evaluates
--    the subselect once per statement as an InitPlan instead of once per row,
--    which matters on the year-long scans the calendar and analytics pages do.
--
-- 2. `force row level security`. Without it the table owner bypasses RLS, which
--    would quietly defeat these policies during migrations run as the owner.
--
-- Child tables (habit_entries, goal_links, ...) additionally verify that the
-- parent row they point at is owned by the same user. Without that check a user
-- could insert a row they own that references someone else's habit, and because
-- `unique (habit_id, date)` is global, that would block the rightful owner from
-- ever logging that habit on that day.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enable + force RLS everywhere
-- -----------------------------------------------------------------------------
do $do$
declare
  t text;
  tables text[] := array[
    'profiles','habits','habit_entries','water_entries','task_categories','tasks',
    'goals','goal_links','journal_entries','gratitude_entries','focus_sessions',
    'books','reading_sessions','reminders'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force  row level security', t);
  end loop;
end
$do$;

-- Nothing in this schema is readable by anonymous visitors.
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;

-- -----------------------------------------------------------------------------
-- profiles — keyed on id, not user_id. No DELETE policy: account removal goes
-- through public.delete_own_account() so the auth.users row goes with it.
-- -----------------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Simple owner-only tables: full CRUD where user_id matches the JWT subject.
-- -----------------------------------------------------------------------------
do $do$
declare
  t text;
  tables text[] := array[
    'habits','water_entries','task_categories','goals','journal_entries',
    'gratitude_entries','focus_sessions','books'
  ];
begin
  foreach t in array tables loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update', t);

    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete', t);
  end loop;
end
$do$;

-- -----------------------------------------------------------------------------
-- habit_entries — owner AND the referenced habit must be the caller's.
-- -----------------------------------------------------------------------------
drop policy if exists habit_entries_select on public.habit_entries;
create policy habit_entries_select on public.habit_entries
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists habit_entries_insert on public.habit_entries;
create policy habit_entries_insert on public.habit_entries
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
  );

drop policy if exists habit_entries_update on public.habit_entries;
create policy habit_entries_update on public.habit_entries
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.habits h
      where h.id = habit_id and h.user_id = (select auth.uid())
    )
  );

drop policy if exists habit_entries_delete on public.habit_entries;
create policy habit_entries_delete on public.habit_entries
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- tasks — owner, plus category must be the caller's when one is set.
-- (Parent ownership is enforced by tasks_validate_parent in 0001.)
-- -----------------------------------------------------------------------------
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.task_categories c
        where c.id = category_id and c.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      category_id is null
      or exists (
        select 1 from public.task_categories c
        where c.id = category_id and c.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- goal_links — owner, plus goal and the linked habit/task must all be the caller's.
-- -----------------------------------------------------------------------------
drop policy if exists goal_links_select on public.goal_links;
create policy goal_links_select on public.goal_links
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists goal_links_insert on public.goal_links;
create policy goal_links_insert on public.goal_links
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid()))
    and (habit_id is null or exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid())))
    and (task_id  is null or exists (select 1 from public.tasks  t where t.id = task_id  and t.user_id = (select auth.uid())))
  );

drop policy if exists goal_links_delete on public.goal_links;
create policy goal_links_delete on public.goal_links
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- reading_sessions — owner, plus the book must be the caller's when one is set.
-- -----------------------------------------------------------------------------
drop policy if exists reading_sessions_select on public.reading_sessions;
create policy reading_sessions_select on public.reading_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists reading_sessions_insert on public.reading_sessions;
create policy reading_sessions_insert on public.reading_sessions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      book_id is null
      or exists (select 1 from public.books b where b.id = book_id and b.user_id = (select auth.uid()))
    )
  );

drop policy if exists reading_sessions_update on public.reading_sessions;
create policy reading_sessions_update on public.reading_sessions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists reading_sessions_delete on public.reading_sessions;
create policy reading_sessions_delete on public.reading_sessions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- reminders — owner, plus the habit must be the caller's when one is set.
-- -----------------------------------------------------------------------------
drop policy if exists reminders_select on public.reminders;
create policy reminders_select on public.reminders
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists reminders_insert on public.reminders;
create policy reminders_insert on public.reminders
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      habit_id is null
      or exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
    )
  );

drop policy if exists reminders_update on public.reminders;
create policy reminders_update on public.reminders
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists reminders_delete on public.reminders;
create policy reminders_delete on public.reminders
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Realtime. Rows broadcast through this publication are still filtered by the
-- policies above, so a subscriber only ever receives their own changes.
-- -----------------------------------------------------------------------------
do $do$
declare
  t text;
  tables text[] := array[
    'habits','habit_entries','water_entries','tasks','task_categories','goals',
    'goal_links','journal_entries','gratitude_entries','focus_sessions','books',
    'reading_sessions','profiles'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array tables loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$do$;
