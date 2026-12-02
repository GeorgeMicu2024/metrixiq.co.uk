-- Source migration 20261201222525 platform_monitor_v2_presence_activity_trial
-- Platform Monitor V2: guarded presence, session history, imports and trial extensions.
-- Presence is stored outside the exposed public schema. Only guarded RPCs are accessible to authenticated callers.
create schema if not exists private;
create table if not exists private.platform_presence (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid null,
  session_started_at timestamptz not null default now(),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists platform_presence_user_recent_idx on private.platform_presence(user_id,last_seen_at desc);
create index if not exists platform_presence_recent_idx on private.platform_presence(last_seen_at desc);
alter table private.platform_presence enable row level security;
revoke all on private.platform_presence from public, anon, authenticated;
create or replace function public.touch_platform_presence(p_organization_id uuid default null)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
 v_user uuid := (select auth.uid());
 v_session uuid;
 v_started timestamptz;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 v_session := nullif(auth.jwt()->>'session_id','')::uuid;
 if v_session is null then return false; end if;
 if p_organization_id is not null and not exists (
    select 1 from public.organization_members m where m.organization_id=p_organization_id and m.user_id=v_user
 ) and not exists (select 1 from public.platform_admins a where a.user_id=v_user) then
   raise exception 'Workspace access denied' using errcode='42501';
 end if;
 select s.created_at into v_started from auth.sessions s where s.id=v_session and s.user_id=v_user;
 if v_started is null then return false; end if;
 insert into private.platform_presence(session_id,user_id,organization_id,session_started_at,first_seen_at,last_seen_at)
 values(v_session,v_user,p_organization_id,v_started,now(),now())
 on conflict(session_id) do update
 set last_seen_at=now(), organization_id=excluded.organization_id
 where private.platform_presence.user_id=excluded.user_id;
 return true;
end;
$$;
revoke all on function public.touch_platform_presence(uuid) from public, anon;
grant execute on function public.touch_platform_presence(uuid) to authenticated;

create or replace function public.admin_monitor_snapshot()
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
 if auth.uid() is null or not exists (select 1 from public.platform_admins a where a.user_id=auth.uid()) then
   raise exception 'Not authorised' using errcode='42501';
 end if;
 return jsonb_build_object(
  'generated_at',now(),
  'metrics', (select jsonb_build_object(
    'registered_users',(select count(*) from public.profiles),
    'workspaces',(select count(*) from public.organizations),
    'online_now',(select count(distinct user_id) from private.platform_presence where last_seen_at >= now()-interval '2 minutes'),
    'active_trials',(select count(*) from public.organizations where subscription_status='trialing' and trial_ends_at>now() and suspended_at is null),
    'stripe_paid',(select count(*) from public.organizations where subscription_status='active' and stripe_subscription_id is not null and suspended_at is null),
    'manual_active',(select count(*) from public.organizations where subscription_status='active' and stripe_subscription_id is null and suspended_at is null),
    'suspended',(select count(*) from public.organizations where suspended_at is not null)
  )),
  'online', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select p.id as user_id,p.email,p.full_name,max(s.last_seen_at) as last_seen_at,
       count(distinct s.session_id) as sessions
     from private.platform_presence s join public.profiles p on p.id=s.user_id
     where s.last_seen_at>=now()-interval '2 minutes'
     group by p.id,p.email,p.full_name order by max(s.last_seen_at) desc limit 40
  ) t),
  'logins', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select s.session_id,s.user_id,p.email,p.full_name,
       o.name as workspace_name,s.session_started_at,s.first_seen_at,s.last_seen_at
     from private.platform_presence s
     join public.profiles p on p.id=s.user_id
     left join public.organizations o on o.id=s.organization_id
     order by s.session_started_at desc limit 50
  ) t),
  'registrations', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select p.id as user_id,p.email,p.full_name,p.created_at
     from public.profiles p order by p.created_at desc limit 30
  ) t),
  'uploads', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select i.id,i.file_name,i.file_type,i.detected_report_type,i.file_size_bytes,
       i.status,i.site,i.created_at,i.completed_at,
       o.name as workspace_name,p.email as uploaded_by_email,p.full_name as uploaded_by_name
     from public.imports i
     left join public.organizations o on o.id=i.organization_id
     left join public.profiles p on p.id=i.uploaded_by
     order by i.created_at desc limit 30
  ) t)
 );
end;
$$;
revoke all on function public.admin_monitor_snapshot() from public, anon;
grant execute on function public.admin_monitor_snapshot() to authenticated;

create or replace function public.admin_extend_workspace_trial(p_organization_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
 v_org public.organizations%rowtype;
 v_end timestamptz;
begin
 if auth.uid() is null or not exists (select 1 from public.platform_admins a where a.user_id=auth.uid()) then
    raise exception 'Not authorised' using errcode='42501';
 end if;
 select * into v_org from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Workspace not found'; end if;
 if v_org.suspended_at is not null then raise exception 'Restore the workspace before extending its trial'; end if;
 if coalesce(v_org.subscription_status,'free') not in ('free','trialing') or v_org.stripe_subscription_id is not null then
    raise exception 'Only free or trial workspaces without paid billing can receive a trial extension';
 end if;
 v_end := greatest(now(),coalesce(v_org.trial_ends_at,now())) + interval '7 days';
 update public.organizations
 set plan='full',subscription_status='trialing',trial_started_at=coalesce(trial_started_at,now()),
   trial_ends_at=v_end,onboarding_completed=true,plan_chosen_at=coalesce(plan_chosen_at,now()),
   billing_updated_at=now(),updated_at=now()
 where id=p_organization_id;
 return v_end;
end;
$$;
revoke all on function public.admin_extend_workspace_trial(uuid) from public, anon;
grant execute on function public.admin_extend_workspace_trial(uuid) to authenticated;
;

-- Source migration 20261201223746 driver_metrics_set_based_rls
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
;

-- Source migration 20261201224222 notification_feed_set_based_access
-- Preserve the existing RPC response, authorization and sorting contract.
-- Compute organization scope once and reuse the authorized driver-key set.
create or replace function public.list_notification_events(p_organization_id uuid, p_status text default null, p_limit integer default 200)
returns table(id uuid, driver_id uuid, driver_name text, trid text, site text, category text, severity text, title text, message text, status text, source_type text, source_id text, action_target text, metadata jsonb, created_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = ''
as $function$
declare
  v_privileged boolean := private.is_platform_privileged();
  v_all_sites boolean := false;
  v_site_scope text[] := '{}'::text[];
begin
  if not public.is_workspace_member(p_organization_id) and not v_privileged then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  select (m.role in ('owner','admin') or cardinality(coalesce(m.site_scope,'{}'::text[]))=0),
         coalesce(m.site_scope,'{}'::text[])
    into v_all_sites,v_site_scope
    from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=(select auth.uid());
  return query
  select ne.id,ne.driver_id,dr.full_name,dr.trid,coalesce(ne.site,dr.site)::text,ne.category,ne.severity,ne.title,ne.message,ne.status,ne.source_type,ne.source_id,ne.action_target,ne.metadata,ne.created_at,ne.updated_at
  from public.notification_events ne
  left join public.drivers dr on dr.id=ne.driver_id
  where ne.organization_id=p_organization_id
    and (p_status is null or ne.status=p_status)
    and (ne.driver_id is null or v_privileged or (ne.organization_id,ne.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
    and (ne.site is null or v_privileged or coalesce(v_all_sites,false) or upper(btrim(ne.site))=any(coalesce(v_site_scope,'{}'::text[])))
  order by ne.created_at desc,case ne.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 when 'low' then 4 else 5 end
  limit greatest(1,least(coalesce(p_limit,200),1000));
end
$function$;
revoke all on function public.list_notification_events(uuid,text,integer) from public,anon;
grant execute on function public.list_notification_events(uuid,text,integer) to authenticated;
;

-- Source migration 20261201224537 notification_generator_set_based_access
-- Preserve all nine existing notification generators and conflict updates.
-- Resolve privilege and membership scope once, use set-based driver keys.
-- Do not alter ranking, scoring, timestamps or notification state.
CREATE OR REPLACE FUNCTION public.refresh_notification_events(p_organization_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_count integer:=0;
  v_privileged boolean := private.is_platform_privileged();
  v_all_sites boolean := false;
  v_site_scope text[] := '{}'::text[];
begin
  if not private.has_workspace_permission(p_organization_id,'manage_workflows')
     and not v_privileged then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  select (m.role in ('owner','admin') or cardinality(coalesce(m.site_scope,'{}'::text[]))=0),
         coalesce(m.site_scope,'{}'::text[])
    into v_all_sites,v_site_scope
    from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=(select auth.uid());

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
    and a.created_at>=now()-interval '7 days'
    and (v_privileged or a.driver_id is null or (a.organization_id,a.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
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
    and (v_privileged or (c.organization_id,c.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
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
    and (v_privileged or u.site is null or (coalesce(v_all_sites,false) or (u.site is not null and upper(btrim(u.site))=any(coalesce(v_site_scope,'{}'::text[])))))
  group by u.organization_id,u.site
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.trid,d.site as driver_site,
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
  select organization_id,driver_id,coalesce(site,driver_site),'scorecard',
         case when point_score<50 then 'critical' else 'high' end,
         case when point_score<50 then 'Poor driver scorecard' else 'Fair driver scorecard' end,
         full_name||' has Total Score '||round(point_score)::text||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'tier:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('score',point_score,'week_label',week_label),now()
  from latest
  where point_score<70
    and (v_privileged or (organization_id,driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
  on conflict (organization_id,dedupe_key) do update
    set title=excluded.title,message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.trid,d.site as driver_site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn
    from public.driver_metrics dm
    join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,coalesce(site,driver_site),'fico',
         case when coalesce(mentor_score,ementor,fico)<780 then 'critical'
              when coalesce(mentor_score,ementor,fico)<800 then 'high' else 'medium' end,
         'FICO below 815',
         full_name||' is at '||round(coalesce(mentor_score,ementor,fico))::text||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'fico:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('actual',coalesce(mentor_score,ementor,fico),'target',815,'week_label',week_label),now()
  from ranked where rn=1 and coalesce(mentor_score,ementor,fico)<815
    and (v_privileged or (organization_id,driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.site as driver_site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn
    from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  )
  insert into public.notification_events(
    organization_id,driver_id,site,category,severity,title,message,status,
    source_type,source_id,dedupe_key,action_target,metadata,updated_at
  )
  select organization_id,driver_id,coalesce(site,driver_site),'concessions',
         case when concessions>=5 then 'critical' when concessions>=3 then 'high' else 'medium' end,
         'Concessions require review',
         full_name||' has '||round(concessions)::text||' concession'||case when concessions=1 then '' else 's' end||' in '||week_label||'.',
         'unread','driver_metric',driver_id::text,'concessions:'||driver_id::text||':'||coalesce(week_label,'current'),'coaching',
         jsonb_build_object('actual',concessions,'week_label',week_label),now()
  from ranked where rn=1 and concessions>0
    and (v_privileged or (organization_id,driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  with ranked as (
    select dm.*,d.full_name,d.site as driver_site,
           row_number() over(partition by dm.driver_id order by dm.period_end desc nulls last,dm.created_at desc) as rn,
           private.driver_point_score(
             coalesce(dm.mentor_score,dm.ementor,dm.fico),dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,
             dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
           ) as point_score
    from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
    where dm.organization_id=p_organization_id
  ), paired as (
    select a.organization_id,a.driver_id,a.full_name,coalesce(a.site,a.driver_site) as site,a.week_label as current_week,a.point_score as current_score,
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
    and (v_privileged or (organization_id,driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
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
    and (v_privileged or (coalesce(v_all_sites,false) or (site is not null and upper(btrim(site))=any(coalesce(v_site_scope,'{}'::text[])))))
  on conflict (organization_id,dedupe_key) do update
    set message=excluded.message,severity=excluded.severity,metadata=excluded.metadata,updated_at=now();

  return v_count;
end;
$function$;
revoke all on function public.refresh_notification_events(uuid) from public, anon;
grant execute on function public.refresh_notification_events(uuid) to authenticated;
;

-- Source migration 20261201225252 app_performance_monitor
-- Anonymous-in-aggregate operational timing; only authenticated sessions can submit.
create table if not exists private.app_perf_daily (
  day date not null, metric text not null, module text not null, device text not null,
  samples bigint not null default 0, total_ms bigint not null default 0,
  max_ms integer not null default 0, slow_samples bigint not null default 0,
  primary key(day,metric,module,device)
);
create table if not exists private.app_perf_rate (
  day date not null, user_id uuid not null references auth.users(id) on delete cascade,
  samples integer not null default 0, primary key(day,user_id)
);
alter table private.app_perf_daily enable row level security;
alter table private.app_perf_rate enable row level security;
revoke all on private.app_perf_daily, private.app_perf_rate from public, anon, authenticated;

create or replace function public.record_app_performance(p_samples jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_day date := (now() at time zone 'UTC')::date;
  v_count integer;
  v_used integer;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if jsonb_typeof(p_samples) is distinct from 'array' then return 0; end if;
  v_count := jsonb_array_length(p_samples);
  if v_count < 1 or v_count > 20 or octet_length(p_samples::text)>12000 then return 0; end if;
  -- Fixed daily budget per user, independent of the number of tabs.
  insert into private.app_perf_rate(day,user_id,samples) values(v_day,v_user,v_count)
  on conflict(day,user_id) do update set samples=private.app_perf_rate.samples+excluded.samples
  where private.app_perf_rate.samples+excluded.samples<=1000
  returning samples into v_used;
  if v_used is null then return 0; end if;
  with accepted as (
    select x->>'metric' as metric, x->>'module' as module, x->>'device' as device,
      case when jsonb_typeof(x->'ms')='number' then least(300000,greatest(0,round((x->>'ms')::numeric)))::integer end as ms
    from jsonb_array_elements(p_samples) x
    where x->>'metric' in ('workspace_open','workspace_switch','scorecards_ready','history_ready','navigation_shell','import_save','password_signin')
      and x->>'device' in ('mobile','desktop')
      and x->>'module' in ('app','dashboard','daily-dispatch','check-lor','ndnr','check-mentor','site-scorecards','driver-scorecards','performance','intelligence','iadc','pod','dls4-pod-yesterday','dcr-yesterday','dcr','cc','cdf','mentor','concessions','daily-concessions','command-center','manager-chat','notifications','driver-master','drivers','team','ai-lab','simulator','management-views','reports','imports','data-quality','audit','integrations','reliability','developer-platform','portfolio','enterprise-settings','billing','settings','admin','driver-profile','manager-control','automation','mobile-manager','site-operations','evidence','coaching','other')
  )
  insert into private.app_perf_daily(day,metric,module,device,samples,total_ms,max_ms,slow_samples)
  select v_day,metric,module,device,count(*),sum(ms),max(ms),count(*) filter(where ms>=3000)
  from accepted where ms is not null group by metric,module,device
  on conflict(day,metric,module,device) do update set
    samples=private.app_perf_daily.samples+excluded.samples,
    total_ms=private.app_perf_daily.total_ms+excluded.total_ms,
    max_ms=greatest(private.app_perf_daily.max_ms,excluded.max_ms),
    slow_samples=private.app_perf_daily.slow_samples+excluded.slow_samples;
  delete from private.app_perf_rate where day<v_day-1;
  delete from private.app_perf_daily where day<v_day-29;
  return v_count;
end;
$$;
revoke all on function public.record_app_performance(jsonb) from public,anon;
grant execute on function public.record_app_performance(jsonb) to authenticated;

create or replace function public.admin_app_performance()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.platform_admins where user_id=auth.uid()) then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return jsonb_build_object('days',7,'rows',coalesce((
    select jsonb_agg(to_jsonb(t) order by t.avg_ms desc) from (
      select metric,module,device,sum(samples) as samples,
        round(sum(total_ms)::numeric/nullif(sum(samples),0)) as avg_ms,max(max_ms) as max_ms,
        sum(slow_samples) as slow_samples
      from private.app_perf_daily where day >= (now() at time zone 'UTC')::date-6
      group by metric,module,device
    ) t
  ),'[]'::jsonb));
end;
$$;
revoke all on function public.admin_app_performance() from public,anon;
grant execute on function public.admin_app_performance() to authenticated;
;

-- Source migration 20261201225747 command_center_set_based_access
-- Preserve all summary calculations, filters and site guards. Reuse authorized driver keys.
CREATE OR REPLACE FUNCTION public.get_command_center_summary(p_organization_id uuid, p_site text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_privileged boolean := private.is_platform_privileged(); v_period_label text; v_period_key date; v_result jsonb; v_site text := nullif(upper(btrim(p_site)),'');
begin
 if not v_privileged and not public.is_workspace_member(p_organization_id) then raise exception 'Not authorized to view command centre for this workspace' using errcode='42501'; end if;
 if v_site is not null and not v_privileged and not private.can_access_site(p_organization_id,v_site) then raise exception 'Not authorized for requested site' using errcode='42501'; end if;
 select coalesce(nullif(btrim(dm.week_label),''),to_char(coalesce(dm.period_end,dm.period_start,dm.created_at::date),'YYYY-MM-DD')),coalesce(dm.period_end,dm.period_start,dm.created_at::date)
 into v_period_label,v_period_key from public.driver_metrics dm left join public.drivers d on d.id=dm.driver_id
 where dm.organization_id=p_organization_id and dm.driver_id is not null
 and (v_site is null or coalesce(dm.site,d.site)=v_site)
 and (v_privileged or (p_organization_id,dm.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
 order by coalesce(dm.period_end,dm.period_start,dm.created_at::date) desc,dm.created_at desc limit 1;
 with current_alerts as (
  select a.* from public.performance_alerts a left join public.drivers ad on ad.id=a.driver_id
  where a.organization_id=p_organization_id and a.period_label=v_period_label and a.status in ('open','acknowledged')
  and (v_site is null or coalesce(a.site,ad.site)=v_site)
  and (v_privileged or case when a.driver_id is not null then (p_organization_id,a.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k) else private.can_access_site(p_organization_id,a.site) end)
 ), alert_counts as (
  select count(*) total,count(*) filter(where severity='critical') critical,count(*) filter(where severity='high') high,count(*) filter(where severity='medium') medium,
  count(*) filter(where alert_type='iadc_below_target') iadc,count(*) filter(where alert_type='fico_below_target') fico,count(*) filter(where alert_type='dcr_drop') dcr_drop,
  count(*) filter(where alert_type='repeat_concessions') repeat_concessions,count(*) filter(where alert_type='performance_deterioration') deteriorating from current_alerts
 ), coaching as (
  select count(*) filter(where c.status<>'closed') open_cases,count(*) filter(where c.status<>'closed' and c.due_at is not null and c.due_at<now()) overdue_cases,count(*) filter(where c.status='closed') closed_cases
  from public.coaching_cases c join public.drivers cd on cd.id=c.driver_id
  where c.organization_id=p_organization_id and (v_site is null or cd.site=v_site)
  and (v_privileged or (p_organization_id,c.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
 ), priorities as (
  select coalesce(jsonb_agg(x order by x.rank_score desc,x.driver_name asc),'[]'::jsonb) rows from (
   select d.id driver_id,d.full_name driver_name,d.trid,coalesce(a.site,d.site) site,count(*) alert_count,
   count(*) filter(where a.severity='critical') critical_count,count(*) filter(where a.severity='high') high_count,count(*) filter(where a.severity='medium') medium_count,
   sum(case a.severity when 'critical' then 100 when 'high' then 40 when 'medium' then 15 else 5 end) rank_score,
   jsonb_agg(jsonb_build_object('id',a.id,'type',a.alert_type,'metric',a.metric,'severity',a.severity,'title',a.title,'actual_value',a.actual_value,'threshold',a.threshold,'status',a.status)
    order by case a.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,a.created_at desc) alerts
   from current_alerts a join public.drivers d on d.id=a.driver_id group by d.id,d.full_name,d.trid,coalesce(a.site,d.site) order by rank_score desc,d.full_name asc limit 12
  ) x
 )
 select jsonb_build_object('period_label',v_period_label,'period_key',v_period_key,'site',v_site,
 'alerts',jsonb_build_object('total',ac.total,'critical',ac.critical,'high',ac.high,'medium',ac.medium,'iadc',ac.iadc,'fico',ac.fico,'dcr_drop',ac.dcr_drop,'repeat_concessions',ac.repeat_concessions,'deteriorating',ac.deteriorating),
 'coaching',jsonb_build_object('open',c.open_cases,'overdue',c.overdue_cases,'closed',c.closed_cases),'priority_drivers',p.rows,'generated_at',now())
 into v_result from alert_counts ac cross join coaching c cross join priorities p;
 return coalesce(v_result,jsonb_build_object('period_label',v_period_label,'period_key',v_period_key,'site',v_site,'alerts',jsonb_build_object('total',0,'critical',0,'high',0,'medium',0,'iadc',0,'fico',0,'dcr_drop',0,'repeat_concessions',0,'deteriorating',0),'coaching',jsonb_build_object('open',0,'overdue',0,'closed',0),'priority_drivers','[]'::jsonb,'generated_at',now()));
end $function$;
revoke all on function public.get_command_center_summary(uuid,text) from public,anon;
grant execute on function public.get_command_center_summary(uuid,text) to authenticated;
;

-- Source migration 20261201231154 dashboard_history_summary
-- Aggregate the dashboard's existing fleet history under caller RLS.
-- If any visible legacy site card lacks a source metric, the client retains its
-- existing detailed-row fallback (including its median and null semantics).
create or replace function public.get_dashboard_history(p_organization_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
with driver_sites as materialized (
  select id,site from public.drivers where organization_id=p_organization_id
), base as materialized (
  select dm.id,dm.period_start,dm.period_end,dm.week_label,
    dm.performance,dm.dcr,dm.pod,dm.iadc,dm.cc,coalesce(dm.mentor_score,dm.ementor,dm.fico) mentor,
    dm.psb,dm.reattempts,dm.concessions,dm.lor,
    upper(btrim(dm.site)) site1,upper(btrim(d.site)) site2,
    upper(btrim(dm.raw_data->>'activity_site')) site3,
    upper(btrim(dm.raw_data->'mentor'->>'station')) site4
  from public.driver_metrics dm left join driver_sites d on d.id=dm.driver_id
  where dm.organization_id=p_organization_id
), normalized as (
  select *,coalesce(nullif(week_label,''),period_end::text,period_start::text,'Unknown') period_key,
    coalesce(period_end::text,period_start::text,nullif(week_label,''),'') sort_value,
    coalesce(case when site1 ~ '^[A-Z]{2,5}[0-9]{1,3}$' then site1 end,
             case when site2 ~ '^[A-Z]{2,5}[0-9]{1,3}$' then site2 end,
             case when site3 ~ '^[A-Z]{2,5}[0-9]{1,3}$' then site3 end,
             case when site4 ~ '^[A-Z]{2,5}[0-9]{1,3}$' then site4 end) resolved_site
  from base
), scoped as (
  select n.*,s.scope from normalized n
  cross join lateral (values ('all'),(n.resolved_site)) s(scope)
  where s.scope is not null
), aggregates as (
  select scope,period_key,
    (array_agg(period_start order by period_end asc nulls last,id))[1] first_start,
    (array_agg(period_end order by period_end asc nulls last,id))[1] first_end,
    (array_agg(id order by period_end asc nulls last,id))[1] first_id,
    coalesce((array_agg(nullif(sort_value,'') order by period_end asc nulls last,id) filter(where sort_value<>''))[1],'') sort_value,
    count(*) driver_count,avg(performance) performance,avg(dcr) dcr,avg(pod) pod,avg(iadc) iadc,
    avg(cc) cc,avg(mentor) mentor,avg(psb) psb,avg(reattempts) reattempts,avg(concessions) concessions,avg(lor) lor
  from scoped group by scope,period_key
), per_scope as (
  select scope,jsonb_agg(jsonb_build_object(
    'key',period_key,'weekLabel',period_key,'periodStart',first_start,'periodEnd',first_end,
    'sortValue',sort_value,'driverCount',driver_count,'performance',performance,'dcr',dcr,
    'pod',pod,'iadc',iadc,'cc',cc,'mentor',mentor,'psb',psb,'reattempts',reattempts,
    'concessions',concessions,'lor',lor
  ) order by first_end asc nulls last,first_id) periods
  from aggregates group by scope
), evidence as (
  select distinct s.site from base b
  cross join lateral (values(b.site1),(b.site2),(b.site3),(b.site4)) s(site)
  where s.site ~ '^[A-Z]{2,5}[0-9]{1,3}$'
)
select jsonb_build_object(
  'historyBySite',coalesce((select jsonb_object_agg(scope,periods) from per_scope),'{}'::jsonb),
  'evidenceSites',coalesce((select jsonb_agg(site order by site) from evidence),'[]'::jsonb),
  'requiresDetail',exists(select 1 from public.site_scorecards
    where organization_id=p_organization_id
      and not (coalesce(metrics,'{}'::jsonb) ?& array['dcr','dsc_dpmo','lor','cc']))
);
$$;
revoke all on function public.get_dashboard_history(uuid) from public,anon;
grant execute on function public.get_dashboard_history(uuid) to authenticated;
;

-- Source migration 20261201231624 driver_directory_set_based_access
-- Retain the original name and site update rules, ranking, and role gate.
-- Evaluate the caller's permitted driver keys as a set rather than per row.
CREATE OR REPLACE FUNCTION public.sync_driver_directory(p_organization_id uuid)
 RETURNS TABLE(updated_names integer, updated_sites integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_privileged boolean := private.is_platform_privileged();
  v_names integer := 0;
  v_sites integer := 0;
  v_single_site text;
begin
  if not v_privileged
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorized' using errcode='42501';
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
      and (
        v_privileged
        or (p_organization_id, a.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k)
      )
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
     and (
       v_privileged
       or (p_organization_id, d.id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k)
     )
     and (
       d.full_name is null
       or btrim(d.full_name)=''
       or lower(d.full_name) like 'unresolved%'
       or upper(d.full_name)=upper(d.trid)
     );
  get diagnostics v_names = row_count;

  select case when count(distinct d.site)=1 then min(d.site) else null end
    into v_single_site
  from public.drivers d
  where d.organization_id=p_organization_id
    and d.site is not null
    and btrim(d.site)<>''
    and (
      v_privileged
      or (p_organization_id, d.id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k)
    );

  if v_single_site is not null then
    update public.drivers d
       set site=v_single_site,
           updated_at=now()
     where d.organization_id=p_organization_id
       and (d.site is null or btrim(d.site)='')
       and (
         v_privileged
         or (p_organization_id, d.id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k)
       );
    get diagnostics v_sites = row_count;
  end if;

  return query select v_names, v_sites;
end;
$function$;
revoke all on function public.sync_driver_directory(uuid) from public,anon;
grant execute on function public.sync_driver_directory(uuid) to authenticated;
;

-- Source migration 20261201231738 performance_alerts_narrow_scope
-- Preserve existing alert generation and service-role behavior. Avoid copying raw metric JSON into the repeated scoped CTE.
CREATE OR REPLACE FUNCTION public.refresh_performance_alerts(p_organization_id uuid, p_site text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid := (select auth.uid()); v_privileged boolean := private.is_platform_privileged(); r record; v_total integer:=0; v_site text:=nullif(upper(btrim(p_site)),'');
begin
 if v_user is not null and not v_privileged and not public.can_manage_workspace(p_organization_id) then raise exception 'Not authorized to refresh alerts for this workspace' using errcode='42501'; end if;
 if v_site is not null and v_user is not null and not v_privileged and not private.can_access_site(p_organization_id,v_site) then raise exception 'Not authorized for requested site' using errcode='42501'; end if;
 for r in
  with scoped as (
   select dm.id,dm.organization_id,dm.driver_id,dm.period_end,dm.period_start,dm.created_at,dm.iadc,dm.fico,dm.dcr,dm.concessions,dm.performance,dm.scorecard_score,coalesce(dm.site,d.site) activity_site from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
   where dm.organization_id=p_organization_id and dm.driver_id is not null and (v_site is null or coalesce(dm.site,d.site)=v_site)
  ), latest_period as (
   select driver_id,activity_site,max(coalesce(period_end,period_start,created_at::date)) period_key from scoped group by driver_id,activity_site
  )
  select dm.id from scoped dm join latest_period lp on lp.driver_id=dm.driver_id and lp.activity_site is not distinct from dm.activity_site and lp.period_key=coalesce(dm.period_end,dm.period_start,dm.created_at::date)
  where (v_privileged or v_user is null or (dm.organization_id,dm.driver_id) in (select k.organization_id,k.driver_id from private.accessible_driver_keys() k))
  and (dm.iadc is not null or dm.fico is not null or dm.dcr is not null or dm.concessions is not null or dm.performance is not null or dm.scorecard_score is not null)
 loop v_total:=v_total+public.generate_driver_alerts_for_metric(r.id); end loop;
 return v_total;
end $function$;
revoke all on function public.refresh_performance_alerts(uuid,text) from public,anon;
grant execute on function public.refresh_performance_alerts(uuid,text) to authenticated,service_role;
;

-- Source migration 20261201234655 scorecard_tenant_isolation
-- Enforce underlying drivers and driver_metrics RLS for every scorecard read.
alter view public.driver_scorecards set (security_invoker = true);
revoke all on public.driver_scorecards from anon;
;

-- Source migration 20261201234818 billing_entitlement_guards
-- Billing fields may be changed only by authorised server-side routines.
revoke insert, update, truncate, trigger on public.organizations from public, anon, authenticated;
grant insert (name,created_by) on public.organizations to authenticated;
grant update (name) on public.organizations to authenticated;

CREATE OR REPLACE FUNCTION public.get_workspace_access(p_organization_id uuid)
 RETURNS TABLE(organization_id uuid, plan text, effective_plan text, subscription_status text, trial_started_at timestamp with time zone, trial_ends_at timestamp with time zone, onboarding_completed boolean, suspended boolean, suspended_reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
CREATE OR REPLACE FUNCTION public.choose_free_plan(p_organization_id uuid)
 RETURNS TABLE(plan text, subscription_status text, onboarding_completed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations
     set plan = 'free',
         subscription_status = 'free',
         trial_ends_at = null,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id and stripe_subscription_id is null and public.organizations.subscription_status <> 'active' and suspended_at is null;
  if not found then raise exception 'Workspace cannot change to free'; end if;

  return query select 'free'::text, 'free'::text, true;
end;
$function$;
CREATE OR REPLACE FUNCTION public.start_workspace_trial(p_organization_id uuid)
 RETURNS TABLE(plan text, subscription_status text, trial_ends_at timestamp with time zone, onboarding_completed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_end timestamptz;
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.organizations o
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
   where id = p_organization_id
     and public.organizations.trial_started_at is null
     and public.organizations.subscription_status = 'free'
     and stripe_subscription_id is null
     and suspended_at is null;
  if not found then raise exception 'A trial or paid subscription has already been used or workspace unavailable'; end if;

  return query select 'full'::text, 'trialing'::text, v_end, true;
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_my_effective_permissions(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when private.is_platform_privileged() then private.permission_defaults('owner')
    else coalesce(
      (
        select private.permission_defaults(m.role) ||
          case when m.role='manager' and exists(select 1 from public.organizations org where org.id=m.organization_id and org.created_by=m.user_id)
            then jsonb_build_object('view_billing',true) else '{}'::jsonb end || coalesce(o.permissions,'{}'::jsonb)
        from public.organization_members m
        left join public.member_permission_overrides o
          on o.organization_id=m.organization_id and o.user_id=m.user_id
        where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
      ),
      '{}'::jsonb
    )
  end;
$function$;
revoke execute on function public.get_workspace_access(uuid),public.choose_free_plan(uuid),public.start_workspace_trial(uuid),public.get_my_effective_permissions(uuid) from public,anon;
grant execute on function public.get_workspace_access(uuid),public.choose_free_plan(uuid),public.start_workspace_trial(uuid),public.get_my_effective_permissions(uuid) to authenticated;
;

-- Source migration 20261201235405 developer_api_entitlements
-- Premium API and external delivery entitlements are checked even without a UI.
create or replace function private.has_active_full_plan(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
   select 1 from public.organizations o where o.id=p_organization_id
   and o.suspended_at is null and
   ((o.subscription_status='active' and o.plan='full') or
    (o.subscription_status='trialing' and o.trial_ends_at>now()))
 );
$$;
revoke all on function private.has_active_full_plan(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.authenticate_api_key(p_key_hash text, p_required_scope text)
 RETURNS TABLE(auth_status text, api_key_id uuid, organization_id uuid, organization_name text, plan text, scopes text[], rate_limit_per_hour integer, usage_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if not private.has_active_full_plan(v_key.organization_id) then
    auth_status:='plan_denied'; return next; return;
  end if;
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
  on conflict on constraint developer_api_usage_hourly_pkey do update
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
$function$;

CREATE OR REPLACE FUNCTION public.create_api_key_record(p_organization_id uuid, p_name text, p_key_prefix text, p_key_hash text, p_scopes text[], p_rate_limit_per_hour integer, p_expires_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_api_keys')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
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
$function$;

CREATE OR REPLACE FUNCTION public.upsert_delivery_connection_record(p_organization_id uuid, p_connection_id uuid, p_name text, p_channel text, p_provider text, p_config_ciphertext text, p_enabled boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_delivery')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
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
$function$;

CREATE OR REPLACE FUNCTION public.upsert_webhook_endpoint_record(p_organization_id uuid, p_endpoint_id uuid, p_name text, p_url text, p_secret_ciphertext text, p_event_types text[], p_enabled boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_webhooks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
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
$function$;

CREATE OR REPLACE FUNCTION public.authorize_integration_action(p_organization_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.has_active_full_plan(p_organization_id) and (
    private.is_platform_privileged() or private.has_workspace_permission(p_organization_id,p_permission)
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_driver_master_status(p_organization_id uuid, p_driver_id uuid, p_status text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_org_role(p_organization_id,array['owner','admin','manager']) and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_status not in ('active','inactive','offboarded','terminated','resigned') then raise exception 'Invalid driver status'; end if;
 update public.drivers d set status=p_status,updated_at=now() where d.organization_id=p_organization_id and d.id=p_driver_id;
 if not found then raise exception 'Driver not found'; end if;
 return p_status;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_delivery_messages(p_limit integer DEFAULT 50)
 RETURNS TABLE(queue_id uuid, organization_id uuid, channel text, category text, severity text, title text, message text, driver_id uuid, site text, payload jsonb, attempt_count integer, connection_id uuid, provider text, config_ciphertext text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where private.has_active_full_plan(q.organization_id)
      and q.status in ('queued','prepared','retrying')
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
$function$;

CREATE OR REPLACE FUNCTION public.claim_webhook_deliveries(p_limit integer DEFAULT 50)
 RETURNS TABLE(delivery_id uuid, endpoint_id uuid, organization_id uuid, event_id uuid, event_type text, event_key text, url text, secret_ciphertext text, payload jsonb, attempt_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  return query
  with claimed as (
    select d.id
    from public.outbound_webhook_deliveries d
    join public.outbound_webhook_endpoints e on e.id=d.endpoint_id
    where private.has_active_full_plan(d.organization_id)
      and d.status in ('pending','retrying')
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
$function$;

revoke execute on function public.get_mentor_alias_map(uuid,text), public.set_driver_master_status(uuid,uuid,text) from public,anon;
;