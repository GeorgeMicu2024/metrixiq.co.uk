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
