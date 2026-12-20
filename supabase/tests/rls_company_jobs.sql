-- HI Skill · test for migration 21 (company verification, logos, job lifecycle)
-- One transaction, always rolled back by the final raise. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev after migration 21 was applied (migrations 1–15, 17–21) — ALL PASSED, 7 stages.

do $test$
declare
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
  st2 uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  co uuid; co2 uuid; jb uuid; jb2 uuid; dr uuid; cp uuid; other uuid; ap uuid; sk uuid;
  n int; ok text := ''; failed boolean; t timestamptz;
  c1 text; c2 text; cst text; cst2 text; cad text; cad1 text;
  rec jsonb := '{"role":"recruiter","recruiter_password_set":true}';
begin
  -- setup
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (r1, 'cj-r1@test.invalid', rec, '{}', 'authenticated', 'authenticated'),
   (r2, 'cj-r2@test.invalid', rec, '{}', 'authenticated', 'authenticated'),
   (st, 'cj-st@test.invalid', '{}', '{"display_name":"S"}', 'authenticated', 'authenticated'),
   (st2, 'cj-st2@test.invalid', '{}', '{"display_name":"S2"}', 'authenticated', 'authenticated'),
   (ad, 'cj-ad@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  insert into public.companies (name, status) values ('CJ Pending Co', 'pending') returning id into co;
  insert into public.companies (name, status) values ('CJ Other Co', 'verified') returning id into co2;
  insert into public.recruiter_profiles (user_id, company_id, full_name) values (r1, co, 'R1'), (r2, co2, 'R2');
  insert into public.recruiter_accounts (user_id, username) values (r1, 'cj-r1-' || left(r1::text, 8)), (r2, 'cj-r2-' || left(r2::text, 8));
  insert into public.jobs (company_id, title, description, location, work_mode) values
    (co2, 'Other company draft', 'A draft that belongs to another company.', 'Dharwad', 'remote') returning id into other;
  select id into sk from public.skills order by code limit 1;
  c1 := json_build_object('sub',r1,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',rec)::text;
  c2 := json_build_object('sub',r2,'role','authenticated','amr','[{"method":"password"}]'::jsonb,'aal','aal1','app_metadata',rec)::text;
  cst := json_build_object('sub',st,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  cst2 := json_build_object('sub',st2,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  cad := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text;
  cad1 := json_build_object('sub',ad,'role','authenticated','aal','aal1','app_metadata',json_build_object('role','admin'))::text;
  ok := ok || 'setup ';

  -- 1. Verification request
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', c1, true);
  failed := false;
  begin perform public.request_company_verification(); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL request without details'; end if;
  update public.companies set description = 'We analyse data for local firms.', location = 'Hubballi',
    website = 'https://cj.example' where id = co;
  t := public.request_company_verification();
  if t is null then raise exception 'FAIL request time'; end if;
  failed := false;
  begin perform public.request_company_verification(); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL requested twice'; end if;
  failed := false;
  begin update public.companies set review_note = 'self-approved' where id = co; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL employer wrote review note'; end if;
  failed := false;
  begin update public.companies set verification_requested_at = null where id = co; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL employer cleared request'; end if;
  perform set_config('request.jwt.claims', cst, true);
  failed := false;
  begin perform public.request_company_verification(); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL student requested a check'; end if;
  ok := ok || 'request ';

  -- 2. Admin review
  perform set_config('request.jwt.claims', c1, true);
  failed := false;
  begin perform public.admin_review_company(co, 'verify'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL employer used admin review'; end if;
  perform set_config('request.jwt.claims', cad1, true);
  failed := false;
  begin perform public.admin_review_company(co, 'verify'); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL aal1 admin reviewed'; end if;
  perform set_config('request.jwt.claims', cad, true);
  failed := false;
  begin perform public.admin_review_company(co, 'reject', 'no'); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL reject without a real reason'; end if;
  if public.admin_review_company(co, 'reject', 'Website does not match the company name') <> 'pending' then
    raise exception 'FAIL reject status'; end if;
  perform set_config('request.jwt.claims', c1, true);
  select count(*) into n from public.companies where id = co and review_note = 'Website does not match the company name'
    and verification_requested_at is null and reviewed_at is not null;
  if n <> 1 then raise exception 'FAIL employer cannot see rejection'; end if;
  perform public.request_company_verification();
  perform set_config('request.jwt.claims', cad, true);
  failed := false;
  begin perform public.admin_review_company(co, 'reinstate'); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL reinstated a pending company'; end if;
  if public.admin_review_company(co, 'verify') <> 'verified' then raise exception 'FAIL verify'; end if;
  select count(*) into n from public.audit_logs where subject_id = co::text and action in ('company.reject', 'company.verify');
  if n <> 2 then raise exception 'FAIL review not audited %', n; end if;
  ok := ok || 'review ';

  -- 3. Logos
  perform set_config('request.jwt.claims', c1, true);
  failed := false;
  begin update public.companies set logo_path = co2::text || '/logo.png' where id = co; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL logo path in another folder'; end if;
  update public.companies set logo_path = co::text || '/logo.png' where id = co;
  insert into storage.objects (bucket_id, name) values ('company-logos', co::text || '/logo.png');
  begin
    insert into storage.objects (bucket_id, name) values ('company-logos', co2::text || '/logo.png');
    raise exception 'FAIL logo uploaded for another company';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('company-logos', co::text || '/script.svg');
    raise exception 'FAIL odd logo name accepted';
  exception when insufficient_privilege then null; end;
  select count(*) into n from storage.objects where bucket_id = 'company-logos' and name = co::text || '/logo.png';
  if n <> 1 then raise exception 'FAIL employer cannot see own logo'; end if;
  perform set_config('request.jwt.claims', c2, true);
  -- co is verified now, so other employers and the public may see its logo
  select count(*) into n from storage.objects where bucket_id = 'company-logos' and name = co::text || '/logo.png';
  if n <> 1 then raise exception 'FAIL verified logo hidden'; end if;
  perform set_config('request.jwt.claims', cad, true);
  perform public.admin_review_company(co, 'suspend', 'Reported by students');
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from storage.objects where bucket_id = 'company-logos';
  if n <> 0 then raise exception 'FAIL suspended company logo public'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', c1, true);
  -- A suspended company's employers are locked out, but can read why
  select count(*) into n from storage.objects where bucket_id = 'company-logos';
  if n <> 0 then raise exception 'FAIL suspended employer still has access'; end if;
  select count(*) into n from public.employer_company_status() where status = 'suspended' and review_note = 'Reported by students';
  if n <> 1 then raise exception 'FAIL suspended employer cannot see why'; end if;
  perform set_config('request.jwt.claims', cst, true);
  select count(*) into n from public.employer_company_status(); if n <> 0 then raise exception 'FAIL student sees company status'; end if;
  perform set_config('request.jwt.claims', cad, true);
  perform public.admin_review_company(co, 'reinstate');
  ok := ok || 'logos ';

  -- 4. Job lifecycle
  perform set_config('request.jwt.claims', c1, true);
  insert into public.jobs (company_id, title, description, location, work_mode)
    values (co, 'Data analyst', 'Build reports in SQL and Python for our clients.', 'Hubballi', 'hybrid') returning id into jb;
  insert into public.job_skills (job_id, skill_id, min_level, requirement) values (jb, sk, 3, 'required');
  failed := false;
  begin update public.jobs set paused_at = now() where id = jb; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL paused a draft'; end if;
  failed := false;
  begin update public.jobs set status = 'confirmed', closes_at = current_date - 1 where id = jb; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL published with a past closing date'; end if;
  update public.jobs set status = 'confirmed' where id = jb;
  perform set_config('request.jwt.claims', cst, true);
  insert into public.job_applications (job_id, student_id, cover_note) values (jb, st, 'Hello') returning id into ap;
  perform set_config('request.jwt.claims', c1, true);
  update public.jobs set paused_at = '2000-01-01' where id = jb;
  select count(*) into n from public.jobs where id = jb and paused_at > now() - interval '1 minute';
  if n <> 1 then raise exception 'FAIL pause time not set by server'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.jobs where id = jb; if n <> 0 then raise exception 'FAIL paused job public'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', cst2, true);
  begin
    insert into public.job_applications (job_id, student_id, cover_note) values (jb, st2, 'Hi');
    raise exception 'FAIL applied to a paused job';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', cst, true);
  select count(*) into n from public.jobs where id = jb; if n <> 1 then raise exception 'FAIL applicant lost paused job'; end if;
  perform set_config('request.jwt.claims', c1, true);
  failed := false;
  begin update public.jobs set status = 'draft' where id = jb; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL published job back to draft'; end if;
  update public.jobs set paused_at = null where id = jb;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.jobs where id = jb; if n <> 1 then raise exception 'FAIL resumed job hidden'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', c1, true);
  update public.jobs set paused_at = now() where id = jb;
  update public.jobs set status = 'closed', closed_reason = 'Position filled' where id = jb;
  select count(*) into n from public.jobs where id = jb and paused_at is null; if n <> 1 then raise exception 'FAIL close kept pause'; end if;
  update public.jobs set status = 'confirmed' where id = jb;
  select count(*) into n from public.jobs where id = jb and status = 'confirmed' and closed_reason is null;
  if n <> 1 then raise exception 'FAIL reopen'; end if;
  update public.jobs set title = 'Senior data analyst' where id = jb;
  ok := ok || 'lifecycle ';

  -- 5. Delete
  insert into public.jobs (company_id, title, description, location, work_mode)
    values (co, 'Temporary draft', 'A draft that will be deleted again.', 'Hubballi', 'on_site') returning id into dr;
  delete from public.jobs where id = dr; get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL delete draft'; end if;
  delete from public.jobs where id = jb; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL deleted a published job'; end if;
  update public.jobs set status = 'closed' where id = jb;
  delete from public.jobs where id = jb; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL deleted a closed job with applicants'; end if;
  delete from public.jobs where id = other; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL deleted another company''s draft'; end if;
  ok := ok || 'delete ';

  -- 6. Duplicate
  cp := public.duplicate_job(jb);
  select count(*) into n from public.jobs where id = cp and status = 'draft' and title = 'Copy of Senior data analyst'
    and published_at is null and company_id = co;
  if n <> 1 then raise exception 'FAIL duplicate row'; end if;
  select count(*) into n from public.job_skills where job_id = cp and skill_id = sk and min_level = 3;
  if n <> 1 then raise exception 'FAIL duplicate skills'; end if;
  failed := false;
  begin perform public.duplicate_job(other); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL duplicated another company''s job'; end if;
  perform set_config('request.jwt.claims', c2, true);
  select count(*) into n from public.jobs where company_id = co; if n <> 0 then raise exception 'FAIL other employer sees drafts'; end if;
  ok := ok || 'duplicate';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
