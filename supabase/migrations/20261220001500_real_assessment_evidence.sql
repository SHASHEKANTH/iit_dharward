-- Admin-curated documents. Keep immutable extracted passages and the original
-- file checksum, never student resumes or private project files.
create table public.assessment_materials (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null references public.users(id),
  filename text not null check (length(filename) between 1 and 160),
  kind text not null check (kind in ('notes','paper')),
  checksum text not null check (checksum ~ '^[a-f0-9]{64}$'),
  passages jsonb not null check (jsonb_typeof(passages)='array' and jsonb_array_length(passages)>0),
  created_at timestamptz not null default now()
);
alter table public.assessment_materials enable row level security;
revoke all on public.assessment_materials from public, anon, authenticated;
grant select, insert on public.assessment_materials to authenticated;
create policy materials_admin on public.assessment_materials for all to authenticated
  using (app.is_admin()) with check (app.is_admin() and uploaded_by=auth.uid());

-- Existing question grants are column-specific. Only the backend can attach
-- provenance, so posting a source_ref object cannot manufacture a trusted draft.
alter table public.questions add column material_id uuid references public.assessment_materials(id);
revoke insert(material_id),update(material_id) on public.questions from authenticated, anon;
create index questions_material on public.questions(material_id);

create function public.store_generated_exam(p_admin uuid, p_material uuid, p_skill uuid,
  p_domain text, p_title text, p_minutes integer, p_model jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  material public.assessment_materials;
  exam uuid;
  section uuid;
  qid uuid;
  item jsonb;
  passage jsonb;
  n int := 0;
begin
  if not exists(select from public.users where id=p_admin and role='admin'
      and status='active' and data_origin='live') then raise insufficient_privilege; end if;
  select * into strict material from public.assessment_materials where id=p_material;
  if p_domain not in ('Technical','Aptitude','Reasoning')
     or jsonb_array_length(p_items) not between 4 and 12
     or coalesce(p_model->>'digest','')='' or coalesce(p_model->>'model','')=''
     or not exists(select from public.skills where id=p_skill and status='active')
  then raise exception 'Invalid generated exam'; end if;
  insert into public.assessments(title,created_by,duration_minutes,show_answers)
    values(p_title,p_admin,p_minutes,'never') returning id into exam;
  insert into public.assessment_sections(assessment_id,ordinal,title)
    values(exam,1,p_domain) returning id into section;
  for item in select * from jsonb_array_elements(p_items) loop
    n := n+1;
    passage := material.passages -> ((item->>'passage')::int);
    if passage is null or coalesce(length(item->>'quote'),0)<12
      or strpos(passage->>'text',item->>'quote')=0 then
      raise exception 'Source not located';
    end if;
    insert into public.questions(skill_id,type,topic,prompt,options,created_by,origin,material_id,source_ref)
      values(p_skill,'mcq_single',item->>'topic',item->>'prompt',item->'options',p_admin,
      'ai_draft',p_material,jsonb_build_object('location',passage->>'location','passage',item->'passage',
        'quote',item->>'quote','checksum',material.checksum,'domain',p_domain,'model',p_model))
      returning id into qid;
    insert into public.question_keys(question_id,answer,explanation)
      values(qid,jsonb_build_object('correct',jsonb_build_array(item->>'correct')),item->>'explanation');
    insert into public.assessment_items(assessment_id,section_id,ordinal,question_id)
      values(exam,section,n,qid);
  end loop;
  return exam;
end;
$$;
revoke all on function public.store_generated_exam(uuid,uuid,uuid,text,text,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.store_generated_exam(uuid,uuid,uuid,text,text,integer,jsonb,jsonb) to service_role;

create function app.sourced_exam(p_exam uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.assessment_items where assessment_id=p_exam)
    and not exists(select from public.assessment_items i join public.questions q on q.id=i.question_id
      where i.assessment_id=p_exam and (q.material_id is null or q.origin <> 'ai_draft'))
$$;
create function app.sourced_items(items jsonb) returns boolean
language sql stable security definer set search_path='' as $$
  select jsonb_array_length(items)>0 and not exists(
    select from jsonb_array_elements(items) e left join public.questions q on q.id=(e->>'q')::uuid
    where q.material_id is null or q.origin <> 'ai_draft')
$$;
revoke all on function app.sourced_exam(uuid),app.sourced_items(jsonb) from public;
grant execute on function app.sourced_exam(uuid),app.sourced_items(jsonb) to authenticated;

create function public.publish_generated_exam(p_exam uuid) returns void
language plpgsql security definer set search_path='' as $$
declare q uuid;
begin
  perform app.require_admin();
  perform from public.assessments where id=p_exam and status='draft' for update;
  if not found or not app.sourced_exam(p_exam) then raise exception 'No source-backed draft'; end if;
  for q in select question_id from public.assessment_items where assessment_id=p_exam loop
    perform public.admin_set_question_status(q,'approved');
  end loop;
  perform public.admin_set_assessment_status(p_exam,'approved');
end;
$$;
revoke all on function public.publish_generated_exam(uuid) from public,anon;
grant execute on function public.publish_generated_exam(uuid) to authenticated;

-- Filter labelled fixtures at the database boundary, including for administrators.
create policy users_live on public.users as restrictive for select using(data_origin='live');
create policy companies_live on public.companies as restrictive for select using(data_origin='live');
create policy jobs_live on public.jobs as restrictive for select using(data_origin='live'
  and exists(select from public.companies c where c.id=company_id));
create policy live_students on public.student_profiles as restrictive for select to authenticated
  using(exists(select from public.users u where u.id=user_id));
create policy live_recruiters on public.recruiter_profiles as restrictive for select to authenticated
  using(exists(select from public.users u where u.id=user_id)
        and exists(select from public.companies c where c.id=company_id));
create policy live_recruiter_accounts on public.recruiter_accounts as restrictive for select to authenticated
  using(exists(select from public.users u where u.id=user_id));
create policy real_questions on public.questions as restrictive for select using(origin <> 'kit_fixture');
create policy real_exams on public.assessments as restrictive for select to authenticated
  using(app.sourced_exam(id) or (app.is_admin() and status='draft'));
create policy real_attempts on public.assessment_attempts as restrictive for select to authenticated
  using(app.sourced_items(item_set) and exists(select from public.users u where u.id=student_id));
-- Do not depend on the public job listing policy for closed applications.
create function app.live_application(p_job uuid,p_student uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.jobs j
    join public.companies c on c.id=j.company_id join public.users u on u.id=p_student
    where j.id=p_job and j.data_origin='live' and c.data_origin='live' and u.data_origin='live'
      and (u.id=app.uid() or c.id=app.recruiter_company() or app.is_admin()))
$$;
revoke all on function app.live_application(uuid,uuid) from public;
grant execute on function app.live_application(uuid,uuid) to authenticated;
create policy live_applicants on public.job_applications as restrictive for select to authenticated
  using(app.live_application(job_id,student_id));
create function app.require_sourced_attempt() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.mode='graded' and (new.min_items_for_level < 4 or (
      (new.level_bands->>'1')::numeric > 0 and
      (new.level_bands->>'1')::numeric < (new.level_bands->>'2')::numeric and
      (new.level_bands->>'2')::numeric < (new.level_bands->>'3')::numeric and
      (new.level_bands->>'3')::numeric < (new.level_bands->>'4')::numeric and
      (new.level_bands->>'4')::numeric <= 100 and
      (new.level_bands - array['1','2','3','4'])='{}'::jsonb and
      new.level_bands ?& array['1','2','3','4']
    ) is not true) then raise exception 'Invalid level thresholds'; end if;
  if not app.sourced_items(new.item_set)
    or not exists(select from public.users where id=new.student_id and data_origin='live' and role='student')
    then raise exception 'Assessment lacks verified source material'; end if;
  return new;
end;
$$;
revoke all on function app.require_sourced_attempt() from public;
create trigger sourced_attempt before insert on public.assessment_attempts for each row
  execute function app.require_sourced_attempt();

-- Keep generated content and keys bound to their original reviewed source.
create function app.freeze_generated_content() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='questions' then
    if old.material_id is null then return new; end if;
  elsif not exists(select from public.questions where id=old.question_id and material_id is not null) then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Regenerate the question instead of editing model output';
end $$;
revoke all on function app.freeze_generated_content() from public;
create trigger freeze_generated_question before update of prompt,topic,options,type,skill_id,source_ref,origin,material_id
  on public.questions for each row execute function app.freeze_generated_content();
create trigger freeze_generated_key before update or delete on public.question_keys
  for each row execute function app.freeze_generated_content();

create function app.validate_generated_response() returns trigger
language plpgsql security definer set search_path='' as $$
declare opts jsonb;
begin
  if new.response is null then return new; end if;
  select options into opts from public.questions where id=new.question_id and material_id is not null;
  if found and not exists (
    select from jsonb_array_elements(opts) o
    where new.response=jsonb_build_object('choice',jsonb_build_array(o->>'id'))
  ) then raise exception 'Choose exactly one available option' using errcode='22023'; end if;
  return new;
end $$;
revoke all on function app.validate_generated_response() from public;
create trigger validate_generated_response before insert or update of response on public.attempt_answers
  for each row execute function app.validate_generated_response();

-- The authenticated student's own immutable answer trail, without answer keys.
create function public.my_assessment_evidence() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not app.is_student() then raise insufficient_privilege; end if;
  return (select jsonb_build_object('student',coalesce(u.display_name,u.id::text),
    'attempts',coalesce((select jsonb_agg(jsonb_build_object(
      'id',a.id,'title',a.title,'submitted_at',a.submitted_at,'mode',a.mode,'result',a.result,
      'answers',(select jsonb_agg(jsonb_build_object('id',q.id,'prompt',q.prompt,
        'topic',q.topic,'domain',q.source_ref->>'domain','skill_id',q.skill_id,'skill',s.name,
        'source',m.filename,'location',q.source_ref->>'location','checksum',m.checksum,
        'model',q.source_ref->'model'->>'model','response',aa.response,'options',q.options,
        'correct',aa.correct,'score',aa.score,'max',aa.max_score) order by q.id)
        from public.attempt_answers aa join public.questions q on q.id=aa.question_id
        join public.skills s on s.id=q.skill_id join public.assessment_materials m on m.id=q.material_id
        where aa.attempt_id=a.id))
      order by a.submitted_at desc,a.id) from public.assessment_attempts a
      where a.student_id=u.id and a.status='submitted' and app.sourced_items(a.item_set)),'[]'::jsonb))
    from public.users u where u.id=auth.uid() and u.data_origin='live');
end;
$$;
revoke all on function public.my_assessment_evidence() from public,anon;
grant execute on function public.my_assessment_evidence() to authenticated;


-- Keep the existing timer, marking and review rules. Filter security-definer paths too.
create or replace function public.student_assessment_catalog()
returns table (
  id uuid, title text, summary text, instructions text, languages text[], duration_minutes int,
  opens_at timestamptz, closes_at timestamptz, retake_days int, negative_fraction numeric,
  show_answers text, level_bands jsonb, min_items_for_level smallint, version smallint,
  question_count int, skills jsonb, open_attempt_id uuid, last_submitted_at timestamptz,
  next_available_at timestamptz, available boolean, reason text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  me uuid := app.uid();
begin
  if not app.is_student() then
    raise exception 'Only students can take assessments' using errcode = '42501';
  end if;
  return query
  select a.id, a.title, a.summary, a.instructions, a.languages, a.duration_minutes, a.opens_at, a.closes_at,
    a.retake_days, a.negative_fraction, a.show_answers, a.level_bands, a.min_items_for_level, a.version,
    (select coalesce(sum(case when s.draw_count is null then (select count(*) from public.assessment_items i
        where i.section_id = s.id) else least(s.draw_count, (select count(*) from public.assessment_items i
        where i.section_id = s.id)) end), 0)::int from public.assessment_sections s where s.assessment_id = a.id),
    (select coalesce(jsonb_agg(distinct jsonb_build_object('id', sk.id, 'name', sk.name)), '[]'::jsonb)
       from public.assessment_items i join public.questions q on q.id = i.question_id
       join public.skills sk on sk.id = q.skill_id where i.assessment_id = a.id),
    o.id, l.submitted_at, l.submitted_at + make_interval(days => a.retake_days),
    o.id is null and (a.opens_at is null or a.opens_at <= now()) and (a.closes_at is null or a.closes_at > now())
      and (l.submitted_at is null or l.submitted_at + make_interval(days => a.retake_days) <= now()),
    case
      when o.id is not null then 'in_progress'
      when a.opens_at > now() then 'not_open'
      when a.closes_at <= now() then 'closed'
      when l.submitted_at + make_interval(days => a.retake_days) > now() then 'retake_later'
    end
  from public.assessments a
  left join lateral (select x.id from public.assessment_attempts x where x.assessment_id = a.id
     and x.student_id = me and x.status in ('scheduled', 'in_progress', 'paused') limit 1) o on true
  left join lateral (select x.submitted_at from public.assessment_attempts x where x.assessment_id = a.id
     and x.student_id = me and x.mode = 'graded' and x.status = 'submitted' order by x.submitted_at desc limit 1)
     l on true
  where a.status = 'approved' and app.sourced_exam(a.id)
  order by a.title;
end;
$$;

create or replace function public.start_graded_attempt(p_assessment uuid, p_language text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := app.uid();
  a public.assessments;
  last_at timestamptz;
  prev uuid[];
  items jsonb := '[]'::jsonb;
  sec public.assessment_sections;
  picked uuid[];
  new_id uuid;
begin
  if not app.is_student() then
    raise exception 'Only students can take assessments' using errcode = '42501';
  end if;
  select * into a from public.assessments where id = p_assessment and status = 'approved' and app.sourced_exam(id);
  if not found then
    raise exception 'This assessment isn''t available';
  end if;
  if not (p_language = any(a.languages)) then
    raise exception 'This assessment isn''t offered in that language';
  end if;
  if (a.opens_at is not null and a.opens_at > now()) or (a.closes_at is not null and a.closes_at <= now()) then
    raise exception 'This assessment isn''t open right now';
  end if;
  if exists (select 1 from public.assessment_attempts where student_id = me and assessment_id = a.id
              and status in ('scheduled', 'in_progress', 'paused')) then
    raise exception 'You already have this assessment in progress';
  end if;
  select max(submitted_at) into last_at from public.assessment_attempts
   where student_id = me and assessment_id = a.id and mode = 'graded' and status = 'submitted';
  if last_at is not null and last_at + make_interval(days => a.retake_days) > now() then
    raise exception 'You can retake this assessment from %', to_char(last_at + make_interval(days => a.retake_days), 'DD Mon YYYY');
  end if;
  -- A retake prefers questions the student hasn't seen.
  select coalesce(array_agg(distinct (e ->> 'q')::uuid), '{}') into prev
    from public.assessment_attempts x, jsonb_array_elements(x.item_set) e
   where x.student_id = me and x.assessment_id = a.id;
  for sec in select * from public.assessment_sections where assessment_id = a.id order by ordinal loop
    select array_agg(question_id order by pos) into picked from (
      select d.question_id, case when a.shuffle_questions then random() else d.ordinal end pos
        from (select i.question_id, i.ordinal from public.assessment_items i where i.section_id = sec.id
               order by case when sec.draw_count is null then 0 else (i.question_id = any(prev))::int end, random()
               limit coalesce(sec.draw_count, 1000)) d) s;
    if picked is not null then
      items := items || app.draw_items(picked, sec.title, a.shuffle_options);
    end if;
  end loop;
  if jsonb_array_length(items) = 0 then
    raise exception 'This assessment has no questions';
  end if;
  insert into public.assessment_attempts (student_id, assessment_id, mode, status, title, language,
    duration_seconds, started_at, deadline_at, item_set, show_answers, negative_fraction, level_bands,
    min_items_for_level)
  values (me, a.id, 'graded', 'in_progress', a.title, p_language, a.duration_minutes * 60, now(),
    case when a.closes_at is null then now() + make_interval(mins => a.duration_minutes)
         else least(now() + make_interval(mins => a.duration_minutes), a.closes_at) end,
    items, a.show_answers, a.negative_fraction, a.level_bands, a.min_items_for_level)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.create_practice(p_skills uuid[], p_count int, p_minutes int, p_start timestamptz,
  p_language text default 'en')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := app.uid();
  picked uuid[];
  later boolean := p_start is not null and p_start > now() + interval '1 minute';
  new_id uuid;
begin
  if not app.is_student() then
    raise exception 'Only students can practise' using errcode = '42501';
  end if;
  if p_count is null or p_count not between 1 and 50 then
    raise exception 'Choose between 1 and 50 questions';
  end if;
  if p_minutes is not null and p_minutes not between 5 and 180 then
    raise exception 'Choose between 5 and 180 minutes, or no time limit';
  end if;
  if p_start is not null and p_start > now() + interval '30 days' then
    raise exception 'Practice can be scheduled up to 30 days ahead';
  end if;
  if p_language not in ('en', 'hi', 'kn') or coalesce(cardinality(p_skills), 0) = 0 then
    raise exception 'Choose at least one skill and a language';
  end if;
  select array_agg(id) into picked from (
    select q.id from public.questions q
     where q.status = 'approved' and q.material_id is not null and q.skill_id = any(p_skills)
       and not exists(select from public.assessment_items i join public.assessments a on a.id=i.assessment_id
          where i.question_id=q.id and a.status <> 'retired' and a.show_answers='never')
       and (q.language = p_language or exists (select 1 from public.question_translations tr
             where tr.question_id = q.id and tr.language = p_language and tr.status = 'approved'
               and tr.source_version = q.version))
     order by random() limit p_count) s;
  if picked is null then
    raise exception 'No approved practice questions are available for those skills in that language yet';
  end if;
  insert into public.assessment_attempts (student_id, mode, status, title, language, duration_seconds,
    scheduled_for, started_at, deadline_at, item_set, show_answers)
  values (me, 'practice', case when later then 'scheduled' else 'in_progress' end,
    'Practice: ' || (select string_agg(name, ', ' order by name) from public.skills where id = any(p_skills)),
    p_language, p_minutes * 60, case when later then p_start end,
    case when later then null else now() end,
    case when later or p_minutes is null then null else now() + make_interval(mins => p_minutes) end,
    app.draw_items(picked, 'Practice', true), 'after_submit')
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function app.own_attempt(p_attempt uuid)
returns public.assessment_attempts language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
begin
  select * into t from public.assessment_attempts where id = p_attempt and student_id = app.uid() and app.sourced_items(item_set);
  if not found or not app.is_student() then
    raise exception 'Attempt not found' using errcode = '42501';
  end if;
  if t.status = 'in_progress' and t.deadline_at < now() - interval '15 seconds' then
    perform app.finish_attempt(t.id, true);
    select * into t from public.assessment_attempts where id = p_attempt;
  end if;
  return t;
end;
$$;

create or replace function public.attempt_review(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
  reveal boolean;
begin
  select * into t from public.assessment_attempts where id = p_attempt and app.sourced_items(item_set)
     and (student_id = app.uid() or app.is_admin());
  if not found then
    raise exception 'Attempt not found' using errcode = '42501';
  end if;
  if t.status <> 'submitted' then
    raise exception 'Review opens after the attempt is submitted';
  end if;
  reveal := t.show_answers = 'after_submit' or app.is_admin();
  return (
    select coalesce(jsonb_agg(item || jsonb_build_object(
        'response', aa.response, 'correct', aa.correct, 'score', aa.score, 'max_score', aa.max_score,
        'topic', q.topic, 'difficulty', q.difficulty,
        'answer', case when reveal then k.answer end,
        'explanation', case when reveal then coalesce(tr.explanation, k.explanation) end)
      order by (item ->> 'n')::int), '[]'::jsonb)
    from jsonb_array_elements(app.attempt_items(t)) item
    join public.questions q on q.id = (item ->> 'question_id')::uuid
    left join public.question_keys k on k.question_id = q.id
    left join public.attempt_answers aa on aa.attempt_id = t.id and aa.question_id = q.id
    left join public.question_translations tr on tr.question_id = q.id and tr.language = t.language
      and tr.language <> q.language and tr.status = 'approved');
end;
$$;

create or replace function app.expire_attempts(p_student uuid default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  a uuid;
  n int := 0;
begin
  for a in select id from public.assessment_attempts
            where status = 'in_progress' and app.sourced_items(item_set) and deadline_at < now() - interval '15 seconds'
              and (p_student is null or student_id = p_student)
  loop
    perform app.finish_attempt(a, true);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function app.recompute_skill(p_student uuid, p_skill uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  lvl smallint;
  analysed boolean;
  a_level smallint;
  a_at timestamptz;
  a_id uuid;
  labels text[];
begin
  if not exists (select 1 from public.student_skills where student_id = p_student and skill_id = p_skill) then
    return;
  end if;
  select max(f.suggested_level) into lvl
    from public.evidence_findings f join public.projects p on p.id = f.project_id
   where f.student_id = p_student and f.skill_id = p_skill and f.kind = 'observation'
     and f.status in ('provisional', 'confirmed_by_student') and f.confidence in ('moderate', 'high')
     and f.suggested_level is not null and f.suggested_level >= 1 and p.status = 'submitted';
  select exists (
    select 1 from public.project_skills ps
      join public.project_analyses a on a.project_id = ps.project_id
     where ps.skill_id = p_skill and a.student_id = p_student) into analysed;
  select (s ->> 'level')::smallint, a.submitted_at, a.id into a_level, a_at, a_id
    from public.assessment_attempts a, jsonb_array_elements(a.result -> 'skills') s
   where a.student_id = p_student and a.mode = 'graded' and a.status = 'submitted'
     and app.sourced_items(a.item_set) and s ->> 'skill_id' = p_skill::text and s ->> 'level' is not null
   order by a.submitted_at desc, a.id limit 1;
  labels := array['claimed'];
  if lvl is not null then
    labels := array_append(labels, 'evidence_supported');
  elsif analysed then
    labels := array_append(labels, 'insufficient_evidence');
  end if;
  if a_id is not null then
    labels := array_append(labels, 'assessed');
  end if;
  update public.student_skills
     set evidence_level = lvl, state_labels = labels,
         assessed_level = a_level, assessed_at = a_at, assessed_attempt_id = a_id
   where student_id = p_student and skill_id = p_skill
     and (evidence_level, state_labels, assessed_level, assessed_attempt_id)
         is distinct from (lvl, labels, a_level, a_id);
end;
$$;

create or replace function app.finish_attempt(p_attempt uuid, p_auto boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
  it record;
  v_extra jsonb;
  v_ok boolean;
  v_given boolean;
  v_pts numeric;
  res jsonb;
  s uuid;
begin
  select * into t from public.assessment_attempts where id = p_attempt for update;
  if t.status not in ('in_progress', 'paused') then
    return;
  end if;
  for it in
    select q.id, q.type, q.marks, k.answer, aa.response
      from jsonb_array_elements(t.item_set) e
      join public.questions q on q.id = (e ->> 'q')::uuid
      left join public.question_keys k on k.question_id = q.id
      left join public.attempt_answers aa on aa.attempt_id = t.id and aa.question_id = q.id
  loop
    select tr.accepted into v_extra from public.question_translations tr
     where tr.question_id = it.id and tr.language = t.language and tr.status = 'approved';
    v_given := app.answer_given(it.response);
    v_ok := it.answer is not null and app.is_correct(it.type, it.answer, it.response, v_extra);
    v_pts := case when v_ok then it.marks when v_given then -it.marks * t.negative_fraction else 0 end;
    insert into public.attempt_answers (attempt_id, question_id, response, correct, score, max_score, saved_at)
    values (t.id, it.id, it.response, case when v_given then v_ok end, v_pts, it.marks, now())
    on conflict (attempt_id, question_id) do update
      set correct = excluded.correct, score = excluded.score, max_score = excluded.max_score;
  end loop;

  with rows as (
    select aa.*, q.skill_id, sk.name skill, coalesce(q.topic, 'General') topic, q.difficulty
      from public.attempt_answers aa
      join public.questions q on q.id = aa.question_id
      join public.skills sk on sk.id = q.skill_id
     where aa.attempt_id = t.id
  ), groups as (
    select 'skills' kind, skill_id::text gid, skill label, count(*) n,
           count(*) filter (where correct) n_correct, count(*) filter (where correct = false) n_wrong,
           count(*) filter (where correct is null) n_blank,
           greatest(sum(score), 0) pts, sum(max_score) mx from rows group by skill_id, skill
    union all
    select 'topics', topic, topic, count(*), count(*) filter (where correct), count(*) filter (where correct = false),
           count(*) filter (where correct is null), greatest(sum(score), 0), sum(max_score) from rows group by topic
    union all
    select 'difficulty', difficulty, difficulty, count(*), count(*) filter (where correct),
           count(*) filter (where correct = false), count(*) filter (where correct is null),
           greatest(sum(score), 0), sum(max_score) from rows group by difficulty
  ), shaped as (
    select kind, jsonb_build_object(
      'id', gid, 'label', label, 'count', n, 'correct', n_correct, 'incorrect', n_wrong, 'unanswered', n_blank,
      'score', pts, 'max', mx, 'percent', round(100 * pts / nullif(mx, 0), 1),
      'level', case when kind = 'skills' and t.mode = 'graded' and n_correct + n_wrong >= t.min_items_for_level then
        coalesce((select max(b.key::int) from jsonb_each_text(t.level_bands) b
                   where 100 * pts / nullif(mx, 0) >= b.value::numeric), 0) end,
      'confidence', case when n_correct+n_wrong < 8 then 'low' when n_correct+n_wrong < 16 then 'moderate' else 'high' end
    ) || case when kind = 'skills' then jsonb_build_object('skill_id', gid) else '{}'::jsonb end g
    from groups
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object('count', count(*), 'correct', count(*) filter (where correct),
        'incorrect', count(*) filter (where correct = false), 'unanswered', count(*) filter (where correct is null),
        'score', greatest(coalesce(sum(score), 0), 0), 'max', coalesce(sum(max_score), 0),
        'percent', round(100 * greatest(coalesce(sum(score), 0), 0) / nullif(sum(max_score), 0), 1)) from rows),
    'skills', coalesce((select jsonb_agg(g order by g ->> 'label') from shaped where kind = 'skills'), '[]'),
    'topics', coalesce((select jsonb_agg(g order by g ->> 'label') from shaped where kind = 'topics'), '[]'),
    'difficulty', coalesce((select jsonb_agg(g order by array_position(array['easy','medium','hard'], g ->> 'id'))
        from shaped where kind = 'difficulty'), '[]'),
    'level_bands', t.level_bands, 'min_items_for_level', t.min_items_for_level,
    'negative_fraction', t.negative_fraction)
  into res;

  update public.assessment_attempts
     set status = 'submitted', submitted_at = now(), auto_submitted = p_auto, paused_at = null,
         result = res, score = (res -> 'total' ->> 'score')::numeric, max_score = (res -> 'total' ->> 'max')::numeric
   where id = t.id;

  if t.mode = 'graded' then
    for s in select (g ->> 'skill_id')::uuid from jsonb_array_elements(res -> 'skills') g loop
      perform app.recompute_skill(t.student_id, s);
    end loop;
  end if;
end;
$$;

create or replace function app.uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from public.users u where u.id = auth.uid() and u.status = 'active' and u.data_origin='live'
$$;
create or replace function app.role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select u.role
  from public.users u
  where u.id = auth.uid()
    and u.status = 'active' and u.data_origin='live'
    and u.role::text = coalesce(auth.jwt() -> 'app_metadata' ->> 'role', 'student')
$$;
create or replace function app.recruiter_company()
returns uuid language sql stable security definer set search_path = ''
as $$
  select rp.company_id
  from public.recruiter_profiles rp
  join public.companies c on c.id = rp.company_id
  join public.recruiter_accounts ra on ra.user_id = rp.user_id
  where rp.user_id = auth.uid() and c.data_origin='live' and c.status <> 'suspended'
    and app.role() = 'recruiter'
    and auth.jwt() -> 'app_metadata' -> 'recruiter_password_set' = 'true'::jsonb
    and app.recruiter_session_allowed()
$$;

-- Rebuild only derived assessment labels. Historical attempts remain intact.
do $$
declare r record;
begin
  for r in select student_id, skill_id from public.student_skills where assessed_attempt_id is not null loop
    perform app.recompute_skill(r.student_id,r.skill_id);
  end loop;
end $$;
