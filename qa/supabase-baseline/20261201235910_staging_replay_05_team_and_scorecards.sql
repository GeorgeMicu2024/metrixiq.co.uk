ALTER TABLE public.driver_metrics ADD COLUMN IF NOT EXISTS site text;
-- Source migration 20260920043125 team_access_v2_rc_hardening
-- Team & Access V2
-- Reproducible ownership transfer, per-member permission overrides and workspace access audit.

create or replace function public.transfer_workspace_ownership(p_organization_id uuid,p_new_owner_id uuid)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_actor_role text;
  v_previous_owner uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;

  select role into v_actor_role from public.organization_members
  where organization_id=p_organization_id and user_id=v_actor;

  if coalesce(v_actor_role,'') <> 'owner' and not private.is_platform_privileged() then
    raise exception 'Only the workspace owner can transfer ownership' using errcode='42501';
  end if;

  if not exists(select 1 from public.organization_members where organization_id=p_organization_id and user_id=p_new_owner_id) then
    raise exception 'New owner must already be a workspace member';
  end if;

  select user_id into v_previous_owner from public.organization_members
  where organization_id=p_organization_id and role='owner' and user_id<>p_new_owner_id
  order by joined_at asc nulls last limit 1;

  update public.organization_members set role='admin'
  where organization_id=p_organization_id and role='owner' and user_id<>p_new_owner_id;

  update public.organization_members set role='owner',site_scope='{}'::text[]
  where organization_id=p_organization_id and user_id=p_new_owner_id;

  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,before_data,after_data,metadata)
  values(p_organization_id,v_actor,'workspace_ownership_transferred','organization',p_organization_id::text,'transfer_ownership',
    jsonb_build_object('owner_id',v_previous_owner),jsonb_build_object('owner_id',p_new_owner_id),jsonb_build_object('new_owner_id',p_new_owner_id));
  return true;
end;
$$;

create or replace function public.set_member_permission_overrides(p_organization_id uuid,p_user_id uuid,p_permissions jsonb)
returns boolean
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_allowed text[] := array[
    'view_dashboard','view_driver_data','view_scorecards','view_reports','view_audit','view_site_operations',
    'view_incidents','view_integrations','view_reliability','view_portfolio','view_enterprise_settings','view_workflows',
    'view_developer_platform','manage_imports','resolve_data_quality','edit_scorecards','reset_overrides','manage_coaching',
    'bulk_actions','manage_incidents','manage_integrations','run_reliability_checks','manage_portfolio','manage_kpi_policy',
    'manage_branding','manage_automations','manage_workflows','approve_workflows','manage_api_keys','manage_webhooks',
    'manage_delivery','manage_team','manage_permissions','view_billing'
  ];
  v_key text;
  v_before jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_workspace_permission(p_organization_id,'manage_permissions') then
    raise exception 'Permission management access required' using errcode='42501';
  end if;
  if not exists(select 1 from public.organization_members where organization_id=p_organization_id and user_id=p_user_id) then
    raise exception 'Member not found';
  end if;
  if jsonb_typeof(coalesce(p_permissions,'{}'::jsonb)) <> 'object' then raise exception 'Permissions must be a JSON object'; end if;
  for v_key in select jsonb_object_keys(coalesce(p_permissions,'{}'::jsonb)) loop
    if not (v_key=any(v_allowed)) then raise exception 'Unsupported permission: %',v_key; end if;
    if jsonb_typeof(p_permissions->v_key) <> 'boolean' then raise exception 'Permission % must be boolean',v_key; end if;
  end loop;

  select permissions into v_before from public.member_permission_overrides where organization_id=p_organization_id and user_id=p_user_id;
  if coalesce(p_permissions,'{}'::jsonb)='{}'::jsonb then
    delete from public.member_permission_overrides where organization_id=p_organization_id and user_id=p_user_id;
  else
    insert into public.member_permission_overrides(organization_id,user_id,permissions,updated_by,updated_at)
    values(p_organization_id,p_user_id,p_permissions,v_actor,now())
    on conflict(organization_id,user_id) do update set permissions=excluded.permissions,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
  end if;

  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,before_data,after_data)
  values(p_organization_id,v_actor,'team_permissions_updated','organization_member',p_user_id::text,'set_permission_overrides',
    coalesce(v_before,'{}'::jsonb),coalesce(p_permissions,'{}'::jsonb));
  return true;
end;
$$;

create or replace function public.list_member_permission_overrides(p_organization_id uuid)
returns table(user_id uuid,permissions jsonb,updated_at timestamptz)
language plpgsql
security definer
set search_path=''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team')
     and not private.has_workspace_permission(p_organization_id,'manage_permissions') then
    raise exception 'Team management access required' using errcode='42501';
  end if;
  return query select o.user_id,o.permissions,o.updated_at from public.member_permission_overrides o where o.organization_id=p_organization_id;
end;
$$;

create or replace function public.list_workspace_audit_events(p_organization_id uuid,p_limit integer default 50)
returns table(id uuid,event_type text,entity_type text,entity_id text,action text,metadata jsonb,created_at timestamptz,actor_id uuid,actor_name text)
language plpgsql
security definer
set search_path=''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_audit')
     and not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Audit access required' using errcode='42501';
  end if;
  return query
    select a.id,a.event_type,a.entity_type,a.entity_id,a.action,a.metadata,a.created_at,a.actor_id,p.full_name
    from public.audit_events a left join public.profiles p on p.id=a.actor_id
    where a.organization_id=p_organization_id order by a.created_at desc
    limit greatest(1,least(coalesce(p_limit,50),200));
end;
$$;

revoke execute on function public.transfer_workspace_ownership(uuid,uuid) from public,anon;
revoke execute on function public.set_member_permission_overrides(uuid,uuid,jsonb) from public,anon;
revoke execute on function public.list_member_permission_overrides(uuid) from public,anon;
revoke execute on function public.list_workspace_audit_events(uuid,integer) from public,anon;
grant execute on function public.transfer_workspace_ownership(uuid,uuid) to authenticated,service_role;
grant execute on function public.set_member_permission_overrides(uuid,uuid,jsonb) to authenticated,service_role;
grant execute on function public.list_member_permission_overrides(uuid) to authenticated,service_role;
grant execute on function public.list_workspace_audit_events(uuid,integer) to authenticated,service_role;
;

-- Source migration 20260920053658 restrict_team_invite_signup_context_acl
revoke all on function public.get_team_invite_signup_context(uuid,text) from public;
revoke all on function public.get_team_invite_signup_context(uuid,text) from anon;
revoke all on function public.get_team_invite_signup_context(uuid,text) from authenticated;
grant execute on function public.get_team_invite_signup_context(uuid,text) to service_role;
;

-- Source migration 20260920054404 harden_account_deletion_audit_references
-- Preserve operational/audit rows when an Auth user is removed.
-- Nullable uploader references can be detached; immutable creator references retain
-- their UUID value even after the Auth row is deleted.
alter table public.imports
  drop constraint if exists imports_uploaded_by_fkey;
alter table public.imports
  add constraint imports_uploaded_by_fkey
  foreign key (uploaded_by) references auth.users(id) on delete set null;

alter table public.organizations
  drop constraint if exists organizations_created_by_fkey;

alter table public.reports
  drop constraint if exists reports_created_by_fkey;
;

-- Source migration 20260920055118 restrict_notification_workspace_mutations
create or replace function public.cleanup_stale_notification_events(p_organization_id uuid)
returns integer language plpgsql security definer set search_path to ''
as $fn$
declare v_count integer := 0; v_changed integer := 0;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='performance_alert' and n.status not in ('reviewed','dismissed')
  and not exists(select 1 from public.performance_alerts a where a.organization_id=n.organization_id and a.id::text=n.source_id and a.status<>'resolved');
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='coaching_case' and n.status not in ('reviewed','dismissed')
  and not exists(select 1 from public.coaching_cases c where c.organization_id=n.organization_id and c.id::text=n.source_id and c.status<>'closed');
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='unmatched' and n.status not in ('reviewed','dismissed')
  and not exists(select 1 from public.unmatched_driver_records u where u.organization_id=n.organization_id and u.status='open' and coalesce(u.site,'workspace')=coalesce(n.source_id,'workspace'));
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='import' and n.status not in ('reviewed','dismissed')
  and exists(select 1 from public.imports i where i.organization_id=n.organization_id and i.id::text=n.source_id and coalesce((i.metadata->>'rolled_back')::boolean,false)=true);
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='driver_metric' and n.driver_id is not null and n.status not in ('reviewed','dismissed') and nullif(n.metadata->>'week_label','') is not null
  and exists(select 1 from public.driver_metrics newer join public.driver_metrics current_period on current_period.organization_id=n.organization_id and current_period.driver_id=n.driver_id and current_period.week_label=n.metadata->>'week_label'
  where newer.organization_id=n.organization_id and newer.driver_id=n.driver_id and coalesce(newer.period_end,newer.period_start)>coalesce(current_period.period_end,current_period.period_start));
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  update public.notification_events n set status='reviewed',read_at=coalesce(n.read_at,now()),reviewed_at=coalesce(n.reviewed_at,now()),updated_at=now()
  where n.organization_id=p_organization_id and n.source_type='site_scorecard' and n.site is not null and n.status not in ('reviewed','dismissed') and nullif(n.metadata->>'current_week','') is not null
  and exists(select 1 from public.site_scorecards newer join public.site_scorecards current_card on current_card.organization_id=n.organization_id and current_card.site=n.site and current_card.week_label=n.metadata->>'current_week'
  where newer.organization_id=n.organization_id and newer.site=n.site and (newer.year*100+newer.week)>(current_card.year*100+current_card.week));
  get diagnostics v_changed=row_count; v_count:=v_count+v_changed;
  return v_count;
end $fn$;

-- Refresh writes workspace-wide derived notifications; require workflow-management permission.
create or replace function public.refresh_notification_events(p_organization_id uuid)
returns integer language plpgsql security definer set search_path to ''
as $fn$
declare v_count integer:=0;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  insert into public.notification_events(organization_id,driver_id,site,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at)
  select a.organization_id,a.driver_id,a.site,'performance',case when a.severity in ('critical','high','medium','low') then a.severity else 'medium' end,a.title,a.message,'unread','performance_alert',a.id::text,'alert:'||a.id::text,'coaching',jsonb_build_object('metric',a.metric,'period_label',a.period_label,'actual',a.actual_value,'threshold',a.threshold),now()
  from public.performance_alerts a where a.organization_id=p_organization_id and a.status<>'resolved' and (private.is_platform_privileged() or a.driver_id is null or private.can_access_driver(a.organization_id,a.driver_id))
  on conflict (organization_id,dedupe_key) do update set title=excluded.title,message=excluded.message,severity=excluded.severity,site=excluded.site,metadata=excluded.metadata,updated_at=now();
  get diagnostics v_count=row_count;
  perform public.cleanup_stale_notification_events(p_organization_id);
  return v_count;
end $fn$;
;

-- Source migration 20260920055145 restore_refresh_notifications_with_workflow_guard
create or replace function public.refresh_notification_events(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer:=0;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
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
;

-- Source migration 20260920060442 harden_member_permission_overrides
create or replace function public.set_member_permission_overrides(p_organization_id uuid, p_user_id uuid, p_permissions jsonb)
returns boolean language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_target_role text;
  v_allowed text[] := array[
    'view_dashboard','view_driver_data','view_scorecards','view_reports','view_audit','view_site_operations',
    'view_incidents','view_integrations','view_reliability','view_portfolio','view_enterprise_settings','view_workflows',
    'view_developer_platform','manage_imports','resolve_data_quality','edit_scorecards','reset_overrides','manage_coaching',
    'bulk_actions','manage_incidents','manage_integrations','run_reliability_checks','manage_portfolio','manage_kpi_policy',
    'manage_branding','manage_automations','manage_workflows','approve_workflows','manage_api_keys','manage_webhooks',
    'manage_delivery','manage_team','manage_permissions','view_billing'
  ];
  v_key text;
  v_before jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_workspace_permission(p_organization_id,'manage_permissions') then
    raise exception 'Permission management access required' using errcode='42501';
  end if;

  select role into v_target_role from public.organization_members
  where organization_id=p_organization_id and user_id=p_user_id;

  if v_target_role is null then raise exception 'Member not found'; end if;
  if v_target_role in ('owner','admin') and not private.is_platform_privileged() then
    raise exception 'Owner/admin permission overrides are protected' using errcode='42501';
  end if;

  if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'Permissions must be a JSON object';
  end if;
  for v_key in select jsonb_object_keys(p_permissions) loop
    if not (v_key=any(v_allowed)) then raise exception 'Unsupported permission: %',v_key; end if;
    if jsonb_typeof(p_permissions->v_key) <> 'boolean' then raise exception 'Permission % must be boolean',v_key; end if;
  end loop;

  select permissions into v_before from public.member_permission_overrides
  where organization_id=p_organization_id and user_id=p_user_id;

  if p_permissions='{}'::jsonb then
    delete from public.member_permission_overrides where organization_id=p_organization_id and user_id=p_user_id;
  else
    insert into public.member_permission_overrides(organization_id,user_id,permissions,updated_by,updated_at)
    values(p_organization_id,p_user_id,p_permissions,v_actor,now())
    on conflict(organization_id,user_id) do update
    set permissions=excluded.permissions,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
  end if;

  insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,before_data,after_data)
  values(p_organization_id,v_actor,'team_permissions_updated','organization_member',p_user_id::text,'set_permission_overrides',
    coalesce(v_before,'{}'::jsonb),p_permissions);
  return true;
end;
$function$;
;

-- Source migration 20260920131330 harden_site_scoped_audit_reports_actions
create or replace function public.write_audit_event(p_organization_id uuid,p_event_type text,p_entity_type text,p_entity_id text,p_action text,p_driver_id uuid default null,p_site text default null,p_week_label text default null,p_before_data jsonb default '{}'::jsonb,p_after_data jsonb default '{}'::jsonb,p_metadata jsonb default '{}'::jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not private.is_platform_privileged() and not exists(select 1 from public.organization_members m where m.organization_id=p_organization_id and m.user_id=(select auth.uid())) then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and p_driver_id is not null and not private.can_access_driver(p_organization_id,p_driver_id) then raise exception 'Driver not accessible' using errcode='42501'; end if;
 if not private.is_platform_privileged() and p_site is not null and not private.can_access_site(p_organization_id,p_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,driver_id,site,week_label,action,before_data,after_data,metadata)
 values(p_organization_id,(select auth.uid()),p_event_type,p_entity_type,p_entity_id,p_driver_id,p_site,p_week_label,p_action,coalesce(p_before_data,'{}'),coalesce(p_after_data,'{}'),coalesce(p_metadata,'{}')) returning id into v_id;
 return v_id;
end $$;

create or replace function public.list_audit_events(p_organization_id uuid,p_limit integer default 500)
returns table(id uuid,actor_id uuid,actor_email text,actor_name text,event_type text,entity_type text,entity_id text,driver_id uuid,driver_name text,trid text,site text,week_label text,action text,before_data jsonb,after_data jsonb,metadata jsonb,created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if not private.has_workspace_permission(p_organization_id,'view_audit') then raise exception 'Not authorised' using errcode='42501'; end if;
 return query select a.id,a.actor_id,p.email,p.full_name,a.event_type,a.entity_type,a.entity_id,a.driver_id,d.full_name,d.trid,coalesce(a.site,d.site),a.week_label,a.action,a.before_data,a.after_data,a.metadata,a.created_at
 from public.audit_events a left join public.profiles p on p.id=a.actor_id left join public.drivers d on d.id=a.driver_id
 where a.organization_id=p_organization_id and (private.is_platform_privileged() or (a.driver_id is not null and private.can_access_driver(a.organization_id,a.driver_id)) or (a.driver_id is null and (a.site is null or private.can_access_site(a.organization_id,a.site))))
 order by a.created_at desc limit greatest(1,least(coalesce(p_limit,500),2000));
end $$;

create or replace function public.list_workspace_audit_events(p_organization_id uuid,p_limit integer default 50)
returns table(id uuid,event_type text,entity_type text,entity_id text,action text,metadata jsonb,created_at timestamptz,actor_id uuid,actor_name text)
language plpgsql security definer set search_path='' as $$
begin
 if not private.has_workspace_permission(p_organization_id,'view_audit') and not private.has_workspace_permission(p_organization_id,'manage_team') then raise exception 'Audit access required' using errcode='42501'; end if;
 return query select a.id,a.event_type,a.entity_type,a.entity_id,a.action,a.metadata,a.created_at,a.actor_id,p.full_name from public.audit_events a left join public.profiles p on p.id=a.actor_id
 where a.organization_id=p_organization_id and (private.is_platform_privileged() or (a.driver_id is not null and private.can_access_driver(a.organization_id,a.driver_id)) or (a.driver_id is null and (a.site is null or private.can_access_site(a.organization_id,a.site))))
 order by a.created_at desc limit greatest(1,least(coalesce(p_limit,50),200));
end $$;

create or replace function public.save_report_snapshot(p_organization_id uuid,p_report_type text,p_title text,p_site text default null,p_week_label text default null,p_filters jsonb default '{}'::jsonb,p_sections jsonb default '[]'::jsonb,p_summary jsonb default '{}'::jsonb,p_payload jsonb default '{}'::jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_site text:=nullif(upper(btrim(coalesce(p_site,''))),'');
begin
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and v_site is not null and not private.can_access_site(p_organization_id,v_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 if length(btrim(coalesce(p_title,'')))<1 then raise exception 'Report title is required'; end if;
 insert into public.report_snapshots(organization_id,report_type,title,site,week_label,filters,sections,summary,payload,created_by) values(p_organization_id,coalesce(nullif(btrim(p_report_type),''),'management_report'),btrim(p_title),v_site,nullif(btrim(coalesce(p_week_label,'')),''),coalesce(p_filters,'{}'),coalesce(p_sections,'[]'),coalesce(p_summary,'{}'),coalesce(p_payload,'{}'),(select auth.uid())) returning id into v_id;
 perform public.write_audit_event(p_organization_id,'report_generated','report_snapshot',v_id::text,'Management report snapshot generated',null,v_site,p_week_label,'{}',jsonb_build_object('report_type',p_report_type,'title',p_title,'site',v_site,'week_label',p_week_label),jsonb_build_object('sections',coalesce(p_sections,'[]')));
 return v_id;
end $$;

create or replace function public.list_report_snapshots(p_organization_id uuid,p_limit integer default 200)
returns table(id uuid,report_type text,title text,site text,week_label text,filters jsonb,sections jsonb,summary jsonb,payload jsonb,created_by uuid,created_by_name text,created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 return query select r.id,r.report_type,r.title,r.site,r.week_label,r.filters,r.sections,r.summary,r.payload,r.created_by,p.full_name,r.created_at from public.report_snapshots r left join public.profiles p on p.id=r.created_by
 where r.organization_id=p_organization_id and (private.is_platform_privileged() or r.site is null or private.can_access_site(r.organization_id,r.site))
 order by r.created_at desc limit greatest(1,least(coalesce(p_limit,200),1000));
end $$;

create or replace function public.claim_action_center_item(p_entity_type text,p_entity_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_org uuid; v_site text; v_driver uuid;
begin
 if p_entity_type='manager_task' then select organization_id,site,driver_id into v_org,v_site,v_driver from public.manager_tasks where id=p_entity_id;
 elsif p_entity_type='coaching' then select c.organization_id,d.site,c.driver_id into v_org,v_site,v_driver from public.coaching_cases c left join public.drivers d on d.id=c.driver_id where c.id=p_entity_id;
 elsif p_entity_type='incident' then select organization_id,site,driver_id into v_org,v_site,v_driver from public.operational_incidents where id=p_entity_id;
 elsif p_entity_type='workflow' then select organization_id,site,driver_id into v_org,v_site,v_driver from public.workflow_instances where id=p_entity_id;
 else raise exception 'This item type cannot be claimed'; end if;
 if v_org is null then raise exception 'Action item not found'; end if;
 if not private.is_platform_privileged() and not private.has_workspace_permission(v_org,'manage_workflows') and not private.has_workspace_permission(v_org,'manage_coaching') then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and v_driver is not null and not private.can_access_driver(v_org,v_driver) then raise exception 'Driver not accessible' using errcode='42501'; end if;
 if not private.is_platform_privileged() and v_driver is null and v_site is not null and not private.can_access_site(v_org,v_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 if p_entity_type='manager_task' then update public.manager_tasks set assigned_to=(select auth.uid()),status='in_progress',updated_at=now() where id=p_entity_id;
 elsif p_entity_type='coaching' then update public.coaching_cases set assigned_to=(select auth.uid()),status=case when status='open' then 'assigned' else status end,updated_at=now() where id=p_entity_id;
 elsif p_entity_type='incident' then update public.operational_incidents set assigned_to=(select auth.uid()),status=case when status='open' then 'investigating' else status end,updated_at=now() where id=p_entity_id;
 else update public.workflow_instances set assigned_to=(select auth.uid()),updated_at=now() where id=p_entity_id; update public.workflow_step_runs set assigned_to=(select auth.uid()),status=case when status='open' then 'in_progress' else status end,updated_at=now() where workflow_instance_id=p_entity_id and step_order=(select current_step from public.workflow_instances where id=p_entity_id); end if;
 perform public.write_audit_event(v_org,'action_claimed',p_entity_type,p_entity_id::text,'Action Center item claimed',v_driver,v_site,null,'{}',jsonb_build_object('assigned_to',(select auth.uid())),'{}');
end $$;
;

-- Source migration 20260921150114 remember_manual_mentor_identity_keys
create or replace function public.resolve_mentor_unmatched_record(p_organization_id uuid,p_record_id uuid,p_driver_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_row public.unmatched_driver_records%rowtype;
  v_driver public.drivers%rowtype;
  v_report_date date;
  v_score numeric;
  v_source_key text;
  v_mentor_key text;
  v_name text;
begin
 select * into v_row from public.unmatched_driver_records where id=p_record_id and organization_id=p_organization_id and report_type='mentor_daily';
 if not found then raise exception 'eMentor unmatched record was not found in this workspace'; end if;
 select * into v_driver from public.drivers where id=p_driver_id and organization_id=p_organization_id;
 if not found then raise exception 'Target driver was not found in this workspace'; end if;
 if not private.is_platform_privileged() and (not private.has_org_role(p_organization_id,array['owner','admin','manager']) or not private.can_access_site(p_organization_id,v_row.site) or not private.can_access_driver(p_organization_id,p_driver_id)) then raise exception 'Not authorised to resolve eMentor records' using errcode='42501'; end if;

 v_report_date:=nullif(v_row.payload->>'reportDate','')::date;
 v_score:=nullif(v_row.payload->>'score','')::numeric;
 if v_report_date is null then raise exception 'eMentor source row has no report date'; end if;

 v_mentor_key:=coalesce(
   nullif(v_row.payload->'driver'->>'mentorHash',''),
   nullif(v_row.payload->'driver'->'details'->'mentor'->>'identityKey','')
 );
 v_source_key:=coalesce(v_mentor_key,nullif(v_row.raw_trid,''),p_driver_id::text);
 v_name:=regexp_replace(btrim(coalesce(v_row.raw_name,'')),'\s+',' ','g');

 if v_name<>'' and nullif(v_row.normalized_name,'') is not null then
  insert into public.driver_aliases(organization_id,driver_id,alias_type,alias_value,alias_normalized,confidence,source)
  values(p_organization_id,p_driver_id,'name',v_name,v_row.normalized_name,1,'manual eMentor mapping')
  on conflict(organization_id,alias_type,alias_normalized) do update
    set driver_id=excluded.driver_id,alias_value=excluded.alias_value,confidence=1,source=excluded.source;
 end if;

 if v_mentor_key is not null then
  insert into public.driver_aliases(organization_id,driver_id,alias_type,alias_value,alias_normalized,confidence,source)
  values(p_organization_id,p_driver_id,'mentor_hash',v_mentor_key,v_mentor_key,1,'manual eMentor mapping')
  on conflict(organization_id,alias_type,alias_normalized) do update
    set driver_id=excluded.driver_id,alias_value=excluded.alias_value,confidence=1,source=excluded.source;
 end if;

 insert into public.mentor_daily_snapshots(organization_id,driver_id,source_import_id,source_identity_key,report_date,week_label,mentor_score,raw_data)
 values(p_organization_id,p_driver_id,v_row.source_import_id,v_source_key,v_report_date,coalesce(v_row.week_label,'Unknown'),v_score,jsonb_build_object('mentor',v_row.payload->'driver'->'details'->'mentor','source_files',coalesce(v_row.payload->'driver'->'sources','[]'::jsonb),'report_date',v_report_date,'import_mode','daily','manual_mapping',true))
 on conflict(organization_id,report_date,source_identity_key) do update
   set driver_id=excluded.driver_id,source_import_id=excluded.source_import_id,week_label=excluded.week_label,mentor_score=excluded.mentor_score,raw_data=excluded.raw_data;

 update public.unmatched_driver_records
 set status='resolved',matched_driver_id=p_driver_id,resolved_at=now()
 where id=p_record_id and organization_id=p_organization_id;

 return jsonb_build_object('record_id',p_record_id,'driver_id',p_driver_id,'report_date',v_report_date,'materialized',true);
end;
$function$;

revoke all on function public.resolve_mentor_unmatched_record(uuid,uuid,uuid) from public,anon;
grant execute on function public.resolve_mentor_unmatched_record(uuid,uuid,uuid) to authenticated;
;

-- Source migration 20260921151547 mentor_daily_persistent_visibility
alter table public.mentor_daily_snapshots
  add column if not exists is_hidden boolean not null default false;

create index if not exists mentor_daily_visible_idx
  on public.mentor_daily_snapshots (organization_id, report_date desc, is_hidden);

create or replace function public.set_mentor_daily_visibility(
  p_organization_id uuid,
  p_snapshot_id uuid,
  p_hidden boolean
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_row public.mentor_daily_snapshots%rowtype;
begin
  select * into v_row
  from public.mentor_daily_snapshots
  where id=p_snapshot_id and organization_id=p_organization_id;

  if not found then raise exception 'eMentor snapshot was not found in this workspace'; end if;

  if not private.is_platform_privileged()
     and (not private.has_org_role(p_organization_id,array['owner','admin','manager'])
          or not private.can_access_driver(p_organization_id,v_row.driver_id))
  then
    raise exception 'Not authorised to change eMentor visibility' using errcode='42501';
  end if;

  update public.mentor_daily_snapshots
  set is_hidden=p_hidden
  where id=p_snapshot_id and organization_id=p_organization_id;

  return jsonb_build_object('snapshot_id',p_snapshot_id,'hidden',p_hidden);
end;
$function$;

revoke all on function public.set_mentor_daily_visibility(uuid,uuid,boolean) from public,anon;
grant execute on function public.set_mentor_daily_visibility(uuid,uuid,boolean) to authenticated;
;

-- Source migration 20260921152208 dedupe_mentor_daily_reconciliation
alter table public.unmatched_driver_records
  add column if not exists reconciliation_key text;

update public.unmatched_driver_records
set reconciliation_key = coalesce(
  nullif(payload->'driver'->>'mentorHash',''),
  nullif(payload->'driver'->'details'->'mentor'->>'identityKey',''),
  nullif(raw_trid,''),
  nullif(normalized_name,'')
)
where report_type='mentor_daily' and reconciliation_key is null;

with ranked as (
  select id,
         row_number() over (
           partition by organization_id, report_type, (payload->>'reportDate'), reconciliation_key
           order by
             case status when 'resolved' then 4 when 'hidden' then 3 when 'transporter' then 2 else 1 end desc,
             created_at desc
         ) as rn
  from public.unmatched_driver_records
  where report_type='mentor_daily'
    and reconciliation_key is not null
    and nullif(payload->>'reportDate','') is not null
)
delete from public.unmatched_driver_records u
using ranked r
where u.id=r.id and r.rn>1;

create unique index if not exists unmatched_mentor_daily_identity_unique
on public.unmatched_driver_records (
  organization_id,
  report_type,
  (payload->>'reportDate'),
  reconciliation_key
)
where report_type='mentor_daily'
  and reconciliation_key is not null
  and nullif(payload->>'reportDate','') is not null;
;

-- Source migration 20260924194418 harden_driver_scorecard_snapshot_selection
create or replace view public.driver_scorecards as
select d.id as driver_id,d.organization_id,d.trid,d.full_name,d.site,d.status,m.period_start,m.period_end,m.week_label,m.performance,m.dcr,m.pod,m.iadc,m.cc,m.fico,m.ementor,m.mentor_score,m.psb,m.reattempts,m.concessions,m.lor,m.delivered,m.dnr_dpmo,m.dsc_dpmo,m.ce_dpmo,m.cdf_dpmo,m.scorecard_score,m.tier,m.risk,m.issue,m.data_confidence,m.raw_data,m.created_at as metrics_created_at
from public.drivers d
left join lateral (
 select dm.* from public.driver_metrics dm
 where dm.driver_id=d.id and dm.organization_id=d.organization_id
   and coalesce(dm.raw_data->>'metric_granularity','weekly')<>'daily'
   and (dm.site is null or d.site is null or upper(btrim(dm.site))=upper(btrim(d.site)))
 order by dm.period_end desc nulls last,
   case when d.site is not null and upper(btrim(dm.site))=upper(btrim(d.site)) then 0 else 1 end,
   ((dm.performance is not null)::int+(dm.dcr is not null)::int+(dm.pod is not null)::int+(dm.iadc is not null)::int+(dm.cc is not null)::int+(coalesce(dm.mentor_score,dm.ementor,dm.fico) is not null)::int+(dm.psb is not null)::int+(dm.reattempts is not null)::int+(dm.concessions is not null)::int+(dm.lor is not null)::int) desc,
   dm.created_at desc
 limit 1
) m on true;
;

-- Source migration 20260925111723 mentor_alias_map_site_rpc
create or replace function public.get_mentor_alias_map(p_organization_id uuid,p_site text)
returns table(alias_value text,driver_id uuid,trid text,full_name text,site text)
language sql
security definer
set search_path=public,private
as $$
 select da.alias_value,d.id,d.trid,d.full_name,d.site
 from public.driver_aliases da join public.drivers d on d.id=da.driver_id and d.organization_id=da.organization_id
 where da.organization_id=p_organization_id and da.alias_type='mentor_hash'
 and upper(coalesce(d.site,''))=upper(coalesce(p_site,''))
 and private.can_access_site(p_organization_id,d.site)
$$;
revoke all on function public.get_mentor_alias_map(uuid,text) from public;
grant execute on function public.get_mentor_alias_map(uuid,text) to authenticated;
;

-- Source migration 20260928065643 daily_dispatch_mentor_reconciliation
-- Persist the daily dispatch roster so eMentor can identify scheduled drivers with no recorded trip.

create table if not exists public.daily_dispatch_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text not null,
  dispatch_date date not null,
  route_code text not null,
  driver_id uuid null references public.drivers(id) on delete set null,
  trid text null,
  driver_name text not null,
  assignment_key text not null,
  source_route_file text null,
  source_wave_file text null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_dispatch_site_not_blank check (btrim(site) <> ''),
  constraint daily_dispatch_route_not_blank check (btrim(route_code) <> ''),
  constraint daily_dispatch_name_not_blank check (btrim(driver_name) <> ''),
  constraint daily_dispatch_key_not_blank check (btrim(assignment_key) <> '')
);

create unique index if not exists daily_dispatch_assignment_unique
  on public.daily_dispatch_assignments(
    organization_id,
    site,
    dispatch_date,
    route_code,
    assignment_key
  );

create index if not exists daily_dispatch_lookup_idx
  on public.daily_dispatch_assignments(
    organization_id,
    site,
    dispatch_date desc
  );

create index if not exists daily_dispatch_driver_idx
  on public.daily_dispatch_assignments(
    organization_id,
    driver_id,
    dispatch_date desc
  )
  where driver_id is not null;

alter table public.daily_dispatch_assignments enable row level security;

revoke insert, update, delete on public.daily_dispatch_assignments from authenticated;
grant select on public.daily_dispatch_assignments to authenticated;

drop policy if exists daily_dispatch_assignments_select on public.daily_dispatch_assignments;
create policy daily_dispatch_assignments_select
on public.daily_dispatch_assignments
for select
to authenticated
using (
  (
    private.has_workspace_permission(organization_id,'view_site_operations')
    or private.has_workspace_permission(organization_id,'view_driver_data')
    or private.is_platform_privileged()
  )
  and (
    private.is_platform_privileged()
    or private.can_access_site(organization_id,site)
  )
);

create or replace function public.replace_daily_dispatch_assignments(
  p_organization_id uuid,
  p_site text,
  p_dispatch_date date,
  p_assignments jsonb,
  p_source_route_file text default null,
  p_source_wave_file text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_site text := nullif(upper(btrim(coalesce(p_site,''))),'');
  v_item jsonb;
  v_route text;
  v_trid text;
  v_name text;
  v_key text;
  v_raw_driver_id text;
  v_driver_id uuid;
  v_count integer := 0;
  v_canonical_trid text;
  v_canonical_name text;
begin
  if p_organization_id is null then
    raise exception 'Workspace is required';
  end if;
  if v_site is null then
    raise exception 'Activity Site is required';
  end if;
  if p_dispatch_date is null then
    raise exception 'Dispatch date is required';
  end if;
  if jsonb_typeof(coalesce(p_assignments,'[]'::jsonb)) <> 'array' then
    raise exception 'Dispatch assignments must be a JSON array';
  end if;

  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id,array['owner','admin','manager','dispatcher'])
  then
    raise exception 'Not authorised to save Daily Dispatch' using errcode='42501';
  end if;

  if not private.is_platform_privileged()
     and not private.can_access_site(p_organization_id,v_site)
  then
    raise exception 'Site not accessible' using errcode='42501';
  end if;

  delete from public.daily_dispatch_assignments
  where organization_id=p_organization_id
    and site=v_site
    and dispatch_date=p_dispatch_date;

  for v_item in
    select value from jsonb_array_elements(coalesce(p_assignments,'[]'::jsonb))
  loop
    v_route := nullif(upper(btrim(coalesce(v_item->>'route_code',''))),'');
    v_trid := nullif(upper(btrim(coalesce(v_item->>'trid',''))),'');
    v_name := nullif(btrim(coalesce(v_item->>'driver_name','')),'');
    v_key := nullif(btrim(coalesce(v_item->>'assignment_key','')),'');
    v_raw_driver_id := nullif(btrim(coalesce(v_item->>'driver_id','')),'');
    v_driver_id := null;
    v_canonical_trid := null;
    v_canonical_name := null;

    if v_route is null then
      continue;
    end if;

    if v_raw_driver_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      select d.id,d.trid,d.full_name
      into v_driver_id,v_canonical_trid,v_canonical_name
      from public.drivers d
      where d.organization_id=p_organization_id
        and d.id=v_raw_driver_id::uuid
      limit 1;
    end if;

    if v_driver_id is null and v_trid is not null then
      select d.id,d.trid,d.full_name
      into v_driver_id,v_canonical_trid,v_canonical_name
      from public.drivers d
      where d.organization_id=p_organization_id
        and upper(coalesce(d.trid,''))=v_trid
      order by case when d.status='active' then 0 else 1 end,d.created_at desc
      limit 1;
    end if;

    if v_driver_id is not null then
      v_trid := coalesce(nullif(upper(btrim(coalesce(v_canonical_trid,''))),''),v_trid);
      v_name := coalesce(nullif(btrim(coalesce(v_canonical_name,'')),''),v_name,v_trid);
    end if;

    if v_name is null then
      v_name := v_trid;
    end if;

    if v_name is null or upper(v_name) in ('UNASSIGNED','DRIVER NOT FOUND','UNRESOLVED IDENTITY') then
      continue;
    end if;

    v_key := coalesce(
      v_key,
      v_driver_id::text,
      v_trid,
      lower(regexp_replace(v_name,'[^[:alnum:]]+','','g'))
    );

    if v_key is null or btrim(v_key)='' then
      continue;
    end if;

    insert into public.daily_dispatch_assignments(
      organization_id,
      site,
      dispatch_date,
      route_code,
      driver_id,
      trid,
      driver_name,
      assignment_key,
      source_route_file,
      source_wave_file,
      created_by,
      updated_at
    ) values (
      p_organization_id,
      v_site,
      p_dispatch_date,
      v_route,
      v_driver_id,
      v_trid,
      v_name,
      v_key,
      nullif(btrim(coalesce(p_source_route_file,'')),''),
      nullif(btrim(coalesce(p_source_wave_file,'')),''),
      (select auth.uid()),
      now()
    )
    on conflict (organization_id,site,dispatch_date,route_code,assignment_key)
    do update set
      driver_id=excluded.driver_id,
      trid=excluded.trid,
      driver_name=excluded.driver_name,
      source_route_file=excluded.source_route_file,
      source_wave_file=excluded.source_wave_file,
      updated_at=now();

    v_count := v_count + 1;
  end loop;

  perform public.write_audit_event(
    p_organization_id,
    'daily_dispatch_saved',
    'daily_dispatch',
    concat(v_site,':',p_dispatch_date::text),
    'Daily Dispatch roster saved',
    null,
    v_site,
    null,
    '{}'::jsonb,
    jsonb_build_object(
      'dispatch_date',p_dispatch_date,
      'assignments',v_count,
      'source_route_file',p_source_route_file,
      'source_wave_file',p_source_wave_file
    ),
    '{}'::jsonb
  );

  return jsonb_build_object(
    'site',v_site,
    'dispatch_date',p_dispatch_date,
    'saved',v_count
  );
end;
$function$;

revoke all on function public.replace_daily_dispatch_assignments(uuid,text,date,jsonb,text,text) from public,anon;
grant execute on function public.replace_daily_dispatch_assignments(uuid,text,date,jsonb,text,text) to authenticated;
;

-- Source migration 20260928070837 remove_daily_dispatch_mentor_reconciliation
-- eMentor No Trip Recorder is sourced from eMentor trip evidence only.
-- Remove the temporary Daily Dispatch reconciliation objects.

drop function if exists public.replace_daily_dispatch_assignments(uuid,text,date,jsonb,text,text);
drop table if exists public.daily_dispatch_assignments;
;