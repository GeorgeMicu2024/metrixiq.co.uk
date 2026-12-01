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
