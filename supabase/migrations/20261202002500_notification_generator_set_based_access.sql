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
