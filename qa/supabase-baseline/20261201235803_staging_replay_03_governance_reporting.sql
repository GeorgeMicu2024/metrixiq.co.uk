-- Source migration 20260919190102 governance_v2
-- MetrixIQ Governance V2
-- Production-ready governance layer.

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid null references auth.users(id) on delete set null,
  event_type text not null,
  entity_type text not null,
  entity_id text null,
  driver_id uuid null references public.drivers(id) on delete set null,
  site text null,
  week_label text null,
  action text not null,
  before_data jsonb not null default '{}'::jsonb,
  after_data jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_events_org_created_idx on public.audit_events(organization_id, created_at desc);
create index if not exists audit_events_driver_created_idx on public.audit_events(driver_id, created_at desc);
create index if not exists audit_events_type_created_idx on public.audit_events(event_type, created_at desc);

alter table public.audit_events enable row level security;
revoke insert, update, delete on public.audit_events from authenticated;
grant select on public.audit_events to authenticated;

create table if not exists public.member_permission_overrides (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  permissions jsonb not null default '{}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
alter table public.member_permission_overrides enable row level security;
revoke all on public.member_permission_overrides from authenticated;

create table if not exists public.saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  view_type text not null,
  filters jsonb not null default '{}'::jsonb,
  columns jsonb not null default '[]'::jsonb,
  sort_config jsonb not null default '{}'::jsonb,
  is_default boolean not null default false,
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_views_name_check check (length(btrim(name)) between 1 and 80)
);
create index if not exists saved_views_org_type_idx on public.saved_views(organization_id, view_type, updated_at desc);
alter table public.saved_views enable row level security;
grant select, insert, update, delete on public.saved_views to authenticated;

create table if not exists public.driver_metric_overrides (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  week_label text not null,
  metric_key text not null,
  source_value numeric null,
  override_value numeric not null,
  reason text null,
  status text not null default 'active' check (status in ('active','reset')),
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  reset_by uuid null references auth.users(id) on delete set null,
  reset_at timestamptz null,
  reset_reason text null,
  metadata jsonb not null default '{}'::jsonb
);
create unique index if not exists driver_metric_overrides_active_unique
  on public.driver_metric_overrides(organization_id,driver_id,week_label,metric_key)
  where status='active';
create index if not exists driver_metric_overrides_org_week_idx
  on public.driver_metric_overrides(organization_id,week_label,status);
alter table public.driver_metric_overrides enable row level security;
revoke insert, update, delete on public.driver_metric_overrides from authenticated;
grant select on public.driver_metric_overrides to authenticated;

create or replace function private.permission_defaults(p_role text)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select case lower(coalesce(p_role,'viewer'))
    when 'owner' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

create or replace function private.has_workspace_permission(
  p_organization_id uuid,
  p_permission text
)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select
    private.is_platform_privileged()
    or exists (
      select 1
      from public.organization_members m
      left join public.member_permission_overrides o
        on o.organization_id=m.organization_id and o.user_id=m.user_id
      where m.organization_id=p_organization_id
        and m.user_id=(select auth.uid())
        and coalesce(
          case
            when o.permissions ? p_permission then (o.permissions->>p_permission)::boolean
            else null
          end,
          (private.permission_defaults(m.role)->>p_permission)::boolean,
          false
        )
    );
$$;

drop policy if exists audit_events_select on public.audit_events;
create policy audit_events_select on public.audit_events
for select to authenticated
using (private.has_workspace_permission(organization_id,'view_audit'));

drop policy if exists saved_views_select on public.saved_views;
create policy saved_views_select on public.saved_views
for select to authenticated
using (
  exists (
    select 1 from public.organization_members m
    where m.organization_id=saved_views.organization_id and m.user_id=(select auth.uid())
  )
  and (user_id=(select auth.uid()) or shared)
);
drop policy if exists saved_views_insert on public.saved_views;
create policy saved_views_insert on public.saved_views
for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists (
    select 1 from public.organization_members m
    where m.organization_id=saved_views.organization_id and m.user_id=(select auth.uid())
  )
);
drop policy if exists saved_views_update on public.saved_views;
create policy saved_views_update on public.saved_views
for update to authenticated
using (user_id=(select auth.uid()))
with check (user_id=(select auth.uid()));
drop policy if exists saved_views_delete on public.saved_views;
create policy saved_views_delete on public.saved_views
for delete to authenticated
using (user_id=(select auth.uid()));

drop policy if exists metric_overrides_select on public.driver_metric_overrides;
create policy metric_overrides_select on public.driver_metric_overrides
for select to authenticated
using (private.can_access_driver(organization_id,driver_id));

create or replace function public.write_audit_event(
  p_organization_id uuid,
  p_event_type text,
  p_entity_type text,
  p_entity_id text,
  p_action text,
  p_driver_id uuid default null,
  p_site text default null,
  p_week_label text default null,
  p_before_data jsonb default '{}'::jsonb,
  p_after_data jsonb default '{}'::jsonb,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
  ) and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if p_driver_id is not null and not private.can_access_driver(p_organization_id,p_driver_id)
     and not private.is_platform_privileged() then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  insert into public.audit_events(
    organization_id,actor_id,event_type,entity_type,entity_id,driver_id,site,week_label,
    action,before_data,after_data,metadata
  ) values (
    p_organization_id,(select auth.uid()),p_event_type,p_entity_type,p_entity_id,p_driver_id,
    p_site,p_week_label,p_action,coalesce(p_before_data,'{}'::jsonb),coalesce(p_after_data,'{}'::jsonb),
    coalesce(p_metadata,'{}'::jsonb)
  ) returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.list_audit_events(
  p_organization_id uuid,
  p_limit integer default 500
)
returns table(
  id uuid,actor_id uuid,actor_email text,actor_name text,event_type text,entity_type text,
  entity_id text,driver_id uuid,driver_name text,trid text,site text,week_label text,
  action text,before_data jsonb,after_data jsonb,metadata jsonb,created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_audit') then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select a.id,a.actor_id,p.email,p.full_name,a.event_type,a.entity_type,a.entity_id,
         a.driver_id,d.full_name,d.trid,coalesce(a.site,d.site),a.week_label,a.action,
         a.before_data,a.after_data,a.metadata,a.created_at
  from public.audit_events a
  left join public.profiles p on p.id=a.actor_id
  left join public.drivers d on d.id=a.driver_id
  where a.organization_id=p_organization_id
    and (a.driver_id is null or private.can_access_driver(a.organization_id,a.driver_id) or private.is_platform_privileged())
  order by a.created_at desc
  limit greatest(1,least(coalesce(p_limit,500),2000));
end;
$$;

create or replace function public.get_my_effective_permissions(p_organization_id uuid)
returns jsonb
language sql
stable security definer
set search_path to ''
as $$
  select case
    when private.is_platform_privileged() then private.permission_defaults('owner')
    else coalesce(
      (
        select private.permission_defaults(m.role) || coalesce(o.permissions,'{}'::jsonb)
        from public.organization_members m
        left join public.member_permission_overrides o
          on o.organization_id=m.organization_id and o.user_id=m.user_id
        where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
      ),
      '{}'::jsonb
    )
  end;
$$;

create or replace function public.list_workspace_permissions(p_organization_id uuid)
returns table(
  user_id uuid,email text,full_name text,role text,site_scope text[],
  permission_overrides jsonb,effective_permissions jsonb,updated_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team')
     and not private.has_workspace_permission(p_organization_id,'manage_permissions') then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select m.user_id,p.email,p.full_name,m.role,coalesce(m.site_scope,'{}'::text[]),
         coalesce(o.permissions,'{}'::jsonb),
         private.permission_defaults(m.role) || coalesce(o.permissions,'{}'::jsonb),
         o.updated_at
  from public.organization_members m
  left join public.profiles p on p.id=m.user_id
  left join public.member_permission_overrides o
    on o.organization_id=m.organization_id and o.user_id=m.user_id
  where m.organization_id=p_organization_id
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 when 'dispatcher' then 3 else 4 end,
           coalesce(p.full_name,p.email,'');
end;
$$;

create or replace function public.update_member_permission_overrides(
  p_organization_id uuid,
  p_user_id uuid,
  p_permissions jsonb
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_target_role text;
declare v_before jsonb;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_permissions') then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select role into v_target_role
  from public.organization_members
  where organization_id=p_organization_id and user_id=p_user_id;

  if v_target_role is null then raise exception 'Member not found'; end if;
  if v_target_role in ('owner','admin') and not private.is_platform_privileged() then
    raise exception 'Owner/admin permission overrides are protected';
  end if;

  select permissions into v_before
  from public.member_permission_overrides
  where organization_id=p_organization_id and user_id=p_user_id;

  insert into public.member_permission_overrides(organization_id,user_id,permissions,updated_by,updated_at)
  values (p_organization_id,p_user_id,coalesce(p_permissions,'{}'::jsonb),(select auth.uid()),now())
  on conflict (organization_id,user_id)
  do update set permissions=excluded.permissions,updated_by=excluded.updated_by,updated_at=now();

  perform public.write_audit_event(
    p_organization_id,'permission_change','organization_member',p_user_id::text,'Permission overrides updated',
    null,null,null,coalesce(v_before,'{}'::jsonb),coalesce(p_permissions,'{}'::jsonb),
    jsonb_build_object('target_user_id',p_user_id)
  );
end;
$$;

create or replace function public.set_driver_metric_override(
  p_organization_id uuid,
  p_driver_id uuid,
  p_week_label text,
  p_metric_key text,
  p_override_value numeric,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
declare v_source numeric;
declare v_before jsonb;
declare v_metric_row jsonb;
begin
  if not private.has_workspace_permission(p_organization_id,'edit_scorecards')
     or not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if p_metric_key not in ('mentor_score','dcr','dsc_dpmo','lor','pod','cc','ce_dpmo','cdf_dpmo','psb','delivered','concessions') then
    raise exception 'Unsupported metric';
  end if;

  select to_jsonb(dm) into v_metric_row
  from public.driver_metrics dm
  where dm.organization_id=p_organization_id and dm.driver_id=p_driver_id and dm.week_label=p_week_label
  order by dm.created_at desc limit 1;

  if v_metric_row is null then raise exception 'Driver metric row not found'; end if;
  v_source := nullif(v_metric_row->>p_metric_key,'')::numeric;

  select jsonb_build_object('override_value',override_value,'reason',reason,'status',status)
  into v_before
  from public.driver_metric_overrides
  where organization_id=p_organization_id and driver_id=p_driver_id and week_label=p_week_label
    and metric_key=p_metric_key and status='active'
  limit 1;

  update public.driver_metric_overrides
  set override_value=p_override_value,reason=p_reason,created_by=(select auth.uid()),created_at=now(),metadata=jsonb_build_object('updated',true)
  where organization_id=p_organization_id and driver_id=p_driver_id and week_label=p_week_label
    and metric_key=p_metric_key and status='active'
  returning id into v_id;

  if v_id is null then
    insert into public.driver_metric_overrides(
      organization_id,driver_id,week_label,metric_key,source_value,override_value,reason,status,created_by
    ) values (
      p_organization_id,p_driver_id,p_week_label,p_metric_key,v_source,p_override_value,p_reason,'active',(select auth.uid())
    ) returning id into v_id;
  end if;

  perform public.write_audit_event(
    p_organization_id,'metric_override','driver_metric_override',v_id::text,
    'Manual metric override set',p_driver_id,null,p_week_label,
    coalesce(v_before,jsonb_build_object('source_value',v_source)),
    jsonb_build_object('metric_key',p_metric_key,'override_value',p_override_value,'reason',p_reason),
    jsonb_build_object('metric_key',p_metric_key)
  );

  return v_id;
end;
$$;

create or replace function public.reset_driver_metric_override(
  p_override_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_row public.driver_metric_overrides%rowtype;
begin
  select * into v_row from public.driver_metric_overrides where id=p_override_id;
  if not found then raise exception 'Override not found'; end if;

  if not private.has_workspace_permission(v_row.organization_id,'reset_overrides')
     or not private.can_access_driver(v_row.organization_id,v_row.driver_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  update public.driver_metric_overrides
  set status='reset',reset_by=(select auth.uid()),reset_at=now(),reset_reason=p_reason
  where id=p_override_id;

  perform public.write_audit_event(
    v_row.organization_id,'metric_override_reset','driver_metric_override',v_row.id::text,
    'Metric override reset to source',v_row.driver_id,null,v_row.week_label,
    jsonb_build_object('metric_key',v_row.metric_key,'override_value',v_row.override_value),
    jsonb_build_object('metric_key',v_row.metric_key,'source_value',v_row.source_value,'reason',p_reason),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.list_metric_overrides(
  p_organization_id uuid,
  p_status text default null
)
returns table(
  id uuid,driver_id uuid,driver_name text,trid text,site text,week_label text,metric_key text,
  source_value numeric,override_value numeric,reason text,status text,created_by uuid,
  created_by_name text,created_at timestamptz,reset_by uuid,reset_at timestamptz,reset_reason text,metadata jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
  ) and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select o.id,o.driver_id,d.full_name,d.trid,d.site,o.week_label,o.metric_key,o.source_value,o.override_value,
         o.reason,o.status,o.created_by,p.full_name,o.created_at,o.reset_by,o.reset_at,o.reset_reason,o.metadata
  from public.driver_metric_overrides o
  join public.drivers d on d.id=o.driver_id
  left join public.profiles p on p.id=o.created_by
  where o.organization_id=p_organization_id
    and (p_status is null or o.status=p_status)
    and (private.can_access_driver(o.organization_id,o.driver_id) or private.is_platform_privileged())
  order by o.created_at desc;
end;
$$;

create or replace function public.bulk_open_coaching_cases(
  p_organization_id uuid,
  p_driver_ids uuid[],
  p_title text,
  p_reason text default null,
  p_metric text default null,
  p_priority text default 'medium',
  p_week_label text default null
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_driver uuid;
declare v_count integer:=0;
declare v_priority text;
begin
  if not private.has_workspace_permission(p_organization_id,'bulk_actions')
     or not private.has_workspace_permission(p_organization_id,'manage_coaching') then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  v_priority:=case when p_priority in ('low','medium','high','critical') then p_priority else 'medium' end;

  foreach v_driver in array coalesce(p_driver_ids,'{}'::uuid[])
  loop
    if private.can_access_driver(p_organization_id,v_driver) and not exists (
      select 1 from public.coaching_cases c
      where c.organization_id=p_organization_id and c.driver_id=v_driver and c.status<>'closed'
        and c.metadata->>'bulk_week'=coalesce(p_week_label,'')
        and c.title=coalesce(nullif(btrim(p_title),''),'Bulk coaching action')
    ) then
      insert into public.coaching_cases(
        organization_id,driver_id,title,reason,metric,priority,status,created_by,due_at,follow_up_at,metadata
      ) values (
        p_organization_id,v_driver,coalesce(nullif(btrim(p_title),''),'Bulk coaching action'),
        nullif(btrim(p_reason),''),nullif(btrim(p_metric),''),v_priority,'open',(select auth.uid()),
        now()+interval '7 days',now()+interval '7 days',
        jsonb_build_object('source','bulk_action','bulk_week',coalesce(p_week_label,''))
      );
      v_count:=v_count+1;
    end if;
  end loop;

  perform public.write_audit_event(
    p_organization_id,'bulk_coaching','bulk_action',null,'Bulk coaching cases created',
    null,null,p_week_label,'{}'::jsonb,
    jsonb_build_object('requested',cardinality(coalesce(p_driver_ids,'{}'::uuid[])),'created',v_count,'title',p_title),
    jsonb_build_object('driver_ids',to_jsonb(coalesce(p_driver_ids,'{}'::uuid[])))
  );
  return v_count;
end;
$$;

create or replace function public.bulk_mark_drivers_reviewed(
  p_organization_id uuid,
  p_driver_ids uuid[],
  p_week_label text default null,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_driver uuid;
declare v_count integer:=0;
begin
  if not private.has_workspace_permission(p_organization_id,'bulk_actions') then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  foreach v_driver in array coalesce(p_driver_ids,'{}'::uuid[])
  loop
    if private.can_access_driver(p_organization_id,v_driver) then
      insert into public.audit_events(
        organization_id,actor_id,event_type,entity_type,entity_id,driver_id,week_label,action,metadata
      ) values (
        p_organization_id,(select auth.uid()),'driver_reviewed','driver',v_driver::text,v_driver,p_week_label,
        'Driver scorecard reviewed',jsonb_build_object('note',p_note)
      );
      v_count:=v_count+1;
    end if;
  end loop;

  return v_count;
end;
$$;

grant execute on function public.write_audit_event(uuid,text,text,text,text,uuid,text,text,jsonb,jsonb,jsonb) to authenticated;
grant execute on function public.list_audit_events(uuid,integer) to authenticated;
grant execute on function public.get_my_effective_permissions(uuid) to authenticated;
grant execute on function public.list_workspace_permissions(uuid) to authenticated;
grant execute on function public.update_member_permission_overrides(uuid,uuid,jsonb) to authenticated;
grant execute on function public.set_driver_metric_override(uuid,uuid,text,text,numeric,text) to authenticated;
grant execute on function public.reset_driver_metric_override(uuid,text) to authenticated;
grant execute on function public.list_metric_overrides(uuid,text) to authenticated;
grant execute on function public.bulk_open_coaching_cases(uuid,uuid[],text,text,text,text,text) to authenticated;
grant execute on function public.bulk_mark_drivers_reviewed(uuid,uuid[],text,text) to authenticated;
;

-- Source migration 20260919193123 manager_intelligence_v3
-- MetrixIQ Manager Intelligence V3
-- Manager Control Center V2, Notifications V2, Coaching V3 and safe Import Center rollback.

create table if not exists public.manager_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid null references public.drivers(id) on delete cascade,
  site text null,
  source_type text not null default 'manual',
  source_id text null,
  dedupe_key text not null,
  title text not null,
  detail text null,
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','in_progress','done','dismissed')),
  assigned_to uuid null references auth.users(id) on delete set null,
  due_at timestamptz null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz null,
  unique (organization_id, dedupe_key)
);

create index if not exists manager_tasks_org_status_idx
  on public.manager_tasks(organization_id,status,priority,updated_at desc);
create index if not exists manager_tasks_driver_idx
  on public.manager_tasks(driver_id,updated_at desc);

alter table public.manager_tasks enable row level security;
revoke insert, update, delete on public.manager_tasks from authenticated;
grant select on public.manager_tasks to authenticated;

drop policy if exists manager_tasks_select on public.manager_tasks;
create policy manager_tasks_select on public.manager_tasks
for select to authenticated
using (
  (
    public.is_workspace_member(organization_id)
    or private.is_platform_privileged()
  )
  and (
    driver_id is null
    or private.can_access_driver(organization_id,driver_id)
    or private.is_platform_privileged()
  )
  and (
    site is null
    or private.can_access_site(organization_id,site)
    or private.is_platform_privileged()
  )
);

create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid null references public.drivers(id) on delete cascade,
  site text null,
  category text not null,
  severity text not null default 'medium' check (severity in ('info','low','medium','high','critical')),
  title text not null,
  message text null,
  status text not null default 'unread' check (status in ('unread','read','reviewed','dismissed')),
  source_type text null,
  source_id text null,
  dedupe_key text not null,
  action_target text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  read_at timestamptz null,
  reviewed_at timestamptz null,
  unique (organization_id,dedupe_key)
);

create index if not exists notification_events_org_status_idx
  on public.notification_events(organization_id,status,severity,created_at desc);
create index if not exists notification_events_driver_idx
  on public.notification_events(driver_id,created_at desc);

alter table public.notification_events enable row level security;
revoke insert, update, delete on public.notification_events from authenticated;
grant select on public.notification_events to authenticated;

drop policy if exists notification_events_select on public.notification_events;
create policy notification_events_select on public.notification_events
for select to authenticated
using (
  (
    public.is_workspace_member(organization_id)
    or private.is_platform_privileged()
  )
  and (
    driver_id is null
    or private.can_access_driver(organization_id,driver_id)
    or private.is_platform_privileged()
  )
  and (
    site is null
    or private.can_access_site(organization_id,site)
    or private.is_platform_privileged()
  )
);

create or replace function private.driver_point_score(
  p_mentor numeric,
  p_dcr numeric,
  p_dsc numeric,
  p_lor numeric,
  p_pod numeric,
  p_cc numeric,
  p_ce numeric,
  p_cdf numeric,
  p_psb numeric,
  p_raw jsonb
)
returns numeric
language plpgsql
immutable
set search_path to ''
as $$
declare
  v_score numeric := 0;
  v_dcr numeric;
  v_pod numeric;
  v_cc numeric;
  v_scorecard_source boolean := false;
begin
  select exists (
    select 1
    from jsonb_array_elements_text(coalesce(p_raw->'source_files','[]'::jsonb)) as f(value)
    where lower(f.value) like '%scorecard%'
  ) into v_scorecard_source;

  if p_mentor is not null then
    v_score := v_score + case
      when p_mentor >= 849 then 17
      when p_mentor >= 825 then 15
      when p_mentor >= 810 then 10
      when p_mentor >= 800 then 8
      when p_mentor >= 780 then 5
      else 0 end;
  end if;

  if p_dcr is not null then
    v_dcr := case when p_dcr > 1 then p_dcr/100 else p_dcr end;
    v_score := v_score + case
      when v_dcr >= .999 then 17
      when v_dcr >= .992 then 15
      when v_dcr >= .9885 then 10
      when v_dcr >= .986 then 5
      else 0 end;
  end if;

  if p_dsc is not null then
    v_score := v_score + case
      when p_dsc < .01 then 17
      when p_dsc <= 550 then 15
      when p_dsc <= 650 then 10
      when p_dsc <= 965 then 5
      else 0 end;
  end if;

  if p_lor is not null and p_lor = 0 then v_score := v_score + 6; end if;

  if p_pod is not null then
    v_pod := case when p_pod > 1 then p_pod/100 else p_pod end;
    v_score := v_score + case
      when v_pod >= .9999 then 8
      when v_pod >= .99 then 7
      when v_pod >= .985 then 5
      when v_pod >= .97 then 3
      else 0 end;
  end if;

  if p_cc is not null then
    v_cc := case when p_cc > 1 then p_cc/100 else p_cc end;
    v_score := v_score + case
      when v_cc >= .999 then 8
      when v_cc >= .99 then 7
      when v_cc >= .96 then 5
      when v_cc >= .95 then 1
      else 0 end;
  end if;

  if p_ce is not null and p_ce <= 0 then v_score := v_score + 10; end if;

  if p_cdf is null then
    if v_scorecard_source then v_score := v_score + 10; end if;
  else
    v_score := v_score + case
      when p_cdf <= 4420 then 10
      when p_cdf <= 5420 then 5
      when p_cdf <= 6420 then 3
      else 0 end;
  end if;

  if p_psb is null then
    if v_scorecard_source then v_score := v_score + 7; end if;
  elsif p_psb = 0 then
    v_score := v_score + 7;
  end if;

  return v_score;
end;
$$;

create or replace function private.score_tier_rank(p_score numeric)
returns integer
language sql
immutable
set search_path to ''
as $$
  select case
    when p_score is null then 5
    when p_score < 50 then 4
    when p_score < 70 then 3
    when p_score < 85 then 2
    when p_score < 93 then 1
    else 0
  end;
$$;

create or replace function public.refresh_manager_tasks(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer := 0;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  insert into public.manager_tasks(
    organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,
    priority,status,due_at,metadata,created_by,updated_at
  )
  select
    a.organization_id,a.driver_id,a.site,'performance_alert',a.id::text,'alert:'||a.id::text,
    a.title,a.message,
    case when a.severity in ('critical','high','medium','low') then a.severity else 'medium' end,
    'open',now()+interval '3 days',
    jsonb_build_object('metric',a.metric,'period_label',a.period_label,'alert_type',a.alert_type),
    (select auth.uid()),now()
  from public.performance_alerts a
  where a.organization_id=p_organization_id and a.status<>'resolved'
    and (private.is_platform_privileged() or a.driver_id is null or private.can_access_driver(a.organization_id,a.driver_id))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,detail=excluded.detail,priority=excluded.priority,site=excluded.site,
        metadata=excluded.metadata,updated_at=now();
  get diagnostics v_count = row_count;

  insert into public.manager_tasks(
    organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,
    priority,status,due_at,metadata,created_by,updated_at
  )
  select
    c.organization_id,c.driver_id,d.site,'coaching_case',c.id::text,'coaching:'||c.id::text,
    case when c.due_at < now() then 'Coaching follow-up overdue' else 'Coaching follow-up due soon' end,
    c.title,
    case when c.due_at < now() then 'high' else coalesce(c.priority,'medium') end,
    'open',c.due_at,
    jsonb_build_object('case_status',c.status,'metric',c.metric,'assigned_to',c.assigned_to),
    (select auth.uid()),now()
  from public.coaching_cases c
  join public.drivers d on d.id=c.driver_id
  where c.organization_id=p_organization_id
    and c.status<>'closed'
    and c.due_at is not null
    and c.due_at <= now()+interval '3 days'
    and (private.is_platform_privileged() or private.can_access_driver(c.organization_id,c.driver_id))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,detail=excluded.detail,priority=excluded.priority,due_at=excluded.due_at,
        metadata=excluded.metadata,updated_at=now();

  insert into public.manager_tasks(
    organization_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,metadata,created_by,updated_at
  )
  select
    u.organization_id,u.site,'data_quality',coalesce(u.site,'workspace'),
    'unmatched:'||coalesce(u.site,'workspace'),
    'Resolve unmatched driver evidence',
    count(*)::text||' imported record'||case when count(*)=1 then '' else 's' end||' need identity resolution.',
    case when count(*)>=20 then 'high' else 'medium' end,
    'open',
    jsonb_build_object('unmatched_count',count(*)),
    (select auth.uid()),now()
  from public.unmatched_driver_records u
  where u.organization_id=p_organization_id and u.status='open'
    and (private.is_platform_privileged() or u.site is null or private.can_access_site(u.organization_id,u.site))
  group by u.organization_id,u.site
  on conflict (organization_id,dedupe_key) do update
    set detail=excluded.detail,priority=excluded.priority,metadata=excluded.metadata,updated_at=now();

  insert into public.manager_tasks(
    organization_id,source_type,source_id,dedupe_key,title,detail,priority,status,metadata,created_by,updated_at
  )
  select
    i.organization_id,'import',i.id::text,'import:'||i.id::text,
    'Import failed: '||i.file_name,
    coalesce(i.error_message,'Review the failed import before retrying.'),
    'high','open',
    jsonb_build_object('report_type',i.detected_report_type,'created_at',i.created_at),
    (select auth.uid()),now()
  from public.imports i
  where i.organization_id=p_organization_id
    and i.status='failed'
    and i.created_at >= now()-interval '30 days'
    and coalesce((i.metadata->>'rolled_back')::boolean,false)=false
  on conflict (organization_id,dedupe_key) do update
    set detail=excluded.detail,metadata=excluded.metadata,updated_at=now();

  update public.manager_tasks t
  set status='done',completed_at=coalesce(completed_at,now()),updated_at=now()
  where t.organization_id=p_organization_id and t.status in ('open','in_progress')
    and (
      (t.source_type='performance_alert' and not exists (
        select 1 from public.performance_alerts a
        where a.id::text=t.source_id and a.organization_id=t.organization_id and a.status<>'resolved'
      ))
      or
      (t.source_type='coaching_case' and not exists (
        select 1 from public.coaching_cases c
        where c.id::text=t.source_id and c.organization_id=t.organization_id and c.status<>'closed'
      ))
      or
      (t.source_type='data_quality' and not exists (
        select 1 from public.unmatched_driver_records u
        where u.organization_id=t.organization_id and u.status='open'
          and coalesce(u.site,'workspace')=coalesce(t.site,'workspace')
      ))
    );

  return v_count;
end;
$$;

create or replace function public.list_manager_tasks(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 500
)
returns table(
  id uuid,driver_id uuid,driver_name text,trid text,site text,source_type text,source_id text,
  dedupe_key text,title text,detail text,priority text,status text,assigned_to uuid,assigned_name text,
  due_at timestamptz,metadata jsonb,created_at timestamptz,updated_at timestamptz,completed_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select t.id,t.driver_id,d.full_name,d.trid,coalesce(t.site,d.site),t.source_type,t.source_id,
         t.dedupe_key,t.title,t.detail,t.priority,t.status,t.assigned_to,p.full_name,
         t.due_at,t.metadata,t.created_at,t.updated_at,t.completed_at
  from public.manager_tasks t
  left join public.drivers d on d.id=t.driver_id
  left join public.profiles p on p.id=t.assigned_to
  where t.organization_id=p_organization_id
    and (p_status is null or t.status=p_status)
    and (t.driver_id is null or private.is_platform_privileged() or private.can_access_driver(t.organization_id,t.driver_id))
    and (t.site is null or private.is_platform_privileged() or private.can_access_site(t.organization_id,t.site))
  order by case t.priority when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
           case when t.due_at is not null and t.due_at<now() then 0 else 1 end,
           t.due_at nulls last,t.updated_at desc
  limit greatest(1,least(coalesce(p_limit,500),2000));
end;
$$;

create or replace function public.create_manager_task_from_signal(
  p_organization_id uuid,
  p_driver_id uuid,
  p_site text,
  p_source_type text,
  p_source_id text,
  p_dedupe_key text,
  p_title text,
  p_detail text default null,
  p_priority text default 'medium',
  p_due_at timestamptz default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_driver_id is not null and not private.is_platform_privileged()
     and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  insert into public.manager_tasks(
    organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,
    due_at,metadata,created_by
  ) values (
    p_organization_id,p_driver_id,nullif(upper(btrim(coalesce(p_site,''))),''),coalesce(nullif(p_source_type,''),'signal'),
    p_source_id,coalesce(nullif(p_dedupe_key,''),gen_random_uuid()::text),
    coalesce(nullif(btrim(p_title),''),'Management action'),p_detail,
    case when p_priority in ('low','medium','high','critical') then p_priority else 'medium' end,
    'open',p_due_at,coalesce(p_metadata,'{}'::jsonb),(select auth.uid())
  )
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,detail=excluded.detail,priority=excluded.priority,
        metadata=public.manager_tasks.metadata||excluded.metadata,updated_at=now()
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.update_manager_task(
  p_task_id uuid,
  p_status text default null,
  p_assigned_to uuid default null,
  p_due_at timestamptz default null,
  p_detail text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_task public.manager_tasks%rowtype;
declare v_before jsonb;
begin
  select * into v_task from public.manager_tasks where id=p_task_id;
  if not found then raise exception 'Manager task not found'; end if;

  if not private.has_workspace_permission(v_task.organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if v_task.driver_id is not null and not private.is_platform_privileged()
     and not private.can_access_driver(v_task.organization_id,v_task.driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;
  if p_status is not null and p_status not in ('open','in_progress','done','dismissed') then
    raise exception 'Invalid task status';
  end if;

  v_before := to_jsonb(v_task);

  update public.manager_tasks
  set status=coalesce(p_status,status),
      assigned_to=case when p_assigned_to is not null then p_assigned_to else assigned_to end,
      due_at=coalesce(p_due_at,due_at),
      detail=coalesce(p_detail,detail),
      completed_at=case
        when coalesce(p_status,status) in ('done','dismissed') then coalesce(completed_at,now())
        when p_status is not null then null
        else completed_at end,
      updated_at=now()
  where id=p_task_id;

  perform public.write_audit_event(
    v_task.organization_id,'manager_task_update','manager_task',p_task_id::text,'Manager task updated',
    v_task.driver_id,v_task.site,null,v_before,
    (select to_jsonb(t) from public.manager_tasks t where t.id=p_task_id),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.review_manager_signal(
  p_organization_id uuid,
  p_driver_id uuid,
  p_site text,
  p_week_label text,
  p_signal_key text,
  p_title text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  perform public.write_audit_event(
    p_organization_id,'manager_signal_reviewed','management_signal',p_signal_key,
    coalesce(nullif(p_title,''),'Management signal reviewed'),
    p_driver_id,p_site,p_week_label,'{}'::jsonb,
    jsonb_build_object('reviewed',true,'note',p_note),
    jsonb_build_object('signal_key',p_signal_key)
  );
end;
$$;

create or replace function public.list_coaching_assignees(p_organization_id uuid)
returns table(user_id uuid,email text,full_name text,role text,site_scope text[])
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.has_workspace_permission(p_organization_id,'manage_team')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select m.user_id,p.email,p.full_name,m.role,coalesce(m.site_scope,'{}'::text[])
  from public.organization_members m
  left join public.profiles p on p.id=m.user_id
  where m.organization_id=p_organization_id
    and m.role in ('owner','admin','manager','dispatcher')
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 else 3 end,
           coalesce(p.full_name,p.email,'');
end;
$$;

create or replace function public.open_coaching_case_direct(
  p_organization_id uuid,
  p_driver_id uuid,
  p_title text,
  p_reason text default null,
  p_metric text default null,
  p_priority text default 'medium',
  p_period_label text default null,
  p_signal_key text default null,
  p_template_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
declare v_site text;
begin
  if p_driver_id is null then raise exception 'Driver is required'; end if;
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  if p_signal_key is not null then
    select c.id into v_id
    from public.coaching_cases c
    where c.organization_id=p_organization_id and c.driver_id=p_driver_id and c.status<>'closed'
      and c.metadata->>'signal_key'=p_signal_key
    order by c.created_at desc limit 1;
    if v_id is not null then return v_id; end if;
  end if;

  select site into v_site from public.drivers where id=p_driver_id and organization_id=p_organization_id;

  insert into public.coaching_cases(
    organization_id,driver_id,title,reason,metric,priority,status,created_by,due_at,follow_up_at,metadata
  ) values (
    p_organization_id,p_driver_id,coalesce(nullif(btrim(p_title),''),'Performance coaching'),
    nullif(btrim(p_reason),''),nullif(btrim(p_metric),''),
    case when p_priority in ('low','medium','high','critical') then p_priority else 'medium' end,
    'open',(select auth.uid()),now()+interval '7 days',now()+interval '7 days',
    coalesce(p_metadata,'{}'::jsonb)||jsonb_build_object(
      'source','coaching_v3','signal_key',p_signal_key,'period_label',p_period_label,'template_id',p_template_id
    )
  ) returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'coaching_created','coaching_case',v_id::text,'Coaching case created',
    p_driver_id,v_site,p_period_label,'{}'::jsonb,
    jsonb_build_object('title',p_title,'metric',p_metric,'priority',p_priority,'template_id',p_template_id),
    jsonb_build_object('signal_key',p_signal_key)
  );

  return v_id;
end;
$$;

create or replace function public.update_coaching_case(
  p_case_id uuid,
  p_status text default null,
  p_priority text default null,
  p_assigned_to uuid default null,
  p_due_at timestamptz default null,
  p_follow_up_at timestamptz default null,
  p_outcome text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_case public.coaching_cases%rowtype;
  v_site text;
  v_before jsonb;
begin
  select * into v_case from public.coaching_cases where id=p_case_id;
  if not found then raise exception 'Coaching case not found'; end if;

  if not private.has_workspace_permission(v_case.organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if not private.is_platform_privileged() and not private.can_access_driver(v_case.organization_id,v_case.driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  if p_status is not null and p_status not in ('open','assigned','acknowledged','follow_up','improved','not_improved','closed') then
    raise exception 'Invalid coaching status';
  end if;
  if p_priority is not null and p_priority not in ('low','medium','high','critical') then
    raise exception 'Invalid coaching priority';
  end if;

  v_before:=to_jsonb(v_case);
  select site into v_site from public.drivers where id=v_case.driver_id;

  update public.coaching_cases
  set status=coalesce(p_status,status),
      priority=coalesce(p_priority,priority),
      assigned_to=case when p_assigned_to is not null then p_assigned_to else assigned_to end,
      due_at=coalesce(p_due_at,due_at),
      follow_up_at=coalesce(p_follow_up_at,follow_up_at),
      outcome=coalesce(p_outcome,outcome),
      acknowledged_at=case when coalesce(p_status,status)='acknowledged' and acknowledged_at is null then now() else acknowledged_at end,
      closed_at=case
        when coalesce(p_status,status)='closed' and closed_at is null then now()
        when p_status is not null and p_status<>'closed' then null
        else closed_at end,
      updated_at=now()
  where id=p_case_id;

  perform public.write_audit_event(
    v_case.organization_id,'coaching_updated','coaching_case',p_case_id::text,'Coaching case updated',
    v_case.driver_id,v_site,v_case.metadata->>'period_label',v_before,
    (select to_jsonb(c) from public.coaching_cases c where c.id=p_case_id),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.evaluate_coaching_case_improvement(p_case_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_case public.coaching_cases%rowtype;
  v_baseline public.driver_metrics%rowtype;
  v_follow public.driver_metrics%rowtype;
  v_baseline_value numeric;
  v_follow_value numeric;
  v_delta numeric;
  v_improved boolean;
  v_higher_better boolean := true;
  v_metric text;
begin
  select * into v_case from public.coaching_cases where id=p_case_id;
  if not found then raise exception 'Coaching case not found'; end if;

  if not public.is_workspace_member(v_case.organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.is_platform_privileged() and not private.can_access_driver(v_case.organization_id,v_case.driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  select * into v_baseline
  from public.driver_metrics dm
  where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id
    and (
      (v_case.metadata->>'period_label' is not null and dm.week_label=v_case.metadata->>'period_label')
      or (v_case.metadata->>'period_label' is null and dm.period_end<=v_case.created_at::date)
    )
  order by case when dm.week_label=v_case.metadata->>'period_label' then 0 else 1 end,
           dm.period_end desc nulls last,dm.created_at desc
  limit 1;

  if v_baseline.id is null then
    select * into v_baseline
    from public.driver_metrics dm
    where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id
    order by dm.period_end asc nulls last,dm.created_at asc
    limit 1;
  end if;

  if v_baseline.id is null then
    return jsonb_build_object('improved',null,'label','No baseline','detail','No driver metric period is available for this case.');
  end if;

  select * into v_follow
  from public.driver_metrics dm
  where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id
    and (
      coalesce(dm.period_end,dm.period_start) > coalesce(v_baseline.period_end,v_baseline.period_start)
      or (coalesce(dm.period_end,dm.period_start)=coalesce(v_baseline.period_end,v_baseline.period_start) and dm.created_at>v_baseline.created_at)
    )
  order by dm.period_end asc nulls last,dm.created_at asc
  limit 1;

  if v_follow.id is null then
    return jsonb_build_object(
      'improved',null,'label','Waiting for next week','baseline_week',v_baseline.week_label,
      'detail','Import the next driver period to evaluate this coaching outcome automatically.'
    );
  end if;

  v_metric:=lower(coalesce(v_case.metric,''));
  if v_metric like '%fico%' or v_metric like '%mentor%' then
    v_baseline_value:=coalesce(v_baseline.mentor_score,v_baseline.ementor,v_baseline.fico);
    v_follow_value:=coalesce(v_follow.mentor_score,v_follow.ementor,v_follow.fico);
  elsif v_metric='dcr' or v_metric like '%dcr%' then
    v_baseline_value:=v_baseline.dcr; v_follow_value:=v_follow.dcr;
  elsif v_metric='pod' or v_metric like '%pod%' then
    v_baseline_value:=v_baseline.pod; v_follow_value:=v_follow.pod;
  elsif v_metric='cc' or v_metric like '%contact%' then
    v_baseline_value:=v_baseline.cc; v_follow_value:=v_follow.cc;
  elsif v_metric like '%concession%' then
    v_baseline_value:=v_baseline.concessions; v_follow_value:=v_follow.concessions; v_higher_better:=false;
  elsif v_metric like '%dsc%' then
    v_baseline_value:=v_baseline.dsc_dpmo; v_follow_value:=v_follow.dsc_dpmo; v_higher_better:=false;
  elsif v_metric like '%lor%' then
    v_baseline_value:=v_baseline.lor; v_follow_value:=v_follow.lor; v_higher_better:=false;
  elsif v_metric like '%cdf%' then
    v_baseline_value:=v_baseline.cdf_dpmo; v_follow_value:=v_follow.cdf_dpmo; v_higher_better:=false;
  elsif v_metric like '%score%' or v_metric like '%tier%' or v_metric='' then
    v_baseline_value:=private.driver_point_score(
      coalesce(v_baseline.mentor_score,v_baseline.ementor,v_baseline.fico),v_baseline.dcr,v_baseline.dsc_dpmo,
      v_baseline.lor,v_baseline.pod,v_baseline.cc,v_baseline.ce_dpmo,v_baseline.cdf_dpmo,v_baseline.psb,v_baseline.raw_data
    );
    v_follow_value:=private.driver_point_score(
      coalesce(v_follow.mentor_score,v_follow.ementor,v_follow.fico),v_follow.dcr,v_follow.dsc_dpmo,
      v_follow.lor,v_follow.pod,v_follow.cc,v_follow.ce_dpmo,v_follow.cdf_dpmo,v_follow.psb,v_follow.raw_data
    );
  else
    v_baseline_value:=private.driver_point_score(
      coalesce(v_baseline.mentor_score,v_baseline.ementor,v_baseline.fico),v_baseline.dcr,v_baseline.dsc_dpmo,
      v_baseline.lor,v_baseline.pod,v_baseline.cc,v_baseline.ce_dpmo,v_baseline.cdf_dpmo,v_baseline.psb,v_baseline.raw_data
    );
    v_follow_value:=private.driver_point_score(
      coalesce(v_follow.mentor_score,v_follow.ementor,v_follow.fico),v_follow.dcr,v_follow.dsc_dpmo,
      v_follow.lor,v_follow.pod,v_follow.cc,v_follow.ce_dpmo,v_follow.cdf_dpmo,v_follow.psb,v_follow.raw_data
    );
  end if;

  if v_baseline_value is null or v_follow_value is null then
    return jsonb_build_object(
      'improved',null,'label','Insufficient metric evidence','baseline_week',v_baseline.week_label,
      'follow_up_week',v_follow.week_label,'detail','The coached metric is missing in one of the comparison periods.'
    );
  end if;

  v_delta:=v_follow_value-v_baseline_value;
  v_improved:=case when v_higher_better then v_delta>0 else v_delta<0 end;

  return jsonb_build_object(
    'improved',v_improved,
    'label',case when v_improved then 'Improved next week' when v_delta=0 then 'No change' else 'Not improved yet' end,
    'baseline_week',v_baseline.week_label,'follow_up_week',v_follow.week_label,
    'baseline_value',v_baseline_value,'follow_up_value',v_follow_value,'delta',v_delta,
    'detail',case when v_higher_better then 'Higher is better for this coached metric.' else 'Lower is better for this coached metric.' end
  );
end;
$$;

create or replace function public.refresh_notification_events(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer:=0;
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select
    a.organization_id,a.driver_id,a.site,'performance',
    case when a.severity in ('critical','high','medium','low') then a.severity else 'medium' end,
    a.title,a.message,'unread','performance_alert',a.id::text,'alert:'||a.id::text,'coaching',
    jsonb_build_object('metric',a.metric,'period_label',a.period_label,'actual',a.actual_value,'threshold',a.threshold),
    now()
  from public.performance_alerts a
  where a.organization_id=p_organization_id and a.status<>'resolved'
    and (private.is_platform_privileged() or a.driver_id is null or private.can_access_driver(a.organization_id,a.driver_id))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,message=excluded.message,severity=excluded.severity,site=excluded.site,
        metadata=excluded.metadata,updated_at=now();
  get diagnostics v_count=row_count;

  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select
    c.organization_id,c.driver_id,d.site,'coaching',
    case when c.due_at<now() then 'high' else 'medium' end,
    case when c.due_at<now() then 'Coaching overdue' else 'Coaching due soon' end,
    c.title,'unread','coaching_case',c.id::text,'coaching:'||c.id::text,'coaching',
    jsonb_build_object('due_at',c.due_at,'case_status',c.status,'metric',c.metric),now()
  from public.coaching_cases c
  join public.drivers d on d.id=c.driver_id
  where c.organization_id=p_organization_id and c.status<>'closed' and c.due_at is not null
    and c.due_at<=now()+interval '1 day'
    and (private.is_platform_privileged() or private.can_access_driver(c.organization_id,c.driver_id))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  insert into public.notification_events(
    organization_id,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select i.organization_id,'imports','high','Import failed',i.file_name||': '||coalesce(i.error_message,'Review required'),
         'unread','import',i.id::text,'import-failed:'||i.id::text,'imports',
         jsonb_build_object('report_type',i.detected_report_type),now()
  from public.imports i
  where i.organization_id=p_organization_id and i.status='failed'
    and i.created_at>=now()-interval '14 days'
    and coalesce((i.metadata->>'rolled_back')::boolean,false)=false
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,metadata=excluded.metadata,updated_at=now();

  insert into public.notification_events(
    organization_id,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select i.organization_id,'imports','low','Scorecard imported',
         i.file_name||' was stored successfully.','unread','import',i.id::text,'scorecard-import:'||i.id::text,'driver-scorecards',
         jsonb_build_object('report_type',i.detected_report_type,'period_end',i.period_end),now()
  from public.imports i
  where i.organization_id=p_organization_id and i.status='complete'
    and lower(coalesce(i.detected_report_type,'')) like '%scorecard%'
    and i.created_at>=now()-interval '7 days'
    and coalesce((i.metadata->>'rolled_back')::boolean,false)=false
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,metadata=excluded.metadata,updated_at=now();

  insert into public.notification_events(
    organization_id,site,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select u.organization_id,u.site,'data_quality',
         case when count(*)>=20 then 'high' else 'medium' end,
         'Unmatched driver evidence',
         count(*)::text||' imported record'||case when count(*)=1 then '' else 's' end||' need identity resolution.',
         'unread','unmatched',coalesce(u.site,'workspace'),'unmatched:'||coalesce(u.site,'workspace'),'data-quality',
         jsonb_build_object('count',count(*)),now()
  from public.unmatched_driver_records u
  where u.organization_id=p_organization_id and u.status='open'
    and (private.is_platform_privileged() or u.site is null or private.can_access_site(u.organization_id,u.site))
  group by u.organization_id,u.site
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.trid,d.site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn,
           private.driver_point_score(
             coalesce(dm.mentor_score,dm.ementor,dm.fico),dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,
             dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
           ) as point_score
    from public.driver_metrics dm
    join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  ), latest as (
    select * from ranked where rn=1
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,site,'scorecard',
         case when point_score<50 then 'critical' else 'high' end,
         case when point_score<50 then 'Poor driver scorecard' else 'Fair driver scorecard' end,
         full_name||' has Total Score '||round(point_score)::text||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'tier:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('score',point_score,'week_label',week_label),now()
  from latest
  where point_score<70
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.trid,d.site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn
    from public.driver_metrics dm
    join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,site,'fico',
         case when coalesce(mentor_score,ementor,fico)<780 then 'critical'
              when coalesce(mentor_score,ementor,fico)<800 then 'high' else 'medium' end,
         'FICO below 815',
         full_name||' is at '||round(coalesce(mentor_score,ementor,fico))::text||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'fico:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('actual',coalesce(mentor_score,ementor,fico),'target',815,'week_label',week_label),now()
  from ranked where rn=1 and coalesce(mentor_score,ementor,fico)<815
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn
    from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,site,'concessions',
         case when concessions>=5 then 'critical' when concessions>=3 then 'high' else 'medium' end,
         'Concessions require review',
         full_name||' has '||round(concessions)::text||' concession'||case when concessions=1 then '' else 's' end||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'concessions:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('actual',concessions,'week_label',week_label),now()
  from ranked where rn=1 and concessions>0
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn,
           private.driver_point_score(
             coalesce(dm.mentor_score,dm.ementor,dm.fico),dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,
             dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
           ) as point_score
    from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  ), paired as (
    select a.organization_id,a.driver_id,a.full_name,a.site,a.week_label as current_week,a.point_score as current_score,
           b.week_label as previous_week,b.point_score as previous_score
    from ranked a join ranked b on b.driver_id=a.driver_id and b.rn=2
    where a.rn=1
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,site,'scorecard','high','Driver dropped a scorecard tier',
         full_name||' moved from score '||round(previous_score)::text||' to '||round(current_score)::text||'.',
         'unread','driver_metric',driver_id::text,'tier-drop:'||driver_id::text||':'||coalesce(current_week,'current'),'coaching',
         jsonb_build_object('previous_score',previous_score,'current_score',current_score,'previous_week',previous_week,'current_week',current_week),now()
  from paired
  where private.score_tier_rank(current_score)>private.score_tier_rank(previous_score)
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select s.*,
           row_number() over(partition by s.site order by s.year desc,s.week desc,s.updated_at desc) as rn
    from public.site_scorecards s
    where s.organization_id=p_organization_id
  ), pair as (
    select a.organization_id,a.site,a.week_label,a.overall_score,b.week_label as previous_week,b.overall_score as previous_score
    from ranked a join ranked b on b.site=a.site and b.rn=2
    where a.rn=1
  )
  insert into public.notification_events(
    organization_id,site,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,site,'site',
         case when previous_score-overall_score>=5 then 'high' else 'medium' end,
         site||' site score dropped',
         'Overall score moved from '||round(previous_score,2)::text||' to '||round(overall_score,2)::text||'.',
         'unread','site_scorecard',site,'site-drop:'||site||':'||coalesce(week_label,'current'),'manager-control',
         jsonb_build_object('previous_score',previous_score,'current_score',overall_score,'previous_week',previous_week,'current_week',week_label),now()
  from pair
  where overall_score is not null and previous_score is not null and overall_score<previous_score
    and (private.is_platform_privileged() or private.can_access_site(organization_id,site))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  return v_count;
end;
$$;

create or replace function public.list_notification_events(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 200
)
returns table(
  id uuid,driver_id uuid,driver_name text,trid text,site text,category text,severity text,
  title text,message text,status text,source_type text,source_id text,action_target text,
  metadata jsonb,created_at timestamptz,updated_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select n.id,n.driver_id,d.full_name,d.trid,coalesce(n.site,d.site),n.category,n.severity,
         n.title,n.message,n.status,n.source_type,n.source_id,n.action_target,n.metadata,n.created_at,n.updated_at
  from public.notification_events n
  left join public.drivers d on d.id=n.driver_id
  where n.organization_id=p_organization_id
    and (p_status is null or n.status=p_status)
    and (n.driver_id is null or private.is_platform_privileged() or private.can_access_driver(n.organization_id,n.driver_id))
    and (n.site is null or private.is_platform_privileged() or private.can_access_site(n.organization_id,n.site))
  order by case n.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 when 'low' then 4 else 5 end,
           n.created_at desc
  limit greatest(1,least(coalesce(p_limit,200),1000));
end;
$$;

create or replace function public.update_notification_status(p_notification_id uuid,p_status text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_row public.notification_events%rowtype;
begin
  if p_status not in ('unread','read','reviewed','dismissed') then raise exception 'Invalid notification status'; end if;
  select * into v_row from public.notification_events where id=p_notification_id;
  if not found then raise exception 'Notification not found'; end if;
  if not public.is_workspace_member(v_row.organization_id) and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if v_row.driver_id is not null and not private.is_platform_privileged()
     and not private.can_access_driver(v_row.organization_id,v_row.driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  update public.notification_events
  set status=p_status,
      read_at=case when p_status in ('read','reviewed','dismissed') then coalesce(read_at,now()) else null end,
      reviewed_at=case when p_status='reviewed' then coalesce(reviewed_at,now()) when p_status='unread' then null else reviewed_at end,
      updated_at=now()
  where id=p_notification_id;
end;
$$;

create or replace function public.mark_all_notifications_read(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer;
begin
  if not public.is_workspace_member(p_organization_id) and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  update public.notification_events n
  set status='read',read_at=coalesce(read_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.status='unread'
    and (n.driver_id is null or private.is_platform_privileged() or private.can_access_driver(n.organization_id,n.driver_id))
    and (n.site is null or private.is_platform_privileged() or private.can_access_site(n.organization_id,n.site));
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;

create or replace function public.preview_import_rollback(p_import_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_import public.imports%rowtype;
declare v_driver_safe integer:=0;
declare v_driver_merged integer:=0;
declare v_direct integer:=0;
begin
  select * into v_import from public.imports where id=p_import_id;
  if not found then raise exception 'Import not found'; end if;

  if not private.has_workspace_permission(v_import.organization_id,'manage_imports')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select count(*) into v_driver_safe
  from public.driver_metrics dm
  where dm.organization_id=v_import.organization_id and dm.source_import_id=p_import_id
    and jsonb_array_length(coalesce(dm.raw_data->'source_files','[]'::jsonb))<=1;

  select count(*) into v_driver_merged
  from public.driver_metrics dm
  where dm.organization_id=v_import.organization_id and dm.source_import_id=p_import_id
    and jsonb_array_length(coalesce(dm.raw_data->'source_files','[]'::jsonb))>1;

  select
    (select count(*) from public.site_scorecards s where s.organization_id=v_import.organization_id and s.source_import_id=p_import_id)
    +(select count(*) from public.feedback_events f where f.organization_id=v_import.organization_id and f.source_import_id=p_import_id)
    +(select count(*) from public.mentor_daily_snapshots m where m.organization_id=v_import.organization_id and m.source_import_id=p_import_id)
    +(select count(*) from public.unmatched_driver_records u where u.organization_id=v_import.organization_id and u.source_import_id=p_import_id)
  into v_direct;

  return jsonb_build_object(
    'driver_rows_safe',v_driver_safe,
    'merged_driver_rows',v_driver_merged,
    'direct_artifacts',v_direct,
    'already_rolled_back',coalesce((v_import.metadata->>'rolled_back')::boolean,false)
  );
end;
$$;

create or replace function public.rollback_import_v2(p_import_id uuid,p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_import public.imports%rowtype;
declare v_count integer:=0;
declare v_deleted integer:=0;
declare v_skipped integer:=0;
declare v_before jsonb;
begin
  select * into v_import from public.imports where id=p_import_id;
  if not found then raise exception 'Import not found'; end if;

  if not private.has_workspace_permission(v_import.organization_id,'manage_imports')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if coalesce((v_import.metadata->>'rolled_back')::boolean,false) then
    return jsonb_build_object('deleted_rows',0,'skipped_merged',0,'already_rolled_back',true);
  end if;

  v_before:=to_jsonb(v_import);

  select count(*) into v_skipped
  from public.driver_metrics dm
  where dm.organization_id=v_import.organization_id and dm.source_import_id=p_import_id
    and jsonb_array_length(coalesce(dm.raw_data->'source_files','[]'::jsonb))>1;

  delete from public.driver_metrics dm
  where dm.organization_id=v_import.organization_id and dm.source_import_id=p_import_id
    and jsonb_array_length(coalesce(dm.raw_data->'source_files','[]'::jsonb))<=1;
  get diagnostics v_count=row_count; v_deleted:=v_deleted+v_count;

  delete from public.site_scorecards s where s.organization_id=v_import.organization_id and s.source_import_id=p_import_id;
  get diagnostics v_count=row_count; v_deleted:=v_deleted+v_count;

  delete from public.feedback_events f where f.organization_id=v_import.organization_id and f.source_import_id=p_import_id;
  get diagnostics v_count=row_count; v_deleted:=v_deleted+v_count;

  delete from public.mentor_daily_snapshots m where m.organization_id=v_import.organization_id and m.source_import_id=p_import_id;
  get diagnostics v_count=row_count; v_deleted:=v_deleted+v_count;

  delete from public.unmatched_driver_records u where u.organization_id=v_import.organization_id and u.source_import_id=p_import_id;
  get diagnostics v_count=row_count; v_deleted:=v_deleted+v_count;

  update public.imports
  set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object(
    'rolled_back',true,'rolled_back_at',now(),'rolled_back_by',(select auth.uid()),
    'rollback_reason',p_reason,'rollback_deleted_rows',v_deleted,'rollback_skipped_merged',v_skipped
  )
  where id=p_import_id;

  perform public.write_audit_event(
    v_import.organization_id,'import_rollback','import',p_import_id::text,
    'Import rolled back',null,null,v_import.metadata->>'week_label',v_before,
    (select to_jsonb(i) from public.imports i where i.id=p_import_id),
    jsonb_build_object('deleted_rows',v_deleted,'skipped_merged',v_skipped,'reason',p_reason)
  );

  return jsonb_build_object('deleted_rows',v_deleted,'skipped_merged',v_skipped,'already_rolled_back',false);
end;
$$;

grant execute on function public.refresh_manager_tasks(uuid) to authenticated;
grant execute on function public.list_manager_tasks(uuid,text,integer) to authenticated;
grant execute on function public.create_manager_task_from_signal(uuid,uuid,text,text,text,text,text,text,text,timestamptz,jsonb) to authenticated;
grant execute on function public.update_manager_task(uuid,text,uuid,timestamptz,text) to authenticated;
grant execute on function public.review_manager_signal(uuid,uuid,text,text,text,text,text) to authenticated;
grant execute on function public.list_coaching_assignees(uuid) to authenticated;
grant execute on function public.open_coaching_case_direct(uuid,uuid,text,text,text,text,text,text,text,jsonb) to authenticated;
grant execute on function public.evaluate_coaching_case_improvement(uuid) to authenticated;
grant execute on function public.refresh_notification_events(uuid) to authenticated;
grant execute on function public.list_notification_events(uuid,text,integer) to authenticated;
grant execute on function public.update_notification_status(uuid,text) to authenticated;
grant execute on function public.mark_all_notifications_read(uuid) to authenticated;
grant execute on function public.preview_import_rollback(uuid) to authenticated;
grant execute on function public.rollback_import_v2(uuid,text) to authenticated;
;

-- Source migration 20260919193550 manager_intelligence_v3_notification_cleanup
-- Manager Intelligence V3 notification lifecycle cleanup.
-- Keeps the Action Feed historical but removes resolved/stale items from the active queue.

create or replace function public.cleanup_stale_notification_events(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_count integer := 0;
  v_changed integer := 0;
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  -- Performance alerts are no longer actionable after the underlying alert resolves/disappears.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='performance_alert'
    and n.status not in ('reviewed','dismissed')
    and not exists (
      select 1
      from public.performance_alerts a
      where a.organization_id=n.organization_id
        and a.id::text=n.source_id
        and a.status<>'resolved'
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  -- Closed coaching cases remain in history but leave the active notification feed.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='coaching_case'
    and n.status not in ('reviewed','dismissed')
    and not exists (
      select 1
      from public.coaching_cases c
      where c.organization_id=n.organization_id
        and c.id::text=n.source_id
        and c.status<>'closed'
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  -- Identity notifications clear automatically when there is no matching open unmatched evidence.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='unmatched'
    and n.status not in ('reviewed','dismissed')
    and not exists (
      select 1
      from public.unmatched_driver_records u
      where u.organization_id=n.organization_id
        and u.status='open'
        and coalesce(u.site,'workspace')=coalesce(n.source_id,'workspace')
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  -- Rolled-back imports no longer require an active import notification.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='import'
    and n.status not in ('reviewed','dismissed')
    and exists (
      select 1
      from public.imports i
      where i.organization_id=n.organization_id
        and i.id::text=n.source_id
        and coalesce((i.metadata->>'rolled_back')::boolean,false)=true
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  -- Driver metric alerts are week-specific. Once a newer stored period exists they become history.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='driver_metric'
    and n.driver_id is not null
    and n.status not in ('reviewed','dismissed')
    and nullif(n.metadata->>'week_label','') is not null
    and exists (
      select 1
      from public.driver_metrics newer
      join public.driver_metrics current_period
        on current_period.organization_id=n.organization_id
       and current_period.driver_id=n.driver_id
       and current_period.week_label=n.metadata->>'week_label'
      where newer.organization_id=n.organization_id
        and newer.driver_id=n.driver_id
        and coalesce(newer.period_end,newer.period_start) >
            coalesce(current_period.period_end,current_period.period_start)
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  -- Site-score drops become historical after a newer site scorecard is stored.
  update public.notification_events n
  set status='reviewed',
      read_at=coalesce(n.read_at,now()),
      reviewed_at=coalesce(n.reviewed_at,now()),
      updated_at=now()
  where n.organization_id=p_organization_id
    and n.source_type='site_scorecard'
    and n.site is not null
    and n.status not in ('reviewed','dismissed')
    and nullif(n.metadata->>'current_week','') is not null
    and exists (
      select 1
      from public.site_scorecards newer
      join public.site_scorecards current_card
        on current_card.organization_id=n.organization_id
       and current_card.site=n.site
       and current_card.week_label=n.metadata->>'current_week'
      where newer.organization_id=n.organization_id
        and newer.site=n.site
        and (newer.year*100+newer.week) > (current_card.year*100+current_card.week)
    );
  get diagnostics v_changed=row_count;
  v_count:=v_count+v_changed;

  return v_count;
end;
$$;

grant execute on function public.cleanup_stale_notification_events(uuid) to authenticated;
;

-- Source migration 20260919195943 operations_intelligence_v4
-- MetrixIQ Operations Intelligence V4
-- Driver 360 V2, Root-Cause Engine, Evidence & Incident Center, Site Operations Center.

create table if not exists public.operational_incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid null references public.drivers(id) on delete set null,
  site text null,
  week_label text null,
  tracking_id text null,
  incident_type text not null default 'other',
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','investigating','actioned','resolved','closed')),
  title text not null,
  description text null,
  root_cause text null,
  outcome text null,
  source_type text not null default 'manual',
  source_id text null,
  assigned_to uuid null references auth.users(id) on delete set null,
  due_at timestamptz null,
  occurred_at timestamptz null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz null
);

create index if not exists operational_incidents_org_status_idx
  on public.operational_incidents(organization_id,status,severity,updated_at desc);
create index if not exists operational_incidents_driver_idx
  on public.operational_incidents(driver_id,updated_at desc);
create index if not exists operational_incidents_site_idx
  on public.operational_incidents(organization_id,site,updated_at desc);
create unique index if not exists operational_incidents_source_unique
  on public.operational_incidents(organization_id,source_type,source_id)
  where source_id is not null;

alter table public.operational_incidents enable row level security;
revoke insert, update, delete on public.operational_incidents from authenticated;
grant select on public.operational_incidents to authenticated;

create table if not exists public.incident_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.operational_incidents(id) on delete cascade,
  author_id uuid null references auth.users(id) on delete set null,
  note text not null,
  created_at timestamptz not null default now()
);
create index if not exists incident_notes_incident_idx
  on public.incident_notes(incident_id,created_at desc);
alter table public.incident_notes enable row level security;
revoke insert, update, delete on public.incident_notes from authenticated;
grant select on public.incident_notes to authenticated;

create table if not exists public.driver_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  created_by uuid null references auth.users(id) on delete set null,
  note_type text not null default 'manager',
  note text not null,
  created_at timestamptz not null default now()
);
create index if not exists driver_notes_driver_idx
  on public.driver_notes(driver_id,created_at desc);
alter table public.driver_notes enable row level security;
revoke insert, update, delete on public.driver_notes from authenticated;
grant select on public.driver_notes to authenticated;

create or replace function private.permission_defaults(p_role text)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select case lower(coalesce(p_role,'viewer'))
    when 'owner' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,
      'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_incidents',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

drop policy if exists operational_incidents_select on public.operational_incidents;
create policy operational_incidents_select on public.operational_incidents
for select to authenticated
using (
  private.has_workspace_permission(organization_id,'view_incidents')
  and (
    driver_id is null
    or private.can_access_driver(organization_id,driver_id)
    or private.is_platform_privileged()
  )
  and (
    site is null
    or private.can_access_site(organization_id,site)
    or private.is_platform_privileged()
  )
);

drop policy if exists incident_notes_select on public.incident_notes;
create policy incident_notes_select on public.incident_notes
for select to authenticated
using (
  exists (
    select 1
    from public.operational_incidents i
    where i.id=incident_notes.incident_id
      and i.organization_id=incident_notes.organization_id
      and private.has_workspace_permission(i.organization_id,'view_incidents')
      and (i.driver_id is null or private.can_access_driver(i.organization_id,i.driver_id) or private.is_platform_privileged())
  )
);

drop policy if exists driver_notes_select on public.driver_notes;
create policy driver_notes_select on public.driver_notes
for select to authenticated
using (
  private.has_workspace_permission(organization_id,'view_driver_data')
  and (private.can_access_driver(organization_id,driver_id) or private.is_platform_privileged())
);

create or replace function public.list_operational_incidents(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 500
)
returns table(
  id uuid,driver_id uuid,driver_name text,trid text,site text,week_label text,tracking_id text,
  incident_type text,severity text,status text,title text,description text,root_cause text,outcome text,
  source_type text,source_id text,assigned_to uuid,assigned_name text,due_at timestamptz,occurred_at timestamptz,
  metadata jsonb,created_by uuid,created_at timestamptz,updated_at timestamptz,resolved_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select i.id,i.driver_id,d.full_name,d.trid,coalesce(i.site,d.site),i.week_label,i.tracking_id,
         i.incident_type,i.severity,i.status,i.title,i.description,i.root_cause,i.outcome,
         i.source_type,i.source_id,i.assigned_to,p.full_name,i.due_at,i.occurred_at,
         i.metadata,i.created_by,i.created_at,i.updated_at,i.resolved_at
  from public.operational_incidents i
  left join public.drivers d on d.id=i.driver_id
  left join public.profiles p on p.id=i.assigned_to
  where i.organization_id=p_organization_id
    and (p_status is null or i.status=p_status)
    and (i.driver_id is null or private.is_platform_privileged() or private.can_access_driver(i.organization_id,i.driver_id))
    and (i.site is null or private.is_platform_privileged() or private.can_access_site(i.organization_id,i.site))
  order by
    case i.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    case when i.due_at is not null and i.due_at<now() then 0 else 1 end,
    i.updated_at desc
  limit greatest(1,least(coalesce(p_limit,500),2500));
end;
$$;

create or replace function public.list_incident_assignees(p_organization_id uuid)
returns table(user_id uuid,email text,full_name text,role text,site_scope text[])
language plpgsql
security definer
set search_path to ''
as $incident_assignees$
begin
  if not private.has_workspace_permission(p_organization_id,'view_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select m.user_id,p.email,p.full_name,m.role,coalesce(m.site_scope,'{}'::text[])
  from public.organization_members m
  left join public.profiles p on p.id=m.user_id
  where m.organization_id=p_organization_id
    and m.role in ('owner','admin','manager','dispatcher')
  order by case m.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 else 3 end,
           coalesce(p.full_name,p.email,'');
end;
$incident_assignees$;

create or replace function public.create_operational_incident(
  p_organization_id uuid,
  p_driver_id uuid default null,
  p_site text default null,
  p_week_label text default null,
  p_tracking_id text default null,
  p_incident_type text default 'other',
  p_severity text default 'medium',
  p_title text default 'Operational incident',
  p_description text default null,
  p_source_type text default 'manual',
  p_source_id text default null,
  p_occurred_at timestamptz default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id uuid;
  v_site text;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_driver_id is not null
     and not private.is_platform_privileged()
     and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  if p_severity not in ('low','medium','high','critical') then raise exception 'Invalid severity'; end if;
  if p_incident_type not in ('dnr','cdf','pod','failed_delivery','customer_escalation','contact_compliance','route_failure','safety','vehicle','other') then
    raise exception 'Invalid incident type';
  end if;

  select d.site into v_site
  from public.drivers d
  where d.organization_id=p_organization_id and d.id=p_driver_id;

  insert into public.operational_incidents(
    organization_id,driver_id,site,week_label,tracking_id,incident_type,severity,status,
    title,description,source_type,source_id,occurred_at,metadata,created_by
  ) values (
    p_organization_id,p_driver_id,
    coalesce(nullif(upper(btrim(coalesce(p_site,''))),''),v_site),
    nullif(btrim(coalesce(p_week_label,'')),''),
    nullif(btrim(coalesce(p_tracking_id,'')),''),
    p_incident_type,p_severity,'open',
    coalesce(nullif(btrim(p_title),''),'Operational incident'),
    nullif(btrim(coalesce(p_description,'')),''),
    coalesce(nullif(btrim(p_source_type),''),'manual'),
    nullif(btrim(coalesce(p_source_id,'')),''),
    coalesce(p_occurred_at,now()),
    coalesce(p_metadata,'{}'::jsonb),
    (select auth.uid())
  )
  on conflict (organization_id,source_type,source_id)
  where source_id is not null
  do update set
    title=excluded.title,
    description=coalesce(excluded.description,public.operational_incidents.description),
    severity=excluded.severity,
    updated_at=now()
  returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'incident_created','operational_incident',v_id::text,'Operational incident created',
    p_driver_id,coalesce(nullif(upper(btrim(coalesce(p_site,''))),''),v_site),p_week_label,
    '{}'::jsonb,
    jsonb_build_object('title',p_title,'incident_type',p_incident_type,'severity',p_severity,'tracking_id',p_tracking_id),
    jsonb_build_object('source_type',p_source_type,'source_id',p_source_id)
  );

  return v_id;
end;
$$;

create or replace function public.update_operational_incident(
  p_incident_id uuid,
  p_status text default null,
  p_severity text default null,
  p_assigned_to uuid default null,
  p_due_at timestamptz default null,
  p_root_cause text default null,
  p_outcome text default null,
  p_description text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_row public.operational_incidents%rowtype;
  v_before jsonb;
begin
  select * into v_row from public.operational_incidents where id=p_incident_id;
  if not found then raise exception 'Incident not found'; end if;

  if not private.has_workspace_permission(v_row.organization_id,'manage_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if v_row.driver_id is not null
     and not private.is_platform_privileged()
     and not private.can_access_driver(v_row.organization_id,v_row.driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  if p_status is not null and p_status not in ('open','investigating','actioned','resolved','closed') then
    raise exception 'Invalid status';
  end if;
  if p_severity is not null and p_severity not in ('low','medium','high','critical') then
    raise exception 'Invalid severity';
  end if;

  v_before:=to_jsonb(v_row);

  update public.operational_incidents
  set status=coalesce(p_status,status),
      severity=coalesce(p_severity,severity),
      assigned_to=case when p_assigned_to is not null then p_assigned_to else assigned_to end,
      due_at=coalesce(p_due_at,due_at),
      root_cause=coalesce(nullif(btrim(coalesce(p_root_cause,'')),''),root_cause),
      outcome=coalesce(nullif(btrim(coalesce(p_outcome,'')),''),outcome),
      description=coalesce(nullif(btrim(coalesce(p_description,'')),''),description),
      resolved_at=case
        when coalesce(p_status,status) in ('resolved','closed') then coalesce(resolved_at,now())
        when p_status is not null then null
        else resolved_at
      end,
      updated_at=now()
  where id=p_incident_id;

  perform public.write_audit_event(
    v_row.organization_id,'incident_updated','operational_incident',p_incident_id::text,'Operational incident updated',
    v_row.driver_id,v_row.site,v_row.week_label,v_before,
    (select to_jsonb(i) from public.operational_incidents i where i.id=p_incident_id),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.add_incident_note(p_incident_id uuid,p_note text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_incident public.operational_incidents%rowtype;
  v_id uuid;
begin
  select * into v_incident from public.operational_incidents where id=p_incident_id;
  if not found then raise exception 'Incident not found'; end if;

  if not private.has_workspace_permission(v_incident.organization_id,'manage_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if btrim(coalesce(p_note,''))='' then raise exception 'Note is required'; end if;

  insert into public.incident_notes(organization_id,incident_id,author_id,note)
  values(v_incident.organization_id,p_incident_id,(select auth.uid()),btrim(p_note))
  returning id into v_id;

  update public.operational_incidents set updated_at=now() where id=p_incident_id;

  perform public.write_audit_event(
    v_incident.organization_id,'incident_note','operational_incident',p_incident_id::text,'Incident note added',
    v_incident.driver_id,v_incident.site,v_incident.week_label,'{}'::jsonb,
    jsonb_build_object('note_id',v_id),
    '{}'::jsonb
  );

  return v_id;
end;
$$;

create or replace function public.list_incident_notes(p_incident_id uuid)
returns table(
  id uuid,note text,author_id uuid,author_name text,author_email text,created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
declare v_incident public.operational_incidents%rowtype;
begin
  select * into v_incident from public.operational_incidents where operational_incidents.id=p_incident_id;
  if not found then raise exception 'Incident not found'; end if;

  if not private.has_workspace_permission(v_incident.organization_id,'view_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select n.id,n.note,n.author_id,p.full_name,p.email,n.created_at
  from public.incident_notes n
  left join public.profiles p on p.id=n.author_id
  where n.incident_id=p_incident_id
  order by n.created_at desc;
end;
$$;

create or replace function public.create_incident_from_feedback(
  p_organization_id uuid,
  p_feedback_id uuid
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_event public.feedback_events%rowtype;
  v_type text;
  v_title text;
  v_severity text;
  v_description text;
  v_id uuid;
begin
  select * into v_event
  from public.feedback_events
  where id=p_feedback_id and organization_id=p_organization_id;
  if not found then raise exception 'Feedback evidence not found'; end if;

  if not private.has_workspace_permission(p_organization_id,'manage_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  v_type:=case
    when v_event.dnr_concession then 'dnr'
    when lower(coalesce(v_event.contact_compliance,'')) like '%fail%' then 'contact_compliance'
    else 'cdf'
  end;
  v_severity:=case when v_event.dnr_concession then 'high' else 'medium' end;
  v_title:=coalesce(v_event.feedback_l2,v_event.feedback_l1,v_event.feedback_l0,'Customer feedback investigation');
  v_description:=concat_ws(' · ',
    nullif(v_event.feedback_l0,''),
    nullif(v_event.feedback_l1,''),
    nullif(v_event.feedback_l2,''),
    case when v_event.scanned_over_25m then 'Scan over 25m' else null end,
    case when v_event.dnr_concession then 'DNR concession' else null end
  );

  select public.create_operational_incident(
    p_organization_id,
    v_event.driver_id,
    v_event.site,
    v_event.week_label,
    v_event.tracking_id,
    v_type,
    v_severity,
    v_title,
    v_description,
    'feedback_event',
    v_event.id::text,
    coalesce(v_event.delivery_time,v_event.feedback_date::timestamptz,v_event.created_at),
    jsonb_build_object(
      'feedback_l0',v_event.feedback_l0,
      'feedback_l1',v_event.feedback_l1,
      'feedback_l2',v_event.feedback_l2,
      'contact_compliance',v_event.contact_compliance,
      'phr_compliance',v_event.phr_compliance,
      'scanned_over_25m',v_event.scanned_over_25m,
      'dnr_concession',v_event.dnr_concession
    )
  ) into v_id;

  return v_id;
end;
$$;

create or replace function public.add_driver_note(
  p_organization_id uuid,
  p_driver_id uuid,
  p_note text,
  p_note_type text default 'manager'
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
declare v_site text;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.has_workspace_permission(p_organization_id,'manage_incidents')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;
  if btrim(coalesce(p_note,''))='' then raise exception 'Note is required'; end if;

  select site into v_site from public.drivers where id=p_driver_id and organization_id=p_organization_id;

  insert into public.driver_notes(organization_id,driver_id,created_by,note_type,note)
  values(p_organization_id,p_driver_id,(select auth.uid()),coalesce(nullif(btrim(p_note_type),''),'manager'),btrim(p_note))
  returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'driver_note','driver',p_driver_id::text,'Driver note added',
    p_driver_id,v_site,null,'{}'::jsonb,jsonb_build_object('note_id',v_id,'note_type',p_note_type),'{}'::jsonb
  );

  return v_id;
end;
$$;

create or replace function public.list_driver_notes(
  p_organization_id uuid,
  p_driver_id uuid,
  p_limit integer default 200
)
returns table(
  id uuid,driver_id uuid,note text,note_type text,created_by uuid,author_name text,author_email text,created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_driver_data')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  return query
  select n.id,n.driver_id,n.note,n.note_type,n.created_by,p.full_name,p.email,n.created_at
  from public.driver_notes n
  left join public.profiles p on p.id=n.created_by
  where n.organization_id=p_organization_id and n.driver_id=p_driver_id
  order by n.created_at desc
  limit greatest(1,least(coalesce(p_limit,200),1000));
end;
$$;

grant execute on function public.list_operational_incidents(uuid,text,integer) to authenticated;
grant execute on function public.list_incident_assignees(uuid) to authenticated;
grant execute on function public.create_operational_incident(uuid,uuid,text,text,text,text,text,text,text,text,text,timestamptz,jsonb) to authenticated;
grant execute on function public.update_operational_incident(uuid,text,text,uuid,timestamptz,text,text,text) to authenticated;
grant execute on function public.add_incident_note(uuid,text) to authenticated;
grant execute on function public.list_incident_notes(uuid) to authenticated;
grant execute on function public.create_incident_from_feedback(uuid,uuid) to authenticated;
grant execute on function public.add_driver_note(uuid,uuid,text,text) to authenticated;
grant execute on function public.list_driver_notes(uuid,uuid,integer) to authenticated;
;

-- Source migration 20260919202215 intelligence_reporting_v5
-- MetrixIQ Intelligence & Reporting V5
-- Saved management report snapshots with audited generation history.

create table if not exists public.report_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  report_type text not null,
  title text not null,
  site text null,
  week_label text null,
  filters jsonb not null default '{}'::jsonb,
  sections jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists report_snapshots_org_created_idx
  on public.report_snapshots(organization_id,created_at desc);
create index if not exists report_snapshots_scope_idx
  on public.report_snapshots(organization_id,site,week_label,created_at desc);

alter table public.report_snapshots enable row level security;
revoke insert, update, delete on public.report_snapshots from authenticated;
grant select on public.report_snapshots to authenticated;

drop policy if exists report_snapshots_select on public.report_snapshots;
create policy report_snapshots_select on public.report_snapshots
for select to authenticated
using (
  private.has_workspace_permission(organization_id,'view_reports')
  or private.is_platform_privileged()
);

create or replace function public.save_report_snapshot(
  p_organization_id uuid,
  p_report_type text,
  p_title text,
  p_site text default null,
  p_week_label text default null,
  p_filters jsonb default '{}'::jsonb,
  p_sections jsonb default '[]'::jsonb,
  p_summary jsonb default '{}'::jsonb,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'view_reports')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if length(btrim(coalesce(p_title,''))) < 1 then
    raise exception 'Report title is required';
  end if;

  insert into public.report_snapshots(
    organization_id,report_type,title,site,week_label,filters,sections,summary,payload,created_by
  ) values (
    p_organization_id,
    coalesce(nullif(btrim(p_report_type),''),'management_report'),
    btrim(p_title),
    nullif(upper(btrim(coalesce(p_site,''))),''),
    nullif(btrim(coalesce(p_week_label,'')),''),
    coalesce(p_filters,'{}'::jsonb),
    coalesce(p_sections,'[]'::jsonb),
    coalesce(p_summary,'{}'::jsonb),
    coalesce(p_payload,'{}'::jsonb),
    (select auth.uid())
  )
  returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,
    'report_generated',
    'report_snapshot',
    v_id::text,
    'Management report snapshot generated',
    null,
    p_site,
    p_week_label,
    '{}'::jsonb,
    jsonb_build_object(
      'report_type',p_report_type,
      'title',p_title,
      'site',p_site,
      'week_label',p_week_label
    ),
    jsonb_build_object('sections',coalesce(p_sections,'[]'::jsonb))
  );

  return v_id;
end;
$$;

create or replace function public.list_report_snapshots(
  p_organization_id uuid,
  p_limit integer default 200
)
returns table(
  id uuid,
  report_type text,
  title text,
  site text,
  week_label text,
  filters jsonb,
  sections jsonb,
  summary jsonb,
  payload jsonb,
  created_by uuid,
  created_by_name text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_reports')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select r.id,r.report_type,r.title,r.site,r.week_label,r.filters,r.sections,r.summary,r.payload,
         r.created_by,p.full_name,r.created_at
  from public.report_snapshots r
  left join public.profiles p on p.id=r.created_by
  where r.organization_id=p_organization_id
  order by r.created_at desc
  limit greatest(1,least(coalesce(p_limit,200),1000));
end;
$$;

grant execute on function public.save_report_snapshot(uuid,text,text,text,text,jsonb,jsonb,jsonb,jsonb) to authenticated;
grant execute on function public.list_report_snapshots(uuid,integer) to authenticated;
;

-- Source migration 20260919204141 platform_mobile_v6
-- MetrixIQ Platform & Mobile V6
-- Integration configuration, data freshness and reliability checks.

create table if not exists public.integration_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_key text not null,
  enabled boolean not null default true,
  expected_frequency_hours integer not null default 168 check (expected_frequency_hours between 1 and 8760),
  criticality text not null default 'medium' check (criticality in ('low','medium','high','critical')),
  metadata jsonb not null default '{}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,source_key)
);

create index if not exists integration_configs_org_idx
  on public.integration_configs(organization_id,source_key);

alter table public.integration_configs enable row level security;
revoke insert, update, delete on public.integration_configs from authenticated;
grant select on public.integration_configs to authenticated;

create table if not exists public.reliability_checks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  overall_status text not null default 'unknown' check (overall_status in ('healthy','warning','critical','unknown')),
  snapshot jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists reliability_checks_org_created_idx
  on public.reliability_checks(organization_id,created_at desc);

alter table public.reliability_checks enable row level security;
revoke insert, update, delete on public.reliability_checks from authenticated;
grant select on public.reliability_checks to authenticated;

create or replace function private.permission_defaults(p_role text)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select case lower(coalesce(p_role,'viewer'))
    when 'owner' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',false,'run_reliability_checks',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_incidents',false,'manage_integrations',false,'run_reliability_checks',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

drop policy if exists integration_configs_select on public.integration_configs;
create policy integration_configs_select on public.integration_configs
for select to authenticated
using (
  private.has_workspace_permission(organization_id,'view_integrations')
  or private.is_platform_privileged()
);

drop policy if exists reliability_checks_select on public.reliability_checks;
create policy reliability_checks_select on public.reliability_checks
for select to authenticated
using (
  private.has_workspace_permission(organization_id,'view_reliability')
  or private.is_platform_privileged()
);

create or replace function public.list_integration_health(p_organization_id uuid)
returns table(
  source_key text,
  label text,
  category text,
  enabled boolean,
  criticality text,
  expected_frequency_hours integer,
  last_imported_at timestamptz,
  last_period_end date,
  import_count bigint,
  last_status text,
  age_hours numeric,
  freshness_status text,
  metadata jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_integrations')
     and not private.has_workspace_permission(p_organization_id,'view_reliability')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  with defaults(source_key,label,category,pattern,default_hours,default_criticality,default_meta) as (
    values
      ('scorecard','DSP Scorecard','scorecards','scorecard',240,'critical',jsonb_build_object('destination','driver-scorecards','description','Weekly driver and site scorecard evidence')),
      ('mentor','eMentor / FICO','daily','(^|[^a-z_])mentor([^a-z_]|$)',48,'critical',jsonb_build_object('destination','mentor','description','Daily / weekly eMentor safety score')),
      ('iadc','IADC','weekly','iadc',240,'high',jsonb_build_object('destination','iadc','description','Delivery workflow compliance')),
      ('cdf','CDF','weekly','(^|[^a-z])cdf([^a-z]|$)',336,'high',jsonb_build_object('destination','cdf','description','Customer delivery feedback')),
      ('concessions','Concessions','weekly','concessions',240,'high',jsonb_build_object('destination','concessions','description','DNR / concession evidence')),
      ('driver_master','Driver Master','identity','identity_master|mentor_alias_master',240,'critical',jsonb_build_object('destination','data-quality','description','TRID and driver identity mapping')),
      ('daily_report','Daily Operations','daily','daily_report',48,'medium',jsonb_build_object('destination','performance','description','Daily operational reporting')),
      ('pod','POD','weekly','(^|[^a-z])pod([^a-z]|$)',240,'high',jsonb_build_object('destination','performance','description','Proof of delivery performance')),
      ('contact_compliance','Contact Compliance','weekly','contact_compliance',240,'medium',jsonb_build_object('destination','performance','description','Customer contact workflow')),
      ('customer_escalation','Customer Escalation','weekly','customer_escalation',240,'high',jsonb_build_object('destination','evidence','description','Customer escalation evidence'))
  ),
  config as (
    select d.source_key,d.label,d.category,d.pattern,
           coalesce(c.expected_frequency_hours,d.default_hours) as expected_hours,
           coalesce(c.criticality,d.default_criticality) as criticality,
           coalesce(c.enabled,true) as enabled,
           d.default_meta || coalesce(c.metadata,'{}'::jsonb) as metadata
    from defaults d
    left join public.integration_configs c
      on c.organization_id=p_organization_id and c.source_key=d.source_key
  ),
  agg as (
    select c.source_key,
           max(i.created_at) as last_imported_at,
           max(i.period_end) as last_period_end,
           count(i.id) as import_count,
           (array_agg(i.status order by i.created_at desc) filter (where i.id is not null))[1] as last_status
    from config c
    left join public.imports i
      on i.organization_id=p_organization_id
     and lower(coalesce(i.detected_report_type,'')) ~ c.pattern
     and coalesce((i.metadata->>'rolled_back')::boolean,false)=false
    group by c.source_key
  )
  select
    c.source_key,c.label,c.category,c.enabled,c.criticality,c.expected_hours,
    a.last_imported_at,a.last_period_end,coalesce(a.import_count,0),
    coalesce(a.last_status,'missing'),
    case
      when coalesce(a.last_period_end::timestamptz,a.last_imported_at) is null then null
      else round(extract(epoch from (now()-coalesce(a.last_period_end::timestamptz,a.last_imported_at)))/3600.0,1)
    end as age_hours,
    case
      when not c.enabled then 'disabled'
      when coalesce(a.last_period_end::timestamptz,a.last_imported_at) is null then 'missing'
      when now()-coalesce(a.last_period_end::timestamptz,a.last_imported_at) <= make_interval(hours=>c.expected_hours) then 'fresh'
      when now()-coalesce(a.last_period_end::timestamptz,a.last_imported_at) <= make_interval(hours=>round(c.expected_hours*1.5)::integer) then 'warning'
      else 'stale'
    end as freshness_status,
    c.metadata
  from config c
  left join agg a on a.source_key=c.source_key
  order by
    case c.criticality when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    c.label;
end;
$$;

create or replace function public.update_integration_config(
  p_organization_id uuid,
  p_source_key text,
  p_enabled boolean default null,
  p_expected_frequency_hours integer default null,
  p_criticality text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_integrations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if p_expected_frequency_hours is not null and (p_expected_frequency_hours < 1 or p_expected_frequency_hours > 8760) then
    raise exception 'Invalid expected frequency';
  end if;
  if p_criticality is not null and p_criticality not in ('low','medium','high','critical') then
    raise exception 'Invalid criticality';
  end if;

  insert into public.integration_configs(
    organization_id,source_key,enabled,expected_frequency_hours,criticality,updated_by
  ) values (
    p_organization_id,btrim(lower(p_source_key)),coalesce(p_enabled,true),
    coalesce(p_expected_frequency_hours,168),coalesce(p_criticality,'medium'),(select auth.uid())
  )
  on conflict (organization_id,source_key) do update
  set enabled=coalesce(p_enabled,public.integration_configs.enabled),
      expected_frequency_hours=coalesce(p_expected_frequency_hours,public.integration_configs.expected_frequency_hours),
      criticality=coalesce(p_criticality,public.integration_configs.criticality),
      updated_by=(select auth.uid()),
      updated_at=now();

  perform public.write_audit_event(
    p_organization_id,'integration_config_updated','integration_config',btrim(lower(p_source_key)),
    'Integration freshness configuration updated',
    null,null,null,'{}'::jsonb,
    jsonb_build_object(
      'enabled',p_enabled,
      'expected_frequency_hours',p_expected_frequency_hours,
      'criticality',p_criticality
    ),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.get_reliability_snapshot(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_stale integer:=0;
  v_stale_critical integer:=0;
  v_missing integer:=0;
  v_failed_imports integer:=0;
  v_unmatched integer:=0;
  v_unread integer:=0;
  v_critical_notifications integer:=0;
  v_overdue_tasks integer:=0;
  v_open_incidents integer:=0;
  v_last_import timestamptz;
  v_last_report timestamptz;
  v_last_check timestamptz;
begin
  if not private.has_workspace_permission(p_organization_id,'view_reliability')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select
    count(*) filter (where freshness_status='stale'),
    count(*) filter (where freshness_status in ('stale','missing') and criticality='critical'),
    count(*) filter (where freshness_status='missing')
  into v_stale,v_stale_critical,v_missing
  from public.list_integration_health(p_organization_id);

  select count(*) into v_failed_imports
  from public.imports
  where organization_id=p_organization_id
    and status='failed'
    and created_at>=now()-interval '7 days'
    and coalesce((metadata->>'rolled_back')::boolean,false)=false;

  select count(*) into v_unmatched
  from public.unmatched_driver_records
  where organization_id=p_organization_id and status='open';

  select
    count(*) filter (where status='unread'),
    count(*) filter (where status not in ('reviewed','dismissed') and severity='critical')
  into v_unread,v_critical_notifications
  from public.notification_events
  where organization_id=p_organization_id;

  select count(*) into v_overdue_tasks
  from public.manager_tasks
  where organization_id=p_organization_id
    and status in ('open','in_progress')
    and due_at is not null and due_at<now();

  select count(*) into v_open_incidents
  from public.operational_incidents
  where organization_id=p_organization_id and status not in ('resolved','closed');

  select max(created_at) into v_last_import from public.imports where organization_id=p_organization_id;
  select max(created_at) into v_last_report from public.report_snapshots where organization_id=p_organization_id;
  select max(created_at) into v_last_check from public.reliability_checks where organization_id=p_organization_id;

  return jsonb_build_object(
    'database_status','healthy',
    'database_time',now(),
    'stale_sources',v_stale,
    'stale_critical_sources',v_stale_critical,
    'missing_sources',v_missing,
    'failed_imports_7d',v_failed_imports,
    'unmatched_open',v_unmatched,
    'unread_notifications',v_unread,
    'critical_notifications',v_critical_notifications,
    'overdue_manager_tasks',v_overdue_tasks,
    'open_incidents',v_open_incidents,
    'last_import_at',v_last_import,
    'last_report_at',v_last_report,
    'last_reliability_check_at',v_last_check
  );
end;
$$;

create or replace function public.save_reliability_check(
  p_organization_id uuid,
  p_overall_status text,
  p_snapshot jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'run_reliability_checks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_overall_status not in ('healthy','warning','critical','unknown') then
    raise exception 'Invalid reliability status';
  end if;

  insert into public.reliability_checks(organization_id,overall_status,snapshot,created_by)
  values(p_organization_id,p_overall_status,coalesce(p_snapshot,'{}'::jsonb),(select auth.uid()))
  returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'reliability_check','reliability_check',v_id::text,
    'Platform reliability check recorded',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('overall_status',p_overall_status),
    coalesce(p_snapshot,'{}'::jsonb)
  );

  return v_id;
end;
$$;

create or replace function public.list_reliability_checks(
  p_organization_id uuid,
  p_limit integer default 50
)
returns table(
  id uuid,
  overall_status text,
  snapshot jsonb,
  created_by uuid,
  created_by_name text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_reliability')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select r.id,r.overall_status,r.snapshot,r.created_by,p.full_name,r.created_at
  from public.reliability_checks r
  left join public.profiles p on p.id=r.created_by
  where r.organization_id=p_organization_id
  order by r.created_at desc
  limit greatest(1,least(coalesce(p_limit,50),500));
end;
$$;

grant execute on function public.list_integration_health(uuid) to authenticated;
grant execute on function public.update_integration_config(uuid,text,boolean,integer,text) to authenticated;
grant execute on function public.get_reliability_snapshot(uuid) to authenticated;
grant execute on function public.save_reliability_check(uuid,text,jsonb) to authenticated;
grant execute on function public.list_reliability_checks(uuid,integer) to authenticated;
;

-- Source migration 20260919205938 enterprise_portfolio_v7
-- MetrixIQ Enterprise Portfolio V7
-- Multi-organisation portfolios, organisation hierarchy, KPI policies and white-label branding.

create table if not exists public.enterprise_portfolios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_by uuid null references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.enterprise_portfolio_members (
  portfolio_id uuid not null references public.enterprise_portfolios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner','admin','viewer')),
  created_at timestamptz not null default now(),
  primary key (portfolio_id,user_id)
);

create table if not exists public.enterprise_portfolio_organizations (
  portfolio_id uuid not null references public.enterprise_portfolios(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  display_name text null,
  region text null,
  sort_order integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (portfolio_id,organization_id)
);

create table if not exists public.organization_site_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text not null,
  display_name text null,
  region text null,
  country text null,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,site)
);

create table if not exists public.organization_kpi_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text null,
  metric text not null,
  target numeric not null,
  direction text not null default 'gte' check (direction in ('gte','lte')),
  warning_margin numeric not null default 0,
  unit text not null default 'percent' check (unit in ('percent','score','dpmo','count')),
  enabled boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists organization_kpi_policy_scope_unique
  on public.organization_kpi_policies(organization_id,coalesce(site,'*'),metric);

create table if not exists public.organization_branding (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  brand_name text null,
  accent_color text not null default '#66E3CE',
  secondary_color text not null default '#9B90FF',
  logo_url text null,
  footer_text text null,
  show_metrixiq_brand boolean not null default true,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists enterprise_portfolio_members_user_idx
  on public.enterprise_portfolio_members(user_id,portfolio_id);
create index if not exists enterprise_portfolio_orgs_org_idx
  on public.enterprise_portfolio_organizations(organization_id,portfolio_id);
create index if not exists organization_site_profiles_org_idx
  on public.organization_site_profiles(organization_id,site);
create index if not exists organization_kpi_policies_org_idx
  on public.organization_kpi_policies(organization_id,site,metric);

alter table public.enterprise_portfolios enable row level security;
alter table public.enterprise_portfolio_members enable row level security;
alter table public.enterprise_portfolio_organizations enable row level security;
alter table public.organization_site_profiles enable row level security;
alter table public.organization_kpi_policies enable row level security;
alter table public.organization_branding enable row level security;

revoke insert,update,delete on public.enterprise_portfolios from authenticated;
revoke insert,update,delete on public.enterprise_portfolio_members from authenticated;
revoke insert,update,delete on public.enterprise_portfolio_organizations from authenticated;
revoke insert,update,delete on public.organization_site_profiles from authenticated;
revoke insert,update,delete on public.organization_kpi_policies from authenticated;
revoke insert,update,delete on public.organization_branding from authenticated;

grant select on public.enterprise_portfolios to authenticated;
grant select on public.enterprise_portfolio_members to authenticated;
grant select on public.enterprise_portfolio_organizations to authenticated;
grant select on public.organization_site_profiles to authenticated;
grant select on public.organization_kpi_policies to authenticated;
grant select on public.organization_branding to authenticated;

create or replace function private.can_view_portfolio(p_portfolio_id uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select private.is_platform_privileged()
    or exists (
      select 1
      from public.enterprise_portfolio_members m
      where m.portfolio_id=p_portfolio_id
        and m.user_id=(select auth.uid())
    );
$$;

create or replace function private.can_manage_portfolio(p_portfolio_id uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select private.is_platform_privileged()
    or exists (
      select 1
      from public.enterprise_portfolio_members m
      where m.portfolio_id=p_portfolio_id
        and m.user_id=(select auth.uid())
        and m.role in ('owner','admin')
    );
$$;

create or replace function private.can_manage_organization_enterprise(p_organization_id uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select private.is_platform_privileged()
    or exists (
      select 1
      from public.organization_members m
      where m.organization_id=p_organization_id
        and m.user_id=(select auth.uid())
        and m.role in ('owner','admin','manager')
    );
$$;

drop policy if exists enterprise_portfolios_select on public.enterprise_portfolios;
create policy enterprise_portfolios_select on public.enterprise_portfolios
for select to authenticated using (private.can_view_portfolio(id));

drop policy if exists enterprise_portfolio_members_select on public.enterprise_portfolio_members;
create policy enterprise_portfolio_members_select on public.enterprise_portfolio_members
for select to authenticated using (private.can_view_portfolio(portfolio_id));

drop policy if exists enterprise_portfolio_organizations_select on public.enterprise_portfolio_organizations;
create policy enterprise_portfolio_organizations_select on public.enterprise_portfolio_organizations
for select to authenticated using (private.can_view_portfolio(portfolio_id));

drop policy if exists organization_site_profiles_select on public.organization_site_profiles;
create policy organization_site_profiles_select on public.organization_site_profiles
for select to authenticated using (
  private.has_workspace_permission(organization_id,'view_portfolio')
  or private.is_platform_privileged()
);

drop policy if exists organization_kpi_policies_select on public.organization_kpi_policies;
create policy organization_kpi_policies_select on public.organization_kpi_policies
for select to authenticated using (
  private.has_workspace_permission(organization_id,'view_portfolio')
  or private.has_workspace_permission(organization_id,'view_dashboard')
  or private.is_platform_privileged()
);

drop policy if exists organization_branding_select on public.organization_branding;
create policy organization_branding_select on public.organization_branding
for select to authenticated using (
  exists (
    select 1 from public.organization_members m
    where m.organization_id=organization_branding.organization_id
      and m.user_id=(select auth.uid())
  )
  or private.is_platform_privileged()
);

create or replace function private.permission_defaults(p_role text)
returns jsonb
language sql
immutable
set search_path to ''
as $$
  select case lower(coalesce(p_role,'viewer'))
    when 'owner' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',false,'manage_kpi_policy',true,'manage_branding',true,
      'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_incidents',false,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

create or replace function public.list_my_workspaces()
returns table(
  organization_id uuid,
  organization_name text,
  plan text,
  role text,
  site_scope text[]
)
language sql
security definer
set search_path to ''
as $$
  select o.id,o.name,o.plan,m.role,coalesce(m.site_scope,'{}'::text[])
  from public.organization_members m
  join public.organizations o on o.id=m.organization_id
  where m.user_id=(select auth.uid())
  order by lower(o.name),o.id;
$$;

create or replace function public.list_my_portfolios()
returns table(
  id uuid,
  name text,
  slug text,
  role text,
  organization_count bigint,
  created_at timestamptz
)
language sql
security definer
set search_path to ''
as $$
  select p.id,p.name,p.slug,m.role,count(po.organization_id),p.created_at
  from public.enterprise_portfolios p
  join public.enterprise_portfolio_members m
    on m.portfolio_id=p.id and m.user_id=(select auth.uid())
  left join public.enterprise_portfolio_organizations po on po.portfolio_id=p.id
  group by p.id,p.name,p.slug,m.role,p.created_at
  order by lower(p.name);
$$;

create or replace function public.create_enterprise_portfolio(
  p_name text,
  p_initial_organization_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id uuid;
  v_slug text;
begin
  if btrim(coalesce(p_name,''))='' then raise exception 'Portfolio name is required'; end if;

  if p_initial_organization_id is null then
    if not private.is_platform_privileged() then
      raise exception 'An authorised initial organisation is required' using errcode='42501';
    end if;
  elsif not private.has_workspace_permission(p_initial_organization_id,'manage_portfolio')
        and not private.is_platform_privileged() then
    raise exception 'Portfolio creation requires Owner/Admin permission' using errcode='42501';
  end if;

  v_slug:=lower(regexp_replace(btrim(p_name),'[^a-zA-Z0-9]+','-','g'));
  v_slug:=trim(both '-' from v_slug)||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,8);

  insert into public.enterprise_portfolios(name,slug,created_by)
  values(btrim(p_name),v_slug,(select auth.uid()))
  returning id into v_id;

  insert into public.enterprise_portfolio_members(portfolio_id,user_id,role)
  values(v_id,(select auth.uid()),'owner');

  if p_initial_organization_id is not null then
    insert into public.enterprise_portfolio_organizations(portfolio_id,organization_id)
    values(v_id,p_initial_organization_id);
  end if;

  return v_id;
end;
$$;

create or replace function public.list_portfolio_organizations(p_portfolio_id uuid)
returns table(
  organization_id uuid,
  organization_name text,
  display_name text,
  region text,
  plan text,
  member_count bigint,
  site_count bigint,
  sort_order integer
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.can_view_portfolio(p_portfolio_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select o.id,o.name,po.display_name,po.region,o.plan,
         (select count(*) from public.organization_members m where m.organization_id=o.id),
         (select count(distinct d.site) from public.drivers d where d.organization_id=o.id and d.site is not null),
         po.sort_order
  from public.enterprise_portfolio_organizations po
  join public.organizations o on o.id=po.organization_id
  where po.portfolio_id=p_portfolio_id
  order by po.sort_order,lower(coalesce(po.display_name,o.name));
end;
$$;

create or replace function public.add_portfolio_organization(
  p_portfolio_id uuid,
  p_organization_id uuid,
  p_display_name text default null,
  p_region text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.can_manage_portfolio(p_portfolio_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.can_manage_organization_enterprise(p_organization_id) then
    raise exception 'Organisation not accessible' using errcode='42501';
  end if;

  insert into public.enterprise_portfolio_organizations(
    portfolio_id,organization_id,display_name,region
  ) values (
    p_portfolio_id,p_organization_id,
    nullif(btrim(coalesce(p_display_name,'')),''),
    nullif(btrim(coalesce(p_region,'')),'')
  )
  on conflict (portfolio_id,organization_id) do update
  set display_name=coalesce(excluded.display_name,public.enterprise_portfolio_organizations.display_name),
      region=coalesce(excluded.region,public.enterprise_portfolio_organizations.region);

  perform public.write_audit_event(
    p_organization_id,'portfolio_linked','enterprise_portfolio',p_portfolio_id::text,
    'Organisation linked to enterprise portfolio',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('portfolio_id',p_portfolio_id,'display_name',p_display_name,'region',p_region),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.remove_portfolio_organization(
  p_portfolio_id uuid,
  p_organization_id uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.can_manage_portfolio(p_portfolio_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  delete from public.enterprise_portfolio_organizations
  where portfolio_id=p_portfolio_id and organization_id=p_organization_id;

  perform public.write_audit_event(
    p_organization_id,'portfolio_unlinked','enterprise_portfolio',p_portfolio_id::text,
    'Organisation removed from enterprise portfolio',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('portfolio_id',p_portfolio_id),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.list_organization_hierarchy(p_organization_id uuid)
returns table(
  site text,
  display_name text,
  region text,
  country text,
  active boolean,
  driver_count bigint
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_enterprise_settings')
     and not private.has_workspace_permission(p_organization_id,'view_site_operations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  with sites as (
    select distinct upper(btrim(d.site)) as site
    from public.drivers d
    where d.organization_id=p_organization_id and nullif(btrim(d.site),'') is not null
    union
    select upper(btrim(s.site))
    from public.organization_site_profiles s
    where s.organization_id=p_organization_id
  )
  select sites.site,p.display_name,p.region,p.country,coalesce(p.active,true),
         (select count(*) from public.drivers d
          where d.organization_id=p_organization_id and upper(btrim(d.site))=sites.site and d.status='active')
  from sites
  left join public.organization_site_profiles p
    on p.organization_id=p_organization_id and upper(btrim(p.site))=sites.site
  order by sites.site;
end;
$$;

create or replace function public.upsert_organization_site_profile(
  p_organization_id uuid,
  p_site text,
  p_display_name text default null,
  p_region text default null,
  p_country text default null,
  p_active boolean default true
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_site text;
begin
  if not private.can_manage_organization_enterprise(p_organization_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  v_site:=upper(btrim(coalesce(p_site,'')));
  if v_site='' then raise exception 'Site is required'; end if;

  insert into public.organization_site_profiles(
    organization_id,site,display_name,region,country,active,updated_by
  ) values (
    p_organization_id,v_site,
    nullif(btrim(coalesce(p_display_name,'')),''),
    nullif(btrim(coalesce(p_region,'')),''),
    nullif(btrim(coalesce(p_country,'')),''),
    coalesce(p_active,true),(select auth.uid())
  )
  on conflict (organization_id,site) do update
  set display_name=excluded.display_name,
      region=excluded.region,
      country=excluded.country,
      active=excluded.active,
      updated_by=(select auth.uid()),
      updated_at=now();

  perform public.write_audit_event(
    p_organization_id,'site_profile_updated','organization_site',v_site,
    'Organisation hierarchy site profile updated',
    null,v_site,null,'{}'::jsonb,
    jsonb_build_object('display_name',p_display_name,'region',p_region,'country',p_country,'active',p_active),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.list_kpi_policies(p_organization_id uuid)
returns table(
  id uuid,
  site text,
  metric text,
  target numeric,
  direction text,
  warning_margin numeric,
  unit text,
  enabled boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_enterprise_settings')
     and not private.has_workspace_permission(p_organization_id,'view_dashboard')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select p.id,p.site,p.metric,p.target,p.direction,p.warning_margin,p.unit,p.enabled,p.updated_at
  from public.organization_kpi_policies p
  where p.organization_id=p_organization_id
  order by coalesce(p.site,''),p.metric;
end;
$$;

create or replace function public.upsert_kpi_policy(
  p_organization_id uuid,
  p_site text,
  p_metric text,
  p_target numeric,
  p_direction text default 'gte',
  p_warning_margin numeric default 0,
  p_unit text default 'percent',
  p_enabled boolean default true
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid; v_site text; v_metric text;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_kpi_policy')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_direction not in ('gte','lte') then raise exception 'Invalid direction'; end if;
  if p_unit not in ('percent','score','dpmo','count') then raise exception 'Invalid unit'; end if;

  v_site:=nullif(upper(btrim(coalesce(p_site,''))),'');
  v_metric:=lower(btrim(coalesce(p_metric,'')));
  if v_metric not in ('dcr','pod','iadc','mentor','cc','psb','reattempts','dsc_dpmo','lor','ce_dpmo','cdf_dpmo','concessions','total_score') then
    raise exception 'Unsupported KPI metric';
  end if;

  insert into public.organization_kpi_policies(
    organization_id,site,metric,target,direction,warning_margin,unit,enabled,updated_by
  ) values (
    p_organization_id,v_site,v_metric,p_target,p_direction,coalesce(p_warning_margin,0),p_unit,coalesce(p_enabled,true),(select auth.uid())
  )
  on conflict (organization_id,(coalesce(site,'*')),metric) do update
  set target=excluded.target,
      direction=excluded.direction,
      warning_margin=excluded.warning_margin,
      unit=excluded.unit,
      enabled=excluded.enabled,
      updated_by=(select auth.uid()),
      updated_at=now()
  returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'kpi_policy_updated','kpi_policy',v_id::text,
    'Enterprise KPI policy updated',
    null,v_site,null,'{}'::jsonb,
    jsonb_build_object('site',v_site,'metric',v_metric,'target',p_target,'direction',p_direction,'warning_margin',p_warning_margin,'unit',p_unit,'enabled',p_enabled),
    '{}'::jsonb
  );

  return v_id;
end;
$$;

create or replace function public.delete_kpi_policy(p_policy_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid; v_site text; v_metric text;
begin
  select organization_id,site,metric into v_org,v_site,v_metric
  from public.organization_kpi_policies where id=p_policy_id;
  if v_org is null then raise exception 'Policy not found'; end if;

  if not private.has_workspace_permission(v_org,'manage_kpi_policy')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  delete from public.organization_kpi_policies where id=p_policy_id;

  perform public.write_audit_event(
    v_org,'kpi_policy_deleted','kpi_policy',p_policy_id::text,
    'Enterprise KPI policy removed',
    null,v_site,null,jsonb_build_object('metric',v_metric),'{}'::jsonb,'{}'::jsonb
  );
end;
$$;

create or replace function public.get_organization_branding(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare v_brand jsonb;
begin
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
  ) and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select to_jsonb(b) into v_brand
  from public.organization_branding b
  where b.organization_id=p_organization_id;

  return coalesce(v_brand,jsonb_build_object(
    'organization_id',p_organization_id,
    'brand_name',null,
    'accent_color','#66E3CE',
    'secondary_color','#9B90FF',
    'logo_url',null,
    'footer_text',null,
    'show_metrixiq_brand',true
  ));
end;
$$;

create or replace function public.update_organization_branding(
  p_organization_id uuid,
  p_brand_name text default null,
  p_accent_color text default '#66E3CE',
  p_secondary_color text default '#9B90FF',
  p_logo_url text default null,
  p_footer_text text default null,
  p_show_metrixiq_brand boolean default true
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_branding')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if coalesce(p_accent_color,'') !~ '^#[0-9A-Fa-f]{6}$'
     or coalesce(p_secondary_color,'') !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Brand colours must use #RRGGBB';
  end if;
  if nullif(btrim(coalesce(p_logo_url,'')),'') is not null
     and p_logo_url !~ '^https://[A-Za-z0-9._~:/?#\[\]@!$&''()*+,;=%-]+$' then
    raise exception 'Logo URL must use HTTPS';
  end if;

  insert into public.organization_branding(
    organization_id,brand_name,accent_color,secondary_color,logo_url,footer_text,show_metrixiq_brand,updated_by
  ) values (
    p_organization_id,
    nullif(btrim(coalesce(p_brand_name,'')),''),
    upper(p_accent_color),upper(p_secondary_color),
    nullif(btrim(coalesce(p_logo_url,'')),''),
    nullif(btrim(coalesce(p_footer_text,'')),''),
    coalesce(p_show_metrixiq_brand,true),(select auth.uid())
  )
  on conflict (organization_id) do update
  set brand_name=excluded.brand_name,
      accent_color=excluded.accent_color,
      secondary_color=excluded.secondary_color,
      logo_url=excluded.logo_url,
      footer_text=excluded.footer_text,
      show_metrixiq_brand=excluded.show_metrixiq_brand,
      updated_by=(select auth.uid()),
      updated_at=now();

  perform public.write_audit_event(
    p_organization_id,'branding_updated','organization_branding',p_organization_id::text,
    'Workspace white-label branding updated',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('brand_name',p_brand_name,'accent_color',p_accent_color,'secondary_color',p_secondary_color,'logo_url',p_logo_url,'footer_text',p_footer_text,'show_metrixiq_brand',p_show_metrixiq_brand),
    '{}'::jsonb
  );
end;
$$;

create or replace function public.list_portfolio_weeks(p_portfolio_id uuid)
returns table(week_label text,year integer,week integer)
language plpgsql
security definer
set search_path to ''
as $portfolio_weeks$
begin
  if not private.can_view_portfolio(p_portfolio_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select sc.week_label,max(sc.year) as year,max(sc.week) as week
  from public.site_scorecards sc
  join public.enterprise_portfolio_organizations po
    on po.organization_id=sc.organization_id
  where po.portfolio_id=p_portfolio_id
  group by sc.week_label
  order by max(sc.year),max(sc.week);
end;
$portfolio_weeks$;

create or replace function public.list_portfolio_benchmark(
  p_portfolio_id uuid,
  p_week_label text default null
)
returns table(
  organization_id uuid,
  organization_name text,
  region text,
  site text,
  week_label text,
  site_score numeric,
  standing text,
  site_rank integer,
  driver_count bigint,
  average_driver_score numeric,
  average_fico numeric,
  average_dcr numeric,
  average_pod numeric,
  average_cc numeric,
  concessions numeric,
  fair_poor bigint,
  benchmark_rank bigint
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.can_view_portfolio(p_portfolio_id) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  with portfolio_orgs as (
    select po.organization_id,coalesce(po.display_name,o.name) as organization_name,po.region
    from public.enterprise_portfolio_organizations po
    join public.organizations o on o.id=po.organization_id
    where po.portfolio_id=p_portfolio_id
  ),
  metric_base as (
    select dm.*,d.site,d.full_name,
           private.driver_point_score(
             coalesce(dm.mentor_score,dm.ementor,dm.fico),
             dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
           ) as total_score,
           row_number() over (
             partition by dm.organization_id,dm.driver_id
             order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc
           ) as rn
    from public.driver_metrics dm
    join public.drivers d on d.id=dm.driver_id
    join portfolio_orgs po on po.organization_id=dm.organization_id
    where p_week_label is null or dm.week_label=p_week_label
  ),
  driver_agg as (
    select m.organization_id,upper(btrim(m.site)) as site,max(m.week_label) as week_label,
           count(*) filter (where m.rn=1) as driver_count,
           round(avg(m.total_score) filter (where m.rn=1),2) as average_driver_score,
           round(avg(coalesce(m.mentor_score,m.ementor,m.fico)) filter (where m.rn=1),2) as average_fico,
           round(avg(case when m.dcr between 0 and 1 then m.dcr*100 else m.dcr end) filter (where m.rn=1),2) as average_dcr,
           round(avg(case when m.pod between 0 and 1 then m.pod*100 else m.pod end) filter (where m.rn=1),2) as average_pod,
           round(avg(case when m.cc between 0 and 1 then m.cc*100 else m.cc end) filter (where m.rn=1),2) as average_cc,
           coalesce(sum(m.concessions) filter (where m.rn=1),0) as concessions,
           count(*) filter (where m.rn=1 and m.total_score<70) as fair_poor
    from metric_base m
    where m.site is not null
    group by m.organization_id,upper(btrim(m.site))
  ),
  card_ranked as (
    select sc.*,
           row_number() over (
             partition by sc.organization_id,upper(btrim(sc.site))
             order by sc.year desc,sc.week desc,sc.updated_at desc
           ) as rn
    from public.site_scorecards sc
    join portfolio_orgs po on po.organization_id=sc.organization_id
    where p_week_label is null or sc.week_label=p_week_label
  ),
  combined as (
    select a.organization_id,po.organization_name,coalesce(sp.region,po.region) as region,a.site,a.week_label,
           cr.overall_score as site_score,cr.standing,cr.site_rank,
           a.driver_count,a.average_driver_score,a.average_fico,a.average_dcr,a.average_pod,a.average_cc,
           a.concessions,a.fair_poor
    from driver_agg a
    join portfolio_orgs po on po.organization_id=a.organization_id
    left join public.organization_site_profiles sp
      on sp.organization_id=a.organization_id and upper(btrim(sp.site))=a.site
    left join card_ranked cr
      on cr.organization_id=a.organization_id and upper(btrim(cr.site))=a.site and cr.rn=1
  )
  select c.*,
         dense_rank() over (order by c.average_driver_score desc nulls last) as benchmark_rank
  from combined c
  order by benchmark_rank,c.organization_name,c.site;
end;
$$;

grant execute on function public.list_my_workspaces() to authenticated;
grant execute on function public.list_my_portfolios() to authenticated;
grant execute on function public.create_enterprise_portfolio(text,uuid) to authenticated;
grant execute on function public.list_portfolio_organizations(uuid) to authenticated;
grant execute on function public.add_portfolio_organization(uuid,uuid,text,text) to authenticated;
grant execute on function public.remove_portfolio_organization(uuid,uuid) to authenticated;
grant execute on function public.list_organization_hierarchy(uuid) to authenticated;
grant execute on function public.upsert_organization_site_profile(uuid,text,text,text,text,boolean) to authenticated;
grant execute on function public.list_kpi_policies(uuid) to authenticated;
grant execute on function public.upsert_kpi_policy(uuid,text,text,numeric,text,numeric,text,boolean) to authenticated;
grant execute on function public.delete_kpi_policy(uuid) to authenticated;
grant execute on function public.get_organization_branding(uuid) to authenticated;
grant execute on function public.update_organization_branding(uuid,text,text,text,text,text,boolean) to authenticated;
grant execute on function public.list_portfolio_weeks(uuid) to authenticated;
grant execute on function public.list_portfolio_benchmark(uuid,text) to authenticated;
;