-- HI Skill · test for migration 12 (question bank, assessments, server-timed attempts)
-- One transaction, always rolled back by the final raise. Expected final message:
--   ALL PASSED (rolled back): ...
-- now() is fixed inside a transaction, so time passing is simulated by moving
-- deadlines into the past as the table owner.
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13, 17, 18 and 19) — ALL PASSED, 9 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  py uuid; sq uuid; q1 uuid; q2 uuid; q3 uuid; q4 uuid; q5 uuid; q6 uuid; asm uuid; sec uuid;
  att uuid; att_b uuid; pr uuid; pr2 uuid; n int; ok text := ''; failed boolean; st jsonb; res jsonb;
  probs text[]; labels text[]; lvl smallint; msg text;
  ja text; jb text; jad1 text; jad text; svc text := '{"role":"service_role"}';
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'as-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'as-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated'),
   (ad, 'as-admin@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  select id into py from public.skills where name = 'Python';
  select id into sq from public.skills where name = 'SQL';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  jad1 := json_build_object('sub',ad,'role','authenticated','aal','aal1','app_metadata',json_build_object('role','admin'))::text;
  jad := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text;

  -- 1. Marking rules (pure functions)
  if not app.is_correct('predict_output', '{"accepted":["[0, 2]"]}', '{"text":" [0,2] "}', null) then raise exception 'FAIL output spacing'; end if;
  if app.is_correct('predict_output', '{"accepted":["Hello"]}', '{"text":"hello"}', null) then raise exception 'FAIL output case'; end if;
  if not app.is_correct('short_answer', '{"accepted":["HAVING"]}', '{"text":"having."}', null) then raise exception 'FAIL short case'; end if;
  if not app.is_correct('short_answer', '{"accepted":["HAVING"]}', '{"text":"ಹ್ಯಾವಿಂಗ್"}', '["ಹ್ಯಾವಿಂಗ್"]') then raise exception 'FAIL kannada accepted'; end if;
  if not app.is_correct('numeric', '{"value":3.14,"tolerance":0.01}', '{"text":"3.145"}', null) then raise exception 'FAIL numeric tolerance'; end if;
  if app.is_correct('numeric', '{"value":12}', '{"text":"12 apples"}', null) then raise exception 'FAIL numeric junk'; end if;
  if not app.is_correct('mcq_multi', '{"correct":["a","c"]}', '{"choice":["c","a"]}', null) then raise exception 'FAIL multi order'; end if;
  if app.is_correct('mcq_multi', '{"correct":["a","c"]}', '{"choice":["a"]}', null) then raise exception 'FAIL multi partial'; end if;
  if app.answer_given('{"text":"  "}') or app.answer_given('{"choice":[]}') then raise exception 'FAIL blank counted'; end if;
  ok := ok || 'marking ';

  -- 2. Question bank: aal2 admins only; approval checks; approved content frozen
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jad1, true);
  begin
    insert into public.questions (skill_id, type, prompt, origin) values (py, 'numeric', 'x = ?', 'authored');
    raise exception 'FAIL aal1 admin wrote a question';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jad, true);
  insert into public.questions (skill_id, type, topic, difficulty, prompt, origin, source_ref, created_by)
    values (py, 'predict_output', 'Comprehensions', 'easy', 'What does print(sum([x*2 for x in range(4)])) print?',
            'kit_fixture', '{"item_id":"I001"}', ad) returning id into q1;
  insert into public.questions (skill_id, type, topic, prompt, options, origin, created_by)
    values (sq, 'mcq_single', 'Filtering', 'Which clause filters rows before grouping?',
            '[{"id":"a","text":"WHERE"},{"id":"b","text":"HAVING"},{"id":"c","text":"ORDER BY"}]', 'authored', ad)
    returning id into q2;
  insert into public.questions (skill_id, type, topic, difficulty, prompt, origin, created_by)
    values (sq, 'short_answer', 'Grouping', 'hard', 'Which clause filters groups after GROUP BY?', 'authored', ad)
    returning id into q3;
  insert into public.questions (skill_id, type, prompt, origin, created_by)
    values (py, 'numeric', 'What is len("hello")?', 'authored', ad) returning id into q4;
  insert into public.questions (skill_id, type, prompt, options, origin, created_by)
    values (py, 'true_false', 'Python lists are mutable.', '[{"id":"true","text":"True"},{"id":"false","text":"False"}]',
            'authored', ad) returning id into q5;
  insert into public.questions (skill_id, type, prompt, options, origin, created_by)
    values (sq, 'mcq_single', 'Pick one', '[{"id":"a","text":"Only option"}]', 'authored', ad) returning id into q6;
  begin
    insert into public.questions (skill_id, type, prompt, origin, created_by) values (py, 'numeric', 'What is x?', 'authored', ad);
    update public.questions set status = 'approved' where id = q4;
    raise exception 'FAIL admin approved by direct update';
  exception when insufficient_privilege then null; end;

  probs := public.question_problems(q2);
  if not ('No answer key' = any(probs)) then raise exception 'FAIL missing key not reported: %', probs; end if;
  begin perform public.admin_set_question_status(q2, 'approved'); raise exception 'FAIL approved without key';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  insert into public.question_keys (question_id, answer) values
    (q1, '{"accepted":["12"]}'), (q2, '{"correct":["a"]}'), (q3, '{"accepted":["HAVING"]}'),
    (q4, '{"value":5}'), (q5, '{"correct":["true"]}'), (q6, '{"correct":["z"]}');
  probs := public.question_problems(q6);
  if cardinality(probs) <> 2 then raise exception 'FAIL q6 problems %', probs; end if;
  perform public.admin_set_question_status(q, 'approved') from unnest(array[q1, q2, q3, q4, q5]) q;
  select count(*) into n from public.questions where status = 'approved' and id in (q1, q2, q3, q4, q5);
  if n <> 5 then raise exception 'FAIL approvals %', n; end if;
  begin update public.questions set prompt = 'Changed' where id = q2; raise exception 'FAIL approved question edited';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  begin update public.question_keys set answer = '{"correct":["b"]}' where question_id = q2; raise exception 'FAIL key edited';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  begin delete from public.questions where id = q2; raise exception 'FAIL approved question deleted';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  select count(*) into n from public.audit_logs where action = 'admin.question.approved' and subject_id = q2::text;
  if n <> 1 then raise exception 'FAIL approval not audited'; end if;
  ok := ok || 'bank ';

  -- 3. Translations and the assessment builder
  insert into public.assessments (title, languages, duration_minutes, min_items_for_level, created_by)
    values ('SQL and Python basics', array['en','kn'], 20, 1, ad) returning id into asm;
  insert into public.assessment_sections (assessment_id, ordinal, title) values (asm, 1, 'Core') returning id into sec;
  insert into public.assessment_items (section_id, assessment_id, question_id, ordinal)
    values (sec, asm, q1, 1), (sec, asm, q2, 2), (sec, asm, q3, 3);
  probs := public.assessment_problems(asm);
  if not ('Some questions have no approved kn translation' = any(probs)) then raise exception 'FAIL kn gap not reported %', probs; end if;
  insert into public.question_translations (question_id, language, prompt, options, accepted, method, source_version) values
    (q1, 'kn', 'print(sum([x*2 for x in range(4)])) ಏನನ್ನು ಮುದ್ರಿಸುತ್ತದೆ?', '[]', '[]', 'human', 1),
    (q2, 'kn', 'ಗುಂಪು ಮಾಡುವ ಮೊದಲು ಸಾಲುಗಳನ್ನು ಯಾವ ಕ್ಲಾಸ್ ಫಿಲ್ಟರ್ ಮಾಡುತ್ತದೆ?',
         '[{"id":"a","text":"WHERE"},{"id":"x","text":"HAVING"},{"id":"c","text":"ORDER BY"}]', '[]', 'human', 1),
    (q3, 'kn', 'GROUP BY ನಂತರ ಗುಂಪುಗಳನ್ನು ಯಾವ ಕ್ಲಾಸ್ ಫಿಲ್ಟರ್ ಮಾಡುತ್ತದೆ?', '[]', '["ಹ್ಯಾವಿಂಗ್"]', 'human', 1);
  begin perform public.admin_approve_translation(q2, 'kn'); raise exception 'FAIL mismatched options approved';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  update public.question_translations set options = '[{"id":"a","text":"WHERE"},{"id":"b","text":"HAVING"},{"id":"c","text":"ORDER BY"}]'
   where question_id = q2 and language = 'kn';
  perform public.admin_approve_translation(q, 'kn') from unnest(array[q1, q2, q3]) q;
  begin update public.question_translations set prompt = 'changed' where question_id = q1 and language = 'kn';
    raise exception 'FAIL approved translation edited';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  perform public.admin_set_assessment_status(asm, 'approved');
  begin update public.assessments set duration_minutes = 5 where id = asm; raise exception 'FAIL approved assessment edited';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  begin insert into public.assessment_items (section_id, assessment_id, question_id) values (sec, asm, q4);
    raise exception 'FAIL item added after approval';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  ok := ok || 'builder ';

  -- 4. Students see approved assessments, never the bank or keys
  perform set_config('request.jwt.claims', ja, true);
  insert into public.student_skills (student_id, skill_id, claimed_level) values (sa, py, 3);
  select count(*) into n from public.questions; if n <> 0 then raise exception 'FAIL student reads questions'; end if;
  select count(*) into n from public.question_keys; if n <> 0 then raise exception 'FAIL student reads keys'; end if;
  select count(*) into n from public.question_translations; if n <> 0 then raise exception 'FAIL student reads translations'; end if;
  select count(*) into n from public.assessment_items; if n <> 0 then raise exception 'FAIL student reads items'; end if;
  select count(*) into n from public.student_assessment_catalog() c where c.id = asm and c.available and c.question_count = 3;
  if n <> 1 then raise exception 'FAIL catalog'; end if;
  begin perform public.question_problems(q1); raise exception 'FAIL student ran admin check';
  exception when insufficient_privilege then null; end;
  begin perform public.start_graded_attempt(asm, 'hi'); raise exception 'FAIL unlisted language started';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  ok := ok || 'student_access ';

  -- 5. A graded attempt in Kannada, marked by the server
  att := public.start_graded_attempt(asm, 'kn');
  begin perform public.start_graded_attempt(asm, 'en'); raise exception 'FAIL second open attempt';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  st := public.attempt_state(att);
  if jsonb_array_length(st -> 'items') <> 3 or (st ->> 'remaining_seconds')::int <> 1200 then raise exception 'FAIL state %', st; end if;
  if st::text like '%accepted%' or st::text like '%correct%' then raise exception 'FAIL state leaks key'; end if;
  if not exists (select 1 from jsonb_array_elements(st -> 'items') i where i ->> 'prompt' like '%ಕ್ಲಾಸ್%') then
    raise exception 'FAIL Kannada prompt not served'; end if;
  begin perform public.pause_attempt(att, true); raise exception 'FAIL graded paused';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  begin perform public.save_answer(att, q4, '{"text":"5"}', false); raise exception 'FAIL answer for foreign question';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  perform public.save_answer(att, q1, '{"text":"12"}', false);
  perform public.save_answer(att, q2, '{"choice":["b"]}', true);
  perform public.save_answer(att, q2, '{"choice":["a"]}', false);
  perform public.save_answer(att, q3, '{"text":"ಹ್ಯಾವಿಂಗ್"}', false);
  begin perform public.attempt_review(att); raise exception 'FAIL review before submit';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  -- B can't touch A's attempt
  perform set_config('request.jwt.claims', jb, true);
  select count(*) into n from public.assessment_attempts; if n <> 0 then raise exception 'FAIL B sees A attempt'; end if;
  begin perform public.save_answer(att, q1, '{"text":"0"}', false); raise exception 'FAIL B answered for A';
  exception when insufficient_privilege then null; end;
  begin perform public.submit_attempt(att); raise exception 'FAIL B submitted for A';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ja, true);
  res := public.submit_attempt(att);
  if (res -> 'total' ->> 'correct')::int <> 3 or (res -> 'total' ->> 'percent')::numeric <> 100 then
    raise exception 'FAIL Kannada attempt scored %', res -> 'total'; end if;
  begin perform public.save_answer(att, q1, '{"text":"0"}', false); raise exception 'FAIL answer after submit';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  select state_labels, assessed_level into labels, lvl from public.student_skills where student_id = sa and skill_id = py;
  if not ('assessed' = any(labels)) or lvl <> 4 then raise exception 'FAIL Python assessed % %', labels, lvl; end if;
  insert into public.student_skills (student_id, skill_id, claimed_level) values (sa, sq, 2);
  select state_labels, assessed_level into labels, lvl from public.student_skills where student_id = sa and skill_id = sq;
  if not ('assessed' = any(labels)) or lvl <> 4 then raise exception 'FAIL later SQL claim not assessed % %', labels, lvl; end if;
  select count(*) into n from jsonb_array_elements(public.attempt_review(att)) r where r ->> 'answer' is not null;
  if n <> 3 then raise exception 'FAIL review keys'; end if;
  select count(*) into n from public.student_activity where kind = 'assessment_submitted'; if n <> 1 then raise exception 'FAIL activity'; end if;
  ok := ok || 'graded ';

  -- 6. One graded attempt until the retake date
  begin perform public.start_graded_attempt(asm, 'en'); raise exception 'FAIL retake allowed early';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
    if msg not like 'You can retake this assessment from%' then raise exception 'FAIL retake message: %', msg; end if;
  end;
  select count(*) into n from public.student_assessment_catalog() c where c.id = asm and not c.available and c.reason = 'retake_later';
  if n <> 1 then raise exception 'FAIL catalog retake state'; end if;
  ok := ok || 'retake ';

  -- 7. The server clock decides: late answers refused, expired attempts submitted
  perform set_config('request.jwt.claims', jb, true);
  insert into public.student_skills (student_id, skill_id, claimed_level) values (sb, py, 2);
  att_b := public.start_graded_attempt(asm, 'en');
  perform public.save_answer(att_b, q1, '{"text":"12"}', false);
  execute 'reset role';
  update public.assessment_attempts set deadline_at = now() - interval '10 seconds' where id = att_b;
  execute 'set local role authenticated';
  perform public.save_answer(att_b, q2, '{"choice":["b"]}', false);  -- inside the 15 s grace
  execute 'reset role';
  update public.assessment_attempts set deadline_at = now() - interval '1 minute' where id = att_b;
  execute 'set local role authenticated';
  begin perform public.save_answer(att_b, q3, '{"text":"HAVING"}', false); raise exception 'FAIL late answer saved';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  execute 'set local role service_role';
  perform set_config('request.jwt.claims', svc, true);
  n := public.worker_expire_attempts();
  if n <> 1 then raise exception 'FAIL worker expired %', n; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jb, true);
  st := public.attempt_state(att_b);
  if st ->> 'status' <> 'submitted' or not (st ->> 'auto_submitted')::boolean then raise exception 'FAIL expiry state %', st ->> 'status'; end if;
  if (st -> 'result' -> 'total' ->> 'correct')::int <> 1 or (st -> 'result' -> 'total' ->> 'unanswered')::int <> 1 then
    raise exception 'FAIL expiry marks %', st -> 'result' -> 'total'; end if;
  begin perform public.worker_expire_attempts(); raise exception 'FAIL student ran worker function';
  exception when insufficient_privilege then null; end;
  ok := ok || 'timing ';

  -- 8. Practice: unlimited, pausable, scheduled, never changes skill labels
  select assessed_level into lvl from public.student_skills where student_id = sb and skill_id = py;
  pr := public.create_practice(array[py], 3, 10, null, 'en');
  st := public.attempt_state(pr);
  if st ->> 'mode' <> 'practice' or jsonb_array_length(st -> 'items') <> 3 then raise exception 'FAIL practice items %', st; end if;
  perform public.pause_attempt(pr, true);
  begin perform public.save_answer(pr, q4, '{"text":"5"}', false); raise exception 'FAIL answer while paused';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  perform public.pause_attempt(pr, false);
  perform public.save_answer(pr, q4, '{"text":"5"}', false);
  res := public.submit_attempt(pr);
  if (res -> 'skills' -> 0 ->> 'level') is not null then raise exception 'FAIL practice produced a level'; end if;
  if (select assessed_level from public.student_skills where student_id = sb and skill_id = py) is distinct from lvl then
    raise exception 'FAIL practice changed skills'; end if;
  pr2 := public.create_practice(array[py], 2, null, now() + interval '2 days', 'en');
  if public.attempt_state(pr2) ->> 'status' <> 'scheduled' or public.attempt_state(pr2) -> 'items' <> 'null'::jsonb then
    raise exception 'FAIL scheduled practice exposed items'; end if;
  begin perform public.begin_attempt(pr2); raise exception 'FAIL scheduled practice started early';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  perform public.cancel_scheduled_practice(pr2);
  begin perform public.create_practice(array[py], 3, null, null, 'hi'); raise exception 'FAIL practice without hi questions';
  exception when raise_exception then
    get stacked diagnostics msg = message_text; if msg like 'FAIL%' then raise; end if;
  end;
  ok := ok || 'practice ';

  -- 9. Admin voids a failed attempt: labels recomputed, retake opens, audited
  perform set_config('request.jwt.claims', ja, true);
  begin perform public.admin_void_attempt(att, 'Network outage'); raise exception 'FAIL student voided';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jad, true);
  select count(*) into n from public.assessment_attempts where student_id in (sa, sb); if n <> 4 then raise exception 'FAIL admin attempts %', n; end if;
  perform public.admin_void_attempt(att, 'Network outage during the exam');
  select count(*) into n from public.audit_logs where action = 'admin.attempt.voided' and subject_id = att::text;
  if n <> 1 then raise exception 'FAIL void not audited'; end if;
  perform set_config('request.jwt.claims', ja, true);
  select state_labels, assessed_level into labels, lvl from public.student_skills where student_id = sa and skill_id = py;
  if 'assessed' = any(labels) or lvl is not null then raise exception 'FAIL void kept label % %', labels, lvl; end if;
  att := public.start_graded_attempt(asm, 'en');
  if att is null then raise exception 'FAIL retake after void'; end if;
  ok := ok || 'void';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
