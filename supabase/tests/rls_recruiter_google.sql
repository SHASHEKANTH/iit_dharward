-- Run only on an isolated test instance. Every fixture is rolled back.
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–15, 17–19) — ALL PASSED.
do $test$
declare
  admin_id uuid := gen_random_uuid();
  student_id uuid := gen_random_uuid();
  recruiter_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  company uuid;
  other_company uuid;
  own_job uuid;
  other_job uuid;
  claims jsonb;
  admin_claims jsonb;
  rejected boolean;
  candidate uuid;
begin
  insert into auth.users(id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
    (admin_id,'ga@test.invalid','{"role":"admin"}','{}','authenticated','authenticated'),
    (student_id,'gs@test.invalid','{}','{"role":"recruiter","recruiter_password_set":true}','authenticated','authenticated'),
    (recruiter_id,'gr@test.invalid','{"role":"recruiter","recruiter_password_set":true}','{}','authenticated','authenticated'),
    (second_id,'g2@test.invalid','{"role":"recruiter","recruiter_password_set":true}','{}','authenticated','authenticated');
  insert into public.companies(name, status) values ('OAuth Test', 'verified') returning id into company;
  insert into public.companies(name,status) values ('Second Google Co','verified') returning id into other_company;
  insert into public.jobs(company_id,title,description,location,work_mode)
    values (company,'Our draft','Only visible to this company.','Delhi','remote') returning id into own_job;
  insert into public.jobs(company_id,title,description,location,work_mode)
    values (other_company,'Other draft','Only visible to another company.','Delhi','remote') returning id into other_job;
  insert into public.recruiter_profiles(user_id, company_id, full_name)
    values (recruiter_id, company, 'Test Recruiter'), (second_id, other_company, 'Second Recruiter');
  insert into public.recruiter_accounts(user_id, username, created_by)
    values (recruiter_id, 'google.first', admin_id), (second_id, 'google.second', admin_id);
  admin_claims := jsonb_build_object('sub',admin_id,'aal','aal2','app_metadata','{"role":"admin"}'::jsonb);
  claims := jsonb_build_object('sub',recruiter_id,'session_id',sid,'amr','[{"method":"oauth"}]'::jsonb,
    'app_metadata','{"role":"recruiter","recruiter_password_set":true}'::jsonb);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'unregistered' then raise exception 'FAIL unregistered'; end if;
  update public.recruiter_accounts set google_email='forged@example.org' where user_id=recruiter_id;
  if found then raise exception 'FAIL self approval'; end if;
  perform set_config('request.jwt.claims',admin_claims::text,true);
  update public.recruiter_accounts set google_email=' First@Example.org ' where user_id=recruiter_id;
  if not found then raise exception 'FAIL admin update'; end if;
  rejected := false;
  begin
    update public.recruiter_accounts set google_email='first@example.org' where user_id=second_id;
  exception when unique_violation then rejected := true;
  end;
  if not rejected then raise exception 'FAIL duplicate'; end if;
  execute 'reset role';
  -- Reproduce identities predating the trigger without disabling any real trigger.
  create temporary table existing_google(user_id uuid, provider text, provider_id text, identity_data jsonb);
  insert into existing_google select id, 'google', id::text, '{}'::jsonb
    from auth.users where id in (student_id, admin_id);
  create trigger returning_google before update on existing_google
    for each row execute function app.check_google_identity();
  update existing_google set identity_data = '{"email_verified":true}';
  if not found then raise exception 'FAIL existing non-recruiter'; end if;
  insert into auth.identities(user_id,provider,provider_id,identity_data)
    values (student_id,'email',student_id::text,'{}'), (admin_id,'email',admin_id::text,'{}');
  update auth.identities set last_sign_in_at=clock_timestamp()
    where user_id in (student_id,admin_id) and provider='email';
  if not found then raise exception 'FAIL password identities'; end if;
  foreach candidate in array array[admin_id, student_id, second_id, recruiter_id] loop
    rejected := false;
    begin
      insert into auth.identities(user_id, provider, provider_id, identity_data)
        values (candidate,'google',candidate::text,jsonb_build_object(
          'email','first@example.org','email_verified',candidate <> recruiter_id));
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'FAIL unauthorized identity'; end if;
  end loop;
  rejected := false;
  begin
    insert into auth.identities(user_id,provider,provider_id,identity_data)
      values (recruiter_id,'google',recruiter_id::text,'{"email":"other@example.org","email_verified":true}');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'FAIL verified wrong email'; end if;
  insert into auth.identities(user_id,provider,provider_id,identity_data)
    values (recruiter_id,'google',recruiter_id::text,'{"email":"FIRST@example.org","email_verified":true}');
  insert into auth.sessions(id,user_id,created_at) values(sid,recruiter_id,clock_timestamp());
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'approved' or app.recruiter_company() is distinct from company
    then raise exception 'FAIL approval'; end if;
  if not exists(select from public.jobs where id=own_job)
    or exists(select from public.jobs where id=other_job)
    or exists(select from public.recruiter_profiles where user_id=second_id)
    then raise exception 'FAIL private data isolation'; end if;
  update public.jobs set title='Foreign update' where id=other_job;
  if found then raise exception 'FAIL foreign write'; end if;
  perform set_config('request.jwt.claims',(claims - 'amr')::text,true);
  if app.recruiter_company() is not null then raise exception 'FAIL missing amr'; end if;
  perform set_config('request.jwt.claims',(claims - 'session_id')::text,true);
  if app.recruiter_company() is not null then raise exception 'FAIL missing session'; end if;
  perform set_config('request.jwt.claims',(claims || '{"amr":[{"method":"token_refresh"}]}')::text,true);
  if app.recruiter_company() is not null then raise exception 'FAIL unknown origin'; end if;
  perform set_config('request.jwt.claims',admin_claims::text,true);
  perform public.admin_set_user_status(recruiter_id,'suspended','Test suspension');
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'suspended' then raise exception 'FAIL suspended'; end if;
  perform set_config('request.jwt.claims',admin_claims::text,true);
  perform public.admin_set_user_status(recruiter_id,'active','Test reactivation');
  update public.companies set status='pending' where id=company;
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'unverified' or app.recruiter_company() is not null
    then raise exception 'FAIL company'; end if;
  perform set_config('request.jwt.claims',admin_claims::text,true);
  update public.companies set status='verified' where id=company;
  update public.recruiter_accounts set google_email='changed@example.org' where user_id=recruiter_id;
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'unauthorized' then raise exception 'FAIL changed email'; end if;
  perform set_config('request.jwt.claims',admin_claims::text,true);
  update public.recruiter_accounts set google_email=null where user_id=recruiter_id;
  perform set_config('request.jwt.claims',claims::text,true);
  if app.recruiter_company() is not null or exists(select from public.recruiter_profiles)
    or exists(select from public.jobs where id=own_job)
    then raise exception 'FAIL revocation'; end if;
  execute 'reset role';
  rejected := false;
  begin
    update auth.identities set last_sign_in_at=clock_timestamp()
      where user_id=recruiter_id and provider='google';
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'FAIL revoked Google login'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',admin_claims::text,true);
  update public.recruiter_accounts set google_email='first@example.org' where user_id=recruiter_id;
  perform set_config('request.jwt.claims',claims::text,true);
  if public.recruiter_google_status() <> 'revoked' then raise exception 'FAIL stale session'; end if;
  perform set_config('request.jwt.claims',(claims || '{"amr":[{"method":"password"}]}')::text,true);
  if app.recruiter_company() is distinct from company then raise exception 'FAIL password fallback'; end if;
  raise exception 'ALL PASSED (rolled back): recruiter Google';
end
$test$;
