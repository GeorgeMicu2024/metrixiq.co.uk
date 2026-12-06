-- EMERGENCY ROLLBACK ONLY. Not an automatic migration.
-- Snapshot of pre-release production definitions captured 2026-12-06.
-- Rehearsed on Staging in a transaction rolled back. Do not execute unless approved.
-- This reverses schema hardening, not user data or migration-history records.
BEGIN;
do $rollback_guard$ begin if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace join (values ('private','attach_pending_workspace_invite','p_user_id uuid, p_email text','36bd459ca06999e58a0ab771266bcdda'),('private','smart_import_issue','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric','62b8c6ce5aebe305c56d8749e7ed2241'),('private','smart_import_merge_raw','p_old jsonb, p_new jsonb','b7b72cb74d6cb43820c38dad5651cd80'),('private','smart_import_num','p_json jsonb, p_key text','1df1f7d172290b1c54a944f561e71a12'),('private','smart_import_performance','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric','36a12c5462266e38b1a67c592ca9b56f'),('private','smart_import_risk','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric','e7d2645d7d9672fed63586bf2e09000f'),('public','cancel_team_invite','p_organization_id uuid, p_token uuid','a989b540f7f29d51d1ff6d4cbf0a95bd'),('public','create_team_invite','p_organization_id uuid, p_email text, p_role text, p_site_scope text[]','4d17b1c45c86b1907f9163b90acd14b1'),('public','ensure_default_automation_rules','p_organization_id uuid','7742631e89cc0bcd88c7c3d35c0c393d'),('public','list_api_keys','p_organization_id uuid','d3743687975b72979d4d9340233a043d'),('public','list_api_usage','p_organization_id uuid, p_hours integer','3ca5ddca66248dabad4a4897c6c71fda'),('public','list_automation_rules','p_organization_id uuid','b632bd2bf22b3fdb4f81d964f802a9b5'),('public','list_automation_runs','p_organization_id uuid, p_limit integer','cba2cae3e19d9686593b24da1ada2c82'),('public','list_delivery_connections','p_organization_id uuid','137ed0e3dfdd15ca5f206ccfa1d649c0'),('public','list_report_snapshots','p_organization_id uuid, p_limit integer','cf7bb67093dd5181f60ba93d3d016001'),('public','list_team_invites','p_organization_id uuid','8c5cc18269975c98b6fe417e0690b3d1'),('public','list_team_members','p_organization_id uuid','0590c57fa6d4026af137a299f02a3a5f'),('public','list_webhook_deliveries','p_organization_id uuid, p_limit integer','67a662a1e1d8d2cf72a21c167b9d2cc5'),('public','list_webhook_endpoints','p_organization_id uuid','c21c400f7403e66efefeb63360623dce'),('public','remove_team_member','p_organization_id uuid, p_user_id uuid','d4bd76fba1c1fd6e7566e85ea92ae016'),('public','resend_team_invite','p_organization_id uuid, p_token uuid','8391f41669ecf6d9c86d13b9cfdf1784'),('public','run_automation_engine','p_organization_id uuid, p_force boolean, p_source text','12c7436228c425931f5b29cba2bd828c'),('public','run_automation_rule','p_rule_id uuid, p_force boolean','8dc747bb22fed489f0430b6874ca7da7'),('public','save_report_snapshot','p_organization_id uuid, p_report_type text, p_title text, p_site text, p_week_label text, p_filters jsonb, p_sections jsonb, p_summary jsonb, p_payload jsonb','258fb7f5e2aa3157d6d9d3440d547388'),('public','set_automation_rule_enabled','p_rule_id uuid, p_enabled boolean','022f60cae282b9b2d80a7e3623e6c760'),('public','update_team_member','p_organization_id uuid, p_user_id uuid, p_role text, p_site_scope text[]','163f3db4149889f173c023ee6743cd9f'),('public','upsert_automation_rule','p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer','30624936fa71c58fc68f5256df3d5791')) as expected(ns,name,args,hash) on n.nspname=expected.ns and p.proname=expected.name and pg_get_function_identity_arguments(p.oid)=expected.args and md5(pg_get_functiondef(p.oid))=expected.hash) <> 27 then raise exception 'Rollback refused: hardened function definitions have drifted'; end if; end $rollback_guard$;
drop policy "launch_premium_import_insert" on public."concessions_weekly_snapshots";
drop policy "launch_premium_import_update" on public."concessions_weekly_snapshots";
drop policy "launch_driver_metrics_insert_guard" on public."driver_metrics";
drop policy "launch_driver_metrics_plan_insert" on public."driver_metrics";
drop policy "launch_driver_metrics_plan_update" on public."driver_metrics";
drop policy "launch_driver_metrics_update_guard" on public."driver_metrics";
drop policy "launch_premium_import_insert" on public."feedback_events";
drop policy "launch_premium_import_update" on public."feedback_events";
drop policy "launch_import_plan_insert" on public."imports";
drop policy "launch_import_plan_update" on public."imports";
drop policy "launch_premium_import_insert" on public."mentor_daily_snapshots";
drop policy "launch_premium_import_update" on public."mentor_daily_snapshots";
drop policy "launch_site_scorecards_insert_guard" on public."site_scorecards";
drop policy "launch_site_scorecards_update_guard" on public."site_scorecards";
drop trigger launch_free_weekly_premium_guard on public.driver_metrics;
drop function private.guard_free_weekly_premium_fields();
alter policy automation_rules_select on public.automation_rules using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());
alter policy automation_runs_select on public.automation_runs using (private.has_workspace_permission(organization_id,'view_workflows') or private.is_platform_privileged());
alter policy report_snapshots_select on public.report_snapshots using (private.has_workspace_permission(organization_id,'view_reports') or private.is_platform_privileged());
CREATE OR REPLACE FUNCTION private.smart_import_issue(p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
begin
  if p_dcr is not null and p_dcr<99.2 then return 'DCR below 99.20% target'; end if;
  if p_pod is not null and p_pod<99.6 then return 'POD below 99.60% target'; end if;
  if p_iadc is not null and p_iadc<80 then return 'IADC below 80% target'; end if;
  if p_mentor is not null and p_mentor<815 then return 'Mentor score below 815'; end if;
  if p_cc is not null and p_cc<98 then return 'Contact Compliance below 98.00% target'; end if;
  if p_concessions is not null and p_concessions>=3 then return 'Repeated concessions'; end if;
  return 'No active concern';
end
$function$;

CREATE OR REPLACE FUNCTION private.smart_import_merge_raw(p_old jsonb, p_new jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
AS $function$
  with base as (
    select coalesce(p_old, '{}'::jsonb) || jsonb_strip_nulls(coalesce(p_new, '{}'::jsonb)) as value
  ),
  sources as (
    select distinct source
    from (
      select value as source
      from jsonb_array_elements_text(
        case when jsonb_typeof(coalesce(p_old, '{}'::jsonb)->'source_files')='array'
          then coalesce(p_old, '{}'::jsonb)->'source_files' else '[]'::jsonb end
      )
      union all
      select value as source
      from jsonb_array_elements_text(
        case when jsonb_typeof(coalesce(p_new, '{}'::jsonb)->'source_files')='array'
          then coalesce(p_new, '{}'::jsonb)->'source_files' else '[]'::jsonb end
      )
    ) s
    where nullif(source,'') is not null
  )
  select case
    when exists(select 1 from sources)
      then jsonb_set(
        (select value from base),
        '{source_files}',
        coalesce((select jsonb_agg(source order by source) from sources), '[]'::jsonb),
        true
      )
    else (select value from base)
  end
$function$;

CREATE OR REPLACE FUNCTION private.smart_import_num(p_json jsonb, p_key text)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when nullif(p_json ->> p_key, '') ~ '^-?[0-9]+([.][0-9]+)?$'
      then (p_json ->> p_key)::numeric
    else null
  end
$function$;

CREATE OR REPLACE FUNCTION private.attach_pending_workspace_invite(p_user_id uuid, p_email text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_invite public.workspace_invites%rowtype;
  v_count integer := 0;
begin
  if p_user_id is null or v_email='' then
    return 0;
  end if;

  update public.workspace_invites wi
     set status='expired'
   where lower(wi.email)=v_email
     and wi.status='pending'
     and wi.expires_at<=now();

  select wi.*
    into v_invite
  from public.workspace_invites wi
  where lower(wi.email)=v_email
    and wi.status='pending'
    and wi.expires_at>now()
  order by wi.created_at
  limit 1;

  if not found then
    return 0;
  end if;

  -- Preserve the existing single-workspace safety rule for ordinary users.
  if exists (
    select 1
    from public.organization_members om
    where om.user_id=p_user_id
      and om.organization_id<>v_invite.organization_id
  ) then
    return 0;
  end if;

  insert into public.organization_members(
    organization_id,user_id,role,site_scope
  )
  values(
    v_invite.organization_id,
    p_user_id,
    v_invite.role,
    coalesce(v_invite.site_scope,'{}'::text[])
  )
  on conflict (organization_id,user_id) do update
    set role=excluded.role,
        site_scope=excluded.site_scope;

  update public.workspace_invites wi
     set status='accepted',
         accepted_at=now(),
         accepted_by=p_user_id
   where wi.token=v_invite.token;

  -- Cancel duplicate pending invites for the same user/workspace/email.
  update public.workspace_invites wi
     set status='cancelled'
   where wi.organization_id=v_invite.organization_id
     and lower(wi.email)=v_email
     and wi.status='pending'
     and wi.token<>v_invite.token;

  return 1;
end;
$function$;

CREATE OR REPLACE FUNCTION private.smart_import_performance(p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare
  v_total numeric := 0;
  v_count integer := 0;
begin
  if p_dcr is not null then v_total := v_total + least(105::numeric,(p_dcr/99.2::numeric)*100); v_count := v_count + 1; end if;
  if p_pod is not null then v_total := v_total + least(105::numeric,(p_pod/99.6::numeric)*100); v_count := v_count + 1; end if;
  if p_iadc is not null then v_total := v_total + least(105::numeric,(p_iadc/80::numeric)*100); v_count := v_count + 1; end if;
  if p_mentor is not null then v_total := v_total + least(105::numeric,(p_mentor/815::numeric)*100); v_count := v_count + 1; end if;
  if v_count=0 then return null; end if;
  return round(v_total/v_count);
end
$function$;

CREATE OR REPLACE FUNCTION private.smart_import_risk(p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare
  v_points integer := 0;
begin
  if p_dcr is not null and p_dcr<99.2 then v_points:=v_points+2; end if;
  if p_pod is not null and p_pod<99.6 then v_points:=v_points+2; end if;
  if p_iadc is not null and p_iadc<80 then v_points:=v_points+2; end if;
  if p_mentor is not null and p_mentor<815 then v_points:=v_points+1; end if;
  if p_cc is not null and p_cc<98 then v_points:=v_points+1; end if;
  if p_concessions is not null and p_concessions>=3 then v_points:=v_points+2; end if;
  if v_points>=4 then return 'High'; end if;
  if v_points>=2 then return 'Medium'; end if;
  return 'Low';
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_team_invite(p_organization_id uuid, p_token uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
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
      set role=excluded.role,site_scope=excluded.site_scope;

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

CREATE OR REPLACE FUNCTION public.list_api_keys(p_organization_id uuid)
 RETURNS TABLE(id uuid, name text, key_prefix text, scopes text[], status text, rate_limit_per_hour integer, expires_at timestamp with time zone, last_used_at timestamp with time zone, created_by uuid, created_by_name text, revoked_at timestamp with time zone, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select k.id,k.name,k.key_prefix,k.scopes,k.status,k.rate_limit_per_hour,k.expires_at,k.last_used_at,
         k.created_by,p.full_name,k.revoked_at,k.created_at
  from public.developer_api_keys k
  left join public.profiles p on p.id=k.created_by
  where k.organization_id=p_organization_id
  order by k.created_at desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_api_usage(p_organization_id uuid, p_hours integer DEFAULT 168)
 RETURNS TABLE(bucket_start timestamp with time zone, request_count bigint, error_count bigint, bytes_out bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select u.bucket_start,sum(u.request_count),sum(u.error_count),sum(u.bytes_out)
  from public.developer_api_usage_hourly u
  where u.organization_id=p_organization_id
    and u.bucket_start>=date_trunc('hour',now())-make_interval(hours=>greatest(1,least(coalesce(p_hours,168),2160)))
  group by u.bucket_start
  order by u.bucket_start;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_team_member(p_organization_id uuid, p_user_id uuid, p_role text, p_site_scope text[] DEFAULT '{}'::text[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_sites text[];
begin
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

  update public.organization_members
     set role=p_role, site_scope=v_sites
   where organization_id=p_organization_id and user_id=p_user_id;

  return found;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_delivery_connections(p_organization_id uuid)
 RETURNS TABLE(id uuid, name text, channel text, provider text, enabled boolean, status text, configured boolean, last_tested_at timestamp with time zone, last_success_at timestamp with time zone, last_failure_at timestamp with time zone, last_error text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select c.id,c.name,c.channel,c.provider,c.enabled,c.status,(c.config_ciphertext is not null),
         c.last_tested_at,c.last_success_at,c.last_failure_at,c.last_error,c.created_at,c.updated_at
  from public.delivery_connections c
  where c.organization_id=p_organization_id
  order by c.enabled desc,c.channel,lower(c.name);
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_webhook_deliveries(p_organization_id uuid, p_limit integer DEFAULT 250)
 RETURNS TABLE(id uuid, endpoint_id uuid, endpoint_name text, event_type text, event_key text, status text, attempt_count integer, next_attempt_at timestamp with time zone, response_status integer, last_error text, created_at timestamp with time zone, delivered_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select d.id,e.id,e.name,ev.event_type,ev.event_key,d.status,d.attempt_count,d.next_attempt_at,d.response_status,d.last_error,d.created_at,d.delivered_at
  from public.outbound_webhook_deliveries d
  join public.outbound_webhook_endpoints e on e.id=d.endpoint_id
  join public.outbound_webhook_events ev on ev.id=d.event_id
  where d.organization_id=p_organization_id
  order by d.created_at desc
  limit greatest(1,least(coalesce(p_limit,250),2000));
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_webhook_endpoints(p_organization_id uuid)
 RETURNS TABLE(id uuid, name text, url text, event_types text[], enabled boolean, secret_configured boolean, failure_count integer, last_success_at timestamp with time zone, last_failure_at timestamp with time zone, last_error text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select w.id,w.name,w.url,w.event_types,w.enabled,(w.secret_ciphertext is not null),
         w.failure_count,w.last_success_at,w.last_failure_at,w.last_error,w.created_at,w.updated_at
  from public.outbound_webhook_endpoints w
  where w.organization_id=p_organization_id
  order by w.enabled desc,lower(w.name);
end;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_default_automation_rules(p_organization_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  perform public.ensure_default_workflow_config(p_organization_id);

  insert into public.automation_rules(
    organization_id,name,description,enabled,trigger_type,condition_config,action_type,action_config,
    schedule_mode,schedule_day,schedule_hour,next_run_at
  ) values
  (
    p_organization_id,'FICO Recovery < 815',
    'Start the FICO Recovery playbook when the latest FICO/eMentor result is below 815.',
    false,'fico_below','{"threshold":815}'::jsonb,'playbook',
    '{"playbook_key":"fico_recovery","priority":"high","title":"FICO Recovery required"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Poor Performance 2 Weeks',
    'Start formal recovery when Total Score remains below 70 for two consecutive stored periods.',
    false,'total_score_below','{"threshold":70,"consecutive_periods":2}'::jsonb,'playbook',
    '{"playbook_key":"poor_performance","priority":"high","title":"Two-week performance recovery"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Concession Review',
    'Create a manager task when the latest scorecard records one or more concessions.',
    false,'concessions_above','{"threshold":0}'::jsonb,'manager_task',
    '{"priority":"high","due_hours":24,"title":"Concession evidence review"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'DCR WoW Drop >= 0.5pp',
    'Notify management when DCR falls by at least 0.5 percentage points versus the previous stored period.',
    false,'dcr_wow_drop','{"threshold":0.5}'::jsonb,'notification',
    '{"priority":"high","title":"DCR week-on-week deterioration"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Scorecard Data Stale',
    'Create an operational task when the Scorecard integration is stale or missing.',
    false,'stale_source','{"source_key":"scorecard"}'::jsonb,'manager_task',
    '{"priority":"critical","due_hours":12,"title":"Scorecard data freshness issue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Overdue Coaching Escalation',
    'Escalate coaching cases that pass their due date.',
    false,'overdue_coaching','{}'::jsonb,'notification',
    '{"priority":"high","title":"Coaching case overdue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Overdue Incident Escalation',
    'Escalate operational incidents that pass their due date.',
    false,'overdue_incident','{}'::jsonb,'notification',
    '{"priority":"high","title":"Incident investigation overdue"}'::jsonb,
    'event',null,null,null
  ),
  (
    p_organization_id,'Daily eMentor Brief',
    'Create a daily in-app digest reminder for eMentor/FICO review.',
    false,'scheduled_digest','{"digest":"mentor"}'::jsonb,'notification',
    '{"priority":"medium","title":"Daily eMentor management brief","message":"Review latest FICO/eMentor exceptions and coaching actions."}'::jsonb,
    'daily',null,18,private.next_automation_time('daily',null,18,now())
  ),
  (
    p_organization_id,'Monday Operations Brief',
    'Create the Monday morning operations review reminder.',
    false,'scheduled_digest','{"digest":"monday_operations"}'::jsonb,'notification',
    '{"priority":"medium","title":"Monday Operations Brief","message":"Review scorecards, stale data, incidents, coaching and manager action queue."}'::jsonb,
    'weekly',1,7,private.next_automation_time('weekly',1,7,now())
  ),
  (
    p_organization_id,'Weekly Executive Pack',
    'Create the weekly management-report generation reminder.',
    false,'scheduled_digest','{"digest":"weekly_report"}'::jsonb,'notification',
    '{"priority":"medium","title":"Weekly Executive Pack due","message":"Generate and save the current Weekly Executive Pack."}'::jsonb,
    'weekly',6,18,private.next_automation_time('weekly',6,18,now())
  )
  on conflict (organization_id,name) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_automation_rules(p_organization_id uuid)
 RETURNS SETOF automation_rules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_workspace_permission(p_organization_id,'view_workflows') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 perform public.ensure_default_automation_rules(p_organization_id);
 return query select * from public.automation_rules where organization_id=p_organization_id order by enabled desc,lower(name);
end; $function$;

CREATE OR REPLACE FUNCTION public.list_automation_runs(p_organization_id uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, rule_id uuid, rule_name text, status text, matched_count integer, action_count integer, error_message text, context jsonb, triggered_by uuid, triggered_by_name text, started_at timestamp with time zone, finished_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.has_workspace_permission(p_organization_id,'view_workflows')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return query
  select r.id,r.rule_id,a.name,r.status,r.matched_count,r.action_count,r.error_message,r.context,
         r.triggered_by,p.full_name,r.started_at,r.finished_at
  from public.automation_runs r
  left join public.automation_rules a on a.id=r.rule_id
  left join public.profiles p on p.id=r.triggered_by
  where r.organization_id=p_organization_id
  order by r.started_at desc
  limit greatest(1,least(coalesce(p_limit,200),1000));
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_report_snapshots(p_organization_id uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, report_type text, title text, site text, week_label text, filters jsonb, sections jsonb, summary jsonb, payload jsonb, created_by uuid, created_by_name text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 return query select r.id,r.report_type,r.title,r.site,r.week_label,r.filters,r.sections,r.summary,r.payload,r.created_by,p.full_name,r.created_at from public.report_snapshots r left join public.profiles p on p.id=r.created_by
 where r.organization_id=p_organization_id and (private.is_platform_privileged() or r.site is null or private.can_access_site(r.organization_id,r.site))
 order by r.created_at desc limit greatest(1,least(coalesce(p_limit,200),1000));
end $function$;

CREATE OR REPLACE FUNCTION public.run_automation_engine(p_organization_id uuid, p_force boolean DEFAULT false, p_source text DEFAULT 'manual'::text)
 RETURNS TABLE(rules_run integer, matched_count integer, action_count integer, failed_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rule public.automation_rules%rowtype;
  v_run uuid;
  v_status text;
  v_match integer;
  v_actions integer;
begin
  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  if coalesce((select auth.role()),'')<>'service_role' then
    perform public.ensure_default_automation_rules(p_organization_id);
  end if;

  rules_run:=0;matched_count:=0;action_count:=0;failed_count:=0;

  for v_rule in
    select *
    from public.automation_rules
    where organization_id=p_organization_id
      and enabled=true
      and (
        p_force
        or (
          p_source='system_cron'
          and schedule_mode in ('daily','weekly')
          and next_run_at is not null
          and next_run_at<=now()
        )
        or (
          p_source<>'system_cron'
          and (
            schedule_mode='event'
            or (schedule_mode in ('daily','weekly') and next_run_at is not null and next_run_at<=now())
          )
        )
      )
    order by created_at
  loop
    v_run:=public.run_automation_rule(v_rule.id,p_force);
    select status,matched_count,action_count into v_status,v_match,v_actions
    from public.automation_runs where id=v_run;
    rules_run:=rules_run+1;
    matched_count:=matched_count+coalesce(v_match,0);
    action_count:=action_count+coalesce(v_actions,0);
    if v_status='failed' then failed_count:=failed_count+1; end if;
  end loop;

  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_automation_rule(p_rule_id uuid, p_force boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rule public.automation_rules%rowtype;
  v_run_id uuid;
  v_match record;
  v_matched integer:=0;
  v_actions integer:=0;
  v_threshold numeric;
  v_periods integer;
  v_emitted boolean;
  v_due boolean;
begin
  select * into v_rule from public.automation_rules where id=p_rule_id;
  if not found then raise exception 'Rule not found'; end if;

  if coalesce((select auth.role()),'')<>'service_role'
     and not private.has_workspace_permission(v_rule.organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  v_due:=p_force
    or (v_rule.enabled and v_rule.schedule_mode='event')
    or (v_rule.enabled and v_rule.schedule_mode in ('daily','weekly') and v_rule.next_run_at is not null and v_rule.next_run_at<=now());

  insert into public.automation_runs(
    organization_id,rule_id,status,triggered_by,context
  ) values (
    v_rule.organization_id,v_rule.id,
    case when v_due then 'running' else 'skipped' end,
    (select auth.uid()),
    jsonb_build_object('force',p_force,'trigger_type',v_rule.trigger_type,'schedule_mode',v_rule.schedule_mode)
  ) returning id into v_run_id;

  if not v_due then
    update public.automation_runs set finished_at=now() where id=v_run_id;
    return v_run_id;
  end if;

  begin
    v_threshold:=coalesce((v_rule.condition_config->>'threshold')::numeric,0);
    v_periods:=greatest(1,coalesce((v_rule.condition_config->>'consecutive_periods')::integer,1));

    if v_rule.trigger_type='fico_below' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,coalesce(dm.mentor_score,dm.ementor,dm.fico) as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        )
        select * from ranked
        where rn=1 and actual_value is not null and actual_value<v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'FICO below '||v_threshold::text,
          'Latest FICO/eMentor is '||v_match.actual_value::text||', below the configured threshold of '||v_threshold::text||'.',
          'mentor',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='total_score_below' then
      for v_match in
        with scored as (
          select dm.driver_id,d.site,dm.week_label,
                 private.driver_point_score(
                   coalesce(dm.mentor_score,dm.ementor,dm.fico),dm.dcr,dm.dsc_dpmo,dm.lor,dm.pod,dm.cc,dm.ce_dpmo,dm.cdf_dpmo,dm.psb,dm.raw_data
                 ) as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        ),
        qualified as (
          select driver_id
          from scored
          where rn<=v_periods
          group by driver_id
          having count(*)=v_periods and bool_and(actual_value is not null and actual_value<v_threshold)
        )
        select s.* from scored s join qualified q on q.driver_id=s.driver_id
        where s.rn=1
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,s.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'Total Score below '||v_threshold::text||' for '||v_periods::text||' periods',
          'Total Score remains below the configured recovery threshold for consecutive stored periods.',
          'total_score',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='concessions_above' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,dm.concessions as actual_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        )
        select * from ranked
        where rn=1 and coalesce(actual_value,0)>v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'Concession evidence review',
          'Latest scorecard records '||v_match.actual_value::text||' concession(s).',
          'concessions',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='dcr_wow_drop' then
      for v_match in
        with ranked as (
          select dm.driver_id,d.site,dm.week_label,
                 case when dm.dcr between 0 and 1 then dm.dcr*100 else dm.dcr end as dcr_value,
                 row_number() over(partition by dm.driver_id order by coalesce(dm.period_end,dm.period_start) desc nulls last,dm.created_at desc) rn
          from public.driver_metrics dm join public.drivers d on d.id=dm.driver_id
          where dm.organization_id=v_rule.organization_id
            and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
        ),
        paired as (
          select a.driver_id,a.site,a.week_label,a.dcr_value as current_dcr,b.dcr_value as previous_dcr,
                 b.dcr_value-a.dcr_value as actual_value
          from ranked a join ranked b on b.driver_id=a.driver_id and b.rn=2
          where a.rn=1
        )
        select * from paired
        where current_dcr is not null and previous_dcr is not null and actual_value>=v_threshold
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.driver_id::text,
          'DCR week-on-week deterioration',
          'DCR fell by '||round(v_match.actual_value,2)::text||' percentage points ('||round(v_match.previous_dcr,2)::text||'% → '||round(v_match.current_dcr,2)::text||'%).',
          'dcr',v_match.current_dcr
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='stale_source' then
      for v_match in
        select h.source_key,h.label,h.freshness_status,h.age_hours
        from public.list_integration_health(v_rule.organization_id) h
        where h.source_key=coalesce(v_rule.condition_config->>'source_key','scorecard')
          and h.freshness_status in ('stale','missing')
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,null,v_rule.site,null,v_match.source_key,
          v_match.label||' data freshness issue',
          v_match.label||' is '||v_match.freshness_status||coalesce(' ('||v_match.age_hours::text||'h old).','.'),
          'data_freshness',v_match.age_hours
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='overdue_coaching' then
      for v_match in
        select c.id,c.driver_id,d.site,(c.metadata->>'period_label') as week_label,
               extract(epoch from (now()-c.due_at))/3600.0 as actual_value,c.title
        from public.coaching_cases c join public.drivers d on d.id=c.driver_id
        where c.organization_id=v_rule.organization_id
          and c.status<>'closed' and c.due_at is not null and c.due_at<now()
          and (v_rule.site is null or upper(btrim(d.site))=v_rule.site)
          and (private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,c.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.id::text,
          'Coaching case overdue',
          v_match.title||' is overdue by '||round(v_match.actual_value,1)::text||' hours.',
          'coaching_sla',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='overdue_incident' then
      for v_match in
        select i.id,i.driver_id,i.site,i.week_label,
               extract(epoch from (now()-i.due_at))/3600.0 as actual_value,i.title
        from public.operational_incidents i
        where i.organization_id=v_rule.organization_id
          and i.status not in ('resolved','closed') and i.due_at is not null and i.due_at<now()
          and (v_rule.site is null or upper(btrim(i.site))=v_rule.site)
          and (i.driver_id is null or private.is_platform_privileged() or private.can_access_driver(v_rule.organization_id,i.driver_id))
      loop
        v_matched:=v_matched+1;
        v_emitted:=private.emit_automation_action(
          v_rule.id,v_match.driver_id,v_match.site,v_match.week_label,v_match.id::text,
          'Incident investigation overdue',
          v_match.title||' is overdue by '||round(v_match.actual_value,1)::text||' hours.',
          'incident_sla',v_match.actual_value
        );
        if v_emitted then v_actions:=v_actions+1; end if;
      end loop;

    elsif v_rule.trigger_type='scheduled_digest' then
      v_matched:=1;
      v_emitted:=private.emit_automation_action(
        v_rule.id,null,v_rule.site,to_char(now(),'IYYY-"W"IW'),'scheduled',
        coalesce(nullif(v_rule.action_config->>'title',''),'Scheduled operations digest'),
        coalesce(nullif(v_rule.action_config->>'message',''),'Scheduled management review is due.'),
        'scheduled_digest',null
      );
      if v_emitted then v_actions:=1; end if;
    end if;

    update public.automation_rules
    set last_run_at=now(),
        next_run_at=case when schedule_mode in ('daily','weekly')
          then private.next_automation_time(schedule_mode,schedule_day,schedule_hour,now())
          else next_run_at end,
        updated_at=now()
    where id=v_rule.id;

    update public.automation_runs
    set status='succeeded',matched_count=v_matched,action_count=v_actions,finished_at=now(),
        context=context||jsonb_build_object('rule_name',v_rule.name)
    where id=v_run_id;

    perform public.write_audit_event(
      v_rule.organization_id,'automation_rule_run','automation_run',v_run_id::text,'Automation rule executed',
      null,v_rule.site,null,'{}'::jsonb,
      jsonb_build_object('rule_id',v_rule.id,'rule_name',v_rule.name,'matched_count',v_matched,'action_count',v_actions),
      jsonb_build_object('trigger_type',v_rule.trigger_type,'force',p_force)
    );
  exception when others then
    update public.automation_runs
    set status='failed',error_message=sqlerrm,finished_at=now()
    where id=v_run_id;
  end;

  return v_run_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_report_snapshot(p_organization_id uuid, p_report_type text, p_title text, p_site text DEFAULT NULL::text, p_week_label text DEFAULT NULL::text, p_filters jsonb DEFAULT '{}'::jsonb, p_sections jsonb DEFAULT '[]'::jsonb, p_summary jsonb DEFAULT '{}'::jsonb, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; v_site text:=nullif(upper(btrim(coalesce(p_site,''))),'');
begin
 if not private.has_workspace_permission(p_organization_id,'view_reports') and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and v_site is not null and not private.can_access_site(p_organization_id,v_site) then raise exception 'Site not accessible' using errcode='42501'; end if;
 if length(btrim(coalesce(p_title,'')))<1 then raise exception 'Report title is required'; end if;
 insert into public.report_snapshots(organization_id,report_type,title,site,week_label,filters,sections,summary,payload,created_by) values(p_organization_id,coalesce(nullif(btrim(p_report_type),''),'management_report'),btrim(p_title),v_site,nullif(btrim(coalesce(p_week_label,'')),''),coalesce(p_filters,'{}'),coalesce(p_sections,'[]'),coalesce(p_summary,'{}'),coalesce(p_payload,'{}'),(select auth.uid())) returning id into v_id;
 perform public.write_audit_event(p_organization_id,'report_generated','report_snapshot',v_id::text,'Management report snapshot generated',null,v_site,p_week_label,'{}',jsonb_build_object('report_type',p_report_type,'title',p_title,'site',v_site,'week_label',p_week_label),jsonb_build_object('sections',coalesce(p_sections,'[]')));
 return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.set_automation_rule_enabled(p_rule_id uuid, p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid;
begin
  select organization_id into v_org from public.automation_rules where id=p_rule_id;
  if v_org is null then raise exception 'Rule not found'; end if;
  if not private.has_workspace_permission(v_org,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  update public.automation_rules
  set enabled=coalesce(p_enabled,false),updated_by=(select auth.uid()),updated_at=now()
  where id=p_rule_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_automation_rule(p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_next timestamptz;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_automations')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Rule name is required'; end if;
  if p_trigger_type not in ('fico_below','total_score_below','concessions_above','dcr_wow_drop','stale_source','overdue_coaching','overdue_incident','scheduled_digest') then
    raise exception 'Invalid trigger type';
  end if;
  if p_action_type not in ('manager_task','notification','coaching','incident','playbook','approval') then
    raise exception 'Invalid action type';
  end if;
  if p_schedule_mode not in ('event','manual','daily','weekly') then raise exception 'Invalid schedule mode'; end if;

  v_next:=private.next_automation_time(p_schedule_mode,p_schedule_day,p_schedule_hour,now());

  if p_rule_id is null then
    insert into public.automation_rules(
      organization_id,name,description,enabled,site,trigger_type,condition_config,
      action_type,action_config,schedule_mode,schedule_day,schedule_hour,next_run_at,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),nullif(btrim(coalesce(p_description,'')),''),
      coalesce(p_enabled,false),nullif(upper(btrim(coalesce(p_site,''))),''),
      p_trigger_type,coalesce(p_condition_config,'{}'::jsonb),
      p_action_type,coalesce(p_action_config,'{}'::jsonb),
      p_schedule_mode,p_schedule_day,p_schedule_hour,v_next,(select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.automation_rules
    set name=btrim(p_name),
        description=nullif(btrim(coalesce(p_description,'')),''),
        enabled=coalesce(p_enabled,false),
        site=nullif(upper(btrim(coalesce(p_site,''))),''),
        trigger_type=p_trigger_type,
        condition_config=coalesce(p_condition_config,'{}'::jsonb),
        action_type=p_action_type,
        action_config=coalesce(p_action_config,'{}'::jsonb),
        schedule_mode=p_schedule_mode,
        schedule_day=p_schedule_day,
        schedule_hour=p_schedule_hour,
        next_run_at=case
          when schedule_mode is distinct from p_schedule_mode
            or schedule_day is distinct from p_schedule_day
            or schedule_hour is distinct from p_schedule_hour
          then v_next else next_run_at end,
        updated_by=(select auth.uid()),
        updated_at=now()
    where id=p_rule_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Rule not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'automation_rule_saved','automation_rule',v_id::text,'Automation rule saved',
    null,p_site,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'trigger_type',p_trigger_type,'action_type',p_action_type,'enabled',p_enabled,'schedule_mode',p_schedule_mode),
    jsonb_build_object('condition_config',p_condition_config,'action_config',p_action_config)
  );
  return v_id;
end;
$function$;

drop function private.has_minimum_workspace_plan(uuid,integer);

do $rollback_assert$ begin if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace join (values ('private','smart_import_issue','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric','52e97c99fd7330f7d4fced5d3829c9a5'),('private','smart_import_merge_raw','p_old jsonb, p_new jsonb','063ae3036729067f0724d2bb891e0615'),('private','smart_import_num','p_json jsonb, p_key text','8e936fc9030046ce36b8fe2d752d4df8'),('private','attach_pending_workspace_invite','p_user_id uuid, p_email text','587b72b5e3c99a6b8965dd3605d31a9a'),('private','smart_import_performance','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric','da77c7f3cca68560948e421a1905244c'),('private','smart_import_risk','p_dcr numeric, p_pod numeric, p_iadc numeric, p_mentor numeric, p_cc numeric, p_concessions numeric','9178167a21ebcad8163be46cd8b3d936'),('public','cancel_team_invite','p_organization_id uuid, p_token uuid','945aa2da343111474351bc74fbdd9256'),('public','create_team_invite','p_organization_id uuid, p_email text, p_role text, p_site_scope text[]','1e8a45ace5672bd468b9f54e6d8ac72a'),('public','list_team_invites','p_organization_id uuid','543e51fca7dcee5e42e9a5fe09806828'),('public','list_team_members','p_organization_id uuid','63ba98db603a8aa7e64a5a3c4ad5be86'),('public','remove_team_member','p_organization_id uuid, p_user_id uuid','bca5b0b7a56d0926988daf334e1d602a'),('public','resend_team_invite','p_organization_id uuid, p_token uuid','32bfe7558c1f5dd1d01fecfdfb44099d'),('public','list_api_keys','p_organization_id uuid','2ba14dbfa86ffb3a825a993537a57445'),('public','list_api_usage','p_organization_id uuid, p_hours integer','ef6282ede825440b17933191bc92b8e4'),('public','update_team_member','p_organization_id uuid, p_user_id uuid, p_role text, p_site_scope text[]','ebc42746ad4183fffac302690a2d8c83'),('public','list_delivery_connections','p_organization_id uuid','4aeafa3cb97c37c7227c96fc7fc1fa99'),('public','list_webhook_deliveries','p_organization_id uuid, p_limit integer','5c74ed053f2cddc6d7075a545fb9ff61'),('public','list_webhook_endpoints','p_organization_id uuid','438726c5ac162e7a47791358d57826cf'),('public','ensure_default_automation_rules','p_organization_id uuid','bd6cb1d5c39193e4f45ad9feb8a17f95'),('public','list_automation_rules','p_organization_id uuid','6e19e2895d9e2820147a412d0ca1c27e'),('public','list_automation_runs','p_organization_id uuid, p_limit integer','dda8a437cd453dfac2d0234c66676295'),('public','list_report_snapshots','p_organization_id uuid, p_limit integer','545aab33469ed260d2bc174a9316fc14'),('public','run_automation_engine','p_organization_id uuid, p_force boolean, p_source text','293fbc9817e7d742f69a4132483f173b'),('public','run_automation_rule','p_rule_id uuid, p_force boolean','a2d1fbd2ed524e5849ea36fb3c8ec1e8'),('public','save_report_snapshot','p_organization_id uuid, p_report_type text, p_title text, p_site text, p_week_label text, p_filters jsonb, p_sections jsonb, p_summary jsonb, p_payload jsonb','47b64e7af9f8f0bf3c3d99ab2b535630'),('public','set_automation_rule_enabled','p_rule_id uuid, p_enabled boolean','9364e6796d00dc011360c3638da186dc'),('public','upsert_automation_rule','p_organization_id uuid, p_rule_id uuid, p_name text, p_description text, p_enabled boolean, p_site text, p_trigger_type text, p_condition_config jsonb, p_action_type text, p_action_config jsonb, p_schedule_mode text, p_schedule_day integer, p_schedule_hour integer','a9add06313aa667d661b041e6ce23ea7')) as expected(ns,name,args,hash) on n.nspname=expected.ns and p.proname=expected.name and pg_get_function_identity_arguments(p.oid)=expected.args and md5(pg_get_functiondef(p.oid))=expected.hash) <> 27 then raise exception 'Rollback function definition mismatch'; end if; if exists(select 1 from pg_policies where schemaname='public' and policyname like 'launch_%') or exists(select 1 from pg_trigger where tgname='launch_free_weekly_premium_guard') then raise exception 'Rollback policy or trigger remains'; end if; end $rollback_assert$;

COMMIT;
