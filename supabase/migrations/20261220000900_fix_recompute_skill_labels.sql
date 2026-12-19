-- HI Skill · migration 10 · fix for migration 9: append skill labels with array_append.
-- Applied to hi-skill-dev on 20 Dec 2026. Migration 9 in this repo already has the fix,
-- so on a fresh database this only re-creates the same function.
create or replace function app.recompute_skill(p_student uuid, p_skill uuid)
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
