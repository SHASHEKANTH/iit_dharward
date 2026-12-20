-- HI Skill · migration 19: practice tests built from a student's own study materials
-- Depends on migrations 1–13 and 18 (study materials). Not on 14–17.
--
-- A student chooses materials, topics, skills, difficulty, count, duration and
-- marks. A worker job (item_generation) asks the local AI model to draft
-- questions grounded in those materials. Every question keeps its source: the
-- material, the page and a quote that must appear word for word in that
-- passage, and whether it is based on an original exam question or new.
--
-- Rules:
-- * Generated questions are private to their student: status 'private', an
--   owner, origin 'student_generated'. Everything that picks questions for
--   other students (practice, graded assessments, admin approval) only takes
--   'approved' questions, and a check stops a private question ever becoming
--   approved. They can't be added to an assessment either.
-- * These tests are practice only. Practice attempts never set an assessed
--   level (finish_attempt only does that for graded attempts).
-- * The existing exam screen runs the test through the existing attempt
--   functions. It shows single-answer questions, so generation is limited to
--   single-answer multiple choice and true/false until written answers arrive.
-- * Answers the model wasn't sure of, and questions in Kannada or Hindi, are
--   flagged for review and shown as such.

-- ---------------------------------------------------------------------------
-- Private questions in the question bank
-- ---------------------------------------------------------------------------
alter table public.questions drop constraint questions_status_check;
alter table public.questions add constraint questions_status_check
  check (status in ('draft', 'approved', 'retired', 'private'));
alter table public.questions drop constraint questions_origin_check;
alter table public.questions add constraint questions_origin_check
  check (origin in ('kit_fixture', 'authored', 'ai_draft', 'extracted', 'student_generated'));
alter table public.questions add column owner_id uuid references public.users (id) on delete cascade;
alter table public.questions add constraint questions_private_owner check (
  (owner_id is not null) = (status = 'private')
  and (owner_id is not null) = (origin = 'student_generated'));
create index questions_owner_idx on public.questions (owner_id) where owner_id is not null;

-- A private question may be deleted (with its key) when its test is deleted
-- or its student's account is removed; nothing else about the guard changes.
create or replace function app.guard_question_change()
returns trigger language plpgsql set search_path = ''
as $$
declare
  q_status text;
begin
  if tg_table_name = 'questions' then
    if tg_op = 'DELETE' then
      if old.status not in ('draft', 'private') then
        raise exception 'Only a draft question can be deleted. Retire it instead.';
      end if;
      return old;
    end if;
    if old.status in ('approved', 'private') and (new.prompt, new.options, new.type, new.skill_id, new.marks,
        new.language, new.topic, new.difficulty) is distinct from (old.prompt, old.options, old.type,
        old.skill_id, old.marks, old.language, old.topic, old.difficulty) then
      raise exception 'An approved question can''t be edited. Create a new version instead.';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'A retired question stays retired.';
    end if;
    return new;
  end if;
  select status into q_status from public.questions where id = old.question_id;
  if tg_table_name = 'question_keys' then
    if tg_op = 'DELETE' and q_status = 'private' then
      return old;
    end if;
    if q_status is distinct from 'draft' and q_status is not null then
      raise exception 'The answer key of an approved question can''t be changed.';
    end if;
  elsif tg_table_name = 'question_translations' and old.status = 'approved' then
    if tg_op = 'DELETE' then
      if q_status is distinct from 'draft' and q_status is not null then
        raise exception 'An approved translation of an approved question can''t be deleted.';
      end if;
    elsif (new.prompt, new.options, new.explanation, new.accepted)
          is distinct from (old.prompt, old.options, old.explanation, old.accepted) then
      if q_status <> 'draft' then
        raise exception 'An approved translation can''t be edited. Create a new question version instead.';
      end if;
      new.status := 'draft';
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create function app.no_private_in_assessments()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.questions where id = new.question_id and status = 'private') then
    raise exception 'A student''s private practice question can''t be added to an assessment';
  end if;
  return new;
end;
$$;
revoke all on function app.no_private_in_assessments() from public;
create trigger assessment_items_no_private before insert or update of question_id
  on public.assessment_items for each row execute function app.no_private_in_assessments();

-- ---------------------------------------------------------------------------
-- Practice tests
-- ---------------------------------------------------------------------------
alter table public.ai_tasks drop constraint ai_tasks_subject_type_check;
alter table public.ai_tasks add constraint ai_tasks_subject_type_check check (subject_type in (
  'project', 'document', 'attempt', 'report', 'job', 'system', 'material', 'practice_test'));

create table public.practice_tests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  subject text check (char_length(subject) between 1 and 120),
  material_ids uuid[] not null check (cardinality(material_ids) between 1 and 10),
  topics text[] not null default '{}' check (cardinality(topics) <= 20),
  skill_ids uuid[] not null check (cardinality(skill_ids) between 1 and 10),
  question_types text[] not null check (cardinality(question_types) between 1 and 2
    and question_types <@ array['mcq_single', 'true_false']),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard', 'mixed')),
  question_count smallint not null check (question_count between 1 and 50),
  duration_minutes smallint not null check (duration_minutes between 1 and 300),
  marks_per_question numeric(4, 1) not null default 1 check (marks_per_question between 0.5 and 20),
  language text not null default 'en' check (language in ('en', 'hi', 'kn')),
  show_answers boolean not null default true,
  use_exam_questions boolean not null default true,
  generated_count smallint not null default 0,
  notes jsonb not null default '[]' check (jsonb_typeof(notes) = 'array'),
  model_ref jsonb,
  generated_at timestamptz,
  created_at timestamptz not null default now()
);
create index practice_tests_student_idx on public.practice_tests (student_id, created_at desc);

-- Each generated question and where it came from.
create table public.practice_test_questions (
  test_id uuid not null references public.practice_tests (id) on delete cascade,
  question_id uuid not null unique references public.questions (id) on delete cascade,
  position smallint not null check (position >= 0),
  material_id uuid references public.study_materials (id) on delete set null,
  material_title text not null,
  page integer check (page >= 1),
  line_start integer,
  chunk_id uuid references public.material_chunks (id) on delete set null,
  quote text not null check (char_length(quote) between 3 and 500),
  kind text not null check (kind in ('new', 'exam_based')),
  exam_question_id uuid references public.material_questions (id) on delete set null,
  exam_question_number text,
  uncertain boolean not null default false,
  needs_review boolean not null default false,
  primary key (test_id, position)
);
create index practice_test_questions_material_idx on public.practice_test_questions (material_id);
create index practice_test_questions_chunk_idx on public.practice_test_questions (chunk_id);
create index practice_test_questions_exam_idx on public.practice_test_questions (exam_question_id);

alter table public.assessment_attempts
  add column practice_test_id uuid references public.practice_tests (id) on delete set null;
create index assessment_attempts_practice_test_idx on public.assessment_attempts (practice_test_id);

alter table public.practice_tests enable row level security;
alter table public.practice_test_questions enable row level security;
revoke all on public.practice_tests, public.practice_test_questions from anon, authenticated;
grant select on public.practice_tests to authenticated;
grant insert (student_id, title, subject, material_ids, topics, skill_ids, question_types, difficulty,
  question_count, duration_minutes, marks_per_question, language, show_answers, use_exam_questions)
  on public.practice_tests to authenticated;
create policy practice_tests_own_read on public.practice_tests for select to authenticated
  using (student_id = app.uid() or app.is_admin());
create policy practice_tests_own_insert on public.practice_tests for insert to authenticated
  with check (student_id = app.uid() and app.is_student());
-- Question sources are read through practice_test_review only (after a submitted attempt).

-- Materials must be the student's own and already read; skills must be active.
create function app.check_practice_test()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from unnest(new.material_ids) m(id)
              where not exists (select 1 from public.study_materials s
                                  join public.material_extractions x on x.material_id = s.id
                                 where s.id = m.id and s.student_id = new.student_id and x.chars > 0)) then
    raise exception 'Choose your own materials that have finished processing' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.skill_ids) k(id)
              where not exists (select 1 from public.skills s where s.id = k.id and s.status = 'active')) then
    raise exception 'Choose skills from the skill library' using errcode = '23514';
  end if;
  new.material_ids := array(select distinct unnest(new.material_ids));
  new.skill_ids := array(select distinct unnest(new.skill_ids));
  new.topics := array(select distinct left(btrim(t), 120) from unnest(new.topics) t where btrim(t) <> '');
  return new;
end;
$$;
revoke all on function app.check_practice_test() from public;
create trigger practice_tests_check before insert on public.practice_tests
  for each row execute function app.check_practice_test();

create function app.on_practice_test_created()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  task uuid;
begin
  insert into public.ai_tasks (type, subject_type, subject_id, owner_id, dedupe_key, needs_ai, stage)
  values ('item_generation', 'practice_test', new.id, new.student_id,
          'item_generation:' || new.id, true, 'waiting')
  returning id into task;
  perform app.task_event(task, 'Queued: ' || new.question_count || ' questions requested');
  return null;
end;
$$;
revoke all on function app.on_practice_test_created() from public;
create trigger practice_tests_enqueue after insert on public.practice_tests
  for each row execute function app.on_practice_test_created();

-- ---------------------------------------------------------------------------
-- Student functions
-- ---------------------------------------------------------------------------
create function app.own_practice_test(p_test uuid)
returns public.practice_tests language plpgsql security definer set search_path = ''
as $$
declare
  p public.practice_tests;
begin
  select * into p from public.practice_tests where id = p_test and student_id = app.uid();
  if not found or not app.is_student() then
    raise exception 'Practice test not found' using errcode = '42501';
  end if;
  return p;
end;
$$;
revoke all on function app.own_practice_test(uuid) from public;

-- Starts an attempt on the existing exam screen. Question order and option
-- order are shuffled for each attempt.
create function public.start_practice_test(p_test uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.practice_tests := app.own_practice_test(p_test);
  picked uuid[];
  new_id uuid;
begin
  if p.generated_count = 0 then
    raise exception 'This test has no questions yet';
  end if;
  if exists (select 1 from public.assessment_attempts where practice_test_id = p.id
              and status in ('in_progress', 'paused')) then
    raise exception 'Finish or submit your open attempt at this test first';
  end if;
  select array_agg(question_id order by random()) into picked
    from public.practice_test_questions where test_id = p.id;
  insert into public.assessment_attempts (student_id, mode, status, title, language, duration_seconds,
    started_at, deadline_at, item_set, show_answers, practice_test_id)
  values (p.student_id, 'practice', 'in_progress', left('Practice: ' || p.title, 200), p.language,
    p.duration_minutes * 60, now(), now() + make_interval(mins => p.duration_minutes),
    app.draw_items(picked, 'Practice', true),
    case when p.show_answers then 'after_submit' else 'never' end, p.id)
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.start_practice_test(uuid) from public, anon;
grant execute on function public.start_practice_test(uuid) to authenticated;

-- Each question's source after an attempt has been submitted, so a student
-- can't read the questions before taking the test.
create function public.practice_test_review(p_test uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  p public.practice_tests := app.own_practice_test(p_test);
begin
  if not exists (select 1 from public.assessment_attempts where practice_test_id = p.id
                  and status = 'submitted') then
    raise exception 'Sources open after you submit an attempt at this test';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'question_id', q.id, 'prompt', q.prompt, 'topic', q.topic, 'difficulty', q.difficulty,
        'skill', s.name, 'material_title', ptq.material_title, 'material_id', ptq.material_id,
        'page', ptq.page, 'line_start', ptq.line_start, 'quote', ptq.quote, 'kind', ptq.kind,
        'exam_question_number', ptq.exam_question_number, 'uncertain', ptq.uncertain,
        'needs_review', ptq.needs_review) order by ptq.position), '[]'::jsonb)
    from public.practice_test_questions ptq
    join public.questions q on q.id = ptq.question_id
    join public.skills s on s.id = q.skill_id
    where ptq.test_id = p.id);
end;
$$;
revoke all on function public.practice_test_review(uuid) from public, anon;
grant execute on function public.practice_test_review(uuid) to authenticated;

-- Retry button for failed generation: at most 5 times a day per test.
create function public.retry_practice_test(p_test uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.practice_tests := app.own_practice_test(p_test);
  t public.ai_tasks;
begin
  select * into t from public.ai_tasks where dedupe_key = 'item_generation:' || p.id for update;
  if not found or t.status <> 'failed' then
    raise exception 'Only failed generation can be retried';
  end if;
  if (select count(*) from public.ai_task_events where task_id = t.id
        and message = 'Retry requested by the student' and at > now() - interval '24 hours') >= 5 then
    raise exception 'This test has been retried 5 times today. Try again tomorrow.';
  end if;
  update public.ai_tasks set status = 'queued', attempts = 0, run_after = now(), error = null,
         stage = 'waiting', progress = 0, locked_by = null, completed_at = null
   where id = t.id;
  perform app.task_event(t.id, 'Retry requested by the student');
  return t.id;
end;
$$;
revoke all on function public.retry_practice_test(uuid) from public, anon;
grant execute on function public.retry_practice_test(uuid) to authenticated;

-- A test that has never been taken can be deleted with its questions. Taken
-- tests stay, so past results keep the exact questions they were given.
create function public.delete_practice_test(p_test uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  p public.practice_tests := app.own_practice_test(p_test);
  ids uuid[];
begin
  if exists (select 1 from public.assessment_attempts where practice_test_id = p.id) then
    raise exception 'Tests you''ve taken are kept with your results';
  end if;
  select coalesce(array_agg(question_id), '{}') into ids
    from public.practice_test_questions where test_id = p.id;
  update public.ai_tasks set status = 'cancelled', stage = 'cancelled', locked_by = null, completed_at = now()
   where dedupe_key = 'item_generation:' || p.id and status in ('queued', 'processing');
  delete from public.practice_tests where id = p.id;
  delete from public.questions where id = any(ids) and status = 'private' and owner_id = p.student_id;
end;
$$;
revoke all on function public.delete_practice_test(uuid) from public, anon;
grant execute on function public.delete_practice_test(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Worker: save generated questions (service role only)
-- ---------------------------------------------------------------------------
create function app.squash(p text)
returns text language sql immutable set search_path = ''
as $$ select lower(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')) $$;

create function public.worker_complete_practice_test(p_task uuid, p_result jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  p public.practice_tests;
  item jsonb;
  c public.material_chunks;
  m public.study_materials;
  eq public.material_questions;
  qid uuid;
  n int := 0;
begin
  select * into t from public.ai_tasks
   where id = p_task and status = 'processing' and type = 'item_generation' for update;
  if not found then
    raise exception 'Task is not running';
  end if;
  select * into p from public.practice_tests where id = t.subject_id for update;
  if not found then
    raise exception 'The practice test no longer exists';
  end if;
  if p.generated_count > 0 then
    raise exception 'This test already has questions';
  end if;
  if jsonb_array_length(coalesce(p_result -> 'questions', '[]'::jsonb)) = 0 then
    raise exception 'No questions to save';
  end if;

  for item in select * from jsonb_array_elements(p_result -> 'questions')
  loop
    if n >= p.question_count then
      raise exception 'More questions than requested';
    end if;
    -- The source must be a passage of one of this test's materials, and the
    -- quote must appear in it word for word (ignoring case and spacing).
    select * into c from public.material_chunks where id = (item ->> 'chunk_id')::uuid;
    if not found or not c.material_id = any(p.material_ids) or c.student_id <> p.student_id then
      raise exception 'Question % cites a passage outside the chosen materials', n + 1;
    end if;
    if char_length(btrim(item ->> 'quote')) < 3
       or position(app.squash(item ->> 'quote') in app.squash(c.content)) = 0 then
      raise exception 'Question % quotes text that isn''t in its source passage', n + 1;
    end if;
    if not (item ->> 'skill_id')::uuid = any(p.skill_ids) then
      raise exception 'Question % is for a skill that wasn''t chosen', n + 1;
    end if;
    if not (item ->> 'type') = any(p.question_types) then
      raise exception 'Question % has a type that wasn''t chosen', n + 1;
    end if;
    eq := null;
    if item ->> 'exam_question_id' is not null then
      select * into eq from public.material_questions where id = (item ->> 'exam_question_id')::uuid;
      if not found or not eq.material_id = any(p.material_ids) then
        raise exception 'Question % refers to an exam question outside the chosen materials', n + 1;
      end if;
    end if;
    select * into m from public.study_materials where id = c.material_id;

    insert into public.questions (skill_id, type, topic, difficulty, language, prompt, options, marks,
      status, origin, owner_id, source_ref, created_by)
    values ((item ->> 'skill_id')::uuid, item ->> 'type', left(item ->> 'topic', 80), item ->> 'difficulty',
      p.language, item ->> 'prompt', item -> 'options', p.marks_per_question, 'private', 'student_generated',
      p.student_id, jsonb_build_object('practice_test', p.id, 'material_id', m.id, 'page', c.page,
        'kind', case when eq.id is null then 'new' else 'exam_based' end), p.student_id)
    returning id into qid;
    insert into public.question_keys (question_id, answer, explanation)
    values (qid, item -> 'answer', left(item ->> 'explanation', 4000));
    insert into public.practice_test_questions (test_id, question_id, position, material_id, material_title,
      page, line_start, chunk_id, quote, kind, exam_question_id, exam_question_number, uncertain, needs_review)
    values (p.id, qid, n, m.id, m.title, c.page, c.line_start, c.id, left(btrim(item ->> 'quote'), 500),
      case when eq.id is null then 'new' else 'exam_based' end, eq.id, eq.number,
      coalesce((item ->> 'uncertain')::boolean, false), coalesce((item ->> 'needs_review')::boolean, false));
    n := n + 1;
  end loop;

  update public.practice_tests set generated_count = n, generated_at = now(),
         notes = coalesce(p_result -> 'notes', '[]'::jsonb), model_ref = p_result -> 'model_ref'
   where id = p.id;
  update public.ai_tasks set status = 'completed', stage = 'done', progress = 100, locked_by = null,
         completed_at = now(), provider_meta = coalesce(p_result -> 'model_ref', '{}'::jsonb)
   where id = t.id;
  perform app.task_event(t.id, 'Saved ' || n || ' of ' || p.question_count || ' questions');
end;
$$;
revoke all on function public.worker_complete_practice_test(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.worker_complete_practice_test(uuid, jsonb) to service_role;
