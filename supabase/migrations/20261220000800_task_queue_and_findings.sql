-- HI Skill · migration 9 · M2 background task queue, extracted evidence and findings
-- Applied to hi-skill-dev on 20 Dec 2026. Tested by supabase/tests/rls_task_queue.sql.
--
-- The worker never connects to Postgres directly. It calls the worker_* functions
-- below through the Supabase API with the secret key; they are granted to
-- service_role only, and each one checks what it is given before writing.

-- ---------------------------------------------------------------------------
-- Task queue
-- ---------------------------------------------------------------------------
create table public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in (
    'evidence_extract', 'project_analysis', 'document_extract', 'skill_extraction',
    'evidence_evaluation', 'item_generation', 'answer_evaluation', 'practical_run',
    'practical_evaluation', 'viva_question', 'viva_evaluation', 'report_build', 'report_pdf',
    'job_import', 'job_requirements_extract', 'fairness_run')),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'cancelled')),
  subject_type text not null check (subject_type in ('project', 'document', 'attempt', 'report', 'job', 'system')),
  subject_id uuid not null,
  owner_id uuid references public.users (id) on delete cascade,
  dedupe_key text not null unique check (char_length(dedupe_key) <= 200),
  needs_ai boolean not null default false,
  attempts smallint not null default 0,
  max_attempts smallint not null default 3 check (max_attempts between 1 and 10),
  run_after timestamptz not null default now(),
  heartbeat_at timestamptz,
  locked_by text check (char_length(locked_by) <= 80),
  stage text check (char_length(stage) <= 80),
  progress smallint not null default 0 check (progress between 0 and 100),
  error text check (char_length(error) <= 2000),
  provider_meta jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index ai_tasks_claim_idx on public.ai_tasks (status, run_after);
create index ai_tasks_subject_idx on public.ai_tasks (subject_type, subject_id);
create index ai_tasks_owner_idx on public.ai_tasks (owner_id);
create trigger ai_tasks_set_updated_at
  before update on public.ai_tasks
  for each row execute function app.set_updated_at();

create table public.ai_task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.ai_tasks (id) on delete cascade,
  at timestamptz not null default now(),
  status text not null,
  stage text,
  progress smallint,
  message text check (char_length(message) <= 2000)
);
create index ai_task_events_task_idx on public.ai_task_events (task_id, at);

create function app.task_event(p_task uuid, p_message text default null)
returns void language sql security definer set search_path = ''
as $$
  insert into public.ai_task_events (task_id, status, stage, progress, message)
  select id, status, stage, progress, left(p_message, 2000) from public.ai_tasks where id = p_task
$$;
revoke all on function app.task_event(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- What the worker read from a project, and what analysis found
-- ---------------------------------------------------------------------------
create table public.project_extractions (
  project_id uuid primary key references public.projects (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  task_id uuid references public.ai_tasks (id) on delete set null,
  repository_url text,
  commit_sha text check (commit_sha ~ '^[0-9a-f]{40}$'),
  files_read integer not null default 0,
  chunks integer not null default 0,
  chars integer not null default 0,
  skipped jsonb not null default '[]' check (jsonb_typeof(skipped) = 'array'),
  signals jsonb not null default '{}' check (jsonb_typeof(signals) = 'object'),
  extracted_at timestamptz not null default now()
);

create table public.evidence_chunks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  file_id uuid references public.project_files (id) on delete cascade,
  source_kind text not null check (source_kind in ('file', 'repository', 'description')),
  path text not null check (char_length(path) between 1 and 400),
  commit_sha text check (commit_sha ~ '^[0-9a-f]{40}$'),
  page integer check (page > 0),
  line_start integer check (line_start > 0),
  line_end integer check (line_end >= line_start),
  method text not null check (method in ('text', 'pdf', 'ocr', 'office', 'notebook', 'form')),
  content text not null check (char_length(content) between 1 and 20000),
  is_contribution boolean not null default true,
  created_at timestamptz not null default now()
);
create index evidence_chunks_project_idx on public.evidence_chunks (project_id);
create index evidence_chunks_student_idx on public.evidence_chunks (student_id);
create index evidence_chunks_file_idx on public.evidence_chunks (file_id);

create table public.project_analyses (
  project_id uuid primary key references public.projects (id) on delete cascade,
  student_id uuid not null references public.users (id) on delete cascade,
  task_id uuid references public.ai_tasks (id) on delete set null,
  summary text not null check (char_length(summary) between 1 and 2000),
  limitations text[] not null default '{}',
  model_ref jsonb not null check (jsonb_typeof(model_ref) = 'object'),
  prompt_version text not null check (char_length(prompt_version) <= 40),
  created_at timestamptz not null default now()
);

create table public.evidence_findings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  skill_id uuid references public.skills (id),
  aspect text not null check (aspect in ('skill', 'technology', 'architecture', 'code_quality',
    'complexity', 'problem_solving', 'implementation', 'missing_evidence', 'inconsistency')),
  kind text not null check (kind in ('observation', 'gap', 'contradiction')),
  statement text not null check (char_length(statement) between 1 and 600),
  explanation text not null check (char_length(explanation) between 1 and 1500),
  suggested_level smallint check (suggested_level between 0 and 4),
  confidence text not null check (confidence in ('low', 'moderate', 'high')),
  confidence_reason text check (char_length(confidence_reason) <= 600),
  limitation text check (char_length(limitation) <= 600),
  source_refs jsonb not null default '[]' check (jsonb_typeof(source_refs) = 'array'),
  produced_by text not null default 'ai' check (produced_by in ('ai', 'human')),
  model_ref jsonb,
  task_id uuid references public.ai_tasks (id) on delete set null,
  status text not null default 'provisional'
    check (status in ('provisional', 'confirmed_by_student', 'disputed', 'withdrawn')),
  created_at timestamptz not null default now(),
  check (skill_id is not null or aspect <> 'skill'),
  check (suggested_level is null or skill_id is not null)
);
create index evidence_findings_skill_idx on public.evidence_findings (student_id, skill_id);
create index evidence_findings_project_idx on public.evidence_findings (project_id);
create index evidence_findings_skill_fk_idx on public.evidence_findings (skill_id);

-- Read access: the student sees everything about their own work; admins see all.
alter table public.ai_tasks enable row level security;
alter table public.ai_task_events enable row level security;
alter table public.project_extractions enable row level security;
alter table public.evidence_chunks enable row level security;
alter table public.project_analyses enable row level security;
alter table public.evidence_findings enable row level security;
revoke all on public.ai_tasks, public.ai_task_events, public.project_extractions,
  public.evidence_chunks, public.project_analyses, public.evidence_findings from anon, authenticated;
grant select on public.ai_tasks, public.ai_task_events, public.project_extractions,
  public.evidence_chunks, public.project_analyses, public.evidence_findings to authenticated;

create policy ai_tasks_read on public.ai_tasks
  for select to authenticated using (owner_id = app.uid() or app.is_admin());
create policy ai_task_events_read on public.ai_task_events
  for select to authenticated using (exists (
    select 1 from public.ai_tasks t where t.id = task_id and (t.owner_id = app.uid() or app.is_admin())));
create policy project_extractions_read on public.project_extractions
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy evidence_chunks_read on public.evidence_chunks
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy project_analyses_read on public.project_analyses
  for select to authenticated using (student_id = app.uid() or app.is_admin());
create policy evidence_findings_read on public.evidence_findings
  for select to authenticated using (student_id = app.uid() or app.is_admin());

-- ---------------------------------------------------------------------------
-- Queueing analysis: automatically on submit, or on request for older projects
-- ---------------------------------------------------------------------------
create function app.enqueue_project_extraction(p_project uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  task uuid;
  owner uuid;
begin
  select student_id into owner from public.projects where id = p_project and status = 'submitted';
  if owner is null then
    return null;
  end if;
  insert into public.ai_tasks (type, subject_type, subject_id, owner_id, dedupe_key, stage)
  values ('evidence_extract', 'project', p_project, owner, 'evidence_extract:' || p_project, 'waiting')
  on conflict (dedupe_key) do nothing
  returning id into task;
  if task is not null then
    perform app.task_event(task, 'Queued after submission');
    update public.projects set analysis_status = 'queued' where id = p_project;
  end if;
  return task;
end;
$$;
revoke all on function app.enqueue_project_extraction(uuid) from public;

create function app.on_project_submitted()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'submitted' and old.status = 'draft' then
    perform app.enqueue_project_extraction(new.id);
  end if;
  return null;
end;
$$;
revoke all on function app.on_project_submitted() from public;
create trigger projects_enqueue_analysis
  after update of status on public.projects
  for each row execute function app.on_project_submitted();

-- For projects submitted before analysis existed, and for a failed analysis.
create function public.request_project_analysis(p_project uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.projects;
  existing public.ai_tasks;
  task uuid;
begin
  select * into p from public.projects
   where id = p_project and student_id = app.uid() and app.is_student();
  if not found then
    raise exception 'Project not found' using errcode = '42501';
  end if;
  if p.status <> 'submitted' then
    raise exception 'Submit the project first';
  end if;
  select * into existing from public.ai_tasks
   where subject_type = 'project' and subject_id = p_project
     and status in ('queued', 'processing') limit 1;
  if found then
    return existing.id;
  end if;
  -- A failed task may be requeued once a day by the student; admins can retry any time.
  select * into existing from public.ai_tasks
   where dedupe_key in ('evidence_extract:' || p_project, 'project_analysis:' || p_project)
     and status = 'failed' order by updated_at desc limit 1;
  if found then
    if existing.updated_at > now() - interval '24 hours' then
      raise exception 'This analysis failed recently. Try again tomorrow, or contact support.';
    end if;
    update public.ai_tasks set status = 'queued', attempts = 0, run_after = now(), error = null,
      stage = 'waiting', locked_by = null where id = existing.id;
    perform app.task_event(existing.id, 'Requested again by the student');
    update public.projects set analysis_status = 'queued' where id = p_project;
    return existing.id;
  end if;
  task := app.enqueue_project_extraction(p_project);
  if task is null then
    raise exception 'Analysis has already run for this version';
  end if;
  return task;
end;
$$;
revoke all on function public.request_project_analysis(uuid) from public, anon;
grant execute on function public.request_project_analysis(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Worker functions (service_role only)
-- ---------------------------------------------------------------------------
create function public.worker_claim(p_worker text, p_types text[])
returns setof public.ai_tasks language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  stale public.ai_tasks;
begin
  -- A task whose worker stopped sending heartbeats goes back to the queue.
  for stale in
    update public.ai_tasks set status = 'queued', locked_by = null, stage = 'requeued'
     where status = 'processing' and heartbeat_at < now() - interval '5 minutes'
    returning *
  loop
    perform app.task_event(stale.id, 'Worker stopped responding; returned to the queue');
  end loop;

  update public.ai_tasks a
     set status = 'processing', attempts = a.attempts + 1, heartbeat_at = now(),
         locked_by = left(p_worker, 80), stage = 'started', progress = 0, error = null
   where a.id = (
     select id from public.ai_tasks
      where status = 'queued' and run_after <= now() and type = any(p_types)
      order by run_after, created_at
      limit 1
      for update skip locked)
  returning a.* into t;
  if t.id is null then
    return;
  end if;
  perform app.task_event(t.id, 'Started, attempt ' || t.attempts);
  if t.subject_type = 'project' then
    update public.projects set analysis_status = 'running' where id = t.subject_id;
  end if;
  return next t;
end;
$$;

create function public.worker_progress(p_task uuid, p_stage text, p_progress int, p_message text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_tasks set heartbeat_at = now(), stage = left(p_stage, 80),
         progress = least(greatest(p_progress, 0), 100)
   where id = p_task and status = 'processing';
  if not found then
    raise exception 'Task is not running';
  end if;
  if p_message is not null then
    perform app.task_event(p_task, p_message);
  end if;
end;
$$;

-- The AI service is down: put the task back without using up an attempt.
create function public.worker_defer(p_task uuid, p_reason text, p_seconds int)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
begin
  update public.ai_tasks set status = 'queued', attempts = greatest(attempts - 1, 0),
         run_after = now() + make_interval(secs => least(greatest(p_seconds, 30), 3600)),
         stage = 'waiting_for_ai', locked_by = null, error = left(p_reason, 2000)
   where id = p_task and status = 'processing'
  returning * into t;
  if t.id is null then
    raise exception 'Task is not running';
  end if;
  if t.subject_type = 'project' then
    update public.projects set analysis_status = 'queued' where id = t.subject_id;
  end if;
  -- One event per wait, not one per retry.
  if not exists (select 1 from public.ai_task_events e where e.task_id = p_task
                  and e.stage = 'waiting_for_ai' and e.at > now() - interval '1 hour') then
    perform app.task_event(p_task, p_reason);
  end if;
end;
$$;

create function public.worker_fail(p_task uuid, p_error text, p_retryable boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  backoff interval;
begin
  select * into t from public.ai_tasks where id = p_task and status = 'processing' for update;
  if not found then
    raise exception 'Task is not running';
  end if;
  if p_retryable and t.attempts < t.max_attempts then
    backoff := case t.attempts when 1 then interval '30 seconds' when 2 then interval '2 minutes'
                               else interval '10 minutes' end;
    update public.ai_tasks set status = 'queued', run_after = now() + backoff, locked_by = null,
           stage = 'retrying', error = left(p_error, 2000) where id = p_task;
    perform app.task_event(p_task, 'Will retry: ' || left(p_error, 1500));
    if t.subject_type = 'project' then
      update public.projects set analysis_status = 'queued' where id = t.subject_id;
    end if;
  else
    update public.ai_tasks set status = 'failed', locked_by = null, stage = 'failed',
           error = left(p_error, 2000), completed_at = now() where id = p_task;
    perform app.task_event(p_task, left(p_error, 2000));
    if t.subject_type = 'project' then
      update public.projects set analysis_status = 'failed' where id = t.subject_id;
    end if;
  end if;
end;
$$;

-- Saves what was read from a project (replacing any earlier run) and queues the AI step.
create function public.worker_complete_extraction(p_task uuid, p_result jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  p public.projects;
  c jsonb;
  n int := 0;
  chars int := 0;
  next_task uuid;
begin
  select * into t from public.ai_tasks
   where id = p_task and status = 'processing' and type = 'evidence_extract' for update;
  if not found then
    raise exception 'Task is not running';
  end if;
  select * into p from public.projects where id = t.subject_id;

  delete from public.evidence_chunks where project_id = p.id;
  for c in select * from jsonb_array_elements(coalesce(p_result->'chunks', '[]'::jsonb))
  loop
    if c->>'file_id' is not null and not exists (
      select 1 from public.project_files f where f.id = (c->>'file_id')::uuid and f.project_id = p.id) then
      raise exception 'Chunk refers to a file outside this project';
    end if;
    insert into public.evidence_chunks (project_id, student_id, file_id, source_kind, path, commit_sha,
      page, line_start, line_end, method, content, is_contribution)
    values (p.id, p.student_id, (c->>'file_id')::uuid, c->>'source_kind', c->>'path', c->>'commit_sha',
      (c->>'page')::int, (c->>'line_start')::int, (c->>'line_end')::int, c->>'method', c->>'content',
      coalesce((c->>'is_contribution')::boolean, true));
    n := n + 1;
    chars := chars + char_length(c->>'content');
    if n > 400 then
      raise exception 'Too many chunks';
    end if;
  end loop;

  insert into public.project_extractions (project_id, student_id, task_id, repository_url, commit_sha,
    files_read, chunks, chars, skipped, signals, extracted_at)
  values (p.id, p.student_id, t.id, p_result->>'repository_url', p_result->>'commit_sha',
    coalesce((p_result->>'files_read')::int, 0), n, chars,
    coalesce(p_result->'skipped', '[]'::jsonb), coalesce(p_result->'signals', '{}'::jsonb), now())
  on conflict (project_id) do update set task_id = excluded.task_id,
    repository_url = excluded.repository_url, commit_sha = excluded.commit_sha,
    files_read = excluded.files_read, chunks = excluded.chunks, chars = excluded.chars,
    skipped = excluded.skipped, signals = excluded.signals, extracted_at = excluded.extracted_at;

  update public.ai_tasks set status = 'completed', stage = 'done', progress = 100, locked_by = null,
         completed_at = now(), provider_meta = coalesce(p_result->'meta', '{}'::jsonb) where id = t.id;
  perform app.task_event(t.id, 'Read ' || n || ' passages from ' || coalesce(p_result->>'files_read', '0') || ' sources');

  insert into public.ai_tasks (type, subject_type, subject_id, owner_id, dedupe_key, needs_ai, stage)
  values ('project_analysis', 'project', p.id, p.student_id, 'project_analysis:' || p.id, true, 'waiting')
  on conflict (dedupe_key) do update set status = 'queued', attempts = 0, run_after = now(),
    error = null, stage = 'waiting', locked_by = null
  returning id into next_task;
  perform app.task_event(next_task, 'Queued after reading the evidence');
  update public.projects set analysis_status = 'queued' where id = p.id;
  return next_task;
end;
$$;

-- Recomputes a claimed skill's evidence level and labels from findings.
-- Only moderate or high confidence observations set a level, and prerequisites
-- are never awarded by association: a finding counts only for its own skill.
create function app.recompute_skill(p_student uuid, p_skill uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  lvl smallint;
  analysed boolean;
  labels text[];
  old_labels text[];
begin
  select state_labels into old_labels from public.student_skills
   where student_id = p_student and skill_id = p_skill;
  if not found then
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
  labels := array['claimed'];
  if lvl is not null then
    labels := array_append(labels, 'evidence_supported');
  elsif analysed then
    labels := array_append(labels, 'insufficient_evidence');
  end if;
  if 'assessed' = any(old_labels) then
    labels := array_append(labels, 'assessed');
  end if;
  update public.student_skills set evidence_level = lvl, state_labels = labels
   where student_id = p_student and skill_id = p_skill
     and (evidence_level is distinct from lvl or state_labels is distinct from labels);
end;
$$;
revoke all on function app.recompute_skill(uuid, uuid) from public;

-- Saves a validated analysis. Every source reference must point at a passage of
-- this project, and every skill must be one the student linked to it.
create function public.worker_complete_analysis(p_task uuid, p_result jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.ai_tasks;
  p public.projects;
  f jsonb;
  r jsonb;
  s uuid;
begin
  select * into t from public.ai_tasks
   where id = p_task and status = 'processing' and type = 'project_analysis' for update;
  if not found then
    raise exception 'Task is not running';
  end if;
  select * into p from public.projects where id = t.subject_id;
  if coalesce(p_result->>'summary', '') = '' or jsonb_typeof(p_result->'model_ref') <> 'object' then
    raise exception 'Analysis is missing its summary or model reference';
  end if;

  delete from public.evidence_findings where project_id = p.id and produced_by = 'ai';
  for f in select * from jsonb_array_elements(coalesce(p_result->'findings', '[]'::jsonb))
  loop
    s := (f->>'skill_id')::uuid;
    if s is not null and not exists (
      select 1 from public.project_skills ps where ps.project_id = p.id and ps.skill_id = s) then
      raise exception 'Finding names a skill not linked to this project';
    end if;
    for r in select * from jsonb_array_elements(coalesce(f->'source_refs', '[]'::jsonb))
    loop
      if not exists (select 1 from public.evidence_chunks c
                      where c.id = (r->>'chunk_id')::uuid and c.project_id = p.id) then
        raise exception 'Finding cites a passage outside this project';
      end if;
    end loop;
    insert into public.evidence_findings (student_id, project_id, skill_id, aspect, kind, statement,
      explanation, suggested_level, confidence, confidence_reason, limitation, source_refs,
      produced_by, model_ref, task_id)
    values (p.student_id, p.id, s, f->>'aspect', f->>'kind', f->>'statement', f->>'explanation',
      (f->>'suggested_level')::smallint, f->>'confidence', f->>'confidence_reason', f->>'limitation',
      coalesce(f->'source_refs', '[]'::jsonb), 'ai', p_result->'model_ref', t.id);
  end loop;

  insert into public.project_analyses (project_id, student_id, task_id, summary, limitations, model_ref, prompt_version)
  values (p.id, p.student_id, t.id, p_result->>'summary',
    coalesce(array(select jsonb_array_elements_text(p_result->'limitations')), '{}'),
    p_result->'model_ref', coalesce(p_result->>'prompt_version', 'unknown'))
  on conflict (project_id) do update set task_id = excluded.task_id, summary = excluded.summary,
    limitations = excluded.limitations, model_ref = excluded.model_ref,
    prompt_version = excluded.prompt_version, created_at = now();

  for s in select skill_id from public.project_skills where project_id = p.id
  loop
    perform app.recompute_skill(p.student_id, s);
  end loop;

  update public.ai_tasks set status = 'completed', stage = 'done', progress = 100, locked_by = null,
         completed_at = now(), provider_meta = p_result->'model_ref' where id = t.id;
  perform app.task_event(t.id, 'Analysis saved');
  update public.projects set analysis_status = 'done' where id = p.id;
end;
$$;

do $$
declare fn text;
begin
  foreach fn in array array[
    'public.worker_claim(text, text[])',
    'public.worker_progress(uuid, text, int, text)',
    'public.worker_defer(uuid, text, int)',
    'public.worker_fail(uuid, text, boolean)',
    'public.worker_complete_extraction(uuid, jsonb)',
    'public.worker_complete_analysis(uuid, jsonb)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;

-- Analysis events in the student's activity feed
create or replace view public.student_activity with (security_invoker = true) as
  select ss.student_id, ss.claimed_at as at, 'skill_claimed'::text as kind,
         s.name as title, ss.skill_id::text as ref
    from public.student_skills ss join public.skills s on s.id = ss.skill_id
  union all
  select p.student_id, p.created_at, 'project_created', p.title, p.id::text from public.projects p
  union all
  select p.student_id, p.submitted_at, 'project_submitted', p.title, p.id::text
    from public.projects p where p.submitted_at is not null
  union all
  select f.student_id, f.created_at, 'file_uploaded', f.file_name, f.project_id::text
    from public.project_files f
  union all
  select d.student_id, d.created_at, 'document_uploaded', d.title, d.id::text
    from public.student_documents d
  union all
  select a.student_id, a.submitted_at, 'applied', j.title, a.id::text
    from public.job_applications a join public.jobs j on j.id = a.job_id
  union all
  select a.student_id, e.at, 'application_' || e.stage::text, j.title, a.id::text
    from public.application_events e
    join public.job_applications a on a.id = e.application_id
    join public.jobs j on j.id = a.job_id
   where e.stage <> 'applied'
  union all
  select pa.student_id, pa.created_at, 'project_analysed', p.title, p.id::text
    from public.project_analyses pa join public.projects p on p.id = pa.project_id;
