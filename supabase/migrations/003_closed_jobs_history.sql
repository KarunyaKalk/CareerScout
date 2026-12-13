-- 003: never delete a job just because its posting closed.
--
-- When a company board stops listing a job, or an aggregator job is older than
-- 60 days, the collector now MARKS it closed instead of deleting it. Each user is
-- then asked "Did you apply?":
--   'applied'     -> the job moves out of the jobs list into History (status = applied)
--   'not_applied' -> the job stays in the jobs list as it is, and is not asked again
--
-- Safe to run more than once. Table-level grants from 001 already cover the new
-- columns (authenticated: select on jobs, select/insert/update/delete own user_jobs;
-- service_role: full DML), and the existing RLS policies apply unchanged.

alter table public.jobs
  add column if not exists closed_at timestamptz,
  add column if not exists closed_reason text;

alter table public.jobs drop constraint if exists jobs_closed_reason_check;
alter table public.jobs
  add constraint jobs_closed_reason_check
  check (closed_reason is null or closed_reason in ('delisted', 'expired'));

create index if not exists jobs_closed_at_idx on public.jobs (closed_at) where closed_at is not null;

alter table public.user_jobs
  add column if not exists closed_answer text;

alter table public.user_jobs drop constraint if exists user_jobs_closed_answer_check;
alter table public.user_jobs
  add constraint user_jobs_closed_answer_check
  check (closed_answer is null or closed_answer in ('applied', 'not_applied'));
