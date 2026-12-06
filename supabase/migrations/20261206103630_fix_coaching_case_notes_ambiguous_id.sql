-- Qualify the case id to avoid collision with RETURNS TABLE output parameters.
CREATE OR REPLACE FUNCTION public.list_coaching_case_notes(p_case_id uuid)
 RETURNS TABLE(id uuid, note text, note_type text, author_id uuid, author_name text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org uuid;
  v_driver uuid;
begin
  select c.organization_id,c.driver_id into v_org,v_driver
  from public.coaching_cases c
  where c.id=p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;

  if not private.is_platform_privileged() and (
    not public.is_workspace_member(v_org)
    or not private.can_access_driver(v_org,v_driver)
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  return query
  select n.id,n.note,n.note_type,n.author_id,p.full_name,n.created_at
  from public.coaching_case_notes n
  left join public.profiles p on p.id=n.author_id
  where n.coaching_case_id=p_case_id
  order by n.created_at desc;
end;
$function$
;
