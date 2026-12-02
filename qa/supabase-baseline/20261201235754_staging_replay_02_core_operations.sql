-- Source migration 20260917212034 r2_operations_workflow_foundation
create or replace function public.is_workspace_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
  )
  or exists (
    select 1 from public.platform_superusers s where s.user_id = auth.uid()
  );
$$;

create or replace function public.can_manage_workspace(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.role in ('owner','admin','manager','dispatcher')
  )
  or exists (
    select 1 from public.platform_superusers s where s.user_id = auth.uid()
  );
$$;

create table if not exists public.performance_alerts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete cascade,
  site text,
  period_label text,
  alert_type text not null,
  metric text,
  threshold numeric,
  actual_value numeric,
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  title text not null,
  message text,
  status text not null default 'open' check (status in ('open','acknowledged','resolved','dismissed')),
  acknowledged_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  source_metric_id uuid references public.driver_metrics(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists performance_alerts_org_status_idx
  on public.performance_alerts(organization_id, status, severity, created_at desc);
create index if not exists performance_alerts_driver_idx
  on public.performance_alerts(organization_id, driver_id, created_at desc);

create table if not exists public.coaching_cases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  opened_from_alert_id uuid references public.performance_alerts(id) on delete set null,
  title text not null,
  reason text,
  metric text,
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','assigned','acknowledged','follow_up','improved','not_improved','closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  due_at timestamptz,
  acknowledged_at timestamptz,
  follow_up_at timestamptz,
  closed_at timestamptz,
  outcome text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coaching_cases_org_status_idx
  on public.coaching_cases(organization_id, status, priority, created_at desc);
create index if not exists coaching_cases_driver_idx
  on public.coaching_cases(organization_id, driver_id, created_at desc);
create index if not exists coaching_cases_assigned_idx
  on public.coaching_cases(organization_id, assigned_to, status);

create table if not exists public.coaching_case_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  coaching_case_id uuid not null references public.coaching_cases(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  note text not null,
  note_type text not null default 'note' check (note_type in ('note','action','driver_response','follow_up','outcome')),
  created_at timestamptz not null default now()
);

create index if not exists coaching_case_notes_case_idx
  on public.coaching_case_notes(coaching_case_id, created_at);

alter table public.performance_alerts enable row level security;
alter table public.coaching_cases enable row level security;
alter table public.coaching_case_notes enable row level security;

drop policy if exists performance_alerts_select on public.performance_alerts;
create policy performance_alerts_select on public.performance_alerts
for select using (public.is_workspace_member(organization_id));

drop policy if exists performance_alerts_manage on public.performance_alerts;
create policy performance_alerts_manage on public.performance_alerts
for all using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

drop policy if exists coaching_cases_select on public.coaching_cases;
create policy coaching_cases_select on public.coaching_cases
for select using (public.is_workspace_member(organization_id));

drop policy if exists coaching_cases_manage on public.coaching_cases;
create policy coaching_cases_manage on public.coaching_cases
for all using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

drop policy if exists coaching_case_notes_select on public.coaching_case_notes;
create policy coaching_case_notes_select on public.coaching_case_notes
for select using (public.is_workspace_member(organization_id));

drop policy if exists coaching_case_notes_manage on public.coaching_case_notes;
create policy coaching_case_notes_manage on public.coaching_case_notes
for all using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

create trigger performance_alerts_set_updated_at
before update on public.performance_alerts
for each row execute function public.set_updated_at();

create trigger coaching_cases_set_updated_at
before update on public.coaching_cases
for each row execute function public.set_updated_at();
;

-- Source migration 20260917212541 automate_driver_performance_alerts
-- Automatic driver performance alerts for MetrixIQ R2.
-- Rules:
--   IADC < 80
--   FICO < 815
--   DCR week-over-week drop >= 0.50 percentage points
--   concessions > 0 in consecutive reporting periods
--   overall performance/scorecard deterioration across 3 periods with >= 5 point total decline

create unique index if not exists performance_alerts_driver_period_type_uidx
  on public.performance_alerts (organization_id, driver_id, period_label, alert_type)
  where driver_id is not null and period_label is not null;

create or replace function public.generate_driver_alerts_for_metric(p_metric_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_metric public.driver_metrics%rowtype;
  v_driver_name text;
  v_site text;
  v_period_label text;
  v_period_key date;
  v_prev_dcr numeric;
  v_prev_dcr_label text;
  v_prev_concessions numeric;
  v_prev_concessions_label text;
  v_scores numeric[];
  v_score_labels text[];
  v_total_drop numeric;
  v_inserted integer := 0;
  v_count integer;
  v_severity text;
begin
  select * into v_metric
  from public.driver_metrics
  where id = p_metric_id;

  if not found or v_metric.driver_id is null then
    return 0;
  end if;

  select d.full_name, d.site
    into v_driver_name, v_site
  from public.drivers d
  where d.id = v_metric.driver_id;

  v_period_key := coalesce(v_metric.period_end, v_metric.period_start, v_metric.created_at::date);
  v_period_label := coalesce(
    nullif(btrim(v_metric.week_label), ''),
    to_char(v_period_key, 'YYYY-MM-DD'),
    v_metric.id::text
  );

  -- IADC minimum 80%.
  if v_metric.iadc is not null and v_metric.iadc < 80 then
    v_severity := case
      when v_metric.iadc < 60 then 'critical'
      when v_metric.iadc < 70 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'iadc_below_target', 'IADC', 80, v_metric.iadc, v_severity,
      'IADC below 80%',
      coalesce(v_driver_name, 'Driver') || ' is below the 80% IADC target (' || round(v_metric.iadc, 2) || '%).',
      v_metric.id,
      jsonb_build_object('rule','iadc_below_80','target',80)
    )
    on conflict (organization_id, driver_id, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  -- FICO / Mentor minimum 815.
  if v_metric.fico is not null and v_metric.fico < 815 then
    v_severity := case
      when v_metric.fico < 750 then 'critical'
      when v_metric.fico < 800 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'fico_below_target', 'FICO', 815, v_metric.fico, v_severity,
      'FICO below 815',
      coalesce(v_driver_name, 'Driver') || ' is below the 815 FICO target (' || round(v_metric.fico, 0) || ').',
      v_metric.id,
      jsonb_build_object('rule','fico_below_815','target',815)
    )
    on conflict (organization_id, driver_id, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  -- DCR deterioration compared with the immediately preceding period that contains DCR.
  if v_metric.dcr is not null then
    select dm.dcr,
           coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD'))
      into v_prev_dcr, v_prev_dcr_label
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and dm.id <> v_metric.id
      and dm.dcr is not null
      and coalesce(dm.period_end, dm.period_start, dm.created_at::date) < v_period_key
    order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
    limit 1;

    if v_prev_dcr is not null and (v_prev_dcr - v_metric.dcr) >= 0.50 then
      v_severity := case
        when (v_prev_dcr - v_metric.dcr) >= 2.00 then 'critical'
        when (v_prev_dcr - v_metric.dcr) >= 1.00 then 'high'
        else 'medium'
      end;

      insert into public.performance_alerts (
        organization_id, driver_id, site, period_label, alert_type, metric,
        threshold, actual_value, severity, title, message, source_metric_id, metadata
      ) values (
        v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
        'dcr_drop', 'DCR', v_prev_dcr, v_metric.dcr, v_severity,
        'DCR dropped week over week',
        coalesce(v_driver_name, 'Driver') || ' DCR fell by ' || round(v_prev_dcr - v_metric.dcr, 2) || ' pp versus ' || coalesce(v_prev_dcr_label, 'the previous period') || '.',
        v_metric.id,
        jsonb_build_object(
          'rule','dcr_drop_0_5pp',
          'previous_value',v_prev_dcr,
          'previous_period',v_prev_dcr_label,
          'drop_pp',round(v_prev_dcr - v_metric.dcr, 2)
        )
      )
      on conflict (organization_id, driver_id, period_label, alert_type)
        where driver_id is not null and period_label is not null
      do update set
        site = excluded.site,
        metric = excluded.metric,
        threshold = excluded.threshold,
        actual_value = excluded.actual_value,
        severity = excluded.severity,
        title = excluded.title,
        message = excluded.message,
        source_metric_id = excluded.source_metric_id,
        metadata = excluded.metadata,
        updated_at = now();

      get diagnostics v_count = row_count;
      v_inserted := v_inserted + v_count;
    end if;
  end if;

  -- Repeat concessions: concessions in this period and the immediately preceding period with concession data.
  if coalesce(v_metric.concessions, 0) > 0 then
    select dm.concessions,
           coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD'))
      into v_prev_concessions, v_prev_concessions_label
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and dm.id <> v_metric.id
      and dm.concessions is not null
      and coalesce(dm.period_end, dm.period_start, dm.created_at::date) < v_period_key
    order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
    limit 1;

    if coalesce(v_prev_concessions, 0) > 0 then
      v_severity := case
        when (coalesce(v_prev_concessions,0) + coalesce(v_metric.concessions,0)) >= 5 then 'critical'
        when v_metric.concessions >= 2 or v_prev_concessions >= 2 then 'high'
        else 'medium'
      end;

      insert into public.performance_alerts (
        organization_id, driver_id, site, period_label, alert_type, metric,
        threshold, actual_value, severity, title, message, source_metric_id, metadata
      ) values (
        v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
        'repeat_concessions', 'Concessions', 0, v_metric.concessions, v_severity,
        'Repeat concessions',
        coalesce(v_driver_name, 'Driver') || ' has concessions in consecutive periods (' || round(v_prev_concessions,0) || ' in ' || coalesce(v_prev_concessions_label,'previous') || ', ' || round(v_metric.concessions,0) || ' in ' || v_period_label || ').',
        v_metric.id,
        jsonb_build_object(
          'rule','repeat_concessions',
          'previous_value',v_prev_concessions,
          'previous_period',v_prev_concessions_label,
          'current_value',v_metric.concessions
        )
      )
      on conflict (organization_id, driver_id, period_label, alert_type)
        where driver_id is not null and period_label is not null
      do update set
        site = excluded.site,
        metric = excluded.metric,
        threshold = excluded.threshold,
        actual_value = excluded.actual_value,
        severity = excluded.severity,
        title = excluded.title,
        message = excluded.message,
        source_metric_id = excluded.source_metric_id,
        metadata = excluded.metadata,
        updated_at = now();

      get diagnostics v_count = row_count;
      v_inserted := v_inserted + v_count;
    end if;
  end if;

  -- Overall deterioration: score/performance falls in each of the latest 3 distinct periods,
  -- with at least 5 points total decline to avoid tiny-noise alerts.
  with weekly as (
    select
      coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD')) as label,
      max(coalesce(dm.period_end, dm.period_start, dm.created_at::date)) as period_key,
      avg(coalesce(dm.scorecard_score, dm.performance)) as score
    from public.driver_metrics dm
    where dm.organization_id = v_metric.organization_id
      and dm.driver_id = v_metric.driver_id
      and coalesce(dm.scorecard_score, dm.performance) is not null
    group by 1
  ), recent as (
    select label, period_key, score
    from weekly
    order by period_key desc
    limit 3
  )
  select array_agg(score order by period_key desc), array_agg(label order by period_key desc)
    into v_scores, v_score_labels
  from recent;

  if coalesce(array_length(v_scores,1),0) = 3
     and v_scores[1] < v_scores[2]
     and v_scores[2] < v_scores[3]
     and (v_scores[3] - v_scores[1]) >= 5
     and v_score_labels[1] = v_period_label then

    v_total_drop := v_scores[3] - v_scores[1];
    v_severity := case
      when v_total_drop >= 20 then 'critical'
      when v_total_drop >= 10 then 'high'
      else 'medium'
    end;

    insert into public.performance_alerts (
      organization_id, driver_id, site, period_label, alert_type, metric,
      threshold, actual_value, severity, title, message, source_metric_id, metadata
    ) values (
      v_metric.organization_id, v_metric.driver_id, v_site, v_period_label,
      'performance_deterioration', 'Performance', v_scores[3], v_scores[1], v_severity,
      '3-period performance deterioration',
      coalesce(v_driver_name, 'Driver') || ' has declined across 3 consecutive reporting periods by ' || round(v_total_drop,2) || ' points.',
      v_metric.id,
      jsonb_build_object(
        'rule','three_period_deterioration',
        'scores',to_jsonb(v_scores),
        'periods',to_jsonb(v_score_labels),
        'total_drop',round(v_total_drop,2)
      )
    )
    on conflict (organization_id, driver_id, period_label, alert_type)
      where driver_id is not null and period_label is not null
    do update set
      site = excluded.site,
      metric = excluded.metric,
      threshold = excluded.threshold,
      actual_value = excluded.actual_value,
      severity = excluded.severity,
      title = excluded.title,
      message = excluded.message,
      source_metric_id = excluded.source_metric_id,
      metadata = excluded.metadata,
      updated_at = now();

    get diagnostics v_count = row_count;
    v_inserted := v_inserted + v_count;
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.generate_driver_alerts_for_metric(uuid) from public, anon, authenticated;

create or replace function public.driver_metrics_generate_alerts_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.driver_id is not null then
    perform public.generate_driver_alerts_for_metric(new.id);
  end if;
  return new;
end;
$$;

revoke all on function public.driver_metrics_generate_alerts_trigger() from public, anon, authenticated;

drop trigger if exists driver_metrics_auto_alerts on public.driver_metrics;
create trigger driver_metrics_auto_alerts
after insert or update of iadc, fico, dcr, concessions, performance, scorecard_score, week_label, period_start, period_end, driver_id, organization_id
on public.driver_metrics
for each row
execute function public.driver_metrics_generate_alerts_trigger();

create or replace function public.refresh_performance_alerts(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_total integer := 0;
begin
  if auth.uid() is not null
     and not public.can_manage_workspace(p_organization_id)
     and not public.is_platform_admin() then
    raise exception 'Not authorized to refresh alerts for this workspace' using errcode = '42501';
  end if;

  for r in
    with latest_period as (
      select driver_id, max(coalesce(period_end, period_start, created_at::date)) as period_key
      from public.driver_metrics
      where organization_id = p_organization_id
        and driver_id is not null
      group by driver_id
    )
    select dm.id
    from public.driver_metrics dm
    join latest_period lp
      on lp.driver_id = dm.driver_id
     and lp.period_key = coalesce(dm.period_end, dm.period_start, dm.created_at::date)
    where dm.organization_id = p_organization_id
      and (
        dm.iadc is not null or dm.fico is not null or dm.dcr is not null or
        dm.concessions is not null or dm.performance is not null or dm.scorecard_score is not null
      )
  loop
    v_total := v_total + public.generate_driver_alerts_for_metric(r.id);
  end loop;

  return v_total;
end;
$$;

grant execute on function public.refresh_performance_alerts(uuid) to authenticated;

create or replace function public.list_performance_alerts(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 200
)
returns table (
  id uuid,
  driver_id uuid,
  driver_name text,
  trid text,
  site text,
  period_label text,
  alert_type text,
  metric text,
  threshold numeric,
  actual_value numeric,
  severity text,
  title text,
  message text,
  status text,
  metadata jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not public.is_platform_admin() then
    raise exception 'Not authorized to view alerts for this workspace' using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.driver_id,
    d.full_name,
    d.trid,
    coalesce(a.site, d.site),
    a.period_label,
    a.alert_type,
    a.metric,
    a.threshold,
    a.actual_value,
    a.severity,
    a.title,
    a.message,
    a.status,
    a.metadata,
    a.created_at,
    a.updated_at
  from public.performance_alerts a
  left join public.drivers d on d.id = a.driver_id
  where a.organization_id = p_organization_id
    and (p_status is null or a.status = p_status)
  order by
    case a.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    a.created_at desc
  limit greatest(1, least(coalesce(p_limit,200),500));
end;
$$;

grant execute on function public.list_performance_alerts(uuid,text,integer) to authenticated;

create or replace function public.acknowledge_performance_alert(p_alert_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.performance_alerts where id = p_alert_id;
  if v_org is null then raise exception 'Alert not found'; end if;
  if not public.can_manage_workspace(v_org) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  update public.performance_alerts
  set status='acknowledged', acknowledged_by=auth.uid(), acknowledged_at=now(), updated_at=now()
  where id=p_alert_id and status='open';
end;
$$;

grant execute on function public.acknowledge_performance_alert(uuid) to authenticated;

create or replace function public.resolve_performance_alert(p_alert_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.performance_alerts where id = p_alert_id;
  if v_org is null then raise exception 'Alert not found'; end if;
  if not public.can_manage_workspace(v_org) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  update public.performance_alerts
  set status='resolved', resolved_by=auth.uid(), resolved_at=now(), updated_at=now()
  where id=p_alert_id;
end;
$$;

grant execute on function public.resolve_performance_alert(uuid) to authenticated;

create or replace function public.open_coaching_case_from_alert(p_alert_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alert public.performance_alerts%rowtype;
  v_case_id uuid;
  v_priority text;
begin
  select * into v_alert from public.performance_alerts where id=p_alert_id;
  if not found then raise exception 'Alert not found'; end if;

  if not public.can_manage_workspace(v_alert.organization_id) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  select id into v_case_id
  from public.coaching_cases
  where opened_from_alert_id=p_alert_id and status <> 'closed'
  order by created_at desc
  limit 1;

  if v_case_id is not null then return v_case_id; end if;

  v_priority := case v_alert.severity when 'critical' then 'critical' when 'high' then 'high' else 'medium' end;

  insert into public.coaching_cases (
    organization_id, driver_id, opened_from_alert_id, title, reason, metric,
    priority, status, created_by, due_at, follow_up_at, metadata
  ) values (
    v_alert.organization_id,
    v_alert.driver_id,
    v_alert.id,
    'Coaching: ' || v_alert.title,
    v_alert.message,
    v_alert.metric,
    v_priority,
    'open',
    auth.uid(),
    now() + interval '7 days',
    now() + interval '7 days',
    jsonb_build_object('source','performance_alert','alert_type',v_alert.alert_type,'period_label',v_alert.period_label)
  ) returning id into v_case_id;

  update public.performance_alerts
  set status = case when status='resolved' then status else 'acknowledged' end,
      acknowledged_by = coalesce(acknowledged_by, auth.uid()),
      acknowledged_at = coalesce(acknowledged_at, now()),
      updated_at = now()
  where id=p_alert_id;

  return v_case_id;
end;
$$;

grant execute on function public.open_coaching_case_from_alert(uuid) to authenticated;

-- Backfill alerts for the latest available period of every driver in every workspace.
do $$
declare
  o record;
begin
  for o in select id from public.organizations loop
    perform public.refresh_performance_alerts(o.id);
  end loop;
end;
$$;
;

-- Source migration 20260917212639 add_command_center_summary_rpc
create or replace function public.get_command_center_summary(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_period_label text;
  v_period_key date;
  v_result jsonb;
begin
  if not public.is_workspace_member(p_organization_id)
     and not public.is_platform_admin() then
    raise exception 'Not authorized to view command centre for this workspace' using errcode='42501';
  end if;

  select
    coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD')),
    coalesce(dm.period_end, dm.period_start, dm.created_at::date)
  into v_period_label, v_period_key
  from public.driver_metrics dm
  where dm.organization_id = p_organization_id
    and dm.driver_id is not null
  order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
  limit 1;

  with current_alerts as (
    select a.*
    from public.performance_alerts a
    where a.organization_id = p_organization_id
      and a.period_label = v_period_label
      and a.status in ('open','acknowledged')
  ), alert_counts as (
    select
      count(*) as total,
      count(*) filter (where severity='critical') as critical,
      count(*) filter (where severity='high') as high,
      count(*) filter (where severity='medium') as medium,
      count(*) filter (where alert_type='iadc_below_target') as iadc,
      count(*) filter (where alert_type='fico_below_target') as fico,
      count(*) filter (where alert_type='dcr_drop') as dcr_drop,
      count(*) filter (where alert_type='repeat_concessions') as repeat_concessions,
      count(*) filter (where alert_type='performance_deterioration') as deteriorating
    from current_alerts
  ), coaching as (
    select
      count(*) filter (where status <> 'closed') as open_cases,
      count(*) filter (where status <> 'closed' and due_at is not null and due_at < now()) as overdue_cases,
      count(*) filter (where status='closed') as closed_cases
    from public.coaching_cases
    where organization_id=p_organization_id
  ), priorities as (
    select coalesce(jsonb_agg(x order by x.rank_score desc, x.driver_name asc), '[]'::jsonb) as rows
    from (
      select
        d.id as driver_id,
        d.full_name as driver_name,
        d.trid,
        d.site,
        count(*) as alert_count,
        count(*) filter (where a.severity='critical') as critical_count,
        count(*) filter (where a.severity='high') as high_count,
        count(*) filter (where a.severity='medium') as medium_count,
        sum(case a.severity when 'critical' then 100 when 'high' then 40 when 'medium' then 15 else 5 end) as rank_score,
        jsonb_agg(jsonb_build_object(
          'id',a.id,
          'type',a.alert_type,
          'metric',a.metric,
          'severity',a.severity,
          'title',a.title,
          'actual_value',a.actual_value,
          'threshold',a.threshold,
          'status',a.status
        ) order by case a.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end, a.created_at desc) as alerts
      from current_alerts a
      join public.drivers d on d.id=a.driver_id
      group by d.id,d.full_name,d.trid,d.site
      order by rank_score desc, d.full_name asc
      limit 12
    ) x
  )
  select jsonb_build_object(
    'period_label', v_period_label,
    'period_key', v_period_key,
    'alerts', jsonb_build_object(
      'total', ac.total,
      'critical', ac.critical,
      'high', ac.high,
      'medium', ac.medium,
      'iadc', ac.iadc,
      'fico', ac.fico,
      'dcr_drop', ac.dcr_drop,
      'repeat_concessions', ac.repeat_concessions,
      'deteriorating', ac.deteriorating
    ),
    'coaching', jsonb_build_object(
      'open', c.open_cases,
      'overdue', c.overdue_cases,
      'closed', c.closed_cases
    ),
    'priority_drivers', p.rows,
    'generated_at', now()
  ) into v_result
  from alert_counts ac cross join coaching c cross join priorities p;

  return coalesce(v_result, jsonb_build_object(
    'period_label',v_period_label,
    'period_key',v_period_key,
    'alerts',jsonb_build_object('total',0,'critical',0,'high',0,'medium',0,'iadc',0,'fico',0,'dcr_drop',0,'repeat_concessions',0,'deteriorating',0),
    'coaching',jsonb_build_object('open',0,'overdue',0,'closed',0),
    'priority_drivers','[]'::jsonb,
    'generated_at',now()
  ));
end;
$$;

grant execute on function public.get_command_center_summary(uuid) to authenticated;
;

-- Source migration 20260918150307 r2_coaching_workflow_rpc
create or replace function public.list_coaching_cases(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 200
)
returns table(
  id uuid,
  driver_id uuid,
  driver_name text,
  trid text,
  site text,
  title text,
  reason text,
  metric text,
  priority text,
  status text,
  assigned_to uuid,
  assigned_name text,
  created_by uuid,
  due_at timestamptz,
  acknowledged_at timestamptz,
  follow_up_at timestamptz,
  closed_at timestamptz,
  outcome text,
  metadata jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not public.is_platform_admin() then
    raise exception 'Not authorized to view coaching cases for this workspace' using errcode='42501';
  end if;

  return query
  select
    c.id,
    c.driver_id,
    d.full_name,
    d.trid,
    d.site,
    c.title,
    c.reason,
    c.metric,
    c.priority,
    c.status,
    c.assigned_to,
    p.full_name,
    c.created_by,
    c.due_at,
    c.acknowledged_at,
    c.follow_up_at,
    c.closed_at,
    c.outcome,
    c.metadata,
    c.created_at,
    c.updated_at
  from public.coaching_cases c
  left join public.drivers d on d.id = c.driver_id
  left join public.profiles p on p.id = c.assigned_to
  where c.organization_id = p_organization_id
    and (p_status is null or c.status = p_status)
  order by
    case c.priority when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    case when c.status <> 'closed' and c.due_at is not null and c.due_at < now() then 0 else 1 end,
    c.created_at desc
  limit greatest(1, least(coalesce(p_limit,200),500));
end;
$$;

create or replace function public.update_coaching_case(
  p_case_id uuid,
  p_status text default null,
  p_priority text default null,
  p_assigned_to uuid default null,
  p_due_at timestamptz default null,
  p_follow_up_at timestamptz default null,
  p_outcome text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org
  from public.coaching_cases
  where id = p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;
  if not public.can_manage_workspace(v_org) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  if p_status is not null and p_status not in ('open','assigned','acknowledged','follow_up','improved','not_improved','closed') then
    raise exception 'Invalid coaching status';
  end if;
  if p_priority is not null and p_priority not in ('low','medium','high','critical') then
    raise exception 'Invalid coaching priority';
  end if;

  update public.coaching_cases
  set
    status = coalesce(p_status, status),
    priority = coalesce(p_priority, priority),
    assigned_to = case when p_assigned_to is not null then p_assigned_to else assigned_to end,
    due_at = coalesce(p_due_at, due_at),
    follow_up_at = coalesce(p_follow_up_at, follow_up_at),
    outcome = coalesce(p_outcome, outcome),
    acknowledged_at = case
      when coalesce(p_status,status) = 'acknowledged' and acknowledged_at is null then now()
      else acknowledged_at
    end,
    closed_at = case
      when coalesce(p_status,status) = 'closed' and closed_at is null then now()
      when p_status is not null and p_status <> 'closed' then null
      else closed_at
    end,
    updated_at = now()
  where id = p_case_id;
end;
$$;

create or replace function public.add_coaching_case_note(
  p_case_id uuid,
  p_note text,
  p_note_type text default 'note'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
  v_id uuid;
begin
  select organization_id into v_org
  from public.coaching_cases
  where id = p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;
  if not public.can_manage_workspace(v_org) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if nullif(btrim(p_note),'') is null then raise exception 'Note cannot be empty'; end if;

  insert into public.coaching_case_notes(
    organization_id, coaching_case_id, author_id, note, note_type
  )
  values(
    v_org, p_case_id, auth.uid(), btrim(p_note), coalesce(nullif(btrim(p_note_type),''),'note')
  )
  returning id into v_id;

  update public.coaching_cases
  set updated_at = now()
  where id = p_case_id;

  return v_id;
end;
$$;

create or replace function public.list_coaching_case_notes(p_case_id uuid)
returns table(
  id uuid,
  note text,
  note_type text,
  author_id uuid,
  author_name text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org
  from public.coaching_cases
  where id = p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;
  if not public.is_workspace_member(v_org) and not public.is_platform_admin() then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  return query
  select
    n.id,
    n.note,
    n.note_type,
    n.author_id,
    p.full_name,
    n.created_at
  from public.coaching_case_notes n
  left join public.profiles p on p.id=n.author_id
  where n.coaching_case_id=p_case_id
  order by n.created_at desc;
end;
$$;

grant execute on function public.list_coaching_cases(uuid,text,integer) to authenticated;
grant execute on function public.update_coaching_case(uuid,text,text,uuid,timestamptz,timestamptz,text) to authenticated;
grant execute on function public.add_coaching_case_note(uuid,text,text) to authenticated;
grant execute on function public.list_coaching_case_notes(uuid) to authenticated;
;

-- Source migration 20260918161935 harden_public_security_definer_execute_grants
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    execute format('revoke execute on function %s from public', r.fn);
    execute format('revoke execute on function %s from anon', r.fn);
    execute format('grant execute on function %s to authenticated', r.fn);
    execute format('grant execute on function %s to service_role', r.fn);
  end loop;
end
$$;
;

-- Source migration 20260918162024 remove_anonymous_data_api_access
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;

alter default privileges in schema public
  revoke all on tables from anon;

alter default privileges in schema public
  revoke all on sequences from anon;
;

-- Source migration 20260918162104 index_coaching_foreign_keys
create index if not exists coaching_case_notes_author_id_idx on public.coaching_case_notes(author_id);
create index if not exists coaching_case_notes_organization_id_idx on public.coaching_case_notes(organization_id);
create index if not exists coaching_cases_assigned_to_idx on public.coaching_cases(assigned_to);
create index if not exists coaching_cases_created_by_idx on public.coaching_cases(created_by);
create index if not exists coaching_cases_driver_id_idx on public.coaching_cases(driver_id);
create index if not exists coaching_cases_opened_from_alert_id_idx on public.coaching_cases(opened_from_alert_id);
;

-- Source migration 20260918162112 index_alert_and_invite_foreign_keys
create index if not exists performance_alerts_acknowledged_by_idx on public.performance_alerts(acknowledged_by);
create index if not exists performance_alerts_driver_id_idx on public.performance_alerts(driver_id);
create index if not exists performance_alerts_resolved_by_idx on public.performance_alerts(resolved_by);
create index if not exists performance_alerts_source_metric_id_idx on public.performance_alerts(source_metric_id);
create index if not exists workspace_invites_accepted_by_idx on public.workspace_invites(accepted_by);
create index if not exists workspace_invites_invited_by_idx on public.workspace_invites(invited_by);
;

-- Source migration 20260918162136 consolidate_rls_policies_r2
-- Coaching case notes: remove overlapping ALL + SELECT policies.
drop policy if exists coaching_case_notes_manage on public.coaching_case_notes;
drop policy if exists coaching_case_notes_select on public.coaching_case_notes;

create policy coaching_case_notes_select
on public.coaching_case_notes
for select
to authenticated
using (public.is_workspace_member(organization_id));

create policy coaching_case_notes_insert
on public.coaching_case_notes
for insert
to authenticated
with check (public.can_manage_workspace(organization_id));

create policy coaching_case_notes_update
on public.coaching_case_notes
for update
to authenticated
using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

create policy coaching_case_notes_delete
on public.coaching_case_notes
for delete
to authenticated
using (public.can_manage_workspace(organization_id));

-- Coaching cases.
drop policy if exists coaching_cases_manage on public.coaching_cases;
drop policy if exists coaching_cases_select on public.coaching_cases;

create policy coaching_cases_select
on public.coaching_cases
for select
to authenticated
using (public.is_workspace_member(organization_id));

create policy coaching_cases_insert
on public.coaching_cases
for insert
to authenticated
with check (public.can_manage_workspace(organization_id));

create policy coaching_cases_update
on public.coaching_cases
for update
to authenticated
using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

create policy coaching_cases_delete
on public.coaching_cases
for delete
to authenticated
using (public.can_manage_workspace(organization_id));

-- Performance alerts.
drop policy if exists performance_alerts_manage on public.performance_alerts;
drop policy if exists performance_alerts_select on public.performance_alerts;

create policy performance_alerts_select
on public.performance_alerts
for select
to authenticated
using (public.is_workspace_member(organization_id));

create policy performance_alerts_insert
on public.performance_alerts
for insert
to authenticated
with check (public.can_manage_workspace(organization_id));

create policy performance_alerts_update
on public.performance_alerts
for update
to authenticated
using (public.can_manage_workspace(organization_id))
with check (public.can_manage_workspace(organization_id));

create policy performance_alerts_delete
on public.performance_alerts
for delete
to authenticated
using (public.can_manage_workspace(organization_id));

-- Organizations: merge the two permissive SELECT policies.
drop policy if exists organizations_select_creator on public.organizations;
drop policy if exists organizations_select_members on public.organizations;

create policy organizations_select_access
on public.organizations
for select
to authenticated
using (
  (select auth.uid()) = created_by
  or private.is_org_member(id)
);
;

-- Source migration 20260918162249 restrict_owner_guard_trigger_execution
revoke execute on function public.enforce_owner_platform_superuser() from authenticated;
grant execute on function public.enforce_owner_platform_superuser() to service_role;
;

-- Source migration 20260918162448 hide_workspace_authorization_helpers
-- Repoint RLS policies to private helpers.
drop policy if exists coaching_case_notes_select on public.coaching_case_notes;
drop policy if exists coaching_case_notes_insert on public.coaching_case_notes;
drop policy if exists coaching_case_notes_update on public.coaching_case_notes;
drop policy if exists coaching_case_notes_delete on public.coaching_case_notes;

create policy coaching_case_notes_select on public.coaching_case_notes
for select to authenticated
using (private.is_org_member(organization_id));

create policy coaching_case_notes_insert on public.coaching_case_notes
for insert to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy coaching_case_notes_update on public.coaching_case_notes
for update to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']))
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy coaching_case_notes_delete on public.coaching_case_notes
for delete to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

drop policy if exists coaching_cases_select on public.coaching_cases;
drop policy if exists coaching_cases_insert on public.coaching_cases;
drop policy if exists coaching_cases_update on public.coaching_cases;
drop policy if exists coaching_cases_delete on public.coaching_cases;

create policy coaching_cases_select on public.coaching_cases
for select to authenticated
using (private.is_org_member(organization_id));

create policy coaching_cases_insert on public.coaching_cases
for insert to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy coaching_cases_update on public.coaching_cases
for update to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']))
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy coaching_cases_delete on public.coaching_cases
for delete to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

drop policy if exists performance_alerts_select on public.performance_alerts;
drop policy if exists performance_alerts_insert on public.performance_alerts;
drop policy if exists performance_alerts_update on public.performance_alerts;
drop policy if exists performance_alerts_delete on public.performance_alerts;

create policy performance_alerts_select on public.performance_alerts
for select to authenticated
using (private.is_org_member(organization_id));

create policy performance_alerts_insert on public.performance_alerts
for insert to authenticated
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy performance_alerts_update on public.performance_alerts
for update to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']))
with check (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

create policy performance_alerts_delete on public.performance_alerts
for delete to authenticated
using (private.has_org_role(organization_id, array['owner','admin','manager','dispatcher']));

-- These remain available to SECURITY DEFINER functions internally, but not as direct authenticated RPCs.
revoke execute on function public.can_manage_workspace(uuid) from authenticated;
revoke execute on function public.is_workspace_member(uuid) from authenticated;
grant execute on function public.can_manage_workspace(uuid) to service_role;
grant execute on function public.is_workspace_member(uuid) to service_role;
;

-- Source migration 20260918162519 normalize_driver_site_codes
create or replace function private.normalize_driver_site()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.site is null or btrim(new.site) = '' then
    new.site := null;
  elsif upper(btrim(new.site)) ~ '^[A-Z]{2,5}[0-9]{1,3}$' then
    new.site := upper(btrim(new.site));
  else
    new.site := null;
  end if;
  return new;
end;
$$;

drop trigger if exists normalize_driver_site_trigger on public.drivers;
create trigger normalize_driver_site_trigger
before insert or update of site on public.drivers
for each row execute function private.normalize_driver_site();

update public.drivers
set site = case
  when site is null or btrim(site) = '' then null
  when upper(btrim(site)) ~ '^[A-Z]{2,5}[0-9]{1,3}$' then upper(btrim(site))
  else null
end
where site is distinct from case
  when site is null or btrim(site) = '' then null
  when upper(btrim(site)) ~ '^[A-Z]{2,5}[0-9]{1,3}$' then upper(btrim(site))
  else null
end;
;

-- Source migration 20260918162620 lock_sensitive_tables_behind_rpc
revoke all privileges on table public.platform_admins from authenticated;
revoke all privileges on table public.platform_superusers from authenticated;
revoke all privileges on table public.workspace_invites from authenticated;

grant all privileges on table public.platform_admins to service_role;
grant all privileges on table public.platform_superusers to service_role;
grant all privileges on table public.workspace_invites to service_role;
;

-- Source migration 20260918170225 enforce_team_site_scope_on_operational_data
create or replace function private.can_access_site(
  p_organization_id uuid,
  p_site text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and (
        m.role in ('owner','admin')
        or cardinality(coalesce(m.site_scope, '{}'::text[])) = 0
        or (
          p_site is not null
          and upper(btrim(p_site)) = any(coalesce(m.site_scope, '{}'::text[]))
        )
      )
  );
$$;

create or replace function private.can_access_driver(
  p_organization_id uuid,
  p_driver_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.drivers d
    where d.organization_id = p_organization_id
      and d.id = p_driver_id
      and private.can_access_site(d.organization_id, d.site)
  );
$$;

create or replace function private.can_access_coaching_case(
  p_organization_id uuid,
  p_case_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.coaching_cases c
    where c.organization_id = p_organization_id
      and c.id = p_case_id
      and private.can_access_driver(c.organization_id, c.driver_id)
  );
$$;

-- Drivers
drop policy if exists drivers_select_members on public.drivers;
create policy drivers_select_members
on public.drivers
for select
to authenticated
using (private.can_access_site(organization_id, site));

drop policy if exists drivers_insert_ops on public.drivers;
create policy drivers_insert_ops
on public.drivers
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
);

drop policy if exists drivers_update_ops on public.drivers;
create policy drivers_update_ops
on public.drivers
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
);

-- Driver metrics
drop policy if exists driver_metrics_select_members on public.driver_metrics;
create policy driver_metrics_select_members
on public.driver_metrics
for select
to authenticated
using (private.can_access_driver(organization_id, driver_id));

drop policy if exists driver_metrics_insert_ops on public.driver_metrics;
create policy driver_metrics_insert_ops
on public.driver_metrics
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_driver(organization_id, driver_id)
);

drop policy if exists driver_metrics_update_ops on public.driver_metrics;
create policy driver_metrics_update_ops
on public.driver_metrics
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_driver(organization_id, driver_id)
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_driver(organization_id, driver_id)
);

-- Site scorecards
drop policy if exists site_scorecards_select on public.site_scorecards;
create policy site_scorecards_select
on public.site_scorecards
for select
to authenticated
using (private.can_access_site(organization_id, site));

drop policy if exists site_scorecards_insert on public.site_scorecards;
create policy site_scorecards_insert
on public.site_scorecards
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
);

drop policy if exists site_scorecards_update on public.site_scorecards;
create policy site_scorecards_update
on public.site_scorecards
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and private.can_access_site(organization_id, site)
);

-- Performance alerts
drop policy if exists performance_alerts_select on public.performance_alerts;
create policy performance_alerts_select
on public.performance_alerts
for select
to authenticated
using (
  case
    when driver_id is not null then private.can_access_driver(organization_id, driver_id)
    else private.can_access_site(organization_id, site)
  end
);

drop policy if exists performance_alerts_insert on public.performance_alerts;
create policy performance_alerts_insert
on public.performance_alerts
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
);

drop policy if exists performance_alerts_update on public.performance_alerts;
create policy performance_alerts_update
on public.performance_alerts
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
);

drop policy if exists performance_alerts_delete on public.performance_alerts;
create policy performance_alerts_delete
on public.performance_alerts
for delete
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
);

-- Coaching cases
drop policy if exists coaching_cases_select on public.coaching_cases;
create policy coaching_cases_select
on public.coaching_cases
for select
to authenticated
using (private.can_access_driver(organization_id, driver_id));

drop policy if exists coaching_cases_insert on public.coaching_cases;
create policy coaching_cases_insert
on public.coaching_cases
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_driver(organization_id, driver_id)
);

drop policy if exists coaching_cases_update on public.coaching_cases;
create policy coaching_cases_update
on public.coaching_cases
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_driver(organization_id, driver_id)
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_driver(organization_id, driver_id)
);

drop policy if exists coaching_cases_delete on public.coaching_cases;
create policy coaching_cases_delete
on public.coaching_cases
for delete
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_driver(organization_id, driver_id)
);

-- Coaching notes inherit the coaching case's driver/site scope.
drop policy if exists coaching_case_notes_select on public.coaching_case_notes;
create policy coaching_case_notes_select
on public.coaching_case_notes
for select
to authenticated
using (private.can_access_coaching_case(organization_id, coaching_case_id));

drop policy if exists coaching_case_notes_insert on public.coaching_case_notes;
create policy coaching_case_notes_insert
on public.coaching_case_notes
for insert
to authenticated
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_coaching_case(organization_id, coaching_case_id)
);

drop policy if exists coaching_case_notes_update on public.coaching_case_notes;
create policy coaching_case_notes_update
on public.coaching_case_notes
for update
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_coaching_case(organization_id, coaching_case_id)
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_coaching_case(organization_id, coaching_case_id)
);

drop policy if exists coaching_case_notes_delete on public.coaching_case_notes;
create policy coaching_case_notes_delete
on public.coaching_case_notes
for delete
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin','manager','dispatcher'])
  and private.can_access_coaching_case(organization_id, coaching_case_id)
);
;

-- Source migration 20260918170741 enforce_site_scope_in_alert_and_coaching_rpcs
create or replace function private.is_platform_privileged()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.platform_superusers ps where ps.user_id = (select auth.uid())
  );
$$;

create or replace function public.list_performance_alerts(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 200
)
returns table(
  id uuid, driver_id uuid, driver_name text, trid text, site text,
  period_label text, alert_type text, metric text, threshold numeric,
  actual_value numeric, severity text, title text, message text,
  status text, metadata jsonb, created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorized to view alerts for this workspace' using errcode='42501';
  end if;

  return query
  select
    a.id, a.driver_id, d.full_name, d.trid, coalesce(a.site,d.site),
    a.period_label, a.alert_type, a.metric, a.threshold, a.actual_value,
    a.severity, a.title, a.message, a.status, a.metadata, a.created_at, a.updated_at
  from public.performance_alerts a
  left join public.drivers d on d.id=a.driver_id
  where a.organization_id=p_organization_id
    and (p_status is null or a.status=p_status)
    and (
      private.is_platform_privileged()
      or case
        when a.driver_id is not null then private.can_access_driver(a.organization_id,a.driver_id)
        else private.can_access_site(a.organization_id,coalesce(a.site,d.site))
      end
    )
  order by
    case a.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    a.created_at desc
  limit greatest(1,least(coalesce(p_limit,200),500));
end;
$$;

create or replace function public.list_coaching_cases(
  p_organization_id uuid,
  p_status text default null,
  p_limit integer default 200
)
returns table(
  id uuid, driver_id uuid, driver_name text, trid text, site text,
  title text, reason text, metric text, priority text, status text,
  assigned_to uuid, assigned_name text, created_by uuid, due_at timestamptz,
  acknowledged_at timestamptz, follow_up_at timestamptz, closed_at timestamptz,
  outcome text, metadata jsonb, created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_workspace_member(p_organization_id)
     and not private.is_platform_privileged() then
    raise exception 'Not authorized to view coaching cases for this workspace' using errcode='42501';
  end if;

  return query
  select
    c.id, c.driver_id, d.full_name, d.trid, d.site, c.title, c.reason,
    c.metric, c.priority, c.status, c.assigned_to, p.full_name, c.created_by,
    c.due_at, c.acknowledged_at, c.follow_up_at, c.closed_at, c.outcome,
    c.metadata, c.created_at, c.updated_at
  from public.coaching_cases c
  left join public.drivers d on d.id=c.driver_id
  left join public.profiles p on p.id=c.assigned_to
  where c.organization_id=p_organization_id
    and (p_status is null or c.status=p_status)
    and (
      private.is_platform_privileged()
      or private.can_access_driver(c.organization_id,c.driver_id)
    )
  order by
    case c.priority when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end,
    case when c.status <> 'closed' and c.due_at is not null and c.due_at < now() then 0 else 1 end,
    c.created_at desc
  limit greatest(1,least(coalesce(p_limit,200),500));
end;
$$;

create or replace function public.list_coaching_case_notes(p_case_id uuid)
returns table(
  id uuid, note text, note_type text, author_id uuid,
  author_name text, created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_driver uuid;
begin
  select organization_id,driver_id into v_org,v_driver
  from public.coaching_cases
  where id=p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;

  if not private.is_platform_privileged() and (
    not public.is_workspace_member(v_org)
    or not private.can_access_driver(v_org,v_driver)
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  return query
  select n.id,n.note,n.note_type,n.author_id,p.full_name,n.created_at
  from public.coaching_case_notes n
  left join public.profiles p on p.id=n.author_id
  where n.coaching_case_id=p_case_id
  order by n.created_at desc;
end;
$$;

create or replace function public.acknowledge_performance_alert(p_alert_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_driver uuid;
  v_site text;
begin
  select organization_id,driver_id,site into v_org,v_driver,v_site
  from public.performance_alerts where id=p_alert_id;

  if v_org is null then raise exception 'Alert not found'; end if;

  if not private.is_platform_privileged() and (
    not public.can_manage_workspace(v_org)
    or not (
      case when v_driver is not null
        then private.can_access_driver(v_org,v_driver)
        else private.can_access_site(v_org,v_site)
      end
    )
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  update public.performance_alerts
  set status='acknowledged',
      acknowledged_by=(select auth.uid()),
      acknowledged_at=now(),
      updated_at=now()
  where id=p_alert_id and status='open';
end;
$$;

create or replace function public.resolve_performance_alert(p_alert_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_driver uuid;
  v_site text;
begin
  select organization_id,driver_id,site into v_org,v_driver,v_site
  from public.performance_alerts where id=p_alert_id;

  if v_org is null then raise exception 'Alert not found'; end if;

  if not private.is_platform_privileged() and (
    not public.can_manage_workspace(v_org)
    or not (
      case when v_driver is not null
        then private.can_access_driver(v_org,v_driver)
        else private.can_access_site(v_org,v_site)
      end
    )
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  update public.performance_alerts
  set status='resolved',
      resolved_by=(select auth.uid()),
      resolved_at=now(),
      updated_at=now()
  where id=p_alert_id;
end;
$$;

create or replace function public.open_coaching_case_from_alert(p_alert_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alert public.performance_alerts%rowtype;
  v_case_id uuid;
  v_priority text;
begin
  select * into v_alert from public.performance_alerts where id=p_alert_id;
  if not found then raise exception 'Alert not found'; end if;

  if not private.is_platform_privileged() and (
    not public.can_manage_workspace(v_alert.organization_id)
    or not private.can_access_driver(v_alert.organization_id,v_alert.driver_id)
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  select id into v_case_id
  from public.coaching_cases
  where opened_from_alert_id=p_alert_id and status <> 'closed'
  order by created_at desc
  limit 1;

  if v_case_id is not null then return v_case_id; end if;

  v_priority := case v_alert.severity
    when 'critical' then 'critical'
    when 'high' then 'high'
    else 'medium'
  end;

  insert into public.coaching_cases(
    organization_id,driver_id,opened_from_alert_id,title,reason,metric,
    priority,status,created_by,due_at,follow_up_at,metadata
  ) values (
    v_alert.organization_id,v_alert.driver_id,v_alert.id,
    'Coaching: ' || v_alert.title,v_alert.message,v_alert.metric,
    v_priority,'open',(select auth.uid()),now()+interval '7 days',
    now()+interval '7 days',
    jsonb_build_object('source','performance_alert','alert_type',v_alert.alert_type,'period_label',v_alert.period_label)
  )
  returning id into v_case_id;

  update public.performance_alerts
  set status=case when status='resolved' then status else 'acknowledged' end,
      acknowledged_by=coalesce(acknowledged_by,(select auth.uid())),
      acknowledged_at=coalesce(acknowledged_at,now()),
      updated_at=now()
  where id=p_alert_id;

  return v_case_id;
end;
$$;

create or replace function public.add_coaching_case_note(
  p_case_id uuid,
  p_note text,
  p_note_type text default 'note'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_driver uuid;
  v_id uuid;
begin
  select organization_id,driver_id into v_org,v_driver
  from public.coaching_cases
  where id=p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;

  if not private.is_platform_privileged() and (
    not public.can_manage_workspace(v_org)
    or not private.can_access_driver(v_org,v_driver)
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  if nullif(btrim(p_note),'') is null then raise exception 'Note cannot be empty'; end if;

  insert into public.coaching_case_notes(
    organization_id,coaching_case_id,author_id,note,note_type
  ) values (
    v_org,p_case_id,(select auth.uid()),btrim(p_note),
    coalesce(nullif(btrim(p_note_type),''),'note')
  )
  returning id into v_id;

  update public.coaching_cases set updated_at=now() where id=p_case_id;
  return v_id;
end;
$$;

create or replace function public.update_coaching_case(
  p_case_id uuid,
  p_status text default null,
  p_priority text default null,
  p_assigned_to uuid default null,
  p_due_at timestamptz default null,
  p_follow_up_at timestamptz default null,
  p_outcome text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_driver uuid;
begin
  select organization_id,driver_id into v_org,v_driver
  from public.coaching_cases
  where id=p_case_id;

  if v_org is null then raise exception 'Coaching case not found'; end if;

  if not private.is_platform_privileged() and (
    not public.can_manage_workspace(v_org)
    or not private.can_access_driver(v_org,v_driver)
  ) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  if p_status is not null and p_status not in (
    'open','assigned','acknowledged','follow_up','improved','not_improved','closed'
  ) then raise exception 'Invalid coaching status'; end if;

  if p_priority is not null and p_priority not in ('low','medium','high','critical') then
    raise exception 'Invalid coaching priority';
  end if;

  update public.coaching_cases
  set
    status=coalesce(p_status,status),
    priority=coalesce(p_priority,priority),
    assigned_to=case when p_assigned_to is not null then p_assigned_to else assigned_to end,
    due_at=coalesce(p_due_at,due_at),
    follow_up_at=coalesce(p_follow_up_at,follow_up_at),
    outcome=coalesce(p_outcome,outcome),
    acknowledged_at=case
      when coalesce(p_status,status)='acknowledged' and acknowledged_at is null then now()
      else acknowledged_at
    end,
    closed_at=case
      when coalesce(p_status,status)='closed' and closed_at is null then now()
      when p_status is not null and p_status <> 'closed' then null
      else closed_at
    end,
    updated_at=now()
  where id=p_case_id;
end;
$$;

create or replace function public.refresh_performance_alerts(p_organization_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_total integer := 0;
begin
  if (select auth.uid()) is not null
     and not private.is_platform_privileged()
     and not public.can_manage_workspace(p_organization_id) then
    raise exception 'Not authorized to refresh alerts for this workspace' using errcode='42501';
  end if;

  for r in
    with latest_period as (
      select driver_id,max(coalesce(period_end,period_start,created_at::date)) as period_key
      from public.driver_metrics
      where organization_id=p_organization_id
        and driver_id is not null
      group by driver_id
    )
    select dm.id
    from public.driver_metrics dm
    join latest_period lp
      on lp.driver_id=dm.driver_id
     and lp.period_key=coalesce(dm.period_end,dm.period_start,dm.created_at::date)
    where dm.organization_id=p_organization_id
      and (
        private.is_platform_privileged()
        or (select auth.uid()) is null
        or private.can_access_driver(dm.organization_id,dm.driver_id)
      )
      and (
        dm.iadc is not null or dm.fico is not null or dm.dcr is not null
        or dm.concessions is not null or dm.performance is not null or dm.scorecard_score is not null
      )
  loop
    v_total := v_total + public.generate_driver_alerts_for_metric(r.id);
  end loop;

  return v_total;
end;
$$;
;

-- Source migration 20260918174445 scope_feedback_events_rls_by_site
alter policy feedback_events_select
on public.feedback_events
using (
  case
    when driver_id is not null then private.can_access_driver(organization_id, driver_id)
    else private.can_access_site(organization_id, site)
  end
);

alter policy feedback_events_insert
on public.feedback_events
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
);

alter policy feedback_events_update
on public.feedback_events
using (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
)
with check (
  private.has_org_role(organization_id, array['owner','admin','manager'])
  and (
    case
      when driver_id is not null then private.can_access_driver(organization_id, driver_id)
      else private.can_access_site(organization_id, site)
    end
  )
);
;

-- Source migration 20260918184758 harden_site_scope_and_sensitive_rpcs
alter table public.unmatched_driver_records
  add column if not exists site text;

update public.unmatched_driver_records
set site = nullif(btrim(payload #>> '{driver,site}'), '')
where site is null
  and nullif(btrim(payload #>> '{driver,site}'), '') is not null
  and upper(btrim(payload #>> '{driver,site}')) <> 'UNKNOWN';

drop policy if exists driver_aliases_select on public.driver_aliases;
create policy driver_aliases_select
on public.driver_aliases
for select
to authenticated
using (
  private.is_platform_privileged()
  or private.can_access_driver(organization_id, driver_id)
);

drop policy if exists driver_aliases_insert on public.driver_aliases;
create policy driver_aliases_insert
on public.driver_aliases
for insert
to authenticated
with check (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  )
);

drop policy if exists driver_aliases_update on public.driver_aliases;
create policy driver_aliases_update
on public.driver_aliases
for update
to authenticated
using (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  )
)
with check (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  )
);

drop policy if exists unmatched_driver_records_select on public.unmatched_driver_records;
create policy unmatched_driver_records_select
on public.unmatched_driver_records
for select
to authenticated
using (
  private.is_platform_privileged()
  or private.can_access_site(organization_id, site)
);

drop policy if exists unmatched_driver_records_insert on public.unmatched_driver_records;
create policy unmatched_driver_records_insert
on public.unmatched_driver_records
for insert
to authenticated
with check (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_site(organization_id, site)
  )
);

drop policy if exists unmatched_driver_records_update on public.unmatched_driver_records;
create policy unmatched_driver_records_update
on public.unmatched_driver_records
for update
to authenticated
using (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_site(organization_id, site)
  )
)
with check (
  private.is_platform_privileged()
  or (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_site(organization_id, site)
  )
);

create or replace function public.choose_free_plan(p_organization_id uuid)
returns table(plan text, subscription_status text, onboarding_completed boolean)
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.organizations
     set plan = 'free',
         subscription_status = 'free',
         trial_started_at = null,
         trial_ends_at = null,
         onboarding_completed = true,
         plan_chosen_at = coalesce(plan_chosen_at, now()),
         billing_updated_at = now(),
         updated_at = now()
   where id = p_organization_id;

  return query select 'free'::text, 'free'::text, true;
end;
$function$;

create or replace function public.start_workspace_trial(p_organization_id uuid)
returns table(plan text, subscription_status text, trial_ends_at timestamptz, onboarding_completed boolean)
language plpgsql
security definer
set search_path to ''
as $function$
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
   where id = p_organization_id;

  return query select 'full'::text, 'trialing'::text, v_end, true;
end;
$function$;

create or replace function public.resolve_driver_identity(
  p_organization_id uuid,
  p_driver_id uuid,
  p_full_name text,
  p_normalized_name text,
  p_name_signature text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_normalized text := btrim(coalesce(p_normalized_name, ''));
  v_signature text := btrim(coalesce(p_name_signature, ''));
  v_trid text;
begin
  if not private.is_platform_privileged()
     and (
       not private.has_org_role(p_organization_id, array['owner','admin','manager'])
       or not private.can_access_driver(p_organization_id, p_driver_id)
     ) then
    raise exception 'Not authorised to resolve driver identities' using errcode = '42501';
  end if;

  if char_length(v_name) < 3 or position(' ' in v_name) = 0 then
    raise exception 'Please enter the driver full name';
  end if;

  if v_normalized = '' or v_signature = '' then
    raise exception 'Invalid normalized driver name';
  end if;

  update public.drivers
     set full_name = v_name,
         updated_at = now()
   where id = p_driver_id
     and organization_id = p_organization_id
  returning trid into v_trid;

  if v_trid is null then
    raise exception 'Driver was not found in this workspace';
  end if;

  insert into public.driver_aliases(
    organization_id, driver_id, alias_type, alias_value, alias_normalized, confidence, source
  ) values
    (p_organization_id, p_driver_id, 'name', v_name, v_normalized, 1, 'manual resolution'),
    (p_organization_id, p_driver_id, 'mentor_name', v_name, v_signature, 1, 'manual resolution')
  on conflict (organization_id, alias_type, alias_normalized)
  do update set
    driver_id = excluded.driver_id,
    alias_value = excluded.alias_value,
    confidence = 1,
    source = 'manual resolution';

  return jsonb_build_object(
    'driver_id', p_driver_id,
    'trid', v_trid,
    'full_name', v_name,
    'saved', true
  );
end;
$function$;

create or replace function public.resolve_unmatched_driver_record(
  p_organization_id uuid,
  p_record_id uuid,
  p_driver_id uuid,
  p_alias_name text,
  p_normalized_name text,
  p_name_signature text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_name text := regexp_replace(btrim(coalesce(p_alias_name, '')), '\s+', ' ', 'g');
  v_site text;
begin
  select u.site
    into v_site
  from public.unmatched_driver_records u
  where u.id = p_record_id
    and u.organization_id = p_organization_id;

  if not found then
    raise exception 'Unmatched record was not found in this workspace';
  end if;

  if not private.is_platform_privileged()
     and (
       not private.has_org_role(p_organization_id, array['owner','admin','manager'])
       or not private.can_access_site(p_organization_id, v_site)
       or not private.can_access_driver(p_organization_id, p_driver_id)
     ) then
    raise exception 'Not authorised to resolve imported records' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.drivers d
    where d.id = p_driver_id
      and d.organization_id = p_organization_id
  ) then
    raise exception 'Target driver was not found in this workspace';
  end if;

  if v_name <> ''
     and btrim(coalesce(p_normalized_name,'')) <> ''
     and btrim(coalesce(p_name_signature,'')) <> '' then
    insert into public.driver_aliases(
      organization_id, driver_id, alias_type, alias_value, alias_normalized, confidence, source
    ) values
      (p_organization_id, p_driver_id, 'name', v_name, btrim(p_normalized_name), 1, 'manual data-quality resolution'),
      (p_organization_id, p_driver_id, 'mentor_name', v_name, btrim(p_name_signature), 1, 'manual data-quality resolution')
    on conflict (organization_id, alias_type, alias_normalized)
    do update set
      driver_id = excluded.driver_id,
      alias_value = excluded.alias_value,
      confidence = 1,
      source = 'manual data-quality resolution';
  end if;

  update public.unmatched_driver_records
     set status = 'resolved',
         matched_driver_id = p_driver_id,
         resolved_at = now()
   where id = p_record_id
     and organization_id = p_organization_id;

  return jsonb_build_object('record_id', p_record_id, 'driver_id', p_driver_id, 'resolved', true);
end;
$function$;

create or replace function public.sync_driver_directory(p_organization_id uuid)
returns table(updated_names integer, updated_sites integer)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_names integer := 0;
  v_sites integer := 0;
  v_single_site text;
begin
  if not private.is_platform_privileged()
     and not private.has_org_role(p_organization_id, array['owner','admin','manager']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;

  with best_name as (
    select distinct on (a.driver_id)
      a.driver_id,
      a.alias_value
    from public.driver_aliases a
    where a.organization_id = p_organization_id
      and a.alias_type in ('name','mentor_name')
      and a.alias_value is not null
      and btrim(a.alias_value) <> ''
      and lower(a.alias_value) not like 'unresolved%'
      and (
        private.is_platform_privileged()
        or private.can_access_driver(p_organization_id, a.driver_id)
      )
    order by a.driver_id,
      case when a.alias_type='name' then 0 else 1 end,
      a.confidence desc nulls last,
      length(a.alias_value) desc
  )
  update public.drivers d
     set full_name = b.alias_value,
         updated_at = now()
    from best_name b
   where d.id = b.driver_id
     and d.organization_id = p_organization_id
     and (
       private.is_platform_privileged()
       or private.can_access_driver(p_organization_id, d.id)
     )
     and (
       d.full_name is null
       or btrim(d.full_name)=''
       or lower(d.full_name) like 'unresolved%'
       or upper(d.full_name)=upper(d.trid)
     );
  get diagnostics v_names = row_count;

  select case when count(distinct d.site)=1 then min(d.site) else null end
    into v_single_site
  from public.drivers d
  where d.organization_id=p_organization_id
    and d.site is not null
    and btrim(d.site)<>''
    and (
      private.is_platform_privileged()
      or private.can_access_driver(p_organization_id, d.id)
    );

  if v_single_site is not null then
    update public.drivers d
       set site=v_single_site,
           updated_at=now()
     where d.organization_id=p_organization_id
       and (d.site is null or btrim(d.site)='')
       and (
         private.is_platform_privileged()
         or private.can_access_driver(p_organization_id, d.id)
       );
    get diagnostics v_sites = row_count;
  end if;

  return query select v_names, v_sites;
end;
$function$;

create or replace function public.get_command_center_summary(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_period_label text;
  v_period_key date;
  v_result jsonb;
begin
  if not private.is_platform_privileged()
     and not public.is_workspace_member(p_organization_id) then
    raise exception 'Not authorized to view command centre for this workspace' using errcode='42501';
  end if;

  select
    coalesce(nullif(btrim(dm.week_label), ''), to_char(coalesce(dm.period_end, dm.period_start, dm.created_at::date), 'YYYY-MM-DD')),
    coalesce(dm.period_end, dm.period_start, dm.created_at::date)
  into v_period_label, v_period_key
  from public.driver_metrics dm
  where dm.organization_id = p_organization_id
    and dm.driver_id is not null
    and (
      private.is_platform_privileged()
      or private.can_access_driver(p_organization_id, dm.driver_id)
    )
  order by coalesce(dm.period_end, dm.period_start, dm.created_at::date) desc, dm.created_at desc
  limit 1;

  with current_alerts as (
    select a.*
    from public.performance_alerts a
    where a.organization_id = p_organization_id
      and a.period_label = v_period_label
      and a.status in ('open','acknowledged')
      and (
        private.is_platform_privileged()
        or case
          when a.driver_id is not null then private.can_access_driver(p_organization_id, a.driver_id)
          else private.can_access_site(p_organization_id, a.site)
        end
      )
  ), alert_counts as (
    select
      count(*) as total,
      count(*) filter (where severity='critical') as critical,
      count(*) filter (where severity='high') as high,
      count(*) filter (where severity='medium') as medium,
      count(*) filter (where alert_type='iadc_below_target') as iadc,
      count(*) filter (where alert_type='fico_below_target') as fico,
      count(*) filter (where alert_type='dcr_drop') as dcr_drop,
      count(*) filter (where alert_type='repeat_concessions') as repeat_concessions,
      count(*) filter (where alert_type='performance_deterioration') as deteriorating
    from current_alerts
  ), coaching as (
    select
      count(*) filter (where c.status <> 'closed') as open_cases,
      count(*) filter (where c.status <> 'closed' and c.due_at is not null and c.due_at < now()) as overdue_cases,
      count(*) filter (where c.status='closed') as closed_cases
    from public.coaching_cases c
    where c.organization_id=p_organization_id
      and (
        private.is_platform_privileged()
        or private.can_access_driver(p_organization_id, c.driver_id)
      )
  ), priorities as (
    select coalesce(jsonb_agg(x order by x.rank_score desc, x.driver_name asc), '[]'::jsonb) as rows
    from (
      select
        d.id as driver_id,
        d.full_name as driver_name,
        d.trid,
        d.site,
        count(*) as alert_count,
        count(*) filter (where a.severity='critical') as critical_count,
        count(*) filter (where a.severity='high') as high_count,
        count(*) filter (where a.severity='medium') as medium_count,
        sum(case a.severity when 'critical' then 100 when 'high' then 40 when 'medium' then 15 else 5 end) as rank_score,
        jsonb_agg(jsonb_build_object(
          'id',a.id,
          'type',a.alert_type,
          'metric',a.metric,
          'severity',a.severity,
          'title',a.title,
          'actual_value',a.actual_value,
          'threshold',a.threshold,
          'status',a.status
        ) order by case a.severity when 'critical' then 1 when 'high' then 2 when 'medium' then 3 else 4 end, a.created_at desc) as alerts
      from current_alerts a
      join public.drivers d on d.id=a.driver_id
      group by d.id,d.full_name,d.trid,d.site
      order by rank_score desc, d.full_name asc
      limit 12
    ) x
  )
  select jsonb_build_object(
    'period_label', v_period_label,
    'period_key', v_period_key,
    'alerts', jsonb_build_object(
      'total', ac.total,
      'critical', ac.critical,
      'high', ac.high,
      'medium', ac.medium,
      'iadc', ac.iadc,
      'fico', ac.fico,
      'dcr_drop', ac.dcr_drop,
      'repeat_concessions', ac.repeat_concessions,
      'deteriorating', ac.deteriorating
    ),
    'coaching', jsonb_build_object(
      'open', c.open_cases,
      'overdue', c.overdue_cases,
      'closed', c.closed_cases
    ),
    'priority_drivers', p.rows,
    'generated_at', now()
  ) into v_result
  from alert_counts ac
  cross join coaching c
  cross join priorities p;

  return coalesce(v_result, jsonb_build_object(
    'period_label',v_period_label,
    'period_key',v_period_key,
    'alerts',jsonb_build_object('total',0,'critical',0,'high',0,'medium',0,'iadc',0,'fico',0,'dcr_drop',0,'repeat_concessions',0,'deteriorating',0),
    'coaching',jsonb_build_object('open',0,'overdue',0,'closed',0),
    'priority_drivers','[]'::jsonb,
    'generated_at',now()
  ));
end;
$function$;
;

-- Source migration 20260918194927 backfill_driver_site_from_metric_sources
with source_sites as (
  select
    dm.driver_id,
    upper((regexp_match(
      source_file,
      '(^|[^A-Z0-9])(D[A-Z]{1,4}[0-9]{1,3})([^A-Z0-9]|$)',
      'i'
    ))[2]) as site
  from public.driver_metrics dm
  cross join lateral jsonb_array_elements_text(
    coalesce(dm.raw_data->'source_files','[]'::jsonb)
  ) as source_file
  where dm.driver_id is not null
),
resolved as (
  select
    driver_id,
    min(site) as site
  from source_sites
  where site is not null
  group by driver_id
  having count(distinct site)=1
)
update public.drivers d
set
  site = r.site,
  updated_at = now()
from resolved r
where d.id = r.driver_id
  and (d.site is null or btrim(d.site)='');
;

-- Source migration 20260919161809 add_mentor_daily_snapshots
create table public.mentor_daily_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  source_import_id uuid references public.imports(id) on delete set null,
  report_date date not null,
  week_label text not null,
  mentor_score numeric,
  raw_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint mentor_daily_score_range check (
    mentor_score is null or (mentor_score >= 0 and mentor_score <= 1000)
  ),
  constraint mentor_daily_org_driver_date_unique unique (organization_id, driver_id, report_date)
);

create index mentor_daily_org_date_idx
  on public.mentor_daily_snapshots (organization_id, report_date desc);

create index mentor_daily_driver_date_idx
  on public.mentor_daily_snapshots (driver_id, report_date desc);

create index mentor_daily_source_import_idx
  on public.mentor_daily_snapshots (source_import_id);

alter table public.mentor_daily_snapshots enable row level security;

grant select, insert, update, delete on public.mentor_daily_snapshots to authenticated;
revoke all on public.mentor_daily_snapshots from anon;

create policy mentor_daily_select_members
  on public.mentor_daily_snapshots
  for select
  to authenticated
  using (private.can_access_driver(organization_id, driver_id));

create policy mentor_daily_insert_ops
  on public.mentor_daily_snapshots
  for insert
  to authenticated
  with check (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  );

create policy mentor_daily_update_ops
  on public.mentor_daily_snapshots
  for update
  to authenticated
  using (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  )
  with check (
    private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_driver(organization_id, driver_id)
  );

create policy mentor_daily_delete_admin
  on public.mentor_daily_snapshots
  for delete
  to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']));
;

-- Source migration 20260919163110 preserve_mentor_daily_source_rows
alter table public.mentor_daily_snapshots
  add column if not exists source_identity_key text;

update public.mentor_daily_snapshots
set source_identity_key = coalesce(
  nullif(raw_data #>> '{mentor,identityKey}', ''),
  driver_id::text
)
where source_identity_key is null;

alter table public.mentor_daily_snapshots
  alter column source_identity_key set not null;

alter table public.mentor_daily_snapshots
  drop constraint if exists mentor_daily_org_driver_date_unique;

drop index if exists public.mentor_daily_org_driver_date_unique;

create unique index if not exists mentor_daily_org_date_source_unique
  on public.mentor_daily_snapshots (organization_id, report_date, source_identity_key);

create index if not exists mentor_daily_driver_date_source_idx
  on public.mentor_daily_snapshots (driver_id, report_date desc, source_identity_key);
;