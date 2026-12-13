-- 004: add "marketing" as a job area (track).
--
-- jobs.track is free text, so only the resumes.tracks CHECK needs to allow the new value.
-- Safe to run more than once.

alter table public.resumes drop constraint if exists resumes_tracks_check;
alter table public.resumes
  add constraint resumes_tracks_check
  check (tracks <@ array['software', 'data', 'product', 'design', 'marketing']::text[]);
