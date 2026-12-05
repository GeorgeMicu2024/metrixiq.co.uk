create table public.route_financial_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text not null check (site ~ '^[A-Z]{2,5}[0-9]{1,3}$'),
  route_date date not null,
  route_code text not null check (route_code = upper(btrim(route_code)) and route_code ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'),
  revenue_pence integer not null check (revenue_pence between 0 and 999999999),
  driver_pay_pence integer not null check (driver_pay_pence between 0 and 999999999),
  fuel_pence integer not null check (fuel_pence between 0 and 999999999),
  vehicle_pence integer not null check (vehicle_pence between 0 and 999999999),
  rescue_pence integer not null check (rescue_pence between 0 and 999999999),
  other_pence integer not null check (other_pence between 0 and 999999999),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (organization_id, site, route_date, route_code)
);
comment on table public.route_financial_entries is 'Manually entered GBP ex-VAT route contributions; initial append-only records. Not accounting or invoicing records.';
alter table public.route_financial_entries enable row level security;
revoke all on public.route_financial_entries from public, anon, authenticated;
grant select on public.route_financial_entries to authenticated;
grant insert (organization_id, site, route_date, route_code, revenue_pence, driver_pay_pence, fuel_pence, vehicle_pence, rescue_pence, other_pence) on public.route_financial_entries to authenticated;
create policy route_financial_entries_read on public.route_financial_entries for select to authenticated
using (private.has_org_role(organization_id, array['owner','admin']::text[]) and private.has_workspace_permission(organization_id,'view_billing') and private.can_access_site(organization_id,site));
create policy route_financial_entries_insert on public.route_financial_entries for insert to authenticated
with check (created_by = (select auth.uid()) and private.has_org_role(organization_id, array['owner','admin']::text[]) and private.has_workspace_permission(organization_id,'view_billing') and private.can_access_site(organization_id,site));
