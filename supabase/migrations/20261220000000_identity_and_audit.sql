-- HI Skill · migration 1 · identity, role helpers and append-only audit log
-- See docs/DATABASE.md §2.1, §2.7, §4 and §5.
-- NOT YET APPLIED OR TESTED: run with `supabase db reset` once the local stack is installed.

-- ---------------------------------------------------------------------------
-- Schemas and shared types
-- ---------------------------------------------------------------------------
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;
-- Supabase Auth inserts into auth.users as supabase_auth_admin; the signup trigger lives in app.
grant usage on schema app to supabase_auth_admin;

create type public.user_role as enum ('student', 'recruiter', 'admin');
create type public.user_status as enum ('active', 'suspended', 'deletion_pending');
create type public.data_origin as enum ('live', 'demo_fixture', 'imported');

-- Keeps updated_at current on mutable tables.
create function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- users: one row per auth.users row
-- ---------------------------------------------------------------------------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'student',
  status public.user_status not null default 'active',
  display_name text check (char_length(display_name) <= 80),
  data_origin public.data_origin not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index users_role_status_idx on public.users (role, status);

create trigger users_set_updated_at
  before update on public.users
  for each row execute function app.set_updated_at();

-- New auth user -> public.users row. The role comes only from raw_app_meta_data,
-- which clients cannot set; public sign-ups therefore always become students.
create function app.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := new.raw_app_meta_data ->> 'role';
begin
  insert into public.users (id, role, display_name)
  values (
    new.id,
    case when requested in ('recruiter', 'admin') then requested::public.user_role
         else 'student'::public.user_role end,
    left(new.raw_user_meta_data ->> 'display_name', 80)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Role helpers used by RLS policies. public.users is authoritative; the
-- token's app_metadata.role must agree, and the account must be active.
-- ---------------------------------------------------------------------------
create function app.uid()
returns uuid
language sql
stable
set search_path = ''
as $$ select auth.uid() $$;

create function app.role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select u.role
  from public.users u
  where u.id = auth.uid()
    and u.status = 'active'
    and u.role::text = coalesce(auth.jwt() -> 'app_metadata' ->> 'role', 'student')
$$;

-- Admin rights require a completed TOTP step (aal2).
create function app.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(app.role() = 'admin' and auth.jwt() ->> 'aal' = 'aal2', false)
$$;

revoke all on function app.uid(), app.role(), app.is_admin() from public;
grant execute on function app.uid(), app.role(), app.is_admin() to authenticated;
revoke all on function app.handle_new_auth_user(), app.set_updated_at() from public;

-- ---------------------------------------------------------------------------
-- users: Row Level Security
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;

revoke all on public.users from anon, authenticated;
grant select on public.users to authenticated;
-- Users may change only their display name; role and status are admin-only.
grant update (display_name) on public.users to authenticated;

create policy users_select_own on public.users
  for select to authenticated
  using (id = app.uid());

create policy users_select_admin on public.users
  for select to authenticated
  using (app.is_admin());

create policy users_update_own_name on public.users
  for update to authenticated
  using (id = app.uid())
  with check (id = app.uid());

-- ---------------------------------------------------------------------------
-- audit_logs: append-only
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_role public.user_role,
  action text not null check (char_length(action) between 1 and 80),
  subject_type text check (char_length(subject_type) <= 60),
  subject_id text check (char_length(subject_id) <= 80),
  reason text check (char_length(reason) <= 1000),
  before jsonb,
  after jsonb,
  request_id text check (char_length(request_id) <= 80)
);
create index audit_logs_subject_idx on public.audit_logs (subject_type, subject_id, at);
create index audit_logs_actor_idx on public.audit_logs (actor_id, at);

alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated, service_role;
grant select on public.audit_logs to authenticated;

create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using (app.is_admin());

-- Defence in depth: refuse UPDATE, DELETE and TRUNCATE even for privileged roles.
-- Follow-up: the 30-day account-deletion job must redact personal fields. It will get a
-- dedicated SECURITY DEFINER function that this trigger permits, added with that job.
create function app.forbid_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs is append-only';
end;
$$;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function app.forbid_audit_change();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function app.forbid_audit_change();

-- The only write path. The actor comes from the verified token, never from the
-- caller, so nobody can write an entry in someone else's name.
create function app.write_audit(
  p_action text,
  p_subject_type text default null,
  p_subject_id text default null,
  p_reason text default null,
  p_before jsonb default null,
  p_after jsonb default null,
  p_request_id text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id bigint;
begin
  insert into public.audit_logs
    (actor_id, actor_role, action, subject_type, subject_id, reason, before, after, request_id)
  values
    (auth.uid(), app.role(), p_action, p_subject_type, p_subject_id, p_reason,
     p_before, p_after, p_request_id)
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function app.write_audit(text, text, text, text, jsonb, jsonb, text) from public;
revoke all on function app.forbid_audit_change() from public;
grant execute on function app.write_audit(text, text, text, text, jsonb, jsonb, text)
  to authenticated, service_role;
