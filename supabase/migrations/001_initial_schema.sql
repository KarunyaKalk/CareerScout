-- CareerScout Cloud: initial schema
-- Tables: profiles, jobs, user_jobs, scrape_runs, connector_credentials
--
-- Security model
--   * Browser clients use the anon key + user JWT (role `authenticated`) and are bound by RLS.
--   * Global jobs, scrape runs and connector credentials are written only by trusted server
--     code using the service role key (which bypasses RLS and is never sent to the browser).
--   * Connector tokens are stored as SHA-256 hex hashes only; raw tokens are never stored.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  target_roles   text[] not null default '{}',
  locations      text[] not null default '{}',
  grad_year      smallint check (grad_year between 2000 and 2100),
  skills         text[] not null default '{}',
  resume_summary text check (char_length(resume_summary) <= 20000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create an empty profile automatically when a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- jobs: global, deduplicated job listings
--   url_fp: fingerprint of the normalized apply/listing URL
--   ct_fp:  fingerprint of normalized company + title + location
--   Both are unique so the same opening is stored once even when it is found
--   at different URLs or from different sources.
-- ---------------------------------------------------------------------------

create table public.jobs (
  id            uuid primary key default gen_random_uuid(),
  url_fp        text not null,
  ct_fp         text not null,
  company       text not null check (char_length(company) between 1 and 300),
  title         text not null check (char_length(title) between 1 and 300),
  location      text,
  posted_date   date,
  source        text not null check (char_length(source) between 1 and 100),
  apply_link    text not null check (apply_link ~* '^https?://'),
  description   text,
  track         text,
  is_direct_ats boolean not null default false,
  first_seen    timestamptz not null default now(),
  constraint jobs_url_fp_key unique (url_fp),
  constraint jobs_ct_fp_key unique (ct_fp)
);

create index jobs_first_seen_idx on public.jobs (first_seen desc);
create index jobs_posted_date_idx on public.jobs (posted_date desc nulls last);
create index jobs_track_idx on public.jobs (track);
create index jobs_company_idx on public.jobs (lower(company));

-- ---------------------------------------------------------------------------
-- user_jobs: per-user scores, Claude notes and application tracking
-- ---------------------------------------------------------------------------

create table public.user_jobs (
  user_id    uuid not null references auth.users (id) on delete cascade,
  job_id     uuid not null references public.jobs (id) on delete cascade,
  score      smallint check (score between 1 and 10),
  fit_notes  text check (char_length(fit_notes) <= 10000),
  cover_note text check (char_length(cover_note) <= 10000),
  status     text not null default 'new'
             check (status in ('new', 'shortlisted', 'applied', 'interview', 'offer', 'rejected', 'archived')),
  user_note  text check (char_length(user_note) <= 10000),
  scored_at  timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create index user_jobs_job_id_idx on public.user_jobs (job_id);
create index user_jobs_user_status_idx on public.user_jobs (user_id, status);
create index user_jobs_user_score_idx on public.user_jobs (user_id, score desc nulls last);

create trigger user_jobs_set_updated_at
  before update on public.user_jobs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- scrape_runs: audit log for job collection runs (server only)
-- ---------------------------------------------------------------------------

create table public.scrape_runs (
  id            bigint generated always as identity primary key,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  jobs_found    integer not null default 0 check (jobs_found >= 0),
  jobs_new      integer not null default 0 check (jobs_new >= 0),
  source_alerts jsonb not null default '[]'::jsonb,
  check (finished_at is null or finished_at >= started_at)
);

create index scrape_runs_started_at_idx on public.scrape_runs (started_at desc);

-- ---------------------------------------------------------------------------
-- connector_credentials: hashed MCP connector tokens (server only)
-- ---------------------------------------------------------------------------

create table public.connector_credentials (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'), -- SHA-256 hex
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint connector_credentials_token_hash_key unique (token_hash)
);

create index connector_credentials_active_user_idx
  on public.connector_credentials (user_id)
  where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Privileges
--   Written for a project with automatic API grants DISABLED: nothing is
--   granted implicitly, so every privilege a role needs is listed here.
--   anon:          no access to any table, sequence or function in this migration.
--   authenticated: only what the RLS policies below allow, and never
--                  scrape_runs or connector_credentials.
--   service_role:  data access for trusted server code (bypasses RLS).
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated, service_role;

-- Defensive reset in case any privileges were granted implicitly.
revoke all on public.profiles, public.jobs, public.user_jobs,
              public.scrape_runs, public.connector_credentials
  from public, anon, authenticated;
revoke all on sequence public.scrape_runs_id_seq from public, anon, authenticated;

-- authenticated (browser + server acting as the user; RLS applies)
grant select, insert, update, delete on public.profiles  to authenticated;
grant select, insert, update, delete on public.user_jobs to authenticated;
grant select                         on public.jobs      to authenticated;
-- scrape_runs and connector_credentials: intentionally NO grants to authenticated.

-- service_role (server-only key; bypasses RLS)
grant select, insert, update, delete
  on public.profiles, public.jobs, public.user_jobs,
     public.scrape_runs, public.connector_credentials
  to service_role;
grant usage, select on sequence public.scrape_runs_id_seq to service_role;

-- Functions: Postgres grants EXECUTE to PUBLIC by default. These are trigger
-- functions only; nobody should call them directly (handle_new_user is
-- SECURITY DEFINER). Triggers still fire without EXECUTE for the caller.
revoke execute on function public.set_updated_at()  from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles              enable row level security;
alter table public.jobs                  enable row level security;
alter table public.user_jobs             enable row level security;
alter table public.scrape_runs           enable row level security;
alter table public.connector_credentials enable row level security;

-- profiles: owner only
create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- jobs: any signed-in user can read; writes only via service role (no policies).
create policy "jobs_select_authenticated" on public.jobs
  for select to authenticated using (true);

-- user_jobs: owner only (scores and notes are user-editable)
create policy "user_jobs_select_own" on public.user_jobs
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "user_jobs_insert_own" on public.user_jobs
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "user_jobs_update_own" on public.user_jobs
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "user_jobs_delete_own" on public.user_jobs
  for delete to authenticated using ((select auth.uid()) = user_id);

-- scrape_runs, connector_credentials: RLS enabled with NO policies and no
-- grants to anon/authenticated, so only the service role can access them.
-- (Two independent layers: missing GRANT -> "permission denied"; even if a
-- grant were added later, RLS with no policies returns zero rows.)
