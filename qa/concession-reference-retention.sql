-- Release candidate: execute only after the reference table and RLS are verified.
-- PostgreSQL cron runs inside the database, not through an exposed API.
-- Retention is 90 days from verification; expired references are already invisible to users.
-- Every minute, delete expired references only; the expiry index supports this predicate.
-- Existing feedback events, scorecards and driver records are not targeted.
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule(
  'metrixiq-concession-reference-retention',
  '* * * * *',
  $job$DELETE FROM public.concession_destination_evidence WHERE expires_at <= now();$job$
);
