-- HI Skill · RLS and rule test for migration 18 (student study materials)
-- Runs inside one transaction and always rolls back by raising at the end.
-- Run it after the migration, or paste the migration above it in the same
-- execution so both roll back together. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13, 17 and 18 applied) — ALL PASSED, 7 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  mat uuid; task uuid; n int; ok text := ''; failed boolean; i int;
  ja jsonb; jb jsonb; jadm jsonb; r public.material_extractions;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'sm-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'sm-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated'),
   (ad, 'sm-admin@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jadm := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::jsonb;

  -- Upload: own folder only, allowed types only, and a job is queued
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.study_materials (student_id, title, kind, subject, semester, exam_year,
    file_name, storage_key, bytes)
  values (sa, 'DBMS 2024 paper', 'previous_paper', 'DBMS', 5, 2024, 'dbms-2024.pdf',
    sa::text || '/materials/ab12-dbms-2024.pdf', 50000)
  returning id into mat;
  select id into task from public.ai_tasks where subject_type = 'material' and subject_id = mat
    and type = 'material_extract' and status = 'queued' and owner_id = sa;
  if task is null then raise exception 'FAIL no queued job after upload'; end if;
  failed := false;
  begin
    insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sa, 'x', 'notes', 'x.pdf', sb::text || '/materials/x.pdf', 10);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL key outside own folder accepted'; end if;
  failed := false;
  begin
    insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sa, 'x', 'notes', 'x.exe', sa::text || '/materials/x.exe', 10);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL .exe accepted'; end if;
  failed := false;
  begin
    insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sa, 'x', 'notes', 'x.pdf', sa::text || '/materials/big.pdf', 30000000);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL file over 25 MB accepted'; end if;
  begin
    insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sb, 'x', 'notes', 'x.pdf', sb::text || '/materials/x.pdf', 10);
    raise exception 'FAIL A uploaded for B';
  exception when insufficient_privilege then null; end;
  ok := ok || 'upload ';

  -- Private: other students and visitors see nothing
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.study_materials; if n <> 0 then raise exception 'FAIL B sees A materials'; end if;
  select count(*) into n from public.ai_tasks where subject_id = mat; if n <> 0 then raise exception 'FAIL B sees A job'; end if;
  update public.study_materials set title = 'hacked' where id = mat; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL B edited A material'; end if;
  delete from public.study_materials where id = mat; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL B deleted A material'; end if;
  failed := false;
  begin perform public.retry_material_processing(mat); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL B retried A material'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform 1 from public.study_materials; raise exception 'FAIL anon reads materials';
  exception when insufficient_privilege then null; end;
  execute 'set local role authenticated';
  ok := ok || 'private ';

  -- Only the worker writes text, topics and questions
  perform set_config('request.jwt.claims', ja::text, true);
  begin insert into public.material_chunks (material_id, student_id, method, content) values (mat, sa, 'pdf', 'fake');
    raise exception 'FAIL student wrote text';
  exception when insufficient_privilege then null; end;
  begin insert into public.material_questions (material_id, student_id, number, text, position) values (mat, sa, '1', 'Fake question', 0);
    raise exception 'FAIL student wrote questions';
  exception when insufficient_privilege then null; end;
  begin update public.study_materials set processed_at = now() where id = mat;
    raise exception 'FAIL student set processed_at';
  exception when insufficient_privilege then null; end;
  begin perform public.worker_complete_material(task, '{}'); raise exception 'FAIL student called worker';
  exception when insufficient_privilege then null; end;
  failed := false;
  begin perform public.retry_material_processing(mat); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL retried a queued job'; end if;
  ok := ok || 'worker_only ';

  -- Worker run: text with pages, a page needing OCR, questions
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select id from public.worker_claim('test-worker', array['material_extract'])) is distinct from task then
    raise exception 'FAIL worker did not claim the material job';
  end if;
  perform public.worker_complete_material(task, jsonb_build_object(
    'pages_total', 3, 'pages_read', 2, 'pages_needing_ocr', jsonb_build_array(3),
    'languages', jsonb_build_object('latin', 0.97, 'kannada', 0.03), 'needs_review', true,
    'ocr_available', false,
    'topics', jsonb_build_array(jsonb_build_object('name', 'SQL', 'pages', jsonb_build_array(1, 2))),
    'skipped', jsonb_build_array(),
    'chunks', jsonb_build_array(
      jsonb_build_object('page', 1, 'method', 'pdf', 'content', 'Q1. Explain normalisation. [5 marks]'),
      jsonb_build_object('page', 2, 'method', 'pdf', 'content', 'Q2. Write a SQL join. (10 marks)')),
    'questions', jsonb_build_array(
      jsonb_build_object('number', '1', 'page', 1, 'text', 'Explain normalisation.', 'marks', 5),
      jsonb_build_object('number', '2', 'page', 2, 'text', 'Write a SQL join.', 'marks', 10))));
  select count(*) into n from public.ai_tasks where id = task and status = 'completed';
  if n <> 1 then raise exception 'FAIL job not completed'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  select * into r from public.material_extractions where material_id = mat;
  if r.pages_needing_ocr is distinct from '{3}'::int[] or r.pages_read <> 2 or not r.needs_review then
    raise exception 'FAIL extraction summary %', to_jsonb(r);
  end if;
  select count(*) into n from public.material_chunks where material_id = mat; if n <> 2 then raise exception 'FAIL A chunks %', n; end if;
  select count(*) into n from public.material_questions where material_id = mat and page is not null;
  if n <> 2 then raise exception 'FAIL A questions %', n; end if;
  select count(*) into n from public.study_materials where id = mat and processed_at is not null;
  if n <> 1 then raise exception 'FAIL processed_at not set'; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.material_chunks; if n <> 0 then raise exception 'FAIL B reads A text'; end if;
  select count(*) into n from public.material_questions; if n <> 0 then raise exception 'FAIL B reads A questions'; end if;
  select count(*) into n from public.material_extractions; if n <> 0 then raise exception 'FAIL B reads A summary'; end if;
  perform set_config('request.jwt.claims', jadm::text, true);
  select count(*) into n from public.material_questions where material_id = mat;
  if n <> 2 then raise exception 'FAIL admin cannot review questions'; end if;
  ok := ok || 'worker_run ';

  -- Retry after failure, at most 5 times a day
  for i in 1..6 loop
    execute 'reset role';
    update public.ai_tasks set status = 'failed', error = 'Test failure' where id = task;
    execute 'set local role authenticated';
    perform set_config('request.jwt.claims', ja::text, true);
    failed := false;
    begin perform public.retry_material_processing(mat); exception when raise_exception then failed := true; end;
    if i <= 5 and failed then raise exception 'FAIL retry % refused', i; end if;
    if i = 6 and not failed then raise exception 'FAIL sixth retry in a day accepted'; end if;
  end loop;
  ok := ok || 'retry ';

  -- Delete: text and questions go, the job is cancelled
  execute 'reset role';
  update public.ai_tasks set status = 'queued', error = null where id = task;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  delete from public.study_materials where id = mat; get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL owner could not delete'; end if;
  execute 'reset role';
  select count(*) into n from public.material_chunks where material_id = mat; if n <> 0 then raise exception 'FAIL text kept after delete'; end if;
  select count(*) into n from public.material_questions where material_id = mat; if n <> 0 then raise exception 'FAIL questions kept after delete'; end if;
  select count(*) into n from public.ai_tasks where id = task and status = 'cancelled';
  if n <> 1 then raise exception 'FAIL job not cancelled on delete'; end if;
  ok := ok || 'delete ';

  -- Storage: own folder under materials/ only
  select count(*) into n from storage.buckets where id = 'study-materials' and not public and file_size_limit = 26214400;
  if n <> 1 then raise exception 'FAIL bucket missing or public'; end if;
  select count(*) into n from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname like 'study_materials_storage_%';
  if n <> 3 then raise exception 'FAIL storage policies %', n; end if;
  ok := ok || 'storage';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
