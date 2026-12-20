-- HI Skill · migration 18: student study materials
-- Depends on migrations 1–13 only (not on 14–17).
--
-- Students upload notes, slides, textbooks and previous exam papers to a
-- private bucket. A worker job (type material_extract) reads the text page by
-- page, notes which pages need OCR, detects topics and pulls numbered questions
-- out of previous papers with their page numbers.
--
-- Rules:
-- * Only the owner (and an admin with MFA) can see a material, its text and
--   its questions. Recruiters never see study materials.
-- * Text, topics and questions are written only by the worker (service role).
-- * Processing status comes from the task queue: queued = Uploaded,
--   processing = Processing, completed = Completed, failed = Failed. A page
--   with no text layer when OCR isn't installed is recorded as "needs OCR".

-- ---------------------------------------------------------------------------
-- Task queue: a new task type and subject
-- ---------------------------------------------------------------------------
alter table public.ai_tasks drop constraint ai_tasks_type_check;
alter table public.ai_tasks add constraint ai_tasks_type_check check (type in (
  'evidence_extract', 'project_analysis', 'document_extract', 'skill_extraction',
  'evidence_evaluation', 'item_generation', 'answer_evaluation', 'practical_run',
  'practical_evaluation', 'viva_question', 'viva_evaluation', 'report_build', 'report_pdf',
  'job_import', 'job_requirements_extract', 'fairness_run', 'material_extract'));
alter table public.ai_tasks drop constraint ai_tasks_subject_type_check;
alter table public.ai_tasks add constraint ai_tasks_subject_type_check check (subject_type in (
  'project', 'document', 'attempt', 'report', 'job', 'system', 'material'));

-- ---------------------------------------------------------------------------
-- Materials
-- ---------------------------------------------------------------------------
create table public.study_materials (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null check (kind in
    ('notes', 'previous_paper', 'textbook', 'slides', 'assignment', 'syllabus', 'other')),
  subject text check (char_length(subject) between 1 and 120),
  course text check (char_length(course) between 1 and 120),
  semester smallint check (semester between 1 and 12),
  topic text check (char_length(topic) between 1 and 200),
  exam_year smallint check (exam_year between 1990 and 2100),
  skill_id uuid references public.skills (id),
  file_name text not null check (char_length(file_name) between 1 and 200
    and lower(file_name) ~ '\.(pdf|docx|pptx|txt|md)$'),
  storage_key text not null unique check (char_length(storage_key) <= 400),
  bytes integer not null check (bytes between 1 and 26214400),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (storage_key like student_id::text || '/materials/%')
);
create index study_materials_student_idx on public.study_materials (student_id, created_at desc);
create index study_materials_skill_idx on public.study_materials (skill_id);
create trigger study_materials_set_updated_at before update on public.study_materials
  for each row execute function app.set_updated_at();

-- What was read from a material, one row per material (replaced on each run).
create table public.material_extractions (
  material_id uuid primary key references public.study_materials (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  task_id uuid references public.ai_tasks (id) on delete set null,
  pages_total integer not null default 0 check (pages_total >= 0),
  pages_read integer not null default 0 check (pages_read >= 0),
  pages_needing_ocr integer[] not null default '{}',
  chars integer not null default 0,
  languages jsonb not null default '{}',
  needs_review boolean not null default false,
  topics jsonb not null default '[]',
  skipped jsonb not null default '[]',
  ocr_available boolean not null default false,
  extracted_at timestamptz not null default now()
);
create index material_extractions_student_idx on public.material_extractions (student_id);
create index material_extractions_task_idx on public.material_extractions (task_id);

create table public.material_chunks (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.study_materials (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  page integer check (page >= 1),
  line_start integer check (line_start >= 1),
  line_end integer check (line_end >= line_start),
  method text not null check (method in ('pdf', 'ocr', 'office', 'text')),
  content text not null check (char_length(content) between 1 and 12000)
);
create index material_chunks_material_idx on public.material_chunks (material_id, page, line_start);
create index material_chunks_student_idx on public.material_chunks (student_id);

-- Questions found in previous papers by numbering patterns (no AI involved).
create table public.material_questions (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.study_materials (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  number text not null check (char_length(number) between 1 and 20),
  page integer check (page >= 1),
  text text not null check (char_length(text) between 5 and 4000),
  marks numeric(5, 1) check (marks > 0 and marks <= 200),
  needs_review boolean not null default false,
  position integer not null check (position >= 0)
);
create index material_questions_material_idx on public.material_questions (material_id, position);
create index material_questions_student_idx on public.material_questions (student_id);

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.study_materials enable row level security;
alter table public.material_extractions enable row level security;
alter table public.material_chunks enable row level security;
alter table public.material_questions enable row level security;
revoke all on public.study_materials, public.material_extractions, public.material_chunks,
  public.material_questions from anon, authenticated;
grant select, delete on public.study_materials to authenticated;
grant insert (student_id, title, kind, subject, course, semester, topic, exam_year, skill_id,
  file_name, storage_key, bytes) on public.study_materials to authenticated;
grant update (title, kind, subject, course, semester, topic, exam_year, skill_id)
  on public.study_materials to authenticated;
grant select on public.material_extractions, public.material_chunks, public.material_questions
  to authenticated;

create policy study_materials_own_read on public.study_materials for select to authenticated
  using (student_id = app.uid() or app.is_admin());
create policy study_materials_own_insert on public.study_materials for insert to authenticated
  with check (student_id = app.uid() and app.is_student());
create policy study_materials_own_update on public.study_materials for update to authenticated
  using (student_id = app.uid() and app.is_student())
  with check (student_id = app.uid() and app.is_student());
create policy study_materials_own_delete on public.study_materials for delete to authenticated
  using (student_id = app.uid() and app.is_student());
create policy material_extractions_own_read on public.material_extractions for select
  to authenticated using (student_id = app.uid() or app.is_admin());
create policy material_chunks_own_read on public.material_chunks for select
  to authenticated using (student_id = app.uid() or app.is_admin());
create policy material_questions_own_read on public.material_questions for select
  to authenticated using (student_id = app.uid() or app.is_admin());

-- ---------------------------------------------------------------------------
-- Private storage: <student>/materials/<random>-<name>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-materials', 'study-materials', false, 26214400, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/markdown'])
on conflict (id) do nothing;

create policy study_materials_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select app.uid())::text);
create policy study_materials_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select app.uid())::text
    and (storage.foldername(name))[2] = 'materials' and app.is_student());
create policy study_materials_storage_delete on storage.objects for delete to authenticated
  using (bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = (select app.uid())::text);

-- ---------------------------------------------------------------------------
-- Queueing: on upload, on request after a failure, and cancel on delete
-- ---------------------------------------------------------------------------
create function app.on_material_created()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  task uuid;
begin
  insert into public.ai_tasks (type, subject_type, subject_id, owner_id, dedupe_key, stage)
  values ('material_extract', 'material', new.id, new.student_id,
          'material_extract:' || new.id, 'waiting')
  returning id into task;
  perform app.task_event(task, 'Queued after upload');
  return null;
end;
$$;
revoke all on function app.on_material_created() from public;
create trigger study_materials_enqueue after insert on public.study_materials
  for each row execute function app.on_material_created();

create function app.on_material_deleted()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_tasks set status = 'cancelled', stage = 'cancelled', locked_by = null,
         completed_at = now()
   where subject_type = 'material' and subject_id = old.id and status in ('queued', 'processing');
  return null;
end;
$$;
revoke all on function app.on_material_deleted() from public;
create trigger study_materials_cancel after delete on public.study_materials
  for each row execute function app.on_material_deleted();

-- Retry button: requeues a failed task. Students may retry 5 times a day.
create function public.retry_material_processing(p_material uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  retries int;
begin
  if not exists (select 1 from public.study_materials
                  where id = p_material and student_id = app.uid() and app.is_student()) then
    raise exception 'Material not found' using errcode = '42501';
  end if;
  select * into t from public.ai_tasks
   where dedupe_key = 'material_extract:' || p_material for update;
  if not found then
    raise exception 'This material has no processing job';
  end if;
  if t.status <> 'failed' then
    raise exception 'Only failed processing can be retried';
  end if;
  select count(*) into retries from public.ai_task_events
   where task_id = t.id and message = 'Retry requested by the student'
     and at > now() - interval '24 hours';
  if retries >= 5 then
    raise exception 'This material has been retried 5 times today. Try again tomorrow.';
  end if;
  update public.ai_tasks set status = 'queued', attempts = 0, run_after = now(), error = null,
         stage = 'waiting', progress = 0, locked_by = null, completed_at = null
   where id = t.id;
  perform app.task_event(t.id, 'Retry requested by the student');
  return t.id;
end;
$$;
revoke all on function public.retry_material_processing(uuid) from public, anon;
grant execute on function public.retry_material_processing(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Worker: save what was read (service role only)
-- ---------------------------------------------------------------------------
create function public.worker_complete_material(p_task uuid, p_result jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  m public.study_materials;
  c jsonb;
  q jsonb;
  n int := 0;
  nq int := 0;
  chars int := 0;
  ocr_pages int[];
begin
  select * into t from public.ai_tasks
   where id = p_task and status = 'processing' and type = 'material_extract' for update;
  if not found then
    raise exception 'Task is not running';
  end if;
  select * into m from public.study_materials where id = t.subject_id;
  if not found then
    raise exception 'The material no longer exists';
  end if;

  delete from public.material_chunks where material_id = m.id;
  delete from public.material_questions where material_id = m.id;

  for c in select * from jsonb_array_elements(coalesce(p_result->'chunks', '[]'::jsonb))
  loop
    insert into public.material_chunks (material_id, student_id, page, line_start, line_end,
      method, content)
    values (m.id, m.student_id, (c->>'page')::int, (c->>'line_start')::int,
      (c->>'line_end')::int, c->>'method', c->>'content');
    n := n + 1;
    chars := chars + char_length(c->>'content');
    if n > 1000 then
      raise exception 'Too many passages';
    end if;
  end loop;

  for q in select * from jsonb_array_elements(coalesce(p_result->'questions', '[]'::jsonb))
  loop
    insert into public.material_questions (material_id, student_id, number, page, text, marks,
      needs_review, position)
    values (m.id, m.student_id, left(q->>'number', 20), (q->>'page')::int,
      left(q->>'text', 4000), (q->>'marks')::numeric,
      coalesce((q->>'needs_review')::boolean, false), nq);
    nq := nq + 1;
    if nq > 500 then
      raise exception 'Too many questions';
    end if;
  end loop;

  select coalesce(array_agg(value::int order by value::int), '{}') into ocr_pages
    from jsonb_array_elements_text(coalesce(p_result->'pages_needing_ocr', '[]'::jsonb));

  insert into public.material_extractions (material_id, student_id, task_id, pages_total,
    pages_read, pages_needing_ocr, chars, languages, needs_review, topics, skipped,
    ocr_available, extracted_at)
  values (m.id, m.student_id, t.id, coalesce((p_result->>'pages_total')::int, 0),
    coalesce((p_result->>'pages_read')::int, 0), ocr_pages, chars,
    coalesce(p_result->'languages', '{}'::jsonb),
    coalesce((p_result->>'needs_review')::boolean, false),
    coalesce(p_result->'topics', '[]'::jsonb), coalesce(p_result->'skipped', '[]'::jsonb),
    coalesce((p_result->>'ocr_available')::boolean, false), now())
  on conflict (material_id) do update set task_id = excluded.task_id,
    pages_total = excluded.pages_total, pages_read = excluded.pages_read,
    pages_needing_ocr = excluded.pages_needing_ocr, chars = excluded.chars,
    languages = excluded.languages, needs_review = excluded.needs_review,
    topics = excluded.topics, skipped = excluded.skipped,
    ocr_available = excluded.ocr_available, extracted_at = excluded.extracted_at;

  update public.study_materials set processed_at = now() where id = m.id;
  update public.ai_tasks set status = 'completed', stage = 'done', progress = 100,
         locked_by = null, completed_at = now() where id = t.id;
  perform app.task_event(t.id, 'Read ' || n || ' passages and found ' || nq || ' questions'
    || case when cardinality(ocr_pages) > 0
            then '; ' || cardinality(ocr_pages) || ' page(s) need OCR' else '' end);
end;
$$;
revoke all on function public.worker_complete_material(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.worker_complete_material(uuid, jsonb) to service_role;
