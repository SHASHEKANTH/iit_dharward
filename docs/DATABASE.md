# HI Skill — Database architecture (Part 2)

**Status** — Part 2 draft for review, 20 Dec 2026. Nothing here is migrated yet. This file is the plan for the SQL in `supabase/migrations/`. See [ARCHITECTURE.md](./ARCHITECTURE.md) for how the API and worker use it.

## 1. Conventions

- **PostgreSQL** on Supabase, with schemas `public` (application tables), `app` (helper functions, not exposed) and `auth` / `storage` (owned by Supabase).
- **Primary keys** are `uuid` with `default gen_random_uuid()`. User keys equal `auth.users.id`.
- Every table has `created_at timestamptz not null default now()`. Mutable tables add `updated_at`, maintained by a trigger.
- **Enums** are Postgres enum types for closed sets. Text fields have `check (char_length(x) <= N)`.
- **Origin tracking:** `data_origin` enum `live | demo_fixture | imported` on `users`, `jobs`, `companies` and `learning_resources`. Demo data from the mock kit is always `demo_fixture`, and public and recruiter screens label it. A job counts as a live vacancy only when `data_origin = 'live'` (§2.6), so a demo job can never appear as live. A trigger also blocks any change of `data_origin` from `demo_fixture` to `live`.
- **Versioning:** anything a report or score depends on (project versions, assessment versions, rubrics, evaluator versions, reports) is **immutable once used**. A change creates a new version row.
- **Soft vs hard delete:** student data is hard-deleted by the 30-day deletion job. Audit logs keep the action with personal fields redacted.
- **Migrations** are plain SQL files under `supabase/migrations/`, applied by the Supabase CLI. That keeps RLS policies, functions and Storage policies in one ordered history.

## 2. Entities

`→` marks a foreign key. Indexes on foreign keys are implied.

### 2.1 Identity and organisations

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id → auth.users`, `role user_role (student, recruiter, admin)`, `status (active, suspended, deletion_pending)`, `display_name`, `data_origin` | Created by a trigger on `auth.users` insert. The role is copied from server-set `app_metadata`, defaulting to `student`. |
| `student_profiles` | `user_id → users (pk)`, `education`, `preferred_language (en, hi, kn, …)`, `target_role`, `discoverable bool default false`, `discoverable_since` | **Discovery off by default** (Part 1 decision) |
| `companies` | `id`, `name`, `description`, `location`, `website`, `verified_by → users`, `verified_at`, `status`, `data_origin` | Added beyond the handover list: a recruiter belongs to a company, which an admin checks |
| `recruiter_profiles` | `user_id → users (pk)`, `company_id → companies`, `job_title`, `phone` (private) | |
| `recruiter_accounts` | `user_id → users (pk)`, `username citext unique`, `created_by → users`, `failed_attempts`, `locked_until`, `last_sign_in_at` | **Replaces `recruiter_credentials`.** Passwords live only in Supabase Auth, and this table holds the username and lockout state. |

### 2.2 Skills

| Table | Key columns | Notes |
|---|---|---|
| `skills` | `id`, `code` (kit `S01`… for fixtures), `name`, `category`, `status (active, retired)`, `version` | Seeded from `taxonomy.csv` (32 skills) |
| `skill_aliases` | `skill_id → skills`, `alias citext`, unique `(alias)` | "JS" → JavaScript. A trigger rejects aliases that duplicate another skill's name. |
| `skill_prerequisites` | `skill_id → skills`, `prerequisite_id → skills`, pk on both | A trigger blocks cycles. Prerequisites are **hints only**, never awarded. |

Levels 0–4 are a check constraint (`level between 0 and 4`), with descriptions in code taken from `levels.md`. Level 0 means *no evidence*. It is not a mark.

### 2.3 Student evidence

| Table | Key columns | Notes |
|---|---|---|
| `student_skills` | `student_id → users`, `skill_id → skills`, `claimed_level`, `claimed_at`, `evidence_level` (nullable), `evidence_confidence`, `assessed_summary jsonb`, `state_labels text[]` | One row per claim. `state_labels` holds any of `claimed`, `evidence_supported`, `assessed`, `insufficient_evidence`, `no_assessment_available` (labels can coexist). Recomputed from findings and never edited by hand. |
| `projects` | `id`, `student_id → users`, `title`, `problem`, `team_size`, `personal_contribution`, `status (draft, submitted, archived)` | |
| `project_versions` | `id`, `project_id → projects`, `version_no`, `submitted_at`, `contribution_text`, `source_kind (upload, github)`, `analysis_task_id → ai_tasks` | Immutable after submission. GitHub is a later release (Part 1 decision). |
| `project_files` | `id`, `version_id → project_versions`, `path`, `storage_key`, `sha256`, `bytes`, `mime`, `is_contribution bool`, `read_status (pending, read, unreadable, skipped)` | `is_contribution` marks the files the student says are theirs |
| `project_skills` | `version_id`, `skill_id`, `source (claimed_by_student, extracted)`, pk on all three | Claimed skills for this project vs skills extracted by AI |
| `certificates` | `id`, `student_id`, `title`, `issuer`, `issued_on`, `document_id → documents` | Always **Claimed** evidence only |
| `documents` | `id`, `owner_id → users`, `kind (cv, certificate, project_doc, other)`, `storage_key`, `sha256`, `bytes`, `mime`, `pages`, `extract_status`, `ocr_used bool` | |
| `document_chunks` | `id`, `document_id → documents`, `ordinal`, `page`, `text`, `language`, `embedding vector(1024)` | pgvector with an HNSW index. The dimension follows the chosen embedding model (bge-m3 = 1024). |
| `evidence_findings` | `id`, `student_id`, `skill_id`, `version_id`, `kind (observation, gap, contradiction)`, `statement`, `source_type (file_lines, chunk, answer, practical_run, viva_turn)`, `source_ref jsonb`, `limitation`, `confidence (low, moderate, high)`, `confidence_reason`, `produced_by (ai, human)`, `model_ref`, `task_id`, `status (provisional, confirmed_by_student, disputed, withdrawn)` | **The explainability core.** Every report row points to findings, and every finding points to a source. The validator enforces that `source_ref` resolves to the same student. |

### 2.4 Assessments

| Table | Key columns | Notes |
|---|---|---|
| `assessments` | `id`, `skill_id`, `mode (knowledge, practical, viva)`, `version`, `status (draft, approved, retired)`, `approved_by`, `approved_at`, `rubric jsonb`, `time_policy jsonb`, `retake_after interval default '30 days'` | An approved version is immutable |
| `questions` | `id`, `assessment_id → assessments`, `type (predict_output, mcq, short_answer, code_task)`, `difficulty`, `answer_key` (**never exposed to students or recruiters**), `options jsonb`, `status`, `origin (kit_fixture, authored, ai_draft)` | AI-drafted items need admin approval. Kit MCQ rows have no options, so they're held as `draft` until options are written. |
| `question_translations` | `question_id`, `language`, `prompt`, `options jsonb`, `reviewed_by`, `reviewed_at`, pk `(question_id, language)` | A language is offered only when its translation has been reviewed |
| `assessment_attempts` | `id`, `student_id`, `assessment_id`, `attempt_no`, `kind (graded, practice)`, `status (in_progress, submitted, marking, marked, interrupted, voided_system_failure)`, `language`, `started_at`, `submitted_at`, `item_set jsonb` | **One graded attempt per version:** a partial unique index on `(student_id, assessment_id) where kind = 'graded' and status <> 'voided_system_failure'`. A retake is a new assessment version or a new item set after `retake_after`. |
| `answers` | `id`, `attempt_id → assessment_attempts`, `question_id`, `language`, `response text`, `saved_at`, `is_final`, `score`, `max_score`, `scorer (key, ai, human)`, `evaluator_version`, `explanation`, `flagged bool` | Unique `(attempt_id, question_id)`. Autosave updates this one row. |
| `practical_submissions` | `id`, `attempt_id`, `files jsonb`, `submitted_at`, `checks_passed`, `checks_total`, `run_status (ok, failed_checks, system_failure)` | The mark is `checks_passed / checks_total` |
| `practical_runs` | `id`, `attempt_id`, `kind (practice, graded)`, `stdout`, `stderr` (capped), `exit_code`, `duration_ms`, `limits jsonb`, `runner_version` | Practice runs never count |
| `viva_sessions` | `id`, `student_id`, `version_id → project_versions`, `attempt_id`, `status`, `language` | |
| `viva_turns` | `id`, `session_id → viva_sessions`, `ordinal`, `excerpt_ref jsonb`, `question`, `answer`, `rubric_points`, `max_points`, `explanation`, `flag_not_mine bool` | "Question about someone else's work" is recorded, with no penalty |
| `evaluator_versions` | `id`, `service`, `provider`, `model`, `model_digest`, `prompt_version`, `status (candidate, active, retired)`, `activated_at` | Activation requires a passing `fairness_runs` row |
| `fairness_runs` | `id`, `evaluator_version_id`, `suite (probe_invariance, human_agreement, language_parity, length)`, `passed bool`, `metrics jsonb`, `run_at` | Shown in admin screen A6 |

### 2.5 Reports and reviews

| Table | Key columns | Notes |
|---|---|---|
| `verification_reports` | `id`, `student_id`, `version_no`, `state (preparing, partial, ready, under_review, revised)`, `snapshot jsonb`, `finding_ids uuid[]`, `pdf_storage_key`, `previous_id → verification_reports` | `snapshot` freezes what was shown. A revision makes a new row linked to the previous one. |
| `report_reviews` | `id`, `report_id`, `finding_id`, `student_id`, `reason`, `attachment_ref`, `status (open, in_review, upheld, revised, declined)`, `decided_by`, `decision_reason`, `decided_at` | Student disputes (the handover's "review reports"). Admin-owned (Part 1 decision). |
| `learning_resources` | `id`, `skill_id`, `title`, `teaches_up_to_level`, `type`, `minutes`, `language`, `data_use`, `cost`, `url`, `verified bool`, `data_origin` | Kit resources are `demo_fixture`, `verified = false`, and never shown as real |
| `improvement_plans` | `id`, `student_id`, `skill_id`, `finding_id`, `goal`, `resource_ids uuid[]`, `practice_task`, `status` | Finishing a resource doesn't change evidence |

### 2.6 Jobs and hiring

| Table | Key columns | Notes |
|---|---|---|
| `job_sources` | `id`, `name`, `kind (manual, employer, feed)`, `url`, `status (active, paused, failing)`, `last_import_at`, `last_error` | |
| `jobs` | `id`, `company_id`, `source_id`, `title`, `description`, `location`, `work_mode`, `experience`, `status job_status (draft, imported_unverified, confirmed, closed, expired)`, `closes_at`, `confirmed_by`, `confirmed_at`, `data_origin` | **Shown as a live vacancy only when `status = 'confirmed'`, `data_origin = 'live'` and not past `closes_at`.** Imported jobs stay `imported_unverified` until an admin or the employer confirms them. |
| `job_skills` | `job_id`, `skill_id`, `min_level`, `requirement (required, preferred)`, `acceptable_sources text[]` | Seeded from `roles.json` for the 8 pilot roles (as demo fixtures) |
| `recruiter_assessments` | `id`, `job_id`, `assessment_id` (approved only), `attached_by` | Custom authoring is a later release |
| `share_grants` | `id`, `student_id`, `audience (discovery, company)`, `company_id` (null for discovery), `job_id`, `scope jsonb` (finding IDs, report version, CV yes or no), `granted_at`, `revoked_at` | The student's consent record |
| `shared_snapshots` | `id`, `grant_id → share_grants`, `candidate_ref` (random, per company), `content jsonb`, `created_at` | **The only student data a recruiter can read.** Built by the backend from the permitted scope. |
| `job_applications` | `id`, `job_id`, `student_id`, `snapshot_id → shared_snapshots`, `stage (applied, under_review, shortlisted, interview, not_selected, withdrawn)`, `submitted_at`, unique `(job_id, student_id)` | |
| `application_events` | `id`, `application_id`, `stage`, `actor_id`, `reason`, `visible_to_student bool`, `at` | The timeline |
| `candidate_shortlists` | `id`, `job_id`, `company_id`, `candidate_ref`, `snapshot_id`, `reason`, `created_by` | A shortlist creates no application (DESIGN R8) |
| `recruiter_notes` | `id`, `company_id`, `snapshot_id`, `body`, `created_by` | Private to the company. Never visible to students. |

### 2.7 Operations

| Table | Key columns | Notes |
|---|---|---|
| `ai_tasks` | `id`, `type`, `status (queued, processing, completed, failed, cancelled)`, `subject_type`, `subject_id`, `owner_id`, `dedupe_key unique`, `attempts`, `max_attempts default 3`, `run_after`, `heartbeat_at`, `progress`, `stage`, `error`, `provider_meta jsonb` | Index on `(status, run_after)` for claiming |
| `ai_task_events` | `id`, `task_id`, `status`, `stage`, `progress`, `message`, `at` | Task history |
| `audit_logs` | `id bigint identity`, `at`, `actor_id`, `actor_role`, `action`, `subject_type`, `subject_id`, `reason`, `before jsonb`, `after jsonb`, `request_id`, `ip_hash` | **Append-only.** Written only by `app.write_audit()` (`SECURITY DEFINER`). `UPDATE` and `DELETE` are revoked from every role. Secrets and answer text are never stored. |
| `support_messages` | `id`, `topic`, `reply_to`, `message`, `status`, `handled_by` | The public contact form (P7) |
| `system_settings` | `key`, `value jsonb`, `updated_by`, `updated_at` | Every change is audited |

## 3. Key indexes

- `jobs (status, closes_at)` and a full-text GIN index on `title || description` for public search
- `student_skills (skill_id, evidence_level)` for candidate search, read **through snapshots only**
- `evidence_findings (student_id, skill_id)`, `answers (attempt_id)`, `application_events (application_id, at)`
- `ai_tasks (status, run_after)`, `audit_logs (subject_type, subject_id, at)`, `audit_logs (actor_id, at)`
- HNSW index on `document_chunks.embedding`

## 4. Helper functions (schema `app`)

| Function | Returns |
|---|---|
| `app.uid()` | `auth.uid()` |
| `app.role()` | `role` from the token's `app_metadata`, cross-checked against `users.role` and `users.status = 'active'` |
| `app.is_admin()` | true only for role `admin` **and** `aal = 'aal2'` (TOTP done) |
| `app.recruiter_company()` | The recruiter's `company_id`, if the recruiter and company are both active |
| `app.write_audit(…)` | Inserts into `audit_logs`. The only write path. |

## 5. Row Level Security

RLS is **enabled on every `public` table, with no policy meaning no access**. The API runs queries as `authenticated` with the caller's claims, so these policies apply to API traffic as well (ARCHITECTURE §5.2).

| Table group | Student | Recruiter | Admin (TOTP) | Anonymous |
|---|---|---|---|---|
| `users`, `student_profiles` | Own row: read and update (not `role` or `status`) | None | Read; change status with a reason | None |
| `projects`, `project_versions`, `project_files`, `documents`, `document_chunks`, `certificates` | Own: read and write while draft, read after submission | **None** | Read only for a case with an audited reason (dispute or AI failure) | None |
| `student_skills`, `evidence_findings`, `verification_reports`, `improvement_plans` | Own: read. Writes come from the worker role. | **None**, only through `shared_snapshots` | Read for review | None |
| `assessment_attempts`, `answers`, `practical_*`, `viva_*` | Own: read. Write only while the attempt is `in_progress`. | None | Read for review | None |
| `questions` | Read only items in their active attempt, through a view **without `answer_key`** | None | Full | None |
| `share_grants` | Own: create and revoke | None | Read | None |
| `shared_snapshots` | Own: read (preview as recruiter) | Read where the grant isn't revoked **and** (audience = discovery **or** `company_id = app.recruiter_company()`) | Read | None |
| `job_applications`, `application_events` | Own applications and events where `visible_to_student` | Own company's jobs; update stage | Read | None |
| `candidate_shortlists`, `recruiter_notes` | None | Own company only | Read | None |
| `companies`, `recruiter_profiles`, `recruiter_accounts` | Read a public company profile | Own company and profile (not `username` or lockout) | Full | Public company profile only |
| `jobs`, `job_skills` | Read published | Own company: full on drafts, update when open | Full | **Read only** live-confirmed or labelled demo jobs |
| `skills`, `skill_aliases`, `skill_prerequisites`, `learning_resources` | Read | Read | Full | Read |
| `ai_tasks`, `ai_task_events` | Read own tasks | Read tasks they created (job imports) | Full | None |
| `audit_logs` | None | None | **Read only.** No role can update or delete. | None |
| `support_messages` | Insert | Insert | Full | Insert (rate-limited) |

**Storage policies:** buckets `project-files`, `documents` and `reports` are private. A user may read or write only objects under `<own uid>/…`. Admins get time-limited signed URLs for an audited case. Recruiters have no Storage access.

**Revocation:** turning discovery off sets `revoked_at` on the discovery grant. The RLS predicate hides those snapshots immediately. Application snapshots stay with that employer, as explained to the student before sending (Part 1 decision).

## 6. Why recruiters read snapshots, not tables

Policies on raw student tables would need to know, row by row, what each student shared with each company. That is error-prone. Instead the backend writes a `shared_snapshots` row containing **exactly** the permitted findings, raw marks and report version, keyed by a random per-company `candidate_ref`. Recruiters can query only that table. As a result:

- unshared code, files, transcripts and answers are not reachable by any recruiter query, even with a backend bug
- withheld evidence shows as **Evidence unavailable**, and the recruiter can't tell why
- candidate search orders by `candidate_ref`, so editing a profile can't boost its position (DESIGN, recruiter review)

## 7. Mock kit seeding (development only)

`backend/scripts/seed_demo.py` loads the kit into a **local** database with `data_origin = 'demo_fixture'`.

| Kit file | Target |
|---|---|
| `skills/taxonomy.csv` | `skills`, `skill_aliases`, `skill_prerequisites` |
| `items/item_bank.csv` | `assessments` + `questions` (`origin = kit_fixture`; MCQs held as `draft`, since they have no options) |
| `learners/learners.json` | Demo `auth.users` + `users` + `student_profiles` + `student_skills` (claims only), with clearly fake addresses at `example.invalid` |
| `learners/past_attempts.csv` | `assessment_attempts` + `answers` (`scorer = key`) |
| `jobs/roles.json` | `companies` (one fictional demo employer) + `jobs` (`status = confirmed`, `data_origin = demo_fixture`) + `job_skills` |
| `resources/free_resources.csv` | `learning_resources` (`verified = false`) |
| `answers/*`, `fairness/probe_pairs.csv` | Not loaded into tables. Read directly by the fairness test suite. |

The seed script refuses to run when `ENVIRONMENT` is not `development` or `test`.
