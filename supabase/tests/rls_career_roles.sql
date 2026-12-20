-- HI Skill · RLS and rule test for migration 17 (career roles and student goals)
-- Runs inside one transaction and always rolls back by raising at the end.
-- Run it after the migration, or paste the migration above it in the same
-- execution so both roll back together. Expected final message:
--   ALL PASSED (rolled back): ...
-- Last run: 20 Dec 2026 on hi-skill-dev (migrations 1–13 and 17 applied) — ALL PASSED, 9 stages.

do $test$
declare
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  da uuid; dr uuid; py uuid; n int; ok text := ''; failed boolean; t text;
  ja jsonb; jb jsonb; jadm jsonb; jadm1 jsonb;
begin
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role) values
   (sa, 'cr-a@test.invalid', '{}', '{"display_name":"A"}', 'authenticated', 'authenticated'),
   (sb, 'cr-b@test.invalid', '{}', '{"display_name":"B"}', 'authenticated', 'authenticated'),
   (ad, 'cr-admin@test.invalid', '{"role":"admin"}', '{}', 'authenticated', 'authenticated');
  select id into da from public.career_roles where name = 'Data Analyst';
  select id into dr from public.career_roles where name = 'Java Developer';
  select id into py from public.skills where name = 'Python';
  ja := json_build_object('sub',sa,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jb := json_build_object('sub',sb,'role','authenticated','aal','aal1','app_metadata','{}'::json)::jsonb;
  jadm := json_build_object('sub',ad,'role','authenticated','aal','aal2','app_metadata',json_build_object('role','admin'))::jsonb;
  jadm1 := json_build_object('sub',ad,'role','authenticated','aal','aal1','app_metadata',json_build_object('role','admin'))::jsonb;

  -- Seed: ten suggested drafts, every listed skill matched, descriptions filled
  select count(*) into n from public.career_roles where origin = 'suggested' and status = 'draft';
  if n <> 10 then raise exception 'FAIL suggested roles %', n; end if;
  select count(*) into n from public.role_skills; if n <> 83 then raise exception 'FAIL role skills %', n; end if;
  select count(*) into n from public.skills where status = 'active' and description is null;
  if n <> 0 then raise exception 'FAIL % skills without description', n; end if;
  ok := ok || 'seed ';

  -- Drafts are invisible to the public and to students
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.career_roles; if n <> 0 then raise exception 'FAIL anon sees drafts %', n; end if;
  select count(*) into n from public.role_skills; if n <> 0 then raise exception 'FAIL anon sees draft skills %', n; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', ja::text, true);
  select count(*) into n from public.career_roles; if n <> 0 then raise exception 'FAIL student sees drafts %', n; end if;
  ok := ok || 'drafts_private ';

  -- Only an admin with an authenticator code can change the catalogue
  begin insert into public.career_roles (name) values ('Hacker role'); raise exception 'FAIL student created role';
  exception when insufficient_privilege then null; end;
  begin insert into public.role_skills (role_id, skill_id, required_level, importance) values (da, py, 1, 'useful');
    raise exception 'FAIL student added role skill';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jadm1::text, true);
  begin insert into public.career_roles (name) values ('No MFA role'); raise exception 'FAIL admin without aal2 wrote';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jadm::text, true);
  select count(*) into n from public.career_roles; if n <> 10 then raise exception 'FAIL admin sees % roles', n; end if;
  ok := ok || 'admin_only ';

  -- Publishing needs an essential skill, records the reviewer and is audited
  insert into public.career_roles (name, description) values ('Empty role', 'No skills yet');
  failed := false;
  begin update public.career_roles set status = 'published' where name = 'Empty role';
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL published role without essential skill'; end if;
  update public.career_roles set status = 'published' where id = da;
  select count(*) into n from public.career_roles where id = da and reviewed_by = ad and reviewed_at is not null;
  if n <> 1 then raise exception 'FAIL reviewer not recorded'; end if;
  select count(*) into n from public.audit_logs where subject_type = 'career_role' and subject_id = da::text
    and action = 'career_roles.update' and actor_id = ad;
  if n <> 1 then raise exception 'FAIL publish not audited %', n; end if;
  update public.role_skills set criteria = 'Joins, grouping and window functions on real tables'
   where role_id = da and skill_id = (select id from public.skills where name = 'SQL');
  select count(*) into n from public.audit_logs where action = 'role_skills.update' and subject_id = da::text;
  if n <> 1 then raise exception 'FAIL role skill change not audited'; end if;
  ok := ok || 'publish ';

  -- A published role keeps at least one essential skill
  failed := false;
  begin
    delete from public.role_skills where role_id = da and importance = 'essential';
    set constraints all immediate;
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL published role lost all essential skills'; end if;
  set constraints all deferred;
  ok := ok || 'keep_essential ';

  -- Published roles and their skills are public; other drafts stay hidden
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from public.career_roles; if n <> 1 then raise exception 'FAIL anon sees % roles', n; end if;
  select count(*) into n from public.role_skills where role_id = da; if n <> 8 then raise exception 'FAIL anon role skills %', n; end if;
  select count(*) into n from public.role_skills where role_id = dr; if n <> 0 then raise exception 'FAIL anon sees draft skills'; end if;
  execute 'set local role authenticated';
  ok := ok || 'published_public ';

  -- Students choose only a published role; the name is copied for snapshots
  perform set_config('request.jwt.claims', ja::text, true);
  failed := false;
  begin update public.student_profiles set target_role_id = dr where user_id = sa;
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL student chose a draft role'; end if;
  update public.student_profiles set target_role_id = da, education_level = 'undergraduate',
    interests = '{analytics,dashboards}', course = 'B.E.', specialisation = 'Computer Science'
   where user_id = sa;
  select target_role into t from public.student_profiles where user_id = sa;
  if t is distinct from 'Data Analyst' then raise exception 'FAIL target name %', t; end if;
  failed := false;
  begin update public.student_profiles set education_level = 'wizard' where user_id = sa;
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL unknown education level accepted'; end if;
  failed := false;
  begin update public.student_profiles set interests = '{a,b,c,d,e,f,g,h,i,j,k}' where user_id = sa;
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL 11 interests accepted'; end if;
  perform set_config('request.jwt.claims', jb::text, true);
  update public.student_profiles set target_role_id = da where user_id = sa;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL B changed A target'; end if;
  ok := ok || 'target_role ';

  -- Skills to develop are private, owned and limited to 15
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.student_goal_skills (student_id, skill_id) values (sa, py);
  perform set_config('request.jwt.claims', jb::text, true);
  select count(*) into n from public.student_goal_skills; if n <> 0 then raise exception 'FAIL B reads A goals'; end if;
  begin insert into public.student_goal_skills (student_id, skill_id) values (sa, py); raise exception 'FAIL B wrote A goal';
  exception when insufficient_privilege then null; end;
  delete from public.student_goal_skills where student_id = sa;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL B deleted A goal'; end if;
  perform set_config('request.jwt.claims', ja::text, true);
  insert into public.student_goal_skills (student_id, skill_id)
    select sa, id from public.skills where id <> py and status = 'active' order by name limit 14;
  failed := false;
  begin
    insert into public.student_goal_skills (student_id, skill_id)
      select sa, id from public.skills where status = 'active'
       and id not in (select skill_id from public.student_goal_skills where student_id = sa) limit 1;
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL 16th goal skill accepted'; end if;
  perform set_config('request.jwt.claims', jadm::text, true);
  select count(*) into n from public.student_goal_skills where student_id = sa;
  if n <> 15 then raise exception 'FAIL admin sees % goals', n; end if;
  ok := ok || 'goal_skills ';

  -- Retiring keeps the role readable for students who chose it
  update public.career_roles set status = 'retired' where id = da;
  perform set_config('request.jwt.claims', ja::text, true);
  select count(*) into n from public.student_profiles p join public.career_roles r on r.id = p.target_role_id
   where p.user_id = sa and r.status = 'retired';
  if n <> 1 then raise exception 'FAIL retired target role not readable'; end if;
  update public.student_profiles set education_level = 'postgraduate' where user_id = sa;
  get diagnostics n = row_count; if n <> 1 then raise exception 'FAIL profile edit blocked by retired role'; end if;
  ok := ok || 'retired ';

  raise exception 'ALL PASSED (rolled back): %', ok;
end;
$test$;
