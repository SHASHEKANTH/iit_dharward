-- A change to the stored password, never a client-editable profile field,
-- completes setup. Existing recruiters choose a new password once.
create function app.mark_recruiter_password_set()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.raw_app_meta_data := new.raw_app_meta_data ||
    '{"recruiter_password_set":true}'::jsonb;
  return new;
end;
$$;

revoke all on function app.mark_recruiter_password_set() from public;

create trigger recruiter_password_changed
before update of encrypted_password on auth.users
for each row when (
  new.raw_app_meta_data ->> 'role' = 'recruiter'
  and new.encrypted_password is distinct from old.encrypted_password
  and coalesce(new.encrypted_password, '') <> ''
)
execute function app.mark_recruiter_password_set();

-- Require the signed claim for company-specific access, including direct REST
-- requests from a recovery session. Preserve active user and company checks.
create or replace function app.recruiter_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select rp.company_id
  from public.recruiter_profiles rp
  join public.companies c on c.id = rp.company_id
  where rp.user_id = auth.uid() and c.status <> 'suspended'
    and app.role() = 'recruiter'
    and auth.jwt() -> 'app_metadata' -> 'recruiter_password_set' = 'true'::jsonb
$$;
