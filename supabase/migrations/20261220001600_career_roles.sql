-- Career roles: the target roles students choose, and the skills each role needs.
--
-- Admins manage the catalogue. A role is visible to students only once an admin
-- publishes it. The ten roles seeded here are SUGGESTIONS (origin 'suggested',
-- status 'draft'): an admin must review the required levels and publish them.
-- Nothing here assumes a student has a skill; levels still come only from
-- graded assessments and reviewed evidence (app.recompute_skill).
--
-- Depends only on migrations 1-13, so it can be applied before or after 14-16.

-- ---------------------------------------------------------------------------
-- Skill descriptions (reference text, admin-editable through skills_admin_write)
-- ---------------------------------------------------------------------------
alter table public.skills add column description text check (char_length(description) <= 300);

update public.skills s set description = d.text
  from (values
    ('Process mapping', 'Drawing how work moves between people and systems, step by step.'),
    ('Requirement gathering', 'Finding out what users need and writing it down clearly.'),
    ('CI/CD pipelines', 'Automatically building, testing and releasing code.'),
    ('Docker', 'Packaging an application and its dependencies into containers.'),
    ('Explaining ideas clearly', 'Explaining technical ideas so others can follow and act on them.'),
    ('Teamwork', 'Working with others towards a shared result.'),
    ('Time management', 'Planning work and finishing it on time.'),
    ('Written communication', 'Writing clear emails, reports and documentation.'),
    ('Data cleaning', 'Finding and fixing missing, duplicate or wrong values in data.'),
    ('Data visualisation', 'Choosing and building charts that answer a question.'),
    ('Database design', 'Designing tables, keys and relationships for stored data.'),
    ('Excel and spreadsheets', 'Formulas, lookups, pivot tables and tidy sheets.'),
    ('Machine learning basics', 'Training, evaluating and choosing simple predictive models.'),
    ('Pandas', 'Loading, transforming and summarising tables in Python with pandas.'),
    ('SQL', 'Querying and changing data in relational databases.'),
    ('Statistics basics', 'Averages, spread, probability, sampling and simple tests.'),
    ('Software design', 'Structuring code into parts that are easy to change and test.'),
    ('UI and UX design', 'Designing screens that people find clear and easy to use.'),
    ('Cloud basics', 'Core cloud services: compute, storage, networking and access.'),
    ('Linux basics', 'Using the Linux command line, files, permissions and processes.'),
    ('Networking basics', 'IP addresses, DNS, ports, protocols and how traffic flows.'),
    ('Backend development', 'Building server-side logic, APIs and data access.'),
    ('C', 'Programming in C: memory, pointers and the standard library.'),
    ('C++', 'Programming in C++: classes, templates and the standard library.'),
    ('Data structures', 'Arrays, lists, stacks, queues, trees, graphs and hash maps, and when to use each.'),
    ('Debugging', 'Finding and fixing the cause of a fault.'),
    ('Java', 'Programming in Java: classes, collections and exceptions.'),
    ('JavaScript', 'Programming in JavaScript for browsers and servers.'),
    ('Problem solving', 'Breaking a problem into steps and reasoning to a correct solution.'),
    ('Python', 'Programming in Python: syntax, functions, data types and the standard library.'),
    ('TypeScript', 'JavaScript with static types.'),
    ('Attention to detail', 'Noticing small errors and inconsistencies.'),
    ('Software testing', 'Checking software works and finding defects.'),
    ('Test case design', 'Writing test cases that cover the important situations.'),
    ('Security basics', 'Common threats, safe coding and protecting accounts and data.'),
    ('Customer handling', 'Helping customers calmly and resolving their issues.'),
    ('Ticketing tools', 'Recording, tracking and closing support requests.'),
    ('Troubleshooting', 'Diagnosing why a system or device is not working.'),
    ('Git and version control', 'Tracking changes, branching and merging with Git.'),
    ('APIs and JSON', 'Calling and designing web APIs that exchange JSON.'),
    ('Frontend development', 'Building the parts of a web app that users see.'),
    ('HTML and CSS', 'Structuring and styling web pages.'),
    ('Node.js', 'Running JavaScript on the server with Node.js.'),
    ('React', 'Building user interfaces with React components.')
  ) as d(name, text)
 where s.name = d.name and s.description is null;

-- ---------------------------------------------------------------------------
-- Career roles and their required skills
-- ---------------------------------------------------------------------------
create table public.career_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 600),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  origin text not null default 'admin' check (origin in ('admin', 'suggested')),
  reviewed_by uuid references public.users (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger career_roles_set_updated_at before update on public.career_roles
  for each row execute function app.set_updated_at();

create table public.role_skills (
  role_id uuid not null references public.career_roles (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  required_level smallint not null check (required_level between 1 and 4),
  importance text not null check (importance in ('essential', 'important', 'useful')),
  -- What the assessment should check for this role, in the admin's words.
  criteria text check (char_length(criteria) between 1 and 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (role_id, skill_id)
);
create index role_skills_skill_idx on public.role_skills (skill_id);
create trigger role_skills_set_updated_at before update on public.role_skills
  for each row execute function app.set_updated_at();

-- Publishing needs at least one essential skill and records who reviewed it.
create function app.check_role_publish()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not exists (select 1 from public.role_skills
                    where role_id = new.id and importance = 'essential') then
      raise exception 'A role needs at least one essential skill before it can be published'
        using errcode = '23514';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
revoke all on function app.check_role_publish() from public;
create trigger career_roles_publish before insert or update of status on public.career_roles
  for each row execute function app.check_role_publish();

-- A published role keeps at least one essential skill.
create function app.keep_essential_skill()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.career_roles where id = old.role_id and status = 'published')
     and not exists (select 1 from public.role_skills
                      where role_id = old.role_id and importance = 'essential') then
    raise exception 'A published role must keep at least one essential skill'
      using errcode = '23514';
  end if;
  return null;
end;
$$;
revoke all on function app.keep_essential_skill() from public;
create constraint trigger role_skills_keep_essential after delete or update of importance
  on public.role_skills deferrable initially deferred
  for each row execute function app.keep_essential_skill();

-- Every admin change to the catalogue goes to the audit log.
create function app.audit_catalogue()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  subject text := coalesce(to_jsonb(new), to_jsonb(old))
                  ->> case when tg_table_name = 'career_roles' then 'id' else 'role_id' end;
begin
  if auth.uid() is not null then
    perform app.write_audit(
      tg_table_name || '.' || lower(tg_op), 'career_role', subject, null,
      case when tg_op <> 'INSERT' then to_jsonb(old) end,
      case when tg_op <> 'DELETE' then to_jsonb(new) end);
  end if;
  return null;
end;
$$;
revoke all on function app.audit_catalogue() from public;
create trigger career_roles_audit after insert or update or delete on public.career_roles
  for each row execute function app.audit_catalogue();
create trigger role_skills_audit after insert or update or delete on public.role_skills
  for each row execute function app.audit_catalogue();

alter table public.career_roles enable row level security;
alter table public.role_skills enable row level security;
revoke all on public.career_roles, public.role_skills from anon, authenticated;
grant select on public.career_roles, public.role_skills to anon, authenticated;
grant insert (name, description, status), update (name, description, status), delete
  on public.career_roles to authenticated;
grant insert (role_id, skill_id, required_level, importance, criteria),
  update (required_level, importance, criteria), delete on public.role_skills to authenticated;

-- Drafts are private to admins. Retired roles stay readable so a student who
-- chose one can still see what it required.
-- Anonymous visitors can't call app.is_admin(), so they get their own policies.
create policy career_roles_public_read on public.career_roles for select to anon
  using (status <> 'draft');
create policy career_roles_read on public.career_roles for select to authenticated
  using (status <> 'draft' or app.is_admin());
create policy career_roles_admin_write on public.career_roles for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy role_skills_public_read on public.role_skills for select to anon
  using (exists (select 1 from public.career_roles r
                  where r.id = role_id and r.status <> 'draft'));
create policy role_skills_read on public.role_skills for select to authenticated
  using (exists (select 1 from public.career_roles r
                  where r.id = role_id and (r.status <> 'draft' or app.is_admin())));
create policy role_skills_admin_write on public.role_skills for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

-- ---------------------------------------------------------------------------
-- The student's goal: education level, interests, target role, skills to develop.
-- Degree and branch reuse the existing course and specialisation columns.
-- ---------------------------------------------------------------------------
alter table public.student_profiles
  add column education_level text check (education_level in
    ('school', 'diploma', 'undergraduate', 'postgraduate', 'doctorate', 'other')),
  add column interests text[] not null default '{}' check (
    cardinality(interests) <= 10 and char_length(array_to_string(interests, '')) <= 400),
  add column target_role_id uuid references public.career_roles (id) on delete set null;
create index student_profiles_target_role_idx on public.student_profiles (target_role_id);
grant update (education_level, interests, target_role_id) on public.student_profiles
  to authenticated;

-- Only a published role can be chosen. The old free-text target_role keeps the
-- role's name, so application snapshots stay readable.
create function app.sync_target_role()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  role_name text;
begin
  if new.target_role_id is null then
    if tg_op = 'UPDATE' and old.target_role_id is not null then
      new.target_role := null;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.target_role_id is not distinct from old.target_role_id then
    return new;
  end if;
  select name into role_name from public.career_roles
   where id = new.target_role_id and status = 'published';
  if role_name is null then
    raise exception 'Choose a published career role' using errcode = '23514';
  end if;
  new.target_role := left(role_name, 80);
  return new;
end;
$$;
revoke all on function app.sync_target_role() from public;
create trigger student_profiles_target_role before insert or update of target_role_id
  on public.student_profiles for each row execute function app.sync_target_role();

create table public.student_goal_skills (
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  created_at timestamptz not null default now(),
  primary key (student_id, skill_id)
);
create index student_goal_skills_skill_idx on public.student_goal_skills (skill_id);

create function app.limit_goal_skills()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.student_goal_skills where student_id = new.student_id) >= 15 then
    raise exception 'You can choose up to 15 skills to develop' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app.limit_goal_skills() from public;
create trigger student_goal_skills_limit before insert on public.student_goal_skills
  for each row execute function app.limit_goal_skills();

alter table public.student_goal_skills enable row level security;
revoke all on public.student_goal_skills from anon, authenticated;
grant select, delete on public.student_goal_skills to authenticated;
grant insert (student_id, skill_id) on public.student_goal_skills to authenticated;
create policy goal_skills_own_read on public.student_goal_skills for select to authenticated
  using (student_id = app.uid() or app.is_admin());
create policy goal_skills_own_insert on public.student_goal_skills for insert to authenticated
  with check (student_id = app.uid() and app.is_student()
    and exists (select 1 from public.skills s where s.id = skill_id and s.status = 'active'));
create policy goal_skills_own_delete on public.student_goal_skills for delete to authenticated
  using (student_id = app.uid() and app.is_student());

-- ---------------------------------------------------------------------------
-- Suggested roles (drafts for admin review; not visible to students)
-- ---------------------------------------------------------------------------
insert into public.career_roles (name, description, status, origin) values
  ('Python Developer', 'Builds applications, scripts and services in Python.', 'draft', 'suggested'),
  ('Java Developer', 'Builds applications and services in Java.', 'draft', 'suggested'),
  ('Frontend Developer', 'Builds the screens and interactions of web applications.', 'draft', 'suggested'),
  ('Backend Developer', 'Builds server-side logic, APIs and data storage.', 'draft', 'suggested'),
  ('Data Analyst', 'Cleans, analyses and explains data to answer business questions.', 'draft', 'suggested'),
  ('Data Scientist', 'Builds statistical and machine learning models from data.', 'draft', 'suggested'),
  ('AI/ML Engineer', 'Builds, deploys and maintains machine learning systems.', 'draft', 'suggested'),
  ('Software Engineer', 'Designs, builds and tests software systems.', 'draft', 'suggested'),
  ('Cybersecurity Analyst', 'Monitors systems, finds weaknesses and responds to threats.', 'draft', 'suggested'),
  ('Cloud Engineer', 'Builds and runs systems on cloud infrastructure.', 'draft', 'suggested');

do $$
declare
  wanted int;
  added int;
begin
  with req(role, skill, lvl, imp) as (values
    ('Python Developer', 'Python', 3, 'essential'), ('Python Developer', 'Problem solving', 3, 'essential'),
    ('Python Developer', 'Debugging', 3, 'essential'), ('Python Developer', 'Data structures', 2, 'important'),
    ('Python Developer', 'SQL', 2, 'important'), ('Python Developer', 'Git and version control', 2, 'important'),
    ('Python Developer', 'APIs and JSON', 2, 'important'), ('Python Developer', 'Software testing', 2, 'useful'),
    ('Python Developer', 'Linux basics', 1, 'useful'),
    ('Java Developer', 'Java', 3, 'essential'), ('Java Developer', 'Data structures', 3, 'essential'),
    ('Java Developer', 'Problem solving', 3, 'essential'), ('Java Developer', 'SQL', 2, 'important'),
    ('Java Developer', 'Git and version control', 2, 'important'), ('Java Developer', 'Software design', 2, 'important'),
    ('Java Developer', 'Debugging', 2, 'important'), ('Java Developer', 'Software testing', 2, 'useful'),
    ('Frontend Developer', 'HTML and CSS', 3, 'essential'), ('Frontend Developer', 'JavaScript', 3, 'essential'),
    ('Frontend Developer', 'React', 3, 'essential'), ('Frontend Developer', 'TypeScript', 2, 'important'),
    ('Frontend Developer', 'UI and UX design', 2, 'important'), ('Frontend Developer', 'APIs and JSON', 2, 'important'),
    ('Frontend Developer', 'Git and version control', 2, 'important'), ('Frontend Developer', 'Debugging', 2, 'important'),
    ('Backend Developer', 'Backend development', 3, 'essential'), ('Backend Developer', 'APIs and JSON', 3, 'essential'),
    ('Backend Developer', 'SQL', 3, 'essential'), ('Backend Developer', 'Database design', 2, 'important'),
    ('Backend Developer', 'Problem solving', 2, 'important'), ('Backend Developer', 'Git and version control', 2, 'important'),
    ('Backend Developer', 'Linux basics', 2, 'important'), ('Backend Developer', 'Security basics', 2, 'important'),
    ('Backend Developer', 'Docker', 1, 'useful'),
    ('Data Analyst', 'SQL', 3, 'essential'), ('Data Analyst', 'Excel and spreadsheets', 3, 'essential'),
    ('Data Analyst', 'Data cleaning', 3, 'essential'), ('Data Analyst', 'Data visualisation', 3, 'essential'),
    ('Data Analyst', 'Statistics basics', 2, 'essential'), ('Data Analyst', 'Python', 2, 'important'),
    ('Data Analyst', 'Pandas', 2, 'important'), ('Data Analyst', 'Explaining ideas clearly', 2, 'important'),
    ('Data Scientist', 'Python', 3, 'essential'), ('Data Scientist', 'Pandas', 3, 'essential'),
    ('Data Scientist', 'Statistics basics', 3, 'essential'), ('Data Scientist', 'Machine learning basics', 3, 'essential'),
    ('Data Scientist', 'Data cleaning', 3, 'important'), ('Data Scientist', 'SQL', 2, 'important'),
    ('Data Scientist', 'Data visualisation', 2, 'important'), ('Data Scientist', 'Problem solving', 3, 'important'),
    ('AI/ML Engineer', 'Python', 3, 'essential'), ('AI/ML Engineer', 'Machine learning basics', 3, 'essential'),
    ('AI/ML Engineer', 'Data structures', 2, 'important'), ('AI/ML Engineer', 'Statistics basics', 2, 'important'),
    ('AI/ML Engineer', 'Pandas', 2, 'important'), ('AI/ML Engineer', 'Software design', 2, 'important'),
    ('AI/ML Engineer', 'Git and version control', 2, 'important'), ('AI/ML Engineer', 'APIs and JSON', 2, 'useful'),
    ('AI/ML Engineer', 'Docker', 1, 'useful'),
    ('Software Engineer', 'Data structures', 3, 'essential'), ('Software Engineer', 'Problem solving', 3, 'essential'),
    ('Software Engineer', 'Debugging', 3, 'essential'), ('Software Engineer', 'Git and version control', 2, 'essential'),
    ('Software Engineer', 'Software design', 2, 'important'), ('Software Engineer', 'Software testing', 2, 'important'),
    ('Software Engineer', 'Python', 2, 'useful'), ('Software Engineer', 'Java', 2, 'useful'),
    ('Software Engineer', 'Teamwork', 2, 'useful'),
    ('Cybersecurity Analyst', 'Security basics', 3, 'essential'), ('Cybersecurity Analyst', 'Networking basics', 3, 'essential'),
    ('Cybersecurity Analyst', 'Linux basics', 3, 'essential'), ('Cybersecurity Analyst', 'Attention to detail', 3, 'important'),
    ('Cybersecurity Analyst', 'Troubleshooting', 2, 'important'), ('Cybersecurity Analyst', 'Written communication', 2, 'important'),
    ('Cybersecurity Analyst', 'Python', 1, 'useful'),
    ('Cloud Engineer', 'Cloud basics', 3, 'essential'), ('Cloud Engineer', 'Linux basics', 3, 'essential'),
    ('Cloud Engineer', 'Docker', 2, 'essential'), ('Cloud Engineer', 'Networking basics', 2, 'important'),
    ('Cloud Engineer', 'CI/CD pipelines', 2, 'important'), ('Cloud Engineer', 'Git and version control', 2, 'important'),
    ('Cloud Engineer', 'Security basics', 2, 'important'), ('Cloud Engineer', 'Python', 1, 'useful')
  ), ins as (
    insert into public.role_skills (role_id, skill_id, required_level, importance)
    select r.id, s.id, req.lvl, req.imp
      from req join public.career_roles r on r.name = req.role join public.skills s on s.name = req.skill
    returning 1
  )
  select (select count(*) from req), (select count(*) from ins) into wanted, added;
  if wanted <> added then
    raise exception 'Seed mismatch: % role skills listed, % matched existing skills', wanted, added;
  end if;
end;
$$;
