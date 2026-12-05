-- 1) Free trial goes from 7 to 30 days (same number as TRIAL_DAYS in lib/config/plans.js).
-- 2) Workspaces that are in their trial right now get the longer trial too.
-- 3) Team seats: Free adds nobody, Starter adds up to 2 people besides the
--    owner (members + pending invites), Professional and Business are unlimited.
-- Safe to run more than once.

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

  v_end := now() + interval '30 days';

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

revoke execute on function public.start_workspace_trial(uuid) from public, anon;
grant execute on function public.start_workspace_trial(uuid) to authenticated;

-- Running trials: end 30 days after they started (never shorter than now).
update public.organizations
   set trial_ends_at = trial_started_at + interval '30 days',
       billing_updated_at = now(),
       updated_at = now()
 where subscription_status = 'trialing'
   and stripe_subscription_id is null
   and trial_started_at is not null
   and trial_ends_at > now()
   and trial_ends_at < trial_started_at + interval '30 days';

-- Team seats ---------------------------------------------------------------

-- People a workspace may add besides the owner; null = no limit.
create or replace function private.team_seat_limit(p_organization_id uuid)
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select case
    when o.suspended_at is not null then 0
    when o.subscription_status = 'trialing' and o.trial_ends_at > now() then null
    when o.subscription_status = 'active' and o.plan in ('business','full') then null
    when o.subscription_status = 'active' and o.plan = 'pro' then 2
    else 0
  end
  from public.organizations o
  where o.id = p_organization_id;
$$;

-- Non-owner members plus pending invites, leaving out one email/user (the
-- person being added, so re-inviting or accepting an invite is not counted twice).
create or replace function private.team_seats_used(p_organization_id uuid, p_skip_email text, p_skip_user uuid)
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select (
    select count(*)::int
      from public.organization_members om
      left join public.profiles p on p.id = om.user_id
     where om.organization_id = p_organization_id
       and om.role <> 'owner'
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
$$;

create or replace function private.enforce_team_seat_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_limit integer;
  v_email text;
  v_user uuid;
begin
  if private.is_platform_privileged() then return new; end if;

  if tg_table_name = 'organization_members' then
    if new.role = 'owner' then return new; end if;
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
$$;

revoke all on function private.team_seat_limit(uuid) from public, anon, authenticated;
revoke all on function private.team_seats_used(uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.enforce_team_seat_limit() from public, anon, authenticated;

drop trigger if exists enforce_team_seat_limit on public.workspace_invites;
create trigger enforce_team_seat_limit
  before insert on public.workspace_invites
  for each row execute function private.enforce_team_seat_limit();

drop trigger if exists enforce_team_seat_limit on public.organization_members;
create trigger enforce_team_seat_limit
  before insert on public.organization_members
  for each row execute function private.enforce_team_seat_limit();
