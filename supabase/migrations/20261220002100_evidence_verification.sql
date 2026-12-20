-- HI Skill · migration 22 · evidence-based skill verification
--
-- Adds the shared skill rubric, practical tasks, project reviews, append-only
-- evidence history, verification decisions and appeals, learning recommendations,
-- employer evidence reviews/requests, and fairness audit records.
--
-- Rules:
-- * Claimed skills (student_skills) stay self-declared. Verified skills come only
--   from verification_decisions, which are appended by app.verify_skill.
-- * Levels: 1 Not assessed, 2 Evidence submitted, 3 Beginner, 4 Developing,
--   5 Intermediate, 6 Advanced, 7 Expert (needs a reviewed project at level 7,
--   a passed practical task at 6+ and a knowledge assessment at 6+).
-- * No score averaging. A level needs the rubric criteria listed above it.
-- * skill_evidence_records and verification_decisions are append-only.
-- * Recruiters reach candidate evidence only through security-definer RPCs that
--   check the student applied to a job owned by the recruiter's company.
-- * Fairness: scoring and comparison use only evidence fields. No college,
--   gender, caste, religion, family background or photograph is read as input.

-- ---------------------------------------------------------------------------
-- 1. Shared skill framework: criteria, rubric, related skills
-- ---------------------------------------------------------------------------
alter table public.skills
  add column assessment_criteria text check (char_length(assessment_criteria) <= 600),
  add column rubric jsonb not null default '{}'::jsonb check (jsonb_typeof(rubric) = 'object');

update public.skills
   set assessment_criteria = coalesce(assessment_criteria,
         'Verify that the student can use ' || name ||
         ' correctly, explain choices and handle a real task without help.'),
       rubric = case when rubric = '{}'::jsonb then jsonb_build_object(
         '3', 'Explains the core ideas of ' || name || ' and completes a guided task correctly.',
         '4', 'Completes a normal ' || name || ' task alone and explains the result.',
         '5', 'Handles new variations of ' || name || ' tasks and fixes own mistakes.',
         '6', 'Designs a solution with ' || name || ', handles hard cases and teaches others.',
         '7', 'Expert level: rigorous reviewed project, advanced practical task and advanced assessment.'
       ) else rubric end
 where true;

create table public.skill_related (
  skill_id uuid not null references public.skills (id) on delete cascade,
  related_skill_id uuid not null references public.skills (id) on delete cascade,
  primary key (skill_id, related_skill_id),
  check (skill_id <> related_skill_id)
);
alter table public.skill_related enable row level security;
revoke all on public.skill_related from anon, authenticated;
grant select on public.skill_related to anon, authenticated;
grant insert, delete on public.skill_related to authenticated;
create policy skill_related_read on public.skill_related for select to anon, authenticated using (true);
create policy skill_related_admin_write on public.skill_related
  for all to authenticated using (app.is_admin()) with check (app.is_admin());

insert into public.skill_related (skill_id, related_skill_id)
select a.id, b.id from (values
  ('Python', 'Pandas'), ('Python', 'SQL'), ('Python', 'Data structures'),
  ('SQL', 'Database design'), ('SQL', 'Data cleaning'), ('React', 'JavaScript'),
  ('React', 'TypeScript'), ('React', 'HTML and CSS'), ('React', 'Frontend development'),
  ('Pandas', 'Data cleaning'), ('Pandas', 'Statistics basics'),
  ('Machine learning basics', 'Statistics basics'), ('Docker', 'Linux basics'),
  ('APIs and JSON', 'Backend development'), ('Debugging', 'Problem solving'),
  ('Data visualisation', 'Data cleaning'), ('JavaScript', 'Node.js'),
  ('Java', 'Data structures'), ('C++', 'Data structures'), ('C', 'Data structures')
) as p(a, b)
join public.skills a on a.name = p.a
join public.skills b on b.name = p.b
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Project fields: type, documentation and demo video links
-- ---------------------------------------------------------------------------
alter table public.projects
  add column project_type text not null default 'software'
    check (project_type in ('website', 'mobile_app', 'machine_learning', 'data_analysis',
      'hardware', 'research', 'software', 'other')),
  add column documentation_url text check (char_length(documentation_url) <= 300
    and documentation_url ~ '^https://'),
  add column video_url text check (char_length(video_url) <= 300 and video_url ~ '^https://');
grant insert (project_type, documentation_url, video_url) on public.projects to authenticated;
grant update (project_type, documentation_url, video_url) on public.projects to authenticated;

alter table public.project_files drop constraint project_files_extension;
alter table public.project_files add constraint project_files_extension check (lower(file_name) ~ (
  '\.(pdf|docx?|pptx?|xlsx?|odt|txt|md|csv|json|ya?ml|xml|png|jpe?g|webp|gif|svg|zip'
  || '|py|ipynb|js|jsx|ts|tsx|java|c|h|cpp|hpp|cs|go|rs|rb|php|kt|swift|sql|html|css|scss|sh|r'
  || '|mp4|webm|mov)$'));
update storage.buckets
   set allowed_mime_types = array_append(coalesce(allowed_mime_types, '{}'::text[]),
         'video/mp4')
 where id = 'project-files' and not ('video/mp4' = any(coalesce(allowed_mime_types, '{}'::text[])));
update storage.buckets
   set allowed_mime_types = array_append(coalesce(allowed_mime_types, '{}'::text[]),
         'video/webm')
 where id = 'project-files' and not ('video/webm' = any(coalesce(allowed_mime_types, '{}'::text[])));
update storage.buckets
   set allowed_mime_types = array_append(coalesce(allowed_mime_types, '{}'::text[]),
         'video/quicktime')
 where id = 'project-files' and not ('video/quicktime' = any(coalesce(allowed_mime_types, '{}'::text[])));

-- ---------------------------------------------------------------------------
-- 3. Practical tasks and submissions
-- ---------------------------------------------------------------------------
create table public.practical_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  description text not null check (char_length(description) between 20 and 4000),
  skill_id uuid not null references public.skills (id),
  task_type text not null check (task_type in ('programming', 'sql', 'frontend',
    'data_analysis', 'written', 'presentation', 'research', 'other')),
  requirements text not null check (char_length(requirements) between 10 and 4000),
  expected_outcome text not null check (char_length(expected_outcome) between 5 and 2000),
  constraints text check (char_length(constraints) <= 2000),
  time_limit_minutes smallint check (time_limit_minutes between 5 and 600),
  rubric jsonb not null check (jsonb_typeof(rubric) = 'array' and jsonb_array_length(rubric) >= 1),
  required_evidence text not null check (char_length(required_evidence) between 3 and 1000),
  scoring_criteria text check (char_length(scoring_criteria) <= 2000),
  target_level smallint not null default 4 check (target_level between 3 and 6),
  pass_percent smallint not null default 60 check (pass_percent between 1 and 100),
  rubric_version text not null default 'v1' check (char_length(rubric_version) <= 20),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  version smallint not null default 1 check (version between 1 and 100),
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index practical_tasks_skill_idx on public.practical_tasks (skill_id, status);
create trigger practical_tasks_set_updated_at before update on public.practical_tasks
  for each row execute function app.set_updated_at();

create table public.practical_task_submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.practical_tasks (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  content text not null check (char_length(content) between 10 and 20000),
  submission_url text check (char_length(submission_url) <= 300 and submission_url ~ '^https://'),
  previous_submission_id uuid references public.practical_task_submissions (id) on delete set null,
  status text not null default 'submitted'
    check (status in ('submitted', 'evaluating', 'evaluated', 'needs_review', 'failed')),
  outcome text check (outcome in ('passed', 'partially_passed', 'not_passed', 'needs_more_evidence')),
  score numeric(5, 2) check (score between 0 and 100),
  rubric_result jsonb not null default '[]'::jsonb check (jsonb_typeof(rubric_result) = 'array'),
  feedback text check (char_length(feedback) <= 4000),
  strengths text[] not null default '{}',
  improvements text[] not null default '{}',
  evaluation_method text check (evaluation_method in ('ai_rubric', 'human_rubric', 'runner')),
  rubric_version text check (char_length(rubric_version) <= 20),
  evaluator_id uuid,
  evaluated_at timestamptz,
  ai_model jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index practical_submissions_student_idx
  on public.practical_task_submissions (student_id, created_at desc);
create index practical_submissions_task_idx
  on public.practical_task_submissions (task_id);
create trigger practical_submissions_set_updated_at before update on public.practical_task_submissions
  for each row execute function app.set_updated_at();

alter table public.practical_tasks enable row level security;
alter table public.practical_task_submissions enable row level security;
revoke all on public.practical_tasks, public.practical_task_submissions from anon, authenticated;
grant select on public.practical_tasks to authenticated;
grant insert, update, delete on public.practical_tasks to authenticated;
grant select on public.practical_task_submissions to authenticated;
grant insert (task_id, student_id, content, submission_url, previous_submission_id)
  on public.practical_task_submissions to authenticated;

create policy practical_tasks_read on public.practical_tasks
  for select to authenticated using (status = 'published' or app.is_admin());
create policy practical_tasks_admin_write on public.practical_tasks
  for all to authenticated using (app.is_admin()) with check (app.is_admin());
create policy practical_submissions_own_read on public.practical_task_submissions
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy practical_submissions_own_insert on public.practical_task_submissions
  for insert to authenticated
  with check (student_id = app.uid() and app.is_student()
    and exists (select 1 from public.practical_tasks t where t.id = task_id and t.status = 'published'));

-- ---------------------------------------------------------------------------
-- 4. Project reviews
-- ---------------------------------------------------------------------------
create table public.project_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  reviewer_id uuid,
  method text not null default 'human_review' check (method in ('human_review', 'ai_assisted_review')),
  decision text not null check (decision in ('verified', 'partially_demonstrated',
    'further_evidence_required', 'rejected')),
  demonstrated_level smallint check (demonstrated_level between 1 and 7),
  criteria_met jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria_met) = 'array'),
  criteria_missed jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria_missed) = 'array'),
  feedback text not null check (char_length(feedback) between 10 and 4000),
  rubric_version text not null default 'v1' check (char_length(rubric_version) <= 20),
  blinded boolean not null default true,
  created_at timestamptz not null default now(),
  check (decision <> 'verified' or demonstrated_level is not null)
);
create index project_reviews_project_idx on public.project_reviews (project_id, created_at desc);
create index project_reviews_student_idx on public.project_reviews (student_id, created_at desc);
alter table public.project_reviews enable row level security;
revoke all on public.project_reviews from anon, authenticated;
grant select on public.project_reviews to authenticated;
create policy project_reviews_read on public.project_reviews
  for select to authenticated using (student_id = app.uid() or app.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Evidence history, verification decisions and appeals (append-only)
-- ---------------------------------------------------------------------------
create table public.skill_evidence_records (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  evidence_type text not null check (evidence_type in (
    'knowledge_assessment', 'practical_task', 'project', 'material_practice')),
  ref_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  method text not null check (char_length(method) <= 80),
  rubric_version text check (char_length(rubric_version) <= 40),
  outcome text not null check (outcome in (
    'passed', 'partially_passed', 'not_passed', 'insufficient', 'submitted')),
  score numeric(7, 2),
  max_score numeric(7, 2),
  result jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  feedback text check (char_length(feedback) <= 4000),
  evaluator_id uuid,
  submitted_at timestamptz,
  evaluated_at timestamptz,
  created_at timestamptz not null default now()
);
create index skill_evidence_student_idx
  on public.skill_evidence_records (student_id, skill_id, created_at desc);

create table public.verification_decisions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  status text not null check (status in ('not_assessed', 'evidence_submitted',
    'under_review', 'partially_demonstrated', 'verified', 'further_evidence_required',
    'rejected', 'needs_reassessment')),
  level smallint check (level between 1 and 7),
  evidence_type text check (evidence_type in (
    'knowledge_assessment', 'practical_task', 'project_review', 'combined')),
  title text check (char_length(title) <= 200),
  explanation text not null check (char_length(explanation) between 5 and 4000),
  criteria_met jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria_met) = 'array'),
  criteria_missed jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria_missed) = 'array'),
  limitations text check (char_length(limitations) <= 2000),
  method text not null default 'deterministic_rubric' check (char_length(method) <= 80),
  rubric_version text not null default 'v1' check (char_length(rubric_version) <= 40),
  reviewer_id uuid,
  evidence_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_refs) = 'array'),
  previous_decision_id uuid references public.verification_decisions (id) on delete set null,
  created_at timestamptz not null default now(),
  check (status <> 'verified' or level is not null)
);
create index verification_decisions_latest_idx
  on public.verification_decisions (student_id, skill_id, created_at desc);
create index verification_decisions_student_idx
  on public.verification_decisions (student_id, created_at desc);

create table public.verification_appeals (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.verification_decisions (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'accepted', 'rejected')),
  resolution text check (char_length(resolution) <= 2000),
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index verification_appeals_student_idx on public.verification_appeals (student_id, created_at desc);
create index verification_appeals_decision_idx on public.verification_appeals (decision_id);

-- Append-only guards. Allow cascade deletes only when the account row is gone.
create function app.forbid_evidence_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.users where id = old.student_id) then
      raise exception 'Evidence history is append-only; add a new record instead';
    end if;
    return old;
  end if;
  raise exception 'Evidence history is append-only; add a new record instead';
end;
$$;
revoke all on function app.forbid_evidence_change() from public;
create trigger skill_evidence_no_change before update or delete on public.skill_evidence_records
  for each row execute function app.forbid_evidence_change();
create trigger verification_decisions_no_change before update or delete on public.verification_decisions
  for each row execute function app.forbid_evidence_change();

alter table public.skill_evidence_records enable row level security;
alter table public.verification_decisions enable row level security;
alter table public.verification_appeals enable row level security;
revoke all on public.skill_evidence_records, public.verification_decisions,
  public.verification_appeals from anon, authenticated;
grant select on public.skill_evidence_records, public.verification_decisions,
  public.verification_appeals to authenticated;
create policy skill_evidence_read on public.skill_evidence_records
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy verification_decisions_read on public.verification_decisions
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy verification_appeals_read on public.verification_appeals
  for select to authenticated using (student_id = app.uid() or app.is_admin());

-- ---------------------------------------------------------------------------
-- 6. Learning recommendations (track completion)
-- ---------------------------------------------------------------------------
create table public.learning_recommendations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id),
  dedupe_key text not null check (char_length(dedupe_key) <= 160),
  source_evidence_type text check (source_evidence_type in (
    'knowledge_assessment', 'practical_task', 'project', 'goal_gap')),
  source_ref uuid,
  weakness text not null check (char_length(weakness) between 5 and 600),
  why_it_matters text not null check (char_length(why_it_matters) between 5 and 600),
  recommended_topic text not null check (char_length(recommended_topic) between 2 and 160),
  material_id uuid references public.study_materials (id) on delete set null,
  practical_task_id uuid references public.practical_tasks (id) on delete set null,
  assessment_id uuid references public.assessments (id) on delete set null,
  expected_outcome text not null check (char_length(expected_outcome) between 5 and 600),
  suggested_reassessment text not null check (char_length(suggested_reassessment) between 5 and 600),
  status text not null default 'active'
    check (status in ('active', 'in_progress', 'completed', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (student_id, dedupe_key)
);
create index learning_recommendations_student_idx
  on public.learning_recommendations (student_id, status, created_at desc);
create trigger learning_recommendations_set_updated_at before update on public.learning_recommendations
  for each row execute function app.set_updated_at();
alter table public.learning_recommendations enable row level security;
revoke all on public.learning_recommendations from anon, authenticated;
grant select, update (status, completed_at) on public.learning_recommendations to authenticated;
create policy learning_recommendations_read on public.learning_recommendations
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy learning_recommendations_update_own on public.learning_recommendations
  for update to authenticated using (student_id = app.uid() and app.is_student())
  with check (student_id = app.uid());

-- ---------------------------------------------------------------------------
-- 7. Employer evidence reviews, requests and fairness audit events
-- ---------------------------------------------------------------------------
create table public.candidate_reviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  recruiter_id uuid not null,
  student_id uuid not null references public.users (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  application_id uuid references public.job_applications (id) on delete set null,
  decision text not null default 'none'
    check (decision in ('none', 'shortlisted', 'interview', 'hold', 'not_selected', 'hired')),
  feedback text check (char_length(feedback) <= 4000),
  strengths text[] not null default '{}',
  concerns text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index candidate_reviews_student_idx on public.candidate_reviews (student_id, created_at desc);
create index candidate_reviews_company_idx on public.candidate_reviews (company_id, created_at desc);

create table public.evidence_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  recruiter_id uuid not null,
  student_id uuid not null references public.users (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  application_id uuid references public.job_applications (id) on delete set null,
  skill_id uuid references public.skills (id),
  kind text not null check (kind in ('evidence', 'practical_task', 'assessment')),
  message text not null check (char_length(message) between 5 and 1500),
  ref_id uuid,
  status text not null default 'open' check (status in ('open', 'submitted', 'closed', 'declined')),
  response_note text check (char_length(response_note) <= 1500),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index evidence_requests_student_idx on public.evidence_requests (student_id, created_at desc);
create index evidence_requests_company_idx on public.evidence_requests (company_id, created_at desc);

create table public.fairness_audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role text check (char_length(actor_role) <= 30),
  entity_type text not null check (char_length(entity_type) <= 60),
  entity_id uuid,
  decision text check (char_length(decision) <= 80),
  method text not null check (char_length(method) <= 80),
  rubric_version text check (char_length(rubric_version) <= 40),
  blinded boolean not null default true,
  attributes_used text[] not null default '{}',
  reviewer_override boolean not null default false,
  override_reason text check (char_length(override_reason) <= 1000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);
create index fairness_audit_events_entity_idx on public.fairness_audit_events (entity_type, created_at desc);

create function app.forbid_fairness_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Fairness audit records are append-only';
end;
$$;
revoke all on function app.forbid_fairness_change() from public;
create trigger fairness_audit_no_change before update or delete on public.fairness_audit_events
  for each row execute function app.forbid_fairness_change();

alter table public.candidate_reviews enable row level security;
alter table public.evidence_requests enable row level security;
alter table public.fairness_audit_events enable row level security;
revoke all on public.candidate_reviews, public.evidence_requests, public.fairness_audit_events
  from anon, authenticated;
grant select on public.candidate_reviews, public.evidence_requests, public.fairness_audit_events
  to authenticated;
create policy candidate_reviews_read on public.candidate_reviews
  for select to authenticated using (company_id = app.recruiter_company() or app.is_admin());
create policy evidence_requests_read on public.evidence_requests
  for select to authenticated using (student_id = app.uid() or company_id = app.recruiter_company()
    or app.is_admin());
create policy fairness_audit_read on public.fairness_audit_events
  for select to authenticated using (app.is_admin());

-- ---------------------------------------------------------------------------
-- 8. Helpers
-- ---------------------------------------------------------------------------
create function app.require_student()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_student() then
    raise exception 'Student access required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.require_student() from public;
grant execute on function app.require_student() to authenticated;

-- True when the signed-in recruiter's company has received an application from p_student.
create function app.recruiter_can_view(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app.recruiter_company() is not null and exists (
    select 1 from public.job_applications a
    join public.jobs j on j.id = a.job_id
    where a.student_id = p_student and j.company_id = app.recruiter_company()
  )
$$;
revoke all on function app.recruiter_can_view(uuid) from public;
grant execute on function app.recruiter_can_view(uuid) to authenticated;

-- Level from an assessment result (stored 0-4) mapped to the 7-level scale.
create function app.assessment_to_level(p_level smallint)
returns smallint language sql immutable set search_path = '' as $$
  select case when p_level is null or p_level <= 0 then null
    else least(p_level::int + 2, 6)::smallint end
$$;

-- ---------------------------------------------------------------------------
-- 9. Recommendation engine (deterministic, based on real performance)
-- ---------------------------------------------------------------------------
create function app.generate_recommendations(p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_material uuid;
  v_task uuid;
begin
  if p_student is null then return; end if;

  -- Weak topics from the student's latest three graded, submitted attempts.
  for r in
    with recent as (
      select a.id, a.submitted_at from public.assessment_attempts a
       where a.student_id = p_student and a.mode = 'graded' and a.status = 'submitted'
         and app.sourced_items(a.item_set)
       order by a.submitted_at desc limit 3
    ), topic_rows as (
      select q.skill_id, sk.name skill, coalesce(q.topic, 'General') topic,
             count(*) total, count(*) filter (where aa.correct is false) wrong,
             max(a.submitted_at) last_at
        from recent a
        join public.attempt_answers aa on aa.attempt_id = a.id
        join public.questions q on q.id = aa.question_id
        join public.skills sk on sk.id = q.skill_id
       group by q.skill_id, sk.name, coalesce(q.topic, 'General')
    )
    select * from topic_rows
     where wrong > 0 and wrong::numeric / greatest(total, 1) >= 0.4
     order by last_at desc, wrong desc limit 12
  loop
    select sm.id into v_material
      from public.study_materials sm
      join public.material_extractions me on me.material_id = sm.id and me.chars > 0
     where sm.student_id = p_student
       and (sm.skill_id = r.skill_id or sm.subject ilike '%' || r.topic || '%'
            or sm.title ilike '%' || r.topic || '%')
     order by sm.created_at desc limit 1;
    select t.id into v_task from public.practical_tasks t
     where t.skill_id = r.skill_id and t.status = 'published'
     order by t.created_at desc limit 1;
    insert into public.learning_recommendations (student_id, skill_id, dedupe_key,
      source_evidence_type, weakness, why_it_matters, recommended_topic, material_id,
      practical_task_id, expected_outcome, suggested_reassessment)
    values (p_student, r.skill_id, 'topic:' || r.skill_id::text || ':' || md5(r.topic),
      'knowledge_assessment',
      format('You missed %s of %s questions on "%s".', r.wrong, r.total, r.topic),
      format('This topic affects your %s evidence and job readiness.', r.skill),
      r.topic, v_material, v_task,
      format('Answer "%s" questions correctly and explain your reasoning.', r.topic),
      format('Practice "%s" with a new practice test, then take another graded %s assessment.',
        r.topic, r.skill))
    on conflict (student_id, dedupe_key) do update
      set weakness = excluded.weakness, why_it_matters = excluded.why_it_matters,
          material_id = coalesce(excluded.material_id, learning_recommendations.material_id),
          practical_task_id = coalesce(excluded.practical_task_id, learning_recommendations.practical_task_id),
          expected_outcome = excluded.expected_outcome,
          suggested_reassessment = excluded.suggested_reassessment
      where learning_recommendations.status = 'active';
  end loop;

  -- Goal skills without verified evidence.
  for r in
    select g.skill_id, s.name, s.assessment_criteria, s.rubric
      from public.student_goal_skills g
      join public.skills s on s.id = g.skill_id
      left join lateral (
        select d.status, d.level from public.verification_decisions d
         where d.student_id = p_student and d.skill_id = g.skill_id
         order by d.created_at desc limit 1
      ) d on true
     where d.status is distinct from 'verified' or d.level is null or d.level < 3
  loop
    select sm.id into v_material
      from public.study_materials sm
      join public.material_extractions me on me.material_id = sm.id and me.chars > 0
     where sm.student_id = p_student and sm.skill_id = r.skill_id
     order by sm.created_at desc limit 1;
    select t.id into v_task from public.practical_tasks t
     where t.skill_id = r.skill_id and t.status = 'published'
     order by t.created_at desc limit 1;
    if v_material is null then
      select sm.id into v_material
        from public.study_materials sm
        join public.material_extractions me on me.material_id = sm.id and me.chars > 0
       where sm.student_id = p_student and sm.title ilike '%' || r.name || '%'
       order by sm.created_at desc limit 1;
    end if;
    insert into public.learning_recommendations (student_id, skill_id, dedupe_key,
      source_evidence_type, weakness, why_it_matters, recommended_topic, material_id,
      practical_task_id, expected_outcome, suggested_reassessment)
    values (p_student, r.skill_id, 'gap:' || r.skill_id::text, 'goal_gap',
      format('No verified %s evidence at your goal level yet.', r.name),
      'Employers need evidence for the skills you are targeting.',
      coalesce(r.assessment_criteria, r.name), v_material, v_task,
      format('Submit a gradable %s result plus practical or project evidence.', r.name),
      format('Complete a graded %s assessment, then a practical task.', r.name))
    on conflict (student_id, dedupe_key) do update
      set weakness = excluded.weakness, why_it_matters = excluded.why_it_matters,
          recommended_topic = excluded.recommended_topic,
          material_id = coalesce(excluded.material_id, learning_recommendations.material_id),
          practical_task_id = coalesce(excluded.practical_task_id, learning_recommendations.practical_task_id),
          expected_outcome = excluded.expected_outcome,
          suggested_reassessment = excluded.suggested_reassessment
      where learning_recommendations.status = 'active';
  end loop;
end;
$$;
revoke all on function app.generate_recommendations(uuid) from public;

-- ---------------------------------------------------------------------------
-- 10. Verification engine
-- ---------------------------------------------------------------------------
create function app.verify_skill(p_student uuid, p_skill uuid,
  p_actor uuid default null, p_method text default 'deterministic_rubric')
returns void language plpgsql security definer set search_path = '' as $$
declare
  -- knowledge assessment
  k_level smallint; k_at timestamptz; k_attempt uuid; k_title text; k_percent numeric;
  -- practical
  p_level smallint; p_at timestamptz; p_sub uuid; p_task text; p_outcome text;
  -- project review
  pr_level smallint; pr_at timestamptz; pr_id uuid; pr_title text; pr_decision text;
  -- pending / failed evidence
  pending_review boolean;
  pending_analysis boolean;
  any_evidence boolean;
  rejected_only boolean;
  partial boolean;
  -- computed
  cnt int;
  top smallint;
  v_level smallint;
  v_status text;
  v_explanation text;
  v_limitations text;
  v_type text;
  v_met jsonb := '[]'::jsonb;
  v_missed jsonb := '[]'::jsonb;
  v_refs jsonb := '[]'::jsonb;
  latest public.verification_decisions;
  new_id uuid;
  latest_ev_at timestamptz;
  skill_name text;
  v_rule text := 'v1';
begin
  if p_student is null or p_skill is null then return; end if;
  select name into skill_name from public.skills where id = p_skill;
  if skill_name is null then return; end if;

  -- Latest graded attempt that measured this skill.
  select app.assessment_to_level((s ->> 'level')::smallint), a.submitted_at, a.id, a.title,
         (s ->> 'percent')::numeric
    into k_level, k_at, k_attempt, k_title, k_percent
    from public.assessment_attempts a,
         jsonb_array_elements(a.result -> 'skills') s
   where a.student_id = p_student and a.mode = 'graded' and a.status = 'submitted'
     and app.sourced_items(a.item_set)
     and (a.result -> 'skills') is not null
     and s ->> 'skill_id' = p_skill::text
   order by a.submitted_at desc, a.id desc limit 1;

  -- Latest evaluated practical submission for a published task in this skill.
  select t.target_level, sub.evaluated_at, sub.id, t.title, sub.outcome
    into p_level, p_at, p_sub, p_task, p_outcome
    from public.practical_task_submissions sub
    join public.practical_tasks t on t.id = sub.task_id
   where sub.student_id = p_student and t.skill_id = p_skill
     and sub.status = 'evaluated' and t.status in ('published', 'retired')
   order by (sub.outcome = 'passed') desc, sub.evaluated_at desc limit 1;
  if p_outcome is distinct from 'passed' then p_level := null; end if;
  if p_outcome is null then p_level := null; end if;

  -- Latest project review for a project linked to this skill.
  select pr.demonstrated_level, pr.created_at, pr.id, p.title, pr.decision
    into pr_level, pr_at, pr_id, pr_title, pr_decision
    from public.project_reviews pr
    join public.project_skills ps on ps.project_id = pr.project_id
    join public.projects p on p.id = pr.project_id
   where pr.student_id = p_student and ps.skill_id = p_skill
   order by pr.created_at desc limit 1;
  if pr_decision is distinct from 'verified' then pr_level := null; end if;
  if pr_decision is null then pr_level := null; end if;

  -- Pending evidence.
  select exists (
    select 1 from public.practical_task_submissions sub
    join public.practical_tasks t on t.id = sub.task_id
    where sub.student_id = p_student and t.skill_id = p_skill
      and sub.status in ('submitted', 'evaluating', 'needs_review')
  ) into pending_review;
  select exists (
    select 1 from public.projects p
    join public.project_skills ps on ps.project_id = p.id
    where p.student_id = p_student and ps.skill_id = p_skill
      and p.status = 'submitted' and p.analysis_status in ('queued', 'running')
  ) into pending_analysis;
  if not pending_review then
    select exists (
      select 1 from public.projects p
      join public.project_skills ps on ps.project_id = p.id
      where p.student_id = p_student and ps.skill_id = p_skill
        and p.status = 'submitted'
        and not exists (select 1 from public.project_reviews pr where pr.project_id = p.id)
    ) into pending_review;
  end if;

  any_evidence := k_attempt is not null or p_sub is not null or pr_id is not null;
  partial := p_outcome in ('partially_passed', 'needs_more_evidence')
    or pr_decision = 'partially_demonstrated';
  rejected_only := any_evidence and not pending_review and not pending_analysis
    and coalesce(k_level, 0) = 0 and p_level is null and pr_level is null
    and not partial
    and (p_outcome = 'not_passed' or pr_decision = 'rejected');

  -- Rubric: level needs explicit criteria, never an average.
  cnt := (k_level is not null)::int + (p_level is not null)::int + (pr_level is not null)::int;
  top := greatest(coalesce(k_level, 0), coalesce(p_level, 0), coalesce(pr_level, 0));
  v_level := null;
  if k_level >= 6 and p_level >= 6 and pr_level >= 7 then
    v_level := 7;
  elsif cnt >= 2 and top >= 6 and p_level is not null and pr_level is not null then
    v_level := 6;
  elsif top >= 4 and cnt = 1 and k_level is not null then
    v_level := 4;
  elsif top >= 5 and cnt >= 2 and (p_level is not null or pr_level is not null) then
    v_level := 5;
  elsif top >= 4 and cnt >= 2 then
    v_level := 4;
  elsif top >= 4 and cnt = 1 and (p_level is not null or pr_level is not null) then
    v_level := least(top, 5)::smallint;
  elsif top >= 3 then
    v_level := 3;
  end if;

  latest_ev_at := greatest(coalesce(k_at, '-infinity'::timestamptz),
    coalesce(p_at, '-infinity'::timestamptz), coalesce(pr_at, '-infinity'::timestamptz));

  -- Status.
  if v_level is not null then
    if latest_ev_at < now() - interval '548 days' then
      v_status := 'needs_reassessment';
    else
      v_status := 'verified';
    end if;
  elsif pr_decision = 'rejected' and k_level is null and p_level is null then
    v_status := 'rejected';
  elsif partial then
    v_status := 'partially_demonstrated';
  elsif pending_review then
    v_status := 'under_review';
  elsif rejected_only then
    v_status := 'further_evidence_required';
  elsif pending_analysis then
    v_status := 'evidence_submitted';
  elsif any_evidence then
    v_status := 'evidence_submitted';
  else
    v_status := 'not_assessed';
  end if;

  -- Criteria met / missed.
  if k_level is not null then
    v_met := v_met || to_jsonb(format('Graded knowledge assessment reached level %s (%s%%)',
      k_level, coalesce(k_percent, 0)));
  end if;
  if p_level is not null then
    v_met := v_met || to_jsonb(format('Practical task "%s" passed at level %s', p_task, p_level));
  end if;
  if pr_level is not null then
    v_met := v_met || to_jsonb(format('Project "%s" reviewed as verified at level %s',
      pr_title, pr_level));
  end if;
  if v_level is null or v_level < 4 then
    if k_level is null then v_missed := v_missed || to_jsonb('Complete a graded knowledge assessment for ' || skill_name); end if;
    if p_level is null then v_missed := v_missed || to_jsonb('Pass a practical task for ' || skill_name); end if;
    if pr_level is null then v_missed := v_missed || to_jsonb('Submit a project and get it reviewed for ' || skill_name); end if;
  elsif v_level < 5 then
    if k_level is null then v_missed := v_missed || to_jsonb('Graded knowledge assessment evidence'); end if;
    if p_level is null then v_missed := v_missed || to_jsonb('Passed practical task evidence'); end if;
  elsif v_level < 6 then
    if k_level is null or k_level < 5 then v_missed := v_missed || to_jsonb('Knowledge assessment at Intermediate level or above'); end if;
    if p_level is null or p_level < 5 then v_missed := v_missed || to_jsonb('Passed practical task at Intermediate level or above'); end if;
  elsif v_level < 7 then
    if p_level is null or p_level < 6 then v_missed := v_missed || to_jsonb('Practical task passed at Advanced level'); end if;
  else
    if p_level is null or p_level < 6 then v_missed := v_missed || to_jsonb('Practical task at Advanced level'); end if;
    if pr_level is null or pr_level < 7 then v_missed := v_missed || to_jsonb('Reviewed expert-level project'); end if;
  end if;

  -- Evidence references used by this decision.
  if k_attempt is not null then
    v_refs := v_refs || jsonb_build_object('type', 'knowledge_assessment', 'ref', k_attempt,
      'title', k_title, 'at', k_at, 'level', k_level, 'percent', k_percent);
  end if;
  if p_sub is not null then
    v_refs := v_refs || jsonb_build_object('type', 'practical_task', 'ref', p_sub,
      'title', p_task, 'at', p_at, 'level', p_level, 'outcome', p_outcome);
  end if;
  if pr_id is not null then
    v_refs := v_refs || jsonb_build_object('type', 'project_review', 'ref', pr_id,
      'title', pr_title, 'at', pr_at, 'level', pr_level, 'decision', pr_decision);
  end if;

  v_type := case
    when k_level is not null and p_level is not null and pr_level is not null then 'combined'
    when pr_level is not null then 'project_review'
    when p_level is not null then 'practical_task'
    when k_level is not null then 'knowledge_assessment'
    else null end;

  v_limitations := nullif(concat_ws(' ',
    case when p_level is null then 'Practical ability has not yet been passed.' end,
    case when pr_level is null then 'No reviewed project at this level.' end,
    case when k_level is null then 'Knowledge has not been assessed by a graded exam.' end,
    case when v_status = 'needs_reassessment' then 'The latest evidence is more than 18 months old.' end
  ), '');

  v_explanation := case v_status
    when 'verified' then format('%s is verified at level %s. %s', skill_name, v_level,
      (select string_agg(value, '; ') from jsonb_array_elements_text(v_met)))
    when 'needs_reassessment' then format('%s was verified at level %s, but the latest evidence is older than 18 months. A new assessment or task is needed.', skill_name, v_level)
    when 'partially_demonstrated' then format('Some evidence for %s was accepted, but the full criteria for a verified level are not met yet.', skill_name)
    when 'under_review' then format('Evidence for %s has been submitted and is waiting for review.', skill_name)
    when 'further_evidence_required' then format('The submitted evidence for %s did not meet the criteria. Review the feedback and submit stronger evidence.', skill_name)
    when 'rejected' then format('The project review for %s was not accepted as verified evidence.', skill_name)
    when 'evidence_submitted' then format('Evidence for %s has been recorded. Complete the remaining criteria to verify it.', skill_name)
    else format('%s is self-declared only. No evidence has been assessed yet.', skill_name)
  end;

  select * into latest from public.verification_decisions
   where student_id = p_student and skill_id = p_skill
   order by created_at desc, id desc limit 1;

  if latest.id is not null then
    if latest.status = v_status
       and latest.level is not distinct from v_level
       and latest.evidence_refs = v_refs
       and latest.criteria_met = v_met
       and latest.criteria_missed = v_missed then
      return;
    end if;
  end if;

  insert into public.verification_decisions (student_id, skill_id, status, level, evidence_type,
    title, explanation, criteria_met, criteria_missed, limitations, method, rubric_version,
    reviewer_id, evidence_refs, previous_decision_id)
  values (p_student, p_skill, v_status, v_level, v_type, skill_name, v_explanation,
    v_met, v_missed, v_limitations, coalesce(p_method, 'deterministic_rubric'), v_rule,
    p_actor, v_refs, latest.id)
  returning id into new_id;

  -- Append-only evidence history (skip records already stored).
  insert into public.skill_evidence_records (student_id, skill_id, evidence_type, ref_id, title,
    method, rubric_version, outcome, score, max_score, result, submitted_at, evaluated_at)
  select p_student, p_skill, 'knowledge_assessment', k_attempt, k_title, 'graded_exam', v_rule,
    case when k_level is not null then 'passed' else 'insufficient' end,
    k_percent, 100, jsonb_build_object('level', k_level, 'attempt_id', k_attempt), k_at, k_at
  where k_attempt is not null
    and not exists (select 1 from public.skill_evidence_records r
      where r.student_id = p_student and r.skill_id = p_skill
        and r.evidence_type = 'knowledge_assessment' and r.ref_id = k_attempt);

  insert into public.skill_evidence_records (student_id, skill_id, evidence_type, ref_id, title,
    method, rubric_version, outcome, score, max_score, result, feedback, evaluator_id,
    submitted_at, evaluated_at)
  select sub.student_id, p_skill, 'practical_task', sub.id, t.title,
    coalesce(sub.evaluation_method, 'human_rubric'), sub.rubric_version, sub.outcome,
    sub.score, 100, coalesce(sub.rubric_result, '[]'::jsonb), sub.feedback, sub.evaluator_id,
    sub.created_at, sub.evaluated_at
  from public.practical_task_submissions sub
  join public.practical_tasks t on t.id = sub.task_id
  where sub.student_id = p_student and t.skill_id = p_skill and sub.status = 'evaluated'
    and not exists (select 1 from public.skill_evidence_records r
      where r.student_id = p_student and r.skill_id = p_skill
        and r.evidence_type = 'practical_task' and r.ref_id = sub.id);

  insert into public.skill_evidence_records (student_id, skill_id, evidence_type, ref_id, title,
    method, rubric_version, outcome, result, feedback, evaluator_id, submitted_at, evaluated_at)
  select pr.student_id, p_skill, 'project', pr.id, p.title, pr.method, pr.rubric_version,
    case pr.decision when 'verified' then 'passed' when 'partially_demonstrated' then 'partially_passed'
      when 'rejected' then 'not_passed' else 'insufficient' end,
    jsonb_build_object('decision', pr.decision, 'level', pr.demonstrated_level,
      'criteria_met', pr.criteria_met, 'criteria_missed', pr.criteria_missed),
    pr.feedback, pr.reviewer_id, p.submitted_at, pr.created_at
  from public.project_reviews pr
  join public.projects p on p.id = pr.project_id
  join public.project_skills ps on ps.project_id = pr.project_id and ps.skill_id = p_skill
  where pr.student_id = p_student
    and not exists (select 1 from public.skill_evidence_records r
      where r.student_id = p_student and r.skill_id = p_skill
        and r.evidence_type = 'project' and r.ref_id = pr.id);

  -- Keep the old summary columns in sync for existing screens.
  update public.student_skills
     set evidence_level = case when v_level is null then null
           else least(greatest((v_level - 2)::int, 0), 4)::smallint end,
         state_labels = (
           select array_agg(distinct label order by label) from unnest(
             array['claimed']
             || case when k_level is not null then array['assessed'] else '{}'::text[] end
             || case when v_status = 'verified' then array['evidence_supported'] else '{}'::text[] end
             || case when v_status in ('partially_demonstrated', 'under_review',
                  'further_evidence_required', 'rejected', 'needs_reassessment')
                 then array['insufficient_evidence'] else '{}'::text[] end
           ) label
         ),
         assessed_level = case when k_level is null then assessed_level
           else greatest(least((k_level - 2)::int, 4), 0)::smallint end,
         assessed_at = coalesce(k_at, assessed_at),
         assessed_attempt_id = coalesce(k_attempt, assessed_attempt_id)
   where student_id = p_student and skill_id = p_skill
     and (evidence_level, state_labels, assessed_level, assessed_attempt_id)
         is distinct from (
           case when v_level is null then null else least(greatest((v_level - 2)::int, 0), 4)::smallint end,
           (select array_agg(distinct label order by label) from unnest(
              array['claimed']
              || case when k_level is not null then array['assessed'] else '{}'::text[] end
              || case when v_status = 'verified' then array['evidence_supported'] else '{}'::text[] end
              || case when v_status in ('partially_demonstrated', 'under_review',
                   'further_evidence_required', 'rejected', 'needs_reassessment')
                  then array['insufficient_evidence'] else '{}'::text[] end) label),
           case when k_level is null then assessed_level
             else greatest(least((k_level - 2)::int, 4), 0)::smallint end,
           coalesce(k_attempt, assessed_attempt_id));

  -- Fairness audit (automated decision, evidence-only attributes).
  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, metadata)
  values (p_actor, case when p_actor is null then 'system' else 'admin' end,
    'verification_decision', new_id, v_status, coalesce(p_method, 'deterministic_rubric'),
    v_rule, true,
    array['knowledge_assessment', 'practical_task', 'project_review', 'rubric'],
    jsonb_build_object('student_id', p_student, 'skill_id', p_skill, 'level', v_level));

  -- Mark the goal-gap recommendation complete once verified.
  if v_status = 'verified' then
    update public.learning_recommendations
       set status = 'completed', completed_at = now()
     where student_id = p_student and skill_id = p_skill
       and dedupe_key = 'gap:' || p_skill::text
       and status in ('active', 'in_progress');
  end if;

  perform app.generate_recommendations(p_student);
end;
$$;
revoke all on function app.verify_skill(uuid, uuid, uuid, text) from public;

create function public.recompute_my_skill(p_skill uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_student();
  perform app.verify_skill(app.uid(), p_skill, app.uid(), 'student_refresh');
end;
$$;
revoke all on function public.recompute_my_skill(uuid) from public, anon;
grant execute on function public.recompute_my_skill(uuid) to authenticated;

create function public.refresh_my_recommendations()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_student();
  perform app.generate_recommendations(app.uid());
end;
$$;
revoke all on function public.refresh_my_recommendations() from public, anon;
grant execute on function public.refresh_my_recommendations() to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Practical task evaluation functions
-- ---------------------------------------------------------------------------
create function public.save_practical_evaluation(p_submission uuid, p_evaluator uuid,
  p_method text, p_outcome text, p_score numeric, p_rubric_result jsonb, p_feedback text,
  p_strengths text[] default '{}', p_improvements text[] default '{}',
  p_model jsonb default null, p_rubric_version text default 'v1')
returns void language plpgsql security definer set search_path = '' as $$
declare
  sub public.practical_task_submissions;
  task public.practical_tasks;
  v_actor uuid;
  v_role text;
begin
  -- AI evaluations come from the backend service key; human ones from an admin.
  if p_method = 'ai_rubric' then
    if p_evaluator is not null then
      raise exception 'AI evaluator must be null' using errcode = '22023';
    end if;
    v_role := 'system';
  elsif p_method = 'human_rubric' then
    if not app.is_admin() or p_evaluator is distinct from auth.uid() then
      raise exception 'Administrator access required' using errcode = '42501';
    end if;
    v_role := 'admin';
  else
    raise exception 'Unsupported evaluation method' using errcode = '22023';
  end if;
  if p_outcome not in ('passed', 'partially_passed', 'not_passed', 'needs_more_evidence') then
    raise exception 'Invalid outcome';
  end if;
  if p_score is not null and (p_score < 0 or p_score > 100) then
    raise exception 'Score must be between 0 and 100';
  end if;
  if p_rubric_result is null or jsonb_typeof(p_rubric_result) <> 'array' then
    raise exception 'Rubric result must be an array';
  end if;
  if char_length(coalesce(p_feedback, '')) < 5 then
    raise exception 'Feedback is required';
  end if;

  select * into sub from public.practical_task_submissions where id = p_submission for update;
  if not found then raise exception 'Submission not found' using errcode = '42501'; end if;
  if sub.status not in ('submitted', 'evaluating', 'needs_review') then
    raise exception 'This submission has already been evaluated';
  end if;
  select * into task from public.practical_tasks where id = sub.task_id;

  update public.practical_task_submissions
     set status = 'evaluated', outcome = p_outcome, score = p_score,
         rubric_result = p_rubric_result, feedback = left(p_feedback, 4000),
         strengths = coalesce(p_strengths, '{}'), improvements = coalesce(p_improvements, '{}'),
         evaluation_method = p_method, rubric_version = coalesce(p_rubric_version, task.rubric_version),
         evaluator_id = p_evaluator, evaluated_at = now(), ai_model = p_model
   where id = sub.id;

  v_actor := coalesce(p_evaluator, auth.uid());
  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, metadata)
  values (v_actor, v_role, 'practical_submission', sub.id, p_outcome, p_method,
    coalesce(p_rubric_version, task.rubric_version), true,
    array['task', 'submission', 'rubric', 'expected_outcome'],
    jsonb_build_object('student_id', sub.student_id, 'task_id', sub.task_id, 'score', p_score));

  perform app.write_audit('practical_submission.evaluated', 'practical_task_submissions',
    sub.id::text, null, jsonb_build_object('status', sub.status),
    jsonb_build_object('outcome', p_outcome, 'method', p_method));
end;
$$;
revoke all on function public.save_practical_evaluation(uuid, uuid, text, text, numeric, jsonb, text, text[], text[], jsonb, text)
  from public, anon, authenticated;
grant execute on function public.save_practical_evaluation(uuid, uuid, text, text, numeric, jsonb, text, text[], text[], jsonb, text)
  to service_role;

create function public.admin_evaluate_submission(p_submission uuid, p_outcome text, p_score numeric,
  p_rubric_result jsonb, p_feedback text, p_strengths text[] default '{}',
  p_improvements text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  perform public.save_practical_evaluation(p_submission, auth.uid(), 'human_rubric', p_outcome,
    p_score, p_rubric_result, p_feedback, p_strengths, p_improvements, null, null);
end;
$$;
revoke all on function public.admin_evaluate_submission(uuid, text, numeric, jsonb, text, text[], text[])
  from public, anon;
grant execute on function public.admin_evaluate_submission(uuid, text, numeric, jsonb, text, text[], text[])
  to authenticated;

-- ---------------------------------------------------------------------------
-- 12. Project review
-- ---------------------------------------------------------------------------
create function public.admin_review_project(p_project uuid, p_decision text, p_feedback text,
  p_criteria_met text[] default '{}', p_criteria_missed text[] default '{}',
  p_demonstrated_level smallint default null, p_blinded boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  proj public.projects;
  review_id uuid;
begin
  perform app.require_admin();
  select * into proj from public.projects where id = p_project and status = 'submitted';
  if not found then
    raise exception 'Submitted project not found' using errcode = '42501';
  end if;
  if p_decision not in ('verified', 'partially_demonstrated', 'further_evidence_required', 'rejected') then
    raise exception 'Invalid review decision';
  end if;
  if char_length(coalesce(p_feedback, '')) < 10 then
    raise exception 'Give feedback of at least 10 characters';
  end if;
  if p_decision = 'verified' and (p_demonstrated_level is null or p_demonstrated_level < 3
      or p_demonstrated_level > 7) then
    raise exception 'A verified project needs a demonstrated level between 3 and 7';
  end if;
  insert into public.project_reviews (project_id, student_id, reviewer_id, method, decision,
    demonstrated_level, criteria_met, criteria_missed, feedback, rubric_version, blinded)
  values (proj.id, proj.student_id, auth.uid(), 'human_review', p_decision,
    p_demonstrated_level, to_jsonb(coalesce(p_criteria_met, '{}')),
    to_jsonb(coalesce(p_criteria_missed, '{}')), p_feedback, 'v1', coalesce(p_blinded, true))
  returning id into review_id;

  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, reviewer_override, override_reason)
  values (auth.uid(), 'admin', 'project_review', review_id, p_decision, 'human_review', 'v1',
    coalesce(p_blinded, true),
    array['project_title', 'project_description', 'personal_contribution',
      'repository_url', 'files', 'project_skills', 'rubric'],
    p_demonstrated_level is not null and p_demonstrated_level = 7,
    case when p_demonstrated_level = 7 then 'Expert level approved by human reviewer' end);

  perform app.write_audit('project.reviewed', 'project_reviews', review_id::text, null, null,
    jsonb_build_object('project_id', proj.id, 'decision', p_decision,
      'level', p_demonstrated_level, 'blinded', coalesce(p_blinded, true)));
  return review_id;
end;
$$;
revoke all on function public.admin_review_project(uuid, text, text, text[], text[], smallint, boolean)
  from public, anon;
grant execute on function public.admin_review_project(uuid, text, text, text[], text[], smallint, boolean)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 13. Appeals and recommendation status
-- ---------------------------------------------------------------------------
create function public.submit_verification_appeal(p_decision uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.verification_decisions;
  new_id uuid;
begin
  perform app.require_student();
  select * into d from public.verification_decisions
   where id = p_decision and student_id = app.uid();
  if not found then raise exception 'Decision not found' using errcode = '42501'; end if;
  if char_length(coalesce(trim(p_reason), '')) < 10 then
    raise exception 'Explain your appeal in at least 10 characters';
  end if;
  if exists (select 1 from public.verification_appeals where decision_id = d.id and status = 'open') then
    raise exception 'An appeal for this decision is already open';
  end if;
  insert into public.verification_appeals (decision_id, student_id, reason)
  values (d.id, app.uid(), trim(p_reason)) returning id into new_id;
  perform app.write_audit('verification.appeal_submitted', 'verification_appeals',
    new_id::text, null, null, jsonb_build_object('decision_id', d.id));
  return new_id;
end;
$$;
revoke all on function public.submit_verification_appeal(uuid, text) from public, anon;
grant execute on function public.submit_verification_appeal(uuid, text) to authenticated;

create function public.resolve_verification_appeal(p_appeal uuid, p_status text, p_resolution text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.verification_appeals;
begin
  perform app.require_admin();
  if p_status not in ('accepted', 'rejected') then
    raise exception 'Choose accepted or rejected';
  end if;
  if char_length(coalesce(trim(p_resolution), '')) < 5 then
    raise exception 'Give a resolution note';
  end if;
  select * into a from public.verification_appeals where id = p_appeal for update;
  if not found then raise exception 'Appeal not found'; end if;
  if a.status <> 'open' then raise exception 'This appeal is already resolved'; end if;
  update public.verification_appeals
     set status = p_status, resolution = trim(p_resolution), reviewed_by = auth.uid(), resolved_at = now()
   where id = a.id;
  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, reviewer_override, override_reason)
  values (auth.uid(), 'admin', 'verification_appeal', a.id, p_status, 'human_review', 'v1',
    true, array['appeal_reason', 'evidence_history'], true, trim(p_resolution));
  perform app.write_audit('verification.appeal_resolved', 'verification_appeals', a.id::text,
    null, jsonb_build_object('status', a.status), jsonb_build_object('status', p_status));
end;
$$;
revoke all on function public.resolve_verification_appeal(uuid, text, text) from public, anon;
grant execute on function public.resolve_verification_appeal(uuid, text, text) to authenticated;

create function public.set_recommendation_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_student();
  if p_status not in ('active', 'in_progress', 'completed', 'dismissed') then
    raise exception 'Invalid status';
  end if;
  update public.learning_recommendations
     set status = p_status,
         completed_at = case when p_status = 'completed' then now() else null end
   where id = p_id and student_id = app.uid();
  if not found then raise exception 'Recommendation not found' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.set_recommendation_status(uuid, text) from public, anon;
grant execute on function public.set_recommendation_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 14. Student evidence portfolio and job readiness
-- ---------------------------------------------------------------------------
create function public.student_evidence_portfolio(p_job uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  result jsonb;
begin
  perform app.require_student();
  result := jsonb_build_object(
    'claimed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'skill_id', ss.skill_id, 'name', s.name, 'category', s.category,
        'claimed_level', ss.claimed_level, 'years_experience', ss.years_experience,
        'experience_note', ss.experience_note, 'claimed_at', ss.claimed_at,
        'label', 'SELF-DECLARED',
        'decision', (select jsonb_build_object('status', d.status, 'level', d.level,
            'created_at', d.created_at)
          from public.verification_decisions d
          where d.student_id = ss.student_id and d.skill_id = ss.skill_id
          order by d.created_at desc limit 1))
      ) from public.student_skills ss join public.skills s on s.id = ss.skill_id
      where ss.student_id = me), '[]'::jsonb),
    'verified', coalesce((
      select jsonb_agg(jsonb_build_object(
        'decision_id', d.id, 'skill_id', d.skill_id, 'name', s.name, 'category', s.category,
        'status', d.status, 'level', d.level, 'evidence_type', d.evidence_type,
        'title', d.title, 'explanation', d.explanation,
        'criteria_met', d.criteria_met, 'criteria_missed', d.criteria_missed,
        'limitations', d.limitations, 'method', d.method, 'rubric_version', d.rubric_version,
        'evidence_refs', d.evidence_refs, 'created_at', d.created_at,
        'rubric', s.rubric, 'assessment_criteria', s.assessment_criteria,
        'related', coalesce((select jsonb_agg(r.name order by r.name)
          from public.skill_related sr join public.skills r on r.id = sr.related_skill_id
          where sr.skill_id = s.id), '[]'::jsonb),
        'appeal', (select jsonb_build_object('id', a.id, 'status', a.status,
            'resolution', a.resolution)
          from public.verification_appeals a where a.decision_id = d.id
          order by a.created_at desc limit 1)
      )) from (
        select distinct on (skill_id) * from public.verification_decisions
         where student_id = me order by skill_id, created_at desc, id desc
      ) d join public.skills s on s.id = d.skill_id), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'skill_id', d.skill_id, 'name', s.name, 'status', d.status,
        'level', d.level, 'explanation', d.explanation,
        'criteria_met', d.criteria_met, 'criteria_missed', d.criteria_missed,
        'method', d.method, 'previous_decision_id', d.previous_decision_id,
        'created_at', d.created_at) order by d.created_at desc)
      from public.verification_decisions d join public.skills s on s.id = d.skill_id
      where d.student_id = me), '[]'::jsonb),
    'evidence', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'skill_id', r.skill_id, 'skill', s.name,
        'evidence_type', r.evidence_type, 'ref_id', r.ref_id, 'title', r.title,
        'method', r.method, 'rubric_version', r.rubric_version, 'outcome', r.outcome,
        'score', r.score, 'result', r.result, 'feedback', r.feedback,
        'submitted_at', r.submitted_at, 'evaluated_at', r.evaluated_at,
        'created_at', r.created_at) order by r.created_at desc)
      from public.skill_evidence_records r join public.skills s on s.id = r.skill_id
      where r.student_id = me), '[]'::jsonb),
    'appeals', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'decision_id', a.decision_id,
        'reason', a.reason, 'status', a.status, 'resolution', a.resolution,
        'created_at', a.created_at, 'resolved_at', a.resolved_at) order by a.created_at desc)
      from public.verification_appeals a where a.student_id = me), '[]'::jsonb),
    'practical', coalesce((
      select jsonb_agg(jsonb_build_object(
        'submission_id', sub.id, 'task_id', t.id, 'task_title', t.title,
        'skill_id', t.skill_id, 'skill', s.name, 'task_type', t.task_type,
        'status', sub.status, 'outcome', sub.outcome, 'score', sub.score,
        'rubric_result', sub.rubric_result, 'feedback', sub.feedback,
        'strengths', sub.strengths, 'improvements', sub.improvements,
        'evaluation_method', sub.evaluation_method, 'submitted_at', sub.created_at,
        'evaluated_at', sub.evaluated_at, 'target_level', t.target_level,
        'submission_url', sub.submission_url)
        order by sub.created_at desc)
      from public.practical_task_submissions sub
      join public.practical_tasks t on t.id = sub.task_id
      join public.skills s on s.id = t.skill_id
      where sub.student_id = me), '[]'::jsonb),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'project_id', p.id, 'title', p.title, 'project_type', p.project_type,
        'status', p.status, 'submitted_at', p.submitted_at,
        'skills', coalesce((select jsonb_agg(jsonb_build_object('id', sk.id, 'name', sk.name))
          from public.project_skills ps join public.skills sk on sk.id = ps.skill_id
          where ps.project_id = p.id), '[]'::jsonb),
        'latest_review', (select jsonb_build_object('id', pr.id, 'decision', pr.decision,
            'demonstrated_level', pr.demonstrated_level, 'feedback', pr.feedback,
            'criteria_met', pr.criteria_met, 'criteria_missed', pr.criteria_missed,
            'method', pr.method, 'rubric_version', pr.rubric_version,
            'created_at', pr.created_at)
          from public.project_reviews pr where pr.project_id = p.id
          order by pr.created_at desc limit 1),
        'review_count', (select count(*) from public.project_reviews pr where pr.project_id = p.id),
        'analysis_status', p.analysis_status
      ) order by p.updated_at desc)
      from public.projects p where p.student_id = me), '[]'::jsonb),
    'recommendations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'skill_id', r.skill_id, 'skill', s.name,
        'weakness', r.weakness, 'why_it_matters', r.why_it_matters,
        'recommended_topic', r.recommended_topic,
        'material_id', r.material_id,
        'material_title', (select m.title from public.study_materials m where m.id = r.material_id),
        'practical_task_id', r.practical_task_id,
        'practical_task_title', (select t.title from public.practical_tasks t where t.id = r.practical_task_id),
        'expected_outcome', r.expected_outcome,
        'suggested_reassessment', r.suggested_reassessment,
        'status', r.status, 'created_at', r.created_at, 'completed_at', r.completed_at)
        order by case r.status when 'active' then 0 when 'in_progress' then 1 else 2 end,
                 r.created_at desc)
      from public.learning_recommendations r join public.skills s on s.id = r.skill_id
      where r.student_id = me), '[]'::jsonb),
    'goal_skills', coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', g.skill_id, 'name', s.name,
        'rubric', s.rubric, 'assessment_criteria', s.assessment_criteria))
      from public.student_goal_skills g join public.skills s on s.id = g.skill_id
      where g.student_id = me), '[]'::jsonb)
  );

  if p_job is not null then
    result := result || jsonb_build_object('readiness', (
      select jsonb_build_object(
        'job_id', j.id, 'title', j.title,
        'requirements', coalesce(req.rows, '[]'::jsonb),
        'required', coalesce(req.required, 0),
        'met', coalesce(req.met, 0),
        'unassessed', coalesce(req.unassessed, 0),
        'job_ready', coalesce(req.required, 0) > 0 and coalesce(req.unassessed, 0) = 0
          and coalesce(req.met, 0) = coalesce(req.required, 0),
        'note', 'A job is shown as ready only when every essential skill has verified evidence that meets the required level.'
      )
      from public.jobs j
      left join lateral (
        select jsonb_agg(x.row) as rows,
               count(*) filter (where x.requirement = 'required') as required,
               count(*) filter (where x.requirement = 'required' and x.status = 'met') as met,
               count(*) filter (where x.requirement = 'required' and x.actual is null) as unassessed
        from (
          select js.requirement, s.name, (js.min_level + 2) as target,
            d.level as actual, d.status as verification_status,
            case when d.status = 'verified' and d.level >= js.min_level + 2 then 'met'
                 when d.level is not null and d.level < js.min_level + 2 then 'below_required'
                 else 'insufficient_evidence' end as status,
            case when d.status = 'verified' and d.level >= js.min_level + 2 then 'No action needed.'
                 when d.level is not null then format('Reach level %s in %s; current verified level is %s.',
                    js.min_level + 2, s.name, d.level)
                 else format('Add verified evidence for %s at level %s.', s.name, js.min_level + 2) end as next_action,
            jsonb_build_object('skill_id', s.id, 'name', s.name, 'requirement', js.requirement,
              'required_level', js.min_level + 2, 'actual_level', d.level,
              'verification_status', d.status, 'status', case when d.status = 'verified'
                and d.level >= js.min_level + 2 then 'met'
                when d.level is not null and d.level < js.min_level + 2 then 'below_required'
                else 'insufficient_evidence' end,
              'next_action', case when d.status = 'verified' and d.level >= js.min_level + 2 then 'No action needed.'
                when d.level is not null then format('Reach level %s in %s; current verified level is %s.',
                   js.min_level + 2, s.name, d.level)
                else format('Add verified evidence for %s at level %s.', s.name, js.min_level + 2) end) as row,
            d.level
          from public.job_skills js
          join public.skills s on s.id = js.skill_id
          left join lateral (
            select dd.status, dd.level from public.verification_decisions dd
             where dd.student_id = me and dd.skill_id = js.skill_id
             order by dd.created_at desc limit 1
          ) d on true
          where js.job_id = j.id
        ) x
      ) req on true
      where j.id = p_job and j.status = 'confirmed' and j.data_origin = 'live'
        and (j.closes_at is null or j.closes_at >= current_date)
    ));
  end if;
  return result;
end;
$$;
revoke all on function public.student_evidence_portfolio(uuid) from public, anon;
grant execute on function public.student_evidence_portfolio(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 15. Employer (recruiter) candidate access
-- ---------------------------------------------------------------------------
create function public.recruiter_candidates()
returns table (
  application_id uuid, job_id uuid, job_title text, stage public.application_stage,
  applied_at timestamptz, student_id uuid, display_name text,
  claimed_count int, verified_count int, practical_passed int, projects_reviewed int
)
language plpgsql stable security definer set search_path = '' as $$
declare
  cid uuid := app.recruiter_company();
begin
  if cid is null then
    raise exception 'Recruiter access required' using errcode = '42501';
  end if;
  return query
  select a.id, j.id, j.title, a.stage, a.submitted_at, a.student_id,
    coalesce(u.display_name, 'Student'),
    (select count(*)::int from public.student_skills ss where ss.student_id = a.student_id),
    (select count(*)::int from (
        select distinct on (d.skill_id) d.skill_id, d.status from public.verification_decisions d
         where d.student_id = a.student_id order by d.skill_id, d.created_at desc) v
      where v.status = 'verified'),
    (select count(*)::int from public.practical_task_submissions ps
      where ps.student_id = a.student_id and ps.status = 'evaluated' and ps.outcome = 'passed'),
    (select count(*)::int from public.project_reviews pr
      where pr.student_id = a.student_id)
  from public.job_applications a
  join public.jobs j on j.id = a.job_id
  join public.users u on u.id = a.student_id
  where j.company_id = cid and u.data_origin = 'live'
  order by a.submitted_at desc;
end;
$$;
revoke all on function public.recruiter_candidates() from public, anon;
grant execute on function public.recruiter_candidates() to authenticated;

create function public.recruiter_candidate_evidence(p_student uuid,
  p_job uuid default null, p_application uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  cid uuid := app.recruiter_company();
  result jsonb;
begin
  if cid is null or not app.recruiter_can_view(p_student) then
    raise exception 'Recruiter access required for this candidate' using errcode = '42501';
  end if;
  if p_job is not null and not exists (
    select 1 from public.job_applications a join public.jobs j on j.id = a.job_id
     where a.student_id = p_student and a.job_id = p_job and j.company_id = cid
  ) then
    raise exception 'This candidate did not apply to that job' using errcode = '42501';
  end if;

  result := jsonb_build_object(
    'student', (
      select jsonb_build_object('id', u.id, 'display_name', coalesce(u.display_name, 'Student'))
      from public.users u where u.id = p_student
    ),
    'profile', (
      select jsonb_build_object('education', sp.education, 'course', sp.course,
        'specialisation', sp.specialisation, 'graduation_year', sp.graduation_year,
        'experience', sp.experience, 'about', sp.about, 'location', sp.location,
        'github_url', sp.github_url, 'portfolio_url', sp.portfolio_url,
        'target_role', sp.target_role, 'preferred_languages', sp.preferred_language)
      from public.student_profiles sp where sp.user_id = p_student
    ),
    'claimed', coalesce((
      select jsonb_agg(jsonb_build_object('skill_id', ss.skill_id, 'name', s.name,
        'category', s.category, 'claimed_level', ss.claimed_level,
        'years_experience', ss.years_experience, 'experience_note', ss.experience_note,
        'claimed_at', ss.claimed_at, 'label', 'SELF-DECLARED'))
      from public.student_skills ss join public.skills s on s.id = ss.skill_id
      where ss.student_id = p_student), '[]'::jsonb),
    'verified', coalesce((
      select jsonb_agg(jsonb_build_object(
        'decision_id', d.id, 'skill_id', d.skill_id, 'name', s.name, 'category', s.category,
        'status', d.status, 'level', d.level, 'evidence_type', d.evidence_type,
        'title', d.title, 'explanation', d.explanation,
        'criteria_met', d.criteria_met, 'criteria_missed', d.criteria_missed,
        'limitations', d.limitations, 'method', d.method, 'rubric_version', d.rubric_version,
        'evidence_refs', d.evidence_refs, 'created_at', d.created_at,
        'rubric', s.rubric,
        'evidence_history', coalesce((select jsonb_agg(jsonb_build_object(
            'id', r.id, 'evidence_type', r.evidence_type, 'title', r.title,
            'method', r.method, 'outcome', r.outcome, 'score', r.score,
            'result', r.result, 'feedback', r.feedback,
            'submitted_at', r.submitted_at, 'evaluated_at', r.evaluated_at)
            order by r.created_at desc)
          from public.skill_evidence_records r
          where r.student_id = p_student and r.skill_id = d.skill_id), '[]'::jsonb)
      ) order by (d.status = 'verified') desc, d.level desc nulls last, s.name)
      from (
        select distinct on (skill_id) * from public.verification_decisions
         where student_id = p_student order by skill_id, created_at desc, id desc
      ) d join public.skills s on s.id = d.skill_id), '[]'::jsonb),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'project_type', p.project_type,
        'problem', p.problem, 'personal_contribution', p.personal_contribution,
        'repository_url', p.repository_url, 'live_url', p.live_url,
        'documentation_url', p.documentation_url, 'video_url', p.video_url,
        'technologies', p.technologies, 'submitted_at', p.submitted_at,
        'skills', coalesce((select jsonb_agg(jsonb_build_object('id', sk.id, 'name', sk.name))
          from public.project_skills ps join public.skills sk on sk.id = ps.skill_id
          where ps.project_id = p.id), '[]'::jsonb),
        'files', coalesce((select jsonb_agg(jsonb_build_object('name', f.file_name,
            'bytes', f.bytes, 'is_contribution', f.is_contribution))
          from public.project_files f where f.project_id = p.id), '[]'::jsonb),
        'analysis', (select jsonb_build_object('summary', pa.summary,
            'limitations', pa.limitations, 'created_at', pa.created_at)
          from public.project_analyses pa where pa.project_id = p.id),
        'latest_review', (select jsonb_build_object('decision', pr.decision,
            'demonstrated_level', pr.demonstrated_level, 'feedback', pr.feedback,
            'criteria_met', pr.criteria_met, 'criteria_missed', pr.criteria_missed,
            'method', pr.method, 'created_at', pr.created_at)
          from public.project_reviews pr where pr.project_id = p.id
          order by pr.created_at desc limit 1)
      ) order by p.submitted_at desc nulls last)
      from public.projects p
      where p.student_id = p_student and p.status = 'submitted'), '[]'::jsonb),
    'practical', coalesce((
      select jsonb_agg(jsonb_build_object(
        'submission_id', sub.id, 'task_id', t.id, 'task_title', t.title,
        'skill_id', t.skill_id, 'skill', s.name, 'task_type', t.task_type,
        'requirements', t.requirements, 'status', sub.status, 'outcome', sub.outcome,
        'score', sub.score, 'rubric_result', sub.rubric_result, 'feedback', sub.feedback,
        'strengths', sub.strengths, 'improvements', sub.improvements,
        'evaluation_method', sub.evaluation_method, 'submission_url', sub.submission_url,
        'submitted_at', sub.created_at, 'evaluated_at', sub.evaluated_at)
        order by sub.created_at desc)
      from public.practical_task_submissions sub
      join public.practical_tasks t on t.id = sub.task_id
      join public.skills s on s.id = t.skill_id
      where sub.student_id = p_student), '[]'::jsonb),
    'assessments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'attempt_id', a.id, 'title', a.title, 'submitted_at', a.submitted_at,
        'mode', a.mode, 'score', a.score, 'max_score', a.max_score,
        'result', jsonb_build_object('total', a.result -> 'total',
          'skills', a.result -> 'skills'))
        order by a.submitted_at desc)
      from public.assessment_attempts a
      where a.student_id = p_student and a.mode = 'graded' and a.status = 'submitted'
        and app.sourced_items(a.item_set)), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', cr.id, 'job_id', cr.job_id,
        'decision', cr.decision, 'feedback', cr.feedback, 'strengths', cr.strengths,
        'concerns', cr.concerns, 'created_at', cr.created_at) order by cr.created_at desc)
      from public.candidate_reviews cr
      where cr.student_id = p_student and cr.company_id = cid), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', er.id, 'job_id', er.job_id,
        'skill_id', er.skill_id, 'kind', er.kind, 'message', er.message,
        'ref_id', er.ref_id, 'status', er.status, 'response_note', er.response_note,
        'created_at', er.created_at, 'responded_at', er.responded_at)
        order by er.created_at desc)
      from public.evidence_requests er
      where er.student_id = p_student and er.company_id = cid), '[]'::jsonb),
    'applications', coalesce((
      select jsonb_agg(jsonb_build_object('application_id', a.id, 'job_id', a.job_id,
        'job_title', j.title, 'stage', a.stage, 'submitted_at', a.submitted_at,
        'cover_note', a.cover_note)
        order by a.submitted_at desc)
      from public.job_applications a join public.jobs j on j.id = a.job_id
      where a.student_id = p_student and j.company_id = cid), '[]'::jsonb)
  );

  if p_job is not null then
    result := result || jsonb_build_object('job', (
      select jsonb_build_object('id', j.id, 'title', j.title, 'requirements', coalesce((
        select jsonb_agg(jsonb_build_object(
          'skill_id', js.skill_id, 'name', s.name, 'requirement', js.requirement,
          'required_level', js.min_level + 2, 'actual_level', d.level,
          'verification_status', d.status,
          'status', case when d.status = 'verified' and d.level >= js.min_level + 2 then 'met'
            when d.level is not null and d.level < js.min_level + 2 then 'below_required'
            else 'insufficient_evidence' end,
          'candidate_evidence', case when d.status = 'verified' then d.explanation else null end)
          order by case js.requirement when 'required' then 0 else 1 end, s.name)
        from public.job_skills js join public.skills s on s.id = js.skill_id
        left join lateral (
          select dd.status, dd.level, dd.explanation from public.verification_decisions dd
           where dd.student_id = p_student and dd.skill_id = js.skill_id
           order by dd.created_at desc limit 1) d on true
        where js.job_id = j.id), '[]'::jsonb))
      from public.jobs j where j.id = p_job and j.company_id = cid
    ));
  end if;
  return result;
end;
$$;
revoke all on function public.recruiter_candidate_evidence(uuid, uuid, uuid) from public, anon;
grant execute on function public.recruiter_candidate_evidence(uuid, uuid, uuid) to authenticated;

create function public.recruiter_compare_candidates(p_students uuid[], p_job uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := app.recruiter_company();
  rows jsonb := '[]'::jsonb;
  r record;
  req_total int;
  req_met int;
  req_insufficient int;
  practical_passed int;
  practical_total int;
  projects_verified int;
  assessments_total int;
  evidence_types int;
  verified_total int;
  explanation text;
begin
  if cid is null then
    raise exception 'Recruiter access required' using errcode = '42501';
  end if;
  if p_job is null or not exists (select 1 from public.jobs j where j.id = p_job and j.company_id = cid) then
    raise exception 'Choose a job from your company' using errcode = '42501';
  end if;
  for r in
    select s.id from unnest(coalesce(p_students, '{}'::uuid[])) s(id)
     where app.recruiter_can_view(s.id)
       and exists (select 1 from public.job_applications a
                    where a.student_id = s.id and a.job_id = p_job)
     order by s.id
  loop
    select count(*) filter (where js.requirement = 'required'),
           count(*) filter (where js.requirement = 'required' and d.status = 'verified'
             and d.level >= js.min_level + 2),
           count(*) filter (where js.requirement = 'required' and (d.level is null or d.status is distinct from 'verified'))
      into req_total, req_met, req_insufficient
      from public.job_skills js
      left join lateral (
        select dd.status, dd.level from public.verification_decisions dd
         where dd.student_id = r.id and dd.skill_id = js.skill_id
         order by dd.created_at desc limit 1) d on true
      where js.job_id = p_job;

    select count(*) filter (where outcome = 'passed'), count(*)
      into practical_passed, practical_total
      from public.practical_task_submissions
      where student_id = r.id and status = 'evaluated';

    select count(*) into projects_verified from public.project_reviews pr
      where pr.student_id = r.id and pr.decision in ('verified', 'partially_demonstrated');

    select count(*) into assessments_total from public.assessment_attempts a
      where a.student_id = r.id and a.mode = 'graded' and a.status = 'submitted'
        and app.sourced_items(a.item_set);

    select count(distinct evidence_type) into evidence_types
      from public.skill_evidence_records where student_id = r.id;

    select count(*) into verified_total from (
      select distinct on (skill_id) status from public.verification_decisions
       where student_id = r.id order by skill_id, created_at desc) d
      where d.status = 'verified';

    explanation := format('%s of %s required skills verified at the required level. %s passed practical task(s) of %s evaluated. %s reviewed project result(s). %s graded assessment(s) completed.',
      coalesce(req_met, 0), coalesce(req_total, 0), coalesce(practical_passed, 0),
      coalesce(practical_total, 0), coalesce(projects_verified, 0), coalesce(assessments_total, 0));

    rows := rows || jsonb_build_array(jsonb_build_object(
      'student_id', r.id,
      'display_name', (select coalesce(display_name, 'Student') from public.users where id = r.id),
      'required_total', coalesce(req_total, 0),
      'required_met', coalesce(req_met, 0),
      'required_insufficient', coalesce(req_insufficient, 0),
      'practical_passed', coalesce(practical_passed, 0),
      'practical_evaluated', coalesce(practical_total, 0),
      'projects_reviewed', coalesce(projects_verified, 0),
      'assessments_completed', coalesce(assessments_total, 0),
      'evidence_types', coalesce(evidence_types, 0),
      'verified_skills', coalesce(verified_total, 0),
      'explanation', explanation
    ));
  end loop;

  -- Rank only by job-relevant evidence measures, in a fixed and explainable order.
  select coalesce(jsonb_agg(jsonb_build_object(
      'rank', x.rn, 'student_id', x.student_id, 'display_name', x.display_name,
      'required_total', x.required_total, 'required_met', x.required_met,
      'required_insufficient', x.required_insufficient,
      'practical_passed', x.practical_passed, 'practical_evaluated', x.practical_evaluated,
      'projects_reviewed', x.projects_reviewed, 'assessments_completed', x.assessments_completed,
      'evidence_types', x.evidence_types, 'verified_skills', x.verified_skills,
      'explanation', x.explanation) order by x.rn), '[]'::jsonb)
    into rows
    from (
      select e.*, row_number() over (
        order by (e.required_met::numeric / greatest(e.required_total, 1)) desc,
                 e.required_met desc, e.practical_passed desc, e.projects_reviewed desc,
                 e.assessments_completed desc, e.verified_skills desc, e.student_id) as rn
      from jsonb_to_recordset(rows) as e(student_id uuid, display_name text,
        required_total int, required_met int, required_insufficient int,
        practical_passed int, practical_evaluated int, projects_reviewed int,
        assessments_completed int, evidence_types int, verified_skills int, explanation text)
    ) x;

  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, metadata)
  values (auth.uid(), 'recruiter', 'candidate_comparison', p_job, 'ranked',
    'deterministic_rubric', 'v1', true,
    array['job_required_skills', 'verified_skill_levels', 'practical_passed',
      'projects_reviewed', 'assessments_completed'],
    jsonb_build_object('students', to_jsonb(coalesce(p_students, '{}'::uuid[])),
      'excluded', to_jsonb(array['college', 'gender', 'caste', 'religion',
        'family_background', 'photograph'])));

  return jsonb_build_object('job_id', p_job, 'candidates', rows,
    'ranking_rule', 'Required-skill coverage, then required skills met, practical tasks passed, reviewed projects, assessments completed. No personal attributes are used.');
end;
$$;
revoke all on function public.recruiter_compare_candidates(uuid[], uuid) from public, anon;
grant execute on function public.recruiter_compare_candidates(uuid[], uuid) to authenticated;

create function public.record_candidate_review(p_student uuid, p_job uuid, p_decision text,
  p_feedback text, p_strengths text[] default '{}', p_concerns text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := app.recruiter_company();
  app_id uuid;
  new_id uuid;
begin
  if cid is null or not app.recruiter_can_view(p_student) then
    raise exception 'Recruiter access required for this candidate' using errcode = '42501';
  end if;
  select a.id into app_id from public.job_applications a
   join public.jobs j on j.id = a.job_id
   where a.student_id = p_student and a.job_id = p_job and j.company_id = cid;
  if app_id is null then
    raise exception 'This candidate did not apply to that job' using errcode = '42501';
  end if;
  if p_decision not in ('none', 'shortlisted', 'interview', 'hold', 'not_selected', 'hired') then
    raise exception 'Invalid decision';
  end if;
  insert into public.candidate_reviews (company_id, recruiter_id, student_id, job_id,
    application_id, decision, feedback, strengths, concerns)
  values (cid, auth.uid(), p_student, p_job, app_id, p_decision,
    nullif(left(coalesce(p_feedback, ''), 4000), ''), coalesce(p_strengths, '{}'),
    coalesce(p_concerns, '{}'))
  returning id into new_id;
  if p_decision in ('shortlisted', 'interview', 'not_selected', 'hired')
     and exists (select 1 from public.job_applications where id = app_id and stage <> 'withdrawn') then
    update public.job_applications
       set stage = case p_decision
             when 'shortlisted' then 'shortlisted'::public.application_stage
             when 'interview' then 'interview'::public.application_stage
             when 'not_selected' then 'not_selected'::public.application_stage
             when 'hired' then 'interview'::public.application_stage
           end,
           stage_reason = left(coalesce(nullif(trim(p_feedback), ''), 'Employer decision'), 500)
     where id = app_id;
  end if;
  insert into public.fairness_audit_events (actor_id, actor_role, entity_type, entity_id,
    decision, method, rubric_version, blinded, attributes_used, metadata)
  values (auth.uid(), 'recruiter', 'candidate_review', new_id, p_decision, 'human_review',
    'v1', true,
    array['job_required_skills', 'verified_skill_evidence', 'practical_results',
      'project_reviews'],
    jsonb_build_object('student_id', p_student, 'job_id', p_job));
  perform app.write_audit('candidate.reviewed', 'candidate_reviews', new_id::text, null, null,
    jsonb_build_object('student_id', p_student, 'job_id', p_job, 'decision', p_decision));
  return new_id;
end;
$$;
revoke all on function public.record_candidate_review(uuid, uuid, text, text, text[], text[])
  from public, anon;
grant execute on function public.record_candidate_review(uuid, uuid, text, text, text[], text[])
  to authenticated;

create function public.request_candidate_evidence(p_student uuid, p_job uuid, p_skill uuid,
  p_kind text, p_message text, p_ref uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid := app.recruiter_company();
  app_id uuid;
  new_id uuid;
begin
  if cid is null or not app.recruiter_can_view(p_student) then
    raise exception 'Recruiter access required for this candidate' using errcode = '42501';
  end if;
  select a.id into app_id from public.job_applications a
   join public.jobs j on j.id = a.job_id
   where a.student_id = p_student and a.job_id = p_job and j.company_id = cid;
  if app_id is null then
    raise exception 'This candidate did not apply to that job' using errcode = '42501';
  end if;
  if p_kind not in ('evidence', 'practical_task', 'assessment') then
    raise exception 'Invalid request type';
  end if;
  if char_length(coalesce(trim(p_message), '')) < 5 then
    raise exception 'Write a message for the candidate';
  end if;
  if p_kind = 'practical_task' and not exists (
    select 1 from public.practical_tasks where id = p_ref and status = 'published') then
    raise exception 'Choose a published practical task';
  end if;
  if p_kind = 'assessment' and not exists (
    select 1 from public.assessments where id = p_ref and status = 'approved') then
    raise exception 'Choose an approved assessment';
  end if;
  insert into public.evidence_requests (company_id, recruiter_id, student_id, job_id,
    application_id, skill_id, kind, message, ref_id)
  values (cid, auth.uid(), p_student, p_job, app_id, p_skill, p_kind, trim(p_message), p_ref)
  returning id into new_id;
  perform app.write_audit('candidate.evidence_requested', 'evidence_requests', new_id::text,
    null, null, jsonb_build_object('student_id', p_student, 'job_id', p_job, 'kind', p_kind));
  return new_id;
end;
$$;
revoke all on function public.request_candidate_evidence(uuid, uuid, uuid, text, text, uuid)
  from public, anon;
grant execute on function public.request_candidate_evidence(uuid, uuid, uuid, text, text, uuid)
  to authenticated;

create function public.respond_evidence_request(p_request uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.evidence_requests;
begin
  perform app.require_student();
  select * into r from public.evidence_requests
   where id = p_request and student_id = app.uid() for update;
  if not found then raise exception 'Request not found' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'This request is already answered or closed'; end if;
  update public.evidence_requests
     set status = 'submitted', response_note = left(coalesce(p_note, ''), 1500), responded_at = now()
   where id = r.id;
end;
$$;
revoke all on function public.respond_evidence_request(uuid, text) from public, anon;
grant execute on function public.respond_evidence_request(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 16. Triggers that recalculate verification and recommendations
-- ---------------------------------------------------------------------------
create function app.on_practical_submitted()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_skill uuid;
begin
  select skill_id into v_skill from public.practical_tasks where id = new.task_id;
  if v_skill is not null then
    perform app.verify_skill(new.student_id, v_skill, null, 'practical_submission');
  end if;
  return null;
end;
$$;
revoke all on function app.on_practical_submitted() from public;
create trigger practical_submissions_submitted
  after insert on public.practical_task_submissions
  for each row execute function app.on_practical_submitted();

create function app.on_project_submitted_verify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_skill uuid;
begin
  for v_skill in select skill_id from public.project_skills where project_id = new.id loop
    perform app.verify_skill(new.student_id, v_skill, null, 'project_submission');
  end loop;
  return null;
end;
$$;
revoke all on function app.on_project_submitted_verify() from public;
create trigger projects_submitted_verify
  after update of status on public.projects
  for each row when (new.status = 'submitted' and old.status = 'draft')
  execute function app.on_project_submitted_verify();

create function app.on_practical_evaluated()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_skill uuid;
begin
  if new.status = 'evaluated' and new.outcome is not null then
    select skill_id into v_skill from public.practical_tasks where id = new.task_id;
    if v_skill is not null then
      perform app.verify_skill(new.student_id, v_skill, new.evaluator_id,
        coalesce(new.evaluation_method, 'human_rubric'));
    end if;
  end if;
  return null;
end;
$$;
revoke all on function app.on_practical_evaluated() from public;
create trigger practical_submissions_verify
  after update of status on public.practical_task_submissions
  for each row execute function app.on_practical_evaluated();

create function app.on_project_reviewed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_skill uuid;
begin
  for v_skill in select skill_id from public.project_skills where project_id = new.project_id loop
    perform app.verify_skill(new.student_id, v_skill, new.reviewer_id, new.method);
  end loop;
  return null;
end;
$$;
revoke all on function app.on_project_reviewed() from public;
create trigger project_reviews_verify
  after insert on public.project_reviews
  for each row execute function app.on_project_reviewed();

create function app.on_assessment_submitted_verify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_skill uuid;
begin
  if new.mode = 'graded' and new.status = 'submitted' and old.status is distinct from 'submitted' then
    for v_skill in
      select (g ->> 'skill_id')::uuid from jsonb_array_elements(coalesce(new.result -> 'skills', '[]'::jsonb)) g
       where g ->> 'skill_id' is not null
    loop
      perform app.verify_skill(new.student_id, v_skill, null, 'graded_exam');
    end loop;
    perform app.generate_recommendations(new.student_id);
  end if;
  return null;
end;
$$;
revoke all on function app.on_assessment_submitted_verify() from public;
create trigger assessment_attempts_verify
  after update of status on public.assessment_attempts
  for each row execute function app.on_assessment_submitted_verify();

-- Backfill decisions for existing claims so the new screens start from real data.
do $$
declare
  r record;
begin
  for r in select student_id, skill_id from public.student_skills loop
    perform app.verify_skill(r.student_id, r.skill_id, null, 'backfill');
  end loop;
end $$;

-- Helpful grants for the worker/backend service role on new tables.
grant select on public.practical_tasks, public.practical_task_submissions,
  public.verification_decisions, public.skill_evidence_records,
  public.project_reviews, public.learning_recommendations,
  public.study_materials, public.material_extractions
  to service_role;
