-- Platform Monitor V2: guarded presence, session history, imports and trial extensions.
-- Presence is stored outside the exposed public schema. Only guarded RPCs are accessible to authenticated callers.
create schema if not exists private;
create table if not exists private.platform_presence (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid null,
  session_started_at timestamptz not null default now(),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists platform_presence_user_recent_idx on private.platform_presence(user_id,last_seen_at desc);
create index if not exists platform_presence_recent_idx on private.platform_presence(last_seen_at desc);
alter table private.platform_presence enable row level security;
revoke all on private.platform_presence from public, anon, authenticated;
create or replace function public.touch_platform_presence(p_organization_id uuid default null)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
 v_user uuid := (select auth.uid());
 v_session uuid;
 v_started timestamptz;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 v_session := nullif(auth.jwt()->>'session_id','')::uuid;
 if v_session is null then return false; end if;
 if p_organization_id is not null and not exists (
    select 1 from public.organization_members m where m.organization_id=p_organization_id and m.user_id=v_user
 ) and not exists (select 1 from public.platform_admins a where a.user_id=v_user) then
   raise exception 'Workspace access denied' using errcode='42501';
 end if;
 select s.created_at into v_started from auth.sessions s where s.id=v_session and s.user_id=v_user;
 if v_started is null then return false; end if;
 insert into private.platform_presence(session_id,user_id,organization_id,session_started_at,first_seen_at,last_seen_at)
 values(v_session,v_user,p_organization_id,v_started,now(),now())
 on conflict(session_id) do update
 set last_seen_at=now(), organization_id=excluded.organization_id
 where private.platform_presence.user_id=excluded.user_id;
 return true;
end;
$$;
revoke all on function public.touch_platform_presence(uuid) from public, anon;
grant execute on function public.touch_platform_presence(uuid) to authenticated;

create or replace function public.admin_monitor_snapshot()
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
 if auth.uid() is null or not exists (select 1 from public.platform_admins a where a.user_id=auth.uid()) then
   raise exception 'Not authorised' using errcode='42501';
 end if;
 return jsonb_build_object(
  'generated_at',now(),
  'metrics', (select jsonb_build_object(
    'registered_users',(select count(*) from public.profiles),
    'workspaces',(select count(*) from public.organizations),
    'online_now',(select count(distinct user_id) from private.platform_presence where last_seen_at >= now()-interval '2 minutes'),
    'active_trials',(select count(*) from public.organizations where subscription_status='trialing' and trial_ends_at>now() and suspended_at is null),
    'stripe_paid',(select count(*) from public.organizations where subscription_status='active' and stripe_subscription_id is not null and suspended_at is null),
    'manual_active',(select count(*) from public.organizations where subscription_status='active' and stripe_subscription_id is null and suspended_at is null),
    'suspended',(select count(*) from public.organizations where suspended_at is not null)
  )),
  'online', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select p.id as user_id,p.email,p.full_name,max(s.last_seen_at) as last_seen_at,
       count(distinct s.session_id) as sessions
     from private.platform_presence s join public.profiles p on p.id=s.user_id
     where s.last_seen_at>=now()-interval '2 minutes'
     group by p.id,p.email,p.full_name order by max(s.last_seen_at) desc limit 40
  ) t),
  'logins', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select s.session_id,s.user_id,p.email,p.full_name,
       o.name as workspace_name,s.session_started_at,s.first_seen_at,s.last_seen_at
     from private.platform_presence s
     join public.profiles p on p.id=s.user_id
     left join public.organizations o on o.id=s.organization_id
     order by s.session_started_at desc limit 50
  ) t),
  'registrations', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select p.id as user_id,p.email,p.full_name,p.created_at
     from public.profiles p order by p.created_at desc limit 30
  ) t),
  'uploads', (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
     select i.id,i.file_name,i.file_type,i.detected_report_type,i.file_size_bytes,
       i.status,i.site,i.created_at,i.completed_at,
       o.name as workspace_name,p.email as uploaded_by_email,p.full_name as uploaded_by_name
     from public.imports i
     left join public.organizations o on o.id=i.organization_id
     left join public.profiles p on p.id=i.uploaded_by
     order by i.created_at desc limit 30
  ) t)
 );
end;
$$;
revoke all on function public.admin_monitor_snapshot() from public, anon;
grant execute on function public.admin_monitor_snapshot() to authenticated;

create or replace function public.admin_extend_workspace_trial(p_organization_id uuid)
returns timestamptz language plpgsql security definer set search_path = ''
as $$
declare
 v_org public.organizations%rowtype;
 v_end timestamptz;
begin
 if auth.uid() is null or not exists (select 1 from public.platform_admins a where a.user_id=auth.uid()) then
    raise exception 'Not authorised' using errcode='42501';
 end if;
 select * into v_org from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Workspace not found'; end if;
 if v_org.suspended_at is not null then raise exception 'Restore the workspace before extending its trial'; end if;
 if coalesce(v_org.subscription_status,'free') not in ('free','trialing') or v_org.stripe_subscription_id is not null then
    raise exception 'Only free or trial workspaces without paid billing can receive a trial extension';
 end if;
 v_end := greatest(now(),coalesce(v_org.trial_ends_at,now())) + interval '7 days';
 update public.organizations
 set plan='full',subscription_status='trialing',trial_started_at=coalesce(trial_started_at,now()),
   trial_ends_at=v_end,onboarding_completed=true,plan_chosen_at=coalesce(plan_chosen_at,now()),
   billing_updated_at=now(),updated_at=now()
 where id=p_organization_id;
 return v_end;
end;
$$;
revoke all on function public.admin_extend_workspace_trial(uuid) from public, anon;
grant execute on function public.admin_extend_workspace_trial(uuid) to authenticated;
