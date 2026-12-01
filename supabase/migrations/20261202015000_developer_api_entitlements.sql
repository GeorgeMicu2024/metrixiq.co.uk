-- Premium API and external delivery entitlements are checked even without a UI.
create or replace function private.has_active_full_plan(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
 select exists (
   select 1 from public.organizations o where o.id=p_organization_id
   and o.suspended_at is null and
   ((o.subscription_status='active' and o.plan='full') or
    (o.subscription_status='trialing' and o.trial_ends_at>now()))
 );
$$;
revoke all on function private.has_active_full_plan(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.authenticate_api_key(p_key_hash text, p_required_scope text)
 RETURNS TABLE(auth_status text, api_key_id uuid, organization_id uuid, organization_name text, plan text, scopes text[], rate_limit_per_hour integer, usage_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key public.developer_api_keys%rowtype;
  v_count integer;
  v_bucket timestamptz:=date_trunc('hour',now());
  v_org_name text;
  v_plan text;
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  select * into v_key from public.developer_api_keys where key_hash=p_key_hash;
  if not found then
    auth_status:='not_found'; return next; return;
  end if;

  api_key_id:=v_key.id;
  organization_id:=v_key.organization_id;
  scopes:=v_key.scopes;
  rate_limit_per_hour:=v_key.rate_limit_per_hour;

  select o.name,o.plan into v_org_name,v_plan from public.organizations o where o.id=v_key.organization_id;
  organization_name:=v_org_name; plan:=v_plan;

  if not private.has_active_full_plan(v_key.organization_id) then
    auth_status:='plan_denied'; return next; return;
  end if;
  if v_key.status<>'active' then auth_status:='revoked'; return next; return; end if;
  if v_key.expires_at is not null and v_key.expires_at<=now() then auth_status:='expired'; return next; return; end if;
  if p_required_scope is not null
     and not (p_required_scope=any(v_key.scopes) or '*'=any(v_key.scopes)) then
    auth_status:='scope_denied'; return next; return;
  end if;

  insert into public.developer_api_usage_hourly(
    organization_id,api_key_id,bucket_start,request_count,last_request_at
  ) values (
    v_key.organization_id,v_key.id,v_bucket,1,now()
  )
  on conflict on constraint developer_api_usage_hourly_pkey do update
  set request_count=public.developer_api_usage_hourly.request_count+1,
      last_request_at=now()
  returning request_count into v_count;

  usage_count:=v_count;
  update public.developer_api_keys set last_used_at=now() where id=v_key.id;

  if v_count>v_key.rate_limit_per_hour then auth_status:='rate_limited';
  else auth_status:='ok';
  end if;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_api_key_record(p_organization_id uuid, p_name text, p_key_prefix text, p_key_hash text, p_scopes text[], p_rate_limit_per_hour integer, p_expires_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_api_keys')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'API key name is required'; end if;
  if length(coalesce(p_key_hash,''))<>64 then raise exception 'Invalid API key hash'; end if;
  if coalesce(array_length(p_scopes,1),0)=0 then raise exception 'At least one API scope is required'; end if;
  if not p_scopes <@ array[
    'drivers:read','scorecards:read','workflows:read','reports:read','bi:read','imports:write'
  ]::text[] then raise exception 'Unsupported API scope'; end if;

  insert into public.developer_api_keys(
    organization_id,name,key_prefix,key_hash,scopes,rate_limit_per_hour,expires_at,created_by
  ) values (
    p_organization_id,btrim(p_name),p_key_prefix,p_key_hash,p_scopes,
    greatest(10,least(coalesce(p_rate_limit_per_hour,300),5000)),
    p_expires_at,(select auth.uid())
  ) returning id into v_id;

  perform public.write_audit_event(
    p_organization_id,'api_key_created','developer_api_key',v_id::text,'Developer API key created',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'key_prefix',p_key_prefix,'scopes',p_scopes,'rate_limit_per_hour',p_rate_limit_per_hour,'expires_at',p_expires_at),
    '{}'::jsonb
  );
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_delivery_connection_record(p_organization_id uuid, p_connection_id uuid, p_name text, p_channel text, p_provider text, p_config_ciphertext text, p_enabled boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_delivery')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Connection name is required'; end if;
  if p_channel not in ('email_digest','whatsapp_summary','slack','teams','webhook') then raise exception 'Unsupported channel'; end if;
  if p_provider not in ('resend','whatsapp_cloud','slack_webhook','teams_webhook','generic_webhook') then raise exception 'Unsupported provider'; end if;

  if p_connection_id is null then
    if nullif(p_config_ciphertext,'') is null then raise exception 'Connection configuration is required'; end if;
    insert into public.delivery_connections(
      organization_id,name,channel,provider,config_ciphertext,enabled,status,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),p_channel,p_provider,p_config_ciphertext,coalesce(p_enabled,true),
      case when coalesce(p_enabled,true) then 'configured' else 'disabled' end,
      (select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.delivery_connections
    set name=btrim(p_name),channel=p_channel,provider=p_provider,
        config_ciphertext=coalesce(nullif(p_config_ciphertext,''),config_ciphertext),
        enabled=coalesce(p_enabled,true),
        status=case when coalesce(p_enabled,true) then 'configured' else 'disabled' end,
        updated_by=(select auth.uid()),updated_at=now()
    where id=p_connection_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Connection not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'delivery_connection_saved','delivery_connection',v_id::text,'External delivery connection saved',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'channel',p_channel,'provider',p_provider,'enabled',p_enabled),
    '{}'::jsonb
  );
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_webhook_endpoint_record(p_organization_id uuid, p_endpoint_id uuid, p_name text, p_url text, p_secret_ciphertext text, p_event_types text[], p_enabled boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
  if not private.has_workspace_permission(p_organization_id,'manage_webhooks')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  if not private.has_active_full_plan(p_organization_id) then
    raise exception 'An active Business plan or trial is required' using errcode='42501';
  end if;
  if btrim(coalesce(p_name,''))='' then raise exception 'Webhook name is required'; end if;
  if p_url !~ '^https://[^[:space:]]+$' then raise exception 'Webhook URL must use HTTPS'; end if;
  if coalesce(array_length(p_event_types,1),0)=0 then raise exception 'Select at least one webhook event'; end if;
  if not p_event_types <@ array[
    '*','webhook.test','scorecard.updated','workflow.created','workflow.completed','coaching.closed',
    'incident.created','incident.closed','sla.breached','import.completed'
  ]::text[] then raise exception 'Unsupported webhook event type'; end if;

  if p_endpoint_id is null then
    if nullif(p_secret_ciphertext,'') is null then raise exception 'Webhook signing secret is required'; end if;
    insert into public.outbound_webhook_endpoints(
      organization_id,name,url,secret_ciphertext,event_types,enabled,created_by,updated_by
    ) values (
      p_organization_id,btrim(p_name),p_url,p_secret_ciphertext,p_event_types,coalesce(p_enabled,true),
      (select auth.uid()),(select auth.uid())
    ) returning id into v_id;
  else
    update public.outbound_webhook_endpoints
    set name=btrim(p_name),url=p_url,
        secret_ciphertext=coalesce(nullif(p_secret_ciphertext,''),secret_ciphertext),
        event_types=p_event_types,enabled=coalesce(p_enabled,true),
        updated_by=(select auth.uid()),updated_at=now()
    where id=p_endpoint_id and organization_id=p_organization_id
    returning id into v_id;
    if v_id is null then raise exception 'Webhook endpoint not found'; end if;
  end if;

  perform public.write_audit_event(
    p_organization_id,'webhook_endpoint_saved','webhook_endpoint',v_id::text,'Outgoing webhook endpoint saved',
    null,null,null,'{}'::jsonb,
    jsonb_build_object('name',p_name,'url',p_url,'event_types',p_event_types,'enabled',p_enabled),
    '{}'::jsonb
  );
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.authorize_integration_action(p_organization_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.has_active_full_plan(p_organization_id) and (
    private.is_platform_privileged() or private.has_workspace_permission(p_organization_id,p_permission)
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_driver_master_status(p_organization_id uuid, p_driver_id uuid, p_status text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.has_org_role(p_organization_id,array['owner','admin','manager']) and not private.is_platform_privileged() then raise exception 'Not authorised' using errcode='42501'; end if;
 if not private.is_platform_privileged() and not private.can_access_driver(p_organization_id,p_driver_id) then raise exception 'Not authorised' using errcode='42501'; end if;
 if p_status not in ('active','inactive','offboarded','terminated','resigned') then raise exception 'Invalid driver status'; end if;
 update public.drivers d set status=p_status,updated_at=now() where d.organization_id=p_organization_id and d.id=p_driver_id;
 if not found then raise exception 'Driver not found'; end if;
 return p_status;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_delivery_messages(p_limit integer DEFAULT 50)
 RETURNS TABLE(queue_id uuid, organization_id uuid, channel text, category text, severity text, title text, message text, driver_id uuid, site text, payload jsonb, attempt_count integer, connection_id uuid, provider text, config_ciphertext text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  return query
  with candidates as (
    select q.id,
           (
             select c.id
             from public.delivery_connections c
             where c.organization_id=q.organization_id
               and c.channel=q.channel and c.enabled=true
             order by case c.status when 'healthy' then 0 when 'configured' then 1 when 'warning' then 2 else 3 end,c.updated_at desc
             limit 1
           ) as connection_id
    from public.workflow_delivery_queue q
    where private.has_active_full_plan(q.organization_id)
      and q.status in ('queued','prepared','retrying')
      and coalesce(q.next_attempt_at,q.created_at)<=now()
    order by q.created_at
    limit greatest(1,least(coalesce(p_limit,50),200))
    for update of q skip locked
  ),
  claimed as (
    update public.workflow_delivery_queue q
    set status='processing',attempt_count=q.attempt_count+1
    from candidates c
    where q.id=c.id and c.connection_id is not null
    returning q.*,c.connection_id
  )
  select q.id,q.organization_id,q.channel,q.category,q.severity,q.title,q.message,q.driver_id,q.site,q.payload,q.attempt_count,
         c.id,c.provider,c.config_ciphertext
  from claimed q
  join public.delivery_connections c on c.id=q.connection_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_webhook_deliveries(p_limit integer DEFAULT 50)
 RETURNS TABLE(delivery_id uuid, endpoint_id uuid, organization_id uuid, event_id uuid, event_type text, event_key text, url text, secret_ciphertext text, payload jsonb, attempt_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if coalesce((select auth.role()),'')<>'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;

  return query
  with claimed as (
    select d.id
    from public.outbound_webhook_deliveries d
    join public.outbound_webhook_endpoints e on e.id=d.endpoint_id
    where private.has_active_full_plan(d.organization_id)
      and d.status in ('pending','retrying')
      and d.next_attempt_at<=now()
      and e.enabled=true
    order by d.next_attempt_at,d.created_at
    for update of d skip locked
    limit greatest(1,least(coalesce(p_limit,50),200))
  ),
  updated as (
    update public.outbound_webhook_deliveries d
    set status='processing',attempt_count=d.attempt_count+1,updated_at=now()
    from claimed c
    where d.id=c.id
    returning d.*
  )
  select u.id,e.id,u.organization_id,ev.id,ev.event_type,ev.event_key,e.url,e.secret_ciphertext,ev.payload,u.attempt_count
  from updated u
  join public.outbound_webhook_endpoints e on e.id=u.endpoint_id
  join public.outbound_webhook_events ev on ev.id=u.event_id;
end;
$function$;

revoke execute on function public.get_mentor_alias_map(uuid,text), public.set_driver_master_status(uuid,uuid,text) from public,anon;
