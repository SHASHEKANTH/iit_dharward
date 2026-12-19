-- HI Skill · migration 7 · M1 student profile, skills and evidence
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_core_slice.sql.

-- ---------------------------------------------------------------------------
-- Managed skill categories. skills.category references the name, so an admin
-- rename carries through to every skill.
-- ---------------------------------------------------------------------------
create table public.skill_categories (
  name text primary key check (char_length(name) between 2 and 40),
  description text check (char_length(description) <= 300),
  sort_order smallint not null default 100,
  created_at timestamptz not null default now()
);
insert into public.skill_categories (name, description, sort_order) values
  ('Programming', 'Writing, reading and fixing code', 10),
  ('Web', 'Websites, web apps and APIs', 20),
  ('Data', 'Analysis, databases, statistics and machine learning', 30),
  ('Cloud and DevOps', 'Deploying and running software', 40),
  ('IT', 'Systems, networks and infrastructure', 50),
  ('Security', 'Protecting systems and data', 60),
  ('Tools', 'Everyday developer tools', 70),
  ('Quality', 'Testing and attention to detail', 80),
  ('Design', 'Interface and software design', 90),
  ('Support', 'Helping users and resolving issues', 100),
  ('Business', 'Requirements and processes', 110),
  ('Communication', 'Explaining, writing and working with others', 120);

alter table public.skills
  add constraint skills_category_fkey foreign key (category)
  references public.skill_categories (name) on update cascade;

alter table public.skill_categories enable row level security;
revoke all on public.skill_categories from anon, authenticated;
grant select on public.skill_categories to anon, authenticated;
grant insert, update, delete on public.skill_categories to authenticated;
create policy skill_categories_read on public.skill_categories
  for select to anon, authenticated using (true);
create policy skill_categories_admin_write on public.skill_categories
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- Widely used skills outside the mock kit (code is null: not a kit skill).
insert into public.skills (name, category) values
  ('Java', 'Programming'),
  ('C', 'Programming'),
  ('C++', 'Programming'),
  ('TypeScript', 'Programming'),
  ('React', 'Web'),
  ('Node.js', 'Web'),
  ('Database design', 'Data'),
  ('Docker', 'Cloud and DevOps'),
  ('CI/CD pipelines', 'Cloud and DevOps'),
  ('Security basics', 'Security'),
  ('UI and UX design', 'Design'),
  ('Software design', 'Design')
on conflict do nothing;
insert into public.skill_aliases (alias, skill_id)
select a.alias, s.id from (values
  ('TS', 'TypeScript'), ('ReactJS', 'React'), ('Node', 'Node.js'),
  ('CPP', 'C++'), ('UX', 'UI and UX design'), ('Containers', 'Docker')
) as a(alias, name) join public.skills s on s.name = a.name
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Student profile: education, links, experience and job preferences
-- ---------------------------------------------------------------------------
alter table public.student_profiles
  add column college text check (char_length(college) <= 160),
  add column course text check (char_length(course) <= 120),
  add column specialisation text check (char_length(specialisation) <= 120),
  add column graduation_year smallint check (graduation_year between 1980 and 2040),
  add column experience text check (char_length(experience) <= 3000),
  add column github_url text check (char_length(github_url) <= 200
    and github_url ~ '^https://github\.com/[A-Za-z0-9-]{1,39}/?$'),
  add column portfolio_url text check (char_length(portfolio_url) <= 300 and portfolio_url ~ '^https://'),
  add column preferred_locations text[] not null default '{}'
    check (cardinality(preferred_locations) <= 10),
  add column preferred_work_modes public.work_mode[] not null default '{}',
  add column employment_types text[] not null default '{}'
    check (employment_types <@ array['internship', 'full_time', 'part_time', 'contract']),
  add column available_from date,
  add column open_to_relocation boolean not null default false;

grant update (college, course, specialisation, graduation_year, experience, github_url,
  portfolio_url, preferred_locations, preferred_work_modes, employment_types, available_from,
  open_to_relocation) on public.student_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Claimed skills: experience details and an append-only history
-- ---------------------------------------------------------------------------
alter table public.student_skills
  add column years_experience numeric(3, 1) check (years_experience between 0 and 40),
  add column experience_note text check (char_length(experience_note) <= 1000);
grant insert (years_experience, experience_note) on public.student_skills to authenticated;
grant update (years_experience, experience_note) on public.student_skills to authenticated;

create table public.student_skill_events (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  at timestamptz not null default now(),
  kind text not null check (kind in ('claimed', 'level_changed', 'state_changed', 'removed')),
  claimed_level smallint,
  evidence_level smallint,
  state_labels text[],
  note text check (char_length(note) <= 300)
);
create index student_skill_events_idx on public.student_skill_events (student_id, skill_id, at desc);

create function app.record_skill_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.student_skill_events (student_id, skill_id, kind, claimed_level, state_labels)
    values (new.student_id, new.skill_id, 'claimed', new.claimed_level, new.state_labels);
  elsif tg_op = 'DELETE' then
    -- Skip during account deletion, when the user row is already gone.
    if exists (select 1 from public.users where id = old.student_id) then
      insert into public.student_skill_events (student_id, skill_id, kind, claimed_level)
      values (old.student_id, old.skill_id, 'removed', old.claimed_level);
    end if;
    return old;
  else
    if new.claimed_level is distinct from old.claimed_level then
      insert into public.student_skill_events (student_id, skill_id, kind, claimed_level)
      values (new.student_id, new.skill_id, 'level_changed', new.claimed_level);
    end if;
    if new.state_labels is distinct from old.state_labels
       or new.evidence_level is distinct from old.evidence_level then
      insert into public.student_skill_events
        (student_id, skill_id, kind, evidence_level, state_labels)
      values (new.student_id, new.skill_id, 'state_changed', new.evidence_level, new.state_labels);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.record_skill_event() from public;
create trigger student_skills_record_event
  after insert or update or delete on public.student_skills
  for each row execute function app.record_skill_event();

alter table public.student_skill_events enable row level security;
revoke all on public.student_skill_events from anon, authenticated;
grant select on public.student_skill_events to authenticated;
create policy student_skill_events_own on public.student_skill_events
  for select to authenticated using (student_id = app.uid() or app.is_admin());

-- ---------------------------------------------------------------------------
-- Projects: technologies, live link, versions and analysis status
-- ---------------------------------------------------------------------------
alter table public.projects
  add column live_url text check (char_length(live_url) <= 300 and live_url ~ '^https://'),
  add column technologies text[] not null default '{}' check (cardinality(technologies) <= 30),
  add column version smallint not null default 1 check (version between 1 and 100),
  add column previous_version_id uuid references public.projects (id) on delete set null,
  -- Set only by the analysis worker (M2); students cannot write it.
  add column analysis_status text not null default 'not_requested'
    check (analysis_status in ('not_requested', 'queued', 'running', 'done', 'failed'));
grant insert (live_url, technologies) on public.projects to authenticated;
grant update (live_url, technologies) on public.projects to authenticated;

-- Starting a revision of a submitted project creates a new draft version.
-- The submitted version stays frozen, so anything already shared is unchanged.
create function public.revise_project(p_project uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.projects;
  new_id uuid;
begin
  select * into src from public.projects
   where id = p_project and student_id = app.uid() and app.is_student();
  if not found then
    raise exception 'Project not found' using errcode = '42501';
  end if;
  if src.status <> 'submitted' then
    raise exception 'Only a submitted project can be revised';
  end if;
  if exists (select 1 from public.projects where previous_version_id = src.id) then
    raise exception 'A newer version of this project already exists';
  end if;
  insert into public.projects (student_id, title, problem, team_size, personal_contribution,
    repository_url, live_url, technologies, version, previous_version_id)
  values (src.student_id, src.title, src.problem, src.team_size, src.personal_contribution,
    src.repository_url, src.live_url, src.technologies, src.version + 1, src.id)
  returning id into new_id;
  insert into public.project_skills (project_id, skill_id)
    select new_id, skill_id from public.project_skills where project_id = src.id;
  return new_id;
end;
$$;
revoke all on function public.revise_project(uuid) from public, anon;
grant execute on function public.revise_project(uuid) to authenticated;

-- Only known evidence types may be stored (checked again by the worker in M2).
alter table public.project_files
  add constraint project_files_extension check (lower(file_name) ~ (
    '\.(pdf|docx?|pptx?|xlsx?|odt|txt|md|csv|json|ya?ml|xml|png|jpe?g|webp|gif|svg|zip'
    || '|py|ipynb|js|jsx|ts|tsx|java|c|h|cpp|hpp|cs|go|rs|rb|php|kt|swift|sql|html|css|scss|sh|r)$'));

update storage.buckets set allowed_mime_types = array[
  'application/pdf', 'text/plain', 'text/markdown', 'text/csv', 'text/html', 'text/css',
  'application/json', 'application/xml', 'text/xml', 'application/zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.text',
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'
] where id = 'project-files';

-- ---------------------------------------------------------------------------
-- Student documents: resume and certificates, in their own private bucket
-- ---------------------------------------------------------------------------
create table public.student_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('resume', 'certificate', 'other')),
  title text not null check (char_length(title) between 1 and 160),
  issuer text check (char_length(issuer) <= 160),
  issued_on date,
  skill_id uuid references public.skills (id),
  file_name text not null check (char_length(file_name) between 1 and 200
    and lower(file_name) ~ '\.(pdf|docx?|png|jpe?g|webp)$'),
  storage_key text not null unique check (storage_key like student_id::text || '/%'),
  bytes bigint not null check (bytes > 0 and bytes <= 10485760),
  mime text check (char_length(mime) <= 120),
  created_at timestamptz not null default now()
);
create index student_documents_student_idx on public.student_documents (student_id, kind);
alter table public.student_documents enable row level security;
revoke all on public.student_documents from anon, authenticated;
grant select, delete on public.student_documents to authenticated;
grant insert (student_id, kind, title, issuer, issued_on, skill_id, file_name, storage_key, bytes, mime)
  on public.student_documents to authenticated;
grant update (title, issuer, issued_on, skill_id) on public.student_documents to authenticated;
create policy student_documents_own_read on public.student_documents
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy student_documents_own_insert on public.student_documents
  for insert to authenticated with check (student_id = app.uid() and app.is_student());
create policy student_documents_own_update on public.student_documents
  for update to authenticated using (student_id = app.uid()) with check (student_id = app.uid());
create policy student_documents_own_delete on public.student_documents
  for delete to authenticated using (student_id = app.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-documents', 'student-documents', false, 10485760, array[
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy student_documents_storage_read on storage.objects
  for select to authenticated
  using (bucket_id = 'student-documents' and (storage.foldername(name))[1] = (select app.uid())::text);
create policy student_documents_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-documents'
    and (storage.foldername(name))[1] = (select app.uid())::text and app.is_student());
create policy student_documents_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'student-documents' and (storage.foldername(name))[1] = (select app.uid())::text);

-- ---------------------------------------------------------------------------
-- Activity feed for the dashboard: a view over the student's own rows.
-- security_invoker makes the underlying tables' RLS apply to whoever reads it.
-- ---------------------------------------------------------------------------
create view public.student_activity with (security_invoker = true) as
  select ss.student_id, ss.claimed_at as at, 'skill_claimed'::text as kind,
         s.name as title, ss.skill_id::text as ref
    from public.student_skills ss join public.skills s on s.id = ss.skill_id
  union all
  select p.student_id, p.created_at, 'project_created', p.title, p.id::text from public.projects p
  union all
  select p.student_id, p.submitted_at, 'project_submitted', p.title, p.id::text
    from public.projects p where p.submitted_at is not null
  union all
  select f.student_id, f.created_at, 'file_uploaded', f.file_name, f.project_id::text
    from public.project_files f
  union all
  select d.student_id, d.created_at, 'document_uploaded', d.title, d.id::text
    from public.student_documents d
  union all
  select a.student_id, a.submitted_at, 'applied', j.title, a.id::text
    from public.job_applications a join public.jobs j on j.id = a.job_id
  union all
  select a.student_id, e.at, 'application_' || e.stage::text, j.title, a.id::text
    from public.application_events e
    join public.job_applications a on a.id = e.application_id
    join public.jobs j on j.id = a.job_id
   where e.stage <> 'applied';
revoke all on public.student_activity from anon, authenticated;
grant select on public.student_activity to authenticated;
