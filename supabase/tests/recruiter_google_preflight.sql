-- Read-only metadata check before deployment. Run as the intended migration role.
-- No user rows, passwords, provider tokens or raw trigger definitions are read.
with required(rel, col, kind) as (values
  ('auth.users','id','uuid'), ('auth.users','email','text'),
  ('auth.users','encrypted_password','text'), ('auth.users','raw_app_meta_data','jsonb'),
  ('auth.identities','user_id','uuid'), ('auth.identities','provider','text'),
  ('auth.identities','provider_id','text'), ('auth.identities','identity_data','jsonb'),
  ('auth.identities','last_sign_in_at','timestamptz'),
  ('auth.sessions','id','uuid'), ('auth.sessions','user_id','uuid'),
  ('auth.sessions','created_at','timestamptz'),
  ('public.users','id','uuid'), ('public.users','role','public.user_role'),
  ('public.users','status','public.user_status'), ('public.companies','id','uuid'),
  ('public.companies','status','text'), ('public.recruiter_accounts','user_id','uuid'),
  ('public.recruiter_profiles','user_id','uuid'), ('public.recruiter_profiles','company_id','uuid')
), checks as (
  select 'column ' || rel || '.' || col as check_name,
    exists (select from pg_attribute where attrelid=to_regclass(rel)
      and attname=col and not attisdropped and
      (atttypid=to_regtype(kind) or (kind='text' and atttypid='varchar'::regtype))) as ok
  from required
  union all
  select 'RLS ' || rel, (select relrowsecurity from pg_class where oid=to_regclass(rel))
    from unnest(array['public.users','public.companies','public.recruiter_accounts',
      'public.recruiter_profiles','public.jobs','public.job_applications']) rel
  union all
  select 'helper ' || signature, to_regprocedure(signature) is not null
    from unnest(array['app.role()','app.is_admin()','app.recruiter_company()',
      'app.write_audit(text,text,text,text,jsonb,jsonb,text)']) signature
  union all
  select 'SELECT ' || rel, has_table_privilege(to_regclass(rel),'SELECT')
    from unnest(array['auth.users','auth.identities','auth.sessions']) rel
  union all
  select 'TRIGGER ' || rel, has_table_privilege(to_regclass(rel),'TRIGGER')
    from unnest(array['auth.users','auth.identities','public.recruiter_accounts']) rel
  union all
  select 'admin policy', exists(select from pg_policies where schemaname='public'
    and tablename='recruiter_accounts' and policyname='recruiter_accounts_admin_all'
    and cmd='ALL' and qual like '%is_admin%' and with_check like '%is_admin%')
  union all
  select 'Google migration names unused', to_regprocedure('public.recruiter_google_status()') is null
    and not exists(select from pg_attribute where attrelid=to_regclass('public.recruiter_accounts')
      and attname in ('google_email','google_changed_at') and not attisdropped)
)
select check_name, coalesce(ok,false) as passed from checks order by passed, check_name;

-- Review existing triggers for conflicts. recruiter_password_changed indicates
-- migration 01300 may already be present. Do not rerun applied migrations.
select tgrelid::regclass as relation, tgname, tgenabled
from pg_trigger where not tgisinternal and tgrelid in
  (to_regclass('auth.users'),to_regclass('auth.identities'),to_regclass('public.recruiter_accounts'))
order by 1,2;
