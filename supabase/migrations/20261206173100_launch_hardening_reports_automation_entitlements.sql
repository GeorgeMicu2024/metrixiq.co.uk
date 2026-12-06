-- Enforce plan access on report snapshots and premium automation rules.
CREATE OR REPLACE FUNCTION private.has_minimum_workspace_plan(p_organization_id uuid, p_minimum integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select exists(select 1 from public.organizations o where o.id=p_organization_id and o.suspended_at is null and
(case when o.subscription_status='trialing' and o.trial_ends_at>now() then 3 when o.subscription_status='active' then case o.plan when 'full' then 3 when 'business' then 2 when 'pro' then 1 else 0 end else 0 end)>=p_minimum)
$function$;

revoke all on function private.has_minimum_workspace_plan(uuid,integer) from public,anon;
grant execute on function private.has_minimum_workspace_plan(uuid,integer) to authenticated,service_role;

CREATE OR REPLACE FUNCTION public.ensure_default_automation_rules(p_organization_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin

  if not private.has_minimum_workspace_plan(p_organization_id,2) and not private.is_platform_privileged() then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.list_automation_rules(p_organization_id uuid)
 RETURNS SETOF automation_rules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin

  if not private.has_minimum_workspace_plan(p_organization_id,2) and not private.is_platform_privileged() then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;
 if not private.has_workspace_permission(p_organization_id,'view_workflows') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 perform public.ensure_default_automation_rules(p_organization_id);
 return query select * from public.automation_rules where organization_id=p_organization_id order by enabled desc,lower(name);
end; $function$;

CREATE OR REPLACE FUNCTION public.list_automation_runs(p_organization_id uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, rule_id uuid, rule_name text, status text, matched_count integer, action_count integer, error_message text, context jsonb, triggered_by uuid, triggered_by_name text, started_at timestamp with time zone, finished_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin

  if not private.has_minimum_workspace_plan(p_organization_id,2) and not private.is_platform_privileged() then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.list_report_snapshots(p_organization_id uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, report_type text, title text, site text, week_label text, filters jsonb, sections jsonb, summary jsonb, payload jsonb, created_by uuid, created_by_name text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin

  if not private.has_minimum_workspace_plan(p_organization_id,1) and not private.is_platform_privileged() then
    raise exception 'Active Starter plan or higher required' using errcode='42501';
  end if;
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 return query select r.id,r.report_type,r.title,r.site,r.week_label,r.filters,r.sections,r.summary,r.payload,r.created_by,p.full_name,r.created_at from public.report_snapshots r left join public.profiles p on p.id=r.created_by
 where r.organization_id=p_organization_id and (private.is_platform_privileged() or r.site is null or private.can_access_site(r.organization_id,r.site))
 order by r.created_at desc limit greatest(1,least(coalesce(p_limit,200),1000));
end $function$;

CREATE OR REPLACE FUNCTION public.run_automation_engine(p_organization_id uuid, p_force boolean DEFAULT false, p_source text DEFAULT 'manual'::text)
 RETURNS TABLE(rules_run integer, matched_count integer, action_count integer, failed_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.has_minimum_workspace_plan(p_organization_id,2) then
    return next;
    return;
  end if;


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
$function$;

CREATE OR REPLACE FUNCTION public.run_automation_rule(p_rule_id uuid, p_force boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.has_minimum_workspace_plan(v_rule.organization_id,2) then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;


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
$function$;

CREATE OR REPLACE FUNCTION public.save_report_snapshot(p_organization_id uuid, p_report_type text, p_title text, p_site text DEFAULT NULL::text, p_week_label text DEFAULT NULL::text, p_filters jsonb DEFAULT '{}'::jsonb, p_sections jsonb DEFAULT '[]'::jsonb, p_summary jsonb DEFAULT '{}'::jsonb, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_site text:=nullif(upper(btrim(coalesce(p_site,''))),'');
begin

  if not private.has_minimum_workspace_plan(p_organization_id,1) and not private.is_platform_privileged() then
    raise exception 'Active Starter plan or higher required' using errcode='42501';
  end if;
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and v_site is not null and not private.can_access_site(p_organization_id,v_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 if length(btrim(coalesce(p_title,'')))<1 then raise exception 'Report title is required'; end if;
 insert into public.report_snapshots(organization_id,report_type,title,site,week_label,filters,sections,summary,payload,created_by) values(p_organization_id,coalesce(nullif(btrim(p_report_type),''),'management_report'),btrim(p_title),v_site,nullif(btrim(coalesce(p_week_label,'')),''),coalesce(p_filters,'{}'),coalesce(p_sections,'[]'),coalesce(p_summary,'{}'),coalesce(p_payload,'{}'),(select auth.uid())) returning id into v_id;
 perform public.write_audit_event(p_organization_id,'report_generated','report_snapshot',v_id::text,'Management report snapshot generated',null,v_site,p_week_label,'{}',jsonb_build_object('report_type',p_report_type,'title',p_title,'site',v_site,'week_label',p_week_label),jsonb_build_object('sections',coalesce(p_sections,'[]')));
 return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.set_automation_rule_enabled(p_rule_id uuid, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid;
begin
  select organization_id into v_org from public.automation_rules where id=p_rule_id;
  if v_org is null then raise exception 'Rule not found'; end if;
  if not private.has_minimum_workspace_plan(v_org,2) and not private.is_platform_privileged() then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;

  if not private.has_workspace_permission(v_org,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  update public.automation_rules
  set enabled=coalesce(p_enabled,false),updated_by=(select auth.uid()),updated_at=now()
  where id=p_rule_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_automation_rule(p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_next timestamptz;
begin

  if not private.has_minimum_workspace_plan(p_organization_id,2) and not private.is_platform_privileged() then
    raise exception 'Active Professional plan or higher required' using errcode='42501';
  end if;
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
$function$;

alter policy automation_rules_select on public.automation_rules using (private.is_platform_privileged() or (private.has_workspace_permission(organization_id,'view_workflows') and private.has_minimum_workspace_plan(organization_id,2)));
alter policy automation_runs_select on public.automation_runs using (private.is_platform_privileged() or (private.has_workspace_permission(organization_id,'view_workflows') and private.has_minimum_workspace_plan(organization_id,2)));
alter policy report_snapshots_select on public.report_snapshots using (private.is_platform_privileged() or (private.has_workspace_permission(organization_id,'view_reports') and private.has_minimum_workspace_plan(organization_id,1)));
