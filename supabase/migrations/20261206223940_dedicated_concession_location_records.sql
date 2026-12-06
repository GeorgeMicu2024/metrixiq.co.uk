create table public.concession_location_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text not null check (site ~ '^[A-Z]{3}[0-9]{1,2}$'),
  shipment_id text not null check (shipment_id ~ '^[A-Z0-9-]{6,80}$'),
  event_date date not null,
  postcode text not null check (postcode ~ '^([A-Z]{1,2}[0-9][0-9A-Z]? [0-9][A-Z]{2}|GIR 0AA)$'),
  verified_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (organization_id, shipment_id)
);
create index concession_location_records_scope_idx on public.concession_location_records(organization_id,site,event_date,id);
alter table public.concession_location_records enable row level security;
revoke all on public.concession_location_records from public, anon, authenticated;
grant select, insert, delete on public.concession_location_records to authenticated;
create policy concession_locations_read on public.concession_location_records for select to authenticated
using (private.has_org_role(organization_id,array['owner','admin','manager']::text[]) and private.has_workspace_permission(organization_id,'manage_incidents') and private.can_access_site(organization_id,site));
create policy concession_locations_insert on public.concession_location_records for insert to authenticated
with check (verified_by=(select auth.uid()) and created_at<=now() and private.has_org_role(organization_id,array['owner','admin','manager']::text[]) and private.has_workspace_permission(organization_id,'manage_incidents') and private.can_access_site(organization_id,site));
create policy concession_locations_delete on public.concession_location_records for delete to authenticated
using (private.has_org_role(organization_id,array['owner','admin']::text[]) and private.has_workspace_permission(organization_id,'manage_incidents') and private.can_access_site(organization_id,site));
