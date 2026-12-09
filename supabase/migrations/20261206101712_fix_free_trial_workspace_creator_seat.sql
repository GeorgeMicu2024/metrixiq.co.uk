-- Initial workspace creation is not an additional team seat. Preserve scoped manager role and paid team restrictions.
CREATE OR REPLACE FUNCTION private.enforce_team_seat_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit integer;
  v_email text;
  v_user uuid;
begin
  if private.is_platform_privileged() then return new; end if;

  if tg_table_name = 'organization_members' then
    if new.role = 'owner' then return new; end if;
    -- Initial self-created workspace membership is not an invited team seat.
    if new.role = 'manager'
       and new.user_id = (select auth.uid())
       and exists (select 1 from public.organizations o where o.id = new.organization_id and o.created_by = new.user_id)
       and not exists (select 1 from public.organization_members om where om.organization_id = new.organization_id) then
      return new;
    end if;
    -- Updates of an existing member (role or site changes) are always fine.
    if exists (select 1 from public.organization_members om
                where om.organization_id = new.organization_id and om.user_id = new.user_id) then
      return new;
    end if;
    v_user := new.user_id;
    select lower(p.email) into v_email from public.profiles p where p.id = new.user_id;
  else
    if coalesce(new.status, 'pending') <> 'pending' then return new; end if;
    v_email := lower(new.email);
  end if;

  v_limit := private.team_seat_limit(new.organization_id);
  if v_limit is null then return new; end if;

  if private.team_seats_used(new.organization_id, v_email, v_user) >= v_limit then
    if v_limit = 0 then
      raise exception 'Team access starts on the Starter plan. Choose a plan to invite your team.' using errcode = 'P0001';
    end if;
    raise exception 'The Starter plan includes % team members besides the owner. Upgrade to Professional for unlimited team members.', v_limit using errcode = 'P0001';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.team_seats_used(p_organization_id uuid, p_skip_email text, p_skip_user uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (
    select count(*)::int
      from public.organization_members om
      left join public.profiles p on p.id = om.user_id
     where om.organization_id = p_organization_id
       and om.role <> 'owner'
       and not exists (select 1 from public.organizations o where o.id = om.organization_id and o.created_by = om.user_id)
       and om.user_id is distinct from p_skip_user
       and lower(coalesce(p.email, '')) is distinct from lower(coalesce(p_skip_email, '~'))
  ) + (
    select count(*)::int
      from public.workspace_invites wi
     where wi.organization_id = p_organization_id
       and wi.status = 'pending'
       and wi.expires_at > now()
       and lower(wi.email) is distinct from lower(coalesce(p_skip_email, '~'))
  );
$function$
;
