-- Source migration 20260915082154 initial_metrixiq_schema
create schema if not exists private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  plan text not null default 'free' check (plan in ('free','pro','business','full')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner','admin','manager','viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  file_name text not null,
  file_type text,
  file_size_bytes bigint,
  storage_path text,
  status text not null default 'pending' check (status in ('pending','processing','complete','failed')),
  detected_report_type text,
  period_start date,
  period_end date,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  trid text not null,
  full_name text not null,
  site text,
  status text not null default 'active' check (status in ('active','inactive','on_leave')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, trid)
);

create table public.driver_metrics (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  source_import_id uuid references public.imports(id) on delete set null,
  period_start date,
  period_end date,
  week_label text,
  performance numeric(6,2),
  dcr numeric(6,2),
  pod numeric(6,2),
  iadc numeric(6,2),
  cc numeric(6,2),
  fico numeric(8,2),
  ementor numeric(8,2),
  psb numeric(6,2),
  reattempts numeric(6,2),
  concessions numeric(10,2),
  lor numeric(10,2),
  risk text check (risk is null or risk in ('Low','Medium','High')),
  issue text,
  data_confidence numeric(6,2),
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  name text not null,
  report_type text not null,
  period_start date,
  period_end date,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index organization_members_user_idx on public.organization_members(user_id, organization_id);
create index drivers_org_name_idx on public.drivers(organization_id, full_name);
create index drivers_org_site_idx on public.drivers(organization_id, site);
create index driver_metrics_driver_period_idx on public.driver_metrics(driver_id, period_end desc);
create index driver_metrics_org_period_idx on public.driver_metrics(organization_id, period_end desc);
create index driver_metrics_org_risk_idx on public.driver_metrics(organization_id, risk);
create index imports_org_created_idx on public.imports(organization_id, created_at desc);
create index reports_org_created_idx on public.reports(organization_id, created_at desc);

create or replace function private.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.has_org_role(p_organization_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.role = any(p_roles)
  );
$$;

create or replace function private.shares_org(p_other_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members mine
    join public.organization_members theirs
      on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = p_other_user_id
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (organization_id, user_id) do nothing;
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function public.set_updated_at();

create trigger drivers_set_updated_at
before update on public.drivers
for each row execute function public.set_updated_at();

create trigger on_auth_user_created
after insert or update of email, raw_user_meta_data on auth.users
for each row execute function public.handle_new_user();

create trigger on_organization_created
after insert on public.organizations
for each row execute function public.handle_new_organization();

alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.imports enable row level security;
alter table public.drivers enable row level security;
alter table public.driver_metrics enable row level security;
alter table public.reports enable row level security;

create policy "profiles_select_shared_org"
on public.profiles for select
to authenticated
using (id = (select auth.uid()) or private.shares_org(id));

create policy "profiles_update_self"
on public.profiles for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "organizations_select_members"
on public.organizations for select
to authenticated
using (private.is_org_member(id));

create policy "organizations_insert_authenticated"
on public.organizations for insert
to authenticated
with check (created_by = (select auth.uid()));

create policy "organizations_update_owner"
on public.organizations for update
to authenticated
using (private.has_org_role(id, array['owner']))
with check (private.has_org_role(id, array['owner']));

create policy "organizations_delete_owner"
on public.organizations for delete
to authenticated
using (private.has_org_role(id, array['owner']));

create policy "members_select_same_org"
on public.organization_members for select
to authenticated
using (private.is_org_member(organization_id));

create policy "members_insert_owner"
on public.organization_members for insert
to authenticated
with check (private.has_org_role(organization_id, array['owner']));

create policy "members_update_owner"
on public.organization_members for update
to authenticated
using (private.has_org_role(organization_id, array['owner']))
with check (private.has_org_role(organization_id, array['owner']));

create policy "members_delete_owner"
on public.organization_members for delete
to authenticated
using (private.has_org_role(organization_id, array['owner']));

create policy "imports_select_members"
on public.imports for select
to authenticated
using (private.is_org_member(organization_id));

create policy "imports_insert_ops"
on public.imports for insert
to authenticated
with check (
  uploaded_by = (select auth.uid())
  and private.has_org_role(organization_id, array['owner','admin','manager'])
);

create policy "imports_update_ops"
on public.imports for update
to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager']))
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "imports_delete_admin"
on public.imports for delete
to authenticated
using (private.has_org_role(organization_id, array['owner','admin']));

create policy "drivers_select_members"
on public.drivers for select
to authenticated
using (private.is_org_member(organization_id));

create policy "drivers_insert_ops"
on public.drivers for insert
to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "drivers_update_ops"
on public.drivers for update
to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager']))
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "drivers_delete_admin"
on public.drivers for delete
to authenticated
using (private.has_org_role(organization_id, array['owner','admin']));

create policy "driver_metrics_select_members"
on public.driver_metrics for select
to authenticated
using (private.is_org_member(organization_id));

create policy "driver_metrics_insert_ops"
on public.driver_metrics for insert
to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "driver_metrics_update_ops"
on public.driver_metrics for update
to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager']))
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "driver_metrics_delete_admin"
on public.driver_metrics for delete
to authenticated
using (private.has_org_role(organization_id, array['owner','admin']));

create policy "reports_select_members"
on public.reports for select
to authenticated
using (private.is_org_member(organization_id));

create policy "reports_insert_ops"
on public.reports for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and private.has_org_role(organization_id, array['owner','admin','manager'])
);

create policy "reports_update_ops"
on public.reports for update
to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager']))
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

create policy "reports_delete_admin"
on public.reports for delete
to authenticated
using (private.has_org_role(organization_id, array['owner','admin']));

grant usage on schema private to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_org_role(uuid, text[]) to authenticated;
grant execute on function private.shares_org(uuid) to authenticated;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select, insert, update, delete on public.imports to authenticated;
grant select, insert, update, delete on public.drivers to authenticated;
grant select, insert, update, delete on public.driver_metrics to authenticated;
grant select, insert, update, delete on public.reports to authenticated;
;

-- Source migration 20260915082219 lock_down_trigger_functions
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_new_organization() from public, anon, authenticated;
;

-- Source migration 20260915082237 add_foreign_key_indexes
create index driver_metrics_source_import_idx on public.driver_metrics(source_import_id);
create index imports_uploaded_by_idx on public.imports(uploaded_by);
create index organizations_created_by_idx on public.organizations(created_by);
create index reports_created_by_idx on public.reports(created_by);
;

-- Source migration 20260915082323 add_driver_scorecards_view
create view public.driver_scorecards
with (security_invoker = true)
as
select
  d.id as driver_id,
  d.organization_id,
  d.trid,
  d.full_name,
  d.site,
  d.status,
  m.period_start,
  m.period_end,
  m.week_label,
  m.performance,
  m.dcr,
  m.pod,
  m.iadc,
  m.cc,
  m.fico,
  m.ementor,
  m.psb,
  m.reattempts,
  m.concessions,
  m.lor,
  m.risk,
  m.issue,
  m.data_confidence,
  m.created_at as metrics_created_at
from public.drivers d
left join lateral (
  select dm.*
  from public.driver_metrics dm
  where dm.driver_id = d.id
  order by dm.period_end desc nulls last, dm.created_at desc
  limit 1
) m on true;

grant select on public.driver_scorecards to authenticated;
;

-- Source migration 20260916143904 allow_organization_creator_select
create policy "organizations_select_creator"
on public.organizations
for select
to authenticated
using ((select auth.uid()) = created_by);
;

-- Source migration 20260916152355 add_concession_history
create table if not exists public.concession_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete set null,
  source_import_id uuid references public.imports(id) on delete set null,
  trid text not null,
  driver_name_snapshot text,
  site text,
  week_start date not null,
  week_label text,
  event_date date,
  shipment_id text,
  concession_type text,
  concession_count integer not null default 1 check (concession_count >= 0),
  deliveries integer check (deliveries is null or deliveries >= 0),
  opportunities integer check (opportunities is null or opportunities >= 0),
  value_gbp numeric(12,2) check (value_gbp is null or value_gbp >= 0),
  appeal_status text,
  notes text,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists concession_records_org_week_idx
  on public.concession_records(organization_id, week_start desc);
create index if not exists concession_records_driver_week_idx
  on public.concession_records(driver_id, week_start desc);
create index if not exists concession_records_org_trid_week_idx
  on public.concession_records(organization_id, trid, week_start desc);
create index if not exists concession_records_source_import_idx
  on public.concession_records(source_import_id);

alter table public.concession_records enable row level security;

drop policy if exists "concession_records_select_members" on public.concession_records;
create policy "concession_records_select_members"
on public.concession_records for select
to authenticated
using (private.is_org_member(organization_id));

drop policy if exists "concession_records_insert_managers" on public.concession_records;
create policy "concession_records_insert_managers"
on public.concession_records for insert
to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

drop policy if exists "concession_records_update_managers" on public.concession_records;
create policy "concession_records_update_managers"
on public.concession_records for update
to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager']))
with check (private.has_org_role(organization_id, array['owner','admin','manager']));

drop policy if exists "concession_records_delete_admins" on public.concession_records;
create policy "concession_records_delete_admins"
on public.concession_records for delete
to authenticated
using (private.has_org_role(organization_id, array['owner','admin']));

grant select, insert, update, delete on public.concession_records to authenticated;

create or replace view public.concession_weekly_summary
with (security_invoker = true)
as
select
  organization_id,
  driver_id,
  trid,
  max(driver_name_snapshot) as driver_name,
  max(site) as site,
  week_start,
  max(week_label) as week_label,
  sum(concession_count)::integer as concessions,
  max(deliveries) as deliveries,
  max(opportunities) as opportunities,
  case
    when max(deliveries) is not null and max(deliveries) > 0
      then round((sum(concession_count)::numeric * 1000000) / max(deliveries), 2)
    else null
  end as concessions_dpmo,
  count(*)::integer as source_rows
from public.concession_records
group by organization_id, driver_id, trid, week_start;

grant select on public.concession_weekly_summary to authenticated;
;

-- Source migration 20260916153708 driver_metrics_weekly_history_uniqueness
alter table public.driver_metrics
  add constraint driver_metrics_org_driver_week_unique
  unique (organization_id, driver_id, week_label);

create index if not exists driver_metrics_org_period_end_idx
  on public.driver_metrics (organization_id, period_end desc);

create index if not exists imports_org_period_idx
  on public.imports (organization_id, period_end desc);
;

-- Source migration 20260916162600 professional_scorecards_and_identity_resolution
alter table public.driver_metrics
  add column if not exists delivered bigint,
  add column if not exists dnr_dpmo numeric,
  add column if not exists dsc_dpmo numeric,
  add column if not exists ce_dpmo numeric,
  add column if not exists cdf_dpmo numeric,
  add column if not exists mentor_score numeric,
  add column if not exists scorecard_score numeric,
  add column if not exists tier text;

create table if not exists public.driver_aliases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  alias_type text not null default 'name' check (alias_type in ('name','trid','external_id','mentor_name')),
  alias_value text not null,
  alias_normalized text not null,
  confidence numeric not null default 1 check (confidence >= 0 and confidence <= 1),
  source text,
  created_at timestamptz not null default now(),
  unique (organization_id, alias_type, alias_normalized)
);

create index if not exists driver_aliases_driver_idx on public.driver_aliases(driver_id);
create index if not exists driver_aliases_org_value_idx on public.driver_aliases(organization_id, alias_normalized);

create table if not exists public.site_scorecards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_import_id uuid references public.imports(id) on delete set null,
  site text not null,
  year integer not null check (year between 2020 and 2100),
  week integer not null check (week between 1 and 53),
  week_label text not null,
  overall_score numeric,
  standing text,
  site_rank integer,
  rank_delta integer,
  safety_standing text,
  delivery_quality_standing text,
  capacity_standing text,
  pickup_quality_standing text,
  metrics jsonb not null default '{}'::jsonb,
  focus_areas jsonb not null default '[]'::jsonb,
  source_file text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, site, year, week)
);

create index if not exists site_scorecards_org_week_idx on public.site_scorecards(organization_id, year desc, week desc);

create table if not exists public.feedback_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete set null,
  source_import_id uuid references public.imports(id) on delete set null,
  site text,
  year integer check (year is null or year between 2020 and 2100),
  week integer check (week is null or week between 1 and 53),
  week_label text,
  tracking_id text,
  trid_raw text,
  feedback_l0 text,
  feedback_l1 text,
  feedback_l2 text,
  feedback_date date,
  delivery_time timestamptz,
  city text,
  postal_code text,
  contact_compliance text,
  phr_compliance text,
  phr_safe_place text,
  phr_delivery_location text,
  scanned_over_25m boolean,
  dnr_concession boolean,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id, tracking_id, feedback_date)
);

create index if not exists feedback_events_org_week_idx on public.feedback_events(organization_id, year desc, week desc);
create index if not exists feedback_events_driver_idx on public.feedback_events(driver_id, feedback_date desc);

create table if not exists public.unmatched_driver_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_import_id uuid references public.imports(id) on delete cascade,
  report_type text,
  week_label text,
  raw_trid text,
  raw_name text,
  normalized_name text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','resolved','ignored')),
  matched_driver_id uuid references public.drivers(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists unmatched_driver_records_org_status_idx on public.unmatched_driver_records(organization_id, status, created_at desc);

alter table public.driver_aliases enable row level security;
alter table public.site_scorecards enable row level security;
alter table public.feedback_events enable row level security;
alter table public.unmatched_driver_records enable row level security;

drop policy if exists driver_aliases_select on public.driver_aliases;
create policy driver_aliases_select on public.driver_aliases for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists driver_aliases_write on public.driver_aliases;
create policy driver_aliases_write on public.driver_aliases for all to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));

drop policy if exists site_scorecards_select on public.site_scorecards;
create policy site_scorecards_select on public.site_scorecards for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists site_scorecards_write on public.site_scorecards;
create policy site_scorecards_write on public.site_scorecards for all to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));

drop policy if exists feedback_events_select on public.feedback_events;
create policy feedback_events_select on public.feedback_events for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists feedback_events_write on public.feedback_events;
create policy feedback_events_write on public.feedback_events for all to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));

drop policy if exists unmatched_driver_records_select on public.unmatched_driver_records;
create policy unmatched_driver_records_select on public.unmatched_driver_records for select to authenticated using (private.is_org_member(organization_id));
drop policy if exists unmatched_driver_records_write on public.unmatched_driver_records;
create policy unmatched_driver_records_write on public.unmatched_driver_records for all to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));

grant select, insert, update, delete on public.driver_aliases to authenticated;
grant select, insert, update, delete on public.site_scorecards to authenticated;
grant select, insert, update, delete on public.feedback_events to authenticated;
grant select, insert, update, delete on public.unmatched_driver_records to authenticated;
;

-- Source migration 20260916163147 rebuild_extended_driver_scorecards_view
drop view if exists public.driver_scorecards;

create view public.driver_scorecards
with (security_invoker = true)
as
select
  d.id as driver_id,
  d.organization_id,
  d.trid,
  d.full_name,
  d.site,
  d.status,
  m.period_start,
  m.period_end,
  m.week_label,
  m.performance,
  m.dcr,
  m.pod,
  m.iadc,
  m.cc,
  m.fico,
  m.ementor,
  m.mentor_score,
  m.psb,
  m.reattempts,
  m.concessions,
  m.lor,
  m.delivered,
  m.dnr_dpmo,
  m.dsc_dpmo,
  m.ce_dpmo,
  m.cdf_dpmo,
  m.scorecard_score,
  m.tier,
  m.risk,
  m.issue,
  m.data_confidence,
  m.raw_data,
  m.created_at as metrics_created_at
from public.drivers d
left join lateral (
  select dm.*
  from public.driver_metrics dm
  where dm.driver_id = d.id
    and dm.organization_id = d.organization_id
  order by dm.period_end desc nulls last, dm.created_at desc
  limit 1
) m on true;

grant select on public.driver_scorecards to authenticated;
;

-- Source migration 20260916164210 optimize_professional_v4_policies_indexes
create index if not exists feedback_events_source_import_idx on public.feedback_events(source_import_id);
create index if not exists site_scorecards_source_import_idx on public.site_scorecards(source_import_id);
create index if not exists unmatched_driver_records_source_import_idx on public.unmatched_driver_records(source_import_id);
create index if not exists unmatched_driver_records_matched_driver_idx on public.unmatched_driver_records(matched_driver_id);

drop index if exists public.driver_metrics_org_period_end_idx;

drop policy if exists driver_aliases_write on public.driver_aliases;
drop policy if exists driver_aliases_insert on public.driver_aliases;
drop policy if exists driver_aliases_update on public.driver_aliases;
drop policy if exists driver_aliases_delete on public.driver_aliases;
create policy driver_aliases_insert on public.driver_aliases for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy driver_aliases_update on public.driver_aliases for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy driver_aliases_delete on public.driver_aliases for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));

drop policy if exists site_scorecards_write on public.site_scorecards;
drop policy if exists site_scorecards_insert on public.site_scorecards;
drop policy if exists site_scorecards_update on public.site_scorecards;
drop policy if exists site_scorecards_delete on public.site_scorecards;
create policy site_scorecards_insert on public.site_scorecards for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy site_scorecards_update on public.site_scorecards for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy site_scorecards_delete on public.site_scorecards for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));

drop policy if exists feedback_events_write on public.feedback_events;
drop policy if exists feedback_events_insert on public.feedback_events;
drop policy if exists feedback_events_update on public.feedback_events;
drop policy if exists feedback_events_delete on public.feedback_events;
create policy feedback_events_insert on public.feedback_events for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy feedback_events_update on public.feedback_events for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy feedback_events_delete on public.feedback_events for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));

drop policy if exists unmatched_driver_records_write on public.unmatched_driver_records;
drop policy if exists unmatched_driver_records_insert on public.unmatched_driver_records;
drop policy if exists unmatched_driver_records_update on public.unmatched_driver_records;
drop policy if exists unmatched_driver_records_delete on public.unmatched_driver_records;
create policy unmatched_driver_records_insert on public.unmatched_driver_records for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy unmatched_driver_records_update on public.unmatched_driver_records for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy unmatched_driver_records_delete on public.unmatched_driver_records for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
;

-- Source migration 20260916170155 add_atomic_driver_identity_resolution
create or replace function public.resolve_driver_identity(
  p_organization_id uuid,
  p_driver_id uuid,
  p_full_name text,
  p_normalized_name text,
  p_name_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_normalized text := btrim(coalesce(p_normalized_name, ''));
  v_signature text := btrim(coalesce(p_name_signature, ''));
  v_trid text;
begin
  if not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised to resolve driver identities' using errcode = '42501';
  end if;

  if char_length(v_name) < 3 or position(' ' in v_name) = 0 then
    raise exception 'Please enter the driver full name';
  end if;

  if v_normalized = '' or v_signature = '' then
    raise exception 'Invalid normalized driver name';
  end if;

  update public.drivers
     set full_name = v_name,
         updated_at = now()
   where id = p_driver_id
     and organization_id = p_organization_id
  returning trid into v_trid;

  if v_trid is null then
    raise exception 'Driver was not found in this workspace';
  end if;

  insert into public.driver_aliases(
    organization_id, driver_id, alias_type, alias_value, alias_normalized, confidence, source
  ) values
    (p_organization_id, p_driver_id, 'name', v_name, v_normalized, 1, 'manual resolution'),
    (p_organization_id, p_driver_id, 'mentor_name', v_name, v_signature, 1, 'manual resolution')
  on conflict (organization_id, alias_type, alias_normalized)
  do update set
    driver_id = excluded.driver_id,
    alias_value = excluded.alias_value,
    confidence = 1,
    source = 'manual resolution';

  return jsonb_build_object(
    'driver_id', p_driver_id,
    'trid', v_trid,
    'full_name', v_name,
    'saved', true
  );
end;
$$;

revoke all on function public.resolve_driver_identity(uuid,uuid,text,text,text) from public, anon;
grant execute on function public.resolve_driver_identity(uuid,uuid,text,text,text) to authenticated;
;

-- Source migration 20260916170412 add_atomic_unmatched_record_resolution
create or replace function public.resolve_unmatched_driver_record(
  p_organization_id uuid,
  p_record_id uuid,
  p_driver_id uuid,
  p_alias_name text,
  p_normalized_name text,
  p_name_signature text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_alias_name, '')), '\s+', ' ', 'g');
begin
  if not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised to resolve imported records' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.drivers d
    where d.id = p_driver_id and d.organization_id = p_organization_id
  ) then
    raise exception 'Target driver was not found in this workspace';
  end if;

  if v_name <> '' and btrim(coalesce(p_normalized_name,'')) <> '' and btrim(coalesce(p_name_signature,'')) <> '' then
    insert into public.driver_aliases(
      organization_id, driver_id, alias_type, alias_value, alias_normalized, confidence, source
    ) values
      (p_organization_id, p_driver_id, 'name', v_name, btrim(p_normalized_name), 1, 'manual data-quality resolution'),
      (p_organization_id, p_driver_id, 'mentor_name', v_name, btrim(p_name_signature), 1, 'manual data-quality resolution')
    on conflict (organization_id, alias_type, alias_normalized)
    do update set
      driver_id = excluded.driver_id,
      alias_value = excluded.alias_value,
      confidence = 1,
      source = 'manual data-quality resolution';
  end if;

  update public.unmatched_driver_records
     set status = 'resolved',
         matched_driver_id = p_driver_id,
         resolved_at = now()
   where id = p_record_id
     and organization_id = p_organization_id;

  if not found then
    raise exception 'Unmatched record was not found in this workspace';
  end if;

  return jsonb_build_object('record_id', p_record_id, 'driver_id', p_driver_id, 'resolved', true);
end;
$$;

revoke all on function public.resolve_unmatched_driver_record(uuid,uuid,uuid,text,text,text) from public, anon;
grant execute on function public.resolve_unmatched_driver_record(uuid,uuid,uuid,text,text,text) to authenticated;
;

-- Source migration 20260916174704 allow_mentor_hash_driver_aliases
alter table public.driver_aliases drop constraint if exists driver_aliases_alias_type_check;

alter table public.driver_aliases
  add constraint driver_aliases_alias_type_check
  check (alias_type = any (array['name'::text, 'trid'::text, 'external_id'::text, 'mentor_name'::text, 'mentor_hash'::text]));
;

-- Source migration 20260916183304 identity_auto_sync_and_directory_repair
create or replace function public.sync_driver_directory(p_organization_id uuid)
returns table(updated_names integer, updated_sites integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_names integer := 0;
  v_sites integer := 0;
  v_single_site text;
begin
  if not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorized';
  end if;

  with best_name as (
    select distinct on (a.driver_id)
      a.driver_id,
      a.alias_value
    from public.driver_aliases a
    where a.organization_id = p_organization_id
      and a.alias_type in ('name','mentor_name')
      and a.alias_value is not null
      and btrim(a.alias_value) <> ''
      and lower(a.alias_value) not like 'unresolved%'
    order by a.driver_id,
      case when a.alias_type='name' then 0 else 1 end,
      a.confidence desc nulls last,
      length(a.alias_value) desc
  )
  update public.drivers d
  set full_name = b.alias_value,
      updated_at = now()
  from best_name b
  where d.id = b.driver_id
    and d.organization_id = p_organization_id
    and (d.full_name is null or btrim(d.full_name)='' or lower(d.full_name) like 'unresolved%' or upper(d.full_name)=upper(d.trid));
  get diagnostics v_names = row_count;

  select case when count(distinct site)=1 then min(site) else null end
  into v_single_site
  from public.drivers
  where organization_id=p_organization_id
    and site is not null and btrim(site)<>'';

  if v_single_site is not null then
    update public.drivers
    set site=v_single_site, updated_at=now()
    where organization_id=p_organization_id
      and (site is null or btrim(site)='');
    get diagnostics v_sites = row_count;
  end if;

  return query select v_names, v_sites;
end;
$$;

revoke all on function public.sync_driver_directory(uuid) from public, anon;
grant execute on function public.sync_driver_directory(uuid) to authenticated;

create or replace function public.promote_driver_alias_to_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.alias_type in ('name','mentor_name')
     and new.alias_value is not null
     and btrim(new.alias_value) <> ''
     and lower(new.alias_value) not like 'unresolved%' then
    update public.drivers
    set full_name = new.alias_value,
        updated_at = now()
    where id = new.driver_id
      and organization_id = new.organization_id
      and (full_name is null or btrim(full_name)='' or lower(full_name) like 'unresolved%' or upper(full_name)=upper(trid));
  end if;
  return new;
end;
$$;

revoke all on function public.promote_driver_alias_to_profile() from public, anon, authenticated;

drop trigger if exists promote_driver_alias_to_profile_trigger on public.driver_aliases;
create trigger promote_driver_alias_to_profile_trigger
after insert or update of alias_type, alias_value, confidence on public.driver_aliases
for each row execute function public.promote_driver_alias_to_profile();
;

-- Source migration 20260917190523 restrict_owner_role_to_platform_superusers
create table if not exists public.platform_superusers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_superusers enable row level security;

create or replace function public.enforce_owner_platform_superuser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.role = 'owner' and not exists (
    select 1
    from public.platform_superusers ps
    where ps.user_id = new.user_id
  ) then
    raise exception 'Owner role is reserved for the platform superuser' using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists organization_members_owner_guard on public.organization_members;
create trigger organization_members_owner_guard
before insert or update of role, user_id on public.organization_members
for each row execute function public.enforce_owner_platform_superuser();

create or replace function public.handle_new_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.organization_members (organization_id, user_id, role)
  values (
    new.id,
    new.created_by,
    case
      when exists (
        select 1
        from public.platform_superusers ps
        where ps.user_id = new.created_by
      ) then 'owner'
      else 'manager'
    end
  )
  on conflict (organization_id, user_id) do nothing;
  return new;
end;
$function$;
;

-- Source migration 20260917192452 platform_admin_subscription_foundation
alter table public.organizations
  add column if not exists subscription_status text not null default 'free',
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'organizations_subscription_status_check'
  ) then
    alter table public.organizations
      add constraint organizations_subscription_status_check
      check (subscription_status in ('free','trialing','active','past_due','cancelled'));
  end if;
end $$;

update public.organizations
set subscription_status = case when coalesce(plan, 'free') = 'free' then 'free' else 'active' end
where subscription_status is null
   or subscription_status not in ('free','trialing','active','past_due','cancelled');

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;

-- Omit production-specific administrator seed in isolated staging.

create or replace function public.is_platform_admin()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = auth.uid()
  );
$$;

create or replace function public.admin_list_accounts()
returns table (
  user_id uuid,
  email text,
  full_name text,
  organization_id uuid,
  organization_name text,
  workspace_role text,
  plan text,
  subscription_status text,
  trial_ends_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  return query
  select
    p.id as user_id,
    p.email,
    p.full_name,
    o.id as organization_id,
    o.name as organization_name,
    om.role as workspace_role,
    o.plan,
    o.subscription_status,
    o.trial_ends_at,
    p.created_at
  from public.profiles p
  left join public.organization_members om on om.user_id = p.id
  left join public.organizations o on o.id = om.organization_id
  order by p.created_at desc;
end;
$$;

grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.admin_list_accounts() to authenticated;
;

-- Source migration 20260917194612 saas_foundation_r1_v2
alter table public.profiles add column if not exists last_login_at timestamptz;
alter table public.organizations add column if not exists onboarding_completed boolean not null default false;
alter table public.organizations add column if not exists plan_chosen_at timestamptz;
alter table public.organizations add column if not exists suspended_at timestamptz;
alter table public.organizations add column if not exists suspended_reason text;
alter table public.organizations add column if not exists billing_updated_at timestamptz;

create or replace function public.touch_last_login()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare v_now timestamptz := now();
begin
  update public.profiles set last_login_at = v_now, updated_at = v_now where id = auth.uid();
  return v_now;
end;
$$;

grant execute on function public.touch_last_login() to authenticated;

create or replace function public.get_workspace_access(p_organization_id uuid)
returns table(
  organization_id uuid,
  plan text,
  effective_plan text,
  subscription_status text,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  onboarding_completed boolean,
  suspended boolean,
  suspended_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id and om.user_id = auth.uid()
  ) and not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations o
     set plan = 'free',
         subscription_status = 'free',
         trial_started_at = null,
         trial_ends_at = null,
         billing_updated_at = now(),
         updated_at = now()
   where o.id = p_organization_id
     and o.subscription_status = 'trialing'
     and o.trial_ends_at is not null
     and o.trial_ends_at <= now();

  return query
  select o.id,
         coalesce(o.plan,'free'),
         case
           when o.suspended_at is not null then 'suspended'
           when o.subscription_status = 'trialing' and o.trial_ends_at > now() then 'full'
           when o.subscription_status = 'active' then coalesce(o.plan,'free')
           else 'free'
         end,
         coalesce(o.subscription_status,'free'),
         o.trial_started_at,
         o.trial_ends_at,
         coalesce(o.onboarding_completed,false),
         (o.suspended_at is not null),
         o.suspended_reason
    from public.organizations o
   where o.id = p_organization_id;
end;
$$;

grant execute on function public.get_workspace_access(uuid) to authenticated;

create or replace function public.choose_free_plan(p_organization_id uuid)
returns table(plan text, subscription_status text, onboarding_completed boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id and om.user_id = auth.uid()
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations
     set plan = 'free',
         subscription_status = 'free',
         trial_started_at = null,
         trial_ends_at = null,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id;

  return query select 'free'::text, 'free'::text, true;
end;
$$;

grant execute on function public.choose_free_plan(uuid) to authenticated;

create or replace function public.start_workspace_trial(p_organization_id uuid)
returns table(plan text, subscription_status text, trial_ends_at timestamptz, onboarding_completed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare v_end timestamptz;
begin
  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id and om.user_id = auth.uid()
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.organizations o
    where o.id = p_organization_id
      and (o.trial_started_at is not null or o.subscription_status in ('trialing','active'))
  ) then
    raise exception 'A trial or paid subscription has already been used for this workspace';
  end if;

  v_end := now() + interval '7 days';

  update public.organizations
     set plan = 'full',
         subscription_status = 'trialing',
         trial_started_at = now(),
         trial_ends_at = v_end,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id;

  return query select 'full'::text, 'trialing'::text, v_end, true;
end;
$$;

grant execute on function public.start_workspace_trial(uuid) to authenticated;

drop function if exists public.admin_list_accounts();
create function public.admin_list_accounts()
returns table(
  user_id uuid,
  email text,
  full_name text,
  organization_id uuid,
  organization_name text,
  workspace_role text,
  plan text,
  subscription_status text,
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  onboarding_completed boolean,
  suspended boolean,
  suspended_reason text,
  last_login_at timestamptz,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  return query
  select p.id,
         p.email,
         p.full_name,
         o.id,
         o.name,
         om.role,
         coalesce(o.plan,'free'),
         coalesce(o.subscription_status,'free'),
         o.trial_started_at,
         o.trial_ends_at,
         coalesce(o.onboarding_completed,false),
         (o.suspended_at is not null),
         o.suspended_reason,
         p.last_login_at,
         p.created_at
    from public.profiles p
    left join public.organization_members om on om.user_id = p.id
    left join public.organizations o on o.id = om.organization_id
   order by p.created_at desc;
end;
$$;

grant execute on function public.admin_list_accounts() to authenticated;

create or replace function public.admin_set_workspace_plan(p_organization_id uuid, p_plan text, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_plan not in ('free','pro','business','full') then raise exception 'Invalid plan'; end if;
  if p_status not in ('free','trialing','active','past_due','cancelled') then raise exception 'Invalid subscription status'; end if;

  update public.organizations
     set plan = p_plan,
         subscription_status = p_status,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         trial_started_at = case when p_status='trialing' then coalesce(trial_started_at,now()) else trial_started_at end,
         trial_ends_at = case when p_status='trialing' then coalesce(trial_ends_at,now()+interval '7 days') else trial_ends_at end,
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id;
  return found;
end;
$$;

grant execute on function public.admin_set_workspace_plan(uuid,text,text) to authenticated;

create or replace function public.admin_set_workspace_suspension(p_organization_id uuid, p_suspended boolean, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.organizations
     set suspended_at = case when p_suspended then coalesce(suspended_at,now()) else null end,
         suspended_reason = case when p_suspended then nullif(btrim(coalesce(p_reason,'')),'') else null end,
         updated_at = now()
   where id = p_organization_id;
  return found;
end;
$$;

grant execute on function public.admin_set_workspace_suspension(uuid,boolean,text) to authenticated;

update public.organizations o
set onboarding_completed = true
where exists (select 1 from public.platform_superusers ps where ps.user_id = o.created_by);
;

-- Source migration 20260917195713 r1b_team_management
alter table public.organization_members add column if not exists site_scope text[] not null default '{}'::text[];

alter table public.organization_members drop constraint if exists organization_members_role_check;
alter table public.organization_members add constraint organization_members_role_check check (role = any (array['owner'::text,'admin'::text,'manager'::text,'dispatcher'::text,'viewer'::text]));

create table if not exists public.workspace_invites (
  token uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role text not null default 'viewer',
  site_scope text[] not null default '{}'::text[],
  status text not null default 'pending',
  invited_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  constraint workspace_invites_role_check check (role = any (array['manager'::text,'dispatcher'::text,'viewer'::text])),
  constraint workspace_invites_status_check check (status = any (array['pending'::text,'accepted'::text,'cancelled'::text,'expired'::text]))
);

create index if not exists workspace_invites_org_idx on public.workspace_invites(organization_id, created_at desc);
create index if not exists workspace_invites_email_idx on public.workspace_invites(lower(email), status);

alter table public.workspace_invites enable row level security;

create or replace function public.list_team_members(p_organization_id uuid)
returns table(user_id uuid, email text, full_name text, role text, site_scope text[], joined_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  return query
  select om.user_id, p.email, p.full_name, om.role, coalesce(om.site_scope,'{}'::text[]), om.created_at
  from public.organization_members om
  left join public.profiles p on p.id = om.user_id
  where om.organization_id = p_organization_id
  order by case om.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 when 'dispatcher' then 3 else 4 end,
           coalesce(p.full_name,p.email,'');
end;
$$;

create or replace function public.list_team_invites(p_organization_id uuid)
returns table(token uuid, email text, role text, site_scope text[], status text, created_at timestamptz, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.workspace_invites
     set status='expired'
   where organization_id=p_organization_id
     and status='pending'
     and expires_at <= now();

  return query
  select wi.token, wi.email, wi.role, wi.site_scope, wi.status, wi.created_at, wi.expires_at
  from public.workspace_invites wi
  where wi.organization_id = p_organization_id
    and wi.status = 'pending'
  order by wi.created_at desc;
end;
$$;

create or replace function public.create_team_invite(
  p_organization_id uuid,
  p_email text,
  p_role text default 'viewer',
  p_site_scope text[] default '{}'::text[]
)
returns table(token uuid, status text, member_user_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_user_id uuid;
  v_token uuid;
  v_sites text[];
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if v_email = '' or position('@' in v_email) < 2 then
    raise exception 'Enter a valid email address';
  end if;

  if p_role not in ('manager','dispatcher','viewer') then
    raise exception 'Invalid team role';
  end if;

  select coalesce(array_agg(distinct upper(btrim(x))) filter (where btrim(x) <> ''), '{}'::text[])
    into v_sites
  from unnest(coalesce(p_site_scope,'{}'::text[])) as x;

  select p.id into v_user_id
  from public.profiles p
  where lower(p.email)=v_email
  limit 1;

  if v_user_id is not null then
    if exists (
      select 1 from public.organization_members om
      where om.user_id=v_user_id and om.organization_id <> p_organization_id
    ) then
      raise exception 'This account already belongs to another workspace';
    end if;

    insert into public.organization_members(organization_id,user_id,role,site_scope)
    values(p_organization_id,v_user_id,p_role,v_sites)
    on conflict (organization_id,user_id) do update
      set role=excluded.role, site_scope=excluded.site_scope;

    update public.workspace_invites
       set status='accepted', accepted_at=now(), accepted_by=v_user_id
     where organization_id=p_organization_id and lower(email)=v_email and status='pending';

    return query select null::uuid, 'accepted'::text, v_user_id;
    return;
  end if;

  update public.workspace_invites
     set status='cancelled'
   where organization_id=p_organization_id and lower(email)=v_email and status='pending';

  insert into public.workspace_invites(organization_id,email,role,site_scope,invited_by)
  values(p_organization_id,v_email,p_role,v_sites,auth.uid())
  returning workspace_invites.token into v_token;

  return query select v_token, 'pending'::text, null::uuid;
end;
$$;

create or replace function public.update_team_member(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text,
  p_site_scope text[] default '{}'::text[]
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_sites text[];
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if p_role not in ('manager','dispatcher','viewer') then
    raise exception 'Invalid team role';
  end if;

  if exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id and om.user_id=p_user_id and om.role in ('owner','admin')
  ) and not exists (select 1 from public.platform_admins pa where pa.user_id=auth.uid()) then
    raise exception 'Only the platform owner can modify an owner/admin member';
  end if;

  select coalesce(array_agg(distinct upper(btrim(x))) filter (where btrim(x) <> ''), '{}'::text[])
    into v_sites
  from unnest(coalesce(p_site_scope,'{}'::text[])) as x;

  update public.organization_members
     set role=p_role, site_scope=v_sites
   where organization_id=p_organization_id and user_id=p_user_id;

  return found;
end;
$$;

create or replace function public.remove_team_member(p_organization_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() = p_user_id then
    raise exception 'You cannot remove your own account from this workspace';
  end if;

  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id and om.user_id=p_user_id and om.role in ('owner','admin')
  ) and not exists (select 1 from public.platform_admins pa where pa.user_id=auth.uid()) then
    raise exception 'Only the platform owner can remove an owner/admin member';
  end if;

  delete from public.organization_members
   where organization_id=p_organization_id and user_id=p_user_id;
  return found;
end;
$$;

create or replace function public.cancel_team_invite(p_organization_id uuid, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.workspace_invites
     set status='cancelled'
   where organization_id=p_organization_id and token=p_token and status='pending';
  return found;
end;
$$;

create or replace function public.redeem_my_pending_invites()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email',''));
  v_count integer := 0;
  r record;
begin
  if auth.uid() is null or v_email='' then return 0; end if;

  for r in
    select * from public.workspace_invites wi
    where lower(wi.email)=v_email and wi.status='pending' and wi.expires_at>now()
    order by wi.created_at
  loop
    if exists (
      select 1 from public.organization_members om
      where om.user_id=auth.uid() and om.organization_id <> r.organization_id
    ) then
      continue;
    end if;

    insert into public.organization_members(organization_id,user_id,role,site_scope)
    values(r.organization_id,auth.uid(),r.role,r.site_scope)
    on conflict (organization_id,user_id) do update
      set role=excluded.role, site_scope=excluded.site_scope;

    update public.workspace_invites
       set status='accepted', accepted_at=now(), accepted_by=auth.uid()
     where token=r.token;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.list_team_members(uuid) from public;
revoke all on function public.list_team_invites(uuid) from public;
revoke all on function public.create_team_invite(uuid,text,text,text[]) from public;
revoke all on function public.update_team_member(uuid,uuid,text,text[]) from public;
revoke all on function public.remove_team_member(uuid,uuid) from public;
revoke all on function public.cancel_team_invite(uuid,uuid) from public;
revoke all on function public.redeem_my_pending_invites() from public;

grant execute on function public.list_team_members(uuid) to authenticated;
grant execute on function public.list_team_invites(uuid) to authenticated;
grant execute on function public.create_team_invite(uuid,text,text,text[]) to authenticated;
grant execute on function public.update_team_member(uuid,uuid,text,text[]) to authenticated;
grant execute on function public.remove_team_member(uuid,uuid) to authenticated;
grant execute on function public.cancel_team_invite(uuid,uuid) to authenticated;
grant execute on function public.redeem_my_pending_invites() to authenticated;
;

-- Source migration 20260917195828 r1b_billing_integrity
create unique index if not exists organizations_stripe_customer_uidx on public.organizations(stripe_customer_id) where stripe_customer_id is not null;
create unique index if not exists organizations_stripe_subscription_uidx on public.organizations(stripe_subscription_id) where stripe_subscription_id is not null;
;