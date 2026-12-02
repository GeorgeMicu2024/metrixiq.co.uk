-- Source migration 20260919212242 automation_workflows_v8_core
-- MetrixIQ Automation & Workflow Engine V8 - Core
-- Rules, playbooks, approvals, SLA policies, routing and auditable workflow state.

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text null,
  enabled boolean not null default false,
  site text null,
  trigger_type text not null check (trigger_type in (
    'fico_below','total_score_below','concessions_above','dcr_wow_drop',
    'stale_source','overdue_coaching','overdue_incident','scheduled_digest'
  )),
  condition_config jsonb not null default '{}'::jsonb,
  action_type text not null check (action_type in (
    'manager_task','notification','coaching','incident','playbook','approval'
  )),
  action_config jsonb not null default '{}'::jsonb,
  schedule_mode text not null default 'event' check (schedule_mode in ('event','manual','daily','weekly')),
  schedule_day integer null check (schedule_day between 0 and 6),
  schedule_hour integer null check (schedule_hour between 0 and 23),
  next_run_at timestamptz null,
  last_run_at timestamptz null,
  created_by uuid null references auth.users(id) on delete set null,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,name)
);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rule_id uuid null references public.automation_rules(id) on delete set null,
  status text not null default 'running' check (status in ('running','succeeded','failed','skipped')),
  matched_count integer not null default 0,
  action_count integer not null default 0,
  error_message text null,
  context jsonb not null default '{}'::jsonb,
  triggered_by uuid null references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz null
);

create table if not exists public.workflow_playbooks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  playbook_key text not null,
  name text not null,
  description text null,
  category text not null default 'operations',
  enabled boolean not null default true,
  built_in boolean not null default false,
  steps jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,playbook_key)
);

create table if not exists public.workflow_instances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  playbook_id uuid not null references public.workflow_playbooks(id) on delete restrict,
  driver_id uuid null references public.drivers(id) on delete set null,
  site text null,
  week_label text null,
  title text not null,
  status text not null default 'open' check (status in ('open','in_progress','waiting_approval','completed','cancelled')),
  current_step integer not null default 0,
  assigned_to uuid null references auth.users(id) on delete set null,
  due_at timestamptz null,
  completed_at timestamptz null,
  source_type text null,
  source_id text null,
  dedupe_key text null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists workflow_instances_dedupe_idx
  on public.workflow_instances(organization_id,dedupe_key)
  where dedupe_key is not null;

create table if not exists public.workflow_step_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_instance_id uuid not null references public.workflow_instances(id) on delete cascade,
  step_key text not null,
  step_order integer not null,
  title text not null,
  step_type text not null default 'action' check (step_type in ('review','action','coaching','evidence','approval','follow_up','verify')),
  status text not null default 'open' check (status in ('open','in_progress','waiting_approval','completed','skipped','cancelled')),
  assigned_to uuid null references auth.users(id) on delete set null,
  due_at timestamptz null,
  completed_at timestamptz null,
  notes text null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workflow_instance_id,step_order)
);

create table if not exists public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_instance_id uuid null references public.workflow_instances(id) on delete cascade,
  workflow_step_id uuid null references public.workflow_step_runs(id) on delete cascade,
  driver_id uuid null references public.drivers(id) on delete set null,
  site text null,
  entity_type text not null,
  entity_id text null,
  request_type text not null,
  title text not null,
  detail text null,
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  dedupe_key text null,
  requested_by uuid null references auth.users(id) on delete set null,
  requested_at timestamptz not null default now(),
  reviewed_by uuid null references auth.users(id) on delete set null,
  reviewed_at timestamptz null,
  decision_note text null,
  metadata jsonb not null default '{}'::jsonb
);
create unique index if not exists approval_requests_dedupe_idx
  on public.approval_requests(organization_id,dedupe_key)
  where dedupe_key is not null;

create table if not exists public.workflow_sla_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text null,
  entity_type text not null check (entity_type in ('manager_task','coaching','incident','approval','workflow')),
  priority text not null default 'medium' check (priority in ('low','medium','high','critical','any')),
  acknowledgement_hours integer not null default 24 check (acknowledgement_hours between 1 and 720),
  resolution_hours integer not null default 168 check (resolution_hours between 1 and 2160),
  escalation_hours integer not null default 24 check (escalation_hours between 1 and 720),
  enabled boolean not null default true,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists workflow_sla_policy_scope_idx
  on public.workflow_sla_policies(organization_id,coalesce(site,'*'),entity_type,priority);

create table if not exists public.workflow_notification_routes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category text not null,
  minimum_severity text not null default 'medium' check (minimum_severity in ('info','low','medium','high','critical')),
  channel text not null default 'in_app' check (channel in ('in_app','email_digest','whatsapp_summary')),
  recipient_role text not null default 'manager' check (recipient_role in ('owner','admin','manager','dispatcher')),
  enabled boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists workflow_notification_route_unique
  on public.workflow_notification_routes(organization_id,category,channel,recipient_role);

create table if not exists public.workflow_delivery_queue (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  route_id uuid null references public.workflow_notification_routes(id) on delete set null,
  channel text not null check (channel in ('email_digest','whatsapp_summary')),
  category text not null,
  severity text not null,
  title text not null,
  message text null,
  driver_id uuid null references public.drivers(id) on delete set null,
  site text null,
  status text not null default 'queued' check (status in ('queued','prepared','sent','failed','cancelled')),
  dedupe_key text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz null,
  unique (organization_id,dedupe_key,channel)
);

create index if not exists automation_rules_org_enabled_idx on public.automation_rules(organization_id,enabled,trigger_type);
create index if not exists automation_runs_org_started_idx on public.automation_runs(organization_id,started_at desc);
create index if not exists workflow_instances_org_status_idx on public.workflow_instances(organization_id,status,due_at);
create index if not exists workflow_step_runs_instance_idx on public.workflow_step_runs(workflow_instance_id,step_order);
create index if not exists approval_requests_org_status_idx on public.approval_requests(organization_id,status,requested_at desc);
create index if not exists workflow_delivery_queue_org_status_idx on public.workflow_delivery_queue(organization_id,status,created_at desc);

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
alter table public.workflow_playbooks enable row level security;
alter table public.workflow_instances enable row level security;
alter table public.workflow_step_runs enable row level security;
alter table public.approval_requests enable row level security;
alter table public.workflow_sla_policies enable row level security;
alter table public.workflow_notification_routes enable row level security;
alter table public.workflow_delivery_queue enable row level security;

revoke insert,update,delete on public.automation_rules from authenticated;
revoke insert,update,delete on public.automation_runs from authenticated;
revoke insert,update,delete on public.workflow_playbooks from authenticated;
revoke insert,update,delete on public.workflow_instances from authenticated;
revoke insert,update,delete on public.workflow_step_runs from authenticated;
revoke insert,update,delete on public.approval_requests from authenticated;
revoke insert,update,delete on public.workflow_sla_policies from authenticated;
revoke insert,update,delete on public.workflow_notification_routes from authenticated;
revoke insert,update,delete on public.workflow_delivery_queue from authenticated;

grant select on public.automation_rules,public.automation_runs,public.workflow_playbooks,
  public.workflow_instances,public.workflow_step_runs,public.approval_requests,
  public.workflow_sla_policies,public.workflow_notification_routes,public.workflow_delivery_queue
to authenticated;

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
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',false,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,'view_workflows',true,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_automations',false,'manage_workflows',true,'approve_workflows',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,'view_workflows',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_incidents',false,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_automations',false,'manage_workflows',false,'approve_workflows',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

drop policy if exists automation_rules_select on public.automation_rules;
create policy automation_rules_select on public.automation_rules for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

drop policy if exists automation_runs_select on public.automation_runs;
create policy automation_runs_select on public.automation_runs for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

drop policy if exists workflow_playbooks_select on public.workflow_playbooks;
create policy workflow_playbooks_select on public.workflow_playbooks for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

drop policy if exists workflow_instances_select on public.workflow_instances;
create policy workflow_instances_select on public.workflow_instances for select to authenticated
using (
  (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged())
  and (driver_id is null or private.can_access_driver(organization_id,driver_id) or private.is_platform_privileged())
  and (site is null or private.can_access_site(organization_id,site) or private.is_platform_privileged())
);

drop policy if exists workflow_step_runs_select on public.workflow_step_runs;
create policy workflow_step_runs_select on public.workflow_step_runs for select to authenticated
using (
  exists (
    select 1 from public.workflow_instances w
    where w.id=workflow_step_runs.workflow_instance_id
      and (private.has_workspace_permission(w.organization_id,'view_workflows') or private.is_platform_privileged())
      and (w.driver_id is null or private.can_access_driver(w.organization_id,w.driver_id) or private.is_platform_privileged())
  )
);

drop policy if exists approval_requests_select on public.approval_requests;
create policy approval_requests_select on public.approval_requests for select to authenticated
using (
  (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged())
  and (driver_id is null or private.can_access_driver(organization_id,driver_id) or private.is_platform_privileged())
);

drop policy if exists workflow_sla_policies_select on public.workflow_sla_policies;
create policy workflow_sla_policies_select on public.workflow_sla_policies for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

drop policy if exists workflow_notification_routes_select on public.workflow_notification_routes;
create policy workflow_notification_routes_select on public.workflow_notification_routes for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

drop policy if exists workflow_delivery_queue_select on public.workflow_delivery_queue;
create policy workflow_delivery_queue_select on public.workflow_delivery_queue for select to authenticated
using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());

create or replace function private.next_automation_time(
  p_mode text,
  p_day integer,
  p_hour integer,
  p_from timestamptz default now()
)
returns timestamptz
language plpgsql
immutable
set search_path to ''
as $$
declare
  v_base timestamptz;
  v_days integer;
begin
  if p_mode='daily' then
    v_base:=date_trunc('day',p_from)+make_interval(hours=>coalesce(p_hour,8));
    if v_base<=p_from then v_base:=v_base+interval '1 day'; end if;
    return v_base;
  elsif p_mode='weekly' then
    v_base:=date_trunc('day',p_from)+make_interval(hours=>coalesce(p_hour,8));
    v_days:=mod(coalesce(p_day,1)-extract(dow from v_base)::integer+7,7);
    v_base:=v_base+make_interval(days=>v_days);
    if v_base<=p_from then v_base:=v_base+interval '7 days'; end if;
    return v_base;
  end if;
  return null;
end;
$$;

create or replace function public.ensure_default_workflow_config(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  insert into public.workflow_playbooks(
    organization_id,playbook_key,name,description,category,enabled,built_in,steps,metadata
  ) values
  (
    p_organization_id,'fico_recovery','FICO Recovery',
    'Detect safety-score weakness, review evidence, coach, follow up and verify the next scorecard.',
    'performance',true,true,
    '[
      {"key":"review","title":"Review FICO evidence","type":"review","due_hours":24},
      {"key":"coach","title":"Complete driver coaching","type":"coaching","due_hours":48},
      {"key":"follow_up","title":"Follow up with driver","type":"follow_up","due_hours":120},
      {"key":"verify","title":"Verify next scorecard improvement","type":"verify","due_hours":240},
      {"key":"close_approval","title":"Manager closure approval","type":"approval","due_hours":48}
    ]'::jsonb,
    '{"metric":"mentor","target":815}'::jsonb
  ),
  (
    p_organization_id,'dnr_investigation','DNR Investigation',
    'Review delivery evidence, driver context and root cause before closing a DNR investigation.',
    'evidence',true,true,
    '[
      {"key":"evidence","title":"Review POD, contact and location evidence","type":"evidence","due_hours":24},
      {"key":"driver_statement","title":"Record driver statement","type":"review","due_hours":48},
      {"key":"root_cause","title":"Confirm root cause and corrective action","type":"action","due_hours":72},
      {"key":"coach","title":"Complete coaching if required","type":"coaching","due_hours":120},
      {"key":"close_approval","title":"Approve investigation closure","type":"approval","due_hours":48}
    ]'::jsonb,
    '{"category":"dnr"}'::jsonb
  ),
  (
    p_organization_id,'poor_performance','Poor Performance Recovery',
    'Structured two-week performance recovery with evidence review, coaching, target setting and escalation.',
    'performance',true,true,
    '[
      {"key":"review","title":"Review two-week scorecard trend","type":"review","due_hours":24},
      {"key":"target","title":"Set recovery target","type":"action","due_hours":48},
      {"key":"coach","title":"Complete formal coaching","type":"coaching","due_hours":72},
      {"key":"follow_up","title":"Review next operating week","type":"follow_up","due_hours":192},
      {"key":"verify","title":"Verify improvement against target","type":"verify","due_hours":240},
      {"key":"close_approval","title":"Approve recovery outcome","type":"approval","due_hours":48}
    ]'::jsonb,
    '{"threshold":70,"consecutive_periods":2}'::jsonb
  )
  on conflict (organization_id,playbook_key) do nothing;

  insert into public.workflow_sla_policies(
    organization_id,site,entity_type,priority,acknowledgement_hours,resolution_hours,escalation_hours,enabled
  ) values
    (p_organization_id,null,'manager_task','any',24,72,24,true),
    (p_organization_id,null,'coaching','any',24,168,24,true),
    (p_organization_id,null,'incident','any',12,96,12,true),
    (p_organization_id,null,'approval','any',12,48,12,true),
    (p_organization_id,null,'workflow','any',24,240,24,true)
  on conflict (organization_id,(coalesce(site,'*')),entity_type,priority) do nothing;

  insert into public.workflow_notification_routes(
    organization_id,category,minimum_severity,channel,recipient_role,enabled
  ) values
    (p_organization_id,'sla','high','in_app','manager',true),
    (p_organization_id,'automation','medium','in_app','manager',true)
  on conflict (organization_id,category,channel,recipient_role) do nothing;
end;
$$;

create or replace function public.list_automation_rules(p_organization_id uuid)
returns setof public.automation_rules
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.ensure_default_workflow_config(p_organization_id);
  return query select * from public.automation_rules
  where organization_id=p_organization_id
  order by enabled desc,lower(name);
end;
$$;

create or replace function public.upsert_automation_rule(
  p_organization_id uuid,
  p_rule_id uuid,
  p_name text,
  p_description text,
  p_enabled boolean,
  p_site text,
  p_trigger_type text,
  p_condition_config jsonb,
  p_action_type text,
  p_action_config jsonb,
  p_schedule_mode text,
  p_schedule_day integer,
  p_schedule_hour integer
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id uuid;
  v_next timestamptz;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Rule name is required'; end if;
  if p_trigger_type not in ('fico_below','total_score_below','concessions_above','dcr_wow_drop','stale_source','overdue_coaching','overdue_incident','scheduled_digest') then
    raise exception 'Invalid trigger type';
  end if;
  if p_action_type not in ('manager_task','notification','coaching','incident','playbook','approval') then
    raise exception 'Invalid action type';
  end if;
  if p_schedule_mode not in ('event','manual','daily','weekly') then raise exception 'Invalid schedule mode'; end if;

  v_next:=private.next_automation_time(p_schedule_mode,p_schedule_day,p_schedule_hour,now());

  if p_rule_id is null then
    insert into public.automation_rules(
      organization_id,name,description,enabled,site,trigger_type,condition_config,
      action_type,action_config,schedule_mode,schedule_day,schedule_hour,next_run_at,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),nullif(btrim(coalesce(p_description,'')),''),
      coalesce(p_enabled,false),nullif(upper(btrim(coalesce(p_site,''))),''),
      p_trigger_type,coalesce(p_condition_config,'{}'::jsonb),
      p_action_type,coalesce(p_action_config,'{}'::jsonb),
      p_schedule_mode,p_schedule_day,p_schedule_hour,v_next,(select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.automation_rules
    set name=btrim(p_name),
        description=nullif(btrim(coalesce(p_description,'')),''),
        enabled=coalesce(p_enabled,false),
        site=nullif(upper(btrim(coalesce(p_site,''))),''),
        trigger_type=p_trigger_type,
        condition_config=coalesce(p_condition_config,'{}'::jsonb),
        action_type=p_action_type,
        action_config=coalesce(p_action_config,'{}'::jsonb),
        schedule_mode=p_schedule_mode,
        schedule_day=p_schedule_day,
        schedule_hour=p_schedule_hour,
        next_run_at=case
          when schedule_mode is distinct from p_schedule_mode
            or schedule_day is distinct from p_schedule_day
            or schedule_hour is distinct from p_schedule_hour
          then v_next else next_run_at end,
        updated_by=(select auth.uid()),
        updated_at=now()
    where id=p_rule_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Rule not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'automation_rule_saved','automation_rule',v_id::text,'Automation rule saved',
    null,p_site,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'trigger_type',p_trigger_type,'action_type',p_action_type,'enabled',p_enabled,'schedule_mode',p_schedule_mode),
    jsonb_build_object('condition_config',p_condition_config,'action_config',p_action_config)
  );
  return v_id;
end;
$$;

create or replace function public.set_automation_rule_enabled(p_rule_id uuid,p_enabled boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.automation_rules where id=p_rule_id;
  if v_org is null then raise exception 'Rule not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  update public.automation_rules
  set enabled=coalesce(p_enabled,false),updated_by=(select auth.uid()),updated_at=now()
  where id=p_rule_id;
end;
$$;

create or replace function public.list_automation_runs(p_organization_id uuid,p_limit integer default 200)
returns table(
  id uuid,rule_id uuid,rule_name text,status text,matched_count integer,action_count integer,
  error_message text,context jsonb,triggered_by uuid,triggered_by_name text,
  started_at timestamptz,finished_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select r.id,r.rule_id,a.name,r.status,r.matched_count,r.action_count,r.error_message,r.context,
         r.triggered_by,p.full_name,r.started_at,r.finished_at
  from public.automation_runs r
  left join public.automation_rules a on a.id=r.rule_id
  left join public.profiles p on p.id=r.triggered_by
  where r.organization_id=p_organization_id
  order by r.started_at desc
  limit greatest(1,least(coalesce(p_limit,200),1000));
end;
$$;

create or replace function public.list_workflow_playbooks(p_organization_id uuid)
returns setof public.workflow_playbooks
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.ensure_default_workflow_config(p_organization_id);
  return query select * from public.workflow_playbooks
  where organization_id=p_organization_id
  order by built_in desc,lower(name);
end;
$$;

create or replace function public.start_playbook_workflow(
  p_organization_id uuid,
  p_playbook_key text,
  p_driver_id uuid default null,
  p_site text default null,
  p_week_label text default null,
  p_title text default null,
  p_source_type text default 'manual',
  p_source_id text default null,
  p_dedupe_key text default null,
  p_assigned_to uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_playbook public.workflow_playbooks%rowtype;
  v_id uuid;
  v_step jsonb;
  v_due_hours integer;
  v_site text;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  perform public.ensure_default_workflow_config(p_organization_id);

  select * into v_playbook from public.workflow_playbooks
  where organization_id=p_organization_id and playbook_key=p_playbook_key and enabled=true;
  if not found then raise exception 'Playbook not found'; end if;

  if p_driver_id is not null then
    if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then
      raise exception 'Driver not accessible' using errcode='42501';
    end if;
    select site into v_site from public.drivers where id=p_driver_id and organization_id=p_organization_id;
  end if;
  v_site:=coalesce(nullif(upper(btrim(coalesce(p_site,''))),''),v_site);

  if p_dedupe_key is not null then
    select id into v_id from public.workflow_instances
    where organization_id=p_organization_id and dedupe_key=p_dedupe_key and status not in ('completed','cancelled')
    order by created_at desc limit 1;
    if v_id is not null then return v_id; end if;
  end if;

  v_step:=v_playbook.steps->0;
  v_due_hours:=greatest(1,coalesce((v_step->>'due_hours')::integer,24));

  insert into public.workflow_instances(
    organization_id,playbook_id,driver_id,site,week_label,title,status,current_step,assigned_to,due_at,
    source_type,source_id,dedupe_key,metadata,created_by
  ) values (
    p_organization_id,v_playbook.id,p_driver_id,v_site,nullif(btrim(coalesce(p_week_label,'')),''),
    coalesce(nullif(btrim(coalesce(p_title,'')),''),v_playbook.name),
    'in_progress',0,p_assigned_to,now()+make_interval(hours=>v_due_hours),
    p_source_type,p_source_id,p_dedupe_key,coalesce(p_metadata,'{}'::jsonb),(select auth.uid())
  ) returning id into v_id;

  if v_step is not null then
    insert into public.workflow_step_runs(
      organization_id,workflow_instance_id,step_key,step_order,title,step_type,status,assigned_to,due_at,metadata
    ) values (
      p_organization_id,v_id,coalesce(v_step->>'key','step_1'),0,coalesce(v_step->>'title','Step 1'),
      coalesce(v_step->>'type','action'),'open',p_assigned_to,
      now()+make_interval(hours=>v_due_hours),v_step
    );
  end if;

  perform public.write_audit_event(
    p_organization_id,'workflow_started','workflow_instance',v_id::text,'Workflow playbook started',
    p_driver_id,v_site,p_week_label,'{}'::jsonb,
    jsonb_build_object('playbook_key',p_playbook_key,'title',coalesce(p_title,v_playbook.name),'source_type',p_source_type),
    coalesce(p_metadata,'{}'::jsonb)
  );

  return v_id;
end;
$$;

create or replace function private.advance_workflow_after_step(p_instance_id uuid,p_completed_order integer)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_instance public.workflow_instances%rowtype;
  v_playbook public.workflow_playbooks%rowtype;
  v_next_order integer:=p_completed_order+1;
  v_step jsonb;
  v_step_id uuid;
  v_due_hours integer;
begin
  select * into v_instance from public.workflow_instances where id=p_instance_id;
  if not found then return; end if;
  select * into v_playbook from public.workflow_playbooks where id=v_instance.playbook_id;
  v_step:=v_playbook.steps->v_next_order;

  if v_step is null then
    update public.workflow_instances
    set status='completed',current_step=v_next_order,completed_at=now(),updated_at=now()
    where id=p_instance_id;
    return;
  end if;

  v_due_hours:=greatest(1,coalesce((v_step->>'due_hours')::integer,24));

  insert into public.workflow_step_runs(
    organization_id,workflow_instance_id,step_key,step_order,title,step_type,status,assigned_to,due_at,metadata
  ) values (
    v_instance.organization_id,p_instance_id,coalesce(v_step->>'key','step_'||(v_next_order+1)),v_next_order,
    coalesce(v_step->>'title','Step '||(v_next_order+1)),coalesce(v_step->>'type','action'),
    case when coalesce(v_step->>'type','action')='approval' then 'waiting_approval' else 'open' end,
    v_instance.assigned_to,now()+make_interval(hours=>v_due_hours),v_step
  ) returning id into v_step_id;

  update public.workflow_instances
  set current_step=v_next_order,
      status=case when coalesce(v_step->>'type','action')='approval' then 'waiting_approval' else 'in_progress' end,
      due_at=now()+make_interval(hours=>v_due_hours),
      updated_at=now()
  where id=p_instance_id;

  if coalesce(v_step->>'type','action')='approval' then
    insert into public.approval_requests(
      organization_id,workflow_instance_id,workflow_step_id,driver_id,site,entity_type,entity_id,
      request_type,title,detail,priority,status,dedupe_key,requested_by,metadata
    ) values (
      v_instance.organization_id,p_instance_id,v_step_id,v_instance.driver_id,v_instance.site,
      'workflow',p_instance_id::text,'workflow_step',
      coalesce(v_step->>'title','Workflow approval'),
      'Approval is required before this workflow can continue.',
      'high','pending','workflow:'||p_instance_id::text||':step:'||v_next_order::text,
      (select auth.uid()),v_step
    )
    on conflict (organization_id,dedupe_key) where dedupe_key is not null do nothing;
  end if;
end;
$$;

create or replace function public.complete_workflow_step(p_step_id uuid,p_notes text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_step public.workflow_step_runs%rowtype; v_instance public.workflow_instances%rowtype;
begin
  select * into v_step from public.workflow_step_runs where id=p_step_id;
  if not found then raise exception 'Workflow step not found'; end if;
  select * into v_instance from public.workflow_instances where id=v_step.workflow_instance_id;

  if not private.has_workspace_permission(v_step.organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if v_step.step_type='approval' then raise exception 'Approval steps must be decided from Approval Center'; end if;
  if v_step.status in ('completed','skipped','cancelled') then return; end if;

  update public.workflow_step_runs
  set status='completed',completed_at=now(),notes=coalesce(nullif(btrim(coalesce(p_notes,'')),''),notes),updated_at=now()
  where id=p_step_id;

  perform private.advance_workflow_after_step(v_step.workflow_instance_id,v_step.step_order);

  perform public.write_audit_event(
    v_step.organization_id,'workflow_step_completed','workflow_step',p_step_id::text,'Workflow step completed',
    v_instance.driver_id,v_instance.site,v_instance.week_label,
    jsonb_build_object('status',v_step.status),
    jsonb_build_object('status','completed','step_key',v_step.step_key),
    jsonb_build_object('notes',p_notes)
  );
end;
$$;

create or replace function public.request_entity_approval(
  p_organization_id uuid,
  p_entity_type text,
  p_entity_id text,
  p_request_type text,
  p_title text,
  p_detail text default null,
  p_priority text default 'medium',
  p_driver_id uuid default null,
  p_site text default null,
  p_dedupe_key text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_driver_id is not null and not private.is_platform_privileged()
     and not private.can_access_driver(p_organization_id,p_driver_id) then
    raise exception 'Driver not accessible' using errcode='42501';
  end if;

  if p_dedupe_key is not null then
    select id into v_id from public.approval_requests
    where organization_id=p_organization_id and dedupe_key=p_dedupe_key and status='pending'
    limit 1;
    if v_id is not null then return v_id; end if;
  end if;

  insert into public.approval_requests(
    organization_id,driver_id,site,entity_type,entity_id,request_type,title,detail,priority,status,
    dedupe_key,requested_by,metadata
  ) values (
    p_organization_id,p_driver_id,nullif(upper(btrim(coalesce(p_site,''))),''),
    p_entity_type,p_entity_id,p_request_type,coalesce(nullif(btrim(p_title),''),'Approval request'),
    nullif(btrim(coalesce(p_detail,'')),''),
    case when p_priority in ('low','medium','high','critical') then p_priority else 'medium' end,
    'pending',p_dedupe_key,(select auth.uid()),coalesce(p_metadata,'{}'::jsonb)
  ) returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'approval_requested','approval_request',v_id::text,'Approval requested',
    p_driver_id,p_site,null,'{}'::jsonb,
    jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'request_type',p_request_type,'title',p_title),
    coalesce(p_metadata,'{}'::jsonb)
  );
  return v_id;
end;
$$;

create or replace function public.decide_approval_request(
  p_approval_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_req public.approval_requests%rowtype;
begin
  select * into v_req from public.approval_requests where id=p_approval_id;
  if not found then raise exception 'Approval request not found'; end if;

  if not private.has_workspace_permission(v_req.organization_id,'approve_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  if v_req.status<>'pending' then raise exception 'Approval is no longer pending'; end if;

  update public.approval_requests
  set status=p_decision,reviewed_by=(select auth.uid()),reviewed_at=now(),
      decision_note=nullif(btrim(coalesce(p_note,'')),'')
  where id=p_approval_id;

  if v_req.workflow_step_id is not null then
    if p_decision='approved' then
      update public.workflow_step_runs
      set status='completed',completed_at=now(),notes=coalesce(nullif(btrim(coalesce(p_note,'')),''),notes),updated_at=now()
      where id=v_req.workflow_step_id;
      perform private.advance_workflow_after_step(v_req.workflow_instance_id,
        (select step_order from public.workflow_step_runs where id=v_req.workflow_step_id));
    else
      update public.workflow_step_runs
      set status='open',notes=coalesce(nullif(btrim(coalesce(p_note,'')),''),notes),updated_at=now()
      where id=v_req.workflow_step_id;
      update public.workflow_instances set status='in_progress',updated_at=now()
      where id=v_req.workflow_instance_id;
    end if;
  end if;

  perform public.write_audit_event(
    v_req.organization_id,'approval_decided','approval_request',v_req.id::text,'Approval request '||p_decision,
    v_req.driver_id,v_req.site,null,
    jsonb_build_object('status',v_req.status),
    jsonb_build_object('status',p_decision,'decision_note',p_note),
    jsonb_build_object('entity_type',v_req.entity_type,'entity_id',v_req.entity_id)
  );
end;
$$;

create or replace function public.list_approval_requests(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 500
)
returns table(
  id uuid,workflow_instance_id uuid,workflow_step_id uuid,driver_id uuid,driver_name text,trid text,site text,
  entity_type text,entity_id text,request_type text,title text,detail text,priority text,status text,
  requested_by uuid,requested_by_name text,requested_at timestamptz,reviewed_by uuid,reviewed_by_name text,
  reviewed_at timestamptz,decision_note text,metadata jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select a.id,a.workflow_instance_id,a.workflow_step_id,a.driver_id,d.full_name,d.trid,a.site,
         a.entity_type,a.entity_id,a.request_type,a.title,a.detail,a.priority,a.status,
         a.requested_by,rq.full_name,a.requested_at,a.reviewed_by,rv.full_name,
         a.reviewed_at,a.decision_note,a.metadata
  from public.approval_requests a
  left join public.drivers d on d.id=a.driver_id
  left join public.profiles rq on rq.id=a.requested_by
  left join public.profiles rv on rv.id=a.reviewed_by
  where a.organization_id=p_organization_id
    and (p_status is null or a.status=p_status)
    and (a.driver_id is null or private.is_platform_privileged() or private.can_access_driver(a.organization_id,a.driver_id))
    and (a.site is null or private.is_platform_privileged() or private.can_access_site(a.organization_id,a.site))
  order by case a.priority when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
           a.requested_at desc
  limit greatest(1,least(coalesce(p_limit,500),2000));
end;
$$;

create or replace function public.list_workflow_instances(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 500
)
returns table(
  id uuid,playbook_id uuid,playbook_key text,playbook_name text,driver_id uuid,driver_name text,trid text,
  site text,week_label text,title text,status text,current_step integer,assigned_to uuid,assigned_name text,
  due_at timestamptz,completed_at timestamptz,source_type text,source_id text,metadata jsonb,
  created_at timestamptz,updated_at timestamptz,
  current_step_id uuid,current_step_title text,current_step_type text,current_step_status text,current_step_due_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select w.id,w.playbook_id,p.playbook_key,p.name,w.driver_id,d.full_name,d.trid,w.site,w.week_label,w.title,w.status,w.current_step,
         w.assigned_to,pr.full_name,w.due_at,w.completed_at,w.source_type,w.source_id,w.metadata,w.created_at,w.updated_at,
         s.id,s.title,s.step_type,s.status,s.due_at
  from public.workflow_instances w
  join public.workflow_playbooks p on p.id=w.playbook_id
  left join public.drivers d on d.id=w.driver_id
  left join public.profiles pr on pr.id=w.assigned_to
  left join public.workflow_step_runs s on s.workflow_instance_id=w.id and s.step_order=w.current_step
  where w.organization_id=p_organization_id
    and (p_status is null or w.status=p_status)
    and (w.driver_id is null or private.is_platform_privileged() or private.can_access_driver(w.organization_id,w.driver_id))
    and (w.site is null or private.is_platform_privileged() or private.can_access_site(w.organization_id,w.site))
  order by case w.status when 'waiting_approval' then 0 when 'in_progress' then 1 when 'open' then 2 else 3 end,
           w.due_at nulls last,w.updated_at desc
  limit greatest(1,least(coalesce(p_limit,500),2000));
end;
$$;

create or replace function public.list_workflow_sla_policies(p_organization_id uuid)
returns setof public.workflow_sla_policies
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.ensure_default_workflow_config(p_organization_id);
  return query select * from public.workflow_sla_policies
  where organization_id=p_organization_id
  order by coalesce(site,''),entity_type,priority;
end;
$$;

create or replace function public.upsert_workflow_sla_policy(
  p_organization_id uuid,p_site text,p_entity_type text,p_priority text,
  p_acknowledgement_hours integer,p_resolution_hours integer,p_escalation_hours integer,p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid; v_site text;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
  v_site:=nullif(upper(btrim(coalesce(p_site,''))),'');
  insert into public.workflow_sla_policies(
    organization_id,site,entity_type,priority,acknowledgement_hours,resolution_hours,escalation_hours,enabled,updated_by
  ) values (
    p_organization_id,v_site,p_entity_type,p_priority,p_acknowledgement_hours,p_resolution_hours,p_escalation_hours,p_enabled,(select auth.uid())
  )
  on conflict (organization_id,(coalesce(site,'*')),entity_type,priority) do update
  set acknowledgement_hours=excluded.acknowledgement_hours,resolution_hours=excluded.resolution_hours,
      escalation_hours=excluded.escalation_hours,enabled=excluded.enabled,updated_by=(select auth.uid()),updated_at=now()
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.list_notification_routes(p_organization_id uuid)
returns setof public.workflow_notification_routes
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.ensure_default_workflow_config(p_organization_id);
  return query select * from public.workflow_notification_routes
  where organization_id=p_organization_id
  order by category,channel,recipient_role;
end;
$$;

create or replace function public.upsert_notification_route(
  p_organization_id uuid,p_category text,p_minimum_severity text,p_channel text,p_recipient_role text,p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;

  insert into public.workflow_notification_routes(
    organization_id,category,minimum_severity,channel,recipient_role,enabled,updated_by
  ) values (
    p_organization_id,lower(btrim(p_category)),p_minimum_severity,p_channel,p_recipient_role,p_enabled,(select auth.uid())
  )
  on conflict (organization_id,category,channel,recipient_role) do update
  set minimum_severity=excluded.minimum_severity,enabled=excluded.enabled,updated_by=(select auth.uid()),updated_at=now()
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function public.ensure_default_workflow_config(uuid) to authenticated;
grant execute on function public.list_automation_rules(uuid) to authenticated;
grant execute on function public.upsert_automation_rule(uuid,uuid,text,text,boolean,text,text,jsonb,text,jsonb,text,integer,integer) to authenticated;
grant execute on function public.set_automation_rule_enabled(uuid,boolean) to authenticated;
grant execute on function public.list_automation_runs(uuid,integer) to authenticated;
grant execute on function public.list_workflow_playbooks(uuid) to authenticated;
grant execute on function public.start_playbook_workflow(uuid,text,uuid,text,text,text,text,text,text,uuid,jsonb) to authenticated;
grant execute on function public.complete_workflow_step(uuid,text) to authenticated;
grant execute on function public.request_entity_approval(uuid,text,text,text,text,text,text,uuid,text,text,jsonb) to authenticated;
grant execute on function public.decide_approval_request(uuid,text,text) to authenticated;
grant execute on function public.list_approval_requests(uuid,text,integer) to authenticated;
grant execute on function public.list_workflow_instances(uuid,text,integer) to authenticated;
grant execute on function public.list_workflow_sla_policies(uuid) to authenticated;
grant execute on function public.upsert_workflow_sla_policy(uuid,text,text,text,integer,integer,integer,boolean) to authenticated;
grant execute on function public.list_notification_routes(uuid) to authenticated;
grant execute on function public.upsert_notification_route(uuid,text,text,text,text,boolean) to authenticated;
;

-- Source migration 20260919212255 automation_workflows_v8_engine
-- MetrixIQ Automation & Workflow Engine V8 - Engine
-- Default rules, rule execution, SLA escalation and unified Action Center V2.

create or replace function private.automation_severity_rank(p_severity text)
returns integer
language sql
immutable
set search_path to ''
as $$
  select case lower(coalesce(p_severity,'medium'))
    when 'critical' then 5 when 'high' then 4 when 'medium' then 3 when 'low' then 2 else 1 end;
$$;

create or replace function public.ensure_default_automation_rules(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  perform public.ensure_default_workflow_config(p_organization_id);

  insert into public.automation_rules(
    organization_id,name,description,enabled,trigger_type,condition_config,action_type,action_config,
    schedule_mode,schedule_day,schedule_hour,next_run_at
  ) values
  (
    p_organization_id,'FICO Recovery < 815',
    'Start the FICO Recovery playbook when the latest FICO/eMentor result is below 815.',
    false,'fico_below','{"threshold":815}'::jsonb,'playbook',
    '{"playbook_key":"fico_recovery","priority":"high","title":"FICO Recovery required"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Poor Performance 2 Weeks',
    'Start formal recovery when Total Score remains below 70 for two consecutive stored periods.',
    false,'total_score_below','{"threshold":70,"consecutive_periods":2}'::jsonb,'playbook',
    '{"playbook_key":"poor_performance","priority":"high","title":"Two-week performance recovery"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Concession Review',
    'Create a manager task when the latest scorecard records one or more concessions.',
    false,'concessions_above','{"threshold":0}'::jsonb,'manager_task',
    '{"priority":"high","due_hours":24,"title":"Concession evidence review"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'DCR WoW Drop >= 0.5pp',
    'Notify management when DCR falls by at least 0.5 percentage points versus the previous stored period.',
    false,'dcr_wow_drop','{"threshold":0.5}'::jsonb,'notification',
    '{"priority":"high","title":"DCR week-on-week deterioration"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Scorecard Data Stale',
    'Create an operational task when the Scorecard integration is stale or missing.',
    false,'stale_source','{"source_key":"scorecard"}'::jsonb,'manager_task',
    '{"priority":"critical","due_hours":12,"title":"Scorecard data freshness issue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Overdue Coaching Escalation',
    'Escalate coaching cases that pass their due date.',
    false,'overdue_coaching','{}'::jsonb,'notification',
    '{"priority":"high","title":"Coaching case overdue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Overdue Incident Escalation',
    'Escalate operational incidents that pass their due date.',
    false,'overdue_incident','{}'::jsonb,'notification',
    '{"priority":"high","title":"Incident investigation overdue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Daily eMentor Brief',
    'Create a daily in-app digest reminder for eMentor/FICO review.',
    false,'scheduled_digest','{"digest":"mentor"}'::jsonb,'notification',
    '{"priority":"medium","title":"Daily eMentor management brief","message":"Review latest FICO/eMentor exceptions and coaching actions."}'::jsonb,
    'daily',null,18,private.next_automation_time('daily',null,18,now())
  ),
  (
    p_organization_id,'Monday Operations Brief',
    'Create the Monday morning operations review reminder.',
    false,'scheduled_digest','{"digest":"monday_operations"}'::jsonb,'notification',
    '{"priority":"medium","title":"Monday Operations Brief","message":"Review scorecards, stale data, incidents, coaching and manager action queue."}'::jsonb,
    'weekly',1,7,private.next_automation_time('weekly',1,7,now())
  ),
  (
    p_organization_id,'Weekly Executive Pack',
    'Create the weekly management-report generation reminder.',
    false,'scheduled_digest','{"digest":"weekly_report"}'::jsonb,'notification',
    '{"priority":"medium","title":"Weekly Executive Pack due","message":"Generate and save the current Weekly Executive Pack."}'::jsonb,
    'weekly',6,18,private.next_automation_time('weekly',6,18,now())
  )
  on conflict (organization_id,name) do nothing;
end;
$$;

create or replace function public.list_automation_rules(p_organization_id uuid)
returns setof public.automation_rules
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.ensure_default_automation_rules(p_organization_id);
  return query select * from public.automation_rules
  where organization_id=p_organization_id
  order by enabled desc,lower(name);
end;
$$;

create or replace function private.queue_routed_delivery(
  p_organization_id uuid,
  p_category text,
  p_severity text,
  p_title text,
  p_message text,
  p_driver_id uuid,
  p_site text,
  p_dedupe_key text,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_route public.workflow_notification_routes%rowtype;
begin
  for v_route in
    select *
    from public.workflow_notification_routes r
    where r.organization_id=p_organization_id
      and r.enabled=true
      and r.channel in ('email_digest','whatsapp_summary')
      and (r.category=lower(p_category) or r.category='*')
      and private.automation_severity_rank(p_severity)>=private.automation_severity_rank(r.minimum_severity)
  loop
    insert into public.workflow_delivery_queue(
      organization_id,route_id,channel,category,severity,title,message,driver_id,site,status,dedupe_key,payload
    ) values (
      p_organization_id,v_route.id,v_route.channel,lower(p_category),p_severity,p_title,p_message,
      p_driver_id,p_site,'queued',p_dedupe_key,coalesce(p_payload,'{}'::jsonb)
    )
    on conflict (organization_id,dedupe_key,channel) do nothing;
  end loop;
end;
$$;

create or replace function private.emit_automation_action(
  p_rule_id uuid,
  p_driver_id uuid,
  p_site text,
  p_week_label text,
  p_entity_key text,
  p_title text,
  p_detail text,
  p_metric text,
  p_actual numeric
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_rule public.automation_rules%rowtype;
  v_dedupe text;
  v_priority text;
  v_due_hours integer;
  v_count integer:=0;
  v_existing uuid;
  v_playbook_key text;
  v_message text;
begin
  select * into v_rule from public.automation_rules where id=p_rule_id;
  if not found then return false; end if;

  v_dedupe:='automation:'||v_rule.id::text||':'||coalesce(nullif(p_entity_key,''),'workspace')||':'||coalesce(nullif(p_week_label,''),'current');
  v_priority:=case when v_rule.action_config->>'priority' in ('low','medium','high','critical')
    then v_rule.action_config->>'priority' else 'medium' end;
  v_due_hours:=greatest(1,coalesce((v_rule.action_config->>'due_hours')::integer,48));
  v_message:=coalesce(nullif(v_rule.action_config->>'message',''),p_detail);

  if v_rule.action_type='manager_task' then
    insert into public.manager_tasks(
      organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,due_at,metadata,created_by
    ) values (
      v_rule.organization_id,p_driver_id,p_site,'automation_rule',v_rule.id::text,v_dedupe,
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),p_detail,v_priority,'open',
      now()+make_interval(hours=>v_due_hours),
      jsonb_build_object('automation_rule_id',v_rule.id,'metric',p_metric,'actual_value',p_actual,'week_label',p_week_label),
      (select auth.uid())
    )
    on conflict (organization_id,dedupe_key) do nothing;
    get diagnostics v_count=row_count;

  elsif v_rule.action_type='notification' then
    insert into public.notification_events(
      organization_id,driver_id,site,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata
    ) values (
      v_rule.organization_id,p_driver_id,p_site,'automation',v_priority,
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),v_message,'unread',
      'automation_rule',v_rule.id::text,v_dedupe,
      case
        when v_rule.trigger_type='overdue_coaching' then 'coaching'
        when v_rule.trigger_type='overdue_incident' then 'evidence'
        when v_rule.trigger_type='stale_source' then 'integrations'
        when v_rule.trigger_type='scheduled_digest' and v_rule.condition_config->>'digest'='weekly_report' then 'reports'
        when v_rule.trigger_type='scheduled_digest' and v_rule.condition_config->>'digest'='mentor' then 'mentor'
        else 'automation'
      end,
      jsonb_build_object('automation_rule_id',v_rule.id,'metric',p_metric,'actual_value',p_actual,'week_label',p_week_label)
    )
    on conflict (organization_id,dedupe_key) do nothing;
    get diagnostics v_count=row_count;

  elsif v_rule.action_type='coaching' and p_driver_id is not null then
    select c.id into v_existing
    from public.coaching_cases c
    where c.organization_id=v_rule.organization_id
      and c.driver_id=p_driver_id
      and c.status<>'closed'
      and c.metadata->>'automation_dedupe'=v_dedupe
    limit 1;

    if v_existing is null then
      insert into public.coaching_cases(
        organization_id,driver_id,title,reason,metric,priority,status,created_by,due_at,follow_up_at,metadata
      ) values (
        v_rule.organization_id,p_driver_id,
        coalesce(nullif(v_rule.action_config->>'title',''),p_title),p_detail,p_metric,v_priority,'open',
        (select auth.uid()),now()+make_interval(hours=>v_due_hours),now()+make_interval(hours=>v_due_hours),
        jsonb_build_object('source','automation_v8','automation_rule_id',v_rule.id,'automation_dedupe',v_dedupe,'week_label',p_week_label)
      );
      v_count:=1;
    end if;

  elsif v_rule.action_type='incident' then
    insert into public.operational_incidents(
      organization_id,driver_id,site,week_label,incident_type,severity,status,title,description,
      source_type,source_id,due_at,occurred_at,metadata,created_by
    ) values (
      v_rule.organization_id,p_driver_id,p_site,p_week_label,
      coalesce(nullif(v_rule.action_config->>'incident_type',''),'other'),v_priority,'open',
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),p_detail,
      'automation_rule',v_dedupe,now()+make_interval(hours=>v_due_hours),now(),
      jsonb_build_object('automation_rule_id',v_rule.id,'metric',p_metric,'actual_value',p_actual),
      (select auth.uid())
    )
    on conflict (organization_id,source_type,source_id) where source_id is not null do nothing;
    get diagnostics v_count=row_count;

  elsif v_rule.action_type='playbook' then
    v_playbook_key:=coalesce(nullif(v_rule.action_config->>'playbook_key',''),'poor_performance');
    select public.start_playbook_workflow(
      v_rule.organization_id,v_playbook_key,p_driver_id,p_site,p_week_label,
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),
      'automation_rule',v_rule.id::text,v_dedupe,null,
      jsonb_build_object('automation_rule_id',v_rule.id,'metric',p_metric,'actual_value',p_actual,'detail',p_detail)
    ) into v_existing;
    if v_existing is not null then v_count:=1; end if;

  elsif v_rule.action_type='approval' then
    select public.request_entity_approval(
      v_rule.organization_id,'automation_signal',p_entity_key,'automation_action',
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),p_detail,v_priority,
      p_driver_id,p_site,v_dedupe,
      jsonb_build_object('automation_rule_id',v_rule.id,'metric',p_metric,'actual_value',p_actual,'week_label',p_week_label)
    ) into v_existing;
    if v_existing is not null then v_count:=1; end if;
  end if;

  if v_count>0 then
    perform private.queue_routed_delivery(
      v_rule.organization_id,'automation',v_priority,
      coalesce(nullif(v_rule.action_config->>'title',''),p_title),v_message,
      p_driver_id,p_site,v_dedupe,
      jsonb_build_object('rule_id',v_rule.id,'rule_name',v_rule.name,'week_label',p_week_label,'metric',p_metric,'actual_value',p_actual)
    );
  end if;

  return v_count>0;
end;
$$;

create or replace function public.run_automation_rule(p_rule_id uuid,p_force boolean default false)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_rule public.automation_rules%rowtype;
  v_run_id uuid;
  v_match record;
  v_matched integer:=0;
  v_actions integer:=0;
  v_threshold numeric;
  v_periods integer;
  v_emitted boolean;
  v_due boolean;
begin
  select * into v_rule from public.automation_rules where id=p_rule_id;
  if not found then raise exception 'Rule not found'; end if;

  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(v_rule.organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  v_due:=p_force
    or (v_rule.enabled and v_rule.schedule_mode='event')
    or (v_rule.enabled and v_rule.schedule_mode in ('daily','weekly') and v_rule.next_run_at is not null and v_rule.next_run_at<=now());

  insert into public.automation_runs(
    organization_id,rule_id,status,triggered_by,context
  ) values (
    v_rule.organization_id,v_rule.id,
    case when v_due then 'running' else 'skipped' end,
    (select auth.uid()),
    jsonb_build_object('force',p_force,'trigger_type',v_rule.trigger_type,'schedule_mode',v_rule.schedule_mode)
  ) returning id into v_run_id;

  if not v_due then
    update public.automation_runs set finished_at=now() where id=v_run_id;
    return v_run_id;
  end if;

  begin
    v_threshold:=coalesce((v_rule.condition_config->>'threshold')::numeric,0);
    v_periods:=greatest(1,coalesce((v_rule.condition_config->>'consecutive_periods')::integer,1));

    if v_rule.trigger_type='fico_below' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,coalesce(dm.mentor_score,dm.ementor,dm.fico) as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        )
        select * from ranked
        where rn=1 and actual_value is not null and actual_value<v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'FICO below '||v_threshold::text,
          'Latest FICO/eMentor is '||v_match.actual_value::text||', below the configured threshold of '||v_threshold::text||'.',
          'mentor',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='total_score_below' then
      for v_match in
        with scored as (
          select dm.driver_id,d.site,dm.week_label,
                 private.driver_point_score(
                   coalesce(dm.mentor_score,dm.ementor,dm.fico),dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
                 ) as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        ),
        qualified as (
          select driver_id
          from scored
          where rn<=v_periods
          group by driver_id
          having count(*)=v_periods and bool_and(actual_value is not null and actual_value<v_threshold)
        )
        select s.* from scored s join qualified q on q.driver_id=s.driver_id
        where s.rn=1
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,s.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'Total Score below '||v_threshold::text||' for '||v_periods::text||' periods',
          'Total Score remains below the configured recovery threshold for consecutive stored periods.',
          'total_score',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='concessions_above' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,dm.concessions as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        )
        select * from ranked
        where rn=1 and coalesce(actual_value,0)>v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'Concession evidence review',
          'Latest scorecard records '||v_match.actual_value::text||' concession(s).',
          'concessions',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='dcr_wow_drop' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,
                 case when dm.dcr between 0 and 1 then dm.dcr*100 else dm.dcr end as dcr_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        ),
        paired as (
          select a.driver_id,a.site,a.week_label,a.dcr_value as current_dcr,b.dcr_value as previous_dcr,
                 b.dcr_value-a.dcr_value as actual_value
          from ranked a join ranked b on b.driver_id=a.driver_id and b.rn=2
          where a.rn=1
        )
        select * from paired
        where current_dcr is not null and previous_dcr is not null and actual_value>=v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'DCR week-on-week deterioration',
          'DCR fell by '||round(v_match.actual_value,2)::text||' percentage points ('||round(v_match.previous_dcr,2)::text||'% → '||round(v_match.current_dcr,2)::text||'%).',
          'dcr',v_match.current_dcr
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='stale_source' then
      for v_match in
        select h.source_key,h.label,h.freshness_status,h.age_hours
        from public.list_integration_health(v_rule.organization_id) h
        where h.source_key=coalesce(v_rule.condition_config->>'source_key','scorecard')
          and h.freshness_status in ('stale','missing')
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,null,v_rule.site,null,v_match.source_key,
          v_match.label||' data freshness issue',
          v_match.label||' is '||v_match.freshness_status||coalesce(' ('||v_match.age_hours::text||'h old).','.'),
          'data_freshness',v_match.age_hours
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='overdue_coaching' then
      for v_match in
        select c.id,c.driver_id,d.site,(c.metadata->>'period_label') as week_label,
               extract(epoch from (now()-c.due_at))/3600.0 as actual_value,c.title
        from public.coaching_cases c join public.drivers d on d.id=c.driver_id
        where c.organization_id=v_rule.organization_id
          and c.status<>'closed' and c.due_at is not null and c.due_at<now()
          and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,c.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.id::text,
          'Coaching case overdue',
          v_match.title||' is overdue by '||round(v_match.actual_value,1)::text||' hours.',
          'coaching_sla',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='overdue_incident' then
      for v_match in
        select i.id,i.driver_id,i.site,i.week_label,
               extract(epoch from (now()-i.due_at))/3600.0 as actual_value,i.title
        from public.operational_incidents i
        where i.organization_id=v_rule.organization_id
          and i.status not in ('resolved','closed') and i.due_at is not null and i.due_at<now()
          and (v_rule.site is null or upper(btrim(i.site))=v_rule.site)
          and (i.driver_id is null or private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,i.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.id::text,
          'Incident investigation overdue',
          v_match.title||' is overdue by '||round(v_match.actual_value,1)::text||' hours.',
          'incident_sla',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='scheduled_digest' then
      v_matched:=1;
      v_emitted:=private.emit_automation_action(
        v_rule.id,null,v_rule.site,to_char(now(),'IYYY-"W"IW'),'scheduled',
        coalesce(nullif(v_rule.action_config->>'title',''),'Scheduled operations digest'),
        coalesce(nullif(v_rule.action_config->>'message',''),'Scheduled management review is due.'),
        'scheduled_digest',null
      );
      if v_emitted then v_actions:=1; end if;
    end if;

    update public.automation_rules
    set last_run_at=now(),
        next_run_at=case when schedule_mode in ('daily','weekly')
          then private.next_automation_time(schedule_mode,schedule_day,schedule_hour,now())
          else next_run_at end,
        updated_at=now()
    where id=v_rule.id;

    update public.automation_runs
    set status='succeeded',matched_count=v_matched,action_count=v_actions,finished_at=now(),
        context=context||jsonb_build_object('rule_name',v_rule.name)
    where id=v_run_id;

    perform public.write_audit_event(
      v_rule.organization_id,'automation_rule_run','automation_run',v_run_id::text,'Automation rule executed',
      null,v_rule.site,null,'{}'::jsonb,
      jsonb_build_object('rule_id',v_rule.id,'rule_name',v_rule.name,'matched_count',v_matched,'action_count',v_actions),
      jsonb_build_object('trigger_type',v_rule.trigger_type,'force',p_force)
    );
  exception when others then
    update public.automation_runs
    set status='failed',error_message=sqlerrm,finished_at=now()
    where id=v_run_id;
  end;

  return v_run_id;
end;
$$;

create or replace function public.run_automation_engine(
  p_organization_id uuid,
  p_force boolean default false,
  p_source text default 'manual'
)
returns table(rules_run integer,matched_count integer,action_count integer,failed_count integer)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_rule public.automation_rules%rowtype;
  v_run uuid;
  v_status text;
  v_match integer;
  v_actions integer;
begin
  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if coalesce((select auth.role()),'')<>'service_role' then
    perform public.ensure_default_automation_rules(p_organization_id);
  end if;

  rules_run:=0;matched_count:=0;action_count:=0;failed_count:=0;

  for v_rule in
    select *
    from public.automation_rules
    where organization_id=p_organization_id
      and enabled=true
      and (
        p_force
        or (
          p_source='system_cron'
          and schedule_mode in ('daily','weekly')
          and next_run_at is not null
          and next_run_at<=now()
        )
        or (
          p_source<>'system_cron'
          and (
            schedule_mode='event'
            or (schedule_mode in ('daily','weekly') and next_run_at is not null and next_run_at<=now())
          )
        )
      )
    order by created_at
  loop
    v_run:=public.run_automation_rule(v_rule.id,p_force);
    select status,matched_count,action_count into v_status,v_match,v_actions
    from public.automation_runs where id=v_run;
    rules_run:=rules_run+1;
    matched_count:=matched_count+coalesce(v_match,0);
    action_count:=action_count+coalesce(v_actions,0);
    if v_status='failed' then failed_count:=failed_count+1; end if;
  end loop;

  return next;
end;
$$;

create or replace function public.list_action_center_v2(
  p_organization_id uuid,
  p_site text default null,
  p_limit integer default 1000
)
returns table(
  entity_type text,entity_id uuid,driver_id uuid,driver_name text,trid text,site text,
  title text,detail text,priority text,status text,due_at timestamptz,created_at timestamptz,
  assigned_to uuid,assigned_name text,source text,action_target text,
  sla_status text,sla_deadline timestamptz,overdue_hours numeric,metadata jsonb
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.has_workspace_permission(p_organization_id,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  with raw as (
    select 'manager_task'::text entity_type,t.id entity_id,t.driver_id,d.full_name driver_name,d.trid,
           coalesce(t.site,d.site) site,t.title,t.detail,t.priority,t.status,t.due_at,t.created_at,
           t.assigned_to,p.full_name assigned_name,t.source_type source,
           case when t.driver_id is not null then 'driver-profile' else 'manager-control' end action_target,t.metadata
    from public.manager_tasks t
    left join public.drivers d on d.id=t.driver_id
    left join public.profiles p on p.id=t.assigned_to
    where t.organization_id=p_organization_id and t.status not in ('done','dismissed')

    union all
    select 'coaching',c.id,c.driver_id,d.full_name,d.trid,d.site,c.title,c.reason,c.priority,c.status,c.due_at,c.created_at,
           c.assigned_to,p.full_name,'coaching','coaching',c.metadata
    from public.coaching_cases c
    join public.drivers d on d.id=c.driver_id
    left join public.profiles p on p.id=c.assigned_to
    where c.organization_id=p_organization_id and c.status<>'closed'

    union all
    select 'incident',i.id,i.driver_id,d.full_name,d.trid,coalesce(i.site,d.site),i.title,i.description,i.severity,i.status,i.due_at,i.created_at,
           i.assigned_to,p.full_name,'incident','evidence',i.metadata
    from public.operational_incidents i
    left join public.drivers d on d.id=i.driver_id
    left join public.profiles p on p.id=i.assigned_to
    where i.organization_id=p_organization_id and i.status not in ('resolved','closed')

    union all
    select 'approval',a.id,a.driver_id,d.full_name,d.trid,a.site,a.title,a.detail,a.priority,a.status,null,a.requested_at,
           null,null,'approval','automation',a.metadata
    from public.approval_requests a
    left join public.drivers d on d.id=a.driver_id
    where a.organization_id=p_organization_id and a.status='pending'

    union all
    select 'workflow',w.id,w.driver_id,d.full_name,d.trid,w.site,w.title,
           coalesce(s.title,'Workflow in progress'),
           case when w.status='waiting_approval' then 'high' else 'medium' end,
           w.status,w.due_at,w.created_at,w.assigned_to,p.full_name,
           coalesce(w.source_type,'workflow'),'automation',
           w.metadata||jsonb_build_object('current_step_id',s.id,'current_step_title',s.title,'current_step_type',s.step_type,'current_step_status',s.status)
    from public.workflow_instances w
    left join public.drivers d on d.id=w.driver_id
    left join public.profiles p on p.id=w.assigned_to
    left join public.workflow_step_runs s on s.workflow_instance_id=w.id and s.step_order=w.current_step
    where w.organization_id=p_organization_id and w.status not in ('completed','cancelled')
  ),
  scoped as (
    select r.*
    from raw r
    where (p_site is null or p_site='' or upper(btrim(r.site))=upper(btrim(p_site)))
      and (r.driver_id is null or private.is_platform_privileged() or private.can_access_driver(p_organization_id,r.driver_id))
      and (r.site is null or private.is_platform_privileged() or private.can_access_site(p_organization_id,r.site))
  )
  select s.entity_type,s.entity_id,s.driver_id,s.driver_name,s.trid,s.site,s.title,s.detail,s.priority,s.status,s.due_at,s.created_at,
         s.assigned_to,s.assigned_name,s.source,s.action_target,
         case
           when now()>coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168))) then 'breached'
           when now()>coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168)))-make_interval(hours=>coalesce(pol.escalation_hours,24)) then 'at_risk'
           else 'within_sla'
         end as sla_status,
         coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168))) as sla_deadline,
         greatest(0,round(extract(epoch from (now()-coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168)))))/3600.0,1)) as overdue_hours,
         s.metadata
  from scoped s
  left join lateral (
    select p.*
    from public.workflow_sla_policies p
    where p.organization_id=p_organization_id and p.enabled=true
      and p.entity_type=s.entity_type
      and (p.site is null or upper(btrim(p.site))=upper(btrim(s.site)))
      and (p.priority='any' or p.priority=s.priority)
    order by (p.site is not null) desc,(p.priority<>'any') desc,p.updated_at desc
    limit 1
  ) pol on true
  order by
    case when now()>coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168))) then 0 else 1 end,
    private.automation_severity_rank(s.priority) desc,
    coalesce(s.due_at,s.created_at+make_interval(hours=>coalesce(pol.resolution_hours,168))),
    s.created_at
  limit greatest(1,least(coalesce(p_limit,1000),5000));
end;
$$;

create or replace function public.claim_action_center_item(p_entity_type text,p_entity_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid;
begin
  if p_entity_type='manager_task' then
    select organization_id into v_org from public.manager_tasks where id=p_entity_id;
  elsif p_entity_type='coaching' then
    select organization_id into v_org from public.coaching_cases where id=p_entity_id;
  elsif p_entity_type='incident' then
    select organization_id into v_org from public.operational_incidents where id=p_entity_id;
  elsif p_entity_type='workflow' then
    select organization_id into v_org from public.workflow_instances where id=p_entity_id;
  else
    raise exception 'This item type cannot be claimed';
  end if;
  if v_org is null then raise exception 'Action item not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_workflows')
     and not private.has_workspace_permission(v_org,'manage_coaching')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if p_entity_type='manager_task' then
    update public.manager_tasks set assigned_to=(select auth.uid()),status='in_progress',updated_at=now() where id=p_entity_id;
  elsif p_entity_type='coaching' then
    update public.coaching_cases set assigned_to=(select auth.uid()),status=case when status='open' then 'assigned' else status end,updated_at=now() where id=p_entity_id;
  elsif p_entity_type='incident' then
    update public.operational_incidents set assigned_to=(select auth.uid()),status=case when status='open' then 'investigating' else status end,updated_at=now() where id=p_entity_id;
  elsif p_entity_type='workflow' then
    update public.workflow_instances set assigned_to=(select auth.uid()),updated_at=now() where id=p_entity_id;
    update public.workflow_step_runs set assigned_to=(select auth.uid()),status=case when status='open' then 'in_progress' else status end,updated_at=now()
    where workflow_instance_id=p_entity_id and step_order=(select current_step from public.workflow_instances where id=p_entity_id);
  end if;

  perform public.write_audit_event(
    v_org,'action_claimed',p_entity_type,p_entity_id::text,'Action Center item claimed',
    null,null,null,'{}'::jsonb,jsonb_build_object('assigned_to',(select auth.uid())),'{}'::jsonb
  );
end;
$$;

create or replace function public.request_action_close_approval(p_entity_type text,p_entity_id uuid,p_note text default null)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid; v_driver uuid; v_site text; v_title text; v_id uuid;
begin
  if p_entity_type='coaching' then
    select organization_id,driver_id,(select site from public.drivers where id=c.driver_id),title
    into v_org,v_driver,v_site,v_title from public.coaching_cases c where id=p_entity_id;
  elsif p_entity_type='incident' then
    select organization_id,driver_id,site,title into v_org,v_driver,v_site,v_title from public.operational_incidents where id=p_entity_id;
  elsif p_entity_type='manager_task' then
    select organization_id,driver_id,site,title into v_org,v_driver,v_site,v_title from public.manager_tasks where id=p_entity_id;
  else
    raise exception 'Close approval is supported for coaching, incident and manager task items';
  end if;

  if v_org is null then raise exception 'Action item not found'; end if;

  select public.request_entity_approval(
    v_org,
    case p_entity_type when 'coaching' then 'coaching_case' when 'incident' then 'operational_incident' else 'manager_task' end,
    p_entity_id::text,'close',
    'Approve closure: '||v_title,
    coalesce(nullif(btrim(coalesce(p_note,'')),''),'Review evidence and approve closure.'),
    'high',v_driver,v_site,
    'close:'||p_entity_type||':'||p_entity_id::text,
    jsonb_build_object('source','action_center_v2')
  ) into v_id;
  return v_id;
end;
$$;

create or replace function public.decide_approval_request(
  p_approval_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_req public.approval_requests%rowtype;
  v_step_order integer;
begin
  select * into v_req from public.approval_requests where id=p_approval_id;
  if not found then raise exception 'Approval request not found'; end if;

  if not private.has_workspace_permission(v_req.organization_id,'approve_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  if v_req.status<>'pending' then raise exception 'Approval is no longer pending'; end if;

  update public.approval_requests
  set status=p_decision,reviewed_by=(select auth.uid()),reviewed_at=now(),
      decision_note=nullif(btrim(coalesce(p_note,'')),'')
  where id=p_approval_id;

  if v_req.workflow_step_id is not null then
    select step_order into v_step_order from public.workflow_step_runs where id=v_req.workflow_step_id;
    if p_decision='approved' then
      update public.workflow_step_runs
      set status='completed',completed_at=now(),notes=coalesce(nullif(btrim(coalesce(p_note,'')),''),notes),updated_at=now()
      where id=v_req.workflow_step_id;
      perform private.advance_workflow_after_step(v_req.workflow_instance_id,v_step_order);
    else
      update public.workflow_step_runs
      set status='open',notes=coalesce(nullif(btrim(coalesce(p_note,'')),''),notes),updated_at=now()
      where id=v_req.workflow_step_id;
      update public.workflow_instances set status='in_progress',updated_at=now()
      where id=v_req.workflow_instance_id;
    end if;

  elsif p_decision='approved' and v_req.request_type='close' then
    if v_req.entity_type='coaching_case' then
      update public.coaching_cases
      set status='closed',closed_at=now(),outcome=coalesce(nullif(btrim(coalesce(p_note,'')),''),outcome),updated_at=now()
      where id=v_req.entity_id::uuid and organization_id=v_req.organization_id;
    elsif v_req.entity_type='operational_incident' then
      update public.operational_incidents
      set status='closed',resolved_at=coalesce(resolved_at,now()),outcome=coalesce(nullif(btrim(coalesce(p_note,'')),''),outcome),updated_at=now()
      where id=v_req.entity_id::uuid and organization_id=v_req.organization_id;
    elsif v_req.entity_type='manager_task' then
      update public.manager_tasks
      set status='done',completed_at=now(),updated_at=now()
      where id=v_req.entity_id::uuid and organization_id=v_req.organization_id;
    end if;
  end if;

  perform public.write_audit_event(
    v_req.organization_id,'approval_decided','approval_request',v_req.id::text,'Approval request '||p_decision,
    v_req.driver_id,v_req.site,null,
    jsonb_build_object('status',v_req.status),
    jsonb_build_object('status',p_decision,'decision_note',p_note),
    jsonb_build_object('entity_type',v_req.entity_type,'entity_id',v_req.entity_id,'request_type',v_req.request_type)
  );
end;
$$;

create or replace function public.refresh_sla_escalations(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_item record; v_count integer:=0; v_dedupe text; v_rows integer;
begin
  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  for v_item in
    select * from public.list_action_center_v2(p_organization_id,null,5000)
    where sla_status='breached'
  loop
    v_dedupe:='sla:'||v_item.entity_type||':'||v_item.entity_id::text||':'||to_char(now(),'YYYY-MM-DD');
    insert into public.notification_events(
      organization_id,driver_id,site,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata
    ) values (
      p_organization_id,v_item.driver_id,v_item.site,'sla',
      case when v_item.overdue_hours>=48 then 'critical' else 'high' end,
      'SLA breached: '||v_item.title,
      v_item.entity_type||' is overdue by '||v_item.overdue_hours::text||' hours.','unread',
      'sla_engine',v_item.entity_id::text,v_dedupe,v_item.action_target,
      jsonb_build_object('entity_type',v_item.entity_type,'sla_deadline',v_item.sla_deadline,'overdue_hours',v_item.overdue_hours)
    )
    on conflict (organization_id,dedupe_key) do nothing;
    get diagnostics v_rows=row_count;
    v_count:=v_count+v_rows;

    if v_rows>0 then
      perform private.queue_routed_delivery(
        p_organization_id,'sla',
        case when v_item.overdue_hours>=48 then 'critical' else 'high' end,
        'SLA breached: '||v_item.title,
        v_item.entity_type||' is overdue by '||v_item.overdue_hours::text||' hours.',
        v_item.driver_id,v_item.site,v_dedupe,
        jsonb_build_object('entity_type',v_item.entity_type,'entity_id',v_item.entity_id,'overdue_hours',v_item.overdue_hours)
      );
    end if;
  end loop;

  return v_count;
end;
$$;

create or replace function public.run_due_automations_system()
returns table(
  organizations_checked integer,
  rules_run integer,
  matched_count integer,
  action_count integer,
  failed_count integer,
  sla_notifications integer
)
language plpgsql
security definer
set search_path to ''
as $automation_system$
declare
  v_org uuid;
  v_result record;
  v_sla integer;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  organizations_checked:=0;
  rules_run:=0;
  matched_count:=0;
  action_count:=0;
  failed_count:=0;
  sla_notifications:=0;

  for v_org in
    select distinct r.organization_id
    from public.automation_rules r
    where r.enabled=true
      and r.schedule_mode in ('daily','weekly')
      and r.next_run_at is not null
      and r.next_run_at<=now()
    union
    select distinct organization_id from public.workflow_instances where status not in ('completed','cancelled')
    union
    select distinct organization_id from public.manager_tasks where status not in ('done','dismissed')
    union
    select distinct organization_id from public.coaching_cases where status<>'closed'
    union
    select distinct organization_id from public.operational_incidents where status not in ('resolved','closed')
  loop
    organizations_checked:=organizations_checked+1;

    if exists (
      select 1 from public.automation_rules r
      where r.organization_id=v_org and r.enabled=true
        and r.schedule_mode in ('daily','weekly')
        and r.next_run_at is not null
        and r.next_run_at<=now()
    ) then
      select * into v_result
      from public.run_automation_engine(v_org,false,'system_cron');
      rules_run:=rules_run+coalesce(v_result.rules_run,0);
      matched_count:=matched_count+coalesce(v_result.matched_count,0);
      action_count:=action_count+coalesce(v_result.action_count,0);
      failed_count:=failed_count+coalesce(v_result.failed_count,0);
    end if;

    select public.refresh_sla_escalations(v_org) into v_sla;
    sla_notifications:=sla_notifications+coalesce(v_sla,0);
  end loop;

  return next;
end;
$automation_system$;

revoke all on function public.run_due_automations_system() from public;
revoke all on function public.run_due_automations_system() from authenticated;
grant execute on function public.run_due_automations_system() to service_role;

grant execute on function public.ensure_default_automation_rules(uuid) to authenticated;
grant execute on function public.run_automation_rule(uuid,boolean) to authenticated;
grant execute on function public.run_automation_engine(uuid,boolean,text) to authenticated;
grant execute on function public.list_action_center_v2(uuid,text,integer) to authenticated;
grant execute on function public.claim_action_center_item(text,uuid) to authenticated;
grant execute on function public.request_action_close_approval(text,uuid,text) to authenticated;
grant execute on function public.refresh_sla_escalations(uuid) to authenticated;
;

-- Source migration 20260919215238 integration_delivery_v9
-- MetrixIQ Integration & Delivery Platform V9
-- Public API keys, usage metering, outgoing webhooks, encrypted delivery connections and integration health.

alter table public.imports alter column uploaded_by drop not null;

alter table public.workflow_notification_routes
  drop constraint if exists workflow_notification_routes_channel_check;
alter table public.workflow_notification_routes
  add constraint workflow_notification_routes_channel_check
  check (channel in ('in_app','email_digest','whatsapp_summary','slack','teams','webhook'));

alter table public.workflow_delivery_queue
  drop constraint if exists workflow_delivery_queue_channel_check;
alter table public.workflow_delivery_queue
  add constraint workflow_delivery_queue_channel_check
  check (channel in ('email_digest','whatsapp_summary','slack','teams','webhook'));

alter table public.workflow_delivery_queue
  drop constraint if exists workflow_delivery_queue_status_check;
alter table public.workflow_delivery_queue
  add constraint workflow_delivery_queue_status_check
  check (status in ('queued','prepared','processing','retrying','sent','failed','dead_letter','cancelled'));

alter table public.workflow_delivery_queue
  add column if not exists attempt_count integer not null default 0,
  add column if not exists next_attempt_at timestamptz null,
  add column if not exists last_error text null,
  add column if not exists response_status integer null;

create table if not exists public.developer_api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{}'::text[],
  status text not null default 'active' check (status in ('active','revoked')),
  rate_limit_per_hour integer not null default 300 check (rate_limit_per_hour between 10 and 5000),
  expires_at timestamptz null,
  last_used_at timestamptz null,
  created_by uuid null references auth.users(id) on delete set null,
  revoked_by uuid null references auth.users(id) on delete set null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists developer_api_keys_org_idx
  on public.developer_api_keys(organization_id,status,created_at desc);

create table if not exists public.developer_api_usage_hourly (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  api_key_id uuid not null references public.developer_api_keys(id) on delete cascade,
  bucket_start timestamptz not null,
  request_count integer not null default 0,
  error_count integer not null default 0,
  bytes_out bigint not null default 0,
  last_request_at timestamptz not null default now(),
  primary key (api_key_id,bucket_start)
);

create index if not exists developer_api_usage_org_idx
  on public.developer_api_usage_hourly(organization_id,bucket_start desc);

create table if not exists public.outbound_webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  url text not null,
  secret_ciphertext text not null,
  event_types text[] not null default '{}'::text[],
  enabled boolean not null default true,
  failure_count integer not null default 0,
  last_success_at timestamptz null,
  last_failure_at timestamptz null,
  last_error text null,
  created_by uuid null references auth.users(id) on delete set null,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,name)
);

create table if not exists public.outbound_webhook_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  event_type text not null,
  event_key text not null,
  source_type text null,
  source_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id,event_type,event_key)
);

create table if not exists public.outbound_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  endpoint_id uuid not null references public.outbound_webhook_endpoints(id) on delete cascade,
  event_id uuid not null references public.outbound_webhook_events(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','processing','retrying','succeeded','dead_letter','cancelled')),
  attempt_count integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  response_status integer null,
  response_body text null,
  last_error text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz null,
  unique (endpoint_id,event_id)
);

create index if not exists webhook_deliveries_due_idx
  on public.outbound_webhook_deliveries(status,next_attempt_at);
create index if not exists webhook_events_org_idx
  on public.outbound_webhook_events(organization_id,created_at desc);

create table if not exists public.delivery_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  channel text not null check (channel in ('email_digest','whatsapp_summary','slack','teams','webhook')),
  provider text not null check (provider in ('resend','whatsapp_cloud','slack_webhook','teams_webhook','generic_webhook')),
  config_ciphertext text not null,
  enabled boolean not null default true,
  status text not null default 'configured' check (status in ('configured','healthy','warning','error','disabled')),
  last_tested_at timestamptz null,
  last_success_at timestamptz null,
  last_failure_at timestamptz null,
  last_error text null,
  created_by uuid null references auth.users(id) on delete set null,
  updated_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,name)
);

create index if not exists delivery_connections_org_idx
  on public.delivery_connections(organization_id,channel,enabled);

alter table public.developer_api_keys enable row level security;
alter table public.developer_api_usage_hourly enable row level security;
alter table public.outbound_webhook_endpoints enable row level security;
alter table public.outbound_webhook_events enable row level security;
alter table public.outbound_webhook_deliveries enable row level security;
alter table public.delivery_connections enable row level security;

revoke all on public.developer_api_keys from authenticated;
revoke all on public.developer_api_usage_hourly from authenticated;
revoke all on public.outbound_webhook_endpoints from authenticated;
revoke all on public.outbound_webhook_events from authenticated;
revoke all on public.outbound_webhook_deliveries from authenticated;
revoke all on public.delivery_connections from authenticated;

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
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,'view_developer_platform',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_api_keys',true,'manage_webhooks',true,'manage_delivery',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'admin' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,'view_developer_platform',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',true,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_api_keys',true,'manage_webhooks',true,'manage_delivery',true,
      'manage_team',true,'manage_permissions',true,'view_billing',true
    )
    when 'manager' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',true,
      'view_site_operations',true,'view_incidents',true,'view_integrations',true,'view_reliability',true,
      'view_portfolio',true,'view_enterprise_settings',true,'view_workflows',true,'view_developer_platform',true,
      'manage_imports',true,'resolve_data_quality',true,'edit_scorecards',true,'reset_overrides',true,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',true,'run_reliability_checks',true,
      'manage_portfolio',false,'manage_kpi_policy',true,'manage_branding',true,
      'manage_automations',true,'manage_workflows',true,'approve_workflows',true,
      'manage_api_keys',false,'manage_webhooks',true,'manage_delivery',true,
      'manage_team',true,'manage_permissions',false,'view_billing',false
    )
    when 'dispatcher' then jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,'view_workflows',true,'view_developer_platform',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',true,'bulk_actions',true,'manage_incidents',true,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_automations',false,'manage_workflows',true,'approve_workflows',false,
      'manage_api_keys',false,'manage_webhooks',false,'manage_delivery',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
    else jsonb_build_object(
      'view_dashboard',true,'view_driver_data',true,'view_scorecards',true,'view_reports',true,'view_audit',false,
      'view_site_operations',true,'view_incidents',true,'view_integrations',false,'view_reliability',false,
      'view_portfolio',false,'view_enterprise_settings',false,'view_workflows',false,'view_developer_platform',false,
      'manage_imports',false,'resolve_data_quality',false,'edit_scorecards',false,'reset_overrides',false,
      'manage_coaching',false,'bulk_actions',false,'manage_incidents',false,'manage_integrations',false,'run_reliability_checks',false,
      'manage_portfolio',false,'manage_kpi_policy',false,'manage_branding',false,
      'manage_automations',false,'manage_workflows',false,'approve_workflows',false,
      'manage_api_keys',false,'manage_webhooks',false,'manage_delivery',false,
      'manage_team',false,'manage_permissions',false,'view_billing',false
    )
  end;
$$;

create or replace function public.list_api_keys(p_organization_id uuid)
returns table(
  id uuid,name text,key_prefix text,scopes text[],status text,rate_limit_per_hour integer,
  expires_at timestamptz,last_used_at timestamptz,created_by uuid,created_by_name text,
  revoked_at timestamptz,created_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select k.id,k.name,k.key_prefix,k.scopes,k.status,k.rate_limit_per_hour,k.expires_at,k.last_used_at,
         k.created_by,p.full_name,k.revoked_at,k.created_at
  from public.developer_api_keys k
  left join public.profiles p on p.id=k.created_by
  where k.organization_id=p_organization_id
  order by k.created_at desc;
end;
$$;

create or replace function public.create_api_key_record(
  p_organization_id uuid,
  p_name text,
  p_key_prefix text,
  p_key_hash text,
  p_scopes text[],
  p_rate_limit_per_hour integer,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_api_keys')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'API key name is required'; end if;
  if length(coalesce(p_key_hash,''))<>64 then raise exception 'Invalid API key hash'; end if;
  if coalesce(array_length(p_scopes,1),0)=0 then raise exception 'At least one API scope is required'; end if;
  if not p_scopes <@ array[
    'drivers:read','scorecards:read','workflows:read','reports:read','bi:read','imports:write'
  ]::text[] then raise exception 'Unsupported API scope'; end if;

  insert into public.developer_api_keys(
    organization_id,name,key_prefix,key_hash,scopes,rate_limit_per_hour,expires_at,created_by
  ) values (
    p_organization_id,btrim(p_name),p_key_prefix,p_key_hash,p_scopes,
    greatest(10,least(coalesce(p_rate_limit_per_hour,300),5000)),
    p_expires_at,(select auth.uid())
  ) returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'api_key_created','developer_api_key',v_id::text,'Developer API key created',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'key_prefix',p_key_prefix,'scopes',p_scopes,'rate_limit_per_hour',p_rate_limit_per_hour,'expires_at',p_expires_at),
    '{}'::jsonb
  );
  return v_id;
end;
$$;

create or replace function public.revoke_api_key(p_api_key_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.developer_api_keys where id=p_api_key_id;
  if v_org is null then raise exception 'API key not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_api_keys')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  update public.developer_api_keys
  set status='revoked',revoked_by=(select auth.uid()),revoked_at=now()
  where id=p_api_key_id;

  perform public.write_audit_event(
    v_org,'api_key_revoked','developer_api_key',p_api_key_id::text,'Developer API key revoked',
    null,null,null,'{}'::jsonb,jsonb_build_object('status','revoked'),'{}'::jsonb
  );
end;
$$;

create or replace function public.authenticate_api_key(
  p_key_hash text,
  p_required_scope text
)
returns table(
  auth_status text,
  api_key_id uuid,
  organization_id uuid,
  organization_name text,
  plan text,
  scopes text[],
  rate_limit_per_hour integer,
  usage_count integer
)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_key public.developer_api_keys%rowtype;
  v_count integer;
  v_bucket timestamptz:=date_trunc('hour',now());
  v_org_name text;
  v_plan text;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select * into v_key from public.developer_api_keys where key_hash=p_key_hash;
  if not found then
    auth_status:='not_found'; return next; return;
  end if;

  api_key_id:=v_key.id;
  organization_id:=v_key.organization_id;
  scopes:=v_key.scopes;
  rate_limit_per_hour:=v_key.rate_limit_per_hour;

  select o.name,o.plan into v_org_name,v_plan from public.organizations o where o.id=v_key.organization_id;
  organization_name:=v_org_name; plan:=v_plan;

  if v_key.status<>'active' then auth_status:='revoked'; return next; return; end if;
  if v_key.expires_at is not null and v_key.expires_at<=now() then auth_status:='expired'; return next; return; end if;
  if p_required_scope is not null
     and not (p_required_scope=any(v_key.scopes) or '*'=any(v_key.scopes)) then
    auth_status:='scope_denied'; return next; return;
  end if;

  insert into public.developer_api_usage_hourly(
    organization_id,api_key_id,bucket_start,request_count,last_request_at
  ) values (
    v_key.organization_id,v_key.id,v_bucket,1,now()
  )
  on conflict (api_key_id,bucket_start) do update
  set request_count=public.developer_api_usage_hourly.request_count+1,
      last_request_at=now()
  returning request_count into v_count;

  usage_count:=v_count;
  update public.developer_api_keys set last_used_at=now() where id=v_key.id;

  if v_count>v_key.rate_limit_per_hour then auth_status:='rate_limited';
  else auth_status:='ok';
  end if;
  return next;
end;
$$;

create or replace function public.record_api_request_result(
  p_api_key_id uuid,
  p_error boolean,
  p_bytes_out bigint default 0
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  update public.developer_api_usage_hourly
  set error_count=error_count+case when p_error then 1 else 0 end,
      bytes_out=bytes_out+greatest(0,coalesce(p_bytes_out,0))
  where api_key_id=p_api_key_id and bucket_start=date_trunc('hour',now());
end;
$$;

create or replace function public.list_api_usage(
  p_organization_id uuid,
  p_hours integer default 168
)
returns table(
  bucket_start timestamptz,
  request_count bigint,
  error_count bigint,
  bytes_out bigint
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select u.bucket_start,sum(u.request_count),sum(u.error_count),sum(u.bytes_out)
  from public.developer_api_usage_hourly u
  where u.organization_id=p_organization_id
    and u.bucket_start>=date_trunc('hour',now())-make_interval(hours=>greatest(1,least(coalesce(p_hours,168),2160)))
  group by u.bucket_start
  order by u.bucket_start;
end;
$$;

create or replace function public.list_webhook_endpoints(p_organization_id uuid)
returns table(
  id uuid,name text,url text,event_types text[],enabled boolean,secret_configured boolean,
  failure_count integer,last_success_at timestamptz,last_failure_at timestamptz,last_error text,
  created_at timestamptz,updated_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select w.id,w.name,w.url,w.event_types,w.enabled,(w.secret_ciphertext is not null),
         w.failure_count,w.last_success_at,w.last_failure_at,w.last_error,w.created_at,w.updated_at
  from public.outbound_webhook_endpoints w
  where w.organization_id=p_organization_id
  order by w.enabled desc,lower(w.name);
end;
$$;

create or replace function public.upsert_webhook_endpoint_record(
  p_organization_id uuid,
  p_endpoint_id uuid,
  p_name text,
  p_url text,
  p_secret_ciphertext text,
  p_event_types text[],
  p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_webhooks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Webhook name is required'; end if;
  if p_url !~ '^https://[^[:space:]]+$' then raise exception 'Webhook URL must use HTTPS'; end if;
  if coalesce(array_length(p_event_types,1),0)=0 then raise exception 'Select at least one webhook event'; end if;
  if not p_event_types <@ array[
    '*','webhook.test','scorecard.updated','workflow.created','workflow.completed','coaching.closed',
    'incident.created','incident.closed','sla.breached','import.completed'
  ]::text[] then raise exception 'Unsupported webhook event type'; end if;

  if p_endpoint_id is null then
    if nullif(p_secret_ciphertext,'') is null then raise exception 'Webhook signing secret is required'; end if;
    insert into public.outbound_webhook_endpoints(
      organization_id,name,url,secret_ciphertext,event_types,enabled,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),p_url,p_secret_ciphertext,p_event_types,coalesce(p_enabled,true),
      (select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.outbound_webhook_endpoints
    set name=btrim(p_name),url=p_url,
        secret_ciphertext=coalesce(nullif(p_secret_ciphertext,''),secret_ciphertext),
        event_types=p_event_types,enabled=coalesce(p_enabled,true),
        updated_by=(select auth.uid()),updated_at=now()
    where id=p_endpoint_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Webhook endpoint not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'webhook_endpoint_saved','webhook_endpoint',v_id::text,'Outgoing webhook endpoint saved',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'url',p_url,'event_types',p_event_types,'enabled',p_enabled),
    '{}'::jsonb
  );
  return v_id;
end;
$$;

create or replace function public.delete_webhook_endpoint(p_endpoint_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.outbound_webhook_endpoints where id=p_endpoint_id;
  if v_org is null then raise exception 'Webhook endpoint not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_webhooks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  delete from public.outbound_webhook_endpoints where id=p_endpoint_id;
  perform public.write_audit_event(
    v_org,'webhook_endpoint_deleted','webhook_endpoint',p_endpoint_id::text,'Outgoing webhook endpoint deleted',
    null,null,null,'{}'::jsonb,'{}'::jsonb,'{}'::jsonb
  );
end;
$$;

create or replace function private.enqueue_webhook_event(
  p_organization_id uuid,
  p_event_type text,
  p_event_key text,
  p_source_type text,
  p_source_id text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_event_id uuid;
begin
  insert into public.outbound_webhook_events(
    organization_id,event_type,event_key,source_type,source_id,payload
  ) values (
    p_organization_id,p_event_type,p_event_key,p_source_type,p_source_id,coalesce(p_payload,'{}'::jsonb)
  )
  on conflict (organization_id,event_type,event_key) do update
  set payload=excluded.payload
  returning id into v_event_id;

  insert into public.outbound_webhook_deliveries(
    organization_id,endpoint_id,event_id,status,next_attempt_at
  )
  select p_organization_id,e.id,v_event_id,'pending',now()
  from public.outbound_webhook_endpoints e
  where e.organization_id=p_organization_id and e.enabled=true
    and (p_event_type=any(e.event_types) or '*'=any(e.event_types))
  on conflict (endpoint_id,event_id) do nothing;

  return v_event_id;
end;
$$;

create or replace function public.emit_webhook_event(
  p_organization_id uuid,
  p_event_type text,
  p_event_key text,
  p_source_type text,
  p_source_id text,
  p_payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(p_organization_id,'manage_webhooks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return private.enqueue_webhook_event(p_organization_id,p_event_type,p_event_key,p_source_type,p_source_id,p_payload);
end;
$$;

create or replace function private.webhook_source_trigger()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare v_event_type text; v_event_key text; v_payload jsonb; v_org uuid; v_id text;
begin
  if tg_table_name='site_scorecards' then
    v_org:=new.organization_id; v_id:=new.id::text;
    v_event_type:='scorecard.updated';
    v_event_key:=new.id::text||':'||extract(epoch from new.updated_at)::bigint::text;
    v_payload:=jsonb_build_object('id',new.id,'site',new.site,'week_label',new.week_label,'overall_score',new.overall_score,'standing',new.standing);

  elsif tg_table_name='workflow_instances' then
    v_org:=new.organization_id; v_id:=new.id::text;
    if tg_op='INSERT' then v_event_type:='workflow.created';
    elsif new.status='completed' and old.status is distinct from new.status then v_event_type:='workflow.completed';
    else return new;
    end if;
    v_event_key:=new.id::text||':'||v_event_type;
    v_payload:=jsonb_build_object('id',new.id,'driver_id',new.driver_id,'site',new.site,'week_label',new.week_label,'title',new.title,'status',new.status);

  elsif tg_table_name='coaching_cases' then
    if not (new.status='closed' and old.status is distinct from new.status) then return new; end if;
    v_org:=new.organization_id; v_id:=new.id::text; v_event_type:='coaching.closed';
    v_event_key:=new.id::text||':closed';
    v_payload:=jsonb_build_object('id',new.id,'driver_id',new.driver_id,'title',new.title,'metric',new.metric,'outcome',new.outcome);

  elsif tg_table_name='operational_incidents' then
    v_org:=new.organization_id; v_id:=new.id::text;
    if tg_op='INSERT' then v_event_type:='incident.created';
    elsif new.status='closed' and old.status is distinct from new.status then v_event_type:='incident.closed';
    else return new;
    end if;
    v_event_key:=new.id::text||':'||v_event_type;
    v_payload:=jsonb_build_object('id',new.id,'driver_id',new.driver_id,'site',new.site,'week_label',new.week_label,'title',new.title,'severity',new.severity,'status',new.status);

  elsif tg_table_name='notification_events' then
    if new.category<>'sla' then return new; end if;
    v_org:=new.organization_id; v_id:=new.id::text; v_event_type:='sla.breached';
    v_event_key:=new.id::text;
    v_payload:=jsonb_build_object('id',new.id,'driver_id',new.driver_id,'site',new.site,'severity',new.severity,'title',new.title,'message',new.message);
  else
    return new;
  end if;

  perform private.enqueue_webhook_event(v_org,v_event_type,v_event_key,tg_table_name,v_id,v_payload);
  return new;
end;
$$;

drop trigger if exists trg_v9_site_scorecard_webhook on public.site_scorecards;
create trigger trg_v9_site_scorecard_webhook
after insert or update on public.site_scorecards
for each row execute function private.webhook_source_trigger();

drop trigger if exists trg_v9_workflow_webhook on public.workflow_instances;
create trigger trg_v9_workflow_webhook
after insert or update of status on public.workflow_instances
for each row execute function private.webhook_source_trigger();

drop trigger if exists trg_v9_coaching_webhook on public.coaching_cases;
create trigger trg_v9_coaching_webhook
after update of status on public.coaching_cases
for each row execute function private.webhook_source_trigger();

drop trigger if exists trg_v9_incident_webhook on public.operational_incidents;
create trigger trg_v9_incident_webhook
after insert or update of status on public.operational_incidents
for each row execute function private.webhook_source_trigger();

drop trigger if exists trg_v9_sla_webhook on public.notification_events;
create trigger trg_v9_sla_webhook
after insert on public.notification_events
for each row execute function private.webhook_source_trigger();

create or replace function public.claim_webhook_deliveries(p_limit integer default 50)
returns table(
  delivery_id uuid,endpoint_id uuid,organization_id uuid,event_id uuid,event_type text,event_key text,
  url text,secret_ciphertext text,payload jsonb,attempt_count integer
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  return query
  with claimed as (
    select d.id
    from public.outbound_webhook_deliveries d
    join public.outbound_webhook_endpoints e on e.id=d.endpoint_id
    where d.status in ('pending','retrying')
      and d.next_attempt_at<=now()
      and e.enabled=true
    order by d.next_attempt_at,d.created_at
    for update of d skip locked
    limit greatest(1,least(coalesce(p_limit,50),200))
  ),
  updated as (
    update public.outbound_webhook_deliveries d
    set status='processing',attempt_count=d.attempt_count+1,updated_at=now()
    from claimed c
    where d.id=c.id
    returning d.*
  )
  select u.id,e.id,u.organization_id,ev.id,ev.event_type,ev.event_key,e.url,e.secret_ciphertext,ev.payload,u.attempt_count
  from updated u
  join public.outbound_webhook_endpoints e on e.id=u.endpoint_id
  join public.outbound_webhook_events ev on ev.id=u.event_id;
end;
$$;

create or replace function public.complete_webhook_delivery(
  p_delivery_id uuid,
  p_success boolean,
  p_response_status integer,
  p_response_body text,
  p_error text
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_delivery public.outbound_webhook_deliveries%rowtype; v_delay integer;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select * into v_delivery from public.outbound_webhook_deliveries where id=p_delivery_id;
  if not found then return; end if;

  if p_success then
    update public.outbound_webhook_deliveries
    set status='succeeded',response_status=p_response_status,response_body=left(p_response_body,4000),
        last_error=null,delivered_at=now(),updated_at=now()
    where id=p_delivery_id;
    update public.outbound_webhook_endpoints
    set failure_count=0,last_success_at=now(),last_error=null,updated_at=now()
    where id=v_delivery.endpoint_id;
  else
    v_delay:=least(360,power(2,greatest(1,v_delivery.attempt_count))::integer);
    update public.outbound_webhook_deliveries
    set status=case when attempt_count>=6 then 'dead_letter' else 'retrying' end,
        next_attempt_at=case when attempt_count>=6 then next_attempt_at else now()+make_interval(mins=>v_delay) end,
        response_status=p_response_status,response_body=left(p_response_body,4000),last_error=left(p_error,2000),updated_at=now()
    where id=p_delivery_id;
    update public.outbound_webhook_endpoints
    set failure_count=failure_count+1,last_failure_at=now(),last_error=left(p_error,2000),updated_at=now()
    where id=v_delivery.endpoint_id;
  end if;
end;
$$;

create or replace function public.list_webhook_deliveries(p_organization_id uuid,p_limit integer default 250)
returns table(
  id uuid,endpoint_id uuid,endpoint_name text,event_type text,event_key text,status text,attempt_count integer,
  next_attempt_at timestamptz,response_status integer,last_error text,created_at timestamptz,delivered_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select d.id,e.id,e.name,ev.event_type,ev.event_key,d.status,d.attempt_count,d.next_attempt_at,d.response_status,d.last_error,d.created_at,d.delivered_at
  from public.outbound_webhook_deliveries d
  join public.outbound_webhook_endpoints e on e.id=d.endpoint_id
  join public.outbound_webhook_events ev on ev.id=d.event_id
  where d.organization_id=p_organization_id
  order by d.created_at desc
  limit greatest(1,least(coalesce(p_limit,250),2000));
end;
$$;

create or replace function public.list_delivery_connections(p_organization_id uuid)
returns table(
  id uuid,name text,channel text,provider text,enabled boolean,status text,configured boolean,
  last_tested_at timestamptz,last_success_at timestamptz,last_failure_at timestamptz,last_error text,
  created_at timestamptz,updated_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select c.id,c.name,c.channel,c.provider,c.enabled,c.status,(c.config_ciphertext is not null),
         c.last_tested_at,c.last_success_at,c.last_failure_at,c.last_error,c.created_at,c.updated_at
  from public.delivery_connections c
  where c.organization_id=p_organization_id
  order by c.enabled desc,c.channel,lower(c.name);
end;
$$;

create or replace function public.upsert_delivery_connection_record(
  p_organization_id uuid,
  p_connection_id uuid,
  p_name text,
  p_channel text,
  p_provider text,
  p_config_ciphertext text,
  p_enabled boolean
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_delivery')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Connection name is required'; end if;
  if p_channel not in ('email_digest','whatsapp_summary','slack','teams','webhook') then raise exception 'Unsupported channel'; end if;
  if p_provider not in ('resend','whatsapp_cloud','slack_webhook','teams_webhook','generic_webhook') then raise exception 'Unsupported provider'; end if;

  if p_connection_id is null then
    if nullif(p_config_ciphertext,'') is null then raise exception 'Connection configuration is required'; end if;
    insert into public.delivery_connections(
      organization_id,name,channel,provider,config_ciphertext,enabled,status,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),p_channel,p_provider,p_config_ciphertext,coalesce(p_enabled,true),
      case when coalesce(p_enabled,true) then 'configured' else 'disabled' end,
      (select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.delivery_connections
    set name=btrim(p_name),channel=p_channel,provider=p_provider,
        config_ciphertext=coalesce(nullif(p_config_ciphertext,''),config_ciphertext),
        enabled=coalesce(p_enabled,true),
        status=case when coalesce(p_enabled,true) then 'configured' else 'disabled' end,
        updated_by=(select auth.uid()),updated_at=now()
    where id=p_connection_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Connection not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'delivery_connection_saved','delivery_connection',v_id::text,'External delivery connection saved',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'channel',p_channel,'provider',p_provider,'enabled',p_enabled),
    '{}'::jsonb
  );
  return v_id;
end;
$$;

create or replace function public.delete_delivery_connection(p_connection_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_org uuid;
begin
  select organization_id into v_org from public.delivery_connections where id=p_connection_id;
  if v_org is null then raise exception 'Connection not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_delivery')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  delete from public.delivery_connections where id=p_connection_id;
  perform public.write_audit_event(
    v_org,'delivery_connection_deleted','delivery_connection',p_connection_id::text,'External delivery connection deleted',
    null,null,null,'{}'::jsonb,'{}'::jsonb,'{}'::jsonb
  );
end;
$$;

create or replace function public.authorize_integration_action(
  p_organization_id uuid,
  p_permission text
)
returns boolean
language sql
security definer
set search_path to ''
as $$
  select private.is_platform_privileged()
    or private.has_workspace_permission(p_organization_id,p_permission);
$$;

create or replace function public.claim_delivery_messages(p_limit integer default 50)
returns table(
  queue_id uuid,organization_id uuid,channel text,category text,severity text,title text,message text,
  driver_id uuid,site text,payload jsonb,attempt_count integer,
  connection_id uuid,provider text,config_ciphertext text
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  return query
  with candidates as (
    select q.id,
           (
             select c.id
             from public.delivery_connections c
             where c.organization_id=q.organization_id
               and c.channel=q.channel and c.enabled=true
             order by case c.status when 'healthy' then 0 when 'configured' then 1 when 'warning' then 2 else 3 end,c.updated_at desc
             limit 1
           ) as connection_id
    from public.workflow_delivery_queue q
    where q.status in ('queued','prepared','retrying')
      and coalesce(q.next_attempt_at,q.created_at)<=now()
    order by q.created_at
    limit greatest(1,least(coalesce(p_limit,50),200))
    for update of q skip locked
  ),
  claimed as (
    update public.workflow_delivery_queue q
    set status='processing',attempt_count=q.attempt_count+1
    from candidates c
    where q.id=c.id and c.connection_id is not null
    returning q.*,c.connection_id
  )
  select q.id,q.organization_id,q.channel,q.category,q.severity,q.title,q.message,q.driver_id,q.site,q.payload,q.attempt_count,
         c.id,c.provider,c.config_ciphertext
  from claimed q
  join public.delivery_connections c on c.id=q.connection_id;
end;
$$;

create or replace function public.complete_delivery_message(
  p_queue_id uuid,
  p_connection_id uuid,
  p_success boolean,
  p_response_status integer,
  p_error text
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_q public.workflow_delivery_queue%rowtype; v_delay integer;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select * into v_q from public.workflow_delivery_queue where id=p_queue_id;
  if not found then return; end if;

  if p_success then
    update public.workflow_delivery_queue
    set status='sent',processed_at=now(),last_error=null,response_status=p_response_status
    where id=p_queue_id;
    update public.delivery_connections
    set status='healthy',last_tested_at=now(),last_success_at=now(),last_error=null,updated_at=now()
    where id=p_connection_id;
  else
    v_delay:=least(360,power(2,greatest(1,v_q.attempt_count))::integer);
    update public.workflow_delivery_queue
    set status=case when attempt_count>=6 then 'dead_letter' else 'retrying' end,
        next_attempt_at=case when attempt_count>=6 then next_attempt_at else now()+make_interval(mins=>v_delay) end,
        processed_at=case when attempt_count>=6 then now() else processed_at end,
        last_error=left(p_error,2000),response_status=p_response_status
    where id=p_queue_id;
    update public.delivery_connections
    set status=case when v_q.attempt_count>=3 then 'error' else 'warning' end,
        last_tested_at=now(),last_failure_at=now(),last_error=left(p_error,2000),updated_at=now()
    where id=p_connection_id;
  end if;
end;
$$;

create or replace function public.mark_delivery_connection_test(
  p_connection_id uuid,
  p_success boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;
  update public.delivery_connections
  set status=case when p_success then 'healthy' else 'error' end,
      last_tested_at=now(),
      last_success_at=case when p_success then now() else last_success_at end,
      last_failure_at=case when p_success then last_failure_at else now() end,
      last_error=case when p_success then null else left(p_error,2000) end,
      updated_at=now()
  where id=p_connection_id;
end;
$$;

create or replace function private.queue_routed_delivery(
  p_organization_id uuid,
  p_category text,
  p_severity text,
  p_title text,
  p_message text,
  p_driver_id uuid,
  p_site text,
  p_dedupe_key text,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare v_route public.workflow_notification_routes%rowtype;
begin
  for v_route in
    select *
    from public.workflow_notification_routes r
    where r.organization_id=p_organization_id
      and r.enabled=true
      and r.channel in ('email_digest','whatsapp_summary','slack','teams','webhook')
      and (r.category=lower(p_category) or r.category='*')
      and private.automation_severity_rank(p_severity)>=private.automation_severity_rank(r.minimum_severity)
  loop
    insert into public.workflow_delivery_queue(
      organization_id,route_id,channel,category,severity,title,message,driver_id,site,status,dedupe_key,payload
    ) values (
      p_organization_id,v_route.id,v_route.channel,lower(p_category),p_severity,p_title,p_message,
      p_driver_id,p_site,'queued',p_dedupe_key,coalesce(p_payload,'{}'::jsonb)
    )
    on conflict (organization_id,dedupe_key,channel) do nothing;
  end loop;
end;
$$;

create or replace function public.get_integration_delivery_health(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_active_keys integer;
  v_api_requests bigint;
  v_webhooks integer;
  v_webhook_dead integer;
  v_webhook_pending integer;
  v_connections integer;
  v_delivery_dead integer;
  v_delivery_pending integer;
  v_last_api timestamptz;
  v_last_webhook timestamptz;
  v_last_delivery timestamptz;
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  select count(*),max(last_used_at) into v_active_keys,v_last_api
  from public.developer_api_keys
  where organization_id=p_organization_id and status='active'
    and (expires_at is null or expires_at>now());

  select coalesce(sum(request_count),0) into v_api_requests
  from public.developer_api_usage_hourly
  where organization_id=p_organization_id and bucket_start>=date_trunc('hour',now())-interval '24 hours';

  select count(*) into v_webhooks from public.outbound_webhook_endpoints
  where organization_id=p_organization_id and enabled=true;

  select
    count(*) filter(where status='dead_letter'),
    count(*) filter(where status in ('pending','retrying','processing')),
    max(delivered_at)
  into v_webhook_dead,v_webhook_pending,v_last_webhook
  from public.outbound_webhook_deliveries where organization_id=p_organization_id;

  select count(*) into v_connections from public.delivery_connections
  where organization_id=p_organization_id and enabled=true;

  select
    count(*) filter(where status='dead_letter'),
    count(*) filter(where status in ('queued','prepared','retrying','processing')),
    max(processed_at) filter(where status='sent')
  into v_delivery_dead,v_delivery_pending,v_last_delivery
  from public.workflow_delivery_queue where organization_id=p_organization_id;

  return jsonb_build_object(
    'active_api_keys',v_active_keys,
    'api_requests_24h',v_api_requests,
    'last_api_request_at',v_last_api,
    'active_webhooks',v_webhooks,
    'webhook_pending',v_webhook_pending,
    'webhook_dead_letter',v_webhook_dead,
    'last_webhook_success_at',v_last_webhook,
    'active_delivery_connections',v_connections,
    'delivery_pending',v_delivery_pending,
    'delivery_dead_letter',v_delivery_dead,
    'last_delivery_success_at',v_last_delivery
  );
end;
$$;

grant execute on function public.list_api_keys(uuid) to authenticated;
grant execute on function public.create_api_key_record(uuid,text,text,text,text[],integer,timestamptz) to authenticated;
grant execute on function public.revoke_api_key(uuid) to authenticated;
grant execute on function public.list_api_usage(uuid,integer) to authenticated;
grant execute on function public.list_webhook_endpoints(uuid) to authenticated;
grant execute on function public.upsert_webhook_endpoint_record(uuid,uuid,text,text,text,text[],boolean) to authenticated;
grant execute on function public.delete_webhook_endpoint(uuid) to authenticated;
grant execute on function public.emit_webhook_event(uuid,text,text,text,text,jsonb) to authenticated;
grant execute on function public.list_webhook_deliveries(uuid,integer) to authenticated;
grant execute on function public.list_delivery_connections(uuid) to authenticated;
grant execute on function public.upsert_delivery_connection_record(uuid,uuid,text,text,text,text,boolean) to authenticated;
grant execute on function public.delete_delivery_connection(uuid) to authenticated;
grant execute on function public.authorize_integration_action(uuid,text) to authenticated;
grant execute on function public.get_integration_delivery_health(uuid) to authenticated;

revoke all on function public.authenticate_api_key(text,text) from public;
revoke all on function public.authenticate_api_key(text,text) from authenticated;
grant execute on function public.authenticate_api_key(text,text) to service_role;

revoke all on function public.record_api_request_result(uuid,boolean,bigint) from public;
revoke all on function public.record_api_request_result(uuid,boolean,bigint) from authenticated;
grant execute on function public.record_api_request_result(uuid,boolean,bigint) to service_role;

revoke all on function public.claim_webhook_deliveries(integer) from public;
revoke all on function public.claim_webhook_deliveries(integer) from authenticated;
grant execute on function public.claim_webhook_deliveries(integer) to service_role;

revoke all on function public.complete_webhook_delivery(uuid,boolean,integer,text,text) from public;
revoke all on function public.complete_webhook_delivery(uuid,boolean,integer,text,text) from authenticated;
grant execute on function public.complete_webhook_delivery(uuid,boolean,integer,text,text) to service_role;

revoke all on function public.claim_delivery_messages(integer) from public;
revoke all on function public.claim_delivery_messages(integer) from authenticated;
grant execute on function public.claim_delivery_messages(integer) to service_role;

revoke all on function public.complete_delivery_message(uuid,uuid,boolean,integer,text) from public;
revoke all on function public.complete_delivery_message(uuid,uuid,boolean,integer,text) from authenticated;
grant execute on function public.complete_delivery_message(uuid,uuid,boolean,integer,text) to service_role;

revoke all on function public.mark_delivery_connection_test(uuid,boolean,text) from public;
revoke all on function public.mark_delivery_connection_test(uuid,boolean,text) from authenticated;
grant execute on function public.mark_delivery_connection_test(uuid,boolean,text) to service_role;
;

-- Source migration 20260919220826 team_invite_delivery_access_fix
-- Team Invite Delivery & Access Fix
-- Ensures invited users are attached to the invited workspace as soon as their Auth user exists,
-- even before the first /app load. Keeps workspace isolation intact.

create or replace function private.attach_pending_workspace_invite(
  p_user_id uuid,
  p_email text
)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_invite public.workspace_invites%rowtype;
  v_count integer := 0;
begin
  if p_user_id is null or v_email='' then
    return 0;
  end if;

  update public.workspace_invites wi
     set status='expired'
   where lower(wi.email)=v_email
     and wi.status='pending'
     and wi.expires_at<=now();

  select wi.*
    into v_invite
  from public.workspace_invites wi
  where lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  order by wi.created_at
  limit 1;

  if not found then
    return 0;
  end if;

  -- Preserve the existing single-workspace safety rule for ordinary users.
  if exists (
    select 1
    from public.organization_members om
    where om.user_id=p_user_id
      and om.organization_id<>v_invite.organization_id
  ) then
    return 0;
  end if;

  insert into public.organization_members(
    organization_id,user_id,role,site_scope
  )
  values(
    v_invite.organization_id,
    p_user_id,
    v_invite.role,
    coalesce(v_invite.site_scope,'{}'::text[])
  )
  on conflict (organization_id,user_id) do update
    set role=excluded.role,
        site_scope=excluded.site_scope;

  update public.workspace_invites wi
     set status='accepted',
         accepted_at=now(),
         accepted_by=p_user_id
   where wi.token=v_invite.token;

  -- Cancel duplicate pending invites for the same user/workspace/email.
  update public.workspace_invites wi
     set status='cancelled'
   where wi.organization_id=v_invite.organization_id
     and lower(wi.email)=v_email
     and wi.status='pending'
     and wi.token<>v_invite.token;

  return 1;
end;
$function$;

revoke all on function private.attach_pending_workspace_invite(uuid,text) from public;
revoke all on function private.attach_pending_workspace_invite(uuid,text) from authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.profiles (id,email,full_name)
  values(
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name')
  )
  on conflict (id) do update
    set email=excluded.email,
        full_name=coalesce(excluded.full_name,public.profiles.full_name),
        updated_at=now();

  -- Only grant workspace access after Supabase has verified the mailbox.
  -- The auth.users trigger also runs on UPDATE, so email confirmation / invite
  -- acceptance attaches the pending workspace automatically.
  if new.email_confirmed_at is not null then
    perform private.attach_pending_workspace_invite(new.id,new.email);
  end if;

  return new;
end;
$function$;

create or replace function public.redeem_my_pending_invites()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email text := lower(coalesce(auth.jwt()->>'email',''));
begin
  if auth.uid() is null or v_email='' then
    return 0;
  end if;

  return private.attach_pending_workspace_invite(auth.uid(),v_email);
end;
$function$;

grant execute on function public.redeem_my_pending_invites() to authenticated;


create or replace function public.create_team_invite(
  p_organization_id uuid,
  p_email text,
  p_role text default 'viewer',
  p_site_scope text[] default '{}'::text[]
)
returns table(token uuid,status text,member_user_id uuid)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_user_id uuid;
  v_token uuid;
  v_sites text[];
begin
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id=auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id
      and om.user_id=auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if v_email='' or position('@' in v_email)<2 then
    raise exception 'Enter a valid email address';
  end if;
  if p_role not in ('manager','dispatcher','viewer') then
    raise exception 'Invalid team role';
  end if;

  select coalesce(
    array_agg(distinct upper(btrim(x))) filter(where btrim(x)<>''),
    '{}'::text[]
  )
  into v_sites
  from unnest(coalesce(p_site_scope,'{}'::text[])) as x;

  -- Only an email-verified Auth account is eligible for immediate membership.
  -- An unverified / invited Auth user stays pending until mailbox verification.
  select p.id
    into v_user_id
  from public.profiles p
  join auth.users au on au.id=p.id
  where lower(p.email)=v_email
    and au.email_confirmed_at is not null
  limit 1;

  if v_user_id is not null then
    if exists (
      select 1 from public.organization_members om
      where om.user_id=v_user_id
        and om.organization_id<>p_organization_id
    ) then
      raise exception 'This account already belongs to another workspace';
    end if;

    insert into public.organization_members(organization_id,user_id,role,site_scope)
    values(p_organization_id,v_user_id,p_role,v_sites)
    on conflict (organization_id,user_id) do update
      set role=excluded.role,site_scope=excluded.site_scope;

    update public.workspace_invites wi
       set status='accepted',accepted_at=now(),accepted_by=v_user_id
     where wi.organization_id=p_organization_id
       and lower(wi.email)=v_email
       and wi.status='pending';

    return query select null::uuid,'accepted'::text,v_user_id;
    return;
  end if;

  update public.workspace_invites wi
     set status='cancelled'
   where wi.organization_id=p_organization_id
     and lower(wi.email)=v_email
     and wi.status='pending';

  insert into public.workspace_invites(
    organization_id,email,role,site_scope,invited_by
  )
  values(
    p_organization_id,v_email,p_role,v_sites,auth.uid()
  )
  returning workspace_invites.token into v_token;

  return query select v_token,'pending'::text,null::uuid;
end;
$function$;
;

-- Source migration 20260919224555 team_invite_token_signup
-- Secure token-based team invite signup fallback
-- Allows an invited user holding the random invite token to complete onboarding
-- without relying on public email-confirmation signup.

create or replace function public.get_team_invite_signup_context(
  p_token uuid,
  p_email text
)
returns table(
  organization_id uuid,
  organization_name text,
  invited_email text,
  invited_role text,
  site_scope text[],
  expires_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $function$
declare v_email text:=lower(btrim(coalesce(p_email,'')));
begin
  if p_token is null or v_email='' then return; end if;

  return query
  select wi.organization_id,o.name,wi.email,wi.role,wi.site_scope,wi.expires_at
  from public.workspace_invites wi
  join public.organizations o on o.id=wi.organization_id
  where wi.token=p_token
    and lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  limit 1;
end;
$function$;

revoke all on function public.get_team_invite_signup_context(uuid,text) from public;
revoke all on function public.get_team_invite_signup_context(uuid,text) from anon;
revoke all on function public.get_team_invite_signup_context(uuid,text) from authenticated;
grant execute on function public.get_team_invite_signup_context(uuid,text) to service_role;

create or replace function public.complete_team_invite_signup(
  p_token uuid,
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_auth_email text;
  v_invite public.workspace_invites%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select lower(email) into v_auth_email
  from auth.users
  where id=p_user_id;

  if v_auth_email is null or v_auth_email<>v_email then
    raise exception 'Auth user does not match invited email';
  end if;

  select wi.* into v_invite
  from public.workspace_invites wi
  where wi.token=p_token
    and lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  for update;

  if not found then
    raise exception 'Invitation is invalid or expired';
  end if;

  if exists (
    select 1
    from public.organization_members om
    where om.user_id=p_user_id
      and om.organization_id<>v_invite.organization_id
  ) then
    raise exception 'This account already belongs to another workspace';
  end if;

  insert into public.organization_members(
    organization_id,user_id,role,site_scope
  )
  values(
    v_invite.organization_id,p_user_id,v_invite.role,coalesce(v_invite.site_scope,'{}'::text[])
  )
  on conflict (organization_id,user_id) do update
    set role=excluded.role,
        site_scope=excluded.site_scope;

  update public.workspace_invites
  set status='accepted',
      accepted_at=now(),
      accepted_by=p_user_id
  where token=p_token;

  update public.workspace_invites
  set status='cancelled'
  where organization_id=v_invite.organization_id
    and lower(email)=v_email
    and status='pending'
    and token<>p_token;

  return true;
end;
$function$;

revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from public;
revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from anon;
revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from authenticated;
grant execute on function public.complete_team_invite_signup(uuid,uuid,text) to service_role;
;

-- Source migration 20260919225911 team_invite_token_signup
-- Secure token-based team invite signup fallback
-- Allows an invited user holding the random invite token to complete onboarding
-- without relying on public email-confirmation signup.

create or replace function public.get_team_invite_signup_context(
  p_token uuid,
  p_email text
)
returns table(
  organization_id uuid,
  organization_name text,
  invited_email text,
  invited_role text,
  site_scope text[],
  expires_at timestamptz
)
language plpgsql
security definer
set search_path to ''
as $function$
declare v_email text:=lower(btrim(coalesce(p_email,'')));
begin
  if p_token is null or v_email='' then return; end if;

  return query
  select wi.organization_id,o.name,wi.email,wi.role,wi.site_scope,wi.expires_at
  from public.workspace_invites wi
  join public.organizations o on o.id=wi.organization_id
  where wi.token=p_token
    and lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  limit 1;
end;
$function$;

revoke all on function public.get_team_invite_signup_context(uuid,text) from public;
revoke all on function public.get_team_invite_signup_context(uuid,text) from anon;
revoke all on function public.get_team_invite_signup_context(uuid,text) from authenticated;
grant execute on function public.get_team_invite_signup_context(uuid,text) to service_role;

create or replace function public.complete_team_invite_signup(
  p_token uuid,
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_auth_email text;
  v_invite public.workspace_invites%rowtype;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select lower(email) into v_auth_email
  from auth.users
  where id=p_user_id;

  if v_auth_email is null or v_auth_email<>v_email then
    raise exception 'Auth user does not match invited email';
  end if;

  select wi.* into v_invite
  from public.workspace_invites wi
  where wi.token=p_token
    and lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  for update;

  if not found then
    raise exception 'Invitation is invalid or expired';
  end if;

  if exists (
    select 1
    from public.organization_members om
    where om.user_id=p_user_id
      and om.organization_id<>v_invite.organization_id
  ) then
    raise exception 'This account already belongs to another workspace';
  end if;

  insert into public.organization_members(
    organization_id,user_id,role,site_scope
  )
  values(
    v_invite.organization_id,p_user_id,v_invite.role,coalesce(v_invite.site_scope,'{}'::text[])
  )
  on conflict (organization_id,user_id) do update
    set role=excluded.role,
        site_scope=excluded.site_scope;

  update public.workspace_invites
  set status='accepted',
      accepted_at=now(),
      accepted_by=p_user_id
  where token=p_token;

  update public.workspace_invites
  set status='cancelled'
  where organization_id=v_invite.organization_id
    and lower(email)=v_email
    and status='pending'
    and token<>p_token;

  return true;
end;
$function$;

revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from public;
revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from anon;
revoke all on function public.complete_team_invite_signup(uuid,uuid,text) from authenticated;
grant execute on function public.complete_team_invite_signup(uuid,uuid,text) to service_role;
;

-- Source migration 20260919232215 users_access_admin_v2
create or replace function public.update_my_profile(p_full_name text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 update public.profiles set full_name=nullif(btrim(coalesce(p_full_name,'')),''), updated_at=now() where id=auth.uid();
 return found;
end $$;
revoke all on function public.update_my_profile(text) from public, anon;
grant execute on function public.update_my_profile(text) to authenticated;

create or replace function public.admin_list_pending_invites()
returns table(token uuid,email text,role text,organization_id uuid,organization_name text,status text,created_at timestamptz,expires_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.platform_admins where user_id=auth.uid()) then raise exception 'Not authorised' using errcode='42501'; end if;
 return query select wi.token,wi.email,wi.role,wi.organization_id,o.name,wi.status,wi.created_at,wi.expires_at
 from public.workspace_invites wi join public.organizations o on o.id=wi.organization_id
 where wi.status='pending' order by wi.created_at desc;
end $$;
revoke all on function public.admin_list_pending_invites() from public, anon;
grant execute on function public.admin_list_pending_invites() to authenticated;

revoke all on function public.admin_list_accounts() from public, anon;
grant execute on function public.admin_list_accounts() to authenticated;
revoke all on function public.admin_set_workspace_plan(uuid,text,text) from public, anon;
grant execute on function public.admin_set_workspace_plan(uuid,text,text) to authenticated;
revoke all on function public.admin_set_workspace_suspension(uuid,boolean,text) from public, anon;
grant execute on function public.admin_set_workspace_suspension(uuid,boolean,text) to authenticated;
;