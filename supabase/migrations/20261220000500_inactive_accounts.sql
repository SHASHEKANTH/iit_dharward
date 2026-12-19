-- HI Skill · migration 6 · suspended accounts lose access immediately
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_core_slice.sql.
-- Banning in Supabase Auth stops new sign-ins, but an access token already issued
-- stays valid for up to an hour. Every "own data" policy goes through app.uid(),
-- so returning null for an inactive account closes that window everywhere.

create or replace function app.uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from public.users u where u.id = auth.uid() and u.status = 'active'
$$;

-- Private project files: same rule for storage.
drop policy project_files_storage_read on storage.objects;
drop policy project_files_storage_insert on storage.objects;
drop policy project_files_storage_delete on storage.objects;

create policy project_files_storage_read on storage.objects
  for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = (select app.uid())::text);
create policy project_files_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-files'
    and (storage.foldername(name))[1] = (select app.uid())::text
    and app.owns_draft_project(((storage.foldername(name))[2])::uuid)
  );
create policy project_files_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-files'
    and (storage.foldername(name))[1] = (select app.uid())::text
    and app.owns_draft_project(((storage.foldername(name))[2])::uuid)
  );

-- Helpers that compared against auth.uid() directly now use the same rule.
create or replace function app.owns_project(p_project uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.student_id = app.uid())
$$;
create or replace function app.applied_to_job(p_job uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.job_applications a
                 where a.job_id = p_job and a.student_id = app.uid())
$$;
create or replace function app.applied_to_company(p_company uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.job_applications a
                 join public.jobs j on j.id = a.job_id
                 where j.company_id = p_company and a.student_id = app.uid())
$$;
