alter table public.route_financial_entries
  add column driver_id uuid references public.drivers(id) on delete set null;
create index route_financial_entries_driver_id_idx on public.route_financial_entries(driver_id) where driver_id is not null;
grant insert (driver_id) on public.route_financial_entries to authenticated;
alter policy route_financial_entries_insert on public.route_financial_entries
with check (
  created_by = (select auth.uid())
  and private.has_org_role(organization_id, array['owner','admin']::text[])
  and private.has_workspace_permission(organization_id,'view_billing')
  and private.can_access_site(organization_id,site)
  and (
    driver_id is null or exists (
      select 1 from public.drivers d
      where d.id = route_financial_entries.driver_id
        and d.organization_id = route_financial_entries.organization_id
        and (
          upper(btrim(d.site)) = route_financial_entries.site
          or exists (
            select 1 from public.driver_site_assignments a
            where a.driver_id = d.id and a.organization_id = d.organization_id
              and a.site = route_financial_entries.site and a.active
              and (a.valid_from is null or a.valid_from <= route_financial_entries.route_date)
              and (a.valid_to is null or a.valid_to >= route_financial_entries.route_date)
          )
        )
    )
  )
);
comment on column public.route_financial_entries.driver_id is 'Optional manually confirmed primary driver. Not payroll or individual performance. Null if unassigned or driver deleted.';
