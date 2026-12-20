-- HI Skill · test for migration 9 (task queue, extracted evidence, findings)
-- One transaction, always rolled back by the final raise. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13, 17 and 18) — ALL PASSED, 7 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  py uuid; sq uuid; pj uuid; other uuid; fa uuid; fb uuid; t1 uuid; t2 uuid; tid uuid;
  ch uuid; ch_other uuid; n int; ok text := ''; failed boolean; rec record;
  ja text; jb text; svc text := '{"role":"service_role"}';
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'tq-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'tq-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated');
  select id into py from public.skills where name = 'Python';
  select id into sq from public.skills where name = 'SQL';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;

  -- Student A: two claimed skills, a project linked to both, one file; B has a project too
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja, true);
  insert into public.student_skills (student_id, skill_id, claimed_level) values (sa, py, 3), (sa, sq, 2);
  insert into public.projects (student_id, title, personal_contribution) values (sa, 'Library app', 'I wrote the API')
    returning id into pj;
  insert into public.project_skills values (pj, py), (pj, sq);
  insert into public.project_files (project_id, student_id, file_name, storage_key, bytes)
    values (pj, sa, 'app.py', sa::text || '/' || pj::text || '/a-app.py', 120) returning id into fa;
  select count(*) into n from public.ai_tasks; if n <> 0 then raise exception 'FAIL task before submit'; end if;
  update public.projects set status = 'submitted' where id = pj;
  select count(*) into n from public.ai_tasks where subject_id = pj and type = 'evidence_extract' and status = 'queued';
  if n <> 1 then raise exception 'FAIL submit did not queue extraction'; end if;
  select count(*) into n from public.projects where id = pj and analysis_status = 'queued';
  if n <> 1 then raise exception 'FAIL project not marked queued'; end if;
  select public.request_project_analysis(pj) into tid;
  select count(*) into n from public.ai_tasks where subject_id = pj; if n <> 1 then raise exception 'FAIL request duplicated task'; end if;
  perform set_config('request.jwt.claims', jb, true);
  insert into public.projects (student_id, title) values (sb, 'B project') returning id into other;
  insert into public.project_files (project_id, student_id, file_name, storage_key, bytes)
    values (other, sb, 'b.py', sb::text || '/' || other::text || '/b.py', 10) returning id into fb;
  select count(*) into n from public.ai_tasks; if n <> 0 then raise exception 'FAIL B sees A task'; end if;
  failed := false;
  begin perform public.request_project_analysis(pj); exception when insufficient_privilege then failed := true; end;
  if not failed then raise exception 'FAIL B requested analysis of A project'; end if;
  ok := ok || 'queue ';

  -- Students can't call worker functions or write results
  perform set_config('request.jwt.claims', ja, true);
  begin perform public.worker_claim('x', array['evidence_extract']); raise exception 'FAIL student claimed';
  exception when insufficient_privilege then null; end;
  begin perform public.worker_heartbeat(gen_random_uuid()); raise exception 'FAIL student heartbeat';
  exception when insufficient_privilege then null; end;
  begin insert into public.evidence_findings (student_id, aspect, kind, statement, explanation, confidence)
    values (sa, 'technology', 'observation', 'x', 'y', 'high'); raise exception 'FAIL student wrote finding';
  exception when insufficient_privilege then null; end;
  begin update public.ai_tasks set status = 'completed' where subject_id = pj; raise exception 'FAIL student changed task';
  exception when insufficient_privilege then null; end;
  ok := ok || 'locked ';

  -- Worker: claim, progress, extraction with validation
  execute 'set local role service_role';
  perform set_config('request.jwt.claims', svc, true);
  select id into t1 from public.worker_claim('test-worker', array['evidence_extract']);
  if t1 is null then raise exception 'FAIL nothing claimed'; end if;
  select count(*) into n from public.ai_tasks where id = t1 and status = 'processing' and attempts = 1;
  if n <> 1 then raise exception 'FAIL claim state'; end if;
  select count(*) into n from public.worker_claim('second-worker', array['evidence_extract']);
  if n <> 0 then raise exception 'FAIL same task claimed twice'; end if;
  perform public.worker_progress(t1, 'reading', 40, 'Reading files');
  update public.ai_tasks set heartbeat_at = now() - interval '4 minutes' where id = t1;
  perform public.worker_heartbeat(t1);
  select count(*) into n from public.ai_tasks where id = t1 and heartbeat_at > now() - interval '1 minute';
  if n <> 1 then raise exception 'FAIL heartbeat'; end if;
  failed := false;
  begin
    perform public.worker_complete_extraction(t1, jsonb_build_object('chunks', jsonb_build_array(
      jsonb_build_object('file_id', fb, 'source_kind', 'file', 'path', 'b.py', 'method', 'text', 'content', 'x'))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL chunk from another project accepted'; end if;
  select public.worker_complete_extraction(t1, jsonb_build_object(
    'files_read', 2, 'repository_url', 'https://github.com/a/lib', 'commit_sha', repeat('a', 40),
    'skipped', '[{"path":"logo.png","reason":"OCR not installed"}]'::jsonb,
    'signals', '{"languages":{"Python":120}}'::jsonb,
    'chunks', jsonb_build_array(
      jsonb_build_object('file_id', fa, 'source_kind', 'file', 'path', 'app.py', 'method', 'text',
        'line_start', 1, 'line_end', 20, 'content', 'def borrow(book): ...'),
      jsonb_build_object('source_kind', 'repository', 'path', 'db/schema.sql', 'method', 'text',
        'commit_sha', repeat('a', 40), 'line_start', 1, 'line_end', 5, 'content', 'create table books (...)'))))
    into t2;
  select count(*) into n from public.evidence_chunks where project_id = pj; if n <> 2 then raise exception 'FAIL chunks %', n; end if;
  select count(*) into n from public.ai_tasks where id = t1 and status = 'completed'; if n <> 1 then raise exception 'FAIL extract not completed'; end if;
  select count(*) into n from public.ai_tasks where id = t2 and type = 'project_analysis' and needs_ai and status = 'queued';
  if n <> 1 then raise exception 'FAIL analysis not queued'; end if;
  ok := ok || 'extraction ';

  -- AI down: deferring keeps the attempt
  select id into tid from public.worker_claim('test-worker', array['project_analysis']);
  if tid is distinct from t2 then raise exception 'FAIL analysis claim'; end if;
  perform public.worker_defer(t2, 'The AI service is not running', 60);
  select count(*) into n from public.ai_tasks where id = t2 and status = 'queued' and attempts = 0
    and stage = 'waiting_for_ai' and run_after > now();
  if n <> 1 then raise exception 'FAIL defer state'; end if;
  select count(*) into n from public.worker_claim('test-worker', array['project_analysis']);
  if n <> 0 then raise exception 'FAIL deferred task claimed early'; end if;
  update public.ai_tasks set run_after = now() where id = t2;
  perform public.worker_claim('test-worker', array['project_analysis']);
  ok := ok || 'defer ';

  -- Analysis validation and saving
  select id into ch from public.evidence_chunks where project_id = pj and path = 'app.py';
  failed := false;
  begin
    perform public.worker_complete_analysis(t2, jsonb_build_object('summary', 'x', 'model_ref', '{"model":"m"}'::jsonb,
      'findings', jsonb_build_array(jsonb_build_object('aspect', 'skill', 'kind', 'observation', 'skill_id', py,
        'statement', 's', 'explanation', 'e', 'confidence', 'high', 'suggested_level', 4,
        'source_refs', jsonb_build_array(jsonb_build_object('chunk_id', gen_random_uuid()))))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL invented source accepted'; end if;
  failed := false;
  begin
    perform public.worker_complete_analysis(t2, jsonb_build_object('summary', 'x', 'model_ref', '{"model":"m"}'::jsonb,
      'findings', jsonb_build_array(jsonb_build_object('aspect', 'skill', 'kind', 'observation',
        'skill_id', (select id from public.skills where name = 'Java'),
        'statement', 's', 'explanation', 'e', 'confidence', 'high', 'suggested_level', 4))));
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL unlinked skill accepted'; end if;
  perform public.worker_complete_analysis(t2, jsonb_build_object(
    'summary', 'A small Flask library API with a SQL schema.', 'prompt_version', 'project-analysis-1',
    'limitations', '["Tests were not included"]'::jsonb, 'model_ref', '{"provider":"ollama","model":"m"}'::jsonb,
    'findings', jsonb_build_array(
      jsonb_build_object('aspect', 'skill', 'kind', 'observation', 'skill_id', py, 'statement', 'Writes Python functions',
        'explanation', 'borrow() handles the loan', 'confidence', 'moderate', 'suggested_level', 2,
        'source_refs', jsonb_build_array(jsonb_build_object('chunk_id', ch, 'quote', 'def borrow'))),
      jsonb_build_object('aspect', 'skill', 'kind', 'gap', 'skill_id', sq, 'statement', 'Only one table',
        'explanation', 'No queries were found', 'confidence', 'low', 'suggested_level', 1),
      jsonb_build_object('aspect', 'missing_evidence', 'kind', 'gap', 'statement', 'No tests',
        'explanation', 'No test files', 'confidence', 'high'))));
  select count(*) into n from public.evidence_findings where project_id = pj; if n <> 3 then raise exception 'FAIL findings %', n; end if;
  select count(*) into n from public.student_skills where student_id = sa and skill_id = py
    and evidence_level = 2 and state_labels = array['claimed','evidence_supported'];
  if n <> 1 then raise exception 'FAIL python not evidence-supported'; end if;
  select count(*) into n from public.student_skills where student_id = sa and skill_id = sq
    and evidence_level is null and state_labels = array['claimed','insufficient_evidence'];
  if n <> 1 then raise exception 'FAIL low-confidence gap set a level'; end if;
  select count(*) into n from public.projects where id = pj and analysis_status = 'done'; if n <> 1 then raise exception 'FAIL project not done'; end if;
  ok := ok || 'analysis ';

  -- Retries back off, then fail; a dead worker's task returns to the queue
  insert into public.ai_tasks (type, subject_type, subject_id, owner_id, dedupe_key)
    values ('report_build', 'system', gen_random_uuid(), null, 'test:retry') returning id into tid;
  perform public.worker_claim('w', array['report_build']);
  perform public.worker_fail(tid, 'boom', true);
  select count(*) into n from public.ai_tasks where id = tid and status = 'queued' and run_after > now() + interval '20 seconds';
  if n <> 1 then raise exception 'FAIL first retry backoff'; end if;
  update public.ai_tasks set attempts = 3, status = 'processing' where id = tid;
  perform public.worker_fail(tid, 'boom again', true);
  select count(*) into n from public.ai_tasks where id = tid and status = 'failed'; if n <> 1 then raise exception 'FAIL max attempts'; end if;
  update public.ai_tasks set status = 'processing', heartbeat_at = now() - interval '10 minutes' where id = tid;
  perform public.worker_claim('w', array['nothing']);
  select count(*) into n from public.ai_tasks where id = tid and status = 'queued' and stage = 'requeued';
  if n <> 1 then raise exception 'FAIL stale task not requeued'; end if;
  ok := ok || 'retries ';

  -- What each student can read afterwards
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja, true);
  select count(*) into n from public.evidence_findings; if n <> 3 then raise exception 'FAIL A findings visible %', n; end if;
  select count(*) into n from public.evidence_chunks; if n <> 2 then raise exception 'FAIL A chunks visible'; end if;
  select count(*) into n from public.ai_task_events e join public.ai_tasks t on t.id = e.task_id where t.subject_id = pj;
  if n < 6 then raise exception 'FAIL A task events %', n; end if;
  select count(*) into n from public.student_activity where kind = 'project_analysed'; if n <> 1 then raise exception 'FAIL activity'; end if;
  perform set_config('request.jwt.claims', jb, true);
  select count(*) into n from public.evidence_findings; if n <> 0 then raise exception 'FAIL B sees A findings'; end if;
  select count(*) into n from public.evidence_chunks; if n <> 0 then raise exception 'FAIL B sees A chunks'; end if;
  select count(*) into n from public.project_analyses; if n <> 0 then raise exception 'FAIL B sees A analysis'; end if;
  select count(*) into n from public.ai_task_events; if n <> 0 then raise exception 'FAIL B sees A events'; end if;
  ok := ok || 'visibility';

  raise exception 'ALL PASSED (rolled back): %', ok;
end
$test$;
