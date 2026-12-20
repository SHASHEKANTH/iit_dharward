# Employer dashboard, assessments and recruitment: audit and plan

Written 20 Dec 2026 for the "HI Skill employer dashboard" specification. Nothing here is built yet. Each phase ends with tests, and I stop for your review between phases.

## Why you can't get into the employer dashboard

These four problems were found on hi-skill-dev on 20 Dec 2026. Each one is enough to block access on its own.

1. **No employer account exists.** The database has 1 student, no admin, no recruiter and no company. HI Skill has no employer sign-up: an admin creates recruiter accounts from Admin › Recruiters. No admin exists, and creating one (and any recruiter) needs `SUPABASE_SECRET_KEY` in `backend/.env`, which is empty. So the sign-in page has no account to accept.
2. **Even with an account, the dashboard would loop back to "Set password".** The recruiter pages were updated for migrations 14 and 15, which aren't applied.
   - The dashboard opens only when the account carries a `recruiter_password_set` mark. Migration 14 adds that mark when a recruiter sets their own password.
   - Without migration 14 the mark never appears, so every sign-in goes back to "Set password".
3. **Overview reads a column that doesn't exist yet.** The "Connect Google" box reads `recruiter_accounts.google_email`, which migration 15 adds. Until then that box shows an error.
4. **"Google sign-in is not enabled" is accurate.** The Google provider is switched off in the Supabase project. Turning it on needs a Google Cloud OAuth client: Supabase › Authentication › Sign In / Providers › Google. Only you can do that.

**What I tested.** I ran migrations 14 and 15 together with their test (`supabase/tests/rls_recruiter_google.sql`) in one transaction on hi-skill-dev, and rolled it back. **ALL PASSED**, nothing was left behind, and neither migration is applied.

What the test covers:
- Recruiters can't approve their own Google email.
- Students and admins can't sign in through Google as recruiters.
- One company can't read or change another company's jobs or recruiters.
- Suspension, an unverified company, and changing or removing the approved Google email each cut access.
- Password sign-in still works.

**The fix**:
- **Me:** apply migrations 14 and 15. That needs your approval.
- **You:** add `SUPABASE_SECRET_KEY` and run `create_admin.py` once.
- **The first employer account:** either you create it from Admin › Recruiters, or, after Phase 1 below, the employer registers.

## Audit of the employer side today

| Feature | Status | What exists | Required work |
|---|---|---|---|
| Employer login | Partial | Username and password sign-in, set-password and reset by code (frontend). | Apply 14 and 15. Add email sign-up (Phase 1). |
| Google OAuth | Partial | Careful approval flow in code and in migration 15 (tested, rolled back). | Apply 15. You enable Google in Supabase. |
| Company profile | Partial | Recruiters view the company. Admins add, verify and suspend companies. | Recruiter editing, logo, size, address, verification request, notifications. |
| Job management | Missing for employers | `jobs` table with RLS. Students browse jobs and apply. | Create, draft, publish, edit, pause, close, reopen, duplicate and delete screens. |
| Skill requirements | Partial | `job_skills` table on the shared skill library. Students see requirement-by-requirement gaps. | Builder with level and importance, and AI extraction that you review. |
| AI assessments | Missing for employers | Admin question bank, assessments and server-timed attempts (migration 12). Practice tests (migration 19). | Company-owned assessments, AI drafting that you review, preview and publish. |
| Candidate invitations | Missing | — | Invitations tied to applications, with statuses. Students take them in the existing exam screen. |
| Candidate evaluation | Partial | Automatic marking for choice, numeric and short answers. | Rubric marking for written answers, reviewer override with an audit trail, code questions in the sandbox. |
| Candidate comparison | Missing | Application snapshots (migration 4) freeze what a student shared. | Side-by-side requirement coverage, assessment results and missing evidence. |
| Recruitment pipeline | Partial | `job_applications` with stages, plus `application_events` history. | Employer board: stage changes, notes, interviews, decisions. |
| PDF reports | Missing for employers | ReportLab installed; exam result PDF planned. | Candidate report from the snapshot plus results. |
| Analytics | Missing | — | Counts per job and stage from real rows only. |
| Notifications | Missing | — | Notifications table, unread state, links. Email only if SMTP is set up. |

## Decisions I need from you

1. **Employer self-registration.** The current rule is "Recruiter accounts are created by HI Skill after the employer is checked" (from Part 1). The new specification asks employers to register themselves. I recommend allowing it, with these safeguards:
   - A new registration creates the account plus a **pending** company.
   - A pending employer can edit the company profile and draft jobs.
   - Publishing jobs, seeing applicants and inviting candidates wait until an admin verifies the company.
   - The recruiter role is given by a database function, never by anything the browser sends.
2. **Match display.** I'll keep the agreed "explained counts" approach for employers too, for example "3 of 5 essential skills assessed at the required level, 1 below, 1 not assessed". That means no single match percentage. The specification allows a score only if its calculation is documented, so this fits it.
3. **Written-answer and code marking.** AI-marked written answers stay "awaiting review" until an employer reviewer accepts or changes them, which matches the student-side rule. Code questions need the sandbox (Docker or WSL2), which isn't installed, so code questions show "Can't be marked yet" rather than a score.

## Plan

Each phase is tested before the next starts. Each phase's migrations wait for your approval.

1. **Access.** Apply migrations 14 and 15. Add an employer registration page with email confirmation that creates an employer and a pending company (one migration). Fix the dashboard redirect and sign-out. Test cross-company and student access.
2. **Company profile and jobs.** Employer company editing, a private logo bucket, a verification request and admin approval or rejection with a reason. Job create, draft, publish, edit, pause, close, reopen, duplicate and delete.
3. **Skill requirements.** A requirement builder on shared skill IDs with level 0–4 and importance. The AI extracts requirements from the description as suggestions that you accept or reject. Students' job gap views use them directly.
4. **Employer assessments.** Company-owned assessments on the existing engine. AI-drafted questions grounded in the job description and topics, with an answer key or rubric. You preview, edit and publish them.
5. **Invitations and evaluation.** Invite applicants, track status (invited, in progress, submitted, evaluating, evaluated, expired), mark answers, let reviewers override with an audit trail, and show results by skill and by question.
6. **Comparison and pipeline.** A comparison table from application snapshots and results. Stage changes, notes, interviews and decisions, kept in step with the student's Applications page.
7. **Reports and analytics.** A candidate PDF built from real records only (ReportLab, page numbers and date). Analytics per job and date range, hidden when there's no data.
8. **Notifications and review.** An in-app notification list, email only when SMTP is set up, a security pass over the new access rules, and design polish.

## Phase 1 results (20 Dec 2026)

- **Migrations 14 and 15 are applied** to hi-skill-dev. Live re-runs pass: `rls_core_slice.sql` (12 stages) and `rls_recruiter_google.sql`.
- **Migration 20, `20261220001900_employer_registration.sql`, is applied** to hi-skill-dev with approval. `rls_employer_registration.sql` passes live (7 stages, rolled back). The security advisor shows no new issues; `register_employer_company` is meant to be callable by signed-in users and checks the caller itself.
  - A new email sign-up marked as an employer gets the recruiter role from the database, before the account row exists. Forged admin requests, Google sign-ups and existing students switching are refused.
  - `register_employer_company` needs a password sign-in. It creates one pending company per account, with the employer's profile, and writes an audit entry. A taken company name gives a clear message and leaves nothing half-made.
  - A pending employer can draft jobs, but can't publish, verify itself, or see students or other companies. After an admin verifies the company, jobs can be published.
- **Frontend.**
  - New page `/recruiter/register`: company, name, title, work email and a password of at least 12 characters.
  - Recruiter sign-in now accepts a username or a work email, and links to registration.
  - A confirmation link sends employers back to password sign-in. Overview shows a "Register your company" form, filled in from sign-up, until the company exists.
  - A broken character in "Checking recruiter access…" is fixed.
- **Checks.** Frontend 47 tests pass (4 new in `employer-signup.test.mjs`); `tsc` and the build pass; backend 114 pass. Both pages were checked in the browser without submitting.
- **Not tested end to end.** That needs a real sign-up with email confirmation, done by you. Supabase's built-in email sender allows only a few emails an hour; custom SMTP fixes that.

## Also open

- **Migration 16** (`20261220001500_real_assessment_evidence.sql`, not applied) would block student practice tests, as noted in `STUDENT_SKILL_PLAN.md`. Phases 4–5 touch the same assessment functions, so I'll propose a corrected version then.
- **What you need to do:** `SUPABASE_SECRET_KEY`, `create_admin.py`, Google provider settings, custom SMTP for emails, Ollama for the AI features, and Docker or WSL2 for code questions.
