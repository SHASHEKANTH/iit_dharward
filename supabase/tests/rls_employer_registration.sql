-- HI Skill · test for migration 20 (employer self-registration)
-- One transaction, always rolled back by the final raise. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev after migration 20 was applied (migrations 1–15, 17–20) — ALL PASSED, 7 stages.

do $test$
declare
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
  fa uuid := gen_random_uuid(); go uuid := gen_random_uuid(); rc uuid := gen_random_uuid();
  ad uuid := gen_random_uuid();
  co uuid; co2 uuid; jb uuid; n int; ok text := ''; failed boolean; msg text;
  c1 text; c2 text; cst text; crc text; cad text;
  email_meta jsonb := '{"provider":"email","providers":["email"]}';
begin
  -- 1. Sign-up: only a new email sign-up that asks to be an employer becomes a recruiter
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (e1, 'emp1@test.invalid', email_meta, '{"display_name":"Asha","account_type":"employer"}', 'authenticated', 'authenticated'),
   (e2, 'emp2@test.invalid', email_meta, '{"display_name":"Ravi","account_type":"employer"}', 'authenticated', 'authenticated'),
   (st, 'stud@test.invalid', email_meta, '{"display_name":"Student"}', 'authenticated', 'authenticated'),
   (fa, 'fake@test.invalid', email_meta, '{"role":"admin","account_type":"admin"}', 'authenticated', 'authenticated'),
   (go, 'goog@test.invalid', '{"provider":"google","providers":["google"]}', '{"account_type":"employer"}', 'authenticated', 'authenticated'),
   (rc, 'rec@recruiters.hiskill.invalid', '{"role":"recruiter"}', '{"account_type":"employer"}', 'authenticated', 'authenticated'),
   (ad, 'adm@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  select count(*) into n from public.users where id in (e1, e2) and role = 'recruiter';
  if n <> 2 then raise exception 'FAIL employers not recruiters %', n; end if;
  select count(*) into n from auth.users where id = e1
    and raw_app_meta_data @> '{"role":"recruiter","recruiter_password_set":true,"self_registered":true,"provider":"email"}';
  if n <> 1 then raise exception 'FAIL employer claims'; end if;
  select count(*) into n from public.student_profiles where user_id in (e1, e2);
  if n <> 0 then raise exception 'FAIL employer got a student profile'; end if;
  select count(*) into n from public.users where id in (st, fa, go) and role = 'student';
  if n <> 3 then raise exception 'FAIL student, forged admin or Google sign-up became %', n; end if;
  select count(*) into n from auth.users where id in (rc, ad) and raw_app_meta_data ? 'self_registered';
  if n <> 0 then raise exception 'FAIL admin-created accounts marked self-registered'; end if;
  -- An existing student asking later doesn't change role
  update auth.users set raw_user_meta_data = raw_user_meta_data || '{"account_type":"employer"}' where id = st;
  select count(*) into n from public.users where id = st and role = 'student';
  if n <> 1 then raise exception 'FAIL student switched role'; end if;
  ok := ok || 'signup ';

  c1 := json_build_object('sub',e1,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1',
    'app_metadata',json_build_object('role','recruiter','recruiter_password_set',true,'self_registered',true))::text;
  c2 := json_build_object('sub',e2,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1',
    'app_metadata',json_build_object('role','recruiter','recruiter_password_set',true,'self_registered',true))::text;
  cst := json_build_object('sub',st,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  crc := json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1',
    'app_metadata',json_build_object('role','recruiter','recruiter_password_set',true))::text;
  cad := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text;

  -- 2. Registering the company
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', c1, true);
  if app.recruiter_company() is not null then raise exception 'FAIL company before registering'; end if;
  co := public.register_employer_company('  Hubli Analytics ', 'Asha Rao', 'Hiring lead', 'hublianalytics.example', 'Hubballi', 'Data services.');
  select count(*) into n from public.companies where id = co and name = 'Hubli Analytics' and status = 'pending'
    and website = 'https://hublianalytics.example' and created_by = e1;
  if n <> 1 then raise exception 'FAIL company row'; end if;
  if app.recruiter_company() is distinct from co then raise exception 'FAIL recruiter_company'; end if;
  select count(*) into n from public.recruiter_profiles where user_id = e1 and full_name = 'Asha Rao' and job_title = 'Hiring lead';
  if n <> 1 then raise exception 'FAIL profile'; end if;
  ok := ok || 'register ';

  -- 3. Guards
  begin perform public.register_employer_company('Second Co', 'Asha'); raise exception 'FAIL registered twice';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  perform set_config('request.jwt.claims', (c1::jsonb || '{"amr":[{"method":"otp"}]}')::text, true);
  failed := false;
  begin perform public.register_employer_company('Other Co', 'Asha'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL registered from a non-password session'; end if;
  perform set_config('request.jwt.claims', cst, true);
  failed := false;
  begin perform public.register_employer_company('Student Co', 'Student'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL student registered a company'; end if;
  -- A student forging the recruiter claims is still a student in public.users
  perform set_config('request.jwt.claims', json_build_object('sub',st,'role','authenticated','amr','[{"method":"password"}]'::jsonb,
    'app_metadata',json_build_object('role','recruiter','recruiter_password_set',true,'self_registered',true))::text, true);
  failed := false;
  begin perform public.register_employer_company('Forged Co', 'Student'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL forged claims registered a company'; end if;
  perform set_config('request.jwt.claims', crc, true);
  failed := false;
  begin perform public.register_employer_company('Admin made Co', 'R'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL admin-created recruiter self-registered a company'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  failed := false;
  begin perform public.register_employer_company('Anon Co', 'A'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL anon registered a company'; end if;
  execute 'set local role authenticated';
  ok := ok || 'guards ';

  -- 4. A taken company name is refused with a clear message
  perform set_config('request.jwt.claims', c2, true);
  begin perform public.register_employer_company('Hubli Analytics', 'Ravi'); raise exception 'FAIL duplicate company';
  exception when unique_violation then
    get stacked diagnostics msg = message_text;
    if msg not like 'A company called "Hubli Analytics" is already registered%' then raise exception 'FAIL duplicate message: %', msg; end if;
  end;
  if exists (select from public.recruiter_profiles where user_id = e2) then raise exception 'FAIL half-registered'; end if;
  co2 := public.register_employer_company('Dharwad Labs', 'Ravi');
  if exists (select from public.companies where id = co) then raise exception 'FAIL sees other pending company'; end if;
  ok := ok || 'duplicate ';

  -- 5. A pending employer drafts jobs but can't publish, verify itself or see students
  perform set_config('request.jwt.claims', c1, true);
  insert into public.jobs (company_id, title, description, location, work_mode)
    values (co, 'Data analyst', 'Build reports in SQL and Python for our clients.', 'Hubballi', 'hybrid') returning id into jb;
  failed := false;
  begin update public.jobs set status = 'confirmed' where id = jb; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL pending company published'; end if;
  failed := false;
  begin update public.companies set status = 'verified' where id = co; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL employer verified itself'; end if;
  select count(*) into n from public.student_profiles; if n <> 0 then raise exception 'FAIL employer sees students'; end if;
  select count(*) into n from public.users where id <> e1; if n <> 0 then raise exception 'FAIL employer sees other users'; end if;
  begin
    insert into public.jobs (company_id, title, description, location, work_mode)
      values (co2, 'Spoof', 'A job for another company, which must fail.', 'Dharwad', 'remote');
    raise exception 'FAIL job for another company';
  exception when insufficient_privilege then null; end;
  ok := ok || 'pending ';

  -- 6. After an admin verifies the company, the employer can publish
  perform set_config('request.jwt.claims', cad, true);
  update public.companies set status = 'verified' where id = co;
  select count(*) into n from public.audit_logs where action = 'employer.registered' and subject_id = co::text and actor_id = e1;
  if n <> 1 then raise exception 'FAIL registration not audited'; end if;
  perform set_config('request.jwt.claims', c1, true);
  update public.jobs set status = 'confirmed' where id = jb;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.jobs where id = jb; if n <> 1 then raise exception 'FAIL published job not visible'; end if;
  ok := ok || 'verified';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
