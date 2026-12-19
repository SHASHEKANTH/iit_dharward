-- HI Skill · migration 12 · question bank, assessments and server-timed attempts (M3)
--
-- * Questions live in a bank, separate from assessments. Answer keys and explanations
--   are in question_keys, which only admins can read; students get them only through
--   attempt_review after submitting, and only when the assessment allows it.
-- * Approved questions, translations and assessments can't be edited. A change is a
--   new version, so every past attempt keeps the exact content it was given.
-- * All timing uses the database clock. The browser shows a countdown but the server
--   decides: answers saved after the deadline (plus 15 seconds for the network) are
--   refused, and expired attempts are submitted automatically.
-- * Graded attempts set the "Assessed" label; practice never does.
-- Tested by supabase/tests/rls_assessments.sql.

-- ---------------------------------------------------------------------------
-- Question bank
-- ---------------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  skill_id uuid not null references public.skills (id),
  type text not null
    check (type in ('mcq_single', 'mcq_multi', 'true_false', 'numeric', 'short_answer', 'predict_output')),
  topic text check (char_length(topic) <= 80),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  -- The kit's item difficulty (an IRT-style b value), kept for reference only.
  source_difficulty numeric(4, 2),
  language text not null default 'en' check (language in ('en', 'hi', 'kn')),
  prompt text not null check (char_length(prompt) between 3 and 4000),
  -- [{"id": "a", "text": "..."}]; ids are stable across translations.
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  marks numeric(5, 2) not null default 1 check (marks > 0 and marks <= 20),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  origin text not null check (origin in ('kit_fixture', 'authored', 'ai_draft', 'extracted')),
  source_ref jsonb,
  version smallint not null default 1 check (version between 1 and 100),
  previous_version_id uuid references public.questions (id) on delete set null,
  created_by uuid references public.users (id) on delete set null,
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index questions_skill_status on public.questions (skill_id, status);
create unique index questions_kit_item on public.questions ((source_ref ->> 'item_id'), version)
  where origin = 'kit_fixture';
create trigger questions_updated_at before update on public.questions
  for each row execute function app.set_updated_at();

create table public.question_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  -- choice types: {"correct": ["a"]}; numeric: {"value": 12, "tolerance": 0};
  -- short_answer and predict_output: {"accepted": ["12"]}
  answer jsonb not null check (jsonb_typeof(answer) = 'object'),
  explanation text check (char_length(explanation) <= 4000)
);

create table public.question_translations (
  question_id uuid not null references public.questions (id) on delete cascade,
  language text not null check (language in ('en', 'hi', 'kn')),
  prompt text not null check (char_length(prompt) between 3 and 4000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  explanation text check (char_length(explanation) <= 4000),
  -- Extra accepted answers written in this language (short answers only).
  accepted jsonb not null default '[]'::jsonb check (jsonb_typeof(accepted) = 'array'),
  method text not null check (method in ('human', 'machine')),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  source_version smallint not null,
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (question_id, language)
);

-- Approved content is frozen; a change means a new version.
create function app.guard_question_change()
returns trigger language plpgsql set search_path = ''
as $$
declare
  q_status text;
begin
  if tg_table_name = 'questions' then
    if tg_op = 'DELETE' then
      if old.status <> 'draft' then
        raise exception 'Only a draft question can be deleted. Retire it instead.';
      end if;
      return old;
    end if;
    if old.status = 'approved' and (new.prompt, new.options, new.type, new.skill_id, new.marks, new.language,
        new.topic, new.difficulty) is distinct from (old.prompt, old.options, old.type, old.skill_id,
        old.marks, old.language, old.topic, old.difficulty) then
      raise exception 'An approved question can''t be edited. Create a new version instead.';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'A retired question stays retired.';
    end if;
    return new;
  end if;
  select status into q_status from public.questions where id = old.question_id;
  if tg_table_name = 'question_keys' then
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
      -- Edited while the question is still a draft: it needs reviewing again.
      new.status := 'draft';
      new.reviewed_by := null;
      new.reviewed_at := null;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger questions_guard before update or delete on public.questions
  for each row execute function app.guard_question_change();
create trigger question_keys_guard before update or delete on public.question_keys
  for each row execute function app.guard_question_change();
create trigger question_translations_guard before update or delete on public.question_translations
  for each row execute function app.guard_question_change();
create trigger questions_audit after insert or update of status on public.questions
  for each row execute function app.audit_row_change();

-- ---------------------------------------------------------------------------
-- Assessments, built by admins from approved questions
-- ---------------------------------------------------------------------------
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  summary text check (char_length(summary) <= 1000),
  instructions text check (char_length(instructions) <= 4000),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  version smallint not null default 1 check (version between 1 and 100),
  previous_version_id uuid references public.assessments (id) on delete set null,
  languages text[] not null default array['en']
    check (cardinality(languages) >= 1 and languages <@ array['en', 'hi', 'kn']),
  duration_minutes int not null default 30 check (duration_minutes between 5 and 300),
  opens_at timestamptz,
  closes_at timestamptz,
  retake_days int not null default 30 check (retake_days between 0 and 365),
  shuffle_questions boolean not null default true,
  shuffle_options boolean not null default true,
  -- Fraction of a question's marks taken off for a wrong answer (0 = no negative marking).
  negative_fraction numeric(3, 2) not null default 0 check (negative_fraction between 0 and 1),
  show_answers text not null default 'after_submit' check (show_answers in ('never', 'after_submit')),
  -- Minimum percentage for each level, published to students before they start.
  level_bands jsonb not null default '{"1": 40, "2": 60, "3": 75, "4": 90}'::jsonb,
  min_items_for_level smallint not null default 4 check (min_items_for_level between 1 and 50),
  created_by uuid references public.users (id) on delete set null,
  approved_by uuid references public.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create trigger assessments_updated_at before update on public.assessments
  for each row execute function app.set_updated_at();
create trigger assessments_audit after insert or update of status on public.assessments
  for each row execute function app.audit_row_change();

create table public.assessment_sections (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  ordinal smallint not null check (ordinal between 1 and 50),
  title text not null check (char_length(title) between 1 and 120),
  -- Draw this many questions at random from the section's pool; null = use them all.
  draw_count smallint check (draw_count between 1 and 200),
  unique (assessment_id, ordinal)
);

create table public.assessment_items (
  section_id uuid not null references public.assessment_sections (id) on delete cascade,
  assessment_id uuid not null references public.assessments (id) on delete cascade,
  question_id uuid not null references public.questions (id),
  ordinal smallint not null default 1,
  primary key (section_id, question_id)
);
create index assessment_items_assessment on public.assessment_items (assessment_id);

create function app.guard_assessment_change()
returns trigger language plpgsql set search_path = ''
as $$
declare
  a_id uuid;
  a_status text;
begin
  if tg_table_name = 'assessments' then
    if tg_op = 'DELETE' then
      if old.status <> 'draft' then
        raise exception 'Only a draft assessment can be deleted. Retire it instead.';
      end if;
      return old;
    end if;
    if old.status = 'approved' and new.status = 'approved' then
      raise exception 'An approved assessment can''t be edited. Create a new version instead.';
    end if;
    if old.status = 'retired' and new.status <> 'retired' then
      raise exception 'A retired assessment stays retired.';
    end if;
    return new;
  end if;
  a_id := case when tg_op = 'DELETE' then old.assessment_id else new.assessment_id end;
  select status into a_status from public.assessments where id = a_id;
  if a_status is distinct from 'draft' and a_status is not null then
    raise exception 'Only a draft assessment can be changed.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger assessments_guard before update or delete on public.assessments
  for each row execute function app.guard_assessment_change();
create trigger assessment_sections_guard before insert or update or delete on public.assessment_sections
  for each row execute function app.guard_assessment_change();
create trigger assessment_items_guard before insert or update or delete on public.assessment_items
  for each row execute function app.guard_assessment_change();

-- ---------------------------------------------------------------------------
-- Attempts and answers (written only through the functions below)
-- ---------------------------------------------------------------------------
create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  assessment_id uuid references public.assessments (id),
  mode text not null check (mode in ('graded', 'practice')),
  status text not null check (status in ('scheduled', 'in_progress', 'paused', 'submitted', 'voided')),
  title text not null,
  language text not null check (language in ('en', 'hi', 'kn')),
  duration_seconds int check (duration_seconds between 60 and 18000),
  scheduled_for timestamptz,
  started_at timestamptz,
  deadline_at timestamptz,
  paused_at timestamptz,
  paused_seconds int not null default 0,
  submitted_at timestamptz,
  auto_submitted boolean not null default false,
  void_reason text,
  -- [{"q": question id, "section": title, "o": [option ids in display order]}]
  item_set jsonb not null check (jsonb_typeof(item_set) = 'array'),
  show_answers text not null default 'after_submit',
  negative_fraction numeric(3, 2) not null default 0,
  level_bands jsonb,
  min_items_for_level smallint,
  score numeric(7, 2),
  max_score numeric(7, 2),
  result jsonb,
  created_at timestamptz not null default now(),
  check (mode = 'practice' or assessment_id is not null)
);
create index assessment_attempts_student on public.assessment_attempts (student_id, created_at desc);
create index assessment_attempts_open on public.assessment_attempts (deadline_at) where status = 'in_progress';
create unique index assessment_attempts_one_open on public.assessment_attempts (student_id, assessment_id)
  where status in ('scheduled', 'in_progress', 'paused') and assessment_id is not null;

create table public.attempt_answers (
  attempt_id uuid not null references public.assessment_attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id),
  response jsonb,
  flagged boolean not null default false,
  saved_at timestamptz not null default now(),
  correct boolean,
  score numeric(6, 2),
  max_score numeric(6, 2),
  primary key (attempt_id, question_id)
);

alter table public.student_skills
  add column assessed_level smallint check (assessed_level between 0 and 4),
  add column assessed_at timestamptz,
  add column assessed_attempt_id uuid references public.assessment_attempts (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.questions enable row level security;
alter table public.question_keys enable row level security;
alter table public.question_translations enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_sections enable row level security;
alter table public.assessment_items enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.attempt_answers enable row level security;

revoke all on public.questions, public.question_keys, public.question_translations, public.assessments,
  public.assessment_sections, public.assessment_items, public.assessment_attempts, public.attempt_answers
  from anon, authenticated;

-- Admins author content; status and approval change only through the admin functions.
grant select, delete on public.questions, public.question_keys, public.question_translations,
  public.assessment_sections, public.assessment_items to authenticated;
grant insert (skill_id, type, topic, difficulty, language, prompt, options, marks, origin, source_ref, created_by)
  on public.questions to authenticated;
grant update (skill_id, type, topic, difficulty, language, prompt, options, marks) on public.questions to authenticated;
grant insert, update on public.question_keys to authenticated;
grant insert (question_id, language, prompt, options, explanation, accepted, method, source_version)
  on public.question_translations to authenticated;
grant update (prompt, options, explanation, accepted, method, source_version) on public.question_translations
  to authenticated;
grant insert, update on public.assessment_sections, public.assessment_items to authenticated;
grant select, delete on public.assessments to authenticated;
grant insert (title, summary, instructions, languages, duration_minutes, opens_at, closes_at, retake_days,
  shuffle_questions, shuffle_options, negative_fraction, show_answers, level_bands, min_items_for_level, created_by)
  on public.assessments to authenticated;
grant update (title, summary, instructions, languages, duration_minutes, opens_at, closes_at, retake_days,
  shuffle_questions, shuffle_options, negative_fraction, show_answers, level_bands, min_items_for_level)
  on public.assessments to authenticated;
grant select on public.assessment_attempts, public.attempt_answers to authenticated;

create policy questions_admin on public.questions for all to authenticated
  using (app.is_admin()) with check (app.is_admin() and status = 'draft');
create policy question_keys_admin on public.question_keys for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy question_translations_admin on public.question_translations for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy assessment_sections_admin on public.assessment_sections for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy assessment_items_admin on public.assessment_items for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy assessments_admin on public.assessments for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy assessments_students_read on public.assessments for select to authenticated
  using (app.is_student() and status = 'approved');
create policy attempts_read on public.assessment_attempts for select to authenticated
  using (student_id = app.uid() or app.is_admin());
create policy attempt_answers_read on public.attempt_answers for select to authenticated
  using (exists (select 1 from public.assessment_attempts a where a.id = attempt_id
                  and (a.student_id = app.uid() or app.is_admin())));

-- ---------------------------------------------------------------------------
-- Marking
-- ---------------------------------------------------------------------------
create function app.norm_answer(p text)
returns text language sql immutable set search_path = ''
as $$
  select lower(regexp_replace(regexp_replace(btrim(normalize(coalesce(p, ''), nfc)), '\s+', ' ', 'g'),
    '^["''`]+|["''`.]+$', '', 'g'))
$$;

-- Program output is compared case-sensitively, ignoring whitespace only.
create function app.norm_output(p text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(normalize(coalesce(p, ''), nfc), '\s+', '', 'g')
$$;

create function app.answer_given(p_response jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select p_response is not null and (
    (jsonb_typeof(p_response -> 'choice') = 'array' and jsonb_array_length(p_response -> 'choice') > 0)
    or btrim(coalesce(p_response ->> 'text', '')) <> '')
$$;

create function app.is_correct(p_type text, p_key jsonb, p_response jsonb, p_extra jsonb)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare
  given text;
  num numeric;
begin
  if not app.answer_given(p_response) then
    return false;
  end if;
  if p_type in ('mcq_single', 'mcq_multi', 'true_false') then
    return (select coalesce(array_agg(x order by x), '{}') from jsonb_array_elements_text(p_response -> 'choice') x)
         = (select coalesce(array_agg(x order by x), '{}') from jsonb_array_elements_text(p_key -> 'correct') x);
  end if;
  given := p_response ->> 'text';
  if p_type = 'numeric' then
    given := replace(btrim(given), ',', '');
    if given !~ '^-?[0-9]+(\.[0-9]+)?$' then
      return false;
    end if;
    num := given::numeric;
    return abs(num - (p_key ->> 'value')::numeric) <= coalesce((p_key ->> 'tolerance')::numeric, 0);
  end if;
  if p_type = 'predict_output' then
    return exists (select 1 from jsonb_array_elements_text(p_key -> 'accepted') a
                    where app.norm_output(a) = app.norm_output(given));
  end if;
  return exists (
    select 1 from (
      select a from jsonb_array_elements_text(coalesce(p_key -> 'accepted', '[]'::jsonb)) a
      union all select a from jsonb_array_elements_text(coalesce(p_extra, '[]'::jsonb)) a) s
     where app.norm_answer(s.a) = app.norm_answer(given));
end;
$$;

-- Sets the Assessed label and level from the latest graded result for a skill.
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
     and s ->> 'skill_id' = p_skill::text and s ->> 'level' is not null
   order by a.submitted_at desc limit 1;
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
revoke all on function app.recompute_skill(uuid, uuid) from public;

-- A newly claimed skill picks up existing results and evidence.
create function app.on_skill_claimed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform app.recompute_skill(new.student_id, new.skill_id);
  return new;
end;
$$;
revoke all on function app.on_skill_claimed() from public;
create trigger student_skills_recompute after insert on public.student_skills
  for each row execute function app.on_skill_claimed();

-- Marks every item, stores per-skill, topic and difficulty results, and updates labels.
create function app.finish_attempt(p_attempt uuid, p_auto boolean)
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
      'level', case when kind = 'skills' and t.mode = 'graded' and n >= t.min_items_for_level then
        coalesce((select max(b.key::int) from jsonb_each_text(t.level_bands) b
                   where 100 * pts / nullif(mx, 0) >= b.value::numeric), 0) end,
      'confidence', case when n < 8 then 'low' when n < 16 then 'moderate' else 'high' end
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
revoke all on function app.finish_attempt(uuid, boolean) from public;

-- Submits attempts whose time is up (15 seconds of grace for the network).
create function app.expire_attempts(p_student uuid default null)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  a uuid;
  n int := 0;
begin
  for a in select id from public.assessment_attempts
            where status = 'in_progress' and deadline_at < now() - interval '15 seconds'
              and (p_student is null or student_id = p_student)
  loop
    perform app.finish_attempt(a, true);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function app.expire_attempts(uuid) from public;

-- Item content in the attempt language, without keys, with options in the attempt's order.
create function app.attempt_items(t public.assessment_attempts)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'n', e.n, 'question_id', q.id, 'type', q.type, 'marks', q.marks, 'section', e.item ->> 'section',
      'skill', sk.name, 'prompt', coalesce(tr.prompt, q.prompt),
      'options', coalesce((select jsonb_agg(o order by array_position(
                   array(select jsonb_array_elements_text(e.item -> 'o')), o ->> 'id'))
                 from jsonb_array_elements(coalesce(nullif(tr.options, '[]'::jsonb), q.options)) o), '[]'::jsonb)
    ) order by e.n), '[]'::jsonb)
  from jsonb_array_elements(t.item_set) with ordinality e(item, n)
  join public.questions q on q.id = (e.item ->> 'q')::uuid
  join public.skills sk on sk.id = q.skill_id
  left join public.question_translations tr
    on tr.question_id = q.id and tr.language = t.language and tr.language <> q.language and tr.status = 'approved'
$$;
revoke all on function app.attempt_items(public.assessment_attempts) from public;

create function app.remaining_seconds(t public.assessment_attempts)
returns int language sql stable set search_path = ''
as $$
  select case
    when t.deadline_at is null then null
    when t.status = 'paused' then greatest(0, extract(epoch from t.deadline_at - t.paused_at))::int
    else greatest(0, extract(epoch from t.deadline_at - now()))::int end
$$;

-- Builds the ordered item list for a new attempt.
create function app.draw_items(p_questions uuid[], p_section text, p_shuffle_options boolean)
returns jsonb language sql volatile security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'q', q.id, 'section', p_section,
      'o', coalesce((select jsonb_agg(o ->> 'id' order by case when p_shuffle_options and q.type <> 'true_false'
                       then random() end, ord)
                     from jsonb_array_elements(q.options) with ordinality x(o, ord)), '[]'::jsonb))
    order by array_position(p_questions, q.id)), '[]'::jsonb)
  from public.questions q where q.id = any(p_questions)
$$;
revoke all on function app.draw_items(uuid[], text, boolean) from public;

-- ---------------------------------------------------------------------------
-- Student functions
-- ---------------------------------------------------------------------------
create function public.student_assessment_catalog()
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
  where a.status = 'approved'
  order by a.title;
end;
$$;

create function public.start_graded_attempt(p_assessment uuid, p_language text)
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
  select * into a from public.assessments where id = p_assessment and status = 'approved';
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

create function public.create_practice(p_skills uuid[], p_count int, p_minutes int, p_start timestamptz,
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
     where q.status = 'approved' and q.skill_id = any(p_skills)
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

create function app.own_attempt(p_attempt uuid)
returns public.assessment_attempts language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
begin
  select * into t from public.assessment_attempts where id = p_attempt and student_id = app.uid();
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
revoke all on function app.own_attempt(uuid) from public;

create function public.attempt_state(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
begin
  return jsonb_build_object(
    'id', t.id, 'assessment_id', t.assessment_id, 'mode', t.mode, 'status', t.status, 'title', t.title,
    'language', t.language, 'duration_seconds', t.duration_seconds, 'scheduled_for', t.scheduled_for,
    'started_at', t.started_at, 'deadline_at', t.deadline_at, 'submitted_at', t.submitted_at,
    'auto_submitted', t.auto_submitted, 'server_now', now(), 'remaining_seconds', app.remaining_seconds(t),
    'item_count', jsonb_array_length(t.item_set), 'negative_fraction', t.negative_fraction,
    'items', case when t.status in ('in_progress', 'paused', 'submitted') then app.attempt_items(t) end,
    'answers', (select coalesce(jsonb_object_agg(question_id, jsonb_build_object(
        'response', response, 'flagged', flagged, 'saved_at', saved_at)), '{}'::jsonb)
        from public.attempt_answers where attempt_id = t.id),
    'result', t.result);
end;
$$;

create function public.save_answer(p_attempt uuid, p_question uuid, p_response jsonb, p_flagged boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
  at timestamptz;
begin
  if t.status <> 'in_progress' then
    raise exception 'This attempt is %; answers can''t be changed', replace(t.status, '_', ' ');
  end if;
  if not exists (select 1 from jsonb_array_elements(t.item_set) e where e ->> 'q' = p_question::text) then
    raise exception 'That question isn''t part of this attempt';
  end if;
  if p_response is not null and (jsonb_typeof(p_response) <> 'object' or length(p_response::text) > 5000) then
    raise exception 'Answer is too long';
  end if;
  insert into public.attempt_answers (attempt_id, question_id, response, flagged, saved_at)
  values (t.id, p_question, p_response, coalesce(p_flagged, false), now())
  on conflict (attempt_id, question_id) do update
    set response = excluded.response, flagged = excluded.flagged, saved_at = excluded.saved_at
  returning saved_at into at;
  return jsonb_build_object('saved_at', at, 'server_now', now(), 'remaining_seconds', app.remaining_seconds(t));
end;
$$;

create function public.begin_attempt(p_attempt uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
begin
  if t.status <> 'scheduled' then
    raise exception 'This attempt has already started';
  end if;
  if t.scheduled_for > now() + interval '1 minute' then
    raise exception 'This practice is scheduled for later';
  end if;
  update public.assessment_attempts set status = 'in_progress', started_at = now(),
         deadline_at = case when duration_seconds is null then null else now() + make_interval(secs => duration_seconds) end
   where id = t.id;
end;
$$;

create function public.pause_attempt(p_attempt uuid, p_pause boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
begin
  if t.mode <> 'practice' then
    raise exception 'Graded assessments can''t be paused';
  end if;
  if p_pause and t.status = 'in_progress' then
    update public.assessment_attempts set status = 'paused', paused_at = now() where id = t.id;
  elsif not p_pause and t.status = 'paused' then
    update public.assessment_attempts set status = 'in_progress', paused_at = null,
           deadline_at = deadline_at + (now() - paused_at),
           paused_seconds = paused_seconds + extract(epoch from now() - paused_at)::int
     where id = t.id;
  else
    raise exception 'This attempt can''t be % now', case when p_pause then 'paused' else 'resumed' end;
  end if;
end;
$$;

create function public.submit_attempt(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
begin
  if t.status in ('in_progress', 'paused') then
    perform app.finish_attempt(t.id, false);
  elsif t.status <> 'submitted' then
    raise exception 'This attempt can''t be submitted';
  end if;
  return (select result from public.assessment_attempts where id = t.id);
end;
$$;

create function public.cancel_scheduled_practice(p_attempt uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts := app.own_attempt(p_attempt);
begin
  if t.status <> 'scheduled' then
    raise exception 'Only a practice that hasn''t started can be cancelled';
  end if;
  update public.assessment_attempts set status = 'voided', void_reason = 'Cancelled by the student' where id = t.id;
end;
$$;

-- Question-by-question review after submitting. Keys and explanations only if allowed.
create function public.attempt_review(p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
  reveal boolean;
begin
  select * into t from public.assessment_attempts where id = p_attempt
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

-- ---------------------------------------------------------------------------
-- Admin functions
-- ---------------------------------------------------------------------------
create function app.require_admin()
returns void language plpgsql stable set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Administrator access with a security code is required' using errcode = '42501';
  end if;
end;
$$;

-- Lists what stops a question from being approved; empty means it can be.
create function public.question_problems(p_question uuid)
returns text[] language plpgsql stable security definer set search_path = ''
as $$
declare
  q public.questions;
  k jsonb;
  ids text[];
  problems text[] := '{}';
begin
  perform app.require_admin();
  select * into q from public.questions where id = p_question;
  select answer into k from public.question_keys where question_id = p_question;
  select array_agg(o ->> 'id') into ids from jsonb_array_elements(q.options) o;
  if k is null then
    problems := array_append(problems, 'No answer key');
  end if;
  if q.type in ('mcq_single', 'mcq_multi') then
    if coalesce(cardinality(ids), 0) < 2 then
      problems := array_append(problems, 'A choice question needs at least two options');
    elsif cardinality(ids) <> (select count(distinct x) from unnest(ids) x) then
      problems := array_append(problems, 'Option ids must be unique');
    end if;
    if exists (select 1 from jsonb_array_elements(q.options) o where btrim(coalesce(o ->> 'text', '')) = '') then
      problems := array_append(problems, 'Every option needs text');
    end if;
  end if;
  if q.type = 'true_false' and coalesce(ids, '{}') <> array['true', 'false'] then
    problems := array_append(problems, 'True or false questions use the options true and false');
  end if;
  if k is not null and q.type in ('mcq_single', 'mcq_multi', 'true_false') then
    if jsonb_typeof(k -> 'correct') <> 'array' or jsonb_array_length(k -> 'correct') = 0 then
      problems := array_append(problems, 'Mark the correct option');
    elsif exists (select 1 from jsonb_array_elements_text(k -> 'correct') c where not (c = any(coalesce(ids, '{}')))) then
      problems := array_append(problems, 'The key names an option that doesn''t exist');
    elsif q.type <> 'mcq_multi' and jsonb_array_length(k -> 'correct') <> 1 then
      problems := array_append(problems, 'This type has exactly one correct option');
    end if;
  end if;
  if k is not null and q.type = 'numeric' and coalesce(k ->> 'value', '') !~ '^-?[0-9]+(\.[0-9]+)?$' then
    problems := array_append(problems, 'The key needs a number');
  end if;
  if k is not null and q.type in ('short_answer', 'predict_output') and (jsonb_typeof(k -> 'accepted') <> 'array'
      or not exists (select 1 from jsonb_array_elements_text(k -> 'accepted') a where btrim(a) <> '')) then
    problems := array_append(problems, 'List at least one accepted answer');
  end if;
  return problems;
end;
$$;

create function public.admin_set_question_status(p_question uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  problems text[];
begin
  perform app.require_admin();
  if p_status = 'approved' then
    problems := public.question_problems(p_question);
    if cardinality(problems) > 0 then
      raise exception 'Can''t approve: %', array_to_string(problems, '; ');
    end if;
    update public.questions set status = 'approved', reviewed_by = app.uid(), reviewed_at = now()
     where id = p_question and status = 'draft';
  elsif p_status = 'retired' then
    update public.questions set status = 'retired' where id = p_question and status <> 'retired';
  else
    raise exception 'Unknown status';
  end if;
  if not found then
    raise exception 'The question isn''t in a state that allows this';
  end if;
  perform app.write_audit('admin.question.' || p_status, 'questions', p_question::text, p_reason);
end;
$$;

create function public.admin_revise_question(p_question uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  src public.questions;
  new_id uuid;
begin
  perform app.require_admin();
  select * into src from public.questions where id = p_question and status <> 'draft';
  if not found then
    raise exception 'Only an approved or retired question can be revised';
  end if;
  insert into public.questions (skill_id, type, topic, difficulty, source_difficulty, language, prompt, options,
    marks, origin, source_ref, version, previous_version_id, created_by)
  values (src.skill_id, src.type, src.topic, src.difficulty, src.source_difficulty, src.language, src.prompt,
    src.options, src.marks, src.origin, src.source_ref, src.version + 1, src.id, app.uid())
  returning id into new_id;
  insert into public.question_keys (question_id, answer, explanation)
    select new_id, answer, explanation from public.question_keys where question_id = src.id;
  -- Translations are copied as drafts: they must be checked against the new version.
  insert into public.question_translations (question_id, language, prompt, options, explanation, accepted,
    method, source_version)
    select new_id, language, prompt, options, explanation, accepted, method, src.version + 1
      from public.question_translations where question_id = src.id;
  return new_id;
end;
$$;

create function public.admin_approve_translation(p_question uuid, p_language text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  q public.questions;
  tr public.question_translations;
begin
  perform app.require_admin();
  select * into q from public.questions where id = p_question;
  select * into tr from public.question_translations where question_id = p_question and language = p_language;
  if tr.question_id is null then
    raise exception 'Translation not found';
  end if;
  if tr.source_version <> q.version then
    raise exception 'This translation was written for an older version of the question';
  end if;
  if (select coalesce(array_agg(o ->> 'id' order by o ->> 'id'), '{}') from jsonb_array_elements(tr.options) o)
     <> (select coalesce(array_agg(o ->> 'id' order by o ->> 'id'), '{}') from jsonb_array_elements(q.options) o) then
    raise exception 'The translation must have the same options as the original';
  end if;
  update public.question_translations set status = 'approved', reviewed_by = app.uid(), reviewed_at = now()
   where question_id = p_question and language = p_language;
  perform app.write_audit('admin.question.translation_approved', 'questions', p_question::text, p_language);
end;
$$;

create function public.assessment_problems(p_assessment uuid)
returns text[] language plpgsql stable security definer set search_path = ''
as $$
declare
  a public.assessments;
  problems text[] := '{}';
  lang text;
begin
  perform app.require_admin();
  select * into a from public.assessments where id = p_assessment;
  if not exists (select 1 from public.assessment_items where assessment_id = a.id) then
    problems := array_append(problems, 'Add at least one question');
  end if;
  if exists (select 1 from public.assessment_items i join public.questions q on q.id = i.question_id
              where i.assessment_id = a.id and q.status <> 'approved') then
    problems := array_append(problems, 'Every question must be approved');
  end if;
  if exists (select 1 from public.assessment_sections s where s.assessment_id = a.id and s.draw_count >
              (select count(*) from public.assessment_items i where i.section_id = s.id)) then
    problems := array_append(problems, 'A section draws more questions than it has');
  end if;
  foreach lang in array a.languages loop
    if exists (select 1 from public.assessment_items i join public.questions q on q.id = i.question_id
                where i.assessment_id = a.id and q.language <> lang and not exists (
                  select 1 from public.question_translations tr where tr.question_id = q.id and tr.language = lang
                     and tr.status = 'approved' and tr.source_version = q.version)) then
      problems := array_append(problems, 'Some questions have no approved ' || lang || ' translation');
    end if;
  end loop;
  if (select array_agg(k order by k) from jsonb_object_keys(a.level_bands) k) <> array['1', '2', '3', '4'] then
    problems := array_append(problems, 'Level bands must cover levels 1 to 4');
  end if;
  return problems;
end;
$$;

create function public.admin_set_assessment_status(p_assessment uuid, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  problems text[];
begin
  perform app.require_admin();
  if p_status = 'approved' then
    problems := public.assessment_problems(p_assessment);
    if cardinality(problems) > 0 then
      raise exception 'Can''t approve: %', array_to_string(problems, '; ');
    end if;
    update public.assessments set status = 'approved', approved_by = app.uid(), approved_at = now()
     where id = p_assessment and status = 'draft';
  elsif p_status = 'retired' then
    update public.assessments set status = 'retired' where id = p_assessment and status = 'approved';
  else
    raise exception 'Unknown status';
  end if;
  if not found then
    raise exception 'The assessment isn''t in a state that allows this';
  end if;
  perform app.write_audit('admin.assessment.' || p_status, 'assessments', p_assessment::text, p_reason);
end;
$$;

create function public.admin_revise_assessment(p_assessment uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  src public.assessments;
  new_id uuid;
  sec record;
  new_sec uuid;
begin
  perform app.require_admin();
  select * into src from public.assessments where id = p_assessment and status <> 'draft';
  if not found then
    raise exception 'Only an approved or retired assessment can be revised';
  end if;
  insert into public.assessments (title, summary, instructions, languages, duration_minutes, opens_at, closes_at,
    retake_days, shuffle_questions, shuffle_options, negative_fraction, show_answers, level_bands,
    min_items_for_level, version, previous_version_id, created_by)
  values (src.title, src.summary, src.instructions, src.languages, src.duration_minutes, src.opens_at, src.closes_at,
    src.retake_days, src.shuffle_questions, src.shuffle_options, src.negative_fraction, src.show_answers,
    src.level_bands, src.min_items_for_level, src.version + 1, src.id, app.uid())
  returning id into new_id;
  for sec in select * from public.assessment_sections where assessment_id = src.id order by ordinal loop
    insert into public.assessment_sections (assessment_id, ordinal, title, draw_count)
    values (new_id, sec.ordinal, sec.title, sec.draw_count) returning id into new_sec;
    insert into public.assessment_items (section_id, assessment_id, question_id, ordinal)
      select new_sec, new_id, question_id, ordinal from public.assessment_items where section_id = sec.id;
  end loop;
  return new_id;
end;
$$;

-- A system failure must not count against the student: the attempt is voided and
-- the retake wait no longer applies to it.
create function public.admin_void_attempt(p_attempt uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.assessment_attempts;
  s uuid;
begin
  perform app.require_admin();
  if char_length(coalesce(btrim(p_reason), '')) < 5 then
    raise exception 'Give a reason';
  end if;
  update public.assessment_attempts set status = 'voided', void_reason = p_reason, paused_at = null
   where id = p_attempt and status <> 'voided' returning * into t;
  if t.id is null then
    raise exception 'Attempt not found or already voided';
  end if;
  for s in select (g ->> 'skill_id')::uuid from jsonb_array_elements(coalesce(t.result -> 'skills', '[]')) g loop
    perform app.recompute_skill(t.student_id, s);
  end loop;
  perform app.write_audit('admin.attempt.voided', 'assessment_attempts', p_attempt::text, p_reason);
end;
$$;

-- The worker submits expired attempts every few seconds.
create function public.worker_expire_attempts()
returns int language sql security definer set search_path = ''
as $$ select app.expire_attempts(null) $$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.student_assessment_catalog()', 'public.start_graded_attempt(uuid, text)',
    'public.create_practice(uuid[], integer, integer, timestamptz, text)', 'public.attempt_state(uuid)',
    'public.save_answer(uuid, uuid, jsonb, boolean)', 'public.begin_attempt(uuid)',
    'public.pause_attempt(uuid, boolean)', 'public.submit_attempt(uuid)',
    'public.cancel_scheduled_practice(uuid)', 'public.attempt_review(uuid)',
    'public.question_problems(uuid)', 'public.admin_set_question_status(uuid, text, text)',
    'public.admin_revise_question(uuid)', 'public.admin_approve_translation(uuid, text)',
    'public.assessment_problems(uuid)', 'public.admin_set_assessment_status(uuid, text, text)',
    'public.admin_revise_assessment(uuid)', 'public.admin_void_attempt(uuid, text)']
  loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;
revoke all on function public.worker_expire_attempts() from public, anon, authenticated;
grant execute on function public.worker_expire_attempts() to service_role;
revoke all on function app.require_admin(), app.guard_question_change(), app.guard_assessment_change(),
  app.norm_answer(text), app.norm_output(text), app.answer_given(jsonb), app.is_correct(text, jsonb, jsonb, jsonb),
  app.remaining_seconds(public.assessment_attempts) from public;

-- The student activity feed gains assessment results.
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
    from public.project_analyses pa join public.projects p on p.id = pa.project_id
  union all
  select x.student_id, x.submitted_at,
         case when x.mode = 'graded' then 'assessment_submitted' else 'practice_submitted' end,
         x.title, x.id::text
    from public.assessment_attempts x where x.status = 'submitted';
