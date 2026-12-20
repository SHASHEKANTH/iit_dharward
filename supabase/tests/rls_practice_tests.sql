-- HI Skill · RLS and rule test for migration 19 (practice tests from study materials)
-- Runs inside one transaction and always rolls back by raising at the end.
-- Run it after migrations 18 and 19, or paste migration 19 above it in the same
-- execution so both roll back together. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13, 17, 18 and 19 applied) — ALL PASSED, 8 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  py uuid; sq uuid; ma uuid; mb uuid; mu uuid; ca uuid; cb uuid; eq uuid;
  pt uuid; pt2 uuid; task uuid; att uuid; q1 uuid; q2 uuid; asmt uuid; sec uuid;
  n int; ok text := ''; failed boolean; st jsonb; rv jsonb; correct text;
  ja jsonb; jb jsonb;
  good jsonb;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'pt-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'pt-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated');
  select id into py from public.skills where name = 'Python';
  select id into sq from public.skills where name = 'SQL';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;

  -- Materials: A has one read paper and one unread file; B has one read file
  insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sa, 'DBMS paper', 'previous_paper', 'p.pdf', sa::text || '/materials/p.pdf', 10) returning id into ma;
  insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sa, 'Unread notes', 'notes', 'u.pdf', sa::text || '/materials/u.pdf', 10) returning id into mu;
  insert into public.study_materials (student_id, title, kind, file_name, storage_key, bytes)
    values (sb, 'B notes', 'notes', 'b.pdf', sb::text || '/materials/b.pdf', 10) returning id into mb;
  insert into public.material_chunks (material_id, student_id, page, method, content)
    values (ma, sa, 2, 'pdf', 'A primary key uniquely identifies each row in a table.
SQL joins combine rows from two tables.') returning id into ca;
  insert into public.material_chunks (material_id, student_id, page, method, content)
    values (mb, sb, 1, 'pdf', 'Python lists are mutable.') returning id into cb;
  insert into public.material_questions (material_id, student_id, number, page, text, position)
    values (ma, sa, '3', 2, 'Explain primary keys with an example.', 0) returning id into eq;
  insert into public.material_extractions (material_id, student_id, pages_total, pages_read, chars)
    values (ma, sa, 2, 2, 90), (mb, sb, 1, 1, 25);
  ok := ok || 'setup ';

  -- Creating a test: own, processed materials only; queues an AI job
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.student_skills (student_id, skill_id, claimed_level) values (sa, sq, 2);
  failed := false;
  begin
    insert into public.practice_tests (student_id, title, material_ids, skill_ids, question_types,
      difficulty, question_count, duration_minutes)
    values (sa, 'Steal', array[mb], array[sq], array['mcq_single'], 'easy', 5, 10);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL test from another student''s material'; end if;
  failed := false;
  begin
    insert into public.practice_tests (student_id, title, material_ids, skill_ids, question_types,
      difficulty, question_count, duration_minutes)
    values (sa, 'Unread', array[mu], array[sq], array['mcq_single'], 'easy', 5, 10);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL test from an unprocessed material'; end if;
  failed := false;
  begin
    insert into public.practice_tests (student_id, title, material_ids, skill_ids, question_types,
      difficulty, question_count, duration_minutes)
    values (sa, 'Bad type', array[ma], array[sq], array['short_answer'], 'easy', 5, 10);
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL unsupported question type accepted'; end if;
  begin
    insert into public.practice_tests (student_id, title, material_ids, skill_ids, question_types,
      difficulty, question_count, duration_minutes)
    values (sb, 'For B', array[ma], array[sq], array['mcq_single'], 'easy', 5, 10);
    raise exception 'FAIL A created a test for B';
  -- Refused by the materials check or by the policy, whichever runs first.
  exception when insufficient_privilege or check_violation then null; end;
  insert into public.practice_tests (student_id, title, subject, material_ids, topics, skill_ids,
    question_types, difficulty, question_count, duration_minutes, marks_per_question)
  values (sa, 'DBMS keys', 'DBMS', array[ma, ma], array['Keys', ' ', 'Keys'], array[sq],
    array['mcq_single', 'true_false'], 'mixed', 2, 15, 2)
  returning id into pt;
  select count(*) into n from public.practice_tests where id = pt and material_ids = array[ma] and topics = array['Keys'];
  if n <> 1 then raise exception 'FAIL inputs not tidied'; end if;
  select id into task from public.ai_tasks where dedupe_key = 'item_generation:' || pt
    and status = 'queued' and needs_ai and owner_id = sa and subject_type = 'practice_test';
  if task is null then raise exception 'FAIL no queued generation job'; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.practice_tests; if n <> 0 then raise exception 'FAIL B sees A test'; end if;
  failed := false;
  begin perform public.start_practice_test(pt); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL B started A test'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform 1 from public.practice_tests; raise exception 'FAIL anon reads tests';
  exception when insufficient_privilege then null; end;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  begin perform 1 from public.practice_test_questions; raise exception 'FAIL student reads sources directly';
  exception when insufficient_privilege then null; end;
  begin perform public.worker_complete_practice_test(task, '{}'); raise exception 'FAIL student called worker';
  exception when insufficient_privilege then null; end;
  failed := false;
  begin perform public.start_practice_test(pt); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL started a test with no questions'; end if;
  ok := ok || 'create ';

  -- Worker: sources are checked, then questions are saved as private
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if (select id from public.worker_claim('test-worker', array['item_generation'])) is distinct from task then
    raise exception 'FAIL worker did not claim the generation job';
  end if;
  good := jsonb_build_object('type', 'mcq_single', 'skill_id', sq, 'topic', 'Keys', 'difficulty', 'easy',
    'prompt', 'What does a primary key do?', 'options', '[{"id":"a","text":"Identifies each row"},{"id":"b","text":"Sorts rows"}]'::jsonb,
    'answer', '{"correct":["a"]}'::jsonb, 'explanation', 'Page 2 says it uniquely identifies each row.',
    'chunk_id', ca, 'quote', 'uniquely   identifies each ROW', 'exam_question_id', eq, 'uncertain', false);
  failed := false;
  begin perform public.worker_complete_practice_test(task, jsonb_build_object('questions',
      jsonb_build_array(good || jsonb_build_object('chunk_id', cb, 'quote', 'Python lists are mutable'))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL source from another student accepted'; end if;
  failed := false;
  begin perform public.worker_complete_practice_test(task, jsonb_build_object('questions',
      jsonb_build_array(good || jsonb_build_object('quote', 'foreign keys reference other tables'))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL invented quote accepted'; end if;
  failed := false;
  begin perform public.worker_complete_practice_test(task, jsonb_build_object('questions',
      jsonb_build_array(good || jsonb_build_object('skill_id', py))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL unchosen skill accepted'; end if;
  failed := false;
  begin perform public.worker_complete_practice_test(task, jsonb_build_object('questions',
      jsonb_build_array(good, good, good)));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL more questions than requested'; end if;
  perform public.worker_complete_practice_test(task, jsonb_build_object(
    'notes', '["1 answer the model was unsure of is flagged"]'::jsonb, 'model_ref', '{"model":"test"}'::jsonb,
    'questions', jsonb_build_array(good, jsonb_build_object('type', 'true_false', 'skill_id', sq, 'topic', 'Joins',
      'difficulty', 'medium', 'prompt', 'SQL joins combine rows from two tables.',
      'options', '[{"id":"true","text":"True"},{"id":"false","text":"False"}]'::jsonb,
      'answer', '{"correct":["true"]}'::jsonb, 'explanation', 'Stated on page 2.',
      'chunk_id', ca, 'quote', 'SQL joins combine rows', 'uncertain', true))));
  select count(*) into n from public.ai_tasks where id = task and status = 'completed';
  if n <> 1 then raise exception 'FAIL job not completed'; end if;
  select count(*) into n from public.questions where owner_id = sa and status = 'private'
    and origin = 'student_generated' and marks = 2;
  if n <> 2 then raise exception 'FAIL private questions %', n; end if;
  select count(*) into n from public.practice_test_questions where test_id = pt and kind = 'exam_based'
    and exam_question_number = '3' and page = 2;
  if n <> 1 then raise exception 'FAIL exam-based source not kept'; end if;
  select question_id into q1 from public.practice_test_questions where test_id = pt and position = 0;
  select question_id into q2 from public.practice_test_questions where test_id = pt and position = 1;
  ok := ok || 'worker ';

  -- Private questions never reach other students or assessments
  failed := false;
  begin update public.questions set status = 'approved' where id = q1; exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL private question approved'; end if;
  failed := false;
  begin update public.questions set prompt = 'Changed?' where id = q1; exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL private question edited'; end if;
  insert into public.assessments (title) values ('Test assessment') returning id into asmt;
  insert into public.assessment_sections (assessment_id, ordinal, title) values (asmt, 1, 'S') returning id into sec;
  failed := false;
  begin insert into public.assessment_items (section_id, assessment_id, question_id) values (sec, asmt, q1);
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL private question added to an assessment'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jb::text, true);
  failed := false;
  begin perform public.create_practice(array[sq], 5, null, null, 'en'); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL B practice drew A private questions'; end if;
  select count(*) into n from public.questions where id in (q1, q2);
  if n <> 0 then raise exception 'FAIL B reads A questions'; end if;
  perform set_config('request.jwt.claims', ja::text, true);
  select count(*) into n from public.questions where id in (q1, q2);
  if n <> 0 then raise exception 'FAIL A reads questions before the test'; end if;
  ok := ok || 'private ';

  -- Taking the test on the existing attempt functions
  failed := false;
  begin perform public.practice_test_review(pt); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL sources shown before an attempt'; end if;
  att := public.start_practice_test(pt);
  select count(*) into n from public.assessment_attempts where id = att and practice_test_id = pt
    and mode = 'practice' and duration_seconds = 900 and show_answers = 'after_submit';
  if n <> 1 then raise exception 'FAIL attempt row'; end if;
  failed := false;
  begin perform public.start_practice_test(pt); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL second open attempt'; end if;
  st := public.attempt_state(att);
  if jsonb_array_length(st -> 'items') <> 2 or (st -> 'items') ? 'answer' then
    raise exception 'FAIL attempt items %', st;
  end if;
  perform public.save_answer(att, q1, '{"choice":["a"]}', false);
  perform public.save_answer(att, q2, '{"choice":["false"]}', false);
  perform public.submit_attempt(att);
  select count(*) into n from public.assessment_attempts where id = att and status = 'submitted'
    and score = 2 and max_score = 4;
  if n <> 1 then raise exception 'FAIL score'; end if;
  select count(*) into n from public.student_skills where student_id = sa and skill_id = sq and assessed_level is null;
  if n <> 1 then raise exception 'FAIL practice set an assessed level'; end if;
  rv := public.practice_test_review(pt);
  if jsonb_array_length(rv) <> 2 or rv -> 0 ->> 'quote' is null or (rv -> 0 ->> 'page')::int <> 2
     or rv -> 0 ->> 'material_title' <> 'DBMS paper' or (rv -> 1 ->> 'uncertain')::boolean is not true then
    raise exception 'FAIL review %', rv;
  end if;
  rv := public.attempt_review(att);
  select string_agg(x -> 'answer' -> 'correct' ->> 0, ',' order by x ->> 'n') into correct from jsonb_array_elements(rv) x;
  if correct is null then raise exception 'FAIL answers not revealed'; end if;
  ok := ok || 'attempt ';

  -- Deleting: taken tests stay; an untaken test goes with its questions
  failed := false;
  begin perform public.delete_practice_test(pt); exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL deleted a taken test'; end if;
  insert into public.practice_tests (student_id, title, material_ids, skill_ids, question_types,
    difficulty, question_count, duration_minutes)
  values (sa, 'Second', array[ma], array[sq], array['mcq_single'], 'hard', 3, 5) returning id into pt2;
  perform public.delete_practice_test(pt2);
  select count(*) into n from public.practice_tests where id = pt2; if n <> 0 then raise exception 'FAIL not deleted'; end if;
  execute 'reset role';
  select count(*) into n from public.ai_tasks where dedupe_key = 'item_generation:' || pt2 and status = 'cancelled';
  if n <> 1 then raise exception 'FAIL job not cancelled'; end if;
  ok := ok || 'delete ';

  -- Retry after a failure; another student can't
  update public.ai_tasks set status = 'failed', error = 'The AI''s answer didn''t pass checks' where id = task;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jb::text, true);
  failed := false;
  begin perform public.retry_practice_test(pt); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL B retried A test'; end if;
  perform set_config('request.jwt.claims', ja::text, true);
  perform public.retry_practice_test(pt);
  execute 'reset role';
  select count(*) into n from public.ai_tasks where id = task and status = 'queued';
  if n <> 1 then raise exception 'FAIL retry did not requeue'; end if;
  ok := ok || 'retry ';

  -- Removing a student removes their private questions too
  delete from auth.users where id = sa;
  select count(*) into n from public.questions where id in (q1, q2);
  if n <> 0 then raise exception 'FAIL private questions left after account removal'; end if;
  ok := ok || 'account_removal';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
