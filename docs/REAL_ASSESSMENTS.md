# Assessment evidence and release checks

## Scope

The existing question bank, attempts, answers, job requirements and skill claims remain authoritative. Only active, authenticated students can fetch their own report. The report endpoint accepts a job ID and a PDF switch. It never accepts a student ID, score or proposed skill level. Recruiters retain their existing company-scoped application access. There is no recruiter access to private answer trails.

Student-facing assessment history includes submitted attempts with linked generated questions. Admin uploads store the filename, SHA-256, normalized text passages, locations, upload time and uploader. The original binary is not retained. Keep the original under your organization's retention policy for checksum verification. Do not upload student records, private exams or papers without permission.

## Before migration

Use a staging copy first. The local migration chain includes the earlier password setup and Google identity migrations. The assessment migration depends on app.recruiter_session_allowed() from 20261220001400. Review and test those Auth changes separately before considering a deployment. Do not blindly push all pending migrations.

Run these read-only checks against the existing schema through migration 01400.

```sql
select data_origin, count(*) from public.users group by data_origin;
select data_origin, count(*) from public.companies group by data_origin;
select data_origin, count(*) from public.jobs group by data_origin;
select origin, status, count(*) from public.questions group by origin, status;
select status, count(*) from public.assessments group by status;
select mode, status, count(*) from public.assessment_attempts group by mode, status;
select count(*) as affected_skill_links from public.student_skills
where assessed_attempt_id is not null;
```

**Hold deployment if existing real exams, submissions or imported users would be hidden.** Migration 20261220001500 adds a new nullable question material link. All preexisting questions lack this link. The migration excludes those exams from student access, including open sessions, excludes their attempts from expiry and reports, and recomputes derived assessment labels for linked claims. It retains the original questions, answer records and attempts. Validate and plan a separate legacy provenance conversion before deployment if needed. Never assign invented model metadata to historical content. Existing application snapshots remain historical. Review their provenance before release. Origin flags cannot detect records incorrectly marked live.

Run supabase/tests/rls_assessments.sql on the legacy staging schema before migration 01500. It deliberately inserts kit fixtures and authored questions, which are excluded by the new policies. After migration use rls_assessment_evidence.sql, rls_core_slice.sql, rls_student_evidence.sql, rls_task_queue.sql and rls_recruiter_google.sql on an isolated test database. Each suite signals success via an intentional ALL PASSED exception and rolls back. Verify the same grants and PostgREST relationships as the target environment.

## Configuration and verification

1. Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY only in the FastAPI server environment. Use the existing frontend publishable key and VITE_API_URL pointing to /api/v1. Never put the secret in the client. Deploy only the frontend dist output. The separate development recruiter demo is excluded from production.
2. Set AI_PROVIDER=ollama, OLLAMA_URL to the private Ollama service and OLLAMA_MODEL_CODE to an installed model. The existing default is qwen2.5-coder:7b. The model tag must match the server response and include a digest. Restrict access to the inference service. Allow sufficient API and reverse proxy time for generation and a validation retry. Keep the existing expiry worker running. Configure Tesseract and the appropriate languages if scanned documents require OCR.
3. Check GET /api/v1/ai/status. A positive status only proves model discovery. With an MFA-authenticated admin open /admin/assessments, upload a readable approved paper or notes (PDF, TXT or MD up to 5 MiB), choose a starting passage, skill, domain, title, duration and 4–12 questions. Generation sends up to 6,000 normalized characters from that point. The admin screen lists the latest 25 materials and draft exams and pages through registered students.
4. Verify the real /api/tags and /api/chat calls in the private inference service. Record model, digest, generation time, exam ID and source checksum without logging sensitive material. Compare the verbatim quotes, subject relevance, difficulty, options, explanations and keys to the original. A matching quote alone cannot prove correctness. Publish only accurate drafts. Invalid results and service outages must never create a replacement set of questions.
5. With a separate staging student, open /student/assessments, start, save, refresh, resume and submit. Confirm the stored responses, marks, thresholds and topic totals. Try a second student and a recruiter to verify report isolation. Compare a live verified company's job requirements and download the PDF. Verify names and non-Latin text before broad rollout. The default ReportLab fonts have limited script support.
6. From backend run python -m pytest -q, python -m mypy app and ruff check app tests. From frontend run npm run build and then node --test tests/*.test.mjs. The production integrity checks read the built assets.

## Interpretation

PostgreSQL grades the actual saved choices against reviewed answer keys. A blank earns no marks and does not count toward the minimum sample. The exam percentage uses all available marks. At least four answered questions per skill are needed for a level. The current exam bands are shown before starting. The most recent sufficiently answered graded attempt determines each skill. Practice does not establish levels. Levels 3–4 are strong, 2 is developing and 0–1 indicate a need for improvement. These categories are product rules and have not been calibrated against external hiring outcomes.

Job match is the fraction meeting the minimum among measured required skills. The report separately lists the number measured out of all requirements and each unverified or preferred skill. No measured requirements means no percentage. Recommendations follow missed topics and actual job gaps. Domain counts aggregate graded answers. The model drafts questions, while grading, gap analysis and recommendations are deterministic and auditable. They do not predict hiring success.

## Local verification boundary

The SQL checks used isolated PostgreSQL via PGlite with local Auth and Storage stand-ins. The backend contract tests use isolated test transports. These do not establish live Supabase, PostgREST, OAuth, OCR or Ollama inference success. A real staged browser and inference run remains a release requirement. Review unbounded history size and synchronous generation latency under expected load.
