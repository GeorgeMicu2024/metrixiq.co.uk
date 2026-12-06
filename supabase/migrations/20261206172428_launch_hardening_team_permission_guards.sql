-- Respect explicit team-management permissions and constrain site grants.
CREATE OR REPLACE FUNCTION public.cancel_team_invite(p_organization_id uuid, p_token uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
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

  update public.workspace_invites
     set status='cancelled'
   where organization_id=p_organization_id and token=p_token and status='pending';
  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_team_invite(p_organization_id uuid, p_email text, p_role text DEFAULT 'viewer'::text, p_site_scope text[] DEFAULT '{}'::text[])
 RETURNS TABLE(token uuid, status text, member_user_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_user_id uuid;
  v_token uuid;
  v_sites text[];
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.platform_admins pa where pa.user_id=auth.uid()
  ) and not exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id
      and om.user_id=auth.uid()
      and om.role in ('owner','admin','manager')
  ) then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if v_email='' or position('@' in v_email)<2 then
    raise exception 'Enter a valid email address';
  end if;
  if p_role not in ('manager','dispatcher','viewer') then
    raise exception 'Invalid team role';
  end if;

  select coalesce(
    array_agg(distinct upper(btrim(x))) filter(where btrim(x)<>''),
    '{}'::text[]
  )
  into v_sites
  from unnest(coalesce(p_site_scope,'{}'::text[])) as x;


  if not private.is_platform_privileged() and exists (
    select 1 from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=auth.uid()
      and m.role='manager' and cardinality(m.site_scope)>0
      and (cardinality(v_sites)=0 or not (v_sites <@ m.site_scope))
  ) then
    raise exception 'Cannot grant access outside your assigned sites' using errcode='42501';
  end if;

  -- Only an email-verified Auth account is eligible for immediate membership.
  -- An unverified / invited Auth user stays pending until mailbox verification.
  select p.id
    into v_user_id
  from public.profiles p
  join auth.users au on au.id=p.id
  where lower(p.email)=v_email
    and au.email_confirmed_at is not null
  limit 1;

  if v_user_id is not null then
    if exists (
      select 1 from public.organization_members om
      where om.user_id=v_user_id
        and om.organization_id<>p_organization_id
    ) then
      raise exception 'This account already belongs to another workspace';
    end if;

    insert into public.organization_members(organization_id,user_id,role,site_scope)
    values(p_organization_id,v_user_id,p_role,v_sites)
    on conflict (organization_id,user_id) do update
      set role=excluded.role,site_scope=excluded.site_scope
      where public.organization_members.role not in ('owner','admin');

    if not found then
      raise exception 'Owner/admin roles cannot be changed via invitations' using errcode='42501';
    end if;

    update public.workspace_invites wi
       set status='accepted',accepted_at=now(),accepted_by=v_user_id
     where wi.organization_id=p_organization_id
       and lower(wi.email)=v_email
       and wi.status='pending';

    return query select null::uuid,'accepted'::text,v_user_id;
    return;
  end if;

  update public.workspace_invites wi
     set status='cancelled'
   where wi.organization_id=p_organization_id
     and lower(wi.email)=v_email
     and wi.status='pending';

  insert into public.workspace_invites(
    organization_id,email,role,site_scope,invited_by
  )
  values(
    p_organization_id,v_email,p_role,v_sites,auth.uid()
  )
  returning workspace_invites.token into v_token;

  return query select v_token,'pending'::text,null::uuid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_team_invites(p_organization_id uuid)
 RETURNS TABLE(token uuid, email text, role text, site_scope text[], status text, created_at timestamp with time zone, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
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

CREATE OR REPLACE FUNCTION public.list_team_members(p_organization_id uuid)
 RETURNS TABLE(user_id uuid, email text, full_name text, role text, site_scope text[], joined_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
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

  return query
  select om.user_id, p.email, p.full_name, om.role, coalesce(om.site_scope,'{}'::text[]), om.created_at
  from public.organization_members om
  left join public.profiles p on p.id = om.user_id
  where om.organization_id = p_organization_id
  order by case om.role when 'owner' then 0 when 'admin' then 1 when 'manager' then 2 when 'dispatcher' then 3 else 4 end,
           coalesce(p.full_name,p.email,'');
end;
$function$;

CREATE OR REPLACE FUNCTION public.remove_team_member(p_organization_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
  if auth.uid() = p_user_id then
    raise exception 'You cannot remove your own account from this workspace';
  end if;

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

  if exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id and om.user_id=p_user_id and om.role in ('owner','admin')
  ) and not exists (select 1 from public.platform_admins pa where pa.user_id=auth.uid()) then
    raise exception 'Only the platform owner can remove an owner/admin member';
  end if;

  delete from public.organization_members
   where organization_id=p_organization_id and user_id=p_user_id;
  return found;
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
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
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

CREATE OR REPLACE FUNCTION public.update_team_member(p_organization_id uuid, p_user_id uuid, p_role text, p_site_scope text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_sites text[];
begin
  if not private.has_workspace_permission(p_organization_id,'manage_team') then
    raise exception 'Team management permission required' using errcode='42501';
  end if;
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

  if p_role not in ('manager','dispatcher','viewer') then
    raise exception 'Invalid team role';
  end if;

  if exists (
    select 1 from public.organization_members om
    where om.organization_id=p_organization_id and om.user_id=p_user_id and om.role in ('owner','admin')
  ) and not exists (select 1 from public.platform_admins pa where pa.user_id=auth.uid()) then
    raise exception 'Only the platform owner can modify an owner/admin member';
  end if;

  select coalesce(array_agg(distinct upper(btrim(x))) filter (where btrim(x) <> ''), '{}'::text[])
    into v_sites
  from unnest(coalesce(p_site_scope,'{}'::text[])) as x;


  if not private.is_platform_privileged() and exists (
    select 1 from public.organization_members m
    where m.organization_id=p_organization_id and m.user_id=auth.uid()
      and m.role='manager' and cardinality(m.site_scope)>0
      and (cardinality(v_sites)=0 or not (v_sites <@ m.site_scope))
  ) then
    raise exception 'Cannot grant access outside your assigned sites' using errcode='42501';
  end if;

  update public.organization_members
     set role=p_role, site_scope=v_sites
   where organization_id=p_organization_id and user_id=p_user_id;

  return found;
end;
$function$;
