-- HI Skill · migration 4 · server-built application snapshot and applicant reads
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_core_slice.sql.

-- What a recruiter sees is built here from the student's real records at the
-- moment they apply. The client may only choose which submitted projects to
-- include ({"project_ids": [...]}); anything else it sends is discarded, so
-- nobody can forge skill labels or projects in an application.
create function app.build_application_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  picked uuid[];
begin
  select coalesce(array_agg(value::uuid), '{}')
    into picked
    from jsonb_array_elements_text(
      case when jsonb_typeof(new.shared -> 'project_ids') = 'array'
           then new.shared -> 'project_ids' else '[]'::jsonb end);

  new.shared := jsonb_build_object(
    'captured_at', now(),
    'name', (select u.display_name from public.users u where u.id = new.student_id),
    'email', (select a.email from auth.users a where a.id = new.student_id),
    'profile', (
      select jsonb_build_object(
        'education', p.education, 'location', p.location,
        'target_role', p.target_role, 'about', p.about,
        'preferred_language', p.preferred_language)
      from public.student_profiles p where p.user_id = new.student_id),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', s.name, 'category', s.category,
               'claimed_level', ss.claimed_level, 'labels', ss.state_labels)
             order by s.category, s.name)
      from public.student_skills ss join public.skills s on s.id = ss.skill_id
      where ss.student_id = new.student_id), '[]'::jsonb),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', p.title, 'problem', p.problem, 'team_size', p.team_size,
               'personal_contribution', p.personal_contribution,
               'repository_url', p.repository_url, 'submitted_at', p.submitted_at,
               'skills', (select coalesce(jsonb_agg(s.name order by s.name), '[]'::jsonb)
                          from public.project_skills ps join public.skills s on s.id = ps.skill_id
                          where ps.project_id = p.id),
               'files', (select coalesce(jsonb_agg(f.file_name order by f.file_name), '[]'::jsonb)
                         from public.project_files f where f.project_id = p.id))
             order by p.submitted_at desc)
      from public.projects p
      where p.student_id = new.student_id and p.status = 'submitted' and p.id = any (picked)),
      '[]'::jsonb)
  );
  return new;
end;
$$;
revoke all on function app.build_application_snapshot() from public;

create trigger job_applications_snapshot
  before insert on public.job_applications
  for each row execute function app.build_application_snapshot();

-- Students keep seeing the jobs and employers they applied to, even after a job
-- closes or expires, so their application history stays readable.
create function app.applied_to_job(p_job uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.job_applications a
                 where a.job_id = p_job and a.student_id = auth.uid())
$$;
create function app.applied_to_company(p_company uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.job_applications a
                 join public.jobs j on j.id = a.job_id
                 where j.company_id = p_company and a.student_id = auth.uid())
$$;
revoke all on function app.applied_to_job(uuid), app.applied_to_company(uuid) from public;
grant execute on function app.applied_to_job(uuid), app.applied_to_company(uuid) to authenticated;

create policy jobs_applicant_read on public.jobs
  for select to authenticated using (app.applied_to_job(id));
create policy companies_applicant_read on public.companies
  for select to authenticated using (app.applied_to_company(id));
