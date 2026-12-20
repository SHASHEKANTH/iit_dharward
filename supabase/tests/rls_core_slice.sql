-- HI Skill · role-by-role access test for migrations 1–5
-- Run it in the Supabase SQL editor, or through the Supabase connector. It creates
-- temporary users and records, impersonates each role, and ALWAYS ends with an
-- exception, so everything is rolled back.
-- Expected result: an error whose message starts with "ALL PASSED (rolled back)".
-- Any message starting with "FAIL" names the broken rule.
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–15, 17–19) — ALL PASSED, 12 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  rc uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  skill_count int; other_co uuid; co uuid; pj uuid; jb uuid; ap uuid; n int; ok text := ''; failed boolean;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'rls-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'rls-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated'),
   (rc, 'rls-r@recruiters.hiskill.invalid', '{"role":"recruiter"}', '{}', 'authenticated', 'authenticated'),
   (ad, 'rls-admin@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  select count(*) into n from public.users where id in (sa,sb,rc,ad);
  if n <> 4 then raise exception 'FAIL trigger users rows %', n; end if;
  select count(*) into n from public.student_profiles where user_id in (sa,sb,rc,ad);
  if n <> 2 then raise exception 'FAIL student profiles %', n; end if;
  insert into public.companies (name, status) values ('RLS Test Co', 'pending') returning id into co;
  insert into public.companies (name, status) values ('Other RLS Co', 'pending') returning id into other_co;
  insert into public.recruiter_profiles (user_id, company_id, full_name) values (rc, co, 'R');
  insert into public.recruiter_accounts(user_id, username) values (rc, 'rls-' || rc::text);
  ok := ok || 'setup ';

  -- Simulate a password write only on the temporary fixture.
  update auth.users set encrypted_password = gen_random_uuid()::text where id in (rc,sa,ad);
  if not exists (select from auth.users where id = rc
    and raw_app_meta_data @> '{"role":"recruiter","recruiter_password_set":true}') then
    raise exception 'FAIL password trigger';
  end if;
  if exists (select from auth.users where id in (sa,ad)
    and raw_app_meta_data ? 'recruiter_password_set') then raise exception 'FAIL role regression'; end if;
  select count(*) into skill_count from public.skills;
  -- Anonymous visitor
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform 1 from public.users; raise exception 'FAIL anon read users'; exception when insufficient_privilege then null; end;
  select count(*) into n from public.skills; if n <> skill_count or n = 0 then raise exception 'FAIL anon skills %', n; end if;
  select count(*) into n from public.companies where id=co; if n <> 0 then raise exception 'FAIL anon sees pending company'; end if;
  ok := ok || 'anon ';

  -- Student A: own data only, cannot escalate, submitted projects freeze
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.users; if n <> 1 then raise exception 'FAIL A sees % users', n; end if;
  begin update public.users set role='admin' where id=sa; raise exception 'FAIL A changed role'; exception when insufficient_privilege then null; end;
  update public.student_profiles set education='BCA' where user_id=sa;
  insert into public.projects (student_id, title) values (sa, 'A project') returning id into pj;
  begin insert into public.projects (student_id, title) values (sb, 'spoof'); raise exception 'FAIL A inserted for B'; exception when insufficient_privilege then null; end;
  insert into public.student_skills (student_id, skill_id, claimed_level) select sa, id, 2 from public.skills where code='S01';
  begin insert into public.student_skills (student_id, skill_id, claimed_level) select sb, id, 2 from public.skills where code='S01'; raise exception 'FAIL A claimed for B'; exception when insufficient_privilege then null; end;
  begin insert into public.companies (name) values ('Fake Co'); raise exception 'FAIL student created company'; exception when insufficient_privilege then null; end;
  select count(*) into n from public.audit_logs; if n <> 0 then raise exception 'FAIL student sees audit'; end if;
  update public.projects set personal_contribution='I wrote the import', status='submitted' where id=pj;
  update public.projects set title='edited after submit' where id=pj; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL submitted project editable'; end if;
  ok := ok || 'studentA ';

  -- Student B cannot see or change A's data
  perform set_config('request.jwt.claims', json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.projects; if n <> 0 then raise exception 'FAIL B sees A project'; end if;
  update public.projects set title='hacked' where id=pj; get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL B updated A project'; end if;
  select count(*) into n from public.student_skills; if n <> 0 then raise exception 'FAIL B sees A skills'; end if;
  select count(*) into n from public.student_profiles; if n <> 1 then raise exception 'FAIL B sees % profiles', n; end if;
  ok := ok || 'studentB ';

  -- A student token that claims to be an admin gains nothing
  perform set_config('request.jwt.claims', json_build_object('sub',sb,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text, true);
  select count(*) into n from public.users where id <> sb; if n <> 0 then raise exception 'FAIL forged admin sees % other users', n; end if;
  select count(*) into n from public.student_profiles where user_id <> sb; if n <> 0 then raise exception 'FAIL forged admin sees profiles'; end if;
  ok := ok || 'forged ';

  -- Recruiter: no student data; cannot publish or self-verify while pending
  perform set_config('request.jwt.claims', json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,
    'app_metadata',json_build_object('role','recruiter'),
    'user_metadata',json_build_object('password_set',true))::text, true);
  if app.recruiter_company() is not null then raise exception 'FAIL untrusted setup flag'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',json_build_object('role','recruiter','recruiter_password_set',true))::text, true);
  if app.recruiter_company() is distinct from co then raise exception 'FAIL own company'; end if;
  if exists (select from public.companies where id = other_co) then raise exception 'FAIL other company'; end if;
  select count(*) into n from public.student_profiles; if n <> 0 then raise exception 'FAIL recruiter sees profiles'; end if;
  select count(*) into n from public.projects; if n <> 0 then raise exception 'FAIL recruiter sees projects'; end if;
  insert into public.jobs (company_id, title, description, location, work_mode) values (co, 'Junior developer', 'Write and test Python services for our team.', 'Hubballi', 'hybrid') returning id into jb;
  failed := false;
  begin update public.jobs set status='confirmed' where id=jb; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL pending company published'; end if;
  failed := false;
  begin update public.companies set status='verified' where id=co; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL recruiter self-verified'; end if;
  ok := ok || 'recruiter ';

  -- Admin needs TOTP (aal2)
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal1','app_metadata',json_build_object('role','admin'))::text, true);
  select count(*) into n from public.users; if n <> 1 then raise exception 'FAIL aal1 admin sees % users', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text, true);
  select count(*) into n from public.users where id in (sa,sb,rc,ad); if n <> 4 then raise exception 'FAIL aal2 admin sees % users', n; end if;
  update public.companies set status='verified' where id=co;
  ok := ok || 'admin ';

  -- Verified company publishes; visitors see the live job
  perform set_config('request.jwt.claims', json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',json_build_object('role','recruiter','recruiter_password_set',true))::text, true);
  update public.jobs set status='confirmed' where id=jb;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.jobs where id=jb; if n <> 1 then raise exception 'FAIL anon cannot see live job'; end if;
  ok := ok || 'publish ';

  -- Applications: student applies and withdraws; recruiter moves stages
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  -- The client tries to forge an assessed skill; only project_ids may be chosen.
  insert into public.job_applications (job_id, student_id, cover_note, shared)
    values (jb, sa, 'Hello', jsonb_build_object('project_ids', jsonb_build_array(pj),
      'skills', '[{"name":"Forged","labels":["assessed"]}]'::jsonb)) returning id into ap;
  failed := false;
  begin update public.job_applications set stage='shortlisted' where id=ap; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL student shortlisted self'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.job_applications; if n <> 0 then raise exception 'FAIL B sees A application'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',json_build_object('role','recruiter','recruiter_password_set',true))::text, true);
  update public.job_applications set stage='shortlisted', stage_reason='Strong Python sample' where id=ap;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FAIL recruiter stage update'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  update public.job_applications set stage='withdrawn' where id=ap;
  select count(*) into n from public.application_events where application_id=ap; if n <> 3 then raise exception 'FAIL events %', n; end if;
  ok := ok || 'applications ';

  -- Snapshot is built by the server from real records
  perform set_config('request.jwt.claims', json_build_object('sub',rc,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',json_build_object('role','recruiter','recruiter_password_set',true))::text, true);
  select count(*) into n from public.job_applications a
    where a.id = ap and a.shared->>'name' = 'A' and a.shared->>'email' = 'rls-a@test.invalid'
      and jsonb_array_length(a.shared->'projects') = 1
      and jsonb_array_length(a.shared->'skills') = 1
      and a.shared->'skills'->0->'labels' = '["claimed"]'::jsonb
      and a.shared->'skills'->0->>'name' <> 'Forged';
  if n <> 1 then raise exception 'FAIL snapshot not server-built'; end if;
  -- After the job closes the applicant still sees it; another student does not
  update public.jobs set status='closed', closed_reason='Filled' where id=jb;
  perform set_config('request.jwt.claims', json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.jobs j join public.companies c on c.id = j.company_id where j.id=jb;
  if n <> 1 then raise exception 'FAIL applicant lost closed job'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.jobs where id=jb; if n <> 0 then raise exception 'FAIL other student sees closed job'; end if;
  ok := ok || 'snapshot ';

  -- Admin actions: only an aal2 admin, never on themselves, always audited
  failed := false;
  begin perform public.admin_set_user_status(sa, 'suspended', 'student tries'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL student used admin_set_user_status'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal1','app_metadata',json_build_object('role','admin'))::text, true);
  failed := false;
  begin perform public.admin_log('admin.test', 'users', sa::text); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL aal1 admin wrote admin_log'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text, true);
  perform public.admin_set_user_status(sb, 'suspended', 'Test suspension');
  select count(*) into n from public.users where id=sb and status='suspended'; if n <> 1 then raise exception 'FAIL suspend'; end if;
  select count(*) into n from public.audit_logs where action='users.status' and subject_id=sb::text and reason='Test suspension';
  if n <> 1 then raise exception 'FAIL suspend not audited'; end if;
  failed := false;
  begin perform public.admin_set_user_status(ad, 'suspended', 'self suspend'); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL admin suspended self'; end if;
  failed := false;
  begin perform public.admin_log('drop table', 'users', sa::text); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL admin_log accepted a free-form action'; end if;
  perform public.admin_log('admin.recruiter.password_reset', 'users', rc::text);
  -- A suspended student loses access to their own data
  perform set_config('request.jwt.claims', json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text, true);
  select count(*) into n from public.student_profiles; if n <> 0 then raise exception 'FAIL suspended student still reads profile'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text, true);
  ok := ok || 'admin_actions ';

  -- Audit log: admins read it; even the table owner cannot edit it
  perform set_config('request.jwt.claims', json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text, true);
  select count(*) into n from public.audit_logs where subject_id in (co::text, jb::text, ap::text); if n < 4 then raise exception 'FAIL audit rows %', n; end if;
  execute 'reset role';
  failed := false;
  begin update public.audit_logs set reason='x' where subject_id=jb::text; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL audit editable by owner'; end if;
  ok := ok || 'audit';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
