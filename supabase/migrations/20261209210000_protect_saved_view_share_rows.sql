-- Driver scorecard links (saved_views rows with view_type 'share:...') are
-- created, renewed and removed only by the server (/api/driver-links, service
-- role). Signed-in users may still manage their own normal saved views, but
-- can no longer move a row to another workspace or touch share rows directly.

drop policy if exists saved_views_insert on public.saved_views;
create policy saved_views_insert on public.saved_views
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and view_type not like 'share:%'
  and exists (
    select 1 from public.organization_members m
    where m.organization_id = saved_views.organization_id and m.user_id = (select auth.uid())
  )
);

drop policy if exists saved_views_update on public.saved_views;
create policy saved_views_update on public.saved_views
for update to authenticated
using (user_id = (select auth.uid()) and view_type not like 'share:%')
with check (
  user_id = (select auth.uid())
  and view_type not like 'share:%'
  and exists (
    select 1 from public.organization_members m
    where m.organization_id = saved_views.organization_id and m.user_id = (select auth.uid())
  )
);

drop policy if exists saved_views_delete on public.saved_views;
create policy saved_views_delete on public.saved_views
for delete to authenticated
using (user_id = (select auth.uid()) and view_type not like 'share:%');
