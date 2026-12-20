# HI Skill — Evidence Verification Implementation Plan

Branch: `feature/evidence-based-skill-verification`
Base: `main` at `4167303`

## Goal

Move HI Skill from "claimed + AI-supported skills" to a transparent evidence system:
a student claims a skill, demonstrates it through knowledge assessments, practical
tasks and projects, gets an evidence-based verification decision with an explanation,
receives specific recommendations, and shares the evidence with recruiters who applied
through real jobs.

Existing tables and flows are reused. No existing table, column, policy or RPC is
deleted or weakened.

## Design decisions

1. **Two skill lists.** Claimed skills stay in `student_skills` with a `SELF-DECLARED`
   label. Verified skills come only from `verification_decisions`. A claim never becomes
   verified by itself.
2. **Seven-level scale.** 1 Not assessed, 2 Evidence submitted, 3 Beginner,
   4 Developing, 5 Intermediate, 6 Advanced, 7 Expert. Existing stored levels 1–4 map
   to 3–6 (Beginner, Developing, Intermediate, Advanced). Level 7 requires a human
   reviewer decision with advanced assessment, practical task and reviewed project.
3. **No averaging.** The verification engine picks the highest level for which a
   sufficient demonstration exists, using explicit criteria per level:
   - Knowledge: latest graded, sufficiently answered attempt for the skill.
   - Practical: an evaluated submission with a pass/partial rubric result.
   - Project: a reviewed submission (human review or confirmed analysis) at a
     supported level. A link or file upload alone never verifies.
   - Different evidence types combine by rule (for example, practical evidence is
     required for practical skills at Intermediate and above), not by averaging scores.
4. **Immutable history.** `skill_evidence_records` and `verification_decisions` are
   append-only. Reassessment inserts new rows linked by `previous_decision_id`.
   Appeals are stored in `verification_appeals`.
5. **Honest evaluation.** Practical submissions are evaluated against a written rubric.
   If Ollama is configured, the backend asks the model for structured feedback and
   validates it. If not, or if the model is unavailable, the backend returns a clear
   503 message and an admin can review manually. Programming code is never executed on
   the API server.
6. **Recruiter access by application only.** Recruiters read candidate evidence only
   through security-definer RPCs that verify the student applied to a job owned by the
   recruiter's company. Existing RLS policies stay unchanged.
7. **Fairness by construction.** Scoring functions use only skill evidence fields.
   College, personal details and demographic fields are never inputs. AI prompts are
   blinded. Blind review is the default in the admin review screen. Fairness audit
   events record method, rubric version, blinded flag, attributes used and overrides.
8. **Reports use real records.** Student and candidate reports are built on the
   backend from stored records and rendered with ReportLab tables, charts and page
   numbers.

## Database changes (migration 22: `20261220002100_evidence_verification.sql`)

New columns:
- `skills.assessment_criteria text`, `skills.rubric jsonb`
- `projects.project_type text`
- `project_files` extension constraint includes `mp4`, `webm`, `mov`

New tables:
- `skill_related(skill_id, related_skill_id)`
- `practical_tasks` and `practical_task_submissions`
- `project_reviews`
- `skill_evidence_records` (append-only)
- `verification_decisions` (append-only history)
- `verification_appeals`
- `learning_recommendations`
- `candidate_reviews`
- `evidence_requests`
- `fairness_audit_events`

New functions:
- `app.verify_skill(p_student, p_skill)` — recomputes the latest verification decision
  from real evidence and appends a new decision only when something changed.
- `public.student_evidence_portfolio()` — one JSON payload for the student portfolio,
  verification explanations, history, recommendations and job readiness.
- `public.admin_review_project(...)` — admin project review; appends review, evidence
  record, decision.
- `public.save_practical_evaluation(...)` — backend service RPC to store an AI or
  human rubric evaluation and update verification.
- `public.request_evidence(...)`, `public.record_candidate_review(...)` — employer
  actions limited to applicants.
- `public.recruiter_candidates()`, `public.recruiter_candidate_evidence(...)`,
  `public.recruiter_compare_candidates(...)` — recruiter-only reads for authorized
  applicants.
- `public.refresh_my_recommendations()` and internal `app.generate_recommendations()`.
- `public.submit_verification_appeal(...)`, `public.resolve_verification_appeal(...)`.

All new tables have RLS enabled. Student rows are own-only. Admin rows are admin-only
where appropriate. Recruiters have no direct read on private evidence tables; they use
the checked RPCs. Writes that change decisions go through functions that write audit
events.

## Backend changes

- `backend/app/analysis/verification.py`: pure rubric helpers (level names, criteria
  checks, candidate comparison scoring, practical evaluation prompt builder and
  validator). Unit tested.
- `backend/app/analysis/evidence_report.py`: ReportLab PDFs for the student skill
  development report and the employer candidate evidence report (tables, bar chart,
  page numbers, real records only).
- `backend/app/api/evidence.py`:
  - `POST /evidence/evaluate` — evaluate a submitted practical task with Ollama when
    configured; validate structured output; store via service RPC. Honest 503 when AI
    is off.
  - `GET /reports/student?pdf=false|true&job_id=...`
  - `GET /reports/candidate/{student_id}?pdf=true&job_id=...` (recruiter only)
- `backend/app/main.py`: include the new router.
- Tests in `backend/tests/test_verification.py` and `test_evidence_api.py`.

## Frontend changes

- Shared helpers in `frontend/src/lib/evidence.ts` (level scale, status labels,
  evidence type labels, formatting).
- Student portal:
  - `student-skills.tsx`: separate **Claimed skills (SELF-DECLARED)** and **Verified
    skills** sections; status chips, evidence type, explanation link.
  - `student-skill-detail`: verification explanation, evidence history, rubric,
    appeal action, practical/project evidence list.
  - New pages: `student-practical.tsx` (Practical Tasks), `student-portfolio.tsx`
    (Evidence Portfolio + verification progress + career readiness), `student-grow.tsx`
    (Skill Gap Analysis, What to Learn Next, recommendations tracked as
    active/in progress/completed), `student-reports.tsx` (student PDF report).
  - Overview updated with claimed vs verified counts, next steps and recommendations.
- Recruiter portal:
  - New pages: `recruiter-candidates.tsx` (applicants, candidate evidence profile,
    feedback, evidence request, assign practical task, PDF report) and
    `recruiter-compare.tsx` (explainable comparison).
  - Job editor: skill requirements editor (job_skills) is now available.
- Admin portal:
  - New page `admin-practical.tsx` (create/publish practical tasks, review
    submissions with blind mode, feedback).
  - `admin-reviews.tsx` for pending project reviews with rubric and decision.
- Routes and navigation updated in `routes.tsx`, `student.tsx`, `recruiter.tsx`,
  `admin.tsx`.

## Security and fairness

- New tables: RLS on, explicit grants, own/admin policies.
- Recruiter RPCs check `app.recruiter_company()` and an application from the student
  to that company.
- Evaluation prompts contain no names, emails, colleges or demographic data.
- Admin review hides student identity until revealed; reveal writes a fairness audit
  event.
- Comparison result includes the list of fields used and excludes identity data.
- No secrets added to the repo. AI keys stay on the backend.

## Testing plan

1. Backend: `pytest` (all existing + new tests), `ruff check`, `mypy app tests`.
2. Frontend: `node --test tests/*.test.mjs` (existing + new helper tests),
   `npm run typecheck`, `npm run build`.
3. Database: add `supabase/tests/rls_evidence_verification.sql`. Run only if a local
   Supabase database is available; otherwise report it as not run.
4. Browser end-to-end: needs a configured Supabase project and Ollama. Report as not
   run when unavailable.

## Phase mapping

1. Git branch, audit, plan (done).
2. Separate claimed and verified skills — migration 22 + student skills UI.
3. Shared skill catalogue and rubrics — `skills.rubric`, `skill_related`, level scale.
4. Practical task assessment — tables, RPCs, backend evaluation, student/admin pages.
5. Project portfolio and verification — project type, review RPC, admin review UI.
6. Evidence history and explanations — append-only records, decisions, appeals, UI.
7. Feedback and recommendations — stored recommendations, refresh, gap analysis UI.
8. Employer candidate profiles — recruiter RPCs and candidate page.
9. Comparison and fairness — compare RPC/page, blind mode, audit events.
10. PDF reports — student and candidate endpoints with charts and page numbers.
11. Integrate documents and AI — recommendation links to materials/practice tests;
    preserved upload/extraction flows.
12. Security/regression tests and UI polish — tests, lint, typecheck, build.
