-- Protect premium-only weekly metrics while preserving unchanged historical values.
create function private.guard_free_weekly_premium_fields() returns trigger
language plpgsql security invoker set search_path to '' as $$
declare old_iadc numeric; old_reattempts numeric; old_raw jsonb := '{}'::jsonb;
begin
  if current_user <> 'authenticated' or private.is_platform_privileged() or private.has_minimum_workspace_plan(new.organization_id,1) then return new; end if;
  if tg_op = 'UPDATE' and new.organization_id = old.organization_id and new.driver_id = old.driver_id and new.week_label is not distinct from old.week_label and new.site is not distinct from old.site then
    old_iadc := old.iadc; old_reattempts := old.reattempts; old_raw := old.raw_data;
  end if;
  if (new.iadc is not null and new.iadc is distinct from old_iadc)
     or (new.reattempts is not null and new.reattempts is distinct from old_reattempts)
     or (nullif(new.raw_data->'iadc','null'::jsonb) is not null and nullif(new.raw_data->'iadc','null'::jsonb) is distinct from nullif(old_raw->'iadc','null'::jsonb))
     or (nullif(new.raw_data->'reattempts','null'::jsonb) is not null and nullif(new.raw_data->'reattempts','null'::jsonb) is distinct from nullif(old_raw->'reattempts','null'::jsonb)) then
    raise exception 'IADC and reattempt metric imports require an active paid plan' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_free_weekly_premium_fields() from public, anon, authenticated;
create trigger launch_free_weekly_premium_guard after insert or update on public.driver_metrics for each row execute function private.guard_free_weekly_premium_fields();
