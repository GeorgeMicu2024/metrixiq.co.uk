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
