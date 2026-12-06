-- Fix: Integration & API page showed "structure of query does not match function result type".
-- list_api_usage promises bigint columns, but sum() of a bigint column returns numeric,
-- so Postgres refused the result. Cast every sum to bigint. Same inputs/outputs, safe to run more than once.

create or replace function public.list_api_usage(
  p_organization_id uuid,
  p_hours integer default 168
)
returns table(
  bucket_start timestamptz,
  request_count bigint,
  error_count bigint,
  bytes_out bigint
)
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not private.has_workspace_permission(p_organization_id,'view_developer_platform')
     and not private.is_platform_privileged() then
    raise exception 'Not authorised' using errcode='42501';
  end if;

  return query
  select u.bucket_start,
         sum(u.request_count)::bigint,
         sum(u.error_count)::bigint,
         sum(u.bytes_out)::bigint
  from public.developer_api_usage_hourly u
  where u.organization_id=p_organization_id
    and u.bucket_start>=date_trunc('hour',now())-make_interval(hours=>greatest(1,least(coalesce(p_hours,168),2160)))
  group by u.bucket_start
  order by u.bucket_start;
end;
$$;

grant execute on function public.list_api_usage(uuid,integer) to authenticated;
