# HI Skill — API contracts (Part 2)

**Status** — Part 2 draft for review, 20 Dec 2026. None of these endpoints exists yet. Request and response bodies become Pydantic schemas and generated OpenAPI (`/api/v1/openapi.json`) when each module is built. This file fixes the shape, the access rules and the conventions.

## 1. Conventions

- **Base URL:** `/api/v1`. JSON only, UTF-8. Field names in `snake_case`. Timestamps in ISO 8601 UTC, which the frontend shows in IST.
- **Auth:** `Authorization: Bearer <Supabase access token>`. The access column below lists who may call each endpoint. Everyone else gets `403`, and the response never reveals whether the record exists. For other users' private records that means `404`.
- **Errors:** RFC 9457 problem details:
  ```json
  { "type": "https://hiskill.example/errors/validation", "title": "Invalid request",
    "status": 422, "detail": "…", "errors": [{ "field": "title", "message": "Enter a project title" }],
    "request_id": "…" }
  ```
- **Pagination:** cursor based, using `?limit=20&cursor=…` and returning `{ "items": [...], "next_cursor": "…" | null }`.
- **Idempotency:** submissions, applications and admin account actions accept an `Idempotency-Key` header. A repeat with the same key returns the first result (the DESIGN "check for a receipt before retrying" rule).
- **Concurrency:** editable records return an `etag`. Updates send `If-Match`, and a stale write gets `409` with the current version (the DESIGN "reconcile simultaneous changes" rule).
- **Long work:** endpoints that start AI or sandbox work return `202 { "task_id": "…" }`. Poll `GET /tasks/{task_id}`.
- **Reasons:** every admin write and every recruiter stage change requires a `reason` field, which is stored in the audit log.
- **No percentages or totals:** match and report responses carry labelled requirement rows and raw marks with denominators, never a combined score (Part 1 decision).

## 2. Public (no sign-in)

| Method and path | Purpose |
|---|---|
| `GET /health` | Liveness. `{ status, version }`. |
| `GET /public/jobs?q=&skill=&city=&mode=&cursor=` | Live-confirmed jobs plus labelled demo jobs. Each item includes `status`, `data_origin` and `source`. |
| `GET /public/jobs/{job_id}` | Job detail with requirements. `410` with a reason if closed or expired. |
| `GET /public/skills?q=` | Taxonomy search with alias matching |
| `POST /public/support` | Contact form (rate-limited) |

## 3. Authentication

| Method and path | Access | Purpose |
|---|---|---|
| — | Public | Student sign-up, sign-in, reset and refresh go **directly to Supabase Auth** through `supabase-js`. |
| Recruiter sign-in (Supabase Auth SDK) | Public, Supabase rate limits | The browser maps username to synthetic email and calls `signInWithPassword` or `verifyOtp` with type `recovery`. Both require the recruiter role. |
| `POST /auth/admin/sign-in` | Public, rate-limited | `{ email, password }` → session at `aal1`. The client then completes TOTP with Supabase MFA to reach `aal2`. |
| `GET /me` | Signed in | `{ id, role, display_name, aal, status }` |

## 4. Student

| Method and path | Purpose |
|---|---|
| `GET /student/home` | The single next task and up to two updates (DESIGN S1 state table) |
| `GET` / `PATCH /student/profile` | Education, language, target role |
| `GET /student/skills` · `POST /student/skills` · `PATCH` / `DELETE /student/skills/{skill_id}` | Claimed skills and levels. The response includes `state_labels`. |
| `GET /student/projects` · `POST /student/projects` | List and create (draft) |
| `GET` / `PATCH /student/projects/{id}` | Draft details and contribution |
| `POST /student/projects/{id}/files` | `{ path, bytes, mime, sha256, is_contribution }` → `{ file_id, upload_url }` (signed, short-lived) |
| `POST /student/projects/{id}/files/{file_id}/complete` | Verifies the uploaded object |
| `DELETE /student/projects/{id}/files/{file_id}` | Draft only |
| `POST /student/projects/{id}/submit` | Freezes a version → `202 { version_id, task_id }` (analysis) |
| `GET /student/projects/{id}/versions/{version_id}/analysis` | Findings by skill, each with source, limitation, confidence and an unreadable-file list |
| `POST /student/findings/{finding_id}/response` | Confirm, or correct attribution with a note |
| `POST /student/documents` · `.../complete` · `GET /student/documents` | CV, certificates and other documents (same signed-upload flow) |
| `GET /student/assessments` | Ordered activities per skill: availability, language options, attempt policy, `no_assessment_available` where it applies |
| `POST /student/assessments/{assessment_id}/attempts` | `{ kind: graded or practice, language }` → attempt. `409` if a graded attempt exists and the retake date hasn't arrived. |
| `GET /student/attempts/{attempt_id}` | Current item, saved answers, position. No answer keys. |
| `PUT /student/attempts/{attempt_id}/answers/{question_id}` | Autosave `{ response, language, flagged }` → `{ saved_at }` |
| `POST /student/attempts/{attempt_id}/practical/run` | Practice run → `202 task`. Doesn't count toward the mark. |
| `POST /student/attempts/{attempt_id}/submit` | Final submission → `202 task` (marking). A dated receipt. |
| `POST /student/viva` | `{ version_id, language }` → session + first question |
| `POST /student/viva/{session_id}/turns/{n}` | `{ answer, flag_not_mine }` → `202` (next question or evaluation) |
| `GET /student/reports` · `GET /student/reports/{report_id}` | Report versions. Each skill row has labels, findings with sources, raw marks with denominators, limitations and confidence reasons. |
| `GET /student/reports/{report_id}/pdf` | Signed URL for the ReportLab PDF |
| `POST /student/reports/{report_id}/reviews` | `{ finding_id, reason, attachment_ref }` → review case |
| `GET /student/reviews` | Own review cases and their outcomes |
| `GET /student/plans` · `POST /student/plans` | Improvement plans (goal, resources, practice task) |
| `GET /student/jobs` · `GET /student/jobs/{job_id}/match` | Job list, then a requirement-by-requirement comparison with the student's own evidence |
| `GET /student/privacy` · `PATCH /student/privacy` | Discovery on or off. The response describes the consequence. |
| `GET /student/shares` · `POST /student/shares` · `DELETE /student/shares/{grant_id}` | Share grants |
| `GET /student/shares/preview?company_id=&job_id=` | **Preview as recruiter:** the exact snapshot that would be shared |
| `POST /student/applications` | `{ job_id, cv_document_id, scope }` + `Idempotency-Key` → application + snapshot |
| `GET /student/applications` · `POST /student/applications/{id}/withdraw` | Timeline (student-visible events only) and withdrawal |
| `DELETE /student/account` | Starts 30-day deletion. Requires recent sign-in. |

## 5. Recruiter

Every query is limited to `app.recruiter_company()`. Candidate data comes **only** from `shared_snapshots`.

| Method and path | Purpose |
|---|---|
| `GET /recruiter/overview` | Applications awaiting review, closing or incomplete openings |
| `GET` / `PATCH /recruiter/company` | Company profile (the public part plus private contacts) |
| `GET /recruiter/jobs` · `POST /recruiter/jobs` | List and create a draft |
| `GET` / `PATCH /recruiter/jobs/{id}` | Edit. `If-Match` required. |
| `POST /recruiter/jobs/{id}/requirements/suggest` | `202 task`: draft requirements from the job description, for the recruiter to confirm |
| `PUT /recruiter/jobs/{id}/requirements` | Confirmed rows `{ skill_id, min_level, requirement, acceptable_sources }` |
| `POST /recruiter/jobs/{id}/publish` · `POST /recruiter/jobs/{id}/close` | `publish` → `confirmed` (company jobs). `close` needs a reason and keeps the history. |
| `PUT /recruiter/jobs/{id}/assessments` | Attach approved assessment templates only |
| `GET /recruiter/candidates?job_id=&filters=` | Discoverable snapshots matched per requirement: `{ candidate_ref, rows: [{ skill, label: meets, below, evidence_unavailable or in_review, source_link }] }`, ordered by `candidate_ref` |
| `GET /recruiter/candidates/{candidate_ref}?job_id=` | Permitted evidence. Identity follows the work, and only if shared. |
| `GET /recruiter/compare?job_id=&refs=a,b` | One row per requirement. Raw marks only for equivalent assessment versions, otherwise `different_assessment_versions`. |
| `GET /recruiter/shortlists?job_id=` · `POST /recruiter/shortlists` · `DELETE /recruiter/shortlists/{id}` | `POST` needs a job-related `reason`. Creates no application. |
| `GET /recruiter/applications?job_id=&stage=` · `GET /recruiter/applications/{id}` | Received applications with snapshots |
| `POST /recruiter/applications/{id}/stage` | `{ stage, reason, visible_to_student }` + `If-Match` |
| `GET` / `POST /recruiter/notes?snapshot_id=` | Private company notes |
| `GET /recruiter/assessments` | Approved templates with a candidate preview |

## 6. Admin (TOTP required: `aal2`)

| Method and path | Purpose |
|---|---|
| `GET /admin/overview` | Exceptions by urgency: open reviews, failed tasks, failing job sources, health |
| `GET /admin/students?q=` · `GET /admin/students/{id}` · `POST /admin/students/{id}/status` | Search by permitted identifier. Suspend or activate `{ status, reason }` with an impact preview. |
| `GET /admin/companies` · `POST /admin/companies` · `POST /admin/companies/{id}/verify` | Employer checks |
| `POST /admin/recruiters` | Provision `{ company_id, username, full_name, job_title? }` for a verified company. Returns `{ user_id, username, setup_code }`. Deliver the expiring code privately to the verified recipient. |
| `POST /admin/recruiters/{id}/reset-password` | Returns `{ setup_code }` for an active recruiter. The current password remains valid until replaced. Never log or cache either setup response. |
| `POST /admin/users/{id}/status` | Suspend or reactivate with `{ status, reason }`. |
| `GET /admin/jobs?status=` · `POST /admin/jobs/{id}/status` | Moderate: confirm imported, unpublish, expire |
| `GET /admin/job-sources` · `POST /admin/job-sources` · `POST /admin/job-sources/{id}/import` | Sources and imports (`202 task`) |
| `GET` / `POST` / `PATCH /admin/skills…` | Taxonomy, aliases, prerequisites (cycle and duplicate checks) |
| `GET` / `POST /admin/assessments…` · `POST /admin/assessments/{id}/approve` | Items, translations, rubrics, approval |
| `POST /admin/assessments/{skill_id}/draft-items` | `202 task`: AI-drafted items for review |
| `GET /admin/evaluators` · `POST /admin/evaluators/{id}/fairness-run` · `POST /admin/evaluators/{id}/activate` | Activation is refused unless the latest fairness run passed |
| `GET /admin/tasks?status=&type=` · `GET /admin/tasks/{id}` · `POST /admin/tasks/{id}/retry` | AI and sandbox task trace and recovery |
| `GET /admin/reviews?status=` · `GET /admin/reviews/{id}` · `POST /admin/reviews/{id}/decision` | Dispute decision `{ outcome, reason }`. A revision creates a new report version. |
| `GET /admin/audit?actor=&action=&subject=&from=&to=` | Read-only, with redacted values |
| `GET /admin/support` · `PATCH /admin/support/{id}` | Support inbox |
| `GET /admin/health` · `GET` / `PATCH /admin/settings` | Health: analysis, storage, document processing, runner and Ollama show `ok`, `degraded` or `unknown`. Every settings change is audited. |

## 7. Tasks

| Method and path | Access | Response |
|---|---|---|
| `GET /tasks/{task_id}` | Task owner or admin | `{ id, type, status, stage, progress, attempts, error (safe message), created_at, updated_at, result_ref }` |
| `GET /tasks?subject_type=&subject_id=` | Owner or admin | Task history for one record |

## 8. Internal (not exposed)

| Interface | Between | Contract |
|---|---|---|
| `POST http://127.0.0.1:8100/run` | Worker → sandbox runner | `{ language, files: [{ path, content }], checks: [{ name, stdin, expected_stdout, timeout_ms }], limits }` → `{ results: [{ name, passed, stdout, stderr, exit_code, duration_ms }], runner_version, status: ok or system_failure }`. Bound to localhost and protected by a shared secret header. |
| Ollama HTTP API | Worker → Ollama | Called only by `ai/providers/ollama.py`. JSON mode with schema-validated output. |
