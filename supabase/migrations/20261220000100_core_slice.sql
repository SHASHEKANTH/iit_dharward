-- HI Skill · migration 2 · first working slice
-- Student profiles, claimed skills, projects and files, companies, recruiters,
-- jobs, applications, support messages. See docs/DATABASE.md.
-- Every table: RLS on, explicit grants, admin access only with TOTP (app.is_admin()).

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function app.is_student()
returns boolean
language sql stable set search_path = ''
as $$ select coalesce(app.role() = 'student', false) $$;

create function app.is_recruiter()
returns boolean
language sql stable set search_path = ''
as $$ select coalesce(app.role() = 'recruiter', false) $$;

grant execute on function app.is_student(), app.is_recruiter() to authenticated;

-- ---------------------------------------------------------------------------
-- Student profiles (created automatically for every student)
-- ---------------------------------------------------------------------------
create table public.student_profiles (
  user_id uuid primary key references public.users (id) on delete cascade,
  education text check (char_length(education) <= 120),
  about text check (char_length(about) <= 600),
  location text check (char_length(location) <= 80),
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'hi', 'kn', 'te', 'mr', 'ta', 'ml', 'bn', 'other')),
  target_role text check (char_length(target_role) <= 80),
  discoverable boolean not null default false,
  discoverable_since timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger student_profiles_set_updated_at
  before update on public.student_profiles
  for each row execute function app.set_updated_at();

create function app.sync_discoverable_since()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.discoverable and not coalesce(old.discoverable, false) then
    new.discoverable_since := now();
  elsif not new.discoverable then
    new.discoverable_since := null;
  end if;
  return new;
end;
$$;
create trigger student_profiles_discoverable_since
  before insert or update of discoverable on public.student_profiles
  for each row execute function app.sync_discoverable_since();

create function app.create_student_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.role = 'student' then
    insert into public.student_profiles (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger users_create_student_profile
  after insert on public.users
  for each row execute function app.create_student_profile();

alter table public.student_profiles enable row level security;
revoke all on public.student_profiles from anon, authenticated;
grant select on public.student_profiles to authenticated;
grant update (education, about, location, preferred_language, target_role, discoverable)
  on public.student_profiles to authenticated;

create policy student_profiles_select_own on public.student_profiles
  for select to authenticated using (user_id = app.uid());
create policy student_profiles_select_admin on public.student_profiles
  for select to authenticated using (app.is_admin());
create policy student_profiles_update_own on public.student_profiles
  for update to authenticated
  using (user_id = app.uid() and app.is_student())
  with check (user_id = app.uid());

-- ---------------------------------------------------------------------------
-- Skills taxonomy (reference data)
-- ---------------------------------------------------------------------------
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  code text unique check (char_length(code) <= 20),
  name text not null unique check (char_length(name) between 1 and 80),
  category text not null check (char_length(category) <= 40),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now()
);

create table public.skill_aliases (
  skill_id uuid not null references public.skills (id) on delete cascade,
  alias extensions.citext not null unique check (char_length(alias::text) <= 60),
  primary key (skill_id, alias)
);

create table public.skill_prerequisites (
  skill_id uuid not null references public.skills (id) on delete cascade,
  prerequisite_id uuid not null references public.skills (id) on delete cascade,
  primary key (skill_id, prerequisite_id),
  check (skill_id <> prerequisite_id)
);

alter table public.skills enable row level security;
alter table public.skill_aliases enable row level security;
alter table public.skill_prerequisites enable row level security;
revoke all on public.skills, public.skill_aliases, public.skill_prerequisites
  from anon, authenticated;
grant select on public.skills, public.skill_aliases, public.skill_prerequisites
  to anon, authenticated;
grant insert, update, delete on public.skills, public.skill_aliases, public.skill_prerequisites
  to authenticated;

create policy skills_read on public.skills for select to anon, authenticated using (true);
create policy skill_aliases_read on public.skill_aliases
  for select to anon, authenticated using (true);
create policy skill_prerequisites_read on public.skill_prerequisites
  for select to anon, authenticated using (true);
create policy skills_admin_write on public.skills
  for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy skill_aliases_admin_write on public.skill_aliases
  for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy skill_prerequisites_admin_write on public.skill_prerequisites
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Claimed skills
-- ---------------------------------------------------------------------------
create table public.student_skills (
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  claimed_level smallint not null check (claimed_level between 1 and 4),
  claimed_at timestamptz not null default now(),
  evidence_level smallint check (evidence_level between 0 and 4),
  state_labels text[] not null default array['claimed'],
  updated_at timestamptz not null default now(),
  primary key (student_id, skill_id)
);
create index student_skills_skill_idx on public.student_skills (skill_id);
create trigger student_skills_set_updated_at
  before update on public.student_skills
  for each row execute function app.set_updated_at();

alter table public.student_skills enable row level security;
revoke all on public.student_skills from anon, authenticated;
grant select, delete on public.student_skills to authenticated;
grant insert (student_id, skill_id, claimed_level) on public.student_skills to authenticated;
grant update (claimed_level) on public.student_skills to authenticated;

create policy student_skills_select_own on public.student_skills
  for select to authenticated using (student_id = app.uid());
create policy student_skills_select_admin on public.student_skills
  for select to authenticated using (app.is_admin());
create policy student_skills_insert_own on public.student_skills
  for insert to authenticated with check (student_id = app.uid() and app.is_student());
create policy student_skills_update_own on public.student_skills
  for update to authenticated
  using (student_id = app.uid() and app.is_student()) with check (student_id = app.uid());
create policy student_skills_delete_own on public.student_skills
  for delete to authenticated using (student_id = app.uid() and app.is_student());

-- ---------------------------------------------------------------------------
-- Projects and files
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  problem text check (char_length(problem) <= 2000),
  team_size smallint check (team_size between 1 and 50),
  personal_contribution text check (char_length(personal_contribution) <= 2000),
  repository_url text check (char_length(repository_url) <= 300 and repository_url ~ '^https://'),
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or (submitted_at is not null and personal_contribution is not null))
);
create index projects_student_idx on public.projects (student_id, updated_at desc);
create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function app.set_updated_at();

-- The server sets the submission time; a client cannot backdate it.
create function app.stamp_project_submission()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.status = 'submitted' and old.status = 'draft' then
    new.submitted_at := now();
  elsif new.status = 'draft' then
    new.submitted_at := null;
  end if;
  return new;
end;
$$;
create trigger projects_stamp_submission
  before update of status on public.projects
  for each row execute function app.stamp_project_submission();

create table public.project_skills (
  project_id uuid not null references public.projects (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  primary key (project_id, skill_id)
);

create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 200),
  storage_key text not null unique check (char_length(storage_key) <= 400),
  bytes bigint not null check (bytes > 0 and bytes <= 26214400),
  mime text check (char_length(mime) <= 120),
  is_contribution boolean not null default true,
  created_at timestamptz not null default now(),
  check (storage_key like student_id::text || '/' || project_id::text || '/%')
);
create index project_files_project_idx on public.project_files (project_id);

alter table public.projects enable row level security;
alter table public.project_skills enable row level security;
alter table public.project_files enable row level security;
revoke all on public.projects, public.project_skills, public.project_files
  from anon, authenticated;
grant select, delete on public.projects to authenticated;
grant insert (student_id, title, problem, team_size, personal_contribution, repository_url)
  on public.projects to authenticated;
grant update (title, problem, team_size, personal_contribution, repository_url, status,
  submitted_at) on public.projects to authenticated;
grant select, insert, delete on public.project_skills to authenticated;
grant select, delete on public.project_files to authenticated;
grant insert (project_id, student_id, file_name, storage_key, bytes, mime, is_contribution)
  on public.project_files to authenticated;
grant update (is_contribution) on public.project_files to authenticated;

create policy projects_select_own on public.projects
  for select to authenticated using (student_id = app.uid());
create policy projects_select_admin on public.projects
  for select to authenticated using (app.is_admin());
create policy projects_insert_own on public.projects
  for insert to authenticated with check (student_id = app.uid() and app.is_student());
-- Drafts are editable; a submitted version is frozen.
create policy projects_update_own_draft on public.projects
  for update to authenticated
  using (student_id = app.uid() and app.is_student() and status = 'draft')
  with check (student_id = app.uid());
create policy projects_delete_own_draft on public.projects
  for delete to authenticated
  using (student_id = app.uid() and app.is_student() and status = 'draft');

create function app.owns_draft_project(p_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.student_id = auth.uid() and p.status = 'draft'
  ) and app.is_student()
$$;
create function app.owns_project(p_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.student_id = auth.uid())
$$;
grant execute on function app.owns_draft_project(uuid), app.owns_project(uuid) to authenticated;

create policy project_skills_select on public.project_skills
  for select to authenticated using (app.owns_project(project_id) or app.is_admin());
create policy project_skills_insert on public.project_skills
  for insert to authenticated with check (app.owns_draft_project(project_id));
create policy project_skills_delete on public.project_skills
  for delete to authenticated using (app.owns_draft_project(project_id));

create policy project_files_select on public.project_files
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy project_files_insert on public.project_files
  for insert to authenticated
  with check (student_id = app.uid() and app.owns_draft_project(project_id));
create policy project_files_update on public.project_files
  for update to authenticated
  using (student_id = app.uid() and app.owns_draft_project(project_id))
  with check (student_id = app.uid());
create policy project_files_delete on public.project_files
  for delete to authenticated
  using (student_id = app.uid() and app.owns_draft_project(project_id));

-- Private storage: <user id>/<project id>/<file>
insert into storage.buckets (id, name, public, file_size_limit)
values ('project-files', 'project-files', false, 26214400)
on conflict (id) do nothing;

create policy project_files_storage_read on storage.objects
  for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy project_files_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and app.owns_draft_project(((storage.foldername(name))[2])::uuid)
  );
create policy project_files_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and app.owns_draft_project(((storage.foldername(name))[2])::uuid)
  );

-- ---------------------------------------------------------------------------
-- Companies and recruiters (created by admins only)
-- ---------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 120),
  description text check (char_length(description) <= 2000),
  location text check (char_length(location) <= 120),
  website text check (char_length(website) <= 300 and website ~ '^https?://'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'suspended')),
  verified_by uuid references public.users (id),
  verified_at timestamptz,
  data_origin public.data_origin not null default 'live',
  created_by uuid references public.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger companies_set_updated_at
  before update on public.companies
  for each row execute function app.set_updated_at();

create table public.recruiter_profiles (
  user_id uuid primary key references public.users (id) on delete cascade,
  company_id uuid not null references public.companies (id),
  full_name text not null check (char_length(full_name) between 1 and 120),
  job_title text check (char_length(job_title) <= 120),
  created_at timestamptz not null default now()
);
create index recruiter_profiles_company_idx on public.recruiter_profiles (company_id);

create table public.recruiter_accounts (
  user_id uuid primary key references public.users (id) on delete cascade,
  username extensions.citext not null unique
    check (username::text ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  created_by uuid references public.users (id),
  created_at timestamptz not null default now()
);

create function app.recruiter_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select rp.company_id
  from public.recruiter_profiles rp
  join public.companies c on c.id = rp.company_id
  where rp.user_id = auth.uid() and c.status <> 'suspended' and app.role() = 'recruiter'
$$;
grant execute on function app.recruiter_company() to authenticated;

alter table public.companies enable row level security;
alter table public.recruiter_profiles enable row level security;
alter table public.recruiter_accounts enable row level security;
revoke all on public.companies, public.recruiter_profiles, public.recruiter_accounts
  from anon, authenticated;
grant select on public.companies to anon, authenticated;
grant insert, delete on public.companies to authenticated;
grant update on public.companies to authenticated;
grant select, insert, update, delete on public.recruiter_profiles, public.recruiter_accounts
  to authenticated;

create policy companies_read_verified on public.companies
  for select to anon, authenticated using (status = 'verified');
create policy companies_read_own on public.companies
  for select to authenticated using (id = app.recruiter_company());
create policy companies_admin_all on public.companies
  for all to authenticated using (app.is_admin()) with check (app.is_admin());
-- Recruiters edit their company's public details; status changes stay with admins.
create policy companies_recruiter_update on public.companies
  for update to authenticated
  using (id = app.recruiter_company())
  with check (id = app.recruiter_company());

create function app.guard_company_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not app.is_admin() and (
    new.name is distinct from old.name or new.status is distinct from old.status
    or new.verified_by is distinct from old.verified_by
    or new.verified_at is distinct from old.verified_at
    or new.data_origin is distinct from old.data_origin
  ) then
    raise exception 'Only an administrator can change the company name or status';
  end if;
  if new.status = 'verified' and old.status is distinct from 'verified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  end if;
  return new;
end;
$$;
create trigger companies_guard_update
  before update on public.companies
  for each row execute function app.guard_company_update();

create policy recruiter_profiles_read_own on public.recruiter_profiles
  for select to authenticated using (user_id = app.uid());
create policy recruiter_profiles_admin_all on public.recruiter_profiles
  for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy recruiter_accounts_read_own on public.recruiter_accounts
  for select to authenticated using (user_id = app.uid());
create policy recruiter_accounts_admin_all on public.recruiter_accounts
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------
create type public.job_status as enum ('draft', 'imported_unverified', 'confirmed', 'closed', 'expired');
create type public.work_mode as enum ('on_site', 'hybrid', 'remote');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  created_by uuid references public.users (id) default auth.uid(),
  title text not null check (char_length(title) between 3 and 120),
  description text not null check (char_length(description) between 20 and 6000),
  location text not null check (char_length(location) between 2 and 120),
  work_mode public.work_mode not null,
  experience text not null default 'Fresher' check (char_length(experience) <= 60),
  salary_min integer check (salary_min >= 0),
  salary_max integer check (salary_max >= 0),
  status public.job_status not null default 'draft',
  published_at timestamptz,
  closes_at date,
  closed_reason text check (char_length(closed_reason) <= 300),
  data_origin public.data_origin not null default 'live',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (salary_max is null or salary_min is null or salary_max >= salary_min)
);
create index jobs_public_idx on public.jobs (status, closes_at);
create index jobs_company_idx on public.jobs (company_id, updated_at desc);
create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function app.set_updated_at();

create table public.job_skills (
  job_id uuid not null references public.jobs (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  min_level smallint not null default 2 check (min_level between 1 and 4),
  requirement text not null default 'required' check (requirement in ('required', 'preferred')),
  primary key (job_id, skill_id)
);

-- A live vacancy: confirmed, real, open and from a verified employer.
create function app.job_is_live(j public.jobs)
returns boolean language sql stable set search_path = ''
as $$
  select j.status = 'confirmed' and j.data_origin = 'live'
    and (j.closes_at is null or j.closes_at >= current_date)
$$;

create function app.guard_job_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.data_origin = 'live' and tg_op = 'UPDATE' and old.data_origin <> 'live' then
    raise exception 'A demo or imported job cannot be turned into a live job';
  end if;
  if not app.is_admin() then
    if new.status not in ('draft', 'confirmed', 'closed') then
      raise exception 'Recruiters can only save, publish or close a job';
    end if;
    if tg_op = 'UPDATE' and old.status = 'closed' and new.status <> 'closed' then
      raise exception 'A closed job cannot be reopened';
    end if;
    if new.status = 'confirmed' and not exists (
      select 1 from public.companies c where c.id = new.company_id and c.status = 'verified'
    ) then
      raise exception 'Your company must be verified by HI Skill before you can publish jobs';
    end if;
  end if;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger jobs_guard_change
  before insert or update on public.jobs
  for each row execute function app.guard_job_change();

alter table public.jobs enable row level security;
alter table public.job_skills enable row level security;
revoke all on public.jobs, public.job_skills from anon, authenticated;
grant select on public.jobs, public.job_skills to anon, authenticated;
grant insert (company_id, title, description, location, work_mode, experience, salary_min,
  salary_max, status, closes_at) on public.jobs to authenticated;
grant update (title, description, location, work_mode, experience, salary_min, salary_max,
  status, closes_at, closed_reason) on public.jobs to authenticated;
grant insert, update, delete on public.job_skills to authenticated;

create policy jobs_public_read on public.jobs
  for select to anon, authenticated
  using (
    status = 'confirmed' and data_origin = 'live'
    and (closes_at is null or closes_at >= current_date)
    and exists (select 1 from public.companies c where c.id = company_id and c.status = 'verified')
  );
create policy jobs_recruiter_read on public.jobs
  for select to authenticated using (company_id = app.recruiter_company());
create policy jobs_recruiter_insert on public.jobs
  for insert to authenticated with check (company_id = app.recruiter_company());
create policy jobs_recruiter_update on public.jobs
  for update to authenticated
  using (company_id = app.recruiter_company())
  with check (company_id = app.recruiter_company());
create policy jobs_admin_all on public.jobs
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

create policy job_skills_read on public.job_skills
  for select to anon, authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id));
create policy job_skills_recruiter_write on public.job_skills
  for all to authenticated
  using (exists (select 1 from public.jobs j
                 where j.id = job_id and j.company_id = app.recruiter_company()))
  with check (exists (select 1 from public.jobs j
                      where j.id = job_id and j.company_id = app.recruiter_company()));
create policy job_skills_admin_all on public.job_skills
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Applications
-- ---------------------------------------------------------------------------
create type public.application_stage as enum
  ('applied', 'under_review', 'shortlisted', 'interview', 'not_selected', 'withdrawn');

create table public.job_applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  student_id uuid not null references public.users (id) on delete cascade,
  stage public.application_stage not null default 'applied',
  stage_reason text check (char_length(stage_reason) <= 500),
  cover_note text check (char_length(cover_note) <= 2000),
  shared jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, student_id)
);
create index job_applications_job_idx on public.job_applications (job_id, submitted_at desc);
create index job_applications_student_idx on public.job_applications (student_id, submitted_at desc);
create trigger job_applications_set_updated_at
  before update on public.job_applications
  for each row execute function app.set_updated_at();

create table public.application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.job_applications (id) on delete cascade,
  stage public.application_stage not null,
  reason text,
  actor_id uuid,
  at timestamptz not null default now()
);
create index application_events_app_idx on public.application_events (application_id, at);

create function app.record_application_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.application_events (application_id, stage, reason, actor_id)
    values (new.id, new.stage, new.stage_reason, auth.uid());
  end if;
  return new;
end;
$$;
create trigger job_applications_record_event
  after insert or update of stage on public.job_applications
  for each row execute function app.record_application_event();

create function app.guard_application_change()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.stage = 'withdrawn' then
      raise exception 'This application was withdrawn and can no longer change';
    end if;
    if app.is_student() and new.stage <> 'withdrawn' then
      raise exception 'Students can only withdraw an application';
    end if;
    if app.is_recruiter() and new.stage = 'withdrawn' then
      raise exception 'Only the student can withdraw an application';
    end if;
  end if;
  return new;
end;
$$;
create trigger job_applications_guard_change
  before update on public.job_applications
  for each row execute function app.guard_application_change();

create function app.recruiter_owns_job(p_job uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.jobs j
                 where j.id = p_job and j.company_id = app.recruiter_company())
$$;
create function app.job_open_for_applications(p_job uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.jobs j join public.companies c on c.id = j.company_id
    where j.id = p_job and app.job_is_live(j) and c.status = 'verified'
  )
$$;
grant execute on function app.recruiter_owns_job(uuid), app.job_open_for_applications(uuid)
  to authenticated;

alter table public.job_applications enable row level security;
alter table public.application_events enable row level security;
revoke all on public.job_applications, public.application_events from anon, authenticated;
grant select on public.job_applications, public.application_events to authenticated;
grant insert (job_id, student_id, cover_note, shared) on public.job_applications to authenticated;
grant update (stage, stage_reason) on public.job_applications to authenticated;

create policy applications_student_read on public.job_applications
  for select to authenticated using (student_id = app.uid());
create policy applications_student_insert on public.job_applications
  for insert to authenticated
  with check (student_id = app.uid() and app.is_student()
              and app.job_open_for_applications(job_id));
create policy applications_student_withdraw on public.job_applications
  for update to authenticated
  using (student_id = app.uid() and app.is_student())
  with check (student_id = app.uid());
create policy applications_recruiter_read on public.job_applications
  for select to authenticated using (app.recruiter_owns_job(job_id));
create policy applications_recruiter_update on public.job_applications
  for update to authenticated
  using (app.recruiter_owns_job(job_id)) with check (app.recruiter_owns_job(job_id));
create policy applications_admin_read on public.job_applications
  for select to authenticated using (app.is_admin());

create policy application_events_read on public.application_events
  for select to authenticated
  using (exists (select 1 from public.job_applications a where a.id = application_id));

-- ---------------------------------------------------------------------------
-- Support messages (public contact form)
-- ---------------------------------------------------------------------------
create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('account', 'assessment', 'report', 'jobs', 'privacy', 'other')),
  reply_to text not null check (char_length(reply_to) between 5 and 200 and reply_to like '%@%'),
  message text not null check (char_length(message) between 10 and 4000),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at timestamptz not null default now()
);
alter table public.support_messages enable row level security;
revoke all on public.support_messages from anon, authenticated;
grant insert (topic, reply_to, message) on public.support_messages to anon, authenticated;
grant select, update (status) on public.support_messages to authenticated;
create policy support_insert on public.support_messages
  for insert to anon, authenticated with check (status = 'open');
create policy support_admin_read on public.support_messages
  for select to authenticated using (app.is_admin());
create policy support_admin_update on public.support_messages
  for update to authenticated using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- Audit: record sensitive changes automatically
-- ---------------------------------------------------------------------------
create function app.audit_row_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  subject text := coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(new) ->> 'user_id'));
begin
  perform app.write_audit(
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    subject,
    coalesce(to_jsonb(new) ->> 'stage_reason', to_jsonb(new) ->> 'closed_reason'),
    case when tg_op = 'UPDATE' then jsonb_build_object('status', to_jsonb(old) ->> 'status',
      'stage', to_jsonb(old) ->> 'stage') end,
    jsonb_build_object('status', to_jsonb(new) ->> 'status', 'stage', to_jsonb(new) ->> 'stage')
  );
  return new;
end;
$$;

create trigger companies_audit after insert or update of status on public.companies
  for each row execute function app.audit_row_change();
create trigger jobs_audit after insert or update of status on public.jobs
  for each row execute function app.audit_row_change();
create trigger job_applications_audit after update of stage on public.job_applications
  for each row execute function app.audit_row_change();
create trigger recruiter_accounts_audit after insert on public.recruiter_accounts
  for each row execute function app.audit_row_change();

revoke all on function app.audit_row_change(), app.record_application_event(),
  app.guard_job_change(), app.guard_application_change(), app.guard_company_update(),
  app.create_student_profile(), app.sync_discoverable_since() from public;
