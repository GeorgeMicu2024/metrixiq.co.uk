-- Fix PostgreSQL aggregate return type mismatch.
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
  select u.bucket_start,sum(u.request_count)::bigint,sum(u.error_count)::bigint,sum(u.bytes_out)::bigint
  from public.developer_api_usage_hourly u
  where u.organization_id=p_organization_id
    and u.bucket_start>=date_trunc('hour',now())-make_interval(hours=>greatest(1,least(coalesce(p_hours,168),2160)))
  group by u.bucket_start
  order by u.bucket_start;
end;
$function$;
