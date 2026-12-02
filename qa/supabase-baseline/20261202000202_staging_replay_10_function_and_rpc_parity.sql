set local search_path=public,extensions,pg_catalog;
CREATE OR REPLACE FUNCTION public.admin_prepare_user_deletion(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_email text; v_owner_count int; v_memberships int; v_is_platform boolean;
begin
 if auth.uid() is null or not exists(select 1 from public.platform_admins where user_id=auth.uid()) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_user_id=auth.uid() then raise exception 'You cannot delete your own platform administrator account.' using errcode='42501'; end if;
 select email into v_email from auth.users where id=p_user_id;
 if v_email is null then raise exception 'User not found'; end if;
 select exists(select 1 from public.platform_admins where user_id=p_user_id) into v_is_platform;
 if v_is_platform then raise exception 'Remove platform administrator access before deleting this account.' using errcode='42501'; end if;
 select count(*) into v_owner_count from public.organization_members om
 where om.user_id=p_user_id and om.role='owner'
 and not exists(select 1 from public.organization_members other where other.organization_id=om.organization_id and other.user_id<>p_user_id and other.role='owner');
 if v_owner_count>0 then raise exception 'Transfer workspace ownership before deleting this account.' using errcode='42501'; end if;
 select count(*) into v_memberships from public.organization_members where user_id=p_user_id;
 insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,metadata)
 values(null,auth.uid(),'admin_user_delete_prepared','user',p_user_id::text,'delete_prepare',jsonb_build_object('email',v_email,'memberships',v_memberships));
 return jsonb_build_object('allowed',true,'user_id',p_user_id,'email',v_email,'memberships',v_memberships);
end $function$;

CREATE OR REPLACE FUNCTION public.admin_reset_user_access(p_user_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count int;
begin
 if auth.uid() is null or not exists(select 1 from public.platform_admins where user_id=auth.uid()) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_user_id=auth.uid() then raise exception 'You cannot reset your own platform administrator access.' using errcode='42501'; end if;
 if exists(select 1 from public.platform_admins where user_id=p_user_id) then raise exception 'Platform administrator access cannot be reset here.' using errcode='42501'; end if;
 if exists(select 1 from public.organization_members om where om.user_id=p_user_id and om.role='owner'
   and not exists(select 1 from public.organization_members x where x.organization_id=om.organization_id and x.user_id<>p_user_id and x.role='owner'))
 then raise exception 'Transfer sole workspace ownership before resetting this user.' using errcode='42501'; end if;
 delete from public.member_permission_overrides where user_id=p_user_id;
 update public.organization_members set role='viewer',site_scope='{}'::text[] where user_id=p_user_id and role<>'owner';
 get diagnostics v_count=row_count;
 insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,metadata)
 values(null,auth.uid(),'admin_user_access_reset','user',p_user_id::text,'reset_access',jsonb_build_object('memberships_updated',v_count));
 return v_count;
end $function$;

CREATE OR REPLACE FUNCTION public.auto_reassess_ai_interventions(p_organization_id uuid)
 RETURNS TABLE(evaluated_count integer, followup_count integer, escalation_count integer, approval_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record; latest record; baseline numeric; current_v numeric; improvement numeric; outcome text; recommendation text; evals int:=0; follows int:=0; escalations int:=0; approvals int:=0; approval_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_platform_privileged() and not private.has_workspace_permission(p_organization_id,'manage_coaching') and not private.has_workspace_permission(p_organization_id,'manage_workflows') then raise exception 'Not authorised' using errcode='42501'; end if;
 for t in select * from public.manager_tasks where organization_id=p_organization_id and source_type='ai_intervention' and status in ('open','in_progress') and (private.is_platform_privileged() or (driver_id is null or private.can_access_driver(organization_id,driver_id)) and (site is null or private.can_access_site(organization_id,site)))
 loop
   select dm.* into latest from public.driver_metrics dm where dm.organization_id=p_organization_id and dm.driver_id=t.driver_id and coalesce(dm.period_end::timestamptz,dm.created_at)>t.created_at order by coalesce(dm.period_end::timestamptz,dm.created_at) desc limit 1;
   if latest.id is null then continue; end if;
   baseline:=nullif(t.metadata->'root_cause'->>'actual','')::numeric;
   current_v:=case coalesce(t.metadata->>'signal_key',t.source_id)
     when 'mentor' then coalesce(latest.mentor_score,latest.ementor,latest.fico)
     when 'dcr' then latest.dcr when 'pod' then latest.pod when 'iadc' then latest.iadc when 'cc' then latest.cc when 'concessions' then latest.concessions else latest.performance end;
   if baseline is null or current_v is null then continue; end if;
   improvement:=case when coalesce(t.metadata->>'signal_key',t.source_id)='concessions' then baseline-current_v else current_v-baseline end;
   outcome:=case when improvement>=5 then 'recovered' when improvement>=2 then 'improving' when improvement<=-2 then 'deteriorating' else 'no_response' end;
   recommendation:=case when outcome='recovered' then 'close' when outcome='deteriorating' then 'escalate' else 'continue_monitoring' end;
   update public.manager_tasks set metadata=metadata||jsonb_build_object('outcome',outcome,'recommendation',recommendation,'baseline',baseline,'current',current_v,'delta',current_v-baseline,'reassessed_at',now(),'human_review_required',true),updated_at=now(),priority=case when outcome='deteriorating' then 'high' else priority end where id=t.id;
   evals:=evals+1;
   if outcome='deteriorating' then
     insert into public.manager_tasks(organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,due_at,metadata,created_by)
     values(p_organization_id,t.driver_id,t.site,'ai_followup',t.id::text,'ai-escalate:'||t.id::text,'AI escalation · '||t.title,'Post-intervention evidence deteriorated. Manager review required before further action.','high','open',now()+interval '12 hours',jsonb_build_object('parent_task_id',t.id,'outcome',outcome,'delta',current_v-baseline,'human_review_required',true),(select auth.uid()))
     on conflict(organization_id,dedupe_key) do update set detail=excluded.detail,priority='high',updated_at=now(),metadata=public.manager_tasks.metadata||excluded.metadata;
     escalations:=escalations+1; follows:=follows+1;
   elsif outcome in ('improving','no_response') then
     insert into public.manager_tasks(organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,due_at,metadata,created_by)
     values(p_organization_id,t.driver_id,t.site,'ai_followup',t.id::text,'ai-followup:'||t.id::text,'AI follow-up · '||t.title,case when outcome='improving' then 'Evidence is improving; continue monitoring.' else 'No material response yet; review intervention and next evidence cycle.' end,'medium','open',now()+interval '24 hours',jsonb_build_object('parent_task_id',t.id,'outcome',outcome,'delta',current_v-baseline),(select auth.uid()))
     on conflict(organization_id,dedupe_key) do update set detail=excluded.detail,updated_at=now(),metadata=public.manager_tasks.metadata||excluded.metadata;
     follows:=follows+1;
   elsif outcome='recovered' then
     select public.request_entity_approval(p_organization_id,'manager_task',t.id::text,'close','Approve AI intervention closure: '||t.title,'Post-intervention evidence indicates recovery. Manager approval is required before closure.','medium',t.driver_id,t.site,'ai-close:'||t.id::text,jsonb_build_object('source','ai_auto_reassessment','outcome',outcome,'delta',current_v-baseline)) into approval_id;
     approvals:=approvals+1;
   end if;
 end loop;
 return query select evals,follows,escalations,approvals;
end $function$;

CREATE OR REPLACE FUNCTION public.classify_mentor_unmatched_record(p_organization_id uuid, p_record_id uuid, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_site text;
begin
 if p_status not in ('open','hidden','transporter') then raise exception 'Invalid eMentor row status'; end if;
 select site into v_site from public.unmatched_driver_records where id=p_record_id and organization_id=p_organization_id;
 if not found then raise exception 'Unmatched record was not found in this workspace'; end if;
 if not private.is_platform_privileged() and (
   not private.has_org_role(p_organization_id,array['owner','admin','manager'])
   or not private.can_access_site(p_organization_id,v_site)
 ) then raise exception 'Not authorised to classify imported records' using errcode='42501'; end if;
 update public.unmatched_driver_records
 set status=p_status,
     matched_driver_id=case when p_status='open' then null else matched_driver_id end,
     resolved_at=case when p_status='open' then null else now() end
 where id=p_record_id and organization_id=p_organization_id;
 return jsonb_build_object('record_id',p_record_id,'status',p_status);
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_ai_intervention_task(p_organization_id uuid, p_driver_id uuid, p_site text, p_signal_key text, p_title text, p_detail text, p_priority text DEFAULT 'medium'::text, p_due_hours integer DEFAULT 24, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_site text:=nullif(upper(btrim(coalesce(p_site,''))),''); v_key text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_platform_privileged() and not private.has_workspace_permission(p_organization_id,'manage_coaching') and not private.has_workspace_permission(p_organization_id,'manage_workflows') then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_driver_id is not null and not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then raise exception 'Driver not accessible' using errcode='42501'; end if;
 if v_site is not null and not private.is_platform_privileged() and not private.can_access_site(p_organization_id,v_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 if coalesce(btrim(p_signal_key),'')='' or coalesce(btrim(p_title),'')='' then raise exception 'Signal key and title are required'; end if;
 v_key='ai:'||p_signal_key||':'||coalesce(p_driver_id::text,'workspace')||':'||to_char(current_date,'IYYY-IW');
 insert into public.manager_tasks(organization_id,driver_id,site,source_type,source_id,dedupe_key,title,detail,priority,status,due_at,metadata,created_by)
 values(p_organization_id,p_driver_id,v_site,'ai_intervention',p_signal_key,v_key,btrim(p_title),nullif(btrim(coalesce(p_detail,'')),''),case when p_priority in ('critical','high','medium','low') then p_priority else 'medium' end,'open',now()+make_interval(hours=>greatest(1,least(coalesce(p_due_hours,24),168))),coalesce(p_metadata,'{}')||jsonb_build_object('ai_generated',true,'human_review_required',true,'signal_key',p_signal_key),(select auth.uid()))
 on conflict(organization_id,dedupe_key) do update set detail=excluded.detail,priority=excluded.priority,due_at=greatest(public.manager_tasks.due_at,excluded.due_at),metadata=public.manager_tasks.metadata||excluded.metadata,updated_at=now()
 returning id into v_id;
 perform public.write_audit_event(p_organization_id,'ai_intervention_created','manager_task',v_id::text,'AI intervention task created',p_driver_id,v_site,null,'{}',jsonb_build_object('signal_key',p_signal_key,'priority',p_priority),jsonb_build_object('human_review_required',true));
 return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.evaluate_coaching_case_improvement(p_case_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_case public.coaching_cases%rowtype; v_baseline public.driver_metrics%rowtype; v_follow public.driver_metrics%rowtype; v_baseline_value numeric;v_follow_value numeric;v_delta numeric;v_improved boolean;v_higher_better boolean:=true;v_metric text;
begin
 select cc.* into v_case from public.coaching_cases cc where cc.id=p_case_id;
 if not found then raise exception 'Coaching case not found'; end if;
 if not public.is_workspace_member(v_case.organization_id) and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and not private.can_access_driver(v_case.organization_id,v_case.driver_id) then raise exception 'Driver not accessible' using errcode='42501'; end if;
 select dm.* into v_baseline from public.driver_metrics dm where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id and ((v_case.metadata->>'period_label' is not null and dm.week_label=v_case.metadata->>'period_label') or (v_case.metadata->>'period_label' is null and dm.period_end<=v_case.created_at::date)) order by case when dm.week_label=v_case.metadata->>'period_label' then 0 else 1 end,dm.period_end desc nulls last,dm.created_at desc limit 1;
 if v_baseline.id is null then select dm.* into v_baseline from public.driver_metrics dm where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id order by dm.period_end asc nulls last,dm.created_at asc limit 1; end if;
 if v_baseline.id is null then return jsonb_build_object('improved',null,'label','No baseline','detail','No driver metric period is available for this case.'); end if;
 select dm.* into v_follow from public.driver_metrics dm where dm.organization_id=v_case.organization_id and dm.driver_id=v_case.driver_id and (coalesce(dm.period_end,dm.period_start)>coalesce(v_baseline.period_end,v_baseline.period_start) or (coalesce(dm.period_end,dm.period_start)=coalesce(v_baseline.period_end,v_baseline.period_start) and dm.created_at>v_baseline.created_at)) order by dm.period_end asc nulls last,dm.created_at asc limit 1;
 if v_follow.id is null then return jsonb_build_object('improved',null,'label','Waiting for next week','baseline_week',v_baseline.week_label,'detail','Import the next driver period to evaluate this coaching outcome automatically.'); end if;
 v_metric:=lower(coalesce(v_case.metric,''));
 if v_metric like '%fico%' or v_metric like '%mentor%' then v_baseline_value:=coalesce(v_baseline.mentor_score,v_baseline.ementor,v_baseline.fico);v_follow_value:=coalesce(v_follow.mentor_score,v_follow.ementor,v_follow.fico);
 elsif v_metric='dcr' or v_metric like '%dcr%' then v_baseline_value:=v_baseline.dcr;v_follow_value:=v_follow.dcr;
 elsif v_metric='pod' or v_metric like '%pod%' then v_baseline_value:=v_baseline.pod;v_follow_value:=v_follow.pod;
 elsif v_metric='cc' or v_metric like '%contact%' then v_baseline_value:=v_baseline.cc;v_follow_value:=v_follow.cc;
 elsif v_metric like '%concession%' then v_baseline_value:=v_baseline.concessions;v_follow_value:=v_follow.concessions;v_higher_better:=false;
 else v_baseline_value:=private.driver_point_score(coalesce(v_baseline.mentor_score,v_baseline.ementor,v_baseline.fico),v_baseline.dcr,v_baseline.dsc_dpmo,v_baseline.lor,v_baseline.pod,v_baseline.cc,v_baseline.ce_dpmo,v_baseline.cdf_dpmo,v_baseline.psb,v_baseline.raw_data);v_follow_value:=private.driver_point_score(coalesce(v_follow.mentor_score,v_follow.ementor,v_follow.fico),v_follow.dcr,v_follow.dsc_dpmo,v_follow.lor,v_follow.pod,v_follow.cc,v_follow.ce_dpmo,v_follow.cdf_dpmo,v_follow.psb,v_follow.raw_data); end if;
 if v_baseline_value is null or v_follow_value is null then return jsonb_build_object('improved',null,'label','Insufficient metric evidence','baseline_week',v_baseline.week_label,'follow_up_week',v_follow.week_label,'detail','The coached metric is missing in one of the comparison periods.');end if;
 v_delta:=v_follow_value-v_baseline_value;v_improved:=case when v_higher_better then v_delta>0 else v_delta<0 end;
 return jsonb_build_object('improved',v_improved,'label',case when v_improved then 'Improved next week' when v_delta=0 then 'No change' else 'Not improved yet' end,'baseline_week',v_baseline.week_label,'follow_up_week',v_follow.week_label,'baseline_value',v_baseline_value,'follow_up_value',v_follow_value,'delta',v_delta,'detail',case when v_higher_better then 'Higher is better for this coached metric.' else 'Lower is better for this coached metric.' end);
end $function$;

CREATE OR REPLACE FUNCTION public.generate_driver_alerts_for_metric(p_metric_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_metric public.driver_metrics%rowtype;
  v_driver_name text;
  v_site text;
  v_period_label text;
  v_period_key date;
  v_prev_dcr numeric;
  v_prev_dcr_label text;
  v_prev_concessions numeric;
  v_prev_concessions_label text;
  v_scores numeric[];
  v_score_labels text[];
  v_total_drop numeric;
  v_inserted integer := 0;
  v_count integer;
  v_severity text;
begin
  select * into v_metric
  from public.driver_metrics
  where id = p_metric_id;

  if not found or v_metric.driver_id is null then
    return 0;
  end if;

  select d.full_name, coalesce(v_metric.site, d.site)
    into v_driver_name, v_site
  from public.drivers d
  where d.id = v_metric.driver_id;

  v_period_key := coalesce(v_metric.period_end, v_metric.period_start, v_metric.created_at::date);
  v_period_label := coalesce(
    nullif(btrim(v_metric.week_label), ''),
    to_char(v_period_key, 'YYYY-MM-DD'),
    v_metric.id::text
  );

  -- IADC minimum 80%.
  if v_metric.iadc is not null and v_metric.iadc < 80 then
    v_severity := case
      when v_metric.iadc < 60 then 'critical'
      when v_metric.iadc < 70 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'iadc_below_target', 'IADC', 80, v_metric.iadc, v_severity,
      'IADC below 80%',
      coalesce(v_driver_name, 'Driver') || ' is below the 80% IADC target (' || round(v_metric.iadc, 2) || '%).',
      v_metric.id,
      jsonb_build_object('rule','iadc_below_80','target',80)
    )
    on conflict (organization_id, driver_id, site, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  -- FICO / Mentor minimum 815.
  if v_metric.fico is not null and v_metric.fico < 815 then
    v_severity := case
      when v_metric.fico < 750 then 'critical'
      when v_metric.fico < 800 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'fico_below_target', 'FICO', 815, v_metric.fico, v_severity,
      'FICO below 815',
      coalesce(v_driver_name, 'Driver') || ' is below the 815 FICO target (' || round(v_metric.fico, 0) || ').',
      v_metric.id,
      jsonb_build_object('rule','fico_below_815','target',815)
    )
    on conflict (organization_id, driver_id, site, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  -- DCR deterioration compared with the immediately preceding period that contains DCR.
  if v_metric.dcr is not null then
    select dm.dcr,
           coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD'))
      into v_prev_dcr, v_prev_dcr_label
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and coalesce(dm.site, '') = coalesce(v_metric.site, '')
      and dm.id <> v_metric.id
      and dm.dcr is not null
      and coalesce(dm.period_end, dm.period_start, dm.created_at::date) < v_period_key
    order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
    limit 1;

    if v_prev_dcr is not null and (v_prev_dcr - v_metric.dcr) >= 0.50 then
      v_severity := case
        when (v_prev_dcr - v_metric.dcr) >= 2.00 then 'critical'
        when (v_prev_dcr - v_metric.dcr) >= 1.00 then 'high'
        else 'medium'
      end;

      insert into public.performance_alerts (
        organization_id, driver_id, site, period_label, alert_type, metric,
        threshold, actual_value, severity, title, message, source_metric_id, metadata
      ) values (
        v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
        'dcr_drop', 'DCR', v_prev_dcr, v_metric.dcr, v_severity,
        'DCR dropped week over week',
        coalesce(v_driver_name, 'Driver') || ' DCR fell by ' || round(v_prev_dcr - v_metric.dcr, 2) || ' pp versus ' || coalesce(v_prev_dcr_label, 'the previous period') || '.',
        v_metric.id,
        jsonb_build_object(
          'rule','dcr_drop_0_5pp',
          'previous_value',v_prev_dcr,
          'previous_period',v_prev_dcr_label,
          'drop_pp',round(v_prev_dcr - v_metric.dcr, 2)
        )
      )
      on conflict (organization_id, driver_id, site, period_label, alert_type)
        where driver_id is not null and period_label is not null
      do update set
        site = excluded.site,
        metric = excluded.metric,
        threshold = excluded.threshold,
        actual_value = excluded.actual_value,
        severity = excluded.severity,
        title = excluded.title,
        message = excluded.message,
        source_metric_id = excluded.source_metric_id,
        metadata = excluded.metadata,
        updated_at = now();

      get diagnostics v_count = row_count;
      v_inserted := v_inserted + v_count;
    end if;
  end if;

  -- Repeat concessions: concessions in this period and the immediately preceding period with concession data.
  if coalesce(v_metric.concessions, 0) > 0 then
    select dm.concessions,
           coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD'))
      into v_prev_concessions, v_prev_concessions_label
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and coalesce(dm.site, '') = coalesce(v_metric.site, '')
      and dm.id <> v_metric.id
      and dm.concessions is not null
      and coalesce(dm.period_end, dm.period_start, dm.created_at::date) < v_period_key
    order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
    limit 1;

    if coalesce(v_prev_concessions, 0) > 0 then
      v_severity := case
        when (coalesce(v_prev_concessions,0) + coalesce(v_metric.concessions,0)) >= 5 then 'critical'
        when v_metric.concessions >= 2 or v_prev_concessions >= 2 then 'high'
        else 'medium'
      end;

      insert into public.performance_alerts (
        organization_id, driver_id, site, period_label, alert_type, metric,
        threshold, actual_value, severity, title, message, source_metric_id, metadata
      ) values (
        v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
        'repeat_concessions', 'Concessions', 0, v_metric.concessions, v_severity,
        'Repeat concessions',
        coalesce(v_driver_name, 'Driver') || ' has concessions in consecutive periods (' || round(v_prev_concessions,0) || ' in ' || coalesce(v_prev_concessions_label,'previous') || ', ' || round(v_metric.concessions,0) || ' in ' || v_period_label || ').',
        v_metric.id,
        jsonb_build_object(
          'rule','repeat_concessions',
          'previous_value',v_prev_concessions,
          'previous_period',v_prev_concessions_label,
          'current_value',v_metric.concessions
        )
      )
      on conflict (organization_id, driver_id, site, period_label, alert_type)
        where driver_id is not null and period_label is not null
      do update set
        site = excluded.site,
        metric = excluded.metric,
        threshold = excluded.threshold,
        actual_value = excluded.actual_value,
        severity = excluded.severity,
        title = excluded.title,
        message = excluded.message,
        source_metric_id = excluded.source_metric_id,
        metadata = excluded.metadata,
        updated_at = now();

      get diagnostics v_count = row_count;
      v_inserted := v_inserted + v_count;
    end if;
  end if;

  -- Overall deterioration: score/performance falls in each of the latest 3 distinct periods,
  -- with at least 5 points total decline to avoid tiny-noise alerts.
  with weekly as (
    select
      coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD')) as label,
      max(coalesce(dm.period_end, dm.period_start, dm.created_at::date)) as period_key,
      avg(coalesce(dm.scorecard_score, dm.performance)) as score
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and coalesce(dm.site, '') = coalesce(v_metric.site, '')
      and coalesce(dm.scorecard_score, dm.performance) is not null
    group by 1
  ), recent as (
    select label, period_key, score
    from weekly
    order by period_key desc
    limit 3
  )
  select array_agg(score order by period_key desc), array_agg(label order by period_key desc)
    into v_scores, v_score_labels
  from recent;

  if coalesce(array_length(v_scores,1),0) = 3
     and v_scores[1] < v_scores[2]
     and v_scores[2] < v_scores[3]
     and (v_scores[3] - v_scores[1]) >= 5
     and v_score_labels[1] = v_period_label then

    v_total_drop := v_scores[3] - v_scores[1];
    v_severity := case
      when v_total_drop >= 20 then 'critical'
      when v_total_drop >= 10 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'performance_deterioration', 'Performance', v_scores[3], v_scores[1], v_severity,
      '3-period performance deterioration',
      coalesce(v_driver_name, 'Driver') || ' has declined across 3 consecutive reporting periods by ' || round(v_total_drop,2) || ' points.',
      v_metric.id,
      jsonb_build_object(
        'rule','three_period_deterioration',
        'scores',to_jsonb(v_scores),
        'periods',to_jsonb(v_score_labels),
        'total_drop',round(v_total_drop,2)
      )
    )
    on conflict (organization_id, driver_id, site, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  return v_inserted;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_automation_rules(p_organization_id uuid)
 RETURNS SETOF automation_rules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_workspace_permission(p_organization_id,'view_workflows') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 perform public.ensure_default_automation_rules(p_organization_id);
 return query select * from public.automation_rules where organization_id=p_organization_id order by enabled desc,lower(name);
end; $function$;

CREATE OR REPLACE FUNCTION public.list_notification_routes(p_organization_id uuid)
 RETURNS SETOF workflow_notification_routes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_workspace_permission(p_organization_id,'view_workflows') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 perform public.ensure_default_workflow_config(p_organization_id);
 return query select * from public.workflow_notification_routes where organization_id=p_organization_id order by category,channel,recipient_role;
end; $function$;

CREATE OR REPLACE FUNCTION public.list_team_invites(p_organization_id uuid)
 RETURNS TABLE(token uuid, email text, role text, site_scope text[], status text, created_at timestamp with time zone, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  update public.workspace_invites wi
     set status='expired'
   where wi.organization_id=p_organization_id
     and wi.status='pending'
     and wi.expires_at <= now();

  return query
  select wi.token, wi.email, wi.role, wi.site_scope, wi.status, wi.created_at, wi.expires_at
  from public.workspace_invites wi
  where wi.organization_id = p_organization_id
    and wi.status = 'pending'
  order by wi.created_at desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_my_account_deletion()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_owner_count int; v_email text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if exists(select 1 from public.platform_admins where user_id=auth.uid()) then raise exception 'Platform administrators cannot self-delete. Transfer platform control first.' using errcode='42501'; end if;
 select count(*) into v_owner_count from public.organization_members om where om.user_id=auth.uid() and om.role='owner'
 and not exists(select 1 from public.organization_members other where other.organization_id=om.organization_id and other.user_id<>auth.uid() and other.role='owner');
 if v_owner_count>0 then raise exception 'Transfer workspace ownership before deleting your account.' using errcode='42501'; end if;
 select email into v_email from auth.users where id=auth.uid();
 insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,metadata)
 values(null,auth.uid(),'account_delete_prepared','user',auth.uid()::text,'delete_prepare',jsonb_build_object('email',v_email));
 return jsonb_build_object('allowed',true,'user_id',auth.uid(),'email',v_email);
end $function$;

CREATE OR REPLACE FUNCTION public.request_entity_approval(p_organization_id uuid, p_entity_type text, p_entity_id text, p_request_type text, p_title text, p_detail text DEFAULT NULL::text, p_priority text DEFAULT 'medium'::text, p_driver_id uuid DEFAULT NULL::uuid, p_site text DEFAULT NULL::text, p_dedupe_key text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if nullif(btrim(coalesce(p_site,'')),'') is not null and not private.is_platform_privileged()
     and not private.can_access_site(p_organization_id,p_site) then
    raise exception 'Site not accessible' using errcode='42501';
  end if;
  if p_dedupe_key is not null then
    select id into v_id from public.approval_requests
    where organization_id=p_organization_id and dedupe_key=p_dedupe_key and status='pending'
    limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  insert into public.approval_requests(organization_id,driver_id,site,entity_type,entity_id,request_type,title,detail,priority,status,dedupe_key,requested_by,metadata)
  values (p_organization_id,p_driver_id,nullif(upper(btrim(coalesce(p_site,''))),''),
    p_entity_type,p_entity_id,p_request_type,coalesce(nullif(btrim(p_title),''),'Approval request'),
    nullif(btrim(coalesce(p_detail,'')),''),
    case when p_priority in ('low','medium','high','critical') then p_priority else 'medium' end,
    'pending',p_dedupe_key,(select auth.uid()),coalesce(p_metadata,'{}'::jsonb))
  returning id into v_id;
  perform public.write_audit_event(p_organization_id,'approval_requested','approval_request',v_id::text,'Approval requested',
    p_driver_id,p_site,null,'{}'::jsonb,
    jsonb_build_object('entity_type',p_entity_type,'entity_id',p_entity_id,'request_type',p_request_type,'title',p_title),
    coalesce(p_metadata,'{}'::jsonb));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resend_team_invite(p_organization_id uuid, p_token uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_new uuid:=gen_random_uuid(); v_email text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.platform_admins pa where pa.user_id=auth.uid())
 and not exists(select 1 from public.organization_members om where om.organization_id=p_organization_id and om.user_id=auth.uid() and om.role in ('owner','admin','manager'))
 then raise exception 'Not authorised' using errcode='42501'; end if;
 select email into v_email from public.workspace_invites where organization_id=p_organization_id and token=p_token and status='pending' for update;
 if v_email is null then raise exception 'Pending invitation not found'; end if;
 update public.workspace_invites set token=v_new,created_at=now(),expires_at=now()+interval '14 days' where organization_id=p_organization_id and token=p_token;
 insert into public.audit_events(organization_id,actor_id,event_type,entity_type,entity_id,action,metadata)
 values(p_organization_id,auth.uid(),'team_invite_resent','workspace_invite',v_new::text,'resend',jsonb_build_object('email',v_email));
 return v_new;
end $function$;

CREATE OR REPLACE FUNCTION public.sync_personal_chat_notifications(p_organization_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_user uuid:=(select auth.uid()); v_count int:=0; v_n int:=0;
begin
 if v_user is null or not public.is_workspace_member(p_organization_id) then raise exception 'Not authorised' using errcode='42501'; end if;
 insert into public.notification_events(organization_id,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at)
 select dm.organization_id,'chat','medium','New direct message',coalesce(p.full_name,p.email,'A colleague')||': '||left(dm.body,120),'unread','direct_message',dm.id::text,'dm:'||dm.id::text,'manager-chat',jsonb_build_object('sender_id',dm.sender_id,'recipient_id',dm.recipient_id),now()
 from public.manager_direct_messages dm left join public.profiles p on p.id=dm.sender_id
 where dm.organization_id=p_organization_id and dm.recipient_id=v_user and dm.read_at is null
 on conflict(organization_id,dedupe_key) do nothing;
 get diagnostics v_n=row_count;v_count:=v_count+v_n;
 insert into public.notification_events(organization_id,category,severity,title,message,status,source_type,source_id,dedupe_key,action_target,metadata,updated_at)
 select m.organization_id,'mention','high','You were mentioned',coalesce(p.full_name,p.email,'A colleague')||' mentioned you in Organization Chat.','unread','chat_mention',m.id::text,'mention:'||m.id::text,'manager-chat',jsonb_build_object('message_id',m.message_id,'mentioned_by',m.mentioned_by),now()
 from public.manager_chat_mentions m left join public.profiles p on p.id=m.mentioned_by
 where m.organization_id=p_organization_id and m.mentioned_user_id=v_user and m.read_at is null
 on conflict(organization_id,dedupe_key) do nothing;
 get diagnostics v_n=row_count;v_count:=v_count+v_n;return v_count;
end $function$;

CREATE OR REPLACE FUNCTION public.update_driver_master(p_organization_id uuid, p_driver_id uuid, p_status text DEFAULT NULL::text, p_home_site text DEFAULT NULL::text)
 RETURNS drivers
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.drivers%rowtype;
begin
 if not private.has_org_role(p_organization_id,array['owner','admin','manager']) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_status is not null and p_status not in ('active','inactive','offboarded','terminated','resigned') then raise exception 'Invalid driver status'; end if;
 update public.drivers d set status=coalesce(p_status,d.status),site=coalesce(nullif(upper(btrim(p_home_site)),''),d.site),updated_at=now()
 where d.organization_id=p_organization_id and d.id=p_driver_id returning d.* into v;
 if not found then raise exception 'Driver not found'; end if;
 return v;
end $function$;

CREATE OR REPLACE FUNCTION public.update_notification_status(p_notification_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_row.site is not null and not private.is_platform_privileged()
     and not private.can_access_site(v_row.organization_id,v_row.site) then
    raise exception 'Site not accessible' using errcode='42501';
  end if;
  update public.notification_events
  set status=p_status,
      read_at=case when p_status in ('read','reviewed','dismissed') then coalesce(read_at,now()) else null end,
      reviewed_at=case when p_status='reviewed' then coalesce(reviewed_at,now()) when p_status='unread' then null else reviewed_at end,
      updated_at=now()
  where id=p_notification_id;
end;
$function$;
revoke execute on function public.add_driver_note(p_organization_id uuid, p_driver_id uuid, p_note text, p_note_type text) from public,anon,authenticated,service_role;
grant execute on function public.add_driver_note(p_organization_id uuid, p_driver_id uuid, p_note text, p_note_type text) to authenticated;
grant execute on function public.add_driver_note(p_organization_id uuid, p_driver_id uuid, p_note text, p_note_type text) to service_role;
revoke execute on function public.add_incident_note(p_incident_id uuid, p_note text) from public,anon,authenticated,service_role;
grant execute on function public.add_incident_note(p_incident_id uuid, p_note text) to authenticated;
grant execute on function public.add_incident_note(p_incident_id uuid, p_note text) to service_role;
revoke execute on function public.add_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid, p_display_name text, p_region text) from public,anon,authenticated,service_role;
grant execute on function public.add_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid, p_display_name text, p_region text) to authenticated;
grant execute on function public.add_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid, p_display_name text, p_region text) to service_role;
revoke execute on function public.admin_prepare_user_deletion(p_user_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_prepare_user_deletion(p_user_id uuid) to authenticated;
grant execute on function public.admin_prepare_user_deletion(p_user_id uuid) to service_role;
revoke execute on function public.admin_reset_user_access(p_user_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.admin_reset_user_access(p_user_id uuid) to authenticated;
grant execute on function public.admin_reset_user_access(p_user_id uuid) to service_role;
revoke execute on function public.authenticate_api_key(p_key_hash text, p_required_scope text) from public,anon,authenticated,service_role;
grant execute on function public.authenticate_api_key(p_key_hash text, p_required_scope text) to service_role;
revoke execute on function public.authorize_integration_action(p_organization_id uuid, p_permission text) from public,anon,authenticated,service_role;
grant execute on function public.authorize_integration_action(p_organization_id uuid, p_permission text) to authenticated;
grant execute on function public.authorize_integration_action(p_organization_id uuid, p_permission text) to service_role;
revoke execute on function public.auto_reassess_ai_interventions(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.auto_reassess_ai_interventions(p_organization_id uuid) to authenticated;
grant execute on function public.auto_reassess_ai_interventions(p_organization_id uuid) to service_role;
revoke execute on function public.bulk_mark_drivers_reviewed(p_organization_id uuid, p_driver_ids uuid[], p_week_label text, p_note text) from public,anon,authenticated,service_role;
grant execute on function public.bulk_mark_drivers_reviewed(p_organization_id uuid, p_driver_ids uuid[], p_week_label text, p_note text) to authenticated;
grant execute on function public.bulk_mark_drivers_reviewed(p_organization_id uuid, p_driver_ids uuid[], p_week_label text, p_note text) to service_role;
revoke execute on function public.bulk_open_coaching_cases(p_organization_id uuid, p_driver_ids uuid[], p_title text, p_reason text, p_metric text, p_priority text, p_week_label text) from public,anon,authenticated,service_role;
grant execute on function public.bulk_open_coaching_cases(p_organization_id uuid, p_driver_ids uuid[], p_title text, p_reason text, p_metric text, p_priority text, p_week_label text) to authenticated;
grant execute on function public.bulk_open_coaching_cases(p_organization_id uuid, p_driver_ids uuid[], p_title text, p_reason text, p_metric text, p_priority text, p_week_label text) to service_role;
revoke execute on function public.claim_action_center_item(p_entity_type text, p_entity_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.claim_action_center_item(p_entity_type text, p_entity_id uuid) to authenticated;
grant execute on function public.claim_action_center_item(p_entity_type text, p_entity_id uuid) to service_role;
revoke execute on function public.claim_delivery_messages(p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.claim_delivery_messages(p_limit integer) to service_role;
revoke execute on function public.claim_webhook_deliveries(p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.claim_webhook_deliveries(p_limit integer) to service_role;
revoke execute on function public.classify_mentor_unmatched_record(p_organization_id uuid, p_record_id uuid, p_status text) from public,anon,authenticated,service_role;
grant execute on function public.classify_mentor_unmatched_record(p_organization_id uuid, p_record_id uuid, p_status text) to authenticated;
grant execute on function public.classify_mentor_unmatched_record(p_organization_id uuid, p_record_id uuid, p_status text) to service_role;
revoke execute on function public.cleanup_stale_notification_events(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.cleanup_stale_notification_events(p_organization_id uuid) to authenticated;
grant execute on function public.cleanup_stale_notification_events(p_organization_id uuid) to service_role;
revoke execute on function public.complete_delivery_message(p_queue_id uuid, p_connection_id uuid, p_success boolean, p_response_status integer, p_error text) from public,anon,authenticated,service_role;
grant execute on function public.complete_delivery_message(p_queue_id uuid, p_connection_id uuid, p_success boolean, p_response_status integer, p_error text) to service_role;
revoke execute on function public.complete_webhook_delivery(p_delivery_id uuid, p_success boolean, p_response_status integer, p_response_body text, p_error text) from public,anon,authenticated,service_role;
grant execute on function public.complete_webhook_delivery(p_delivery_id uuid, p_success boolean, p_response_status integer, p_response_body text, p_error text) to service_role;
revoke execute on function public.complete_workflow_step(p_step_id uuid, p_notes text) from public,anon,authenticated,service_role;
grant execute on function public.complete_workflow_step(p_step_id uuid, p_notes text) to authenticated;
grant execute on function public.complete_workflow_step(p_step_id uuid, p_notes text) to service_role;
revoke execute on function public.create_ai_intervention_task(p_organization_id uuid, p_driver_id uuid, p_site text, p_signal_key text, p_title text, p_detail text, p_priority text, p_due_hours integer, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.create_ai_intervention_task(p_organization_id uuid, p_driver_id uuid, p_site text, p_signal_key text, p_title text, p_detail text, p_priority text, p_due_hours integer, p_metadata jsonb) to authenticated;
grant execute on function public.create_ai_intervention_task(p_organization_id uuid, p_driver_id uuid, p_site text, p_signal_key text, p_title text, p_detail text, p_priority text, p_due_hours integer, p_metadata jsonb) to service_role;
revoke execute on function public.create_api_key_record(p_organization_id uuid, p_name text, p_key_prefix text, p_key_hash text, p_scopes text[], p_rate_limit_per_hour integer, p_expires_at timestamp with time zone) from public,anon,authenticated,service_role;
grant execute on function public.create_api_key_record(p_organization_id uuid, p_name text, p_key_prefix text, p_key_hash text, p_scopes text[], p_rate_limit_per_hour integer, p_expires_at timestamp with time zone) to authenticated;
grant execute on function public.create_api_key_record(p_organization_id uuid, p_name text, p_key_prefix text, p_key_hash text, p_scopes text[], p_rate_limit_per_hour integer, p_expires_at timestamp with time zone) to service_role;
revoke execute on function public.create_enterprise_portfolio(p_name text, p_initial_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.create_enterprise_portfolio(p_name text, p_initial_organization_id uuid) to authenticated;
grant execute on function public.create_enterprise_portfolio(p_name text, p_initial_organization_id uuid) to service_role;
revoke execute on function public.create_incident_from_feedback(p_organization_id uuid, p_feedback_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.create_incident_from_feedback(p_organization_id uuid, p_feedback_id uuid) to authenticated;
grant execute on function public.create_incident_from_feedback(p_organization_id uuid, p_feedback_id uuid) to service_role;
revoke execute on function public.create_manager_task_from_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_source_type text, p_source_id text, p_dedupe_key text, p_title text, p_detail text, p_priority text, p_due_at timestamp with time zone, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.create_manager_task_from_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_source_type text, p_source_id text, p_dedupe_key text, p_title text, p_detail text, p_priority text, p_due_at timestamp with time zone, p_metadata jsonb) to authenticated;
grant execute on function public.create_manager_task_from_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_source_type text, p_source_id text, p_dedupe_key text, p_title text, p_detail text, p_priority text, p_due_at timestamp with time zone, p_metadata jsonb) to service_role;
revoke execute on function public.create_operational_incident(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_tracking_id text, p_incident_type text, p_severity text, p_title text, p_description text, p_source_type text, p_source_id text, p_occurred_at timestamp with time zone, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.create_operational_incident(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_tracking_id text, p_incident_type text, p_severity text, p_title text, p_description text, p_source_type text, p_source_id text, p_occurred_at timestamp with time zone, p_metadata jsonb) to authenticated;
grant execute on function public.create_operational_incident(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_tracking_id text, p_incident_type text, p_severity text, p_title text, p_description text, p_source_type text, p_source_id text, p_occurred_at timestamp with time zone, p_metadata jsonb) to service_role;
revoke execute on function public.decide_approval_request(p_approval_id uuid, p_decision text, p_note text) from public,anon,authenticated,service_role;
grant execute on function public.decide_approval_request(p_approval_id uuid, p_decision text, p_note text) to authenticated;
grant execute on function public.decide_approval_request(p_approval_id uuid, p_decision text, p_note text) to service_role;
revoke execute on function public.delete_delivery_connection(p_connection_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_delivery_connection(p_connection_id uuid) to authenticated;
grant execute on function public.delete_delivery_connection(p_connection_id uuid) to service_role;
revoke execute on function public.delete_kpi_policy(p_policy_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_kpi_policy(p_policy_id uuid) to authenticated;
grant execute on function public.delete_kpi_policy(p_policy_id uuid) to service_role;
revoke execute on function public.delete_webhook_endpoint(p_endpoint_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_webhook_endpoint(p_endpoint_id uuid) to authenticated;
grant execute on function public.delete_webhook_endpoint(p_endpoint_id uuid) to service_role;
revoke execute on function public.emit_webhook_event(p_organization_id uuid, p_event_type text, p_event_key text, p_source_type text, p_source_id text, p_payload jsonb) from public,anon,authenticated,service_role;
grant execute on function public.emit_webhook_event(p_organization_id uuid, p_event_type text, p_event_key text, p_source_type text, p_source_id text, p_payload jsonb) to service_role;
revoke execute on function public.ensure_default_automation_rules(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.ensure_default_automation_rules(p_organization_id uuid) to authenticated;
grant execute on function public.ensure_default_automation_rules(p_organization_id uuid) to service_role;
revoke execute on function public.ensure_default_workflow_config(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.ensure_default_workflow_config(p_organization_id uuid) to authenticated;
grant execute on function public.ensure_default_workflow_config(p_organization_id uuid) to service_role;
revoke execute on function public.evaluate_coaching_case_improvement(p_case_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.evaluate_coaching_case_improvement(p_case_id uuid) to authenticated;
grant execute on function public.evaluate_coaching_case_improvement(p_case_id uuid) to service_role;
revoke execute on function public.generate_driver_alerts_for_metric(p_metric_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.generate_driver_alerts_for_metric(p_metric_id uuid) to service_role;
revoke execute on function public.get_integration_delivery_health(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_integration_delivery_health(p_organization_id uuid) to authenticated;
grant execute on function public.get_integration_delivery_health(p_organization_id uuid) to service_role;
revoke execute on function public.get_organization_branding(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_branding(p_organization_id uuid) to authenticated;
grant execute on function public.get_organization_branding(p_organization_id uuid) to service_role;
revoke execute on function public.get_reliability_snapshot(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_reliability_snapshot(p_organization_id uuid) to authenticated;
grant execute on function public.get_reliability_snapshot(p_organization_id uuid) to service_role;
revoke execute on function public.is_workspace_member(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.is_workspace_member(p_organization_id uuid) to authenticated;
grant execute on function public.is_workspace_member(p_organization_id uuid) to service_role;
revoke execute on function public.list_action_center_v2(p_organization_id uuid, p_site text, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_action_center_v2(p_organization_id uuid, p_site text, p_limit integer) to authenticated;
grant execute on function public.list_action_center_v2(p_organization_id uuid, p_site text, p_limit integer) to service_role;
revoke execute on function public.list_api_keys(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_api_keys(p_organization_id uuid) to authenticated;
grant execute on function public.list_api_keys(p_organization_id uuid) to service_role;
revoke execute on function public.list_api_usage(p_organization_id uuid, p_hours integer) from public,anon,authenticated,service_role;
grant execute on function public.list_api_usage(p_organization_id uuid, p_hours integer) to authenticated;
grant execute on function public.list_api_usage(p_organization_id uuid, p_hours integer) to service_role;
revoke execute on function public.list_approval_requests(p_organization_id uuid, p_status text, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_approval_requests(p_organization_id uuid, p_status text, p_limit integer) to authenticated;
grant execute on function public.list_approval_requests(p_organization_id uuid, p_status text, p_limit integer) to service_role;
revoke execute on function public.list_audit_events(p_organization_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_audit_events(p_organization_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_audit_events(p_organization_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_automation_rules(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_automation_rules(p_organization_id uuid) to authenticated;
grant execute on function public.list_automation_rules(p_organization_id uuid) to service_role;
revoke execute on function public.list_automation_runs(p_organization_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_automation_runs(p_organization_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_automation_runs(p_organization_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_coaching_assignees(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_coaching_assignees(p_organization_id uuid) to authenticated;
grant execute on function public.list_coaching_assignees(p_organization_id uuid) to service_role;
revoke execute on function public.list_delivery_connections(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_delivery_connections(p_organization_id uuid) to authenticated;
grant execute on function public.list_delivery_connections(p_organization_id uuid) to service_role;
revoke execute on function public.list_driver_notes(p_organization_id uuid, p_driver_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_driver_notes(p_organization_id uuid, p_driver_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_driver_notes(p_organization_id uuid, p_driver_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_incident_assignees(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_incident_assignees(p_organization_id uuid) to authenticated;
grant execute on function public.list_incident_assignees(p_organization_id uuid) to service_role;
revoke execute on function public.list_incident_notes(p_incident_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_incident_notes(p_incident_id uuid) to authenticated;
grant execute on function public.list_incident_notes(p_incident_id uuid) to service_role;
revoke execute on function public.list_integration_health(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_integration_health(p_organization_id uuid) to authenticated;
grant execute on function public.list_integration_health(p_organization_id uuid) to service_role;
revoke execute on function public.list_kpi_policies(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_kpi_policies(p_organization_id uuid) to authenticated;
grant execute on function public.list_kpi_policies(p_organization_id uuid) to service_role;
revoke execute on function public.list_manager_tasks(p_organization_id uuid, p_status text, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_manager_tasks(p_organization_id uuid, p_status text, p_limit integer) to authenticated;
grant execute on function public.list_manager_tasks(p_organization_id uuid, p_status text, p_limit integer) to service_role;
revoke execute on function public.list_metric_overrides(p_organization_id uuid, p_status text) from public,anon,authenticated,service_role;
grant execute on function public.list_metric_overrides(p_organization_id uuid, p_status text) to authenticated;
grant execute on function public.list_metric_overrides(p_organization_id uuid, p_status text) to service_role;
revoke execute on function public.list_my_portfolios() from public,anon,authenticated,service_role;
grant execute on function public.list_my_portfolios() to authenticated;
grant execute on function public.list_my_portfolios() to service_role;
revoke execute on function public.list_my_workspaces() from public,anon,authenticated,service_role;
grant execute on function public.list_my_workspaces() to authenticated;
grant execute on function public.list_my_workspaces() to service_role;
revoke execute on function public.list_notification_routes(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_notification_routes(p_organization_id uuid) to authenticated;
grant execute on function public.list_notification_routes(p_organization_id uuid) to service_role;
revoke execute on function public.list_operational_incidents(p_organization_id uuid, p_status text, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_operational_incidents(p_organization_id uuid, p_status text, p_limit integer) to authenticated;
grant execute on function public.list_operational_incidents(p_organization_id uuid, p_status text, p_limit integer) to service_role;
revoke execute on function public.list_organization_hierarchy(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_organization_hierarchy(p_organization_id uuid) to authenticated;
grant execute on function public.list_organization_hierarchy(p_organization_id uuid) to service_role;
revoke execute on function public.list_portfolio_benchmark(p_portfolio_id uuid, p_week_label text) from public,anon,authenticated,service_role;
grant execute on function public.list_portfolio_benchmark(p_portfolio_id uuid, p_week_label text) to authenticated;
grant execute on function public.list_portfolio_benchmark(p_portfolio_id uuid, p_week_label text) to service_role;
revoke execute on function public.list_portfolio_organizations(p_portfolio_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_portfolio_organizations(p_portfolio_id uuid) to authenticated;
grant execute on function public.list_portfolio_organizations(p_portfolio_id uuid) to service_role;
revoke execute on function public.list_portfolio_weeks(p_portfolio_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_portfolio_weeks(p_portfolio_id uuid) to authenticated;
grant execute on function public.list_portfolio_weeks(p_portfolio_id uuid) to service_role;
revoke execute on function public.list_reliability_checks(p_organization_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_reliability_checks(p_organization_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_reliability_checks(p_organization_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_report_snapshots(p_organization_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_report_snapshots(p_organization_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_report_snapshots(p_organization_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_team_invites(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_team_invites(p_organization_id uuid) to authenticated;
grant execute on function public.list_team_invites(p_organization_id uuid) to service_role;
revoke execute on function public.list_webhook_deliveries(p_organization_id uuid, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_webhook_deliveries(p_organization_id uuid, p_limit integer) to authenticated;
grant execute on function public.list_webhook_deliveries(p_organization_id uuid, p_limit integer) to service_role;
revoke execute on function public.list_webhook_endpoints(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_webhook_endpoints(p_organization_id uuid) to authenticated;
grant execute on function public.list_webhook_endpoints(p_organization_id uuid) to service_role;
revoke execute on function public.list_workflow_instances(p_organization_id uuid, p_status text, p_limit integer) from public,anon,authenticated,service_role;
grant execute on function public.list_workflow_instances(p_organization_id uuid, p_status text, p_limit integer) to authenticated;
grant execute on function public.list_workflow_instances(p_organization_id uuid, p_status text, p_limit integer) to service_role;
revoke execute on function public.list_workflow_playbooks(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_workflow_playbooks(p_organization_id uuid) to authenticated;
grant execute on function public.list_workflow_playbooks(p_organization_id uuid) to service_role;
revoke execute on function public.list_workflow_sla_policies(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_workflow_sla_policies(p_organization_id uuid) to authenticated;
grant execute on function public.list_workflow_sla_policies(p_organization_id uuid) to service_role;
revoke execute on function public.list_workspace_permissions(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_workspace_permissions(p_organization_id uuid) to authenticated;
grant execute on function public.list_workspace_permissions(p_organization_id uuid) to service_role;
revoke execute on function public.mark_all_notifications_read(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.mark_all_notifications_read(p_organization_id uuid) to authenticated;
grant execute on function public.mark_all_notifications_read(p_organization_id uuid) to service_role;
revoke execute on function public.mark_delivery_connection_test(p_connection_id uuid, p_success boolean, p_error text) from public,anon,authenticated,service_role;
grant execute on function public.mark_delivery_connection_test(p_connection_id uuid, p_success boolean, p_error text) to service_role;
revoke execute on function public.open_coaching_case_direct(p_organization_id uuid, p_driver_id uuid, p_title text, p_reason text, p_metric text, p_priority text, p_period_label text, p_signal_key text, p_template_id text, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.open_coaching_case_direct(p_organization_id uuid, p_driver_id uuid, p_title text, p_reason text, p_metric text, p_priority text, p_period_label text, p_signal_key text, p_template_id text, p_metadata jsonb) to authenticated;
grant execute on function public.open_coaching_case_direct(p_organization_id uuid, p_driver_id uuid, p_title text, p_reason text, p_metric text, p_priority text, p_period_label text, p_signal_key text, p_template_id text, p_metadata jsonb) to service_role;
revoke execute on function public.prepare_my_account_deletion() from public,anon,authenticated,service_role;
grant execute on function public.prepare_my_account_deletion() to authenticated;
grant execute on function public.prepare_my_account_deletion() to service_role;
revoke execute on function public.preview_import_rollback(p_import_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.preview_import_rollback(p_import_id uuid) to authenticated;
grant execute on function public.preview_import_rollback(p_import_id uuid) to service_role;
revoke execute on function public.record_api_request_result(p_api_key_id uuid, p_error boolean, p_bytes_out bigint) from public,anon,authenticated,service_role;
grant execute on function public.record_api_request_result(p_api_key_id uuid, p_error boolean, p_bytes_out bigint) to service_role;
revoke execute on function public.refresh_manager_tasks(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.refresh_manager_tasks(p_organization_id uuid) to authenticated;
grant execute on function public.refresh_manager_tasks(p_organization_id uuid) to service_role;
revoke execute on function public.refresh_sla_escalations(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.refresh_sla_escalations(p_organization_id uuid) to service_role;
revoke execute on function public.remove_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.remove_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid) to authenticated;
grant execute on function public.remove_portfolio_organization(p_portfolio_id uuid, p_organization_id uuid) to service_role;
revoke execute on function public.request_action_close_approval(p_entity_type text, p_entity_id uuid, p_note text) from public,anon,authenticated,service_role;
grant execute on function public.request_action_close_approval(p_entity_type text, p_entity_id uuid, p_note text) to authenticated;
grant execute on function public.request_action_close_approval(p_entity_type text, p_entity_id uuid, p_note text) to service_role;
revoke execute on function public.request_entity_approval(p_organization_id uuid, p_entity_type text, p_entity_id text, p_request_type text, p_title text, p_detail text, p_priority text, p_driver_id uuid, p_site text, p_dedupe_key text, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.request_entity_approval(p_organization_id uuid, p_entity_type text, p_entity_id text, p_request_type text, p_title text, p_detail text, p_priority text, p_driver_id uuid, p_site text, p_dedupe_key text, p_metadata jsonb) to authenticated;
grant execute on function public.request_entity_approval(p_organization_id uuid, p_entity_type text, p_entity_id text, p_request_type text, p_title text, p_detail text, p_priority text, p_driver_id uuid, p_site text, p_dedupe_key text, p_metadata jsonb) to service_role;
revoke execute on function public.resend_team_invite(p_organization_id uuid, p_token uuid) from public,anon,authenticated,service_role;
grant execute on function public.resend_team_invite(p_organization_id uuid, p_token uuid) to authenticated;
grant execute on function public.resend_team_invite(p_organization_id uuid, p_token uuid) to service_role;
revoke execute on function public.reset_driver_metric_override(p_override_id uuid, p_reason text) from public,anon,authenticated,service_role;
grant execute on function public.reset_driver_metric_override(p_override_id uuid, p_reason text) to authenticated;
grant execute on function public.reset_driver_metric_override(p_override_id uuid, p_reason text) to service_role;
revoke execute on function public.review_manager_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_signal_key text, p_title text, p_note text) from public,anon,authenticated,service_role;
grant execute on function public.review_manager_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_signal_key text, p_title text, p_note text) to authenticated;
grant execute on function public.review_manager_signal(p_organization_id uuid, p_driver_id uuid, p_site text, p_week_label text, p_signal_key text, p_title text, p_note text) to service_role;
revoke execute on function public.revoke_api_key(p_api_key_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.revoke_api_key(p_api_key_id uuid) to authenticated;
grant execute on function public.revoke_api_key(p_api_key_id uuid) to service_role;
revoke execute on function public.rollback_import_v2(p_import_id uuid, p_reason text) from public,anon,authenticated,service_role;
grant execute on function public.rollback_import_v2(p_import_id uuid, p_reason text) to authenticated;
grant execute on function public.rollback_import_v2(p_import_id uuid, p_reason text) to service_role;
revoke execute on function public.run_automation_engine(p_organization_id uuid, p_force boolean, p_source text) from public,anon,authenticated,service_role;
grant execute on function public.run_automation_engine(p_organization_id uuid, p_force boolean, p_source text) to service_role;
revoke execute on function public.run_automation_rule(p_rule_id uuid, p_force boolean) from public,anon,authenticated,service_role;
grant execute on function public.run_automation_rule(p_rule_id uuid, p_force boolean) to service_role;
revoke execute on function public.run_due_automations_system() from public,anon,authenticated,service_role;
grant execute on function public.run_due_automations_system() to service_role;
revoke execute on function public.save_reliability_check(p_organization_id uuid, p_overall_status text, p_snapshot jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_reliability_check(p_organization_id uuid, p_overall_status text, p_snapshot jsonb) to authenticated;
grant execute on function public.save_reliability_check(p_organization_id uuid, p_overall_status text, p_snapshot jsonb) to service_role;
revoke execute on function public.save_report_snapshot(p_organization_id uuid, p_report_type text, p_title text, p_site text, p_week_label text, p_filters jsonb, p_sections jsonb, p_summary jsonb, p_payload jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_report_snapshot(p_organization_id uuid, p_report_type text, p_title text, p_site text, p_week_label text, p_filters jsonb, p_sections jsonb, p_summary jsonb, p_payload jsonb) to authenticated;
grant execute on function public.save_report_snapshot(p_organization_id uuid, p_report_type text, p_title text, p_site text, p_week_label text, p_filters jsonb, p_sections jsonb, p_summary jsonb, p_payload jsonb) to service_role;
revoke execute on function public.set_automation_rule_enabled(p_rule_id uuid, p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_automation_rule_enabled(p_rule_id uuid, p_enabled boolean) to authenticated;
grant execute on function public.set_automation_rule_enabled(p_rule_id uuid, p_enabled boolean) to service_role;
revoke execute on function public.set_driver_metric_override(p_organization_id uuid, p_driver_id uuid, p_week_label text, p_metric_key text, p_override_value numeric, p_reason text) from public,anon,authenticated,service_role;
grant execute on function public.set_driver_metric_override(p_organization_id uuid, p_driver_id uuid, p_week_label text, p_metric_key text, p_override_value numeric, p_reason text) to authenticated;
grant execute on function public.set_driver_metric_override(p_organization_id uuid, p_driver_id uuid, p_week_label text, p_metric_key text, p_override_value numeric, p_reason text) to service_role;
revoke execute on function public.start_playbook_workflow(p_organization_id uuid, p_playbook_key text, p_driver_id uuid, p_site text, p_week_label text, p_title text, p_source_type text, p_source_id text, p_dedupe_key text, p_assigned_to uuid, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.start_playbook_workflow(p_organization_id uuid, p_playbook_key text, p_driver_id uuid, p_site text, p_week_label text, p_title text, p_source_type text, p_source_id text, p_dedupe_key text, p_assigned_to uuid, p_metadata jsonb) to authenticated;
grant execute on function public.start_playbook_workflow(p_organization_id uuid, p_playbook_key text, p_driver_id uuid, p_site text, p_week_label text, p_title text, p_source_type text, p_source_id text, p_dedupe_key text, p_assigned_to uuid, p_metadata jsonb) to service_role;
revoke execute on function public.sync_personal_chat_notifications(p_organization_id uuid) from public,anon,authenticated,service_role;
grant execute on function public.sync_personal_chat_notifications(p_organization_id uuid) to anon;
grant execute on function public.sync_personal_chat_notifications(p_organization_id uuid) to authenticated;
grant execute on function public.sync_personal_chat_notifications(p_organization_id uuid) to service_role;
revoke execute on function public.update_driver_master(p_organization_id uuid, p_driver_id uuid, p_status text, p_home_site text) from public,anon,authenticated,service_role;
grant execute on function public.update_driver_master(p_organization_id uuid, p_driver_id uuid, p_status text, p_home_site text) to authenticated;
grant execute on function public.update_driver_master(p_organization_id uuid, p_driver_id uuid, p_status text, p_home_site text) to service_role;
revoke execute on function public.update_integration_config(p_organization_id uuid, p_source_key text, p_enabled boolean, p_expected_frequency_hours integer, p_criticality text) from public,anon,authenticated,service_role;
grant execute on function public.update_integration_config(p_organization_id uuid, p_source_key text, p_enabled boolean, p_expected_frequency_hours integer, p_criticality text) to authenticated;
grant execute on function public.update_integration_config(p_organization_id uuid, p_source_key text, p_enabled boolean, p_expected_frequency_hours integer, p_criticality text) to service_role;
revoke execute on function public.update_manager_task(p_task_id uuid, p_status text, p_assigned_to uuid, p_due_at timestamp with time zone, p_detail text) from public,anon,authenticated,service_role;
grant execute on function public.update_manager_task(p_task_id uuid, p_status text, p_assigned_to uuid, p_due_at timestamp with time zone, p_detail text) to authenticated;
grant execute on function public.update_manager_task(p_task_id uuid, p_status text, p_assigned_to uuid, p_due_at timestamp with time zone, p_detail text) to service_role;
revoke execute on function public.update_member_permission_overrides(p_organization_id uuid, p_user_id uuid, p_permissions jsonb) from public,anon,authenticated,service_role;
grant execute on function public.update_member_permission_overrides(p_organization_id uuid, p_user_id uuid, p_permissions jsonb) to authenticated;
grant execute on function public.update_member_permission_overrides(p_organization_id uuid, p_user_id uuid, p_permissions jsonb) to service_role;
revoke execute on function public.update_notification_status(p_notification_id uuid, p_status text) from public,anon,authenticated,service_role;
grant execute on function public.update_notification_status(p_notification_id uuid, p_status text) to authenticated;
grant execute on function public.update_notification_status(p_notification_id uuid, p_status text) to service_role;
revoke execute on function public.update_operational_incident(p_incident_id uuid, p_status text, p_severity text, p_assigned_to uuid, p_due_at timestamp with time zone, p_root_cause text, p_outcome text, p_description text) from public,anon,authenticated,service_role;
grant execute on function public.update_operational_incident(p_incident_id uuid, p_status text, p_severity text, p_assigned_to uuid, p_due_at timestamp with time zone, p_root_cause text, p_outcome text, p_description text) to authenticated;
grant execute on function public.update_operational_incident(p_incident_id uuid, p_status text, p_severity text, p_assigned_to uuid, p_due_at timestamp with time zone, p_root_cause text, p_outcome text, p_description text) to service_role;
revoke execute on function public.update_organization_branding(p_organization_id uuid, p_brand_name text, p_accent_color text, p_secondary_color text, p_logo_url text, p_footer_text text, p_show_metrixiq_brand boolean) from public,anon,authenticated,service_role;
grant execute on function public.update_organization_branding(p_organization_id uuid, p_brand_name text, p_accent_color text, p_secondary_color text, p_logo_url text, p_footer_text text, p_show_metrixiq_brand boolean) to authenticated;
grant execute on function public.update_organization_branding(p_organization_id uuid, p_brand_name text, p_accent_color text, p_secondary_color text, p_logo_url text, p_footer_text text, p_show_metrixiq_brand boolean) to service_role;
revoke execute on function public.upsert_automation_rule(p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer) from public,anon,authenticated,service_role;
grant execute on function public.upsert_automation_rule(p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer) to authenticated;
grant execute on function public.upsert_automation_rule(p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer) to service_role;
revoke execute on function public.upsert_delivery_connection_record(p_organization_id uuid, p_connection_id uuid, p_name text, p_channel text, p_provider text, p_config_ciphertext text, p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_delivery_connection_record(p_organization_id uuid, p_connection_id uuid, p_name text, p_channel text, p_provider text, p_config_ciphertext text, p_enabled boolean) to authenticated;
grant execute on function public.upsert_delivery_connection_record(p_organization_id uuid, p_connection_id uuid, p_name text, p_channel text, p_provider text, p_config_ciphertext text, p_enabled boolean) to service_role;
revoke execute on function public.upsert_kpi_policy(p_organization_id uuid, p_site text, p_metric text, p_target numeric, p_direction text, p_warning_margin numeric, p_unit text, p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_kpi_policy(p_organization_id uuid, p_site text, p_metric text, p_target numeric, p_direction text, p_warning_margin numeric, p_unit text, p_enabled boolean) to authenticated;
grant execute on function public.upsert_kpi_policy(p_organization_id uuid, p_site text, p_metric text, p_target numeric, p_direction text, p_warning_margin numeric, p_unit text, p_enabled boolean) to service_role;
revoke execute on function public.upsert_notification_route(p_organization_id uuid, p_category text, p_minimum_severity text, p_channel text, p_recipient_role text, p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_notification_route(p_organization_id uuid, p_category text, p_minimum_severity text, p_channel text, p_recipient_role text, p_enabled boolean) to authenticated;
grant execute on function public.upsert_notification_route(p_organization_id uuid, p_category text, p_minimum_severity text, p_channel text, p_recipient_role text, p_enabled boolean) to service_role;
revoke execute on function public.upsert_organization_site_profile(p_organization_id uuid, p_site text, p_display_name text, p_region text, p_country text, p_active boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_organization_site_profile(p_organization_id uuid, p_site text, p_display_name text, p_region text, p_country text, p_active boolean) to authenticated;
grant execute on function public.upsert_organization_site_profile(p_organization_id uuid, p_site text, p_display_name text, p_region text, p_country text, p_active boolean) to service_role;
revoke execute on function public.upsert_webhook_endpoint_record(p_organization_id uuid, p_endpoint_id uuid, p_name text, p_url text, p_secret_ciphertext text, p_event_types text[], p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_webhook_endpoint_record(p_organization_id uuid, p_endpoint_id uuid, p_name text, p_url text, p_secret_ciphertext text, p_event_types text[], p_enabled boolean) to authenticated;
grant execute on function public.upsert_webhook_endpoint_record(p_organization_id uuid, p_endpoint_id uuid, p_name text, p_url text, p_secret_ciphertext text, p_event_types text[], p_enabled boolean) to service_role;
revoke execute on function public.upsert_workflow_sla_policy(p_organization_id uuid, p_site text, p_entity_type text, p_priority text, p_acknowledgement_hours integer, p_resolution_hours integer, p_escalation_hours integer, p_enabled boolean) from public,anon,authenticated,service_role;
grant execute on function public.upsert_workflow_sla_policy(p_organization_id uuid, p_site text, p_entity_type text, p_priority text, p_acknowledgement_hours integer, p_resolution_hours integer, p_escalation_hours integer, p_enabled boolean) to authenticated;
grant execute on function public.upsert_workflow_sla_policy(p_organization_id uuid, p_site text, p_entity_type text, p_priority text, p_acknowledgement_hours integer, p_resolution_hours integer, p_escalation_hours integer, p_enabled boolean) to service_role;
revoke execute on function public.write_audit_event(p_organization_id uuid, p_event_type text, p_entity_type text, p_entity_id text, p_action text, p_driver_id uuid, p_site text, p_week_label text, p_before_data jsonb, p_after_data jsonb, p_metadata jsonb) from public,anon,authenticated,service_role;
grant execute on function public.write_audit_event(p_organization_id uuid, p_event_type text, p_entity_type text, p_entity_id text, p_action text, p_driver_id uuid, p_site text, p_week_label text, p_before_data jsonb, p_after_data jsonb, p_metadata jsonb) to authenticated;
grant execute on function public.write_audit_event(p_organization_id uuid, p_event_type text, p_entity_type text, p_entity_id text, p_action text, p_driver_id uuid, p_site text, p_week_label text, p_before_data jsonb, p_after_data jsonb, p_metadata jsonb) to service_role;