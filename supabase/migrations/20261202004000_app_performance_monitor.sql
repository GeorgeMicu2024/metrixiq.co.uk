-- Anonymous-in-aggregate operational timing; only authenticated sessions can submit.
create table if not exists private.app_perf_daily (
  day date not null, metric text not null, module text not null, device text not null,
  samples bigint not null default 0, total_ms bigint not null default 0,
  max_ms integer not null default 0, slow_samples bigint not null default 0,
  primary key(day,metric,module,device)
);
create table if not exists private.app_perf_rate (
  day date not null, user_id uuid not null references auth.users(id) on delete cascade,
  samples integer not null default 0, primary key(day,user_id)
);
alter table private.app_perf_daily enable row level security;
alter table private.app_perf_rate enable row level security;
revoke all on private.app_perf_daily, private.app_perf_rate from public, anon, authenticated;

create or replace function public.record_app_performance(p_samples jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_day date := (now() at time zone 'UTC')::date;
  v_count integer;
  v_used integer;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if jsonb_typeof(p_samples) is distinct from 'array' then return 0; end if;
  v_count := jsonb_array_length(p_samples);
  if v_count < 1 or v_count > 20 or octet_length(p_samples::text)>12000 then return 0; end if;
  -- Fixed daily budget per user, independent of the number of tabs.
  insert into private.app_perf_rate(day,user_id,samples) values(v_day,v_user,v_count)
  on conflict(day,user_id) do update set samples=private.app_perf_rate.samples+excluded.samples
  where private.app_perf_rate.samples+excluded.samples<=1000
  returning samples into v_used;
  if v_used is null then return 0; end if;
  with accepted as (
    select x->>'metric' as metric, x->>'module' as module, x->>'device' as device,
      case when jsonb_typeof(x->'ms')='number' then least(300000,greatest(0,round((x->>'ms')::numeric)))::integer end as ms
    from jsonb_array_elements(p_samples) x
    where x->>'metric' in ('workspace_open','workspace_switch','scorecards_ready','history_ready','navigation_shell','import_save','password_signin')
      and x->>'device' in ('mobile','desktop')
      and x->>'module' in ('app','dashboard','daily-dispatch','check-lor','ndnr','check-mentor','site-scorecards','driver-scorecards','performance','intelligence','iadc','pod','dls4-pod-yesterday','dcr-yesterday','dcr','cc','cdf','mentor','concessions','daily-concessions','command-center','manager-chat','notifications','driver-master','drivers','team','ai-lab','simulator','management-views','reports','imports','data-quality','audit','integrations','reliability','developer-platform','portfolio','enterprise-settings','billing','settings','admin','driver-profile','manager-control','automation','mobile-manager','site-operations','evidence','coaching','other')
  )
  insert into private.app_perf_daily(day,metric,module,device,samples,total_ms,max_ms,slow_samples)
  select v_day,metric,module,device,count(*),sum(ms),max(ms),count(*) filter(where ms>=3000)
  from accepted where ms is not null group by metric,module,device
  on conflict(day,metric,module,device) do update set
    samples=private.app_perf_daily.samples+excluded.samples,
    total_ms=private.app_perf_daily.total_ms+excluded.total_ms,
    max_ms=greatest(private.app_perf_daily.max_ms,excluded.max_ms),
    slow_samples=private.app_perf_daily.slow_samples+excluded.slow_samples;
  delete from private.app_perf_rate where day<v_day-1;
  delete from private.app_perf_daily where day<v_day-29;
  return v_count;
end;
$$;
revoke all on function public.record_app_performance(jsonb) from public,anon;
grant execute on function public.record_app_performance(jsonb) to authenticated;

create or replace function public.admin_app_performance()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not exists(select 1 from public.platform_admins where user_id=auth.uid()) then
    raise exception 'Not authorised' using errcode='42501';
  end if;
  return jsonb_build_object('days',7,'rows',coalesce((
    select jsonb_agg(to_jsonb(t) order by t.avg_ms desc) from (
      select metric,module,device,sum(samples) as samples,
        round(sum(total_ms)::numeric/nullif(sum(samples),0)) as avg_ms,max(max_ms) as max_ms,
        sum(slow_samples) as slow_samples
      from private.app_perf_daily where day >= (now() at time zone 'UTC')::date-6
      group by metric,module,device
    ) t
  ),'[]'::jsonb));
end;
$$;
revoke all on function public.admin_app_performance() from public,anon;
grant execute on function public.admin_app_performance() to authenticated;
