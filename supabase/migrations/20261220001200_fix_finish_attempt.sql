-- HI Skill · migration 13 · fix app.finish_attempt variable names
--
-- The marking function's local variable pts had the same name as a result column, so
-- submitting an attempt failed with "column reference is ambiguous". Found by
-- supabase/tests/rls_assessments.sql before any real attempt existed; migration 12's
-- file carries the same fix.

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
