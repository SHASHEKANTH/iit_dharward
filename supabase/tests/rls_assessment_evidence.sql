-- Isolated SQL test only. Always rolls back.
do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  py uuid; mat uuid; exam uuid; att uuid; q uuid; st jsonb; ev jsonb; items jsonb;
  ja text; jb text; jad text;
begin
  insert into auth.users (id,email,raw_app_meta_data,raw_user_meta_data,aud,role) values
    (sa,'ev-a@test.invalid','{}','{}','authenticated','authenticated'),
    (sb,'ev-b@test.invalid','{}','{}','authenticated','authenticated'),
    (ad,'ev-admin@test.invalid','{"role":"admin"}','{}','authenticated','authenticated');
  select id into strict py from public.skills where name='Python';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::text;
  jad := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::text;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jad, true);
  insert into public.assessment_materials(uploaded_by,filename,kind,checksum,passages)
    values(ad,'test.txt','notes',repeat('a',64),'[{"text":"Lists are mutable.","location":"page 1"}]') returning id into mat;
  select jsonb_agg(jsonb_build_object('topic','Lists','prompt','What is mutable? Question '||i,
    'correct','a','explanation','Lists are mutable.','passage',0,'quote','Lists are mutable.',
    'options','[{"id":"a","text":"list"},{"id":"b","text":"str"},{"id":"c","text":"int"},{"id":"d","text":"tuple"}]'::jsonb))
    into items from generate_series(1,4) i;
  if has_function_privilege('authenticated','public.store_generated_exam(uuid,uuid,uuid,text,text,integer,jsonb,jsonb)','execute')
     or has_column_privilege('authenticated','public.questions','material_id','insert') then raise exception 'forged provenance'; end if;
  execute 'reset role';
  execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  exam:=public.store_generated_exam(ad,mat,py,'Technical','Python test',20,'{"model":"test","digest":"test"}',items);
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims',jad,true);
  begin
    update public.question_keys set explanation='edited' where question_id in
      (select question_id from public.assessment_items where assessment_id=exam);
    raise exception 'mutable draft';
  exception when raise_exception then
    if sqlerrm not like 'Regenerate%' then raise; end if;
  end;
  perform public.publish_generated_exam(exam);
  perform set_config('request.jwt.claims',ja,true);
  if exists(select from public.assessment_materials) or exists(select from public.question_keys)
    then raise exception 'private data exposed'; end if;
  if not exists(select from public.student_assessment_catalog() where id=exam) then raise exception 'missing catalog'; end if;
  begin
    perform public.create_practice(array[py],4,10,null,'en');
    raise exception 'graded keys exposed by practice';
  exception when raise_exception then
    if sqlerrm not like 'No approved practice%' then raise; end if;
  end;
  att:=public.start_graded_attempt(exam,'en');
  st:=public.attempt_state(att);
  if jsonb_array_length(st->'items') is distinct from 4 then raise exception 'bad exam state %',st; end if;
  for q in select (x->>'question_id')::uuid from jsonb_array_elements(st->'items') x loop
    begin
      perform public.save_answer(att,q,'{"choice":["z"]}',false);
      raise exception 'accepted invalid choice';
    exception when invalid_parameter_value then null; end;
    perform public.save_answer(att,q,'{"choice":["a"]}',false);
  end loop;
  perform public.submit_attempt(att);
  ev:=public.my_assessment_evidence()->'attempts'->0;
  if (ev#>>'{result,skills,0,level}')::int is distinct from 4
    or jsonb_array_length(ev->'answers') is distinct from 4
    or ev#>>'{answers,0,source}' is distinct from 'test.txt' then raise exception 'bad result %',ev; end if;
  perform set_config('request.jwt.claims',jb,true);
  if public.my_assessment_evidence()->'attempts' is distinct from '[]'::jsonb
     or exists(select from public.assessment_attempts where id=att) then raise exception 'student leak'; end if;
  att:=public.start_graded_attempt(exam,'en');
  perform public.save_answer(att,q,'{"choice":["b"]}',false);
  perform public.submit_attempt(att);
  ev:=public.my_assessment_evidence()->'attempts'->0;
  if ev#>>'{result,skills,0,level}' is not null or (ev#>>'{result,total,unanswered}')::int is distinct from 3
    then raise exception 'bad incomplete grade %',ev; end if;
  raise exception 'ALL PASSED (rolled back): assessment evidence';
end $test$;
