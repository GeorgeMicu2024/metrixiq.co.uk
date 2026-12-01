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
