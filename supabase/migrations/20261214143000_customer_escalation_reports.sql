create table public.customer_escalation_reports (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 dsp text not null check (dsp ~ '^[A-Z0-9]{2,12}$'),
 site text not null check (site ~ '^[A-Z]{3}[0-9]{1,2}$'),
 report_year integer not null check (report_year between 2000 and 2099),
 report_week integer not null check (report_week between 1 and 53),
 event_year integer not null check (event_year between 2000 and 2099),
 event_week integer not null check (event_week between 1 and 53),
 trend jsonb not null check (jsonb_typeof(trend)='array' and jsonb_array_length(trend)=5),
 driver_rows jsonb not null check (jsonb_typeof(driver_rows)='array'),
 source_file text not null check (length(source_file) between 1 and 512),
 imported_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 unique (organization_id,dsp,site,report_year,report_week)
);
alter table public.customer_escalation_reports enable row level security;
revoke all on public.customer_escalation_reports from public, anon, authenticated;
grant select, insert on public.customer_escalation_reports to authenticated;
create policy customer_escalation_read on public.customer_escalation_reports for select to authenticated
using ((private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']::text[]) and private.has_workspace_permission(organization_id,'manage_incidents') and private.has_minimum_workspace_plan(organization_id,1))) and private.can_access_site(organization_id,site));
create policy customer_escalation_import on public.customer_escalation_reports for insert to authenticated
with check (imported_by=(select auth.uid()) and created_at<=now() and (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']::text[]) and private.has_workspace_permission(organization_id,'manage_incidents') and private.has_workspace_permission(organization_id,'manage_imports') and private.has_minimum_workspace_plan(organization_id,1))) and private.can_access_site(organization_id,site));
