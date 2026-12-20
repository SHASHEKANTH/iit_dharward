-- HI Skill · migration 20: employers register themselves
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_employer_registration.sql.
-- Depends on migrations 1–15 (recruiter password setup and Google sign-in).
--
-- An employer signs up with email and password on the employer registration
-- page, confirms the email, signs in and registers the company. The company
-- starts "pending": the existing rules already stop a pending company from
-- publishing jobs, and recruiters never see student data except through
-- applications to their published jobs. An admin verifies the company.
--
-- Rules:
-- * The role still comes only from server-controlled app_metadata. A new
--   email sign-up that asks to be an employer gets the recruiter role here,
--   before the account row exists. It can never become an admin, and an
--   existing account can't switch roles.
-- * Self-registered employers chose their own password, so setup is complete
--   (recruiter_password_set), unlike admin-created recruiters who replace a
--   one-time code.
-- * Each account registers one company. Company names stay unique; a taken
--   name gets a clear message instead of a second copy.

create function app.employer_signup()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.raw_user_meta_data ->> 'account_type' = 'employer'
     and coalesce(new.raw_app_meta_data ->> 'role', '') = ''
     and coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || '{"role":"recruiter","recruiter_password_set":true,"self_registered":true}'::jsonb;
  end if;
  return new;
end;
$$;
revoke all on function app.employer_signup() from public;
grant execute on function app.employer_signup() to supabase_auth_admin;

-- Runs before app.handle_new_auth_user (an AFTER trigger), which copies the role.
create trigger employer_signup before insert on auth.users
  for each row execute function app.employer_signup();

create function public.register_employer_company(
  p_company text,
  p_full_name text,
  p_job_title text default null,
  p_website text default null,
  p_location text default null,
  p_description text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := app.uid();
  company uuid;
  site text := nullif(btrim(coalesce(p_website, '')), '');
begin
  if me is null or app.role() is distinct from 'recruiter'
     or not app.recruiter_session_allowed()
     or auth.jwt() -> 'app_metadata' -> 'recruiter_password_set' is distinct from 'true'::jsonb
     or not exists (select from auth.users u where u.id = me
                     and u.raw_app_meta_data -> 'self_registered' = 'true'::jsonb) then
    raise exception 'Sign in with your employer email and password first' using errcode = '42501';
  end if;
  if exists (select from public.recruiter_profiles where user_id = me) then
    raise exception 'Your account is already linked to a company';
  end if;
  if char_length(btrim(coalesce(p_company, ''))) < 2 then
    raise exception 'Enter your company name';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 1 then
    raise exception 'Enter your name';
  end if;
  if site is not null and site !~* '^https?://' then
    site := 'https://' || site;
  end if;
  begin
    insert into public.companies (name, description, location, website, status, created_by)
    values (btrim(p_company), nullif(btrim(coalesce(p_description, '')), ''),
            nullif(btrim(coalesce(p_location, '')), ''), site, 'pending', me)
    returning id into company;
  exception when unique_violation then
    raise exception 'A company called "%" is already registered on HI Skill. Ask HI Skill to add you to it.', btrim(p_company)
      using errcode = '23505';
  end;
  insert into public.recruiter_profiles (user_id, company_id, full_name, job_title)
  values (me, company, left(btrim(p_full_name), 120), nullif(left(btrim(coalesce(p_job_title, '')), 120), ''));
  insert into public.recruiter_accounts (user_id, username)
  values (me, 'emp-' || replace(me::text, '-', ''));
  perform app.write_audit('employer.registered', 'companies', company::text, null);
  return company;
end;
$$;
revoke all on function public.register_employer_company(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_employer_company(text, text, text, text, text, text) to authenticated;
