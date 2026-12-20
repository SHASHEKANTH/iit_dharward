-- HI Skill · migration 21: company verification requests, logos and the job lifecycle
-- Depends on migrations 1–20. Applied to hi-skill-dev on 20 Dec 2026.
--
-- Companies
-- * An employer asks HI Skill to check the company once the profile has a
--   description, location and website. The request time is set by the server.
-- * An administrator verifies or rejects a request, or suspends and
--   reinstates a company, always with a reason for a rejection or suspension.
--   The employer sees the reason. Every decision is audited.
-- * Logos live in a private bucket, one file per company. Anyone may see the
--   logo of a verified company; employers see their own, admins all of them.
--
-- Jobs
-- * Recruiters save drafts, publish (verified companies only), edit, pause,
--   resume, close and reopen jobs. A paused job is hidden from the job board
--   and takes no new applications; existing applicants still see it.
-- * A draft that was never published and has no applications can be
--   deleted. Anything else is closed instead, so applicants keep a record.
-- * duplicate_job copies a job and its skills into a new draft.

-- ---------------------------------------------------------------------------
-- Companies
-- ---------------------------------------------------------------------------
alter table public.companies
  add column verification_requested_at timestamptz,
  add column review_note text check (char_length(review_note) <= 500),
  add column reviewed_at timestamptz,
  add column logo_path text check (logo_path ~ '^[0-9a-f-]{36}/logo\.(png|jpg|webp)$');

create or replace function app.guard_company_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not app.is_admin() then
    if new.name is distinct from old.name or new.status is distinct from old.status
       or new.verified_by is distinct from old.verified_by
       or new.verified_at is distinct from old.verified_at
       or new.data_origin is distinct from old.data_origin
       or new.review_note is distinct from old.review_note
       or new.reviewed_at is distinct from old.reviewed_at then
      raise exception 'Only an administrator can change the company name or status';
    end if;
    if new.verification_requested_at is distinct from old.verification_requested_at then
      if old.verification_requested_at is not null or new.verification_requested_at is null then
        raise exception 'Your company is already waiting for a check';
      end if;
      if old.status <> 'pending' then
        raise exception 'Only a company waiting for its first check can ask for one';
      end if;
      if coalesce(btrim(new.description), '') = '' or coalesce(btrim(new.location), '') = ''
         or coalesce(btrim(new.website), '') = '' then
        raise exception 'Add a description, location and website before asking HI Skill to check your company';
      end if;
      new.verification_requested_at := now();
    end if;
    if new.logo_path is not null and new.logo_path is distinct from old.logo_path
       and split_part(new.logo_path, '/', 1) <> new.id::text then
      raise exception 'The logo must be stored in your company''s folder';
    end if;
  end if;
  if new.status = 'verified' and old.status is distinct from 'verified' then
    new.verified_by := auth.uid();
    new.verified_at := now();
  end if;
  return new;
end;
$$;

-- Employers ask for a check through this function so RLS still applies.
create function public.request_company_verification()
returns timestamptz language plpgsql set search_path = ''
as $$
declare
  company uuid := app.recruiter_company();
  requested timestamptz;
begin
  if company is null then
    raise exception 'Sign in with your employer account first' using errcode = '42501';
  end if;
  if exists (select 1 from public.companies where id = company and verification_requested_at is not null) then
    raise exception 'Your company is already waiting for a check';
  end if;
  update public.companies set verification_requested_at = now()
  where id = company returning verification_requested_at into requested;
  return requested;
end;
$$;
revoke all on function public.request_company_verification() from public, anon;
grant execute on function public.request_company_verification() to authenticated;

create function public.admin_review_company(p_company uuid, p_decision text, p_reason text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  c public.companies;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not app.is_admin() then
    raise exception 'Administrator access with a security code is required' using errcode = '42501';
  end if;
  select * into c from public.companies where id = p_company for update;
  if not found then raise exception 'Company not found'; end if;
  if p_decision not in ('verify', 'reject', 'suspend', 'reinstate') then
    raise exception 'Unknown decision';
  end if;
  if p_decision in ('reject', 'suspend') and char_length(coalesce(reason, '')) < 5 then
    raise exception 'Give the employer a reason of at least 5 characters';
  end if;
  if char_length(coalesce(reason, '')) > 500 then
    raise exception 'Keep the reason under 500 characters';
  end if;
  if p_decision = 'verify' and c.status <> 'pending' then
    raise exception 'Only a company waiting for its check can be verified';
  elsif p_decision = 'reject' and c.status <> 'pending' then
    raise exception 'Only a company waiting for its check can be rejected';
  elsif p_decision = 'suspend' and c.status = 'suspended' then
    raise exception 'This company is already suspended';
  elsif p_decision = 'reinstate' and c.status <> 'suspended' then
    raise exception 'Only a suspended company can be reinstated';
  end if;

  update public.companies set
    status = case p_decision when 'reject' then 'pending' when 'suspend' then 'suspended' else 'verified' end,
    review_note = reason,
    reviewed_at = now(),
    verification_requested_at = null
  where id = p_company;
  perform app.write_audit('company.' || p_decision, 'companies', p_company::text, reason,
    jsonb_build_object('status', c.status), null);
  return (select status from public.companies where id = p_company);
end;
$$;
revoke all on function public.admin_review_company(uuid, text, text) from public, anon;
grant execute on function public.admin_review_company(uuid, text, text) to authenticated;

-- A suspended company's employers lose all access (app.recruiter_company is
-- null), so this tells them their company's status and HI Skill's reason.
create function public.employer_company_status()
returns table (company_name text, status text, review_note text, reviewed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.name, c.status, c.review_note, c.reviewed_at
  from public.recruiter_profiles rp join public.companies c on c.id = rp.company_id
  where rp.user_id = app.uid() and app.role() = 'recruiter'
$$;
revoke all on function public.employer_company_status() from public, anon;
grant execute on function public.employer_company_status() to authenticated;

-- Private logo bucket: <company id>/logo.<png|jpg|webp>, up to 1 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-logos', 'company-logos', false, 1048576, array['image/png', 'image/jpeg', 'image/webp']);

-- name is the object's name; it stays outside the subquery, where it would mean companies.name.
create policy company_logos_read_verified on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'company-logos'
    and (storage.foldername(name))[1] in (select c.id::text from public.companies c where c.status = 'verified')
  );
create policy company_logos_read_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'company-logos'
    and ((storage.foldername(name))[1] = app.recruiter_company()::text or app.is_admin())
  );
create policy company_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'company-logos'
    and (storage.foldername(name))[1] = app.recruiter_company()::text
    and name ~ '^[0-9a-f-]{36}/logo\.(png|jpg|webp)$'
  );
create policy company_logos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'company-logos' and (storage.foldername(name))[1] = app.recruiter_company()::text)
  with check (
    bucket_id = 'company-logos'
    and (storage.foldername(name))[1] = app.recruiter_company()::text
    and name ~ '^[0-9a-f-]{36}/logo\.(png|jpg|webp)$'
  );
create policy company_logos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'company-logos' and (storage.foldername(name))[1] = app.recruiter_company()::text);

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------
alter table public.jobs add column paused_at timestamptz;

create or replace function app.job_is_live(j public.jobs)
returns boolean language sql stable set search_path = ''
as $$
  select j.status = 'confirmed' and j.data_origin = 'live' and j.paused_at is null
    and (j.closes_at is null or j.closes_at >= current_date)
$$;

drop policy jobs_public_read on public.jobs;
create policy jobs_public_read on public.jobs
  for select to anon, authenticated
  using (
    status = 'confirmed' and data_origin = 'live' and paused_at is null
    and (closes_at is null or closes_at >= current_date)
    and exists (select 1 from public.companies c where c.id = company_id and c.status = 'verified')
  );

create or replace function app.guard_job_change()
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
    if tg_op = 'UPDATE' and old.status = 'confirmed' and new.status = 'draft' then
      raise exception 'A published job can''t go back to draft. Pause or close it instead';
    end if;
    if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
      if not exists (select 1 from public.companies c where c.id = new.company_id and c.status = 'verified') then
        raise exception 'Your company must be verified by HI Skill before you can publish jobs';
      end if;
      if new.closes_at is not null and new.closes_at < current_date then
        raise exception 'Choose a closing date that is today or later';
      end if;
    end if;
    if new.paused_at is not null and (tg_op = 'INSERT' or old.paused_at is null) then
      if new.status <> 'confirmed' then
        raise exception 'Only a published job can be paused';
      end if;
      new.paused_at := now();
    end if;
  end if;
  if new.status <> 'confirmed' then
    new.paused_at := null;
  end if;
  if tg_op = 'UPDATE' and old.status = 'closed' and new.status <> 'closed' then
    new.closed_reason := null;
  end if;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    new.published_at := now();
  end if;
  return new;
end;
$$;

grant update (paused_at) on public.jobs to authenticated;
grant delete on public.jobs to authenticated;

create function app.job_has_applications(p_job uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.job_applications a where a.job_id = p_job)
$$;
revoke all on function app.job_has_applications(uuid) from public;
grant execute on function app.job_has_applications(uuid) to authenticated;

create policy jobs_recruiter_delete on public.jobs
  for delete to authenticated
  using (
    company_id = app.recruiter_company() and status = 'draft' and published_at is null
    and not app.job_has_applications(id)
  );

-- Copies a job and its skills into a new draft. Runs as the caller, so RLS applies.
create function public.duplicate_job(p_job uuid)
returns uuid language plpgsql set search_path = ''
as $$
declare
  source public.jobs;
  copy uuid;
begin
  select * into source from public.jobs where id = p_job and company_id = app.recruiter_company();
  if not found then
    raise exception 'Job not found' using errcode = '42501';
  end if;
  insert into public.jobs (company_id, title, description, location, work_mode, experience,
                           salary_min, salary_max, status, closes_at)
  values (source.company_id, left('Copy of ' || source.title, 120), source.description, source.location,
          source.work_mode, source.experience, source.salary_min, source.salary_max, 'draft',
          case when source.closes_at >= current_date then source.closes_at end)
  returning id into copy;
  insert into public.job_skills (job_id, skill_id, min_level, requirement)
  select copy, skill_id, min_level, requirement from public.job_skills where job_id = p_job;
  return copy;
end;
$$;
revoke all on function public.duplicate_job(uuid) from public, anon;
grant execute on function public.duplicate_job(uuid) to authenticated;
