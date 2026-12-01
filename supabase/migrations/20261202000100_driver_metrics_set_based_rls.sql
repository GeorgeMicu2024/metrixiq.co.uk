-- Optimize only SELECT on driver_metrics. All write policies remain untouched.
-- This is the same predicate as private.can_access_driver -> private.can_access_site,
-- evaluated for the caller's permitted driver keys as a set instead of for each metric row.
create or replace function private.accessible_driver_keys()
returns table(organization_id uuid, driver_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select d.organization_id, d.id
  from public.drivers d
  join public.organization_members m
    on m.organization_id = d.organization_id
  where (select auth.uid()) is not null
    and m.user_id = (select auth.uid())
    and (
      m.role in ('owner','admin')
      or cardinality(coalesce(m.site_scope, '{}'::text[])) = 0
      or (d.site is not null and upper(btrim(d.site)) = any(coalesce(m.site_scope, '{}'::text[])))
    );
$$;
revoke all on function private.accessible_driver_keys() from public, anon;
grant execute on function private.accessible_driver_keys() to authenticated;

-- The original SELECT policy requires both organization and driver to match.
alter policy driver_metrics_select_members on public.driver_metrics
  using ((organization_id, driver_id) in (
    select k.organization_id, k.driver_id from private.accessible_driver_keys() k
  ));
