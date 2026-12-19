-- HI Skill · migration 5 · audited administrator actions
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_core_slice.sql.
-- Each function runs as the signed-in administrator (TOTP required by app.is_admin),
-- so the audit entry names the real actor.

create function public.admin_set_user_status(
  p_user uuid, p_status public.user_status, p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous public.user_status;
begin
  if not app.is_admin() then
    raise exception 'Administrator access with a security code is required' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot change the status of your own account';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 5 then
    raise exception 'Give a reason of at least 5 characters';
  end if;
  select status into previous from public.users where id = p_user for update;
  if not found then
    raise exception 'No such account';
  end if;
  update public.users set status = p_status where id = p_user;
  perform app.write_audit('users.status', 'users', p_user::text, p_reason,
    jsonb_build_object('status', previous), jsonb_build_object('status', p_status));
end;
$$;

-- Records an administrator action that happens outside the database
-- (for example a password reset through the Auth admin API).
create function public.admin_log(
  p_action text, p_subject_type text, p_subject_id text, p_reason text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Administrator access with a security code is required' using errcode = '42501';
  end if;
  if p_action !~ '^admin\.[a-z_.]{2,60}$' then
    raise exception 'Unknown administrator action';
  end if;
  return app.write_audit(p_action, p_subject_type, p_subject_id, p_reason);
end;
$$;

revoke all on function public.admin_set_user_status(uuid, public.user_status, text) from public, anon;
revoke all on function public.admin_log(text, text, text, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, public.user_status, text) to authenticated;
grant execute on function public.admin_log(text, text, text, text) to authenticated;
