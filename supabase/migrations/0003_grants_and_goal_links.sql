-- =============================================================================
-- GRIND — Migration 0003
--
-- Run after 0001 and 0002. Safe to run more than once.
--
-- 1. Explicit table privileges for signed-in users. Newer Supabase projects no
--    longer grant these automatically, and without them every request from a
--    signed-in user fails with "permission denied". Row Level Security still
--    limits each user to their own rows.
-- 2. goal_links had no UPDATE policy. Uploads are upserts, so re-sending a link
--    that already exists was refused.
-- =============================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.delete_own_account() to authenticated;

drop policy if exists goal_links_update on public.goal_links;
create policy goal_links_update on public.goal_links
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid()))
    and (habit_id is null or exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid())))
    and (task_id  is null or exists (select 1 from public.tasks  t where t.id = task_id  and t.user_id = (select auth.uid())))
  );
