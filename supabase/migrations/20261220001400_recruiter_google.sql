-- New Google links are recruiter-only. Preserve established non-recruiter identities.
alter table public.recruiter_accounts
  add column google_email text unique,
  add column google_changed_at timestamptz,
  add constraint recruiter_google_email_format check (
    google_email is null or (
      google_email = lower(btrim(google_email))
      and length(google_email) <= 254
      and google_email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    )
  );

-- The existing recruiter_accounts_admin_all policy requires an active AAL2 admin.
create function app.google_approval_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.google_email is null then
    new.google_changed_at := null;
    return new;
  end if;
  if not app.is_admin() then raise insufficient_privilege; end if;
  new.google_email := nullif(lower(btrim(new.google_email)), '');
  if tg_op = 'INSERT' or new.google_email is distinct from old.google_email then
    if exists (select from auth.users u where lower(u.email) = new.google_email and u.id <> new.user_id)
       or exists (select from auth.identities i where i.provider = 'google'
                  and lower(i.identity_data ->> 'email') = new.google_email and i.user_id <> new.user_id) then
      raise exception 'Email belongs to a different account' using errcode = '23505';
    end if;
    new.google_changed_at := clock_timestamp();
    perform app.write_audit('admin.recruiter.google_changed', 'users', new.user_id::text, null);
  else
    new.google_changed_at := old.google_changed_at;
  end if;
  return new;
end;
$$;
revoke all on function app.google_approval_changed() from public;
create trigger recruiter_google_approval before insert or update of google_email, google_changed_at
on public.recruiter_accounts for each row execute function app.google_approval_changed();

-- Supabase writes provider-controlled identity_data when linking and on login.
-- Reject Google signups/automatic links to students or admins in that transaction.
-- No read or write access to auth.identities is granted to application roles.
create function app.check_google_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A returning student/admin may already have Google linked. Never allow
  -- this exception to move an identity or attach a new provider subject.
  if tg_op = 'UPDATE' and old.provider = 'google'
     and old.user_id = new.user_id and old.provider_id = new.provider_id
     and exists (
       select from public.users u join auth.users au on au.id = u.id
       where u.id = new.user_id and u.role in ('student','admin')
         and u.role::text = coalesce(au.raw_app_meta_data ->> 'role','student')
         and not exists (select from public.recruiter_accounts a where a.user_id = u.id)
     ) then
    return new;
  end if;
  if new.identity_data -> 'email_verified' is distinct from 'true'::jsonb
     or not exists (
       select 1 from public.recruiter_accounts a
       join public.users u on u.id = a.user_id
       join auth.users au on au.id = u.id
       join public.recruiter_profiles rp on rp.user_id = u.id
       join public.companies c on c.id = rp.company_id
       where a.user_id = new.user_id and u.role = 'recruiter'
         and u.status = 'active' and c.status = 'verified'
         and au.raw_app_meta_data -> 'recruiter_password_set' = 'true'::jsonb
         and au.raw_app_meta_data ->> 'role' = 'recruiter'
         and a.google_email = lower(new.identity_data ->> 'email')
         for share of a
     ) then
    raise exception 'Google identity not authorized' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function app.check_google_identity() from public;
create trigger recruiter_google_identity before insert or update of identity_data, last_sign_in_at, user_id, provider, provider_id
on auth.identities for each row when (new.provider = 'google')
execute function app.check_google_identity();

-- Read only the caller's current Auth identity and session. Recheck on every
-- privileged RLS read so an old token cannot survive revocation or reassignment.
create function public.recruiter_google_status() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  account record;
begin
  if auth.jwt() -> 'app_metadata' ->> 'role' is distinct from 'recruiter'
     or auth.jwt() -> 'app_metadata' -> 'recruiter_password_set' is distinct from 'true'::jsonb
     or (auth.jwt() -> 'amr' @> '[{"method":"oauth"}]'::jsonb) is not true then
    return 'unauthorized';
  end if;
  select a.google_email, a.google_changed_at, u.status, c.status as company_status
    into account from public.recruiter_accounts a
    join public.users u on u.id = a.user_id and u.role = 'recruiter'
    join auth.users au on au.id = u.id and au.raw_app_meta_data ->> 'role' = 'recruiter'
    and au.raw_app_meta_data -> 'recruiter_password_set' = 'true'::jsonb
    left join public.recruiter_profiles rp on rp.user_id = u.id
    left join public.companies c on c.id = rp.company_id
    where a.user_id = auth.uid();
  if not found or account.google_email is null then return 'unregistered'; end if;
  if account.status <> 'active' then return 'suspended'; end if;
  if account.company_status is distinct from 'verified' then return 'unverified'; end if;
  -- The signed amr claim identifies OAuth but not the provider. Do not
  -- authorize an ambiguous account using a different linked OAuth provider.
  if exists (select from auth.identities i where i.user_id = auth.uid()
             and i.provider not in ('email','google')) then return 'unauthorized'; end if;
  if not exists (
    select from auth.identities i
    where i.user_id = auth.uid() and i.provider = 'google'
      and i.identity_data -> 'email_verified' = 'true'::jsonb
      and lower(i.identity_data ->> 'email') = account.google_email
  ) then return 'unauthorized'; end if;
  if not exists (
    select from auth.sessions s where s.user_id = auth.uid()
      and s.id::text = auth.jwt() ->> 'session_id'
      and s.created_at >= account.google_changed_at
  ) then return 'revoked'; end if;
  return 'approved';
end;
$$;
revoke all on function public.recruiter_google_status() from public, anon;
grant execute on function public.recruiter_google_status() to authenticated;

create function app.recruiter_session_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when app.is_admin() then true
    when app.role() is distinct from 'recruiter' then false
    when auth.jwt() -> 'amr' @> '[{"method":"oauth"}]'::jsonb
      then public.recruiter_google_status() = 'approved'
    else coalesce(auth.jwt() -> 'amr' @> '[{"method":"password"}]'::jsonb, false)
  end
$$;
revoke all on function app.recruiter_session_allowed() from public;
grant execute on function app.recruiter_session_allowed() to authenticated;

create policy recruiter_google_profile_guard on public.recruiter_profiles
  as restrictive for select to authenticated using (app.recruiter_session_allowed());
create policy recruiter_google_account_guard on public.recruiter_accounts
  as restrictive for select to authenticated using (app.recruiter_session_allowed());

create or replace function app.recruiter_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select rp.company_id
  from public.recruiter_profiles rp
  join public.companies c on c.id = rp.company_id
  join public.recruiter_accounts ra on ra.user_id = rp.user_id
  where rp.user_id = auth.uid() and c.status <> 'suspended'
    and app.role() = 'recruiter'
    and auth.jwt() -> 'app_metadata' -> 'recruiter_password_set' = 'true'::jsonb
    and app.recruiter_session_allowed()
$$;
