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
