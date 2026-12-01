-- Enforce underlying drivers and driver_metrics RLS for every scorecard read.
alter view public.driver_scorecards set (security_invoker = true);
revoke all on public.driver_scorecards from anon;
