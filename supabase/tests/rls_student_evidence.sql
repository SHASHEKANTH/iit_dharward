-- HI Skill · RLS and rule test for migration 7 (student profile, skills and evidence)
-- Runs inside one transaction and always rolls back by raising at the end.
-- Run it in the SQL editor of hi-skill-dev or with execute_sql. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13 and 17) — ALL PASSED, 8 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  py uuid; sq uuid; pj uuid; v2 uuid; n int; ok text := ''; failed boolean;
  ja jsonb; jb jsonb; jadm jsonb;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'ev-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'ev-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated'),
   (ad, 'ev-admin@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  select id into py from public.skills where name = 'Python';
  select id into sq from public.skills where name = 'SQL';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jadm := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::jsonb;
  ok := ok || 'setup ';

  -- Categories and library: public read, admin-only write
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.skill_categories; if n < 12 then raise exception 'FAIL anon categories %', n; end if;
  select count(*) into n from public.skills; if n < 44 then raise exception 'FAIL library size %', n; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  begin insert into public.skill_categories (name) values ('Hacked'); raise exception 'FAIL student made category';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jadm::text, true);
  insert into public.skill_categories (name, sort_order) values ('Test category', 999);
  failed := false;
  begin insert into public.skills (name, category) values ('Orphan skill', 'No such category'); exception when foreign_key_violation then failed := true; end;
  if not failed then raise exception 'FAIL skill with unknown category'; end if;
  ok := ok || 'categories ';

  -- Profile: own columns editable, format rules enforced
  perform set_config('request.jwt.claims', ja::text, true);
  update public.student_profiles set college='KLE Tech', course='BCA', graduation_year=2026,
    github_url='https://github.com/student-a', preferred_work_modes='{remote,hybrid}',
    employment_types='{internship}', preferred_locations='{Hubballi,Bengaluru}' where user_id=sa;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FAIL profile update'; end if;
  failed := false;
  begin update public.student_profiles set github_url='https://evil.example/x' where user_id=sa; exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL bad github url accepted'; end if;
  failed := false;
  begin update public.student_profiles set employment_types='{slavery}' where user_id=sa; exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL unknown employment type accepted'; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  update public.student_profiles set college='x' where user_id=sa; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL B edited A profile'; end if;
  ok := ok || 'profile ';

  -- Claims: details editable, labels and evidence level are not; history recorded
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.student_skills (student_id, skill_id, claimed_level, years_experience, experience_note)
    values (sa, py, 2, 1.5, 'College project'), (sa, sq, 1, null, null);
  update public.student_skills set claimed_level=3 where student_id=sa and skill_id=py;
  begin update public.student_skills set state_labels='{assessed}' where student_id=sa and skill_id=py; raise exception 'FAIL student set labels';
  exception when insufficient_privilege then null; end;
  begin update public.student_skills set evidence_level=4 where student_id=sa and skill_id=py; raise exception 'FAIL student set evidence level';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.student_skill_events where student_id=sa and skill_id=py;
  if n <> 2 then raise exception 'FAIL history rows %', n; end if;
  delete from public.student_skills where student_id=sa and skill_id=sq;
  select count(*) into n from public.student_skill_events where student_id=sa and kind='removed';
  if n <> 1 then raise exception 'FAIL removal not recorded'; end if;
  begin insert into public.student_skill_events (student_id, skill_id, kind) values (sa, py, 'claimed'); raise exception 'FAIL history writable';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.student_skill_events; if n <> 0 then raise exception 'FAIL B sees A history'; end if;
  ok := ok || 'claims ';

  -- Projects: analysis status is server-only, file types are checked, revisions freeze the original
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.projects (student_id, title, technologies, live_url) values (sa, 'Library app', '{Python,Flask}', 'https://lib.example.in')
    returning id into pj;
  begin update public.projects set analysis_status='done' where id=pj; raise exception 'FAIL student set analysis status';
  exception when insufficient_privilege then null; end;
  insert into public.project_skills (project_id, skill_id) values (pj, py);
  insert into public.project_files (project_id, student_id, file_name, storage_key, bytes)
    values (pj, sa, 'main.py', sa::text || '/' || pj::text || '/a-main.py', 100);
  failed := false;
  begin
    insert into public.project_files (project_id, student_id, file_name, storage_key, bytes)
      values (pj, sa, 'setup.exe', sa::text || '/' || pj::text || '/b-setup.exe', 100);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL .exe accepted'; end if;
  failed := false;
  begin perform public.revise_project(pj); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL draft revised'; end if;
  update public.projects set personal_contribution='I wrote the borrowing module', status='submitted' where id=pj;
  v2 := public.revise_project(pj);
  select count(*) into n from public.projects where id=v2 and version=2 and status='draft' and previous_version_id=pj and title='Library app';
  if n <> 1 then raise exception 'FAIL revision row'; end if;
  select count(*) into n from public.project_skills where project_id=v2; if n <> 1 then raise exception 'FAIL revision skills'; end if;
  failed := false;
  begin perform public.revise_project(pj); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL second revision of same version'; end if;
  update public.projects set title='Library app v2' where id=v2;
  select count(*) into n from public.projects where id=pj and title='Library app'; if n <> 1 then raise exception 'FAIL original changed'; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  failed := false;
  begin perform public.revise_project(pj); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL B revised A project'; end if;
  ok := ok || 'projects ';

  -- Documents: own only, keys in own folder
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.student_documents (student_id, kind, title, file_name, storage_key, bytes, skill_id)
    values (sa, 'certificate', 'Python course', 'cert.pdf', sa::text || '/certificate/x-cert.pdf', 2000, py);
  failed := false;
  begin
    insert into public.student_documents (student_id, kind, title, file_name, storage_key, bytes)
      values (sa, 'resume', 'CV', 'cv.pdf', sb::text || '/resume/cv.pdf', 2000);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL document key outside own folder'; end if;
  begin
    insert into public.student_documents (student_id, kind, title, file_name, storage_key, bytes)
      values (sb, 'resume', 'CV', 'cv.pdf', sb::text || '/resume/cv.pdf', 2000);
    raise exception 'FAIL A inserted document for B';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.student_documents; if n <> 0 then raise exception 'FAIL B sees A documents'; end if;
  delete from public.student_documents where student_id=sa; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL B deleted A document'; end if;
  ok := ok || 'documents ';

  -- Activity view follows the underlying RLS
  perform set_config('request.jwt.claims', ja::text, true);
  select count(*) into n from public.student_activity; if n < 5 then raise exception 'FAIL A activity %', n; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.student_activity; if n <> 0 then raise exception 'FAIL B sees A activity'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform 1 from public.student_activity; raise exception 'FAIL anon reads activity';
  exception when insufficient_privilege then null; end;
  ok := ok || 'activity ';

  -- Suspended students lose access at once
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jadm::text, true);
  perform public.admin_set_user_status(sa, 'suspended', 'Test suspension');
  perform set_config('request.jwt.claims', ja::text, true);
  select count(*) into n from public.student_documents; if n <> 0 then raise exception 'FAIL suspended reads documents'; end if;
  select count(*) into n from public.student_skill_events; if n <> 0 then raise exception 'FAIL suspended reads history'; end if;
  ok := ok || 'suspended';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
