-- Source migration 20261031004214 fix_notification_refresh_recency_and_feed_order
-- Keep the in-app notification feed current without backfilling obsolete alerts.
-- Preserve the existing authorization checks, RLS access and deduplication.
CREATE OR REPLACE FUNCTION public.refresh_notification_events(p_organization_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    and a.created_at>=now()-interval '7 days'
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
$function$
;

-- Prioritize fresh events over old critical/read events when limiting the feed.
CREATE OR REPLACE FUNCTION public.list_notification_events(p_organization_id uuid, p_status text DEFAULT NULL::text, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, driver_id uuid, driver_name text, trid text, site text, category text, severity text, title text, message text, status text, source_type text, source_id text, action_target text, metadata jsonb, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_workspace_member(p_organization_id) and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 return query
 select ne.id,ne.driver_id,dr.full_name,dr.trid,coalesce(ne.site,dr.site)::text,ne.category,ne.severity,ne.title,ne.message,ne.status,ne.source_type,ne.source_id,ne.action_target,ne.metadata,ne.created_at,ne.updated_at
 from public.notification_events as ne
 left join public.drivers as dr on dr.id=ne.driver_id
 where ne.organization_id=p_organization_id
 and (p_status is null or ne.status=p_status)
 and (ne.driver_id is null or private.is_platform_privileged() or private.can_access_driver(ne.organization_id,ne.driver_id))
 and (ne.site is null or private.is_platform_privileged() or private.can_access_site(ne.organization_id,ne.site))
 order by ne.created_at desc,case ne.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 when 'low' then 4 else 5 end
 limit greatest(1,least(coalesce(p_limit,200),1000));
end
$function$
;
;

-- Source migration 20261031004810 fix_notification_site_column_ambiguity
-- Remove duplicate site columns in CTEs used by notification generation.
-- Preserve the metric site, falling back to the driver's assigned site.
CREATE OR REPLACE FUNCTION public.refresh_notification_events(p_organization_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    and a.created_at>=now()-interval '7 days'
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
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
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
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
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
    and (private.is_platform_privileged() or private.can_access_driver(organization_id,driver_id))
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
$function$
;
;

-- Source migration 20261103133547 lor_investigations
-- Additive CHECK LOR records. Raw Amazon/Packages files never stored.
create table if not exists public.lor_investigations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site text not null,
  tracking_id text not null,
  transporter_id text,
  driver_name text not null,
  route_code text,
  risk_scan_at text,
  amazon_status text,
  route_status text,
  route_rts_at text,
  verdict text not null default 'investigation',
  manager_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lor_investigations_unique unique (organization_id, tracking_id),
  constraint lor_investigations_verdict_check check (verdict in ('investigation','station-check','confirmed-return','confirmed-loss'))
);
create index if not exists lor_investigations_driver_idx on public.lor_investigations (organization_id, transporter_id, updated_at desc);
create index if not exists lor_investigations_site_idx on public.lor_investigations (organization_id, site, updated_at desc);
alter table public.lor_investigations enable row level security;
revoke all on public.lor_investigations from anon;
grant select, insert, update on public.lor_investigations to authenticated;
create policy lor_investigations_select on public.lor_investigations for select to authenticated
  using (private.can_access_site(organization_id, site));
create policy lor_investigations_insert on public.lor_investigations for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_site(organization_id, site));
create policy lor_investigations_update on public.lor_investigations for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_site(organization_id, site))
  with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_site(organization_id, site));
;

-- Source migration 20261104051645 ai_lab_user_state
-- Isolated AI Lab user state. No source reports, station rows or driver data are stored.
-- Only the owning, verified platform administrator may access these preferences.
create table if not exists public.ai_lab_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  approved_formats jsonb not null default '[]'::jsonb,
  chat_history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint ai_lab_formats_array check (jsonb_typeof(approved_formats) = 'array'),
  constraint ai_lab_chat_array check (jsonb_typeof(chat_history) = 'array'),
  constraint ai_lab_formats_size check (octet_length(approved_formats::text) <= 100000),
  constraint ai_lab_chat_size check (octet_length(chat_history::text) <= 180000)
);

alter table public.ai_lab_user_state enable row level security;
revoke all on public.ai_lab_user_state from public, anon, authenticated;
grant select, insert, update on public.ai_lab_user_state to authenticated;

create policy ai_lab_user_state_read on public.ai_lab_user_state
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()));

create policy ai_lab_user_state_create on public.ai_lab_user_state
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));

create policy ai_lab_user_state_update on public.ai_lab_user_state
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()))
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));
;

-- Source migration 20261104083122 ai_lab_learning_notes
-- Isolated per-user, approved learning memory for AI Lab ONLY.
-- No modifications to drivers, site metrics, operational reports or existing AI Lab state.
create table if not exists public.ai_lab_learning_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  site text null check (site is null or site ~ '^[A-Z0-9]{3,6}$'),
  lesson text not null check (char_length(lesson) between 10 and 350),
  created_at timestamptz not null default now()
);

create index if not exists ai_lab_learning_notes_user_recent
  on public.ai_lab_learning_notes (user_id, created_at desc);

alter table public.ai_lab_learning_notes enable row level security;

revoke all on public.ai_lab_learning_notes from anon;
grant select, insert, delete on public.ai_lab_learning_notes to authenticated;

create policy ai_lab_learning_notes_select on public.ai_lab_learning_notes
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()));

create policy ai_lab_learning_notes_insert on public.ai_lab_learning_notes
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));

create policy ai_lab_learning_notes_delete on public.ai_lab_learning_notes
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()));
;

-- Source migration 20261104090706 ai_lab_semantic_memory
-- Additive AI Lab-only semantic memory. Operational report tables are not modified.
create extension if not exists vector with schema extensions;

alter table public.ai_lab_learning_notes
  add column if not exists embedding extensions.vector(384);

-- The Edge Function uses the caller's JWT; no service-role or RLS bypass.
create policy ai_lab_learning_notes_embedding_update on public.ai_lab_learning_notes
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()))
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));

-- Embeddings are the only field that may be updated via the client role.
grant update (embedding) on public.ai_lab_learning_notes to authenticated;

create or replace function public.ai_lab_semantic_notes(
  query_embedding extensions.vector(384),
  filter_site text default null,
  max_results integer default 8
)
returns table (id uuid, site text, lesson text, similarity double precision)
language sql stable security invoker
set search_path = public, extensions
as $$
  select n.id, n.site, n.lesson,
         (1 - (n.embedding <=> query_embedding))::double precision as similarity
  from public.ai_lab_learning_notes as n
  where n.user_id = (select auth.uid())
    and (select public.is_platform_admin())
    and n.embedding is not null
    and (filter_site is null or n.site is null or n.site = filter_site)
  order by n.embedding <=> query_embedding
  limit least(greatest(coalesce(max_results, 8), 1), 8);
$$;

revoke all on function public.ai_lab_semantic_notes(extensions.vector, text, integer) from public, anon;
grant execute on function public.ai_lab_semantic_notes(extensions.vector, text, integer) to authenticated;
;

-- Source migration 20261104090757 ai_lab_semantic_embedding_privileges
-- Supabase's default authenticated table ACL may include unrestricted UPDATE.
-- Narrow it to the AI Lab-only embedding column. Existing approved lesson text
-- and station scope remain immutable after approval.
revoke update on public.ai_lab_learning_notes from authenticated;
grant update (embedding) on public.ai_lab_learning_notes to authenticated;
;

-- Source migration 20261106025940 ai_lab_operator_feedback_private_cloud_memory
create table if not exists public.ai_lab_operator_feedback (
  user_id uuid not null references auth.users(id) on delete cascade,
  site text not null check (site ~ '^[A-Z0-9]{3,6}$'),
  year integer not null check (year between 2020 and 2100),
  week integer not null check (week between 1 and 53),
  code text not null check (code ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  decision text not null check (decision in ('useful','needs_review')),
  reason text not null check (reason in ('confirmed','source_timing','source_mismatch','amazon_exception','manual_review')),
  updated_at timestamptz not null default now(),
  primary key (user_id,site,year,week,code)
);
alter table public.ai_lab_operator_feedback enable row level security;
revoke all on public.ai_lab_operator_feedback from anon, public;
grant select, insert, update on public.ai_lab_operator_feedback to authenticated;
create policy "AI Lab operator feedback read" on public.ai_lab_operator_feedback
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()));
create policy "AI Lab operator feedback create" on public.ai_lab_operator_feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));
create policy "AI Lab operator feedback revise" on public.ai_lab_operator_feedback
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_platform_admin()))
  with check (user_id = (select auth.uid()) and (select public.is_platform_admin()));
;

-- Source migration 20261106030221 ai_lab_private_daily_briefing_snapshot_cache
create table if not exists public.ai_lab_daily_briefings (
  organization_id uuid not null,
  site text not null check (site ~ '^[A-Z0-9]{3,6}$'),
  briefing_date date not null,
  scorecard_year integer,
  scorecard_week integer,
  official_score numeric,
  official_tier text,
  priorities jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now(),
  primary key (organization_id, site, briefing_date),
  constraint ai_lab_briefing_notes_array check (jsonb_typeof(priorities) = 'array')
);
alter table public.ai_lab_daily_briefings enable row level security;
revoke all on public.ai_lab_daily_briefings from anon, public;
grant select on public.ai_lab_daily_briefings to authenticated;
create policy "AI Lab daily briefings read only to authorised admins"
  on public.ai_lab_daily_briefings for select to authenticated
  using ((select public.is_platform_admin()) and exists (
    select 1 from public.organization_site_profiles sp
    where sp.organization_id = ai_lab_daily_briefings.organization_id
      and sp.site = ai_lab_daily_briefings.site and sp.active = true
  ));
;

-- Source migration 20261111200152 mentor_mapping_reassignment_controls
create or replace function public.reassign_mentor_mapping(p_organization_id uuid,p_record_id uuid,p_driver_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.unmatched_driver_records%rowtype; v_key text; v_old uuid; v_count integer;
begin
 select * into v_row from public.unmatched_driver_records where id=p_record_id and organization_id=p_organization_id and report_type='mentor_daily' for update;
 if not found then raise exception 'eMentor mapping not found'; end if;
 if not private.is_platform_privileged() and (not private.has_org_role(p_organization_id,array['owner','admin','manager']) or not private.can_access_site(p_organization_id,v_row.site)) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_driver_id is not null and (not exists(select 1 from public.drivers where id=p_driver_id and organization_id=p_organization_id) or (not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id))) then raise exception 'Target driver unavailable' using errcode='42501'; end if;
 v_key:=coalesce(nullif(v_row.payload->'driver'->>'mentorHash',''),nullif(v_row.payload->'driver'->'details'->'mentor'->>'identityKey',''),nullif(v_row.reconciliation_key,''));
 if v_key is null then raise exception 'Missing stable eMentor identity'; end if;
 select driver_id into v_old from public.driver_aliases where organization_id=p_organization_id and alias_type='mentor_hash' and alias_normalized=v_key for update;
 v_old:=coalesce(v_old,v_row.matched_driver_id);
 if v_old is null and v_row.status <> 'resolved' then raise exception 'Mapping is not resolved'; end if;
 if not private.is_platform_privileged() and v_old is not null and not private.can_access_driver(p_organization_id,v_old) then raise exception 'Not authorised for previous driver' using errcode='42501'; end if;
 if p_driver_id is null then
  delete from public.driver_aliases where organization_id=p_organization_id and alias_type='mentor_hash' and alias_normalized=v_key;
 else
  insert into public.driver_aliases(organization_id,driver_id,alias_type,alias_value,alias_normalized,confidence,source)
  values(p_organization_id,p_driver_id,'mentor_hash',v_key,v_key,1,'manual eMentor correction')
  on conflict(organization_id,alias_type,alias_normalized) do update set driver_id=excluded.driver_id,source=excluded.source;
 end if;
 if nullif(v_row.normalized_name,'') is not null then
  if p_driver_id is null then
   delete from public.driver_aliases where organization_id=p_organization_id and alias_type='name' and alias_normalized=v_row.normalized_name and driver_id=v_old and source like 'manual eMentor%';
  else
   update public.driver_aliases set driver_id=p_driver_id,source='manual eMentor correction' where organization_id=p_organization_id and alias_type='name' and alias_normalized=v_row.normalized_name and driver_id=v_old and source like 'manual eMentor%';
  end if;
 end if;
 update public.mentor_daily_snapshots set driver_id=p_driver_id
 where organization_id=p_organization_id and source_identity_key=v_key and (driver_id=v_old or (v_old is null and driver_id is null));
 get diagnostics v_count=row_count;
 update public.unmatched_driver_records set matched_driver_id=p_driver_id,status=case when p_driver_id is null then 'open' else 'resolved' end,resolved_at=case when p_driver_id is null then null else now() end
 where organization_id=p_organization_id and report_type='mentor_daily' and
 coalesce(nullif(payload->'driver'->>'mentorHash',''),nullif(payload->'driver'->'details'->'mentor'->>'identityKey',''),nullif(reconciliation_key,''))=v_key
 and status in ('open','resolved');
 return jsonb_build_object('snapshot_rows_updated',v_count,'unlinked',p_driver_id is null);
end $$;
revoke all on function public.reassign_mentor_mapping(uuid,uuid,uuid) from public,anon;
grant execute on function public.reassign_mentor_mapping(uuid,uuid,uuid) to authenticated;
;

-- Source migration 20261113163649 dls4_pod_yesterday_daily_report
create table if not exists public.dls4_pod_daily (
 organization_id uuid not null,
 report_date date not null,
 transporter_id text not null,
 packages_delivered integer not null default 0,
 pod_percent numeric(6,3),
 imported_at timestamptz not null default now(),
 primary key (organization_id,report_date,transporter_id),
 constraint dls4_pod_daily_percent check (pod_percent between 0 and 100),
 constraint dls4_pod_daily_packages check (packages_delivered >= 0)
);
alter table public.dls4_pod_daily enable row level security;
create policy dls4_pod_daily_read on public.dls4_pod_daily for select to authenticated using (
 private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DLS4'))
);
create policy dls4_pod_daily_insert on public.dls4_pod_daily for insert to authenticated with check (
 private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DLS4'))
);
create policy dls4_pod_daily_update on public.dls4_pod_daily for update to authenticated using (
 private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DLS4'))
) with check (
 private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DLS4'))
);
grant select,insert,update on public.dls4_pod_daily to authenticated;
;

-- Source migration 20261113174630 pod_yesterday_all_sites_isolated
alter table public.dls4_pod_daily add column if not exists site text not null default 'DLS4';
alter table public.dls4_pod_daily drop constraint if exists dls4_pod_daily_pkey;
alter table public.dls4_pod_daily add constraint dls4_pod_daily_pkey primary key (organization_id,site,report_date,transporter_id);
alter table public.dls4_pod_daily add constraint pod_daily_site_valid check (site ~ '^D[A-Z0-9]{2,5}$');
drop policy if exists dls4_pod_daily_read on public.dls4_pod_daily;
drop policy if exists dls4_pod_daily_insert on public.dls4_pod_daily;
drop policy if exists dls4_pod_daily_update on public.dls4_pod_daily;
create policy pod_daily_read on public.dls4_pod_daily for select to authenticated using (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,site)));
create policy pod_daily_insert on public.dls4_pod_daily for insert to authenticated with check (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,site)));
create policy pod_daily_update on public.dls4_pod_daily for update to authenticated using (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,site))) with check (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,site)));
;

-- Source migration 20261113174729 pod_yesterday_add_dcr_metric
alter table public.dls4_pod_daily add column if not exists dcr_percent numeric(6,3); alter table public.dls4_pod_daily add constraint pod_daily_dcr_percent_range check (dcr_percent between 0 and 100);
;

-- Source migration 20261115145039 dzm1_delivery_concessions_separate_weekly_import
create table if not exists public.dzm1_delivery_concessions_weekly (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 week_label text not null check (week_label ~ '^W[0-9]{2}$'),
 driver_trid text not null,
 driver_name text not null,
 concessions_count integer not null check (concessions_count >= 0),
 source_file text not null,
 updated_at timestamptz not null default now(),
 primary key (organization_id,week_label,driver_trid)
);
alter table public.dzm1_delivery_concessions_weekly enable row level security;
create policy dzm1_delivery_concessions_read on public.dzm1_delivery_concessions_weekly for select to authenticated using (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DZM1')));
create policy dzm1_delivery_concessions_insert on public.dzm1_delivery_concessions_weekly for insert to authenticated with check (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DZM1')));
create policy dzm1_delivery_concessions_update on public.dzm1_delivery_concessions_weekly for update to authenticated using (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DZM1'))) with check (private.is_platform_privileged() or (private.has_org_role(organization_id,array['owner','admin','manager']) and private.can_access_site(organization_id,'DZM1')));
grant select,insert,update on public.dzm1_delivery_concessions_weekly to authenticated;
;