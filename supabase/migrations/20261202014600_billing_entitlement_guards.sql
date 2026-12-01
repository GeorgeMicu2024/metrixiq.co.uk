-- Billing fields may be changed only by authorised server-side routines.
revoke insert, update, truncate, trigger on public.organizations from public, anon, authenticated;
grant insert (name,created_by) on public.organizations to authenticated;
grant update (name) on public.organizations to authenticated;

CREATE OR REPLACE FUNCTION public.get_workspace_access(p_organization_id uuid)
 RETURNS TABLE(organization_id uuid, plan text, effective_plan text, subscription_status text, trial_started_at timestamp with time zone, trial_ends_at timestamp with time zone, onboarding_completed boolean, suspended boolean, suspended_reason text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_organization_id and om.user_id = auth.uid()
  ) and not exists (
    select 1 from public.platform_admins pa where pa.user_id = auth.uid()
  ) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations o
     set plan = 'free',
         subscription_status = 'free',
         trial_ends_at = null,
         billing_updated_at = now(),
         updated_at = now()
   where o.id = p_organization_id
     and o.subscription_status = 'trialing'
     and o.trial_ends_at is not null
     and o.trial_ends_at <= now();

  return query
  select o.id,
         coalesce(o.plan,'free'),
         case
           when o.suspended_at is not null then 'suspended'
           when o.subscription_status = 'trialing' and o.trial_ends_at > now() then 'full'
           when o.subscription_status = 'active' then coalesce(o.plan,'free')
           else 'free'
         end,
         coalesce(o.subscription_status,'free'),
         o.trial_started_at,
         o.trial_ends_at,
         coalesce(o.onboarding_completed,false),
         (o.suspended_at is not null),
         o.suspended_reason
    from public.organizations o
   where o.id = p_organization_id;
end;
$function$;
CREATE OR REPLACE FUNCTION public.choose_free_plan(p_organization_id uuid)
 RETURNS TABLE(plan text, subscription_status text, onboarding_completed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations
     set plan = 'free',
         subscription_status = 'free',
         trial_ends_at = null,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id and stripe_subscription_id is null and public.organizations.subscription_status <> 'active' and suspended_at is null;
  if not found then raise exception 'Workspace cannot change to free'; end if;

  return query select 'free'::text, 'free'::text, true;
end;
$function$;
CREATE OR REPLACE FUNCTION public.start_workspace_trial(p_organization_id uuid)
 RETURNS TABLE(plan text, subscription_status text, trial_ends_at timestamp with time zone, onboarding_completed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_end timestamptz;
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.organizations o
    where o.id = p_organization_id
      and (o.trial_started_at is not null or o.subscription_status in ('trialing','active'))
  ) then
    raise exception 'A trial or paid subscription has already been used for this workspace';
  end if;

  v_end := now() + interval '7 days';

  update public.organizations
     set plan = 'full',
         subscription_status = 'trialing',
         trial_started_at = now(),
         trial_ends_at = v_end,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id
     and public.organizations.trial_started_at is null
     and public.organizations.subscription_status = 'free'
     and stripe_subscription_id is null
     and suspended_at is null;
  if not found then raise exception 'A trial or paid subscription has already been used or workspace unavailable'; end if;

  return query select 'full'::text, 'trialing'::text, v_end, true;
end;
$function$;
CREATE OR REPLACE FUNCTION public.get_my_effective_permissions(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when private.is_platform_privileged() then private.permission_defaults('owner')
    else coalesce(
      (
        select private.permission_defaults(m.role) ||
          case when m.role='manager' and exists(select 1 from public.organizations org where org.id=m.organization_id and org.created_by=m.user_id)
            then jsonb_build_object('view_billing',true) else '{}'::jsonb end || coalesce(o.permissions,'{}'::jsonb)
        from public.organization_members m
        left join public.member_permission_overrides o
          on o.organization_id=m.organization_id and o.user_id=m.user_id
        where m.organization_id=p_organization_id and m.user_id=(select auth.uid())
      ),
      '{}'::jsonb
    )
  end;
$function$;
revoke execute on function public.get_workspace_access(uuid),public.choose_free_plan(uuid),public.start_workspace_trial(uuid),public.get_my_effective_permissions(uuid) from public,anon;
grant execute on function public.get_workspace_access(uuid),public.choose_free_plan(uuid),public.start_workspace_trial(uuid),public.get_my_effective_permissions(uuid) to authenticated;
