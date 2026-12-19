# HI Skill: product audit and master checklist

Audit date: 20 Dec 2026. Audited against the master correction prompt and the approved
decisions in `DESIGN.md` and `docs/ARCHITECTURE.md`. Every status below comes from reading
the code, the applied database schema or a test run. None is assumed.

Status key: **Working** (built and tested end to end), **Partial** (some layers exist),
**Placeholder** (screen exists, nothing real behind it), **Not implemented**.

---

## 1. Current architecture

| Layer | What exists today | Status |
|---|---|---|
| Frontend `frontend/` | React 19, TypeScript, Vite 7, Tailwind 4, shadcn/ui, react-router 8, TanStack Query, supabase-js. **The Part 1 prototype was removed in M0** (it stays in git history). One design system in `src/index.css`. | Partial |
| Pages built in M0 | Public site, live job board and job detail with apply, student/recruiter/admin sign-in (admin with authenticator app), role-guarded portals, admin companies, recruiters, support inbox and audit log. | Partial (see §11) |
| Backend `backend/` | FastAPI with token verification through Supabase Auth, an admin guard (role plus authenticator step), recruiter create, password reset and suspend endpoints, and an admin bootstrap script. 13 pytest tests pass, ruff and strict mypy are clean. No worker yet. | Partial |
| Database | Hosted Supabase `hi-skill-dev` (Mumbai, free tier). 6 migrations applied: identity and audit; core slice; 32-skill seed; server-built application snapshot; audited admin actions; immediate loss of access for suspended accounts. 18 tables, RLS on all of them. | Partial |
| Storage | Private bucket `project-files`, 25 MB per-file cap, policies restrict each student to their own folder. Upload code in the UI is not written yet. | Partial |
| AI | Adapter design in `docs/ARCHITECTURE.md` §7. **No code.** Ollama is not installed on this PC. | Not implemented |
| Document processing | PyMuPDF and Tesseract are planned. Neither is installed and there is no code. | Not implemented |
| Code sandbox | WSL2 + Docker design approved. Docker Desktop is not installed and there is no runner code. | Not implemented |
| Reports (ReportLab) | No code. | Not implemented |
| Tests | Backend: 3 health tests. Database: one rolled-back RLS test script covering anonymous visitors, two students, a forged role, recruiter, admin, publishing, applications and the audit log. It has passed. Frontend: no tests. | Partial |

## 2. Frontend pages and their quality

The running prototype has these screens. All are driven by fictional data and `sessionStorage`.
Nothing is saved to a server.

| Screen | Quality today | Real functionality |
|---|---|---|
| Home, About, Privacy, Contact | Clean but sparse. Weak hierarchy, too much empty space, no product depth. | Contact form saves nothing. |
| Register, sign-in, recruiter sign-in | Forms only. | **No authentication.** Any name "registers"; the recruiter sign-in hint gives a fake username. |
| Student home, projects, assessments, reports, jobs, applications | Consistent shell, but thin. | All values come from `data.ts` (fictional learner "Jaya Desai", fictional employers). |
| Practice / viva (`Practice.tsx`) | Reasonable layout. | Compares typed text with a sample answer. **No code runs. No AI.** It says so on screen. |
| Report (`Report.tsx`) | Good evidence-bracket presentation. | Three hard-coded reports. No PDF. |
| Recruiter overview, jobs, candidates, shortlists, applications, company | Dense tables. | Fictional company "Kaveri Systems". Actions change session state only. |
| Admin overview, accounts, jobs, reviews, support, audit log | Readable. | Fictional records. No access control (`/#/admin` opens for anyone). |

The new pages written in this session (`pages/site.tsx`, `pages/job.tsx`) read live data from
Supabase: the public job board with search and filters, job detail, the apply dialog with the
server-built snapshot, and a contact form that writes to `support_messages`. They are not yet
reachable in the browser.

## 3. Feature classification against the master prompt

### Public website

| Requirement | Status | Notes |
|---|---|---|
| Home, About, How it works, For students, For recruiters, Skill verification, Assessments, Contact | Placeholder → Partial | New Home, About, Employers, Privacy and Contact are written but not wired in. For students, Skill verification and Assessments pages are missing. |
| Public job board | Partial | Live query, search and work-mode filter are written but not wired in. There are **0 jobs** because no verified employer exists yet. |
| Student registration and login | Not implemented | Supabase Auth is configured in the database (signup trigger, roles). There is no UI yet. |
| Recruiter login | Not implemented | Username-to-internal-email mapping exists in `lib/supabase.ts`. |

### Student platform

| Requirement | Status | Notes |
|---|---|---|
| A. Dashboard with real metrics | Not implemented | |
| B. Profile: personal, education | Partial | `student_profiles` has education, about, location, language, target role and discoverable. **Missing columns:** college, course, specialisation, graduation year, experience, GitHub, portfolio, resume, certifications, job preferences. |
| C. Skill management | Partial | `student_skills` table with level 1–4 and state labels exists. No evidence-to-skill links, no "why" explanation, no UI. |
| D. Project submission | Partial | Tables, private bucket, freeze-on-submit rule and file-path checks exist. No UI, no file-type allowlist, no processing status, no resubmission flow. |
| E. AI project analysis | Not implemented | No task queue, no extraction, no model. |
| F. Knowledge assessments | Not implemented | No question, session or answer tables. The kit has 40 items (15 without options) covering 10 of 32 skills. |
| G. Practical coding | Not implemented | No sandbox, no editor. |
| H. Project-specific AI viva | Not implemented | |
| I. Verification report and PDF | Not implemented | |
| J. Learning and improvement | Not implemented | Kit resources are fictional and must stay labelled as such. |
| K. Job portal: browse, search, filter, apply, track | Partial | Browse, search, filter, apply and snapshot are written. Not implemented: skill-match explanation, bookmarks, application tracking UI, interview updates. |

### Recruiter platform

| Requirement | Status | Notes |
|---|---|---|
| Admin-created accounts | Partial | Database side done (role from `app_metadata`, `recruiter_accounts`). No provisioning endpoint yet. |
| Dashboard and analytics | Not implemented | |
| Company profile | Partial | Name, description, location, website and status exist. **Missing:** logo, industry. |
| Job management | Partial | Create, edit, publish (verified company only), close, required and preferred skills, salary, closing date. **Missing:** pause, employment type (internship, full-time, contract), experience range, application deadline separate from expiry. |
| Candidate discovery | Not implemented | Needs a consent-filtered search over discoverable students. |
| Candidate comparison | Not implemented | |
| Application management | Partial | Stages with reasons and an event history, students can withdraw. **Missing:** interviews, assessment invitations, recruiter notes, messaging. |
| Custom assessments | Not implemented | Deferred by an earlier decision. See §8. |

### Matching, job intelligence, admin, notifications

| Requirement | Status | Notes |
|---|---|---|
| Transparent candidate–job matching | Not implemented | |
| India-wide job ingestion (sources, normalisation, deduplication, expiry, admin review) | Not implemented | `data_origin` and `imported_unverified` status exist. No `job_sources` table and no connectors. |
| Admin portal, all 14 modules | Not implemented | RLS already gives admins (with TOTP) the right access. No admin UI or endpoints. |
| Admin bootstrap (no public admin sign-up) | Not implemented | Planned as `backend/scripts/create_admin.py`. |
| Notifications with read state and preferences | Not implemented | |
| Audit log | Working (database) | Append-only, actor taken from the token, update, delete and truncate blocked. Tested. No admin viewer yet. |

## 4. Buttons and screens that do nothing real

Everything in the running prototype is in this category: every save, apply, shortlist, upload,
assessment submit, report download and admin action changes `sessionStorage` only. They will
be removed when the prototype is replaced. They are not being connected one by one, because
the prototype's data model doesn't match the real schema.

## 5. Security findings

| # | Finding | Severity | Fix |
|---|---|---|---|
| S1 | The prototype's admin area was open to anyone. | Fixed in M0 | Prototype removed; `/admin` needs an admin account and an authenticator code. |
| S2 | The prototype recruiter sign-in accepted a sample username. | Fixed in M0 | Real username and password sign-in; the one-time password must be replaced. |
| S3 | No backend token verification existed. | Fixed in M0 | Tokens are validated by Supabase Auth; admin endpoints also require the authenticator step. Tested. |
| S4 | The hosted project's default email sender only delivers to Supabase team members. Real students will not receive confirmation emails. | Blocking for real users | You configure a free SMTP sender (for example Brevo or Resend) in the Supabase dashboard. |
| S5 | Auth redirect URLs are not yet set to `http://localhost:5173`. | Blocking for sign-up | You add them under Authentication → URL configuration. |
| S6 | The upload policy limits size (25 MB) but not file type. | Medium | M1: allowlist MIME types and extensions in the bucket and the UI, and check file signatures server-side before analysis. |
| S7 | No rate limiting on sign-in, contact form or API. | Medium | Supabase Auth has built-in limits. M12: limit the API and contact form. |
| S8 | Application snapshots once trusted client data. | Fixed | Migration 4 builds the snapshot on the server. |
| S9 | The secret key is not in `backend/.env` yet. | Setup | You paste it from the dashboard. It must never be in `frontend/`. |
| S10 | A suspended account could still read its own rows until its token expired (up to 1 hour). Found by the extended RLS test. | Fixed in M0 | `app.uid()` returns nothing for inactive accounts; storage rules use it too. Tested. |

## 6. UI/UX problems in the prototype

- Thin content: pages state intentions but show no product depth or evidence.
- Weak hierarchy: similar heading sizes, too much uniform white space, few anchors for the eye.
- Dashboards are placeholders with fictional numbers, which the brief forbids.
- No loading, error or empty states tied to real data.
- Mobile navigation works but the portal layout doesn't adapt well to tablet widths.
- Three overlapping stylesheets (`public.css`, `workspace.css`, `responsive.css`) with conflicting rules.
  The new `index.css` replaces them with one token system.

## 7. Prioritised implementation plan

Each milestone ends with: backend tests, frontend type check, `npm run build`, a real
browser run-through of the workflow, docs and this checklist updated, then a report of what
works and what doesn't.

| # | Milestone | Delivers | Depends on you for |
|---|---|---|---|
| **M0** | Foundation (in progress) | Router, new design system across all portals, student sign-up with confirmation, sign-in, password reset, recruiter username sign-in, admin sign-in with TOTP, backend token verification, admin bootstrap script, recruiter provisioning API, prototype removed | SMTP, redirect URLs, secret key, running the admin script yourself |
| **M1** | Student profile and evidence | Full profile fields, skills with levels and per-skill evidence links, projects with validated uploads (code, PDF, documents, images, certificates), GitHub repository URL, signed downloads, submission history, resubmission as a new version | |
| **M2** | Task queue and AI analysis | Postgres task queue and worker, AI adapter with Ollama, PDF/DOCX/OCR text extraction, code inventory, schema-validated findings that each cite a file and line, analysis status UI, "inferred from description" clearly separated from "seen in code", admin task monitor | Installing Ollama and Tesseract (commands provided) |
| **M3** | Knowledge assessments | Question bank with admin review, item import from the kit (labelled as fixtures), assessment builder, timed sessions with autosave and navigation, scoring, results, history, 1 graded attempt with a 30-day retake | Approving or authoring items for the skills the kit doesn't cover |
| **M4** | Practical coding | CodeMirror editor, Python, JavaScript and C runners in throwaway Docker containers (no network, CPU, memory, time and process limits, read-only filesystem), test cases, results, history. A clear "unavailable" state when the runner is off | Installing Docker Desktop |
| **M5** | Project viva | Questions generated from the student's own analysed files, typed answers in any of the supported languages, rubric scoring of reasoning only, feedback, gaps, stored transcripts, fairness probe tests from the kit | |
| **M6** | Reports and learning | Report aggregation with confidence and limits, ReportLab PDF download, recommendations tied to real results, admin-curated resource library (kit items stay marked fictional) | |
| **M7** | Jobs and applications | Pause, employment type, internships, experience range and deadline; bookmarks; skill-match explanation for students; pipeline with interviews, assessment invitations, recruiter notes and messages | |
| **M8** | Discovery, matching and comparison | Consent-filtered candidate search, transparent match breakdown, side-by-side comparison, fairness tests showing names, colleges and languages don't change results | |
| **M9** | Job intelligence | `job_sources`, connector interface, normalisation, deduplication, last-verified dates, expiry job, admin review queue, external jobs labelled "From <source>, not checked by HI Skill" | An API key, when you choose a source |
| **M10** | Notifications | Notifications table created by database triggers, bell and history, read/unread, preferences, optional email | |
| **M11** | Admin portal | All 14 modules: students, recruiters, companies, jobs, skills, assessments, question bank, AI tasks, job sources, reports, support, settings, audit log, roles | |
| **M12** | Hardening and release | Pagination everywhere, API rate limits, structured logs, Playwright end-to-end tests, security review, accessibility pass, deployment | Choosing a host |

This is a large product. Realistically it takes many working sessions, not one. I will finish
each milestone completely before starting the next one, rather than spreading half-built
screens across all of them.

## 8. Decisions on the conflicts (approved 20 Dec 2026)

| Conflict | Decision |
|---|---|
| "Assessment-verified" label | Keep **Assessed**. "Verified" stays reserved for a future human-review policy. |
| Match score | **Explained counts**, for example "4 of 5 required skills supported by evidence", each part listed with its evidence. No weighted number, no automatic ranking. |
| GitHub and recruiter-authored assessments | **Both in this build, the simple way.** GitHub by public repository URL, downloaded and analysed by the server, no GitHub login. Recruiters assemble assessments only from admin-approved questions. |
| External job sources | **HI Skill jobs now, API later.** Build the connector architecture and admin review in M9. The board shows only verified HI Skill employers until an API key (for example Adzuna or Jooble) is added. No scraping. |

## 9. Definition of done

HI Skill is done when each of these runs end to end against the real database, with tests:

- **Student:** register → confirm email → profile → skills → upload project → AI analysis with cited evidence → knowledge assessment → coding assessment in the sandbox → project viva → report and PDF → recommendations → find a job with a match explanation → apply with chosen evidence → track stages and notifications.
- **Recruiter:** admin-created account → sign in → company profile → publish a job → discover consenting candidates → review permitted evidence → compare → invite to an assessment → shortlist, interview, decide with reasons → notified of responses.
- **Admin:** bootstrap by script → sign in with TOTP → verify a company → create a recruiter → moderate jobs and sources → manage skills, items and assessments → watch AI tasks and retry failures → handle support → read the audit log.
- **Visitor:** understand the product, read the method and limits, browse jobs, register, find the recruiter sign-in.
- **Quality gates:** RLS tests for every table, backend tests, fairness probe tests passing (equal scores for equal answers across names, genders, college tiers and languages), type check and production build clean, no fictional record shown as real, no visible action that doesn't persist.

## 10. Second specification (20 Dec 2026): additional requirements

The complete product specification adds detail on top of the master correction prompt.
Status values: **Working**, **Partial**, **Not implemented**, **Broken**, **Needs external setup**.

| Area | Requirement | Status | Milestone |
|---|---|---|---|
| Charts | Recharts with reusable chart components, responsive, accessible, empty states | Partial: `components/charts.tsx` (frame with caption and table view, donut, bars, weekly bars, radar); student portal only | M1 onwards |
| Student dashboard | Radar (claimed vs assessed), attempts line chart, verification donut, skill progress bars, category chart, activity timeline | Partial: stage donut, category bars, claimed vs demonstrated bars, weekly activity, timeline, next steps, matching jobs. Radar appears once 3 skills have a demonstrated level. Assessment charts wait for M3 | M1, M3 |
| Skills | Search library, categories, years of experience, explanation, link projects, skill detail page, verification history, reassessment request | Working, except reassessment requests (need assessments, M3) | M1 |
| Skill categories | Admin-managed categories and library | Partial: `skill_categories` table, admin-only writes enforced and tested; admin screen in M11 | M1, M11 |
| Proficiency framework | Documented levels, rubric-based estimate, score, estimate and confidence shown separately | Partial (kit 0–4 scale adopted) | M3 |
| Projects | Technologies, live URL, screenshots, certificates, contribution, status, history, resubmission | Working: drafts, validated uploads, contribution, submit (frozen), new versions with copied files, version list | M1 |
| AI analysis | Structured, validated, evidence-cited analysis of repositories and documents | Not implemented; **needs Ollama and Tesseract** | M2 |
| Knowledge assessments | Instructions, timer, navigation, autosave, six question types, rubric scoring, explanations, history | Not implemented | M3 |
| Practical coding | Editor, languages, examples, constraints, run and submit, time and memory | Not implemented; **needs Docker Desktop** | M4 |
| AI viva | Project-grounded questions, follow-ups, rubric, feedback, gaps, history | Not implemented; **needs Ollama** | M5 |
| Reports | Reports page, preview, versions, 12-section PDF with cover, charts (server-rendered images), page numbers | Not implemented | M6 |
| Improvement centre | Weak topics, practice, resources, progress over time | Not implemented | M6 |
| Student jobs | Skill match and missing skills, bookmarks, resume selection, invitations, interviews | Partial (browse, search, apply, snapshot) | M7 |
| Recruiter dashboard | Funnel, applications over time, skill and score distributions, conversion | Partial (real counts, no charts) | M7, M8 |
| Company | Logo, industry, size, team members | Partial (name, description, website, location) | M7 |
| Jobs | Department, responsibilities, education, openings, deadline, assessment requirements, pause, duplicate | Partial (core fields, draft, publish, close) | M7 |
| Recruiter assessment builder | Skills and expectations, difficulty, duration, marks, bank and custom questions, coding problems, rubrics, pass criteria, preview, draft and publish | Not implemented | M7 |
| Invitations | Select candidates, deadline, attempts, time limit, status, reminders, in-app notice | Not implemented | M7, M10 |
| Skill-wise evaluation | Per-skill scores (never only one overall percentage), question-wise results, recruiter result view with charts | Not implemented | M3, M7 |
| Discovery and comparison | Consent-filtered search, candidate profile with charts, side-by-side comparison | Not implemented | M8 |
| Job suitability | Transparent breakdown; recruiter decides | Not implemented. Decision of 20 Dec: explained counts, no single weighted score | M8 |
| Assessment analytics | Invited, started, completed, mean and median, distribution, hardest questions | Not implemented | M8 |
| Admin analytics | Growth, activity, verification, AI task success, completion rates | Partial (live counts, no charts) | M11 |
| Job intelligence | Adapters, normalisation, skill extraction, deduplication, expiry, attribution, review | Not implemented; **needs a licensed API key** | M9 |
| Notifications | Student, recruiter and admin events, read state, history, preferences | Not implemented | M10 |
| Journey tests | Student, recruiter and admin end-to-end tests | Partial (RLS role tests, backend tests) | Each milestone, M12 |
| Question intelligence | Upload papers, notes and syllabi; extract text with page references; extract, classify and de-duplicate questions; flag doubtful keys; generate original grounded questions of many types with keys and rubrics; source labels (extracted, AI-generated, manual); all industries | Not implemented; **needs Ollama, and Tesseract for scans** | M2 (ingestion and tasks), M3 (bank), M7 and M11 (builders) |
| Assessment builder (shared) | Admins, educators and recruiters build from approved banks: manual, recommended and automatic selection, randomisation, sections, negative marking, skill weightage, preview, approval, versions | Not implemented | M3, M7, M11 |
| Exam scheduling | Practice exams: student-chosen duration, start time, questions, pause and resume. Official assessments: timing set by recruiters or admins and enforced by the database clock. UTC storage, local display, refresh and disconnect handling, auto-submit | Not implemented | M3 |
| PDF reports | Exam report right after an assessment (marks, topic and difficulty breakdown, explanations where allowed, strengths, gaps, recommendations); full skill report (skills, evidence, projects, assessments, coding and viva results, career guidance); recruiter candidate report (role skill scores, question-level results, practical results, rubrics). ReportLab with branded cover, charts from real data, page numbers, report and assessment IDs, method and limits. Preview, download, history, regeneration; private `reports` bucket with ownership and role checks | Not implemented. The task queue has a `report_build` type ready | M3 and M6 (exam, skill reports), M7 and M8 (recruiter report) |
| Job skill-gap analysis | Per job: required vs demonstrated level, gap, priority, evidence, status; roadmap per gap (what, why, sequence, resources, practice questions, projects, reassessment, completion criteria); readiness tracked over time with its calculation shown; multi-job comparison; included in the PDF; students can challenge findings and add evidence. Never uses gender, caste, religion or college prestige | Not implemented. Builds on M2 findings and labels | M6 (roadmaps), M8 (matching, comparison), M3 (practice questions) |
| Multilingual system | English (default and fallback), Kannada and Hindi across the public, student, recruiter and admin portals with i18next; language selector in the navigation and settings, saved to the profile and restored at sign-in; every label, form, validation message, error, empty state and notification translated; missing-translation check and tests for all three languages; no reliance on browser translation. Assessment creators set supported languages and students pick one per assessment; original and translated questions stored with language metadata and traceable to the source; marks, keys and rubrics kept identical; supported-language answers never scored lower; AI content and PDFs (Unicode fonts, wrapping, tables, charts, pagination) in the chosen language | Partly in place: `users.preferred_language` (default `en`), Noto Sans Kannada and Devanagari fonts loaded, Kannada text kept by extraction, analysis prompt states language parity. No i18n library or translations yet | Platform setup next to M3; assessment languages M3; AI content and roadmaps M6; PDFs M3, M6, M7 |

The job skill-gap specification asks for a weighted job-readiness score. That conflicts with
the 20 Dec decision for **explained counts**, so readiness will be shown requirement by
requirement (meets, below, evidence unavailable) with each weight visible, unless you change
the decision. PDFs will say **Assessed** or **Evidence-supported**, never "verified".

Two points in the second specification differ from decisions you made earlier today. I kept
the recorded decisions: the label stays **Assessed**, not "assessment-verified", and job
suitability is shown as **explained counts** rather than one weighted score. Say so if you
want either changed.

## 11. Milestone M0 report (20 Dec 2026)

**Built and tested**

- Prototype and its fictional data removed. One design system, public site, live job board
  (verified employers only, search and work-mode filter), job detail, apply dialog.
- Sign-in: student register with email confirmation, sign-in, password reset; recruiter
  username sign-in with forced replacement of the one-time password; admin sign-in with an
  authenticator app (enrolment by QR code, then a code every time).
- Role guards on `/student`, `/recruiter` and `/admin`, checked in the browser.
- Admin portal: live counts, companies (add, verify, suspend, reinstate), recruiter accounts
  (create, one-time password shown once, reset, suspend, reactivate), support inbox, paged audit log.
- Recruiter portal: overview with live counts, editable company profile.
- Database: migrations 4–6, RLS role test extended to 12 stages, **all passed** on hi-skill-dev.
- Backend: 13 tests (token checks, admin-only access, authenticator requirement, secret key used
  only for Auth admin calls, rollback of half-created accounts, self-suspension blocked).
- Frontend: type check clean, production build passes.

**Not yet tested, because it needs your setup first**

- Real sign-up emails (custom SMTP), real admin sign-in (you run `create_admin`), recruiter
  creation through the running API (secret key in `backend/.env`).

**Known limitation**

- The JavaScript bundle is 755 KB. Portals will be split into separately loaded chunks in M12.

## 12. Milestone M1 report (20 Dec 2026)

**Built**

- Database (migrations 7 and 8): managed skill categories, 12 more library skills (44 total),
  profile education, links and job preferences, claim details, an append-only skill history,
  project technologies, live link, versions and analysis status, private resume and
  certificate storage, a student activity view, and upload types checked by both the database
  and the storage buckets. HTML and SVG uploads are stored as plain text, so nothing uploaded
  can run in a browser.
- Student portal: Profile (with resume and certificates), Skills (library search, claim with
  level definitions, filters by stage, skill detail with claimed vs demonstrated scale,
  evidence and history), Projects (draft, validated multi-file upload, "my work" marking,
  submit, new version), Applications (timeline, what was shared, withdraw), and a dashboard
  with real charts.
- Charts follow one rule set: each states its question, has a table view, and draws no
  assessed value that doesn't exist. Stage colours are a single teal ramp checked with the
  palette validator; "Insufficient evidence" is grey because it isn't a failing result.

**Tested**

- New RLS and rule test (`supabase/tests/rls_student_evidence.sql`): 8 stages, all passed.
  The 12-stage M0 test still passes after migration 7.
- Type check clean, production build passes, 13 backend tests pass, column names checked
  against the live database.
- Browser: all new student routes redirect to sign-in when signed out; no console errors.

**Not tested, and why**

- The signed-in student pages haven't been viewed in a browser, because that needs a real
  student account and I can't create accounts or enter passwords. Register at
  `/register` (after the SMTP and redirect setup in SETUP.md §2a) to try them.

**Honest limits in this release**

- "Evidence awaiting analysis" stays that way until the analysis worker exists (M2, needs
  Ollama and Tesseract). No level is guessed meanwhile.
- Assessment tiles and charts say they arrive with M3.
- Advisor notes: three SECURITY DEFINER functions are callable by signed-in users on purpose
  (each checks the caller itself, and the tests cover it). Unindexed foreign keys and
  overlapping read policies are performance notes for M12.

## 13. Milestone M2 report (20 Dec 2026)

**Built**

- Database (migrations 9 to 11): a task queue (queued, processing, completed, failed,
  cancelled) with claiming by `FOR UPDATE SKIP LOCKED`, heartbeats, requeueing after 5
  minutes without one, retries after 30 s, 2 min and 10 min (3 attempts), waiting for the AI
  service without using an attempt, and one task per subject. It also stores passages with
  exact locations (file, page or lines, commit), extraction summaries, analyses and findings.
  Students can read only their own; only the worker can write.
- Submitting a project queues it automatically. Older projects get a "Request analysis"
  button, and a failed one can be requested again after 24 hours.
- Reading evidence (no AI): PDFs page by page with PyMuPDF; Word, PowerPoint, Excel and ODT;
  notebooks; text and code in 120-line passages; ZIPs with path-traversal, link, nesting,
  size and compression-ratio guards; images and scanned pages through Tesseract when
  installed. Anything not read is listed with the reason.
- Public GitHub repositories: read at one pinned commit through GitHub's API, with at most
  40 text files, 200 KB each and 800 KB in total. Dependencies, builds and binaries are
  skipped; private repositories are refused.
- File inventory without AI: languages and line counts, test files, dependencies, and exact
  matches to library skills.
- AI adapter: a provider interface, an Ollama provider (JSON-schema output, temperature 0,
  fixed seed) and a switch to turn AI off. Every answer is validated. Each cited passage must
  exist, each quote must appear in it, skills must be ones the student linked, and a level
  needs the student's own work. A failed answer gets one retry listing the problems, then
  nothing is saved. The prompt carries no name, college or other personal details. It treats
  uploaded text as data, never as instructions, and says Kannada and Hindi answers are as
  valid as English.
- Skill labels: only moderate or high confidence observations set an evidence-supported
  level. An analysed project that doesn't show a skill gives "Insufficient evidence". Nothing
  becomes "Assessed".
- Worker: `python -m app.tasks.worker`. API: `GET /api/v1/ai/status`.
- Student pages: the project analysis panel shows status, progress, events and the
  waiting-for-AI and failure states. The findings section lists what was read and what
  wasn't, then findings by aspect, each labelled "Provisional AI finding" with its
  confidence, sources, quotes and limits. The skill page lists findings for that skill
  across projects.

**Tested**

- `supabase/tests/rls_task_queue.sql`, 7 stages, all passed. It covers queueing on submit,
  no duplicates, other students refused, students locked out of worker functions and writes,
  double claiming, heartbeat, a foreign chunk rejected, waiting for AI, an invented source
  and an unlinked skill rejected, label recompute, retries and backoff, requeueing a stale
  task, and per-student visibility. It found a real bug in the label update (fixed in
  migration 10).
- The M1 test (8 stages) passes again after the activity view changed.
- 57 backend tests pass (44 new): the adapter and its retry, the Ollama client against a mock
  server, prompt blinding and budget, the validator, extraction from real in-memory PDFs and
  Office files, zip bombs and traversal, the GitHub reader against a mock GitHub, and the
  worker against a mock Supabase. Ruff and mypy (strict) are clean.
- Type check clean, production build passes. The new API route answers, with CORS for the
  frontend. Signed-out project pages redirect to sign-in, with no console errors.
- Security advisor: only the four intentional student and admin functions; no worker
  function is callable by signed-in users.

**Not tested, and why**

- A real AI review: Ollama isn't installed here, so analysis waits with "Waiting for the AI
  service". The model's answers are tested only through a scripted test provider, which
  production configuration can't select.
- OCR: Tesseract isn't installed, so scanned pages and images are listed as not read.
- The worker against the hosted database: `SUPABASE_SECRET_KEY` is empty in `backend/.env`.
- The signed-in analysis panels in a browser (same reason as M1: no student account).

**Honest limits**

- Analysis quality depends on a 7B local model. Findings are provisional, cite their
  passages, and never award "Assessed".
- Repository code is marked as the student's own work. The stated contribution is shown to
  the model, but a shared repository can't yet be split by author.
- Old .doc, .ppt and .xls files can't be read; the student is told to save a newer format.
