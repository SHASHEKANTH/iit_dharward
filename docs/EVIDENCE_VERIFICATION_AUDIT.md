# HI Skill — Evidence Verification Feature Audit

Date: 20 Dec 2026
Branch: `feature/evidence-based-skill-verification`
Baseline: `main` at `4167303` (clean, in sync with `origin/main`).

This audit is based on the code in `backend/`, `frontend/`, `supabase/migrations/`
and `supabase/tests/`. It does not rely on the older status lines in `README.md` or
`docs/ARCHITECTURE.md`.

## Status labels

- **Complete and tested** — code exists and has automated tests in the repo.
- **Partially implemented** — some real code exists, but a required part is missing.
- **UI only** — screen exists without persisted data or server support.
- **Backend missing** — data or API is missing.
- **Broken** — code exists but cannot do its job reliably.
- **Not implemented** — no code found.

## Feature audit table

| Feature | Existing status | Missing work | Planned changes |
|---|---|---|---|
| Claimed skills | Partially implemented. `student_skills` stores claim, level 1–4, years, note; add/edit/remove works in `frontend/src/pages/student-skills.tsx`. | No explicit `SELF-DECLARED` label. Claimed skills and verified skills share one list, so a claim can look like a verification result. | Split the dashboard into **Claimed Skills** (always labelled `SELF-DECLARED`) and **Verified Skills** fed only by `verification_decisions`. |
| Verified skills | Partially implemented. `app.recompute_skill` (`20261220001500`, line 442) sets `evidence_level`, `assessed_level` and `state_labels` from graded attempts and AI findings. | Labels are `assessed`/`evidence_supported`, not the required statuses. No explanation record, rubric, criteria met/missed, or appeal. | Add `verification_decisions` and an evidence-based verification engine (`app.verify_skill`) with statuses: Not assessed, Evidence submitted, Under review, Partially demonstrated, Verified, Further evidence required, Rejected, Needs reassessment. |
| Skill catalogue | Complete for names/categories. `skills`, `skill_categories`, `skill_aliases` (`20261220000100`, line 91; `000600`, line 7); 44+ skills seeded. | No related-skill table (only prerequisites). No per-skill assessment criteria or written rubric. No descriptions for many skills. | Add `skill_related`, `skills.assessment_criteria`, `skills.rubric` (explicit criteria per level 3–7), and seed criteria for all active skills. |
| Skill proficiency levels | Partially implemented. Existing verified level is 1–4 (Beginner, Working, Strong, Advanced) in `format.ts`. | Spec needs 7 stages: Not assessed, Evidence submitted, Beginner, Developing, Intermediate, Advanced, Expert with explicit criteria. | Map stored levels to the 7-level scale: 1 Not assessed, 2 Evidence submitted, 3 Beginner, 4 Developing, 5 Intermediate, 6 Advanced, 7 Expert (Expert requires human review). Show the full scale in UI and PDF. |
| Knowledge assessments | Complete and tested (backend `backend/tests/test_assessments.py`, SQL `supabase/tests/rls_assessments.sql`). MCQ single, true/false, numeric, short answer supported by `questions` (`001100`, line 17) and grading in `app.finish_attempt` (`001500`, line 517). | `mcq_multi` exists in the schema but the exam UI only renders single choice. No long-answer or rubric-marked questions. Per-topic feedback is shown as scores only. | Add written-answer UI support for `short_answer`/`numeric` where safe. Build detailed explanations (what was right, wrong, missed topics) from stored attempt review and `result.topics`. |
| Practical task assessments | Not implemented. `ai_tasks.type` allows `practical_evaluation` (`000800`, line 15), but no table, screen or handler exists. | Task definitions, submissions, rubric evaluation, AI-assisted feedback, human review, storage of results. No sandbox exists (`backend/runner/` is missing); untrusted code must not run on the API server. | Add `practical_tasks` and `practical_task_submissions`. Rubric evaluation uses AI when Ollama is configured and admin human review otherwise. Programming tasks are never executed on the API server; when no sandbox runner is configured, they are marked for rubric review, and test-case results are recorded only from an approved runner. |
| Project submissions | Complete for drafts, versions, files and public GitHub reading (`projects`/`project_files`/`project_skills` in `000100`; `worker.py` extract/analyse). | No project type, documentation URL, video/screenshot fields beyond project files. No reviewer decision (verified/needs more evidence/rejected). Submission alone still leaves `evidence_level` at analysis suggestion. | Add `projects.project_type`, `project_reviews`, and admin review RPC `admin_review_project`. Uploading a file or link alone never verifies a skill. |
| Project verification | Partially implemented. AI analysis (`project_ai.py`) produces provisional `evidence_findings` with source quotes; student can confirm/dispute. | No human evaluator review, rubric application, decision record, or feedback. | Reviewer workflow records decision, criteria met/missed, rubric version, feedback and limitations. Only reviewed pass decisions can verify a skill. |
| Evidence history | Partially implemented. `student_skill_events` (`000600`, line 81), `attempts`, `project_analyses`, `evidence_findings` are kept. | No unified immutable history linking knowledge, practical and project evidence; no revision/reassessment chain; no appeals. | Add append-only `skill_evidence_records`, `verification_decisions` (with `previous_decision_id`), and `verification_appeals`. |
| Verification explanations | Partially implemented. `attempt_review` returns answer keys and explanations; `project_ai.py` stores findings. | No per-skill "why verified" record visible to the student or employer. | Every verified decision stores summary, evidence type, criteria met/missed, method, rubric version, limitations and reviewer feedback. UI and PDF show it. |
| Skill gap analysis | Partially implemented. `skill-profile.tsx` compares `student_goal_skills` and `career_roles` with evidence; backend `/assessments/report?job_id` shows job readiness. | Readiness exists only in the old assessment report. No unified view from verified decisions, practical results and job requirements. | Add job readiness in the evidence portfolio RPC and screens. Unassessed required skills are shown as "Insufficient evidence", not "job ready". |
| Personalized recommendations | Partially implemented. `analysis/assessment.py` returns one text recommendation per skill; practice tests and study materials exist (`001700`, `001800`). | No stored recommendations, no weakness/topic/material/task linkage, no completion tracking, no update after practical/project review. | Add `learning_recommendations` (skill, weakness, why it matters, topic, material, practical task, expected outcome, reassessment) with status tracking; refresh from real performance after assessment/review. |
| Student performance feedback | Partially implemented. Attempt review shows per-question result and topic scores; project analysis shows findings with limitations. | No "what you did well / misunderstood / missed / why marks were given" summary; no practical feedback; no previous feedback history page. | Extend student assessment view and add practical evaluation feedback. Keep all previous attempts and reviews accessible. |
| Student PDF report | Partially implemented. `POST /assessments/report?pdf=true` (`backend/app/api/assessments.py`, line 216) and `analysis/report.py` produce a basic PDF. | Report has no claimed vs verified split, practical results, project reviews, recommendations, history or charts. Uses ReportLab default fonts (no Unicode). | Add `GET /reports/student` with tables, charts, page numbers, evidence explanations and recommendations. Keep the existing assessment PDF endpoint working. |
| Employer candidate evidence | Partially implemented. Recruiters publish jobs and see applications (`job_applications` + snapshot in `000300`); `recruiter.tsx` says applicant review is coming. | No applicant list screen, no candidate profile, no evidence view, no RLS or RPC for recruiter access to student evidence. | Add recruiter-only RPCs `recruiter_candidates`, `recruiter_candidate_evidence` (only for applicants to the recruiter's company jobs), candidate pages and "View verification evidence". |
| Candidate comparison | Not implemented. | Compare job-relevant verified skills, practical results, project evidence, coverage and completeness; explainable and fairness-safe. | Add `recruiter_compare_candidates` RPC and comparison page. Scoring uses only job-relevant evidence fields. No college, gender, caste, religion or family background. |
| Employer PDF report | Not implemented. | Candidate + job details, evidence, performance, missing evidence, strengths/weaknesses, reviewer notes. | Add `GET /reports/candidate/{student_id}` (recruiter-only, checks application link) with tables, chart and page numbers. |
| Employer actions | Partially implemented. Application stage updates exist (`application_events`); recruiter can move stage in DB. | No structured feedback, evidence request, assignment of additional assessment/task, hiring decision record. | Add `candidate_reviews` (feedback, decision, shortlist), `evidence_requests` (request evidence or assign task/assessment) and screens. All writes audited. |
| Fairness and bias protection | Partially implemented. AI project prompt is blinded (`project_ai.py`); no demographic fields in scoring code for assessments. | No recorded fairness audit, no blind practical/project review mode in UI, no explicit "attributes used" record, no override audit. | Practical AI evaluation prompt receives only task + submission + rubric. Admin review has blind mode by default. `fairness_audit_events` records method, rubric version, blinded flag, attributes used, reviewer and override reason. |
| Data security | Partially implemented. RLS on most tables, private buckets (`project-files`, `student-documents`, `study-materials`, `company-logos`), authenticated roles in `app.role()`, admin TOTP in `app.is_admin()`. | `support_messages` anonymous insert has no rate limit (`site.tsx`, line 550). No policies yet for new evidence tables. `frontend/src/lib/database.types.ts` lacks `assessment_materials`. | New tables: RLS on, students read own rows, admins read all, recruiters reach candidate evidence only through security-definer RPCs that check `app.recruiter_company()` plus an application to that company. Public job search sanitising improved. No existing policy weakened. |
| Document / AI assessment system | Complete for upload/extract/question generation. `materials/read.py`, `materials/questions.py`, worker `material_extract` and `item_generation`, `study-materials.tsx`, `practice-tests.tsx`. | Recommendations are not linked to materials or practical tasks. | Recommendations link to the student's processed study materials and practice test builder; no existing material workflow removed. |
| Practical task sandbox | Not implemented. `backend/runner/` is absent. | Secure code execution cannot run on the API server. | Not added in this branch. Programming tasks are administered as rubric-reviewed submissions; the result clearly says that automated code execution is not configured. |

## Features that already work and must be preserved

- Supabase Auth for students, recruiters (username/email, Google, setup code) and admins (TOTP).
- Employer self-registration, company verification and logo upload.
- Live job board, Adzuna job market, job applications and stage history.
- Study material upload, OCR/text extraction, topic and question extraction, practice test generation.
- Server-timed graded assessments with source-grounded questions, attempt review and PDF export.
- Project submission, versioning, file extraction, AI analysis with quote validation and findings.
- Admin roles, companies, recruiters, support inbox, audit log and assessments.

## Known baseline limitations

- No Supabase instance or Docker is required to run unit tests; backend tests use fakes.
- Migration 16 (`001500`) is present in the repo but the older docs say the hosted database
  had not applied it. This branch adds migration 22 on top; production migration is not
  applied here.
- ReportLab default fonts have limited Unicode support for Hindi and Kannada in PDF.
