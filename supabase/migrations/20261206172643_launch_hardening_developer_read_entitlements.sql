-- Enforce subscription entitlements at the database RPC boundary.
CREATE OR REPLACE FUNCTION public.list_api_keys(p_organization_id uuid)
 RETURNS TABLE(id uuid, name text, key_prefix text, scopes text[], status text, rate_limit_per_hour integer, expires_at timestamp with time zone, last_used_at timestamp with time zone, created_by uuid, created_by_name text, revoked_at timestamp with time zone, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_platform_privileged() and not private.has_active_full_plan(p_organization_id) then
    raise exception 'Active Business plan or trial required' using errcode='42501';
  end if;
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
  if not private.is_platform_privileged() and not private.has_active_full_plan(p_organization_id) then
    raise exception 'Active Business plan or trial required' using errcode='42501';
  end if;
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

CREATE OR REPLACE FUNCTION public.list_delivery_connections(p_organization_id uuid)
 RETURNS TABLE(id uuid, name text, channel text, provider text, enabled boolean, status text, configured boolean, last_tested_at timestamp with time zone, last_success_at timestamp with time zone, last_failure_at timestamp with time zone, last_error text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_platform_privileged() and not private.has_active_full_plan(p_organization_id) then
    raise exception 'Active Business plan or trial required' using errcode='42501';
  end if;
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
  if not private.is_platform_privileged() and not private.has_active_full_plan(p_organization_id) then
    raise exception 'Active Business plan or trial required' using errcode='42501';
  end if;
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
  if not private.is_platform_privileged() and not private.has_active_full_plan(p_organization_id) then
    raise exception 'Active Business plan or trial required' using errcode='42501';
  end if;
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
