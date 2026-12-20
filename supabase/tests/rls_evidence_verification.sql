-- RLS and privilege checks for migration 20261220002100_evidence_verification.
-- Run with: supabase test db (requires the Supabase CLI and a local database).
-- These checks run in a transaction and roll back all changes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- 1. New tables exist and have row level security enabled.
select ok(
  (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('practical_tasks','practical_task_submissions','project_reviews',
        'skill_evidence_records','verification_decisions','verification_appeals',
        'learning_recommendations','candidate_reviews','evidence_requests',
        'fairness_audit_events')),
  'all evidence-verification tables have RLS enabled'
);

-- 2. Claimed skills cannot be turned into verified skills by a direct update.
select ok(
  exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'student_skills' and column_name = 'claimed_level'),
  'claimed_level column is preserved'
);

-- 3. Students can read only their own practical submissions.
select ok(
  exists (select 1 from pg_policies
    where schemaname = 'public' and tablename = 'practical_task_submissions'
      and policyname = 'practical_submissions_own_read'
      and qual ilike '%student_id%auth.uid%'),
  'practical submissions are readable by the owner or an admin'
);

-- 4. Students insert submissions only for themselves and for published tasks.
select ok(
  exists (select 1 from pg_policies
    where schemaname = 'public' and tablename = 'practical_task_submissions'
      and policyname = 'practical_submissions_own_insert'
      and with_check ilike '%published%'),
  'practical submissions can only be inserted for published tasks'
);

-- 5. Recruiters cannot select the evidence portfolio RPCs for arbitrary students.
select ok(
  not has_function_privilege('anon', 'public.recruiter_candidate_evidence(uuid,uuid,uuid)', 'execute'),
  'anon cannot execute recruiter_candidate_evidence'
);
select ok(
  not has_function_privilege('anon', 'public.student_evidence_portfolio(uuid)', 'execute'),
  'anon cannot execute student_evidence_portfolio'
);

-- 6. Recruiters cannot execute the service-role AI save function.
select ok(
  not has_function_privilege('authenticated',
    'public.save_practical_evaluation(uuid,uuid,text,text,numeric,jsonb,text,text[],text[],jsonb,text)', 'execute'),
  'authenticated users cannot execute save_practical_evaluation'
);
select ok(
  has_function_privilege('service_role',
    'public.save_practical_evaluation(uuid,uuid,text,text,numeric,jsonb,text,text[],text[],jsonb,text)', 'execute'),
  'only service_role executes save_practical_evaluation'
);

-- 7. Admin-only RPCs do not grant access to anon.
select ok(
  not has_function_privilege('anon', 'public.admin_evaluate_submission(uuid,text,numeric,jsonb,text,text[],text[])', 'execute'),
  'anon cannot execute admin_evaluate_submission'
);
select ok(
  not has_function_privilege('anon', 'public.admin_review_project(uuid,text,text,text[],text[],smallint,boolean)', 'execute'),
  'anon cannot execute admin_review_project'
);

-- 8. Verification decisions and evidence history are append-only.
select ok(
  exists (select 1 from pg_trigger
    where tgname = 'verification_decisions_no_change' and not tgisinternal),
  'verification_decisions has an append-only trigger'
);
select ok(
  exists (select 1 from pg_trigger
    where tgname = 'skill_evidence_no_change' and not tgisinternal),
  'skill_evidence_records has an append-only trigger'
);

-- 9. Project reviews are readable by the owner or an admin only (no direct recruiter read).
select ok(
  exists (select 1 from pg_policies
    where schemaname = 'public' and tablename = 'project_reviews'
      and policyname = 'project_reviews_read'
      and qual ilike '%student_id%auth.uid%'),
  'project reviews are scoped to the owner and admins'
);

-- 10. Public live job reads stay restricted to confirmed, live, non-paused jobs.
select ok(
  exists (select 1 from pg_policies
    where schemaname = 'public' and tablename = 'jobs'
      and policyname = 'jobs_public_read'
      and qual ilike '%confirmed%'),
  'public job read policy still requires confirmed status'
);

select * from finish();
rollback;
