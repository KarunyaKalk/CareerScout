-- CareerScout Cloud: uploaded resumes (up to 3 per user)
--
-- Only the extracted text is stored (the original file is not kept), plus the
-- skills and job tracks detected from it by simple keyword matching (no AI).
-- The user can edit the detected skills; the jobs page uses them as a filter
-- and the user's own Claude reads the resumes through the get_profile MCP tool.

create table public.resumes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  file_name  text not null check (char_length(file_name) between 1 and 200),
  content    text not null check (char_length(content) <= 60000),
  skills     text[] not null default '{}' check (cardinality(skills) <= 150),
  tracks     text[] not null default '{}'
             check (tracks <@ array['software', 'data', 'product', 'design']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index resumes_user_id_idx on public.resumes (user_id, created_at);

create trigger resumes_set_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

-- At most 3 resumes per user. The advisory lock serialises concurrent uploads
-- by the same user so two parallel inserts cannot both pass the count check.
create or replace function public.enforce_resume_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.resumes where user_id = new.user_id) >= 3 then
    raise exception 'You can upload at most 3 resumes.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger resumes_enforce_limit
  before insert on public.resumes
  for each row execute function public.enforce_resume_limit();

-- Privileges (automatic API grants are disabled on this project)
revoke all on public.resumes from public, anon, authenticated;
grant select, insert, update, delete on public.resumes to authenticated;
grant select, insert, update, delete on public.resumes to service_role;
revoke execute on function public.enforce_resume_limit() from public, anon, authenticated;

-- Row Level Security: owner only
alter table public.resumes enable row level security;

create policy "resumes_select_own" on public.resumes
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "resumes_insert_own" on public.resumes
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "resumes_update_own" on public.resumes
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "resumes_delete_own" on public.resumes
  for delete to authenticated using ((select auth.uid()) = user_id);
